/**
 * The mixed coast: along the coast outside the town's own reach, stretches of foothills (the land inland of the highway cut down to a benched slope) alternate with stretches of the mountain's wall as the engine
 * makes it. The highway, its grade line, the seaward side, the wall stretches, the town and the valleys' own ground stay as they are.
 *
 * **The stretches.** One boundary per lattice cell of `FOOT_CELL` m, each jittered by up to `FOOT_JITTER` m by a hash of the seed and the cell (so a stretch is 2,600 to 5,600 m between boundaries); the stretches alternate (the
 * stretch that holds the cove is always a wall) and each boundary is eased over `FOOT_EASE` m by a smootherstep. The weight `f` is held at 0 within `FOOT_GUARD` m of the cove and eased in over `FOOT_GUARD_EASE`, and
 * taken down by `vk` round each valley: 0 within `FOOT_VALLEY_KEEP` (400) m of the valley's mouth along z, eased in over `FOOT_VALLEY_EASE` (300): the valley's axis wanders 350 m at most, so its river and the first 3 km of its road lie inside it. Without the keep the roads inland of three of the four test worlds' valleys read different ground; with 200 + 200 and with this they read exactly main's.
 * `foothillD(z, seed)` is pure in z and the seed: no pass over the coast.
 *
 * **The frame.** `u` (and its slope `uDz`) is what the engine hands `shapeD`: the signed offset from the highway's centre line, `d - d_r`, positive INLAND (`du/dx` = 1; the railroad stands at `u = -16`). The slope is measured
 * from the road's bed edge: `d = u - ROAD_BED_HALF`.
 *
 * **The target.** Its height is the highway's grade line at the same z plus `RAMP(d)` plus `BENCH(d, z)`. `RAMP` is the mean slope's rise: its gradient eases from `RAMP_G0` (a nearly level shoulder) to `RAMP_G1` between
 * `RAMP_S0` and `RAMP_S1`, and on to `RAMP_G2` between `RAMP_S2` and `RAMP_S3`, each by a smootherstep (the rise is the closed-form integral), so the slope keeps rising toward the mountain and finds it. `BENCH` is
 * the slope's terraces: `A(z) e(d) Q(theta)`, where `theta = d / BENCH_P + BENCH_PHASE phi(z)` (a phase wandering along the road by a noise of the engine's with exact derivatives), `Q` is the periodic residual of a staircase
 * (`St(frac) - frac`, `St` a smootherstep over `BENCH_C0` to `BENCH_C1` of the period) and `e` the envelope that brings the terraces in over `BENCH_IN0` to `BENCH_IN1` and out over `BENCH_OUT0` to `BENCH_OUT1`. The terraces add
 * and take nothing from the mean: a bench's gradient is about `RAMP_G1 - A / BENCH_P` (0.06 to 0.08), a rise's up to about 0.30. `A(z)` is `BENCH_A` varied by `BENCH_A_VARY` of it by a second noise.
 *
 * **The new ground.** A smooth minimum (width `FOOT_SMOOTH`) of the ground the stages before it leave and the target, mixed in by `W = f(z) * in(u) * out(u)`: `in` is 0 on the road's bed and 1 at the corridor's edge (so the
 * corridor still shapes what it holds), `out` is 1 until `FOOT_REACH - FOOT_FADE` and eases to 0 at `FOOT_REACH`, far out, where the ground is the mountain's again (it bounds the work: the cut ground meets the mountain
 * where the rising target does, well before). The smooth minimum never exceeds the lower of its two, so the stage only cuts.
 *
 * Simulation code: `+ - * /`, `floor`, `abs`, `min`, `max`, `sqrt` only; the noise is the engine's `fbm2dInto`.
 */
import { COVE_Z, inlandRoadValley, roadGradeAt, valleyZAt } from "@csarkosh/engine/sim/olympic";
import { NOISE, fbm2dInto } from "@csarkosh/engine/sim/field";
import { ROAD_BED_HALF, ROAD_CORRIDOR_HALF } from "@csarkosh/engine/sim/road";
import { regs } from "./regs.js";
import type { R2, R3 } from "./regs.js";

