/**
 * TRIAL: a mixed coast, made of the land behind the highway only. Along the coast outside the town's own reach, stretches of foothills (the ground inland of the highway lowered to a gentle ramp) alternate with stretches
 * of today's wall. The highway, its grade line, the town and the seaward side stay as they are.
 *
 * **The stretches.** One boundary per lattice cell of `FOOT_CELL` m, each jittered by up to `FOOT_JITTER` m by a hash of the seed and the cell (so a stretch is 2,600 to 5,600 m between boundaries); the stretches alternate (the
 * stretch that holds the cove is always a wall) and each boundary is eased over `FOOT_EASE` m by a smootherstep. The weight `f` is held at 0 within `FOOT_GUARD` m of the cove and eased in over `FOOT_GUARD_EASE`.
 * `foothillD(z, seed)` is pure in z and the seed: no pass over the coast.
 *
 * **The frame.** `u` (and its slope `uDz`) is what the engine hands `shapeD`: the signed offset from the highway's centre line, `d - d_r`, positive INLAND (`du/dx` = 1; the railroad stands at `u = -16`). The ramp is measured
 * from the road's bed edge: `d = u - ROAD_BED_HALF`.
 *
 * **The ramp.** Its target height is the highway's grade line at the same z plus a rise `RAMP_RISE(d)` whose gradient eases from `RAMP_G0` (a nearly level shoulder) to `RAMP_G1` by a smootherstep between `RAMP_S0` and
 * `RAMP_S1` (the rise is that gradient's closed-form integral). The new ground is a smooth minimum (width `FOOT_SMOOTH`) of the ground the stages before it leave and the target, mixed in by `W = f(z) * in(u) * out(u)`:
 * `in` is 0 on the road's bed and 1 at the corridor's edge (so the corridor still shapes what it holds), `out` is 1 until `FOOT_REACH - FOOT_FADE` and eases to 0 at `FOOT_REACH`, where the ground is the mountain's again.
 * The smooth minimum never exceeds the lower of its two, so the stage only cuts.
 *
 * Simulation code: `+ - * /`, `floor`, `abs`, `min`, `max`, `sqrt` only.
 */
import { COVE_Z, roadGradeAt } from "@csarkosh/engine/sim/olympic";
import { ROAD_BED_HALF, ROAD_CORRIDOR_HALF } from "@csarkosh/engine/sim/road";
import { regs } from "./regs.js";
import type { R2, R3 } from "./regs.js";

export const FOOT_CELL = 4100;
export const FOOT_JITTER = 750;
export const FOOT_EASE = 600;
export const FOOT_GUARD = 1500;
export const FOOT_GUARD_EASE = 600;
export const FOOT_TAG = 0x666f6f74;
/** How far inland of the road's centre line the stage reaches, and how much of that, at the far end, is the ease back into the mountain. */
export const FOOT_REACH = 900;
export const FOOT_FADE = 400;
/** The ramp's gradient at the road (a shoulder), at its steepest, and the distances from the bed edge between which it eases from one to the other. */
export const RAMP_G0 = 0.02;
export const RAMP_G1 = 0.16;
export const RAMP_S0 = 15;
export const RAMP_S1 = 120;
/** The width of the smooth minimum, metres of height: where the mountain stands within this of the ramp the two are blended. */
export const FOOT_SMOOTH = 15;
/** The stage's own version, so a change to its arithmetic is a change of the level id. */
export const FOOT_GROUND = 1;

export const FOOT_TUNABLES: Readonly<Record<string, number>> = {
  FOOT_CELL, FOOT_JITTER, FOOT_EASE, FOOT_GUARD, FOOT_GUARD_EASE, FOOT_TAG, FOOT_REACH, FOOT_FADE, RAMP_G0, RAMP_G1, RAMP_S0, RAMP_S1, FOOT_SMOOTH, FOOT_GROUND,
};

const { floor } = Math;

/** The hash of (seed, k) as a number in [0, 1). */
function hashUnit(seed: number, k: number): number {
  let h = Math.imul(seed ^ FOOT_TAG, 0x85ebca6b);
  h ^= Math.imul(k, 0xcc9e2d51);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h ^= h >>> 13;
  h = Math.imul(h, 0x297a2d39);
  h ^= h >>> 16;
  return (h >>> 8) / 16777216;
}

/** The z of the stretch boundary of lattice cell k. */
export function footBoundary(seed: number, k: number): number {
  return k * FOOT_CELL + (2 * hashUnit(seed, k) - 1) * FOOT_JITTER;
}

/** The index of the stretch (between boundary k and k + 1) that holds z. */
function footStretch(z: number, seed: number): number {
  const k0 = floor(z / FOOT_CELL);
  if (z < footBoundary(seed, k0)) return k0 - 1;
  if (z >= footBoundary(seed, k0 + 1)) return k0 + 1;
  return k0;
}

