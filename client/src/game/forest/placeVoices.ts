/**
 * The voices of the lit places, synthesised (nothing recorded): a cabin's radio, left on between stations (wordless static under a faint whine), a camp's pressure lantern (a hiss) and a lookout tower's loose shutter (dull knocks
 * in a loop). Each `*Voice` is a builder for the engine's `loopEmitter` (`build(ctx) => VoiceSource`): pure Web Audio graph construction, usable on an `OfflineAudioContext` too, its `stop()` ending every source it made and
 * disconnecting every node. They sit under the wind: the levels are peaks well under 1 (the emitter's own gain and distance then lower them). No speech-like or music-like content. Every authored number is a named constant below.
 *
 * A mine's entrance has a voice too (`mineVoice`, heard by day and by night): cold air breathing through the boards and a slow drip.
 *
 * The graphs (levels are peaks):
 *   cabin: noise -- band-pass 1,800 Hz -- low-pass 4,200 Hz -- level gain (0.5, swung by two slow sines: 0.23 Hz and 0.61 Hz) -- out
 *          a sine near 3,100 Hz (drifting 0.07 Hz by 25 Hz) -- 0.02 -- out
 *   camp:  noise -- high-pass 5,000 Hz -- level gain (0.35, fluttered 9 Hz by 0.03) -- out
 *   tower: the knock loop (`knockSamples`), looped -- out
 *   mine:  the mine loop (`mineSamples`), looped -- out
 */
import type { VoiceSource } from "@csarkosh/engine/game/ambientAudio";

/** The noise buffer's length (s) and its generator's seed (the same noise each session). */
export const NOISE_S = 2;
const NOISE_SEED = 0x51a7e;

/** The cabin's radio. */
export const RADIO_BAND_HZ = 1800, RADIO_BAND_Q = 0.8, RADIO_LOW_HZ = 4200;
export const RADIO_LEVEL = 0.5, RADIO_WOBBLE_HZ = [0.23, 0.61] as const, RADIO_WOBBLE_DEPTH = [0.2, 0.12] as const;
export const RADIO_WHINE_HZ = 3100, RADIO_WHINE_DRIFT_HZ = 0.07, RADIO_WHINE_DRIFT = 25, RADIO_WHINE_LEVEL = 0.02;

/** The camp's lantern. */
export const LANTERN_HIGH_HZ = 5000, LANTERN_HIGH_Q = 0.7, LANTERN_LEVEL = 0.35, LANTERN_FLUTTER_HZ = 9, LANTERN_FLUTTER = 0.03;

/**
 * The tower's shutter: one loop of `KNOCK_LOOP_S` seconds (about 9 to 13), laid as groups of `KNOCK_GROUP` knocks (2 to 4) `KNOCK_BETWEEN` seconds apart (from, to), then a gap of `KNOCK_GAP` seconds (from, to);
 * the loop begins with `KNOCK_LEAD_S` of silence and no knock starts within `KNOCK_TAIL_S` of its end, so it joins itself without a click. A knock is a dull wooden thud: a sine at `KNOCK_HZ` (and a second partial
 * `KNOCK_PARTIAL` times higher, `KNOCK_PARTIAL_LEVEL` as loud) falling by `KNOCK_FALL` over its life, under an envelope with time constant `KNOCK_DECAY_S`, over a short low-passed noise tick; each at a level drawn
 * from `KNOCK_LEVEL` (from, to). The whole loop is held to a peak of `KNOCK_PEAK`.
 */
export const KNOCK_LOOP_S = 11, KNOCK_LEAD_S = 0.7, KNOCK_TAIL_S = 0.6, KNOCK_LIFE_S = 0.3;
export const KNOCK_GROUP: readonly [number, number] = [2, 4];
export const KNOCK_BETWEEN: readonly [number, number] = [0.18, 0.5];
export const KNOCK_GAP: readonly [number, number] = [2.4, 4.4];
export const KNOCK_HZ: readonly [number, number] = [150, 230];
export const KNOCK_PARTIAL = 2.3, KNOCK_PARTIAL_LEVEL = 0.35, KNOCK_FALL = 0.25, KNOCK_DECAY_S = 0.04;
export const KNOCK_TICK_LEVEL = 0.3, KNOCK_TICK_S = 0.006;
export const KNOCK_LEVEL: readonly [number, number] = [0.55, 1];
export const KNOCK_PEAK = 0.8;
const KNOCK_SEED = 0x4b0c4;

