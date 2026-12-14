/**
 * A grocery's sound, heard by the one inside it: a bed of the chiller wall's hum (a low mains hum with a slow swell of air behind it, as a compressor cycles on and off) and
 * the till's beep at a purchase, synthesised. The game's own part of the engine's audio bus (`SoundGame`), as the shower's is (`showerSound.ts`), joined to the scene's bus beside
 * the world (it is at the ear: no wall muffles it). `grocery(true)` starts the bed with a short fade in and `grocery(false)` fades it out and lets every node go (so no click
 * at either end); called every frame with whether the local player stands in a grocery, and only a change makes or lets go of anything. It is a bed, not a feature: very quiet.
 *
 * The graph (every level is a peak):
 *   hum:   sine 60 Hz (weight 0.7) and sine 120 Hz (0.3) -- low-pass 400 Hz -- gain (<= `HUM_PEAK`) -- fade -- scene
 *   cycle: the bus's noise, looped -- band-pass 220 Hz -- low-pass 500 Hz -- gain following `cycleAt` (<= `CYCLE_PEAK`) -- fade -- scene
 *   till:  sine 2,300 Hz -- envelope (<= `TILL_PEAK`: 4 ms attack, a linear fall over `TILL_SECONDS`) -- scene; one shot with its own nodes, let go when it ends
 */
import type { SoundGame, SoundHost } from "@csarkosh/engine/game/ambientAudio";

export type GrocerySoundApi = {
  /** Whether the local player is standing in a grocery now (called every frame; only a change does anything). */
  grocery(on: boolean): void;
  /** The till's beep, once. */
  till(): void;
};

export const HUM_PEAK = 0.035, CYCLE_PEAK = 0.02, TILL_PEAK = 0.06, FADE_SECONDS = 0.6, TILL_SECONDS = 0.09;
/** The compressor's cycle, seconds: a triangle up and down. */
const CYCLE = 11;

/** The compressor's duty, 0 to 1, at `t` seconds: a triangle of period 11 s (0 at the start). Pure. */
export function cycleAt(t: number): number {
  const p = (((t % CYCLE) + CYCLE) % CYCLE) / CYCLE;
  return p < 0.5 ? p * 2 : 2 - p * 2;
}

/** How far ahead (s) the swell is planned, and when (s before its end) it is planned on. */
const AHEAD = 22;

