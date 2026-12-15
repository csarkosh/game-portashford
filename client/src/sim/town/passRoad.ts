/** Forest roads over the divide. Solve once for a whole watershed, so that
 * two neighbouring terrain chunks never disagree about a bend or a grade. */
import { hash2, fbm2 } from "@csarkosh/engine/sim/field";
import { denseSample } from "@csarkosh/engine/sim/montane";
import { inlandRoadAt, riverProfileAt, valleyGroundAt } from "@csarkosh/engine/sim/olympic";
import { VALLEY_SPACING } from "@csarkosh/engine/sim/valleys";
import { RAG_OCTAVES, RAG_WAVELENGTH } from "@csarkosh/engine/sim/vegetation";
import type { LakeSource } from "@csarkosh/engine/sim/terrain";
import { PASS as P, hasPass, passJunction, passLake } from "./passSites.js";
import { regs, type R5 } from "./regs.js";

export type Crossing = { z: number; half: number };
export type Rest = { rects: Float64Array; z: number; side: number; kind: "vista" | "picnic" | "lake" | "shelter" };
export type PassRoad = {
  k: number; z0: number; z1: number; step: number; xs: number[]; heights: number[];
  crossings: Crossing[]; stops: Rest[]; name: string; rects: Float64Array;
};
const abs = Math.abs, min = Math.min, max = Math.max;
const HELD = new Map<number, PassRoad | null>();
const NAMES = ["Cedar", "Elk", "Rainshadow", "Hemlock", "Salal", "Alder", "Huckleberry", "Fir", "Raven", "Cougar"];

/** Uniform cubic B-spline. Index 0 and the last index have a repeated
 * neighbour, so both ends meet a straight approach exactly. */
const ROW = regs<R5>(5);
export function passRow(p: PassRoad, z: number): R5 {
  const t = max(0, min(p.xs.length - 1, (z - p.z0) / p.step));
  const i = Math.floor(t), f = t - i;
  spline(p.xs, i, f, p.step);
  const x = ROW[0], dx = ROW[1], ddx = ROW[2];
  spline(p.heights, i, f, p.step);
  ROW[3] = ROW[0]; ROW[4] = ROW[1];
  ROW[0] = x; ROW[1] = dx; ROW[2] = ddx;
  return ROW;
}

function spline(a: number[], i: number, f: number, step: number): void {
  const b = a[i] as number, c = a[i + 1] ?? b;
  const l = a[i - 1] ?? b, r = a[i + 2] ?? c;
  const v = 3 * (c - l), q = 3 * (l - 2 * b + c), u = r - l + 3 * (b - c);
  ROW[0] = (l + 4 * b + c + f * (v + f * (q + f * u))) / 6;
  ROW[1] = (v + f * (2 * q + 3 * f * u)) / (6 * step);
  ROW[2] = (q + 3 * f * u) / (3 * step * step);
}

/** Dynamic programming across the watershed. At each station choose a
 * bench on either side of the direct line. Charge for climbing, cutting
 * across steep slopes and felling dense stands (the trees' raggedness field).
 * A lake and its apron are excluded, allowing for the curve between knots. */