/** A seeded stream of numbers in [0, 1): a 32-bit linear congruential generator, so the same each time and each machine. */
function stream(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const span = (r: () => number, range: readonly [number, number]): number => range[0] + (range[1] - range[0]) * r();

/** The knock loop at `rate` samples a second: deterministic, silent in the gaps, its peak `KNOCK_PEAK`. */
export function knockSamples(rate: number): Float32Array {
  const n = Math.round(KNOCK_LOOP_S * rate);
  const out = new Float32Array(n);
  const r = stream(KNOCK_SEED);
  const life = Math.round(KNOCK_LIFE_S * rate);
  const tick = Math.round(KNOCK_TICK_S * rate * 6);
  let t = KNOCK_LEAD_S;
  let open = true;
  while (open) {
    const group = KNOCK_GROUP[0] + Math.floor(r() * (KNOCK_GROUP[1] - KNOCK_GROUP[0] + 1));
    for (let k = 0; k < group; k++) {
      if (t > KNOCK_LOOP_S - KNOCK_TAIL_S) {
        open = false;
        break;
      }
      const at = Math.round(t * rate);
      const hz = span(r, KNOCK_HZ);
      const level = span(r, KNOCK_LEVEL);
      let low = 0;
      for (let i = 0; i < life && at + i < n; i++) {
        const s = i / rate;
        const env = Math.exp(-s / KNOCK_DECAY_S);
        const f = hz * (1 + KNOCK_FALL * Math.exp(-s / (KNOCK_DECAY_S * 0.5)));
        let v = Math.sin(2 * Math.PI * f * s) + KNOCK_PARTIAL_LEVEL * Math.sin(2 * Math.PI * f * KNOCK_PARTIAL * s);
        if (i < tick) {
          low += 0.35 * (r() * 2 - 1 - low);
          v += KNOCK_TICK_LEVEL * low * (1 - i / tick) * 4;
        }
        out[at + i] = (out[at + i] as number) + level * env * v;
      }
      t += span(r, KNOCK_BETWEEN);
    }
    t += span(r, KNOCK_GAP);
    if (t > KNOCK_LOOP_S - KNOCK_TAIL_S) open = false;
  }
  let peak = 0;
  for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(out[i] as number));
  if (peak > 0) {
    const k = KNOCK_PEAK / peak;
    for (let i = 0; i < n; i++) out[i] = (out[i] as number) * k;
  }
  return out;
}

/**
 * The mine's breath and drip: one loop of `MINE_LOOP_S` seconds (about 13), made once a session by `mineSamples`. Cold air breathes through the boards: noise through a band-pass whose centre rides between `BREATH_HZ[0]`
 * and `BREATH_HZ[1]` with the swell (`BREATH_Q`), swelling and falling over each of two breaths, `BREATH_S[0]` and `BREATH_S[1]` seconds (they sum to the loop, and the swell is a raised cosine, silent at the loop's ends, so
 * the loop joins itself without a click). Under it a drip: a short pitched tick (a sine between `DRIP_HZ[0]` and `DRIP_HZ[1]` with a quick fall in pitch, dying with time constant `DRIP_DECAY_S`, over a click of noise
 * `DRIP_CLICK_S` long), `DRIP_PEAK` of the breath's level, at uneven gaps of `DRIP_GAP[0]` to `DRIP_GAP[1]` seconds, the first not before `DRIP_LEAD_S` and none within `DRIP_TAIL_S` of the end. The whole is held to a peak of `MINE_PEAK`.
 */
export const MINE_LOOP_S = 13;
export const BREATH_S: readonly [number, number] = [5.6, 7.4];
export const BREATH_HZ: readonly [number, number] = [180, 450];
export const BREATH_Q = 3, BREATH_PEAK = 0.62;
export const DRIP_GAP: readonly [number, number] = [1, 4];
export const DRIP_HZ: readonly [number, number] = [900, 1500];
export const DRIP_FALL = 0.12, DRIP_DECAY_S = 0.022, DRIP_LIFE_S = 0.16, DRIP_CLICK_S = 0.002, DRIP_PEAK = 0.4;
export const DRIP_LEAD_S = 0.8, DRIP_TAIL_S = 0.4;
export const MINE_PEAK = 0.55;
const MINE_SEED = 0x31ae5;

