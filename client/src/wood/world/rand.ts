import { seedStream } from "../region.js";

export const KIND = { layout: 11, place: 12, trails: 13, trees: 14, puzzle: 15, barred: 16, paths: 17, marks: 18, glade: 19, dense: 20, pursuit: 21 } as const;

// One stream per stage: seed, salt and the stage's own constant are mixed, built like director.ts's.
export function stream(seed: number, kind: number, salt = 0): () => number {
  let h = Math.imul(seed | 0, 0x9e3779b1) ^ Math.imul((salt | 0) + 1, 0x85ebca6b) ^ Math.imul(kind, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  const rng = seedStream(h ^ (h >>> 15));
  rng();
  rng();
  return rng;
}

export function pick<T>(next: () => number, list: readonly T[]): T {
  return list[Math.floor(next() * list.length)] as T;
}

// Whole numbers, both ends included.
export function between(next: () => number, low: number, high: number): number {
  return low + Math.floor(next() * (high - low + 1));
}

export function dist(a: { x: number; z: number }, b: { x: number; z: number }): number {
  const dx = a.x - b.x,
    dz = a.z - b.z;
  return Math.sqrt(dx * dx + dz * dz);
}
