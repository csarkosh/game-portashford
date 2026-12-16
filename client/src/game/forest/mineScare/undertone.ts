/** A three-part score for the workings. The lengths of the parts differ,
 * so a return of the rail motif falls on a different chord underneath. */
import { bandPass, finishWork, GRAIN, seeded, smoothNoise, tick, type Stereo, type Work } from "../../coldOpen/sound/dsp.js";
import { CASE } from "../mineInside/case.js";
import { SNEAK } from "../mineInside/stealth.js";

export const PARTS = ["foundation", "bow", "rail"] as const;
type Part = typeof PARTS[number];

// Render a single bowed or struck note per part, once. Two slightly
// different strings, a shared body, and diffuse returns off the rock.
// All partials are below 6 kHz, even when transposed up a fifth.
export function* voice(part: Part): Work<Stereo> {
  const rate = 22050;
  const steel = part === "rail", bass = part === "foundation";
  const seconds = steel ? 9 : bass ? 16 : 13;
  const length = rate * seconds;
  const left = new Float64Array(length), right = new Float64Array(length);
  const rand = seeded(bass ? 279 : steel ? 907 : 616);
  const sway = smoothNoise(rand, .63, rate), tension = smoothNoise(rand, 4.1, rate);
  const bridge = bandPass(bass ? 235 : 492, 3.5, rate);
  const frequency = (2 * Math.PI * (steel ? 293.665 : bass ? 73.416 : 146.832)) / rate;
  let a = 0, b = 0, echoL = 0, echoR = 0, peak = 0;
  for (let start = 0; start < length; start += GRAIN) {
    const end = Math.min(length, start + GRAIN);
    for (let i = start; i < end; i++) {
      const t = i / rate, drift = sway(), grain = tension();
      const bend = steel ? 0 : .0018 * drift + .00063 * grain;
      a += frequency * (1 + bend);
      b += frequency * (1.0021 - bend * .78);
      // Slow bow changes. The quieter high harmonics emerge under pressure.
      const pressure = .67 + .13 * drift + .09 * grain;
      const rasp = tick(bridge, rand() * 2 - 1);
      let directL: number, directR: number;
      if (steel) {
        const tone = Math.sin(a) + .47 * Math.sin(b) + .42 * Math.sin(2.012 * a) * Math.exp(-.81 * t)
          + .16 * Math.sin(4.163 * a) * Math.exp(-1.92 * t) + rasp * .12 * Math.exp(-4 * t);
        directL = tone * (1 - Math.exp(-11 * t)) * Math.exp(-.53 * t);
        directR = .66 * directL + (left[i - 411] ?? 0) * .34;
      } else {
        const hair = pressure * (.16 * Math.sin(3 * a) + .089 * Math.sin(5 * b) + .046 * Math.sin(7 * a) + .048 * rasp);
        const chest = .55 * Math.sin(a) + .27 * Math.sin(b * 2) + .19 * Math.sin(3 * b) + hair;
        const alto = .49 * Math.sin(b) + .24 * Math.sin(2 * a) + pressure * (.1 * Math.sin(4 * a) + .09 * Math.sin(6 * b));
        const attack = Math.min(1, t / (bass ? 2.1 : 3.1));
        const release = Math.min(1, (seconds - t) / (bass ? 6 : 5));
        const arc = (.81 + .25 * pressure) * Math.sin(attack * Math.PI / 2) * release * release * (3 - 2 * release);
        directL = arc * (chest + .53 * alto);
        directR = arc * (alto + .68 * chest);
      }
      echoL += .34 * (.34 * (right[i - 1469] ?? 0) - .26 * (left[i - 2039] ?? 0) + .21 * (right[i - 3881] ?? 0) - echoL);
      echoR += .31 * (.31 * (left[i - 1103] ?? 0) + .28 * (right[i - 2411] ?? 0) - .23 * (left[i - 3163] ?? 0) - echoR);
      const tail = Math.min(1, (length - i - 1) / (rate * .35));
      left[i] = tail * (directL + echoL);
      right[i] = tail * (directR + echoR);
      peak = Math.max(peak, Math.abs(left[i]!), Math.abs(right[i]!));
    }
    yield end - start;
  }
  return yield* finishWork(left, right, .78 / peak, rate);
}

