/**
 * The shelter as walked ground and walls, in the field's own vocabulary (`sim/town/steps/field.ts`), as the cabin's are: the plank floor as one level stand (its frame on the open front's edge), a ramp down from that edge to the land (a stand sloping at
 * `RAMP_GRADE` as far as the land needs, as the cabin's apron), the back wall and the two side walls as thin bars, and the bench as a bar (none where it is broken). The fire ring's stones, the posts' feet and everything loose are not solid. At most four bars
 * and two stands. Handed to the field by `forestStepsNear` (`cabinSteps.ts`) through `shelterStepsNear`.
 *
 * `shelterStepsNear(seed, x, z)` asks `trailNear` (so makes a record's search the first time a point of its box is asked, as the mask does) and answers the steps of a shelter whose site is within `STEPS_REACH` of the point; the steps are made once per record
 * and kept in a small ring (at most `KEPT_MOST`, the oldest dropped). A hit and a miss allocate nothing once the record and its steps are made.
 *
 * Simulation code: `+ - * /`, `floor`, `abs`, `min`, `max`, `sqrt` only.
 */
import { elevationSampleAt } from "@csarkosh/engine/sim/terrain";
import { HULL_RADIUS } from "../town/hull.js";
import type { Bar, Stand, Steps } from "../town/steps/field.js";
import { WALL, shelterPlan, type ShelterPlan } from "./shelter.js";
import { TRAIL_D, trailNear, type Trailhead } from "./trailhead.js";

/** The ramp's grade (as the cabin's apron), and the farthest it may run from the floor's front edge, metres. */
export const RAMP_GRADE = 0.7;
export const RAMP_MOST = 3;
/** How far from a shelter's site its steps are given, metres: the floor's corner, its ramp's end and a hull's margin are all inside it. */
export const STEPS_REACH = 8;
const KEPT_MOST = 16;

/** A box of the plan's frame as a bar: `s` from `s0` to `s1`, `f` from `f0` to `f1`. */
function box(p: ShelterPlan, s0: number, s1: number, f0: number, f1: number): Bar {
  const s = (s0 + s1) / 2;
  const f = (f0 + f1) / 2;
  return { cx: p.x - p.fz * s + p.fx * f, cz: p.z + p.fx * s + p.fz * f, ux: -p.fz, uz: p.fx, hu: (s1 - s0) / 2, hv: (f1 - f0) / 2, radius: HULL_RADIUS };
}

/** The steps of one shelter. */
export function shelterSteps(p: ShelterPlan): Steps {
  const hw = p.width / 2;
  const hd = p.depth / 2;
  const bars: Bar[] = [];
  // The back wall across the whole width, the side walls from the back to the open front's edge.
  bars.push(box(p, -hw, hw, -hd, -hd + WALL));
  bars.push(box(p, -hw, -hw + WALL, -hd, hd));
  bars.push(box(p, hw - WALL, hw, -hd, hd));
  if (p.bench.broken === 0) bars.push(box(p, p.bench.s0, p.bench.s1, p.bench.f0, p.bench.f1));
  // The frame of both stands: on the front edge, `o` out from it (negative over the floor), `s` along it.
  const w = { ax: p.x + p.fx * hd, az: p.z + p.fz * hd, tx: -p.fz, tz: p.fx, nx: p.fx, nz: p.fz };
  const stands: Stand[] = [];
  stands.push({ kind: "porch", building: -2, w, s0: -hw, s1: hw, top: [[-2 * hd, p.floor], [0, p.floor]], drawn: [-2 * hd, 0], sides: true });
  // The ramp between the side walls: down at the grade until it is under the land at three places across it.
  const hs = hw - WALL;
  const groundAt = (s: number, o: number): number => elevationSampleAt(p.seed, w.ax + w.tx * s + w.nx * o, w.az + w.tz * s + w.nz * o).h;
  let reach = RAMP_MOST;
  for (let k = 0; k <= 30; k++) {
    const d = (RAMP_MOST * k) / 30;
    const at = p.floor - RAMP_GRADE * d;
    if (at <= groundAt(-hs, d) && at <= groundAt(0, d) && at <= groundAt(hs, d)) {
      reach = d;
      break;
    }
  }
  stands.push({ kind: "porch steps", building: -2, w, s0: -hs, s1: hs, top: [[0, p.floor], [reach, p.floor - RAMP_GRADE * reach]], drawn: [0, reach], sides: true });
  return { stands, bars };
}

// ---- the steps held by record ----

const KEPT_REC: (Trailhead | null)[] = new Array<Trailhead | null>(KEPT_MOST).fill(null);
const KEPT_STEPS: (Steps | null)[] = new Array<Steps | null>(KEPT_MOST).fill(null);
const KEPT_HEAD = new Int32Array(1);

/** Out of line: the steps of the record's shelter, made and kept (the oldest of `KEPT_MOST` dropped). */
function keep(rec: Trailhead): Steps {
  const made = shelterSteps(shelterPlan(rec));
  const at = KEPT_HEAD[0] as number;
  KEPT_REC[at] = rec;
  KEPT_STEPS[at] = made;
  KEPT_HEAD[0] = (at + 1) % KEPT_MOST;
  return made;
}

/** Forgets every shelter's steps held (for a test that makes them again). */
export function shelterStepsForget(): void {
  for (let k = 0; k < KEPT_MOST; k++) {
    KEPT_REC[k] = null;
    KEPT_STEPS[k] = null;
  }
  KEPT_HEAD[0] = 0;
}

/** The steps of the shelter whose site is within `STEPS_REACH` of (x, z), or null: none near, or this thread holds no table for the point (nothing is made of one). */
export function shelterStepsNear(seed: number, x: number, z: number): Steps | null {
  const rec = trailNear(seed, x, z);
  if (rec === null || (TRAIL_D[1] as number) > STEPS_REACH) return null;
  for (let k = 0; k < KEPT_MOST; k++) if (KEPT_REC[k] === rec) return KEPT_STEPS[k] as Steps;
  return keep(rec);
}
