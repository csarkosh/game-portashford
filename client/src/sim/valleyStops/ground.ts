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
 * Simulation code: `+ - * /`, `floor`, `abs`, `min`, `max`, `sqrt` only. Nothing is allocated per sample once the cell is made (`test/valleyStops/noAlloc.test.ts`): the place asked is written to `ASK`, the frame is
 * left in `R`, and the helpers take the record alone.
 */
import type { FeatureMask } from "@csarkosh/engine/sim/features";
import { ROAD_BED_HALF } from "@csarkosh/engine/sim/road";
import { readingSite } from "../town/reading.js";
import { VS_BLEND, VS_CLUTTER_RAMP, VS_CLUTTER_SHUT, VS_DEPTH, VS_LEN, VS_TAPER, VS_TREE_RAMP, VS_TREE_SHUT } from "../town/valleyStopTuning.js";
import { readingWithoutStops } from "../roadside/reading.js";
import { ASK, heldFor } from "./lookup.js";
import { NODES, type Turnout } from "./record.js";

const floor = Math.floor;
const sqrt = Math.sqrt;

/** Where `valleyStopGroundInto` leaves the ground with the lot laid over it (height, then the partials in x and z). Read at once. */
export const VALLEY_GROUND_R = new Float64Array(3);

/** The frame of the place asked, by `frameOf`: along, across, the across's partials in x and z, the plane's height and its slope in x; and `distanceOf`'s: the distance to the lot and its direction in (a, b). */
const R = new Float64Array(10);
const A = 0;
const B = 1;
const DBX = 2;
const DBZ = 3;
const G = 4;
const GD = 5;
const DIST = 6;
const GA = 7;
const GB = 8;

/** The lot's outline in (a, b): the road's edge, the downstream end's cut, the back, the upstream end's cut, each as a segment (a, b, a, b). */
const SEGS = new Float64Array([0, 0, VS_TAPER, VS_DEPTH, VS_TAPER, VS_DEPTH, VS_LEN - VS_TAPER, VS_DEPTH, VS_LEN - VS_TAPER, VS_DEPTH, VS_LEN, 0, VS_LEN, 0, 0, 0]);

/** Leaves in `R` the lot's frame at `ASK` (x, z): `a`, `b`, the partials of `b` in x and z, the plane's height `g` and its slope in x. */
function frameOf(t: Turnout): void {
  const x = ASK[0] as number;
  const z = ASK[1] as number;
  const s = x - t.nx0;
  const j = floor(s);
  // Past the tables' ends (the mask reaches a little farther than the ground) the last interval's line is carried on.
  const i = j < 0 ? 0 : j > NODES - 2 ? NODES - 2 : j;
  const f = s - i;
  const cz0 = t.cz[i] as number;
  const czD = (t.cz[i + 1] as number) - cz0;
  const q0 = t.q[i] as number;
  const qD = (t.q[i + 1] as number) - q0;
  const g0 = t.g[i] as number;
  const gD = (t.g[i + 1] as number) - g0;
  const d = z - (cz0 + czD * f);
  const q = q0 + qD * f;
  // The engine's offset u = d q, its partials, and the lot's side taken: b is out from the bed's edge on the lot's side.
  R[A] = x - t.x0;
  R[B] = t.side * d * q - ROAD_BED_HALF;
  R[DBX] = t.side * (-czD * q + d * qD);
  R[DBZ] = t.side * q;
  R[G] = g0 + gD * f;
  R[GD] = gD;
}