/** The mine's loop at `rate` samples a second and the times of its drips, seconds: deterministic, its ends silent, its peak `MINE_PEAK`. */
function mineLoop(rate: number): { samples: Float32Array; drips: number[] } {
  const n = Math.round(MINE_LOOP_S * rate);
  const out = new Float32Array(n);
  const r = stream(MINE_SEED);
  // The breath: a state-variable band-pass over white noise, its centre following the swell.
  let low = 0;
  let band = 0;
  const q = 1 / BREATH_Q;
  const edge = BREATH_S[0] * rate;
  for (let i = 0; i < n; i++) {
    const inFirst = i < edge;
    const u = inFirst ? i / edge : (i - edge) / (n - edge);
    const swell = Math.sin(Math.PI * u) ** 2;
    const fc = BREATH_HZ[0] + (BREATH_HZ[1] - BREATH_HZ[0]) * swell;
    const g = 2 * Math.sin((Math.PI * fc) / rate);
    const x = r() * 2 - 1;
    low += g * band;
    const high = x - low - q * band;
    band += g * high;
    out[i] = band * swell;
  }
  let peak = 0;
  for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(out[i] as number));
  if (peak > 0) for (let i = 0; i < n; i++) out[i] = ((out[i] as number) / peak) * BREATH_PEAK;
  // The drips.
  const life = Math.round(DRIP_LIFE_S * rate);
  const click = Math.max(1, Math.round(DRIP_CLICK_S * rate));
  const drips: number[] = [];
  let t = DRIP_LEAD_S + span(r, DRIP_GAP) * 0.5;
  while (t < MINE_LOOP_S - DRIP_TAIL_S) {
    drips.push(t);
    const at = Math.round(t * rate);
    const hz = span(r, DRIP_HZ);
    const level = 0.6 + 0.4 * r();
    for (let i = 0; i < life && at + i < n; i++) {
      const s = i / rate;
      const f = hz * (1 + DRIP_FALL * Math.exp(-s / (DRIP_DECAY_S * 0.5)));
      let v = Math.sin(2 * Math.PI * f * s) * Math.exp(-s / DRIP_DECAY_S);
      if (i < click) v += (r() * 2 - 1) * (1 - i / click) * 0.5;
      out[at + i] = (out[at + i] as number) + DRIP_PEAK * level * v;
    }
    t += span(r, DRIP_GAP);
  }
  peak = 0;
  for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(out[i] as number));
  if (peak > 0) {
    const k = MINE_PEAK / peak;
    for (let i = 0; i < n; i++) out[i] = (out[i] as number) * k;
  }
  return { samples: out, drips };
}

/** The mine's loop at `rate` samples a second: deterministic, its ends silent, its peak `MINE_PEAK`. */
export function mineSamples(rate: number): Float32Array {
  return mineLoop(rate).samples;
}

/** The times, seconds into the loop, at which it drips. */
export function mineDripTimes(rate: number): number[] {
  return mineLoop(rate).drips;
}

/**
 * The door's creak, one shot of `CREAK_S` seconds (about 1.8), synthesised once a session by `creakSamples`: stick-slip friction, a train of short noise bursts (an attack of about a millisecond, a decay of a third of the gap between them)
 * whose rate rises from `CREAK_RATE[0]` to `CREAK_RATE[1]` a second at the middle and falls again, each through a band-pass resonator (`CREAK_Q`) tuned between `CREAK_HZ[0]` and `CREAK_HZ[1]`, drifting slowly up and back with a little
 * from burst to burst. The whole sits under a slow envelope (rising over `CREAK_ATTACK_S`, falling over the last `CREAK_RELEASE_S`), so that it has no sudden peak, and is held to a peak of `CREAK_PEAK`.
 */
export const CREAK_S = 1.8, CREAK_ATTACK_S = 0.6, CREAK_RELEASE_S = 0.5, CREAK_PEAK = 0.7, CREAK_Q = 5;
export const CREAK_RATE: readonly [number, number] = [9, 30];
export const CREAK_HZ: readonly [number, number] = [500, 1400];
const CREAK_SEED = 0xc4ea4;