/** 1 where the stretch between boundary k and k + 1 is foothill, 0 where it is wall: they alternate, and the stretch that holds the cove is a wall. */
function footState(seed: number, k: number): number {
  const kc = footStretch(COVE_Z, seed);
  const pc = kc - 2 * floor(kc / 2);
  const q = k + pc;
  return q - 2 * floor(q / 2);
}

/** The foothill weight along z before the town's guard: value and slope, in `RAW`. */
const RAW = regs<R2>(2);
function footRawInto(z: number, seed: number): void {
  const k = footStretch(z, seed);
  const lo = footBoundary(seed, k);
  const hi = footBoundary(seed, k + 1);
  const cur = footState(seed, k);
  const half = FOOT_EASE / 2;
  let other = -1;
  let t = 0;
  if (z - lo < half) {
    other = footState(seed, k - 1);
    t = (z - lo + half) / FOOT_EASE;
  } else if (hi - z < half) {
    other = footState(seed, k + 1);
    t = (z - hi + half) / FOOT_EASE;
  }
  if (other < 0) {
    RAW[0] = cur;
    RAW[1] = 0;
    return;
  }
  const a = z - lo < half ? other : cur;
  const b = z - lo < half ? cur : other;
  const s = t * t * t * (t * (t * 6 - 15) + 10);
  RAW[0] = a + (b - a) * s;
  RAW[1] = ((b - a) * 30 * t * t * (t - 1) * (t - 1)) / FOOT_EASE;
}

/** Where `foothillInto` leaves the weight and its slope in z. Read at once. */
export const FOOT_R = regs<R2>(2);

/** The foothill weight at z for a world (1 in a foothill stretch, 0 in a wall stretch, a quintic fade between, 0 round the town) and its slope, in `FOOT_R`. */
export function foothillInto(z: number, seed: number): void {
  footRawInto(z, seed);
  const off = z - COVE_Z;
  const az = off < 0 ? -off : off;
  if (az >= FOOT_GUARD + FOOT_GUARD_EASE) {
    FOOT_R[0] = RAW[0];
    FOOT_R[1] = RAW[1];
    return;
  }
  if (az <= FOOT_GUARD) {
    FOOT_R[0] = 0;
    FOOT_R[1] = 0;
    return;
  }
  const t = (az - FOOT_GUARD) / FOOT_GUARD_EASE;
  const g = t * t * t * (t * (t * 6 - 15) + 10);
  const gd = ((30 * t * t * (t - 1) * (t - 1)) / FOOT_GUARD_EASE) * (off < 0 ? -1 : 1);
  FOOT_R[0] = RAW[0] * g;
  FOOT_R[1] = RAW[1] * g + RAW[0] * gd;
}

/** `foothillInto` as a record: the weight and its slope in z. */
export function foothillD(z: number, seed: number): { v: number; dz: number } {
  foothillInto(z, seed);
  return { v: FOOT_R[0], dz: FOOT_R[1] };
}

/** Where `footWeightInto` leaves the stage's weight `W` and its partials in x and z. Read at once. */
export const FOOT_W_R = regs<R3>(3);

/**
 * The stage's weight at a point of offset `u` (slope `uDz`) from the highway's centre, with its partials in x and z, in `FOOT_W_R`; false, writing nothing, where it is 0 (the seaward side and the road's
 * bed, beyond `FOOT_REACH`, wall stretches, round the town): the ground there is nobody's but the stages before.
 */
export function footWeightInto(seed: number, z: number, u: number, uDz: number): boolean {
  if (u <= ROAD_BED_HALF || u >= FOOT_REACH) return false;
  foothillInto(z, seed);
  const f = FOOT_R[0];
  const fDz = FOOT_R[1];
  if (f === 0 && fDz === 0) return false;
  let inV = 1;
  let inD = 0;
  if (u < ROAD_CORRIDOR_HALF) {
    const t = (u - ROAD_BED_HALF) / (ROAD_CORRIDOR_HALF - ROAD_BED_HALF);
    inV = t * t * t * (t * (t * 6 - 15) + 10);
    inD = (30 * t * t * (t - 1) * (t - 1)) / (ROAD_CORRIDOR_HALF - ROAD_BED_HALF);
  }
  let outV = 1;
  let outD = 0;
  const o0 = FOOT_REACH - FOOT_FADE;
  if (u > o0) {
    const t = (u - o0) / FOOT_FADE;
    outV = 1 - t * t * t * (t * (t * 6 - 15) + 10);
    outD = (-30 * t * t * (t - 1) * (t - 1)) / FOOT_FADE;
  }
  const wu = inV * outV;
  if (wu === 0 && f === 0) return false;
  const wuD = inD * outV + inV * outD;
  FOOT_W_R[0] = f * wu;
  FOOT_W_R[1] = f * wuD;
  FOOT_W_R[2] = fDz * wu + f * wuD * uDz;
  return true;
}

