/**
 * The adit as walked ground and walls, in the field's own vocabulary (`sim/town/steps/field.ts`). The walked ground is a height field (the higher of the land and every stand's top): **the dump's top** is two level `"porch"` stands at
 * the sill's height (the collar's floor and the first stretch of the top, then the rest, each as wide as the drawn top is at its narrower end, so that nothing walked is outside what is drawn); the land beside the portal is at or over
 * the top, so the top is got onto at grade from the hillside, and its high sides are the stands' own walls. Nothing is walked off or under: the top's edges (from 1.5 m out, where the land has fallen away) and its lip are thin bars (the edges from 2.9 m out, past the collar and the lane beside it),
 * and a bar runs along the dump's skirt where it stands over the land, so that a walker cannot walk under the rock. The collar's first set's posts, the closure across the second set, the collar's two sides and the car where it
 * stands on the rails are bars; the hill behind is the land and is not entered; the mound is not solid. The rest (the ties, rails, pipes, props, drum, the tipped car) is walked over or round.
 *
 * Simulation code: `+ - * /`, `floor`, `abs`, `min`, `max`, `sqrt` only.
 */
import { HULL_RADIUS } from "../town/hull.js";
import type { Bar, Stand, Steps } from "../town/steps/field.js";
import { CAR_LEN, CAR_WIDE, CLOSURE_F, DUMP_SLOPE, OPEN_W, POST_R, RAY_MOST, SET_F, SKIRT_N, dumpHalf, type MinePlan } from "./mine.js";

/** Where the way up the dump's end is: its middle across the top (`RAMP_S` either side of the middle, the lip ring's own place), and its width. */
export const RAMP_HALF = 0.7;
/** The lip ring's point the way up leaves from, for each side (the ring's index). */
export const rampIndex = (side: number): number => (side < 0 ? 10 : 12);
/** The side the way up the end is on: the side away from the rust stain. */
export const rampSide = (p: MinePlan): -1 | 1 => (p.stainSide < 0 ? 1 : -1);

/** How far in from the stand's edge the edge bars run (they are the edge: the hull is held off them), and where along the dump they begin. */
const EDGE_FROM = 2.9;
const EDGE_HALF = 0.05;
/** A skirt segment is walled where both its ends stand this far out from the top's edge. */
const SKIRT_WALL_D = 0.5;

/** A box of the mine's frame as a bar: `s` from `s0` to `s1`, `f` from `f0` to `f1`, held off by the hull's radius. */
function barSF(p: MinePlan, s0: number, s1: number, f0: number, f1: number, hv = 0): Bar {
  const s = (s0 + s1) / 2;
  const f = (f0 + f1) / 2;
  return { cx: p.x - p.fz * s + p.fx * f, cz: p.z + p.fx * s + p.fz * f, ux: -p.fz, uz: p.fx, hu: (s1 - s0) / 2, hv: hv > 0 ? hv : (f1 - f0) / 2, radius: HULL_RADIUS };
}

/** A stand with its frame at P looking out along the facing: `n` out along `f`, `t` along `s`. */
function standOf(p: MinePlan, half: number, f0: number, f1: number): Stand {
  return { kind: "porch", building: -2, w: { ax: p.x, az: p.z, tx: -p.fz, tz: p.fx, nx: p.fx, nz: p.fz }, s0: -half, s1: half, top: [[f0, p.sill], [f1, p.sill]], drawn: [f0, f1], sides: true };
}

