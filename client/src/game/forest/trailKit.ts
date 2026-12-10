/**
 * Everything the drawing of one trailhead needs that is not the record itself, made once per record and kept with its stop (`trailParts.ts`): the shelter's plan, the marker post's plan, and the worn strip as one `PathPiece` (`pathRoute.ts`'s type, so that
 * `pathGeometry.ts`'s builder and `markers.ts` take it as they take a glade's link) with the stations its chunks are cut at.
 *
 * **The strip** runs along the record's stations from the point of the route that lies `LAP` (0.2 m) onto the lot's gravel, across the flat's grass rim (found between the last station inside that distance and the first outside it, so the strip's first cross-section is a metre or so from the post and not up to two stations away),
 * through the stations beyond (the flat spans `u` from the stop's `near` to its back edge and `z` over its length; of the flat the strip lies only on its rim and that lap of the lot's gravel, never on the apron or the drive,
 * which are in front of `near`; it crosses the graded reach as a drawn-only decal, the mask's trail band still beginning at `exit`) to the last station that is `RAMP_CLEAR` farther from the site than the shelter's ramp ends (3 m short of the ramp, and never
 * nearer the site than the fire ring's far edge and a margin: the ring stands 2.6 m past the floor's front edge). Its heights are the ground's own at each station, as `pathRoute.ts` takes them. The tape is laid only from `exit` on.
 */
import { sliceDue, type Slices } from "@csarkosh/engine/game/syncJobs";
import { elevationSampleAt } from "@csarkosh/engine/sim/terrain";
import { centreOf, padX } from "../../sim/roadside/frame.js";
import { LOT_INSET } from "../../sim/town/roadsideTuning.js";
import type { StopWindow } from "../../sim/roadside/windows.js";
import { RING_OUT, RING_RADIUS, shelterPlan, type ShelterPlan } from "../../sim/forest/shelter.js";
import type { Trailhead } from "../../sim/forest/trailhead.js";
import { pathChunks } from "./pathGeometry.js";
import { PIECE_MIN, type PathPiece } from "./pathRoute.js";
import { rampOf } from "./shelterGeometry.js";
import { postPlan, stakePlans, type PostPlan, type StakePlan } from "./trailPostGeometry.js";

/** How far short of the ramp's end the strip stops, metres. */
export const RAMP_CLEAR = 3;
/** The strip stops at least this far past the ring's far edge. */
export const RING_CLEAR = 0.4;
/** The strip's width grows from nothing over this many metres at its start (the forest's paths take 3: a trail leaves a pad at once). */
export const START_TAPER = 0.5;
/** Over the pad's bank the strip has this many stations to each 2 m one, and its tread is laid there on the terrain as it is drawn (`drawnGround.ts`), eased back to the ground's own height over the last two stations' worth. */
export const DENSE = 4;
/** The strip begins this far onto the lot's gravel (which ends `LOT_INSET` inside the flat), and stands `LAP_LIFT` higher at the stations within `LAP_REACH` of the flat: over the gravel's own lift. */
export const LAP = 0.2;
export const LAP_LIFT = 0.016;
export const LAP_REACH = 0.9;
/** Where the strip begins, as a distance outside the flat (negative: on it): a lap onto the gravel where the route leaves by the flat's back edge, and `END_CLEAR` outside the flat where it leaves by an end (nothing is drawn on the flat there). */
export const FLAT_CLEAR = -(LOT_INSET + LAP);
export const END_CLEAR = 0.3;
/** How far back along its first step a route that begins behind the back edge is drawn out to find the lap, metres. */
export const VIRT_BACK = 4;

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
  /** Whether the route leaves the flat by its back edge (the strip then begins a lap onto the lot's gravel). */
  readonly back: boolean;
  /** The stations at which the strip's chunks begin and end (`pathChunks`). */
  readonly chunks: readonly number[];
  readonly ramp: number;
  /** The middle of the pad's box, which the post's board faces. */
  readonly padX: number;
  readonly padZ: number;
};

