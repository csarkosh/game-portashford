/**
 * Round and rectangular timber for the trail's drawn things (the shelter, the marker post): a profile in two axes pushed along a line, in a `Cx` frame (`cabinGeometry.ts`; points are `[s, f, y]`, y up). A pole is a regular polygon, a board or a
 * rafter a rectangle, a split billet a half disc. Faces are laid with their own outward direction, so a face is never wound the wrong way, and each side may have a look of its own (bark one way, split wood the other).
 */
import { Cx, type Look } from "./cabinGeometry.js";
import type { Rgb } from "../town/meshBuilder.js";

export type P3 = readonly [number, number, number];
export type Prof = readonly (readonly [number, number])[];
export type Paint = Look | Rgb;

export const sub = (a: P3, b: P3): P3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const add = (a: P3, b: P3): P3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const mul = (a: P3, k: number): P3 => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a: P3, b: P3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: P3, b: P3): P3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const norm = (a: P3): P3 => {
  const l = Math.sqrt(dot(a, a)) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/** A regular polygon of `n` sides and radius `r`, a vertex pointing along the first axis. */
export function roundProfile(n: number, r: number): Prof {
  return Array.from({ length: n }, (_, k): readonly [number, number] => [Math.cos((2 * Math.PI * k) / n) * r, Math.sin((2 * Math.PI * k) / n) * r]);
}

/** A rectangle `2 hw` across (first axis) and `2 hh` deep (second axis, toward `up`). */
export function rectProfile(hw: number, hh: number): Prof {
  return [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]];
}

/** A half disc of radius `r` in `n` bars on the flat side at the second axis's zero, its round side toward `+v`. The first side (k = 0) is the flat one. */
export function halfProfile(n: number, r: number): Prof {
  const out: [number, number][] = [];
  for (let k = 0; k <= n; k++) {
    const a = Math.PI * (1 - k / n);
    out.push([Math.cos(a) * r, Math.sin(a) * r]);
  }
  return out;
}

export type Sides = Paint | ((k: number) => Paint);

/**
 * The prism of `prof` along `a` to `b`: the profile's first axis across (the line crossed with `up`), its second toward `up` (made square to the line). `sides` is a look for every side or a function of the side's number (the side from point
 * k to point k + 1); `skip` lists sides not laid; `capA` and `capB` are the ends' looks (null: not laid).
 */
export function extrude(c: Cx, a: P3, b: P3, up: P3, prof: Prof, sides: Sides, capA: Paint | null, capB: Paint | null = capA, skip: readonly number[] = []): void {
  const d = norm(sub(b, a));
  const v = norm(sub(up, mul(d, dot(up, d))));
  const u = cross(d, v);
  const at = (p: P3, k: number): P3 => {
    const q = prof[k % prof.length] as readonly [number, number];
    return add(p, add(mul(u, q[0]), mul(v, q[1])));
  };
  let cx = 0;
  let cy = 0;
  for (const q of prof) {
    cx += q[0] / prof.length;
    cy += q[1] / prof.length;
  }
  const n = prof.length;
  for (let k = 0; k < n; k++) {
    if (skip.includes(k)) continue;
    const p0 = prof[k] as readonly [number, number];
    const p1 = prof[(k + 1) % n] as readonly [number, number];
    const mx = (p0[0] + p1[0]) / 2 - cx;
    const my = (p0[1] + p1[1]) / 2 - cy;
    const out = add(mul(u, mx), mul(v, my));
    c.face([at(a, k), at(a, k + 1), at(b, k + 1), at(b, k)], out, typeof sides === "function" ? sides(k) : sides);
  }
  if (capB !== null) c.face(Array.from({ length: n }, (_, k) => at(b, k)), d, capB);
  if (capA !== null) c.face(Array.from({ length: n }, (_, k) => at(a, n - 1 - k)), mul(d, -1), capA);
}

/** A round pole from `a` to `b`. */
export function pole(c: Cx, a: P3, b: P3, r: number, n: number, look: Paint, cap: Paint | null = look): void {
  extrude(c, a, b, Math.abs(b[2] - a[2]) > 0.9 * Math.sqrt(dot(sub(b, a), sub(b, a))) ? [1, 0, 0] : [0, 0, 1], roundProfile(n, r), look, cap);
}
