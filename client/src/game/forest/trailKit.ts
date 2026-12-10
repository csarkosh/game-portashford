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
    const hs = new Float64Array(xs.length);
    let length = 0;
    for (let k = 0; k < xs.length; k++) {
      hs[k] = elevationSampleAt(rec.seed, xs[k] as number, zs[k] as number).h;
      if (k > 0) length += Math.hypot((xs[k] as number) - (xs[k - 1] as number), (zs[k] as number) - (zs[k - 1] as number));
      if (sliceDue()) yield;
    }
    if (length >= PIECE_MIN) {
      strip = { xs, zs, hs, startTaper: START_TAPER };
      chunks = pathChunks(strip);
      markFrom = Math.max(0, rec.exit - first);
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
  return { rec, plan, post, stakes, stakeFrom, stakeTo, strip, first, markFrom, chunks, ramp, padX: midX, padZ: midZ };
}

/** The kit built at once (tests, tools). */
export function trailKitOf(rec: Trailhead, w: StopWindow): TrailKit {
  const it = trailKitSlices(rec, w);
  for (;;) {
    const r = it.next();
    if (r.done === true) return r.value;
  }
}