export const FOOT_CELL = 4100;
export const FOOT_JITTER = 750;
export const FOOT_EASE = 600;
export const FOOT_GUARD = 1500;
export const FOOT_GUARD_EASE = 600;
export const FOOT_TAG = 0x666f6f74;
/** The valley's own ground (its river, its road inland: the axis wanders 350 m at most) is left alone within this many metres of z of its mouth, and the stage is eased in over `FOOT_VALLEY_EASE`. */
export const FOOT_VALLEY_KEEP = 400;
export const FOOT_VALLEY_EASE = 300;
/** How far inland of the road's centre line the stage reaches, and how much of that, at the far end, is the ease back into the mountain. */
export const FOOT_REACH = 2200;
export const FOOT_FADE = 600;
/** The mean slope's gradient at the road (a shoulder), where it settles (`RAMP_G1`, from `RAMP_S0` to `RAMP_S1` m from the bed edge) and where it goes on to (`RAMP_G2`, from `RAMP_S2` to `RAMP_S3`). */
export const RAMP_G0 = 0.02;
export const RAMP_G1 = 0.14;
export const RAMP_G2 = 0.3;
export const RAMP_S0 = 15;
export const RAMP_S1 = 120;
export const RAMP_S2 = 350;
export const RAMP_S3 = 800;
/** The terraces: the period across the slope (m), the height they stand off the mean (m) and how much of it a second noise varies, the share of a period each rise spans (from `BENCH_C0` to `BENCH_C1`), the phase's wander (periods) and the two noises' wavelengths along the road (m). */
export const BENCH_P = 100;
export const BENCH_A = 8;
export const BENCH_A_VARY = 0.25;
export const BENCH_C0 = 0.125;
export const BENCH_C1 = 0.875;
export const BENCH_PHASE = 0.5;
export const BENCH_PHASE_WAVE = 700;
export const BENCH_A_WAVE = 450;
/** Where the terraces come in and go out (m from the bed edge). */
export const BENCH_IN0 = 30;
export const BENCH_IN1 = 150;
export const BENCH_OUT0 = 400;
export const BENCH_OUT1 = 700;
/** The noises' own salts (never renumbered). */
export const BENCH_PHASE_SALT = 0x62656e63;
export const BENCH_A_SALT = 0x726f6c6c;
/** The width of the smooth minimum, metres of height: where the mountain stands within this of the target the two are blended. */
export const FOOT_SMOOTH = 15;
/** The stage's own version, so a change to its arithmetic is a change of the level id. */
export const FOOT_GROUND = 1;

export const FOOT_TUNABLES: Readonly<Record<string, number>> = {
  FOOT_CELL, FOOT_JITTER, FOOT_EASE, FOOT_GUARD, FOOT_GUARD_EASE, FOOT_TAG, FOOT_VALLEY_KEEP, FOOT_VALLEY_EASE, FOOT_REACH, FOOT_FADE,
  RAMP_G0, RAMP_G1, RAMP_G2, RAMP_S0, RAMP_S1, RAMP_S2, RAMP_S3,
  BENCH_P, BENCH_A, BENCH_A_VARY, BENCH_C0, BENCH_C1, BENCH_PHASE, BENCH_PHASE_WAVE, BENCH_A_WAVE, BENCH_IN0, BENCH_IN1, BENCH_OUT0, BENCH_OUT1, BENCH_PHASE_SALT, BENCH_A_SALT,
  FOOT_SMOOTH, FOOT_GROUND,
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
  if (az <= FOOT_GUARD) {
    FOOT_R[0] = 0;
    FOOT_R[1] = 0;
    return;
  }
  if (az >= FOOT_GUARD + FOOT_GUARD_EASE) {
    FOOT_R[0] = RAW[0];
    FOOT_R[1] = RAW[1];
  } else {
    const t = (az - FOOT_GUARD) / FOOT_GUARD_EASE;
    const g = t * t * t * (t * (t * 6 - 15) + 10);
    const gd = ((30 * t * t * (t - 1) * (t - 1)) / FOOT_GUARD_EASE) * (off < 0 ? -1 : 1);
    FOOT_R[0] = RAW[0] * g;
    FOOT_R[1] = RAW[1] * g + RAW[0] * gd;
  }
  // The valley's own ground: left alone round its mouth.
  if (FOOT_R[0] === 0 && FOOT_R[1] === 0) return;
  valleyKeepInto(z, seed);
  const kv = KEEP_R[0];
  const kd = KEEP_R[1];
  FOOT_R[1] = FOOT_R[1] * kv + FOOT_R[0] * kd;
  FOOT_R[0] = FOOT_R[0] * kv;
}