function* survey(seed: number, p: PassRoad, lake: LakeSource | null, n: number, x0: number, x1: number, h0: number, h1: number): Generator<void, void, void> {
  const mid = 9, cols = 2 * mid + 1;
  const back = new Int8Array((n + 1) * cols);
  const xs = new Float64Array(back.length), hs = new Float64Array(back.length);
  const cost = new Float64Array(back.length).fill(Infinity);
  const dz = p.step;
  const stride = 0.81 * dz;
  for (let i = 0; i <= n; i++) {
    if ((i & 1) === 0) yield;
    const z = p.z0 + i * dz;
    const base = x0 + (x1 - x0) * max(0, min(1, (i - 2) / (n - 4)));
    const end = i <= 2 || i >= n - 2;
    for (let j = end ? mid : 0; j <= (end ? mid : 2 * mid); j++) {
      const ix = i * cols + j;
      const x = base + (j - mid) * stride;
      if (x < P.PASS_LOWER + 200 || x > P.PASS_UPPER - 200) continue;
      if (lake !== null && !end) {
        const a = x - lake.x, b = z - lake.z;
        const radius = lake.bound + P.PASS_LAKE_CLEAR + dz * 0.65;
        if (a * a + b * b < radius * radius) continue;
      }
      xs[ix] = x;
      // Include the valley walls where the route leaves the river.
      const ground = end ? null : min(i, n - i) * dz < 1800 ? valleyGroundAt(seed, x, z) : denseSample(seed, x, z);
      const h = ground === null ? (i <= 2 ? h0 : h1) : ground.h;
      hs[ix] = h;
      if (i === 0) { cost[ix] = 0; continue; }
      const slope = ground === null ? 0 : Math.sqrt(ground.dx * ground.dx + ground.dz * ground.dz);
      const wood = fbm2(x / RAG_WAVELENGTH, z / RAG_WAVELENGTH, seed ^ P.PASS_RAG, RAG_OCTAVES);
      const local = h * 0.42 + slope * 125 + wood * 70 + (j - mid) * (j - mid) * 0.38;
      for (let k = max(0, j - 1); k <= min(2 * mid, j + 1); k++) {
        const last = ix - cols + k - j;
        const prior = cost[last] as number;
        if (prior === Infinity) continue;
        const dh = abs(h - (hs[last] as number));
        const bend = abs(j - k - (back[last] as number));
        const penalty = 0.55 * dh + 1.4 * max(0, dh - dz * P.PASS_GRADE) + abs(j - k) * 10 + 24 * bend;
        const score = prior + local + penalty;
        if (score < (cost[ix] as number)) { cost[ix] = score; back[ix] = j - k; }
      }
    }
  }
  let at = n * cols + mid;
  if (cost[at] === Infinity) return;
  for (let i = n; i >= 0; i--) {
    p.xs[i] = xs[at] as number;
    p.heights[i] = hs[at] as number;
    at -= cols + (back[at] as number);
  }
  // Sample the smoothed alignment again. Fit upper and lower envelopes
  // that respect the grade in both directions and split the earthworks
  // between cuts and fills, keeping each approach fixed to its valley.
  const rise = P.PASS_GRADE * dz;
  const high = p.heights;
  for (let i = 3; i < n - 2; i++) {
    if ((i & 15) === 0) yield;
    const z = p.z0 + i * dz;
    const x = passRow(p, z)[0];
    high[i] = valleyGroundAt(seed, x, z).h;
  }
  const low = high.slice();
  for (let i = 1; i <= n; i++) {
    high[i] = max(high[i]!, high[i - 1]! - rise);
    low[i] = min(low[i]!, low[i - 1]! + rise);
  }
  for (let i = n - 1; i >= 0; i--) {
    high[i] = max(high[i]!, high[i + 1]! - rise);
    low[i] = min(low[i]!, low[i + 1]! + rise);
  }
  for (let i = 0; i <= n; i++) {
    const a = max(0, i - 2) * rise, b = max(0, n - 2 - i) * rise;
    high[i] = min(h0 + a, h1 + b, max(h0 - a, h1 - b, (low[i]! + high[i]!) * 0.5));
  }
}

/** Choose the side with the better outlook, favouring a nearby shore,
 * a long drop away from the road, and room for a level gravel pullout. */
function* layStops(seed: number, p: PassRoad, lake: LakeSource | null): Generator<void, void, void> {
  const count = max(1, Math.floor((p.z1 - p.z0) / P.PASS_STOP_GAP));
  const span = (p.z1 - p.z0 - 1300) / count;
  const salt = seed ^ P.PASS_STOP_SALT ^ Math.imul(p.k, 0x58cf);
  for (let i = 0; i < count; i++) {
    yield;
    let best = -Infinity;
    let stop: Rest | null = null;
    for (let j = 0; j < 9; j++) {
      const z = p.z0 + 650 + span * (i + 0.13 + 0.74 * hash2(i, j, salt));
      const row = passRow(p, z);
      const x = row[0], h = row[3], slope = abs(row[4]), turn = abs(row[2]);
      for (let side = -1; side <= 1; side += 2) {
        const bank = denseSample(seed, x + side * 24, z).h;
        const view = h - denseSample(seed, x + side * 155, z).h;
        // An overlook needs a clear foreground. A nearby lake on the
        // other side of a ridge is no reason to promise a water view.
        let waterside = lake !== null && (lake.x - x) * side > 0 && abs(lake.z - z) < 410 && abs(lake.x - x) < 850;
        if (lake && waterside) {
          for (let j = 1; j <= 4; j++) {
            const t = j * 0.18;
            const ridge = denseSample(seed, x + t * (lake.x - x), z + t * (lake.z - z)).h;
            if (ridge > h + 2 + t * (lake.level - h)) { waterside = false; break; }
          }
        }
        const score = min(75, view) + (waterside ? 65 : 0) - abs(h - bank) - slope * 420 - turn * 7600;
        if (score > best) {
          best = score;
          const kind = waterside ? "lake" : view > 17 ? "vista"
            : hash2(i, 22, salt) < 0.42 || p.stops[i - 1]?.kind === "picnic" ? "shelter" : "picnic";
          const rects = new Float64Array(kind === "picnic" || kind === "lake" ? 12 : 6);
          stop = { z, side, kind, rects };
        }
      }
    }
    if (stop === null) continue;
    // The same oriented rectangles are used for the furniture and collision.
    const r = stop.rects;
    for (let j = 0; j < r.length; j += 6) {
      const z = stop.z + (r.length === 6 ? 0 : j === 0 ? -4 : 4);
      const row = passRow(p, z);
      const length = Math.sqrt(1 + row[1] * row[1]);
      r[j] = row[0] + stop.side * (P.PASS_HALF + P.PASS_LOT - 2) * length;
      r[j + 1] = z;
      r[j + 2] = row[1] / length;
      r[j + 3] = 1 / length;
      r[j + 4] = stop.kind === "shelter" ? 1.64 : 1.2;
      r[j + 5] = stop.kind === "picnic" ? 0.95 : 0.26;
    }
    p.stops.push(stop);
  }
}