/** The steps of one mine. */
export function mineSteps(p: MinePlan): Steps {
  const stands: Stand[] = [];
  const bars: Bar[] = [];
  const len = p.len;
  const mid = len / 2;
  // The top: from the old face to its middle as wide as the top is at the portal, then to the lip as wide as it is at the middle.
  stands.push(standOf(p, dumpHalf(len, 0), 0, mid));
  stands.push(standOf(p, dumpHalf(len, mid), mid, len - 0.2));
  const hA = dumpHalf(len, 0);
  const hB = dumpHalf(len, mid);
  // Its edges, from where the land has fallen away, and its lip.
  for (const sg of [-1, 1]) {
    bars.push(barSF(p, sg * hA - EDGE_HALF, sg * hA + EDGE_HALF, EDGE_FROM, mid));
    bars.push(barSF(p, sg * hB - EDGE_HALF, sg * hB + EDGE_HALF, mid, len - 0.2));
  }
  // The way up: a sloped stand down the end, 1.4 m wide, to where the end meets the land; the lip's bar leaves its width open.
  const side = rampSide(p);
  const ri = rampIndex(side);
  const rs = p.skirt.s[ri] as number;
  const rd = Math.max(p.skirt.d[ri] as number, 0.3);
  stands.push({ kind: "porch steps", building: -2, w: { ax: p.x - p.fz * rs + p.fx * len, az: p.z + p.fx * rs + p.fz * len, tx: -p.fz, tz: p.fx, nx: p.fx, nz: p.fz }, s0: -RAMP_HALF, s1: RAMP_HALF, top: [[-0.2, p.sill], [0, p.sill], [rd, (p.skirt.d[ri] as number) >= RAY_MOST - 1e-9 ? (p.skirt.g[ri] as number) + 0.02 : p.sill - DUMP_SLOPE * rd]], drawn: [0, rd], sides: true });
  bars.push(barSF(p, -hB, rs - RAMP_HALF, len - 0.2 - EDGE_HALF, len - 0.2 + EDGE_HALF));
  bars.push(barSF(p, rs + RAMP_HALF, hB, len - 0.2 - EDGE_HALF, len - 0.2 + EDGE_HALF));
  // The collar: the first set's two posts, the closure across the second set, the two sides.
  const post = OPEN_W / 2 + POST_R;
  const first = SET_F[0] as number;
  for (const sg of [-1, 1]) {
    bars.push(barSF(p, sg * post - POST_R, sg * post + POST_R, first - POST_R, first + POST_R));
    bars.push(barSF(p, sg * 0.99, sg * 1.01, 0, first + POST_R));
  }
  bars.push(barSF(p, -post, post, CLOSURE_F - 0.06, CLOSURE_F + 0.06));
  if (p.car.mode === 1) bars.push(barSF(p, -CAR_WIDE / 2, CAR_WIDE / 2, p.car.f - CAR_LEN / 2, p.car.f + CAR_LEN / 2));
  // Under the skirt: a bar along each stretch of the foot where the dump stands over the land.
  const sk = p.skirt;
  for (let k = 0; k + 1 < SKIRT_N; k++) {
    if ((sk.d[k] as number) < SKIRT_WALL_D || (sk.d[k + 1] as number) < SKIRT_WALL_D) continue;
    if (k === ri || k === ri - 1) continue;
    const s0 = (sk.s[k] as number) + (sk.ns[k] as number) * (sk.d[k] as number);
    const f0 = (sk.f[k] as number) + (sk.nf[k] as number) * (sk.d[k] as number);
    const s1 = (sk.s[k + 1] as number) + (sk.ns[k + 1] as number) * (sk.d[k + 1] as number);
    const f1 = (sk.f[k + 1] as number) + (sk.nf[k + 1] as number) * (sk.d[k + 1] as number);
    const ds = s1 - s0;
    const df = f1 - f0;
    const l = Math.sqrt(ds * ds + df * df);
    if (l < 1e-6) continue;
    const us = ds / l;
    const uf = df / l;
    const cs = (s0 + s1) / 2;
    const cf = (f0 + f1) / 2;
    bars.push({ cx: p.x - p.fz * cs + p.fx * cf, cz: p.z + p.fx * cs + p.fz * cf, ux: -p.fz * us + p.fx * uf, uz: p.fx * us + p.fz * uf, hu: l / 2, hv: 0.1, radius: HULL_RADIUS });
  }
  return { stands, bars };
}
