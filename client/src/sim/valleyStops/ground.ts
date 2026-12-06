/**
 * A turnout's lot as ground: the road's own plane (the engine's grade line at x, level across) laid over the place's ground with a blend to the natural ground over `VS_BLEND` m outside the lot's edge, the feature
 * mask shut on it, and the surface a wheel reads on it.
 *
 * The engine lays the road inland's corridor over whatever the place makes, last of all: `w g + (1 - w) S` with `g` the grade line, `S` this stage's answer and `w` the corridor's weight at the offset (1 on the bed,
 * easing to 0 at 30 m). The plane is the grade line itself, so with `S = staged + k (g - staged)`, `k` the lot's weight, the engine's final ground is `(1 - k) N + k g`, `N` the ground with no lot: exactly `g` on the
 * lot (`k` is 1 there) and the ground with no lot beyond `VS_BLEND` m from it. Every partial is exact for the tabled road (`record.ts`).
 *
 * **The weight.** `k` is 1 on the lot, a trapezoid in the road's frame (`a` along x from the lot's upstream end, `b` out from the bed's edge: 32 m on the road's edge, 13 m deep, the ends cut back 8 m), and eases
 * to 0 by a cubic ease over `VS_BLEND` m of the euclidean distance to it in that frame.
 *
 * **A picnic ground's apron** (kind 1) is laid on the same plane: the rectangle behind the lot's back edge (`VS_APRON_A0` to `VS_APRON_A1` along, `VS_APRON_DEEP` m deep), with the same blend, the weight taken over the distance to the union
 * of the lot and the apron (`frame.ts`). The mask is shut over it as over the lot; the surface there is not gravel. **A river trail's path** (kind 2) lays no ground and no surface: the mask alone has a band along it (a second box is
 * tested first, then the distance to its polyline, found by bisection on z, since the path runs across z one way).
 *
 * Simulation code: `+ - * /`, `floor`, `abs`, `min`, `max`, `sqrt` only. Nothing is allocated per sample once the cell is made (`test/valleyStops/noAlloc.test.ts`): the place asked is written to `ASK` (and `AT`), the frame is
 * left in `R`, and the helpers take the record alone.
 */
import type { FeatureMask } from "@csarkosh/engine/sim/features";
import { readingSite } from "../town/reading.js";
import {
  VS_BLEND, VS_CLUTTER_RAMP, VS_CLUTTER_SHUT, VS_PATH_CLUTTER_RAMP, VS_PATH_CLUTTER_SHUT, VS_PATH_TREE_RAMP, VS_PATH_TREE_SHUT, VS_TREE_RAMP, VS_TREE_SHUT,
} from "../town/valleyStopTuning.js";
import { readingWithoutStops } from "../roadside/reading.js";
import { apronOf, AT, B, DBX, DBZ, DIST, distanceOf, frameOf, G, GA, GB, GD, R } from "./frame.js";
import { ASK, heldFor } from "./lookup.js";
import type { Turnout } from "./record.js";

/** `R`'s slot for a path's squared distance. */
const PD = 9;

const sqrt = Math.sqrt;

/** Where `valleyStopGroundInto` leaves the ground with the lot laid over it (height, then the partials in x and z). Read at once. */
export const VALLEY_GROUND_R = new Float64Array(3);

/**
 * The place's ground with a turnout's lot laid over it: `sh`, `sdx`, `sdz` are the ground the stages before this one leave (height and slopes) at (x, z). Leaves the result in `VALLEY_GROUND_R` and answers true;
 * answers false, writing nothing, where the staged ground stands: no lot's reach holds the point, or the point is on the road's bed or its other side, or the ground is being read for the town's site or the stops' walk.
 */
export function valleyStopGroundInto(seed: number, x: number, z: number, sh: number, sdx: number, sdz: number): boolean {
  if (readingWithoutStops() || readingSite()) return false;
  ASK[0] = x;
  ASK[1] = z;
  AT[0] = x;
  AT[1] = z;
  const t = heldFor(seed);
  if (t === null) return false;
  if (x < t.xLo || x > t.xHi || z < t.zLo || z > t.zHi) return false;
  frameOf(t);
  // The bed is the corridor's: whatever this says there, the engine's ground is the grade line.
  if ((R[B] as number) <= 0) return false;
  distanceOf();
  if (t.kind === 1) apronOf();
  const dist = R[DIST] as number;
  if (dist >= VS_BLEND) return false;
  // The weight: 1 on the lot, a cubic ease to 0 over the blend; its slope in the distance, and the distance's in (a, b) turned to x and z (a is x less a constant).
  const u = dist / VS_BLEND;
  const k = 1 - u * u * (3 - 2 * u);
  const dk = (-6 * u * (1 - u)) / VS_BLEND;
  const kDx = dk * ((R[GA] as number) + (R[GB] as number) * (R[DBX] as number));
  const kDz = dk * (R[GB] as number) * (R[DBZ] as number);
  const gap = (R[G] as number) - sh;
  VALLEY_GROUND_R[0] = sh + k * gap;
  VALLEY_GROUND_R[1] = sdx + kDx * gap + k * ((R[GD] as number) - sdx);
  VALLEY_GROUND_R[2] = sdz + kDz * gap - k * sdz;
  return true;
}