/** The creak at `rate` samples a second: deterministic, its peak `CREAK_PEAK`, its first 150 ms well under a quarter of it. */
export function creakSamples(rate: number): Float32Array {
  const n = Math.round(CREAK_S * rate);
  const out = new Float32Array(n);
  const r = stream(CREAK_SEED);
  let phase = 0.5;
  let age = 1;
  let decay = 0.02;
  let level = 1;
  let jitter = 1;
  let y1 = 0;
  let y2 = 0;
  let x2 = 0;
  let x1 = 0;
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    const u = t / CREAK_S;
    // The rate of the bursts rises, then falls.
    const sw = Math.sin(Math.PI * u);
    const hz = CREAK_RATE[0] + (CREAK_RATE[1] - CREAK_RATE[0]) * sw * sw;
    phase += hz / rate;
    if (phase >= 1) {
      phase -= 1;
      age = 0;
      decay = 0.35 / hz;
      level = 0.5 + 0.5 * r();
      jitter = 0.92 + 0.16 * r();
    }
    const gate = (1 - Math.exp(-age / 0.001)) * Math.exp(-age / decay);
    age += 1 / rate;
    const x = (r() * 2 - 1) * gate * level;
    // The band-pass, its centre drifting up and back over the whole and a little from burst to burst.
    const fc = (CREAK_HZ[0] + (CREAK_HZ[1] - CREAK_HZ[0]) * (0.5 + 0.5 * Math.sin(2 * Math.PI * (0.8 * u - 0.25)))) * jitter;
    const w = (2 * Math.PI * fc) / rate;
    const alpha = Math.sin(w) / (2 * CREAK_Q);
    const b0 = alpha;
    const a0 = 1 + alpha;
    const a1 = -2 * Math.cos(w);
    const a2 = 1 - alpha;
    const y = (b0 * x - b0 * x2 - a1 * y1 - a2 * y2) / a0;
    x2 = x1;
    x1 = x;
    y2 = y1;
    y1 = y;
    const up = Math.min(1, t / CREAK_ATTACK_S);
    const down = Math.min(1, (CREAK_S - t) / CREAK_RELEASE_S);
    const env = up * up * (3 - 2 * up) * (down * down * (3 - 2 * down));
    out[i] = y * env;
  }
  let peak = 0;
  for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(out[i] as number));
  if (peak > 0) {
    const k = CREAK_PEAK / peak;
    for (let i = 0; i < n; i++) out[i] = (out[i] as number) * k;
  }
  return out;
}

const CREAKS = new WeakMap<BaseAudioContext, AudioBuffer>();

/** The context's creak, made once a session (a context). */
export function creakOf(ctx: BaseAudioContext): AudioBuffer {
  let b = CREAKS.get(ctx);
  if (b === undefined) {
    const samples = creakSamples(ctx.sampleRate);
    b = ctx.createBuffer(1, samples.length, ctx.sampleRate);
    b.getChannelData(0).set(samples);
    CREAKS.set(ctx, b);
  }
  return b;
}

const NOISES = new WeakMap<BaseAudioContext, AudioBuffer>();
const KNOCKS = new WeakMap<BaseAudioContext, AudioBuffer>();
const MINES = new WeakMap<BaseAudioContext, AudioBuffer>();

/** The context's noise, made once. */
function noiseOf(ctx: BaseAudioContext): AudioBuffer {
  let b = NOISES.get(ctx);
  if (b === undefined) {
    const n = Math.round(NOISE_S * ctx.sampleRate);
    b = ctx.createBuffer(1, n, ctx.sampleRate);
    const d = b.getChannelData(0);
    const r = stream(NOISE_SEED);
    for (let i = 0; i < n; i++) d[i] = r() * 2 - 1;
    NOISES.set(ctx, b);
  }
  return b;
}

/** The context's knock loop, made once a session (a context). */
function knocksOf(ctx: BaseAudioContext): AudioBuffer {
  let b = KNOCKS.get(ctx);
  if (b === undefined) {
    const samples = knockSamples(ctx.sampleRate);
    b = ctx.createBuffer(1, samples.length, ctx.sampleRate);
    b.getChannelData(0).set(samples);
    KNOCKS.set(ctx, b);
  }
  return b;
}

/** The context's mine loop, made once a session (a context), at the first voice. */
function minesOf(ctx: BaseAudioContext): AudioBuffer {
  let b = MINES.get(ctx);
  if (b === undefined) {
    const samples = mineSamples(ctx.sampleRate);
    b = ctx.createBuffer(1, samples.length, ctx.sampleRate);
    b.getChannelData(0).set(samples);
    MINES.set(ctx, b);
  }
  return b;
}

