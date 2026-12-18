import { bandPass, finishWork, GRAIN, seeded, smoothNoise, tick, type Stereo, type Work } from "../../coldOpen/sound/dsp.js";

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
