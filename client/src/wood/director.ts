import { seedStream } from "./region.js";

export const groan = 2.65; // seconds of axle warning before a toll
export const ringLead = 2; // the phone's one ring before a scripted groan
export const scriptCap = 60; // a scripted hunt never outlasts this
export const scriptFloor = 6; // a scripted hunt runs at least this long, however fast the player gets home
export const firstGapFloor = 25;
export const lengthTop: readonly number[] = [18, 24, 30, 40]; // longest roaming hunt by repairs done

export type Third = 0 | 1 | 2; // 20–50, 50–80, 80–110 s
export type Gap = { seconds: number; third: Third | -1 }; // -1 marks an echo gap of 12–20 s
export type Beat = { step: number; phase: "quiet" | "warn" | "hunt"; script: boolean; real: boolean; seconds: number };

// Weights for [short, mid, long] by repairs done.
const weights: [number, number, number][] = [
  [2, 3, 3],
  [3, 3, 2],
  [4, 3, 1],
  [5, 2, 1],
];

// One stream per draw: seed, step and the draw's own constant are mixed, so adding a draw to one function shifts no other.
function stream(seed: number, step: number, kind: number) {
  let h = Math.imul(seed | 0, 0x9e3779b1) ^ Math.imul((step | 0) + 1, 0x85ebca6b) ^ Math.imul(kind, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  const rng = seedStream(h ^ (h >>> 15));
  rng();
  rng();
  return rng;
}

const clampRepairs = (repairs: number) => Math.max(0, Math.min(3, Math.floor(repairs)));

export function thirdOf(seconds: number): Third | -1 {
  if (seconds < 20) return -1;
  return seconds < 50 ? 0 : seconds < 80 ? 1 : 2;
}

export function drawGap(seed: number, step: number, repairs: number, last: Third | -1, echo: boolean): Gap {
  const rng = stream(seed, step, 101);
  if (echo) return { seconds: 12 + 8 * rng(), third: -1 };
  const w = (weights[clampRepairs(repairs)] ?? weights[0]!).map((x, i) => (i === last ? 0 : x));
  let roll = rng() * w.reduce((a, b) => a + b, 0);
  let third: Third = 2;
  for (const i of [0, 1, 2] as const) {
    if (roll < w[i]!) {
      third = i;
      break;
    }
    roll -= w[i]!;
  }
  if (w[third] === 0) third = w[1]! > 0 ? 1 : 0;
  const seconds = 20 + 30 * third + 30 * rng();
  return { seconds, third: thirdOf(seconds) as Third };
}

export function drawLength(seed: number, step: number, repairs: number): number {
  return 6 + (lengthTop[clampRepairs(repairs)]! - 6) * stream(seed, step, 202)();
}

export function drawFalse(seed: number, step: number, lastFalse: boolean, first: boolean): boolean {
  if (first || lastFalse) return false;
  return stream(seed, step, 303)() < 0.2;
}

export function drawEcho(seed: number, step: number, repairs: number, lastLength: number, lastEcho: boolean): boolean {
  if (repairs < 1 || lastLength > 10 || lastEcho) return false;
  return stream(seed, step, 404)() < 1 / 3;
}