/** Leaves in `R` the distance from (`R[A]`, `R[B]`) to the lot's trapezoid (0 inside it) and the unit direction away from it in (a, b). */
function distanceOf(): void {
  const a = R[A] as number;
  const b = R[B] as number;
  if (b >= 0 && b <= VS_DEPTH && a * VS_DEPTH - b * VS_TAPER >= 0 && (VS_LEN - a) * VS_DEPTH - b * VS_TAPER >= 0) {
    R[DIST] = 0;
    R[GA] = 0;
    R[GB] = 0;
    return;
  }
  let best = Infinity;
  let ga = 0;
  let gb = 0;
  for (let s = 0; s < 4; s++) {
    const pa = SEGS[4 * s] as number;
    const pb = SEGS[4 * s + 1] as number;
    const ea = (SEGS[4 * s + 2] as number) - pa;
    const eb = (SEGS[4 * s + 3] as number) - pb;
    let u = ((a - pa) * ea + (b - pb) * eb) / (ea * ea + eb * eb);
    u = u < 0 ? 0 : u > 1 ? 1 : u;
    const da = a - (pa + u * ea);
    const db = b - (pb + u * eb);
    const d2 = da * da + db * db;
    if (d2 < best) {
      best = d2;
      ga = da;
      gb = db;
    }
  }
  const dist = sqrt(best);
  R[DIST] = dist;
  R[GA] = dist > 0 ? ga / dist : 0;
  R[GB] = dist > 0 ? gb / dist : 0;
}

/**
 * The place's ground with a turnout's lot laid over it: `sh`, `sdx`, `sdz` are the ground the stages before this one leave (height and slopes) at (x, z). Leaves the result in `VALLEY_GROUND_R` and answers true;
 * answers false, writing nothing, where the staged ground stands: no lot's reach holds the point, or the point is on the road's bed or its other side, or the ground is being read for the town's site or the stops' walk.
 */
export function valleyStopGroundInto(seed: number, x: number, z: number, sh: number, sdx: number, sdz: number): boolean {
  if (readingWithoutStops() || readingSite()) return false;
  ASK[0] = x;
  ASK[1] = z;
  const t = heldFor(seed);
  if (t === null) return false;
  if (x < t.xLo || x > t.xHi || z < t.zLo || z > t.zHi) return false;
  frameOf(t);
  // The bed is the corridor's: whatever this says there, the engine's ground is the grade line.
  if ((R[B] as number) <= 0) return false;
  distanceOf();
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

/**
 * The feature mask `mask` with a turnout's lot shut in it: nothing grows on the lot, the forest stands back from it `VS_TREE_SHUT` m, opening over `VS_TREE_RAMP`, and ground cover and loose rock keep off by theirs.
 * `mask` itself where no lot is near.
 */
export function valleyStopFeatureMask(seed: number, x: number, z: number, mask: FeatureMask): FeatureMask {
  ASK[0] = x;
  ASK[1] = z;
  const t = heldFor(seed);
  if (t === null) return mask;
  if (x < t.xLo - VS_TREE_SHUT - VS_TREE_RAMP || x > t.xHi + VS_TREE_SHUT + VS_TREE_RAMP || z < t.zLo - VS_TREE_SHUT - VS_TREE_RAMP || z > t.zHi + VS_TREE_SHUT + VS_TREE_RAMP) return mask;
  frameOf(t);
  distanceOf();
  const d = R[DIST] as number;
  let tree = 1;
  if (d < VS_TREE_SHUT + VS_TREE_RAMP) {
    const e = (d - VS_TREE_SHUT) / VS_TREE_RAMP;
    tree = e <= 0 ? 0 : e * e * e * (e * (e * 6 - 15) + 10);
  }
  let clutter = 1;
  if (d < VS_CLUTTER_SHUT + VS_CLUTTER_RAMP) {
    const e = (d - VS_CLUTTER_SHUT) / VS_CLUTTER_RAMP;
    clutter = e <= 0 ? 0 : e * e * e * (e * (e * 6 - 15) + 10);
  }
  if (tree === 1 && clutter === 1) return mask;
  return { tree: mask.tree * tree, clutter: mask.clutter * clutter, meadow: mask.meadow * clutter, bare: mask.bare, loose: (mask.loose ?? 1) * tree };
}

/** Whether (x, z) is on a turnout's gravel: inside its lot. A turnout's lot is only where its cell is, so nothing asks a place that cannot be on one. Makes nothing once the cell is made. */
export function valleyStopSurfaceAt(seed: number, x: number, z: number): boolean {
  ASK[0] = x;
  ASK[1] = z;
  const t = heldFor(seed);
  if (t === null) return false;
  if (x < t.xLo || x > t.xHi || z < t.zLo || z > t.zHi) return false;
  frameOf(t);
  if ((R[B] as number) < 0) return false;
  distanceOf();
  return R[DIST] === 0;
}
