/**
 * The engine's cliff bands kept off a highway village's cut face, as the gas stations' pads keep them off their far side (`roadside/groundStop.ts`, `stopKeepD`; asked through the same hook, `roadside/hooks.ts`): the bands are exactly zero
 * within `CLIFF_ROAD_NEAR` (30 m) of the centre line, so past 30 m the share kept is 0 over the terrace and its blends (to `VH_FLAT + wMax` m inland, the length and its ends) and rises to 1 over `CLIFF_KEEP_RAMP` m from there (a cubic ease of the
 * distance, in 128ths: a frozen record for each, so that answering stores nothing). Null where the town's keep stands: no village's reach holds the point, or the ground is read without stops or for a village's making.
 *
 * Simulation code: `+ - * /`, `floor`, `sqrt` only.
 */
import { CLIFF_ROAD_NEAR } from "@csarkosh/engine/sim/cliffs";
import { smootherstepInto, STEP_R } from "../town/fill.js";
import { readingSite } from "../town/reading.js";
import { CLIFF_KEEP_RAMP } from "../town/roadsideTuning.js";
import { VH_FLAT } from "../town/villageTuning.js";
import { readingWithoutStops } from "../roadside/reading.js";
import { ASK, heldHighway } from "./lookup.js";
import { villageMaking } from "./guard.js";

const floor = Math.floor;
const sqrt = Math.sqrt;

const LEVELS = 128;
const KEEPS: readonly { readonly v: number; readonly dx: number; readonly dz: number }[] = Array.from({ length: LEVELS + 1 }, (_, k) => Object.freeze({ v: k / LEVELS, dx: 0, dz: 0 }));

export function villageKeepD(seed: number, u: number, uDz: number, z: number): { readonly v: number; readonly dx: number; readonly dz: number } | null {
  void uDz;
  if (u <= CLIFF_ROAD_NEAR) return null;
  ASK[1] = z;
  const v = heldHighway(seed);
  if (v === null) return null;
  if (villageMaking() || readingSite() || readingWithoutStops()) return null;
  const lo = v.zA - v.weA;
  const hi = v.zB + v.weB;
  const along = z < lo ? lo - z : z > hi ? z - hi : 0;
  const across = u - (VH_FLAT + v.wMax);
  const du = across > 0 ? across : 0;
  const dist = sqrt(du * du + along * along);
  if (dist >= CLIFF_KEEP_RAMP) return null;
  smootherstepInto(0, CLIFF_KEEP_RAMP, dist);
  return KEEPS[floor((STEP_R[0] as number) * LEVELS + 0.5)] as { readonly v: number; readonly dx: number; readonly dz: number };
}
