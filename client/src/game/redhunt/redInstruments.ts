/**
 * The hunt's effect instruments, rendered off the page's thread: the bell, the axle's groan, the field phone's ring, the steps and brush of the wood, the
 * crackle, the swell under the hunt, the Sexton's bellow and the two strikes of a capture. The recipes are the live game's (`wood/instruments.worker.ts`,
 * where `bronze`, `friction` and `telephone` are local to a worker and cannot be imported), copied here so both workers can name them; the rest are the
 * shared renderers it calls. Pure: sample arrays in, sample arrays out, nothing of the page.
 */
import { seeded, type Stereo } from "../coldOpen/sound/dsp.js";
import { renderCrackle } from "../coldOpen/sound/crackle.js";
import { renderRoar } from "../coldOpen/sound/roar.js";
import { renderStep } from "../coldOpen/sound/steps.js";
import { renderSwell } from "../coldOpen/sound/swell.js";
import { phoneRingSeconds } from "../../wood/region.js";
import { renderStrike } from "../../wood/strike.js";

const rate = 32000;

/** A single clapper exciting slightly split modes of a dented shell; the lip dies away before the lower, beating hum. */
export function bronze(seed: number): Stereo {
  const rand = seeded(seed);
  const left = new Float32Array(rate * 10), right = new Float32Array(left.length);
  for (const [frequency, drop, weight] of [
    [82, 3.6, 0.17], [165, 3.14, 0.29], [196, 2.53, 0.18], [247, 2.11, 0.12], [331, 2.65, 0.35], [440, 1.47, 0.17],
    [495, 1.36, 0.09], [681, 1.12, 0.14], [895, 0.79, 0.13], [1428, 0.52, 0.12], [2257, 0.27, 0.095], [3401, 0.13, 0.07],
  ] as const) {
    for (const sign of [-1, 1]) {
      const phase = rand() * Math.PI, step = (2 * Math.PI * (frequency + sign * (0.12 + rand() * frequency * 0.00142))) / rate;
      const decay = Math.exp(-1 / (rate * drop));
      let amp = weight * 0.76;
      for (let i = 0; i < left.length; i++) {
        const sample = amp * Math.sin(phase + i * step);
        left[i]! += sample * (1 + 0.12 * sign);
        right[i]! += sample * (1 - 0.12 * sign);
        amp *= decay;
      }
    }
  }
  for (let i = 0; i < left.length; i++) {
    const t = i / rate;
    const attack = Math.min(1, t * 400, (10 - t) * 1.5);
    const tap = (rand() - 0.5) * Math.exp(-t * 77) * 0.21;
    left[i] = attack * Math.tanh(left[i]! + tap);
    right[i] = attack * Math.tanh(right[i]! + tap);
  }
  return { left, right, sampleRate: rate };
}

/** Damped resonances excited by continuous friction: the axle flexes under load and falls silent just before the bronze strikes; the brush is a foot through the undergrowth. */
export function friction(seed: number, kind: "axle" | "brush"): Stereo {
  const rand = seeded(seed), axle = kind === "axle";
  const length = Math.round(rate * (axle ? 2.36 : 0.72));
  const channel = (): Float32Array<ArrayBuffer> => {
    const wave = new Float32Array(length);
    for (const [frequency, bandwidth, gain] of (axle
      ? [[79, 17, 0.26], [163, 8, 0.12], [229, 13, 0.13], [518, 7, 0.073], [1770, 421, 0.042]]
      : [[103, 42, 0.17], [285, 220, 0.16], [938, 376, 0.095], [2442, 1321, 0.083]]) as [number, number, number][]) {
      let a = 0, b = 0, energy = 0;
      const r = Math.exp((-Math.PI * bandwidth) / rate), partial = new Float32Array(length);
      for (let i = 0; i < length; i++) {
        const t = i / rate;
        const f = frequency * (axle ? 1 - 0.13 * Math.cos(1.81 * t) + 0.013 * Math.sin(13 * t) : 1);
        const x = 2 * r * Math.cos((Math.PI * 2 * f) / rate) * a - r * r * b + rand() - 0.5;
        b = a;
        a = x;
        energy += x * x;
        partial[i] = x;
      }
      const level = gain / Math.sqrt(energy / length);
      for (let i = 0; i < length; i++) wave[i]! += partial[i]! * level;
    }
    let drift = 0;
    for (let i = 0; i < length; i++) {
      const t = i / rate, u = i / length;
      drift = drift * 0.998 + 0.002 * (rand() - 0.5);
      const env = axle ? Math.pow(Math.sin(Math.PI * u), 1.22) * (0.51 + 0.43 * u) : Math.min(1, t * 15) * Math.exp(-5 * t);
      wave[i] = Math.tanh(wave[i]! * env * (1 + drift * 13)) * Math.min(1, (1 - u) * 9);
    }
    return wave;
  };
  return { left: channel(), right: channel(), sampleRate: rate };
}

/** A sprung striker alternating between the two steel cups of the field phone. */
export function telephone(): Stereo {
  const rand = seeded(707), left = new Float32Array(phoneRingSeconds * rate), right = new Float32Array(left.length);
  for (let n = 0; n < 29; n++) {
    const start = Math.floor(rate * (n * 0.047 + 0.003 * rand()));
    const f = n % 2 ? 824 : 736;
    for (const [ratio, decay, gain] of [[1, 0.092, 0.14], [1.51, 0.055, 0.08], [2.73, 0.074, 0.1], [4.28, 0.032, 0.054], [6.1, 0.014, 0.034]] as const) {
      const phase = rand() * Math.PI;
      for (let j = start; j < left.length && j < start + rate * 0.54; j++) {
        const t = (j - start) / rate;
        const x = gain * Math.exp(-t / decay) * Math.min(1, t * 1120) * Math.sin(t * Math.PI * 2 * f * ratio + phase);
        left[j]! += x;
        right[j]! += x * (n % 2 ? 1.12 : 0.89);
      }
    }
  }
  return { left, right, sampleRate: rate };
}

/** Every effect's buffer by the name the live mix plays it under (`wood/instruments.worker.ts`). */
export function redEffects(): Record<string, Stereo> {
  const bank: Record<string, Stereo> = { crackle: renderCrackle(rate, 4751), swell: renderSwell(rate, 4751) };
  for (let i = 0; i < 4; i++) {
    bank["wood" + i] = renderStep({ variant: i, surface: "wood", foot: i % 2 ? "left" : "right", weight: 0.35 }, rate);
    bank["soil" + i] = renderStep({ variant: i, surface: i % 2 ? "grass" : "gravel", foot: i % 2 ? "left" : "right", weight: 0.46 }, rate);
    bank["brush" + i] = friction(81 + i, "brush");
  }
  bank.axle = friction(57, "axle");
  bank.bellow = renderRoar(rate, 9643);
  bank.sexton = renderStrike("sexton");
  bank.shadow = renderStrike("shadow");
  bank.phone = telephone();
  bank.bell = bronze(958);
  return bank;
}
