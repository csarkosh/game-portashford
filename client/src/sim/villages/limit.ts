/**
 * The speed limit in a village: `VG_LIMIT` (12 m/s) from `VG_LIMIT_HALF` m either side of its centre along the road, easing in a straight line to the road's normal limit over the next `VG_LIMIT_EASE` m each end, held for a car
 * within `VG_LIMIT_ACROSS` m of the road's centre line. A pure function of the world's seed and the place: `villageLimitAt(seed, x, z, normal)` answers `normal` away from a village and never more than it. Not wired into the car's step in
 * this stage (this branch's car has one limit, `FULL_SPEED`, with no limit by place: `car/limit.ts` is on another branch); the stage that wires it asks this from the place's limit.
 *
 * Simulation code: `+ - * /`, `abs`, `min`, `max` only. Allocates nothing once the village is made.
 */
import { VG_LIMIT, VG_LIMIT_ACROSS, VG_LIMIT_EASE, VG_LIMIT_HALF } from "../town/villageTuning.js";
import { ASK, heldVillage } from "./lookup.js";
import { NODES, SITE_VALLEY } from "./record.js";

const abs = Math.abs;
const floor = Math.floor;
const min = Math.min;

/** Where `villageLimitInto` leaves its answer. Read at once. */
export const LIMIT_R = new Float64Array(1);

/** Leaves in `LIMIT_R[0]` the most speed (m/s) a car at (x, z) is let reach: `normal` outside a village's road, the village's limit inside it, easing between. Allocates nothing (an answer returned as a fraction is a number on the heap). */
export function villageLimitInto(seed: number, x: number, z: number, normal: number): void {
  LIMIT_R[0] = normal;
  ASK[0] = x;
  ASK[1] = z;
  const v = heldVillage(seed);
  if (v === null || v.site !== SITE_VALLEY) return;
  const along = abs(x - v.cx);
  if (along >= VG_LIMIT_HALF + VG_LIMIT_EASE) return;
  // The road's centre z at x, from the tables (written out here: a call that answers a fraction hands back a number on the heap).
  const s = x - v.nx0;
  const j = floor(s);
  const n = j < 0 ? 0 : j > NODES - 2 ? NODES - 2 : j;
  const c0 = v.cz[n] as number;
  if (abs(z - (c0 + ((v.cz[n + 1] as number) - c0) * (s - n))) > VG_LIMIT_ACROSS) return;
  if (VG_LIMIT >= normal) return;
  const e = along <= VG_LIMIT_HALF ? 0 : (along - VG_LIMIT_HALF) / VG_LIMIT_EASE;
  LIMIT_R[0] = min(normal, VG_LIMIT + (normal - VG_LIMIT) * e);
}

/** `villageLimitInto`'s answer as a return value, for what asks once (a tool, a test). */
export function villageLimitAt(seed: number, x: number, z: number, normal: number): number {
  villageLimitInto(seed, x, z, normal);
  return LIMIT_R[0] as number;
}