/** The smooth ease of a band: 0 inside `shut`, 1 from `shut + ramp` out, a smootherstep between. */
function ease(d: number, shut: number, ramp: number): number {
  const e = (d - shut) / ramp;
  return e <= 0 ? 0 : e >= 1 ? 1 : e * e * e * (e * (e * 6 - 15) + 10);
}

/** Leaves in `R[PD]` the squared distance from `AT` (x, z) to a trail's path (its polyline, by bisection on z: the path runs across z one way, nodes `side` times z rising). */
function pathDistanceOf(t: Turnout): void {
  const x = AT[0] as number;
  const z = AT[1] as number;
  const n = t.pathN;
  const w = z * t.side;
  let lo = 0;
  let hi = n - 1;
  // The last node whose z (taken in the side's direction) is not past the place's.
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if ((t.pz[mid] as number) * t.side <= w) lo = mid;
    else hi = mid - 1;
  }
  let first = lo - 3;
  if (first < 0) first = 0;
  let last = lo + 3;
  if (last > n - 2) last = n - 2;
  let best = Infinity;
  for (let j = first; j <= last; j++) {
    const pa = t.px[j] as number;
    const pb = t.pz[j] as number;
    const ea = (t.px[j + 1] as number) - pa;
    const eb = (t.pz[j + 1] as number) - pb;
    let u = ((x - pa) * ea + (z - pb) * eb) / (ea * ea + eb * eb);
    u = u < 0 ? 0 : u > 1 ? 1 : u;
    const da = x - (pa + u * ea);
    const db = z - (pb + u * eb);
    const d2 = da * da + db * db;
    if (d2 < best) best = d2;
  }
  R[PD] = best;
}

/**
 * The feature mask `mask` with a turnout's lot shut in it: nothing grows on the lot (nor on a picnic ground's apron), the forest stands back from it `VS_TREE_SHUT` m, opening over `VS_TREE_RAMP`, and ground cover and loose rock keep off by theirs;
 * along a river trail's path the trees stand back `VS_PATH_TREE_SHUT` m and the ground cover `VS_PATH_CLUTTER_SHUT`. `mask` itself where nothing is near.
 */
export function valleyStopFeatureMask(seed: number, x: number, z: number, mask: FeatureMask): FeatureMask {
  ASK[0] = x;
  ASK[1] = z;
  AT[0] = x;
  AT[1] = z;
  const t = heldFor(seed);
  if (t === null) return mask;
  let tree = 1;
  let clutter = 1;
  if (!(x < t.xLo - VS_TREE_SHUT - VS_TREE_RAMP || x > t.xHi + VS_TREE_SHUT + VS_TREE_RAMP || z < t.zLo - VS_TREE_SHUT - VS_TREE_RAMP || z > t.zHi + VS_TREE_SHUT + VS_TREE_RAMP)) {
    frameOf(t);
    distanceOf();
    if (t.kind === 1) apronOf();
    const d = R[DIST] as number;
    if (d < VS_TREE_SHUT + VS_TREE_RAMP) tree = ease(d, VS_TREE_SHUT, VS_TREE_RAMP);
    if (d < VS_CLUTTER_SHUT + VS_CLUTTER_RAMP) clutter = ease(d, VS_CLUTTER_SHUT, VS_CLUTTER_RAMP);
  }
  // The path's own box first: nothing of the distance is worked out outside it.
  if (t.pathN > 0 && x >= t.pxLo && x <= t.pxHi && z >= t.pzLo && z <= t.pzHi) {
    pathDistanceOf(t);
    const d2 = R[PD] as number;
    const reachT = VS_PATH_TREE_SHUT + VS_PATH_TREE_RAMP;
    if (d2 < reachT * reachT) tree *= ease(sqrt(d2), VS_PATH_TREE_SHUT, VS_PATH_TREE_RAMP);
    const reachC = VS_PATH_CLUTTER_SHUT + VS_PATH_CLUTTER_RAMP;
    if (d2 < reachC * reachC) clutter *= ease(sqrt(d2), VS_PATH_CLUTTER_SHUT, VS_PATH_CLUTTER_RAMP);
  }
  if (tree === 1 && clutter === 1) return mask;
  return { tree: mask.tree * tree, clutter: mask.clutter * clutter, meadow: mask.meadow * clutter, bare: mask.bare, loose: (mask.loose ?? 1) * tree };
}

/** Whether (x, z) is on a turnout's gravel: inside its lot. A turnout's lot is only where its cell is, so nothing asks a place that cannot be on one. Makes nothing once the cell is made. */
export function valleyStopSurfaceAt(seed: number, x: number, z: number): boolean {
  ASK[0] = x;
  ASK[1] = z;
  AT[0] = x;
  AT[1] = z;
  const t = heldFor(seed);
  if (t === null) return false;
  if (x < t.xLo || x > t.xHi || z < t.zLo || z > t.zHi) return false;
  frameOf(t);
  if ((R[B] as number) < 0) return false;
  distanceOf();
  return R[DIST] === 0;
}
