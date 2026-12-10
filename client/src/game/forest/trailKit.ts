/**
 * Everything the drawing of one trailhead needs that is not the record itself, made once per record and kept with its stop (`trailParts.ts`): the shelter's plan, the marker post's plan, and the worn strip as one `PathPiece` (`pathRoute.ts`'s type, so that
 * `pathGeometry.ts`'s builder and `markers.ts` take it as they take a glade's link) with the stations its chunks are cut at.
 *
 * **The strip** runs along the record's stations from the point of the route that lies exactly 0.3 m outside the pad's flat (found between the last station inside that distance and the first outside it, so the strip's first cross-section is a metre or so from the post and not up to two stations away),
 * through the stations that lie outside the flat by 0.3 m or more (the flat spans `u` from the stop's `near` to its back edge and `z` over its length: the strip never lies on it, so never on the lot, the apron or the drive
 * either, which are in front of `near`; it crosses the graded reach as a drawn-only decal, the mask's trail band still beginning at `exit`) to the last station that is `RAMP_CLEAR` farther from the site than the shelter's ramp ends (3 m short of the ramp, and never
 * nearer the site than the fire ring's far edge and a margin: the ring stands 2.6 m past the floor's front edge). Its heights are the ground's own at each station, as `pathRoute.ts` takes them. The tape is laid only from `exit` on.
 */
import { sliceDue, type Slices } from "@csarkosh/engine/game/syncJobs";
import { elevationSampleAt } from "@csarkosh/engine/sim/terrain";
import { centreOf, padX } from "../../sim/roadside/frame.js";
import type { StopWindow } from "../../sim/roadside/windows.js";
import { RING_OUT, RING_RADIUS, shelterPlan, type ShelterPlan } from "../../sim/forest/shelter.js";
import type { Trailhead } from "../../sim/forest/trailhead.js";
import { pathChunks } from "./pathGeometry.js";
import { PIECE_MIN, type PathPiece } from "./pathRoute.js";
import { rampOf } from "./shelterGeometry.js";
import { postPlan, stakePlans, type PostPlan, type StakePlan } from "./trailPostGeometry.js";

/** How far from the pad's flat the strip's first station must lie, and how far short of the ramp's end the strip stops, metres. */
export const FLAT_CLEAR = 0.3;
export const RAMP_CLEAR = 3;
/** The strip stops at least this far past the ring's far edge. */
export const RING_CLEAR = 0.4;
/** The strip's width grows from nothing over this many metres at its start (the forest's paths take 3: a trail leaves a pad at once). */
export const START_TAPER = 0.5;
/** Over the pad's bank the strip has this many stations to each 2 m one, and its tread is raised by `RISE_GAIN` of the ground's crest there, `RISE_MOST` at most. */
export const DENSE = 4;
export const RISE_GAIN = 1;
export const RISE_MOST = 0.15;

const CREST_X = [1, 0, 0.7071, 0.7071];
const CREST_Z = [0, 1, 0.7071, -0.7071];
/** How far the ground at `(x, z)` stands off the chord between the points 1 m and 2 m either side of it (over it on a crest, under it in a hollow), the most over four directions: about what the drawn terrain stands over the ground there (its vertices are lifted on a crest; its faces span a hollow). */
export function crestAt(seed: number, x: number, z: number): number {
  const h = elevationSampleAt(seed, x, z).h;
  let c = 0;
  for (let e = 0; e < 4; e++) {
    for (let d = 1; d <= 2; d++) {
      const ox = (CREST_X[e] as number) * d;
      const oz = (CREST_Z[e] as number) * d;
      c = Math.max(c, Math.abs(h - (elevationSampleAt(seed, x + ox, z + oz).h + elevationSampleAt(seed, x - ox, z - oz).h) / 2));
    }
  }
  return c;
}

export type TrailKit = {
  readonly rec: Trailhead;
  readonly plan: ShelterPlan;
  readonly post: PostPlan;
  /** The trail's stakes up the bank from the strip's start to the record's `exit`, and the path lengths (along the strip) of the stretch they stand over. */
  readonly stakes: readonly StakePlan[];
  readonly stakeFrom: number;
  readonly stakeTo: number;
  /** The worn strip, or null where the route has too little outside the flat and short of the ramp. */
  readonly strip: PathPiece | null;
  /** The record's station the strip begins at, and the strip's station from which the tape is laid (the record's `exit`). */
  readonly first: number;
  readonly markFrom: number;
  /** How many of the strip's first 2 m stations are laid `DENSE` to a station (the stretch over the pad's bank). */
  readonly dense: number;
  /** The stations at which the strip's chunks begin and end (`pathChunks`). */
  readonly chunks: readonly number[];
  readonly ramp: number;
  /** The middle of the pad's box, which the post's board faces. */
  readonly padX: number;
  readonly padZ: number;
};

/** How far station `k` lies outside the stop's flat, metres (0 on it). */
function outsideFlat(w: StopWindow, i: number, x: number, z: number): number {
  const t = w.table;
  const u = x - centreOf(t, z);
  const near = t.near[i] as number;
  const uB = near + (t.depth[i] as number);
  const du = Math.max(near - u, u - uB, 0);
  const dz = Math.max(Math.abs(z - (t.z[i] as number)) - (t.length[i] as number) / 2, 0);
  return Math.sqrt(du * du + dz * dz);
}