export function passOf(seed: number, k: number): PassRoad | null {
  const key = seed * 65536 + k;
  const held = HELD.get(key);
  if (held !== undefined) return held;
  // A terrain sample needs the result now. The map can spread the same
  // survey over frames. Neither publishes a partially built road.
  const job = passJob(seed, k);
  let result = job.next();
  while (!result.done) result = job.next();
  return result.value;
}

export function* passJob(seed: number, k: number): Generator<void, PassRoad | null, void> {
  const key = seed * 65536 + k;
  const held = HELD.get(key);
  if (held !== undefined) return held;
  if (!hasPass(seed, k)) { HELD.set(key, null); return null; }
  const x0 = passJunction(seed, k), x1 = passJunction(seed, k + 1);
  const a = inlandRoadAt(seed, k, x0), b = inlandRoadAt(seed, k + 1, x1);
  if (a === null || b === null) return null;
  const z0 = a.centreZ, z1 = b.centreZ;
  const n = max(12, Math.round((z1 - z0) / P.PASS_STEP));
  // Disjoint even and odd pools keep neighbouring pass names distinct.
  const name = NAMES[2 * Math.floor(hash2(k, 7, seed ^ P.PASS_SALT) * (NAMES.length / 2)) + (k & 1)] + " Pass";
  const p: PassRoad = { k, z0, z1, step: (z1 - z0) / n, xs: [], heights: [], crossings: [], stops: [], name, rects: new Float64Array(12) };
  const lake = passLake(seed, k);
  yield* survey(seed, p, lake, n, x0, x1, a.grade, b.grade);
  if (!p.xs.length) { HELD.set(key, null); return null; }
  // On the opposite bank leave the river bed alone, carrying the road on a
  // short deck joining the approaches. The river record is engine scratch.
  for (let e = 0; e < 2; e++) {
    const r = riverProfileAt(seed, k + e, e === 0 ? x0 : x1);
    if (r === null || r.zc <= z0 || r.zc >= z1) continue;
    p.crossings.push({ z: r.zc, half: min(r.bedHalf + 14, r.zc - z0 - 8, z1 - r.zc - 8) });
  }
  // Two-sided name boards on the uphill shoulders, clear of the decks.
  for (let i = 0; i < 2; i++) {
    const dir = i === 0 ? 1 : -1;
    const start = dir > 0 ? z0 : z1;
    let z = start + dir * 14;
    for (const c of p.crossings) if (abs(c.z - start) - c.half < 18) z = c.z + dir * (c.half + 9);
    const x = passRow(p, z)[0] + dir * (P.PASS_HALF + 1.7);
    p.rects.set([x, z, 1, 0, 0.09, 0.6], i * 6);
  }
  yield* layStops(seed, p, lake);
  // A terrain sample may have completed this road between two yields.
  const ready = HELD.get(key);
  if (ready !== undefined) return ready;
  HELD.set(key, p);
  return p;
}

/** Only the two divides either side of the nearest river can reach z. */
export function passNear(seed: number, x: number, z: number): PassRoad | null {
  if (x < P.PASS_LOWER || x > P.PASS_UPPER) return null;
  const k = Math.round(z / VALLEY_SPACING);
  const a = passOf(seed, k - 1);
  if (a && z >= a.z0 && z <= a.z1) return a;
  const b = passOf(seed, k);
  return b && z >= b.z0 && z <= b.z1 ? b : null;
}

export function onCrossing(p: PassRoad, z: number): boolean {
  for (let i = 0; i < p.crossings.length; i++) {
    const c = p.crossings[i] as Crossing;
    if (abs(z - c.z) < c.half) return true;
  }
  return false;
}