/** Where `valleyKeepInto` leaves the factor (0 at a valley's mouth, 1 away from it) and its slope in z. */
const KEEP_R = regs<R2>(2);
/** The valley asked of last: the seed, its index and its mouth's z. */
const KEPT_VALLEY = new Float64Array(3).fill(NaN);
function valleyKeepInto(z: number, seed: number): void {
  const k = inlandRoadValley(seed, z);
  if (KEPT_VALLEY[0] !== seed || KEPT_VALLEY[1] !== k) {
    const zk = valleyZAt(seed, k);
    KEPT_VALLEY[0] = seed;
    KEPT_VALLEY[1] = k;
    KEPT_VALLEY[2] = zk === null ? Infinity : zk;
  }
  const off = z - (KEPT_VALLEY[2] as number);
  const a = off < 0 ? -off : off;
  if (a >= FOOT_VALLEY_KEEP + FOOT_VALLEY_EASE) {
    KEEP_R[0] = 1;
    KEEP_R[1] = 0;
    return;
  }
  if (a <= FOOT_VALLEY_KEEP) {
    KEEP_R[0] = 0;
    KEEP_R[1] = 0;
    return;
  }
  const t = (a - FOOT_VALLEY_KEEP) / FOOT_VALLEY_EASE;
  KEEP_R[0] = t * t * t * (t * (t * 6 - 15) + 10);
  KEEP_R[1] = ((30 * t * t * (t - 1) * (t - 1)) / FOOT_VALLEY_EASE) * (off < 0 ? -1 : 1);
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

/** A smootherstep of `d` between `a` and `b`: its value in `STEP[0]` and its slope in d in `STEP[1]`. */
const STEP = regs<R2>(2);
function stepInto(d: number, a: number, b: number): void {
  if (d <= a) {
    STEP[0] = 0;
    STEP[1] = 0;
    return;
  }
  if (d >= b) {
    STEP[0] = 1;
    STEP[1] = 0;
    return;
  }
  const t = (d - a) / (b - a);
  STEP[0] = t * t * t * (t * (t * 6 - 15) + 10);
  STEP[1] = (30 * t * t * (t - 1) * (t - 1)) / (b - a);
}

/** The integral from `a` of the smootherstep between `a` and `b`, at `d`: `t^6 - 3t^5 + 2.5t^4` of the length inside it and half the length and the distance past it beyond. */
function stepIntegral(d: number, a: number, b: number): number {
  if (d <= a) return 0;
  const len = b - a;
  if (d >= b) return len * 0.5 + (d - b);
  const t = (d - a) / len;
  const t2 = t * t;
  return len * (t2 * t2 * (t2 - 3 * t + 2.5));
}

/** The mean slope's rise over the bed edge at distance `d` from it (`RAMP[0]`) and its gradient there (`RAMP[1]`). */
const RAMP = regs<R2>(2);
function rampInto(d: number): void {
  RAMP[0] = RAMP_G0 * d + (RAMP_G1 - RAMP_G0) * stepIntegral(d, RAMP_S0, RAMP_S1) + (RAMP_G2 - RAMP_G1) * stepIntegral(d, RAMP_S2, RAMP_S3);
  stepInto(d, RAMP_S0, RAMP_S1);
  const g1 = STEP[0];
  stepInto(d, RAMP_S2, RAMP_S3);
  RAMP[1] = RAMP_G0 + (RAMP_G1 - RAMP_G0) * g1 + (RAMP_G2 - RAMP_G1) * STEP[0];
}

/** The terraces' height at (d, z) (`BENCH[0]`), its partial in x (`BENCH[1]`) and its total slope in z for a road of slope `uDz` (`BENCH[2]`). */
const BENCH = regs<R3>(3);
function benchInto(seed: number, z: number, d: number, uDz: number): void {
  stepInto(d, BENCH_IN0, BENCH_IN1);
  const inV = STEP[0];
  const inD = STEP[1];
  stepInto(d, BENCH_OUT0, BENCH_OUT1);
  const outV = 1 - STEP[0];
  const outD = -STEP[1];
  const e = inV * outV;
  if (e === 0 && inD * outV + inV * outD === 0) {
    BENCH[0] = 0;
    BENCH[1] = 0;
    BENCH[2] = 0;
    return;
  }
  const eD = inD * outV + inV * outD;
  fbm2dInto(z / BENCH_PHASE_WAVE, 3.7, seed ^ BENCH_PHASE_SALT, 1);
  const phi = BENCH_PHASE * NOISE.v;
  const phiDz = (BENCH_PHASE * NOISE.dx) / BENCH_PHASE_WAVE;
  fbm2dInto(z / BENCH_A_WAVE, 9.1, seed ^ BENCH_A_SALT, 1);
  const a = BENCH_A * (1 + BENCH_A_VARY * NOISE.v);
  const aDz = (BENCH_A * BENCH_A_VARY * NOISE.dx) / BENCH_A_WAVE;
  const theta = d / BENCH_P + phi;
  const fr = theta - floor(theta);
  let st = 0;
  let stD = 0;
  if (fr >= BENCH_C1) {
    st = 1;
  } else if (fr > BENCH_C0) {
    stepInto(fr, BENCH_C0, BENCH_C1);
    st = STEP[0];
    stD = STEP[1];
  }
  const q = st - fr;
  const qD = stD - 1;
  const dd = a * (eD * q + (e * qD) / BENCH_P);
  BENCH[0] = a * e * q;
  BENCH[1] = dd;
  BENCH[2] = aDz * e * q + a * e * qD * phiDz + dd * uDz;
}

/** Where `footTargetInto` leaves the target's height and its partials in x and z. */
export const FOOT_TARGET_R = regs<R3>(3);

/** The target slope at a point of offset `u` (slope `uDz`): the grade line plus the mean slope's rise plus the terraces, with exact partials, in `FOOT_TARGET_R`. */
export function footTargetInto(seed: number, z: number, u: number, uDz: number): void {
  const grade = roadGradeAt(seed, z);
  const d = u - ROAD_BED_HALF;
  rampInto(d);
  const rise = RAMP[0];
  const g = RAMP[1];
  benchInto(seed, z, d, uDz);
  FOOT_TARGET_R[0] = grade.h + rise + BENCH[0];
  FOOT_TARGET_R[1] = g + BENCH[1];
  FOOT_TARGET_R[2] = grade.dz + g * uDz + BENCH[2];
}

/** Where `footGroundInto` leaves the ground with the foothills laid over it. Read at once. */
export const FOOT_GROUND_R = regs<R3>(3);

/**
 * The ground with the foothills laid over it: `h`, `dx`, `dz` the ground the earlier stages leave at a point of offset `u` (slope `uDz`); in `FOOT_GROUND_R` a smooth minimum of it and the target, mixed in by the
 * stage's weight, with exact partials. Answers false, writing nothing, where the weight is 0.
 */
export function footGroundInto(seed: number, z: number, u: number, uDz: number, h: number, dx: number, dz: number): boolean {
  if (!footWeightInto(seed, z, u, uDz)) return false;
  const wV = FOOT_W_R[0];
  const wDx = FOOT_W_R[1];
  const wDz = FOOT_W_R[2];
  footTargetInto(seed, z, u, uDz);
  const th = FOOT_TARGET_R[0];
  const tDx = FOOT_TARGET_R[1];
  const tDz = FOOT_TARGET_R[2];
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