/** How far `(x, z)` lies outside the stop's flat, metres: negative on it, by its distance to the flat's nearest edge. */
function outsideFlat(w: StopWindow, i: number, x: number, z: number): number {
  const t = w.table;
  const u = x - centreOf(t, z);
  const near = t.near[i] as number;
  const uB = near + (t.depth[i] as number);
  const eu = Math.max(near - u, u - uB);
  const ez = Math.abs(z - (t.z[i] as number)) - (t.length[i] as number) / 2;
  if (eu <= 0 && ez <= 0) return Math.max(eu, ez);
  const du = Math.max(eu, 0);
  const dz = Math.max(ez, 0);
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
  // The route leaves the flat by its back edge where the first station outside it is behind that edge and within the flat's length (most routes leave at a back corner); the strip laps the gravel only then.
  let kOut = 0;
  while (kOut < n && outsideFlat(w, i, rec.xs[kOut] as number, rec.zs[kOut] as number) <= 0) kOut++;
  const back = kOut < n && Math.abs((rec.zs[kOut] as number) - midZ) <= (t.length[i] as number) / 2 + 0.01 &&
    (rec.xs[kOut] as number) - centreOf(t, rec.zs[kOut] as number) > (t.near[i] as number) + (t.depth[i] as number);
  const clear = back ? FLAT_CLEAR : END_CLEAR;
  // The start's measure: how far behind the back edge where the route leaves by it (so a route along the flat's end line still begins the lap's depth before the back edge), else how far outside the flat.
  const out = (x: number, z: number): number => (back ? x - centreOf(t, z) - ((t.near[i] as number) + (t.depth[i] as number)) : outsideFlat(w, i, x, z));
  let k0 = 0;
  while (k0 < n && out(rec.xs[k0] as number, rec.zs[k0] as number) < clear) k0++;
  const hd = plan.depth / 2;
  const stop = Math.max(hd + ramp + RAMP_CLEAR, hd + RING_OUT + RING_RADIUS + RING_CLEAR);
  // The record's station the strip's first point stands at or just after (the strip's index 0 is the point `clear` out between this station and the next).
  // Where the route's own first station is already past that point (a route that begins at the back edge), the strip's first point is found on the route's line drawn back from it (`virt`), and `first` is -1.
  let virt = false;
  let vx = 0;
  let vz = 0;
  if (back && k0 === 0 && n > 1 && out(rec.xs[0] as number, rec.zs[0] as number) > clear) {
    const ex = (rec.xs[1] as number) - (rec.xs[0] as number);
    const ez = (rec.zs[1] as number) - (rec.zs[0] as number);
    const el = Math.hypot(ex, ez) || 1;
    vx = (rec.xs[0] as number) - (ex / el) * VIRT_BACK;
    vz = (rec.zs[0] as number) - (ez / el) * VIRT_BACK;
    virt = out(vx, vz) < clear;
  }
  const first = virt ? -1 : k0 > 0 ? k0 - 1 : 0;
  let k1 = n - 1;
  while (k1 > k0 && Math.hypot((rec.xs[k1] as number) - rec.x, (rec.zs[k1] as number) - rec.z) < stop) k1--;
  let strip: PathPiece | null = null;
  let chunks: number[] = [];
  let markFrom = 0;
  let dense = 0;
  if (k0 < n && k1 > k0) {
    let xs = rec.xs.slice(k0, k1 + 1);
    let zs = rec.zs.slice(k0, k1 + 1);
    // The strip's first cross-section lies exactly `clear` outside the flat: a point between station `k0 - 1` and `k0`, by bisection.
    if (k0 > 0 || virt) {
      const ax = virt ? vx : (rec.xs[k0 - 1] as number);
      const az = virt ? vz : (rec.zs[k0 - 1] as number);
      const bx = rec.xs[k0] as number;
      const bz = rec.zs[k0] as number;
      let lo = 0;
      let hi = 1;
      for (let it = 0; it < 30; it++) {
        const m = (lo + hi) / 2;
        if (out(ax + (bx - ax) * m, az + (bz - az) * m) < clear) lo = m;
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
    // there are `DENSE` to a station (so the tread follows the curve, not its 2 m chords) and the tread is laid on the drawn terrain (`drawn`), to two stations past the reach's end.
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
    const drawn = new Float64Array(xs.length);
    const rise = new Float64Array(xs.length);
    for (let k = 0; k < xs.length; k++) {
      if (k < dense * DENSE) drawn[k] = Math.min(1, (dense * DENSE - k) / (2 * DENSE));
      else if (outsideFlat(w, i, xs[k] as number, zs[k] as number) >= LAP_REACH) break;
      if (back && outsideFlat(w, i, xs[k] as number, zs[k] as number) < LAP_REACH) rise[k] = LAP_LIFT;
    }
    const hs = new Float64Array(xs.length);
    let length = 0;
    for (let k = 0; k < xs.length; k++) {
      hs[k] = elevationSampleAt(rec.seed, xs[k] as number, zs[k] as number).h;
      if (k > 0) length += Math.hypot((xs[k] as number) - (xs[k - 1] as number), (zs[k] as number) - (zs[k - 1] as number));
      if (sliceDue()) yield;
    }
    if (length >= PIECE_MIN) {
      strip = { xs, zs, hs, startTaper: START_TAPER, drawn, rise };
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
  return { rec, plan, post, stakes, stakeFrom, stakeTo, strip, first, markFrom, dense, back, chunks, ramp, padX: midX, padZ: midZ };
}

/** The kit built at once (tests, tools). */
export function trailKitOf(rec: Trailhead, w: StopWindow): TrailKit {
  const it = trailKitSlices(rec, w);
  for (;;) {
    const r = it.next();
    if (r.done === true) return r.value;
  }
}