/** Collects what a builder makes, to stop and let go together. */
class Parts {
  readonly sources: AudioScheduledSourceNode[] = [];
  readonly nodes: AudioNode[] = [];
  gain(ctx: BaseAudioContext, value: number): GainNode {
    const g = ctx.createGain();
    g.gain.value = value;
    this.nodes.push(g);
    return g;
  }
  filter(ctx: BaseAudioContext, type: BiquadFilterType, hz: number, q: number): BiquadFilterNode {
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = hz;
    f.Q.value = q;
    this.nodes.push(f);
    return f;
  }
  /** A looping reader of `buffer`, started. */
  loop(ctx: BaseAudioContext, buffer: AudioBuffer): AudioBufferSourceNode {
    const s = ctx.createBufferSource();
    s.buffer = buffer;
    s.loop = true;
    s.start();
    this.sources.push(s);
    return s;
  }
  /** A sine at `hz`, started. */
  sine(ctx: BaseAudioContext, hz: number): OscillatorNode {
    const o = ctx.createOscillator();
    o.type = "sine";
    o.frequency.value = hz;
    o.start();
    this.sources.push(o);
    return o;
  }
  /** A slow sine of `hz` swinging `param` by `depth` either way. */
  swing(ctx: BaseAudioContext, param: AudioParam, hz: number, depth: number): void {
    const o = this.sine(ctx, hz);
    const d = this.gain(ctx, depth);
    o.connect(d);
    d.connect(param);
  }
  voice(out: AudioNode): VoiceSource {
    const { sources, nodes } = this;
    return {
      output: out,
      stop() {
        for (const s of sources) {
          try {
            s.stop();
          } catch {
            // Already stopped.
          }
          s.disconnect();
        }
        for (const n of nodes) n.disconnect();
      },
    };
  }
}

/** A cabin's radio between stations: band-limited static, its level swung unevenly, a faint whine drifting under it. */
export function radioVoice(ctx: BaseAudioContext): VoiceSource {
  const p = new Parts();
  const out = p.gain(ctx, 1);
  const band = p.filter(ctx, "bandpass", RADIO_BAND_HZ, RADIO_BAND_Q);
  const low = p.filter(ctx, "lowpass", RADIO_LOW_HZ, 0.7);
  const level = p.gain(ctx, RADIO_LEVEL);
  p.loop(ctx, noiseOf(ctx)).connect(band);
  band.connect(low);
  low.connect(level);
  level.connect(out);
  for (let i = 0; i < RADIO_WOBBLE_HZ.length; i++) p.swing(ctx, level.gain, RADIO_WOBBLE_HZ[i] as number, RADIO_WOBBLE_DEPTH[i] as number);
  const whine = p.sine(ctx, RADIO_WHINE_HZ);
  p.swing(ctx, whine.frequency, RADIO_WHINE_DRIFT_HZ, RADIO_WHINE_DRIFT);
  const whineLevel = p.gain(ctx, RADIO_WHINE_LEVEL);
  whine.connect(whineLevel);
  whineLevel.connect(out);
  return p.voice(out);
}

/** A camp's pressure lantern: quiet high-passed noise, a very slight flutter in its level. */
export function lanternVoice(ctx: BaseAudioContext): VoiceSource {
  const p = new Parts();
  const out = p.gain(ctx, 1);
  const high = p.filter(ctx, "highpass", LANTERN_HIGH_HZ, LANTERN_HIGH_Q);
  const level = p.gain(ctx, LANTERN_LEVEL);
  p.loop(ctx, noiseOf(ctx)).connect(high);
  high.connect(level);
  level.connect(out);
  p.swing(ctx, level.gain, LANTERN_FLUTTER_HZ, LANTERN_FLUTTER);
  return p.voice(out);
}

/** A tower's loose shutter in the wind: the knock loop, made once a context. */
export function shutterVoice(ctx: BaseAudioContext): VoiceSource {
  const p = new Parts();
  const out = p.gain(ctx, 1);
  p.loop(ctx, knocksOf(ctx)).connect(out);
  return p.voice(out);
}

/** A mine's entrance: cold air through the boards and a slow drip, the loop made once a context. */
export function mineBreathVoice(ctx: BaseAudioContext): VoiceSource {
  const p = new Parts();
  const out = p.gain(ctx, 1);
  p.loop(ctx, minesOf(ctx)).connect(out);
  return p.voice(out);
}