/** The ramp's rise over the bed edge at distance `d` from it (`RAMP[0]`) and its gradient there (`RAMP[1]`). */
const RAMP = regs<R2>(2);
function rampInto(d: number): void {
  const len = RAMP_S1 - RAMP_S0;
  const dg = RAMP_G1 - RAMP_G0;
  if (d <= RAMP_S0) {
    RAMP[0] = RAMP_G0 * d;
    RAMP[1] = RAMP_G0;
    return;
  }
  if (d >= RAMP_S1) {
    // the integral of the smootherstep over [0, 1] is 1/2.
    RAMP[0] = RAMP_G0 * d + dg * (len * 0.5 + (d - RAMP_S1));
    RAMP[1] = RAMP_G1;
    return;
  }
  const t = (d - RAMP_S0) / len;
  const t2 = t * t;
  // the integral of 6t^5 - 15t^4 + 10t^3 is t^6 - 3t^5 + 2.5t^4.
  RAMP[0] = RAMP_G0 * d + dg * len * (t2 * t2 * (t2 - 3 * t + 2.5));
  RAMP[1] = RAMP_G0 + dg * (t2 * t * (t * (t * 6 - 15) + 10));
}

/** Where `footGroundInto` leaves the ground with the foothills laid over it. Read at once. */
export const FOOT_GROUND_R = regs<R3>(3);

/**
 * The ground with the foothills laid over it: `h`, `dx`, `dz` the ground the earlier stages leave at a point of offset `u` (slope `uDz`); in `FOOT_GROUND_R` a smooth minimum of it and the ramp, mixed in by the
 * stage's weight, with exact partials. Answers false, writing nothing, where the weight is 0.
 */
export function footGroundInto(seed: number, z: number, u: number, uDz: number, h: number, dx: number, dz: number): boolean {
  if (!footWeightInto(seed, z, u, uDz)) return false;
  const wV = FOOT_W_R[0];
  const wDx = FOOT_W_R[1];
  const wDz = FOOT_W_R[2];
  const grade = roadGradeAt(seed, z);
  rampInto(u - ROAD_BED_HALF);
  const th = grade.h + RAMP[0];
  const tDx = RAMP[1];
  const tDz = grade.dz + RAMP[1] * uDz;
  const diff = h - th;
  const ad = diff < 0 ? -diff : diff;
  let mh: number;
  let mDx: number;
  let mDz: number;
  if (ad >= FOOT_SMOOTH) {
    if (diff < 0) {
      mh = h;
      mDx = dx;
      mDz = dz;
    } else {
      mh = th;
      mDx = tDx;
      mDz = tDz;
    }
  } else {
    // the polynomial smooth minimum: min - k hh^2 / 4, hh = (k - |a - b|) / k; its partials are `(1 - hh/2)` of the lower's and `hh/2` of the other's.
    const hh = (FOOT_SMOOTH - ad) / FOOT_SMOOTH;
    const lowIsH = diff < 0;
    mh = (lowIsH ? h : th) - (FOOT_SMOOTH * hh * hh) / 4;
    const lowDx = lowIsH ? dx : tDx;
    const lowDz = lowIsH ? dz : tDz;
    const otherDx = lowIsH ? tDx : dx;
    const otherDz = lowIsH ? tDz : dz;
    mDx = lowDx + (hh / 2) * (otherDx - lowDx);
    mDz = lowDz + (hh / 2) * (otherDz - lowDz);
  }
  const cut = mh - h;
  FOOT_GROUND_R[0] = h + wV * cut;
  FOOT_GROUND_R[1] = dx + wDx * cut + wV * (mDx - dx);
  FOOT_GROUND_R[2] = dz + wDz * cut + wV * (mDz - dz);
  return true;
}

/**
 * The cliff bands' keep with the foothills in it: `v` (and its partials) the keep the other stages answer, `1 - W` of it where the stage is at work, so the bands the engine lays on the mountain are kept off the ground
 * the stage lowers (the ramp is its own slope; the bands' terraces, cut through the ramp's meeting with the mountain, would be steps). Answers the keep itself, the same object, where the weight is 0.
 */
export function footKeepD<K extends { readonly v: number; readonly dx: number; readonly dz: number }>(seed: number, u: number, uDz: number, z: number, keep: K): K | { v: number; dx: number; dz: number } {
  if (!footWeightInto(seed, z, u, uDz)) return keep;
  const k = 1 - FOOT_W_R[0];
  return {
    v: keep.v * k,
    dx: keep.dx * k - keep.v * FOOT_W_R[1],
    dz: keep.dz * k - keep.v * FOOT_W_R[2],
  };
}