/** The kit of a record, in slices (the ground is read at every station). */
export function* trailKitSlices(rec: Trailhead, w: StopWindow): Slices<TrailKit> {
  const t = w.table;
  const i = rec.stop;
  const plan = shelterPlan(rec);
  yield;
  const ramp = rampOf(plan).reach;
  const midZ = t.z[i] as number;
  const midX = padX(t, (t.near[i] as number) + (t.depth[i] as number) / 2, midZ);
  const post = postPlan(rec, midX, midZ);
  const n = rec.xs.length;
  let k0 = 0;
  while (k0 < n && outsideFlat(w, i, rec.xs[k0] as number, rec.zs[k0] as number) < FLAT_CLEAR) k0++;
  const hd = plan.depth / 2;
  const stop = Math.max(hd + ramp + RAMP_CLEAR, hd + RING_OUT + RING_RADIUS + RING_CLEAR);
  // The record's station the strip's first point stands at or just after (the strip's index 0 is the point `FLAT_CLEAR` out between this station and the next).
  const first = k0 > 0 ? k0 - 1 : 0;
  let k1 = n - 1;
  while (k1 > k0 && Math.hypot((rec.xs[k1] as number) - rec.x, (rec.zs[k1] as number) - rec.z) < stop) k1--;
  let strip: PathPiece | null = null;
  let chunks: number[] = [];
  let markFrom = 0;
  let dense = 0;
  if (k0 < n && k1 > k0) {
    let xs = rec.xs.slice(k0, k1 + 1);
    let zs = rec.zs.slice(k0, k1 + 1);
    // The strip's first cross-section lies exactly `FLAT_CLEAR` outside the flat: a point between station `k0 - 1` and `k0`, by bisection.
    if (k0 > 0) {
      const ax = rec.xs[k0 - 1] as number;
      const az = rec.zs[k0 - 1] as number;
      const bx = rec.xs[k0] as number;
      const bz = rec.zs[k0] as number;
      let lo = 0;
      let hi = 1;
      for (let it = 0; it < 30; it++) {
        const m = (lo + hi) / 2;
        if (outsideFlat(w, i, ax + (bx - ax) * m, az + (bz - az) * m) < FLAT_CLEAR) lo = m;
        else hi = m;
      }
      const nx = new Float64Array(xs.length + 1);
      const nz = new Float64Array(zs.length + 1);
      nx[0] = ax + (bx - ax) * hi;
      nz[0] = az + (bz - az) * hi;
      nx.set(xs, 1);
      nz.set(zs, 1);
      xs = nx;
      zs = nz;
    }
    // Across the pad's bank the ground curves, and the drawn terrain stands over the ground's own height wherever it does (each clipmap vertex is lifted by what the ground rises over its chords): the strip's stations
    // there are `DENSE` to a station (so the tread follows the curve, not its 2 m chords) and the tread is raised by that crest (`crestAt`), to two stations past the reach's end.
    const exit0 = Math.max(0, rec.exit - first);
    dense = Math.min(xs.length - 1, exit0 + 2);
    if (dense > 0) {
      const m = xs.length + dense * (DENSE - 1);
      const dx = new Float64Array(m);
      const dz = new Float64Array(m);
      for (let k = 0; k < dense; k++) {
        for (let q = 0; q < DENSE; q++) {
          dx[k * DENSE + q] = (xs[k] as number) + (((xs[k + 1] as number) - (xs[k] as number)) * q) / DENSE;
          dz[k * DENSE + q] = (zs[k] as number) + (((zs[k + 1] as number) - (zs[k] as number)) * q) / DENSE;
        }
      }
      for (let k = dense; k < xs.length; k++) {
        dx[dense * DENSE + k - dense] = xs[k] as number;
        dz[dense * DENSE + k - dense] = zs[k] as number;
      }
      xs = dx;
      zs = dz;
    }
    const rise = new Float64Array(xs.length);
    for (let k = 0; k <= dense * DENSE && k < xs.length; k++) {
      const a = Math.max(0, k - 2);
      const b = Math.min(xs.length - 1, k + 2);
      let c = 0;
      for (const j of [a, k, b]) c = Math.max(c, crestAt(rec.seed, xs[j] as number, zs[j] as number));
      // (Eased out over the last two stations' worth.)
      rise[k] = Math.min(RISE_MOST, RISE_GAIN * c) * Math.min(1, (dense * DENSE - k) / (2 * DENSE));
      if (sliceDue()) yield;
    }
    const hs = new Float64Array(xs.length);
    let length = 0;
    for (let k = 0; k < xs.length; k++) {
      hs[k] = elevationSampleAt(rec.seed, xs[k] as number, zs[k] as number).h;
      if (k > 0) length += Math.hypot((xs[k] as number) - (xs[k - 1] as number), (zs[k] as number) - (zs[k - 1] as number));
      if (sliceDue()) yield;
    }
    if (length >= PIECE_MIN) {
      strip = { xs, zs, hs, startTaper: START_TAPER, rise };
      chunks = pathChunks(strip);
      markFrom = exit0 <= dense ? exit0 * DENSE : dense * DENSE + exit0 - dense;
    }
  }
  let stakes: StakePlan[] = [];
  let stakeFrom = 0;
  let stakeTo = 0;
  if (strip !== null) {
    const made = stakePlans(rec.seed, rec.hash, strip.xs, strip.zs, markFrom - 1, (x, z) => outsideFlat(w, i, x, z));
    stakes = made.stakes;
    stakeFrom = made.from;
    stakeTo = made.to;
  }
  return { rec, plan, post, stakes, stakeFrom, stakeTo, strip, first, markFrom, dense, chunks, ramp, padX: midX, padZ: midZ };
}

/** The kit built at once (tests, tools). */
export function trailKitOf(rec: Trailhead, w: StopWindow): TrailKit {
  const it = trailKitSlices(rec, w);
  for (;;) {
    const r = it.next();
    if (r.done === true) return r.value;
  }
}
