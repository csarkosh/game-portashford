/**
 * A turnout's frame and its lot's shape, shared by the record's making (which lays the path's heights on the lot's blend) and the ground hooks: the road's own frame at a place (`a` along x from the lot's upstream end, `b` out from the
 * bed's edge on the lot's side, the plane's height), the distance from (a, b) to the lot's trapezoid and, on a picnic ground, to the apron's rectangle, and the weight with which the lot is laid over the natural ground. A file with no
 * import of the lookup or the record's code (only the record's type), so that the record and the hooks can both read it.
 *
 * Simulation code: `+ - * /`, `floor`, `abs`, `min`, `max`, `sqrt` only. Nothing is allocated: the place asked is written to `AT` first, the frame is left in `R`.
 */
import { ROAD_BED_HALF } from "@csarkosh/engine/sim/road";
import { VS_APRON_A0, VS_APRON_A1, VS_APRON_DEEP, VS_BLEND, VS_DEPTH, VS_LEN, VS_TAPER } from "../town/valleyStopTuning.js";
import type { Turnout } from "./record.js";

const floor = Math.floor;
const sqrt = Math.sqrt;

/** Nodes before the lot's upstream end and past its downstream end: the blend's reach and a metre or two over. */
export const NODE_PAD = 8;
/** How many nodes the tables have: one a metre from `x0 - NODE_PAD` to `x0 + VS_LEN + NODE_PAD`. */
export const NODES = VS_LEN + 2 * NODE_PAD + 1;

/** The place `frameOf` is asked about: x, z. */
export const AT = new Float64Array(2);

/** The frame of the place asked, by `frameOf`: along, across, the across's partials in x and z, the plane's height and its slope in x; and `distanceOf`'s: the distance to the lot and its direction in (a, b). */
export const R = new Float64Array(10);
export const A = 0;
export const B = 1;
export const DBX = 2;
export const DBZ = 3;
export const G = 4;
export const GD = 5;
export const DIST = 6;
export const GA = 7;
export const GB = 8;

/** The lot's outline in (a, b): the road's edge, the downstream end's cut, the back, the upstream end's cut, each as a segment (a, b, a, b). */
const SEGS = new Float64Array([0, 0, VS_TAPER, VS_DEPTH, VS_TAPER, VS_DEPTH, VS_LEN - VS_TAPER, VS_DEPTH, VS_LEN - VS_TAPER, VS_DEPTH, VS_LEN, 0, VS_LEN, 0, 0, 0]);

/** Leaves in `R` the lot's frame at `AT` (x, z): `a`, `b`, the partials of `b` in x and z, the plane's height `g` and its slope in x. */
export function frameOf(t: Turnout): void {
  const x = AT[0] as number;
  const z = AT[1] as number;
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
export function distanceOf(): void {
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

/** Folds into `R` the apron's rectangle (a picnic ground's): where it is nearer than the lot, `R`'s distance and direction are its own. Call after `distanceOf`. */
export function apronOf(): void {
  const a = R[A] as number;
  const b = R[B] as number;
  const ca = a < VS_APRON_A0 ? VS_APRON_A0 : a > VS_APRON_A1 ? VS_APRON_A1 : a;
  const cb = b < VS_DEPTH ? VS_DEPTH : b > VS_DEPTH + VS_APRON_DEEP ? VS_DEPTH + VS_APRON_DEEP : b;
  const da = a - ca;
  const db = b - cb;
  const d = sqrt(da * da + db * db);
  if (d >= (R[DIST] as number)) return;
  R[DIST] = d;
  R[GA] = d > 0 ? da / d : 0;
  R[GB] = d > 0 ? db / d : 0;
}

/** The lot's weight at a distance from it: 1 on it, a cubic ease to 0 over `VS_BLEND` m. */
export function weightAt(dist: number): number {
  if (dist >= VS_BLEND) return 0;
  const u = dist / VS_BLEND;
  return 1 - u * u * (3 - 2 * u);
}