// Seconds until the next entrance, semitones from D, relative weight.
// D–E flat–A returns in inversion on the long descent. The bow introduces
// close intervals only as tension rises. No beat under the player's steps.
type Note = readonly [number, number, number];
const LINES: readonly (readonly Note[])[] = [
  [[10,0,1],[8,-5,.78],[11,0,.91],[12,-2,.8],[10,-4,.76],[9,-5,.96],
   [13,0,.91],[10,3,.8],[8,1,.78],[12,0,1],[9,-5,.83],[12,-2,.74],[11,-5,.9]],
  [[6,7,.82],[9,1,.62],[8,0,.85],[7,5,.63],[11,3,.7],[10,-2,.82],
   [7,0,.75],[9,1,.66],[6,5,.57],[11,0,.86],[9,-5,.81]],
  [[3.6,0,.92],[5.1,1,.58],[17.3,-5,.79],[6,-5,.57],[19,-2,.68],
   [4.3,3,.78],[3.9,1,.53],[21.8,0,.65],[9,-5,.76],[15,0,.56]],
];

export class MineMusic {
  private buses: GainNode[] = [];
  private main: GainNode | null = null;
  private next = new Float64Array(3);
  private index = new Uint8Array(3);
  private targets = new Float64Array(3);
  private volume = -1;
  private previous = -1;
  private finale = false;

  constructor(private readonly buffer: (name: string) => AudioBuffer | null) {}

  private mix(i: number, level: number, time: number): void {
    if (Math.abs(level - this.targets[i]!) < .004) return;
    const rise = level > this.targets[i]!;
    this.targets[i] = level;
    this.buses[i]!.gain.setTargetAtTime(level, time, rise ? .65 : 1.8);
  }

  frame(ctx: AudioContext, out: AudioNode, quiet: boolean, calm: boolean): void {
    const time = ctx.currentTime;
    if (!this.main) {
      if (CASE.paused || !this.buffer("foundation")) return;
      this.main = ctx.createGain();
      this.main.connect(out);
      this.targets.fill(0);
      for (let i = 0; i < PARTS.length; i++) {
        const bus = ctx.createGain();
        bus.gain.value = 0;
        bus.connect(this.main);
        this.buses.push(bus);
        this.next[i] = time + (i === 0 ? 0 : i === 1 ? 1.2 : 3.6);
        this.index[i] = CASE.visit === 2 ? 5 : 0;
      }
    }
    const ending = CASE.final;
    // Carry the harmony across the first two blackouts. Reserve silence
    // for the final lunge, a catch or the end of the empty return ride.
    const cut = (quiet && !ending) || SNEAK.caught > 0 || CASE.paused || (ending && CASE.film > (CASE.visit === 2 ? 7 : 14.3));
    const level = cut ? 0 : (calm ? .72 : 1) * (quiet ? .38 : 1);
    if (this.volume !== level) {
      this.volume = level;
      this.main.gain.setTargetAtTime(level, time, cut ? .066 : quiet ? .19 : .49);
    }
    if (CASE.paused) {
      this.previous = -1;
      return;
    }
    if (this.previous < 0 || time - this.previous > 2) {
      // Never play through missed bars in a burst after a suspension.
      for (let i = 0; i < 3; i++) if (this.next[i]! < time) this.next[i] = time + i * 1.1;
    }
    this.previous = time;
    if (ending && !this.finale) {
      this.finale = true;
      // Sustain the bass already in progress instead of hitting the same
      // pitch twice when the player calls the cage on its first note.
      this.next[0] = Math.min(this.next[0]!, time + 5);
      this.next[1] = time + 3;
      this.next[2] = time + 2.65;
      this.index.fill(0);
    }
    const guarded = SNEAK.room >= 0;
    const threat = ending ? .84 : guarded ? (SNEAK.hidden ? .18 : SNEAK.resting ? .43 : .66) + SNEAK.alarm * .54 : .1;
    const depth = Math.min(1, CASE.progress / 410);
    this.mix(0, .146 + depth * .047, time);
    this.mix(1, .014 + .14 * threat, time);
    this.mix(2, .048 + CASE.space * .04 + (ending ? .046 : 0), time);
    for (let i = 0; i < PARTS.length; i++) {
      if (this.next[i]! > time + .12) continue;
      const sample = this.buffer(PARTS[i]!);
      if (!sample) continue;
      const line = LINES[i]!, n = this.index[i]!;
      const note = line[n]!;
      const start = Math.max(time, this.next[i]!);
      this.next[i] = start + note[0];
      this.index[i] = (n + 1) % line.length;
      const source = ctx.createBufferSource(), gain = ctx.createGain();
      source.buffer = sample;
      source.playbackRate.value = 2 ** (note[1] / 12);
      gain.gain.value = note[2];
      source.connect(gain).connect(this.buses[i]!);
      source.onended = () => { source.disconnect(); gain.disconnect(); };
      source.start(start);
    }
  }

  leave(): void {
    this.main?.disconnect();
    this.main = null;
    this.buses.length = 0;
    this.previous = this.volume = -1;
    this.finale = false;
  }
}