export const grocerySound: SoundGame<GrocerySoundApi> = () => {
  let host: SoundHost | null = null;
  let on = false;
  let sources: AudioScheduledSourceNode[] = [];
  let nodes: AudioNode[] = [];
  let fade: GainNode | null = null;
  // The swell's gain, when the bed began, and how many half cycles are planned.
  let swell: GainNode | null = null;
  let began = 0;
  let planned = 0;
  // The till's shots running, let go on end or when the sound is disposed.
  const shots = new Set<AudioScheduledSourceNode>();
  const shotNodes = new Set<AudioNode>();

  const letGo = (srcs: AudioScheduledSourceNode[], ns: AudioNode[]): void => {
    for (const s of srcs) {
      try {
        s.stop();
      } catch {
        // Already stopped.
      }
      s.disconnect();
    }
    for (const n of ns) n.disconnect();
  };

  /** Plans the swell's half cycles up to `until` seconds from when the bed began. */
  const plan = (until: number): void => {
    if (swell === null) return;
    const half = CYCLE / 2;
    while (planned * half <= until) {
      planned++;
      swell.gain.linearRampToValueAtTime(CYCLE_PEAK * cycleAt(planned * half), began + planned * half);
    }
  };

  const start = (h: SoundHost): void => {
    const ctx = h.ctx;
    const now = ctx.currentTime;
    const keep = <T extends AudioNode>(n: T): T => {
      nodes.push(n);
      return n;
    };
    fade = keep(ctx.createGain());
    fade.gain.setValueAtTime(0, now);
    fade.gain.linearRampToValueAtTime(1, now + FADE_SECONDS);
    fade.connect(h.scene);

    // The hum.
    const low = keep(ctx.createBiquadFilter());
    low.type = "lowpass";
    low.frequency.value = 400;
    const level = keep(ctx.createGain());
    level.gain.value = HUM_PEAK;
    const a = ctx.createOscillator();
    a.type = "sine";
    a.frequency.value = 60;
    const wa = keep(ctx.createGain());
    wa.gain.value = 0.7;
    const b = ctx.createOscillator();
    b.type = "sine";
    b.frequency.value = 120;
    const wb = keep(ctx.createGain());
    wb.gain.value = 0.3;
    a.connect(wa);
    b.connect(wb);
    wa.connect(low);
    wb.connect(low);
    low.connect(level);
    level.connect(fade);

    // The compressor's swell of air.
    const air = ctx.createBufferSource();
    air.buffer = h.noise;
    air.loop = true;
    const band = keep(ctx.createBiquadFilter());
    band.type = "bandpass";
    band.frequency.value = 220;
    band.Q.value = 0.7;
    const cut = keep(ctx.createBiquadFilter());
    cut.type = "lowpass";
    cut.frequency.value = 500;
    swell = keep(ctx.createGain());
    swell.gain.setValueAtTime(0, now);
    began = now;
    planned = 0;
    air.connect(band);
    band.connect(cut);
    cut.connect(swell);
    swell.connect(fade);
    plan(AHEAD);

    sources = [air, a, b];
    nodes.push(...sources);
    a.start(now);
    b.start(now);
    air.start(now, h.random() * Math.max(0, (h.noise?.duration ?? 0) - 1));
  };

  const stop = (h: SoundHost | null): void => {
    const srcs = sources;
    const ns = nodes;
    sources = [];
    nodes = [];
    const f = fade;
    fade = null;
    swell = null;
    if (h === null || f === null) {
      letGo(srcs, ns);
      return;
    }
    const now = h.ctx.currentTime;
    f.gain.cancelScheduledValues(now);
    f.gain.setValueAtTime(f.gain.value, now);
    f.gain.linearRampToValueAtTime(0, now + FADE_SECONDS);
    for (const s of srcs) s.stop(now + FADE_SECONDS + 0.05);
    // The nodes go when the first source has stopped (they all stop together).
    const last = srcs[0];
    if (last !== undefined) last.onended = () => letGo([], ns);
    else letGo([], ns);
  };

  const api: GrocerySoundApi = {
    grocery(next) {
      if (host !== null && next && on && swell !== null && host.ctx.currentTime + AHEAD / 2 > began + planned * (CYCLE / 2)) plan(host.ctx.currentTime - began + AHEAD);
      if (next === on) return;
      on = next;
      if (host === null) return;
      if (next) start(host);
      else stop(host);
    },
    till() {
      const h = host;
      if (h === null) return;
      const ctx = h.ctx;
      const t = ctx.currentTime;
      const osc = ctx.createOscillator();
      osc.type = "sine";
      osc.frequency.value = 2300;
      const env = ctx.createGain();
      env.gain.setValueAtTime(0, t);
      env.gain.linearRampToValueAtTime(TILL_PEAK, t + 0.004);
      env.gain.linearRampToValueAtTime(0, t + TILL_SECONDS);
      osc.connect(env);
      env.connect(h.scene);
      shots.add(osc);
      shotNodes.add(env);
      osc.onended = () => {
        shots.delete(osc);
        shotNodes.delete(env);
        osc.disconnect();
        env.disconnect();
      };
      osc.start(t);
      osc.stop(t + TILL_SECONDS + 0.01);
    },
  };
  const side = {
    unlocked(h: SoundHost): void {
      host = h;
      if (on) start(h);
    },
    disposed(): void {
      stop(null);
      host = null;
      for (const s of shots) {
        s.onended = null;
        try {
          s.stop();
        } catch {
          // Not started, or already stopped.
        }
        s.disconnect();
      }
      shots.clear();
      for (const n of shotNodes) n.disconnect();
      shotNodes.clear();
    },
  };
  return { side, api };
};
