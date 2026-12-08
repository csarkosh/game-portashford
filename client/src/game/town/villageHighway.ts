/**
 * A highway village's ground (`sim/villages/highway.ts` says where each thing stands): the frontage lane and the shoulder before it, as one continuous ribbon each, in the valley villages' look (`villageGeometry.ts`).
 *
 * - **Rows.** The highway's own frame: z along, `u` metres inland of the centre line (x = `highwayCentreAt(z) + u`). The terrace is level across at the highway's grade at z (`highwayPlaneAt`), from the bed's edge to `VH_FLAT` m inland, over the
 *   village's length `zA` to `zB`. Both ribbons are laid in rows `ROW` m of z apart (equal rows, from `zA` to `zB`), a quad between each two rows, every corner on the plane at its own z plus `TURNOUT_LIFT` (the drawn terrain stands up to 21.5 mm over a graded plane:
 *   `turnoutKinds.ts`), so a bending or climbing highway is followed row by row and no strip's end can open a gap or overlap another's.
 * - **The lane** (u `VH_LANE_LO` to `VH_LANE_HI`, the simulation's `parking` strips) is the valleys' gravel. **The shoulder** (u from the bed's edge, `SHOULDER_FROM`, to the lane) is graded bare ground in the simulation: it is laid as the same gravel, packed and darker (a lower tint, more dirt),
 *   sharing the lane's edge vertex for vertex, so that the frontage reads as one wide gravel shoulder. The power line's poles stand in it (u 9) and are the line's.
 * - **The ends** (`taperRows`): the ribbon does not stop at `zA` and `zB` with a cut edge but goes on over the terrace's end blend (`weA`, `weB` m, at least 12), its outer edge coming in from u `VH_LANE_HI` to the shoulder's inner edge (`SHOULDER_FROM`) by a smoothstep, so the width falls monotonically to nothing at the tip, as a
 *   shoulder tapers out. Where the ground is the plane (the rows from `zA` to `zB`) a corner is on the plane at `TURNOUT_LIFT`; over the blend the ground is no longer the plane, so each corner takes the engine's ground at its own point plus `TAPER_LIFT` (4 cm: the drawn terrain stands up to ~2 cm over the
 *   ground function near a graded crest, the turnouts' measured rule, `turnoutKinds.ts` `pathRows`), in rows at most `TAPER_ROW` m of z apart. The end signs stand 20 m beyond each end at u 8: the taper may pass under their posts (it is gravel there where it is wider than 8 - 5.6 m of ground).
 * - **The ground item** of the stream: the village's reach box's centre and half diagonal (a valley's is `GROUND_RADIUS` about its centre).
 */
import { ROAD_BED_HALF } from "@csarkosh/engine/sim/road";
import { elevationSampleAt } from "@csarkosh/engine/sim/terrain";
import { VH_LANE_HI, VH_LANE_LO } from "../../sim/town/villageTuning.js";
import { highwayCentreAt, villagePlaneAt, type Village } from "../../sim/villages/record.js";
import type { Over } from "./groundSurfaces.js";
import type { TownGround } from "./townTypes.js";
import type { MeshBuilder } from "./meshBuilder.js";
import { GRAVEL } from "./palette.js";
import { Surface, type P2, type P3 } from "./surface.js";
import { TURNOUT_LIFT } from "./turnoutKinds.js";
import { planeGround } from "./villageBuildings.js";

/** The rows' spacing in z at most, metres. */
export const ROW = 2;
/** The taper's rows' spacing in z at most, metres: the ground is asked at each corner. */
export const TAPER_ROW = 1;
/** A taper corner's lift over the engine's ground function, metres. */
export const TAPER_LIFT = 0.04;
/** Where the shoulder begins inland: 10 cm past the highway's bed edge, so that the highway's own paving is not covered. */
export const SHOULDER_FROM = ROAD_BED_HALF + 0.1;
/** The lane's gravel and the shoulder's (packed and darker). */
export const LANE_OVER: Over = { tint: [0.95, 0.9, 0.82], dirt: 0.3, wear: 0.12 };
export const SHOULDER_OVER: Over = { tint: [0.84, 0.78, 0.7], dirt: 0.5, wear: 0.1 };

/** The z of each row of a village's lane: from `zA` to `zB` in equal steps of at most `ROW`. */
export function rowsOf(v: Village): number[] {
  const n = Math.max(1, Math.ceil((v.zB - v.zA) / ROW));
  const out: number[] = [];
  for (let i = 0; i <= n; i++) out.push(v.zA + ((v.zB - v.zA) * i) / n);
  return out;
}

/** The point `u` m inland of the highway's centre at row z. */
export function inlandAt(v: Village, z: number, u: number): P2 {
  return [highwayCentreAt(v, z) + u, z];
}

/**
 * The rows of one end's taper, from the end (`zEnd`, `zA` or `zB`, the first row, at the full width) outward over `we` metres to the tip: `[z, u of the outer edge]`, at most `TAPER_ROW` m apart. The outer edge eases from `VH_LANE_HI` to `SHOULDER_FROM` (a smoothstep of the
 * fraction along), the width `VH_LANE_HI - SHOULDER_FROM` times its complement: monotone, and 0 at the tip.
 */
export function taperRows(zEnd: number, we: number, dir: 1 | -1): [number, number][] {
  const n = Math.max(1, Math.ceil(we / TAPER_ROW));
  const out: [number, number][] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const e = t * t * (3 - 2 * t);
    out.push([zEnd + dir * we * t, i === n ? SHOULDER_FROM : VH_LANE_HI - (VH_LANE_HI - SHOULDER_FROM) * e]);
  }
  return out;
}

/** Lays the shoulder and the lane into `flat`: a quad of each ribbon between every two rows, then each end's taper. */
export function laneInto(seed: number, v: Village, flat: MeshBuilder): void {
  const surf = new Surface(planeGround(seed, v), () => flat);
  const rows = rowsOf(v);
  for (let i = 0; i + 1 < rows.length; i++) {
    const z0 = rows[i] as number;
    const z1 = rows[i + 1] as number;
    surf.pave([inlandAt(v, z0, SHOULDER_FROM), inlandAt(v, z0, VH_LANE_LO), inlandAt(v, z1, VH_LANE_LO), inlandAt(v, z1, SHOULDER_FROM)], TURNOUT_LIFT, GRAVEL, SHOULDER_OVER);
    surf.pave([inlandAt(v, z0, VH_LANE_LO), inlandAt(v, z0, VH_LANE_HI), inlandAt(v, z1, VH_LANE_HI), inlandAt(v, z1, VH_LANE_LO)], TURNOUT_LIFT, GRAVEL, LANE_OVER);
  }
  taperInto(seed, v, flat, v.zA, v.weA, -1);
  taperInto(seed, v, flat, v.zB, v.weB, 1);
}

/** One end's taper: the shoulder and the lane narrowing over the end blend, the corners on the plane at the end's own row and on the engine's ground beyond it. */
function taperInto(seed: number, v: Village, flat: MeshBuilder, zEnd: number, we: number, dir: 1 | -1): void {
  const base = planeGround(seed, v);
  // The end row is the level part's own (on the plane); every row beyond it is over the blend, where the ground is the engine's.
  const onPlane = (z: number): boolean => z >= v.zA && z <= v.zB;
  const ground: TownGround = { ...base, heightAt: (x, z) => (onPlane(z) ? villagePlaneAt(v, x, z) : elevationSampleAt(seed, x, z).h) };
  const surf = new Surface(ground, () => flat);
  const lift = (z: number): number => (onPlane(z) ? TURNOUT_LIFT : TAPER_LIFT);
  const rows = taperRows(zEnd, we, dir);
  const at = (z: number, u: number): P3 => [highwayCentreAt(v, z) + u, z, lift(z)];
  for (let i = 0; i + 1 < rows.length; i++) {
    const [z0, o0] = rows[i] as [number, number];
    const [z1, o1] = rows[i + 1] as [number, number];
    const m0 = Math.min(VH_LANE_LO, o0);
    const m1 = Math.min(VH_LANE_LO, o1);
    surf.poly([at(z0, SHOULDER_FROM), at(z0, m0), at(z1, m1), at(z1, SHOULDER_FROM)], GRAVEL, SHOULDER_OVER);
    if (o0 > VH_LANE_LO + 1e-9 || o1 > VH_LANE_LO + 1e-9) surf.poly([at(z0, m0), at(z0, o0), at(z1, o1), at(z1, m1)], GRAVEL, LANE_OVER);
  }
}

/** The ground item's centre and radius: the reach box's. */
export function groundItemOf(v: Village): { x: number; z: number; r: number } {
  const hx = (v.xHi - v.xLo) / 2;
  const hz = (v.zHi - v.zLo) / 2;
  return { x: (v.xLo + v.xHi) / 2, z: (v.zLo + v.zHi) / 2, r: Math.sqrt(hx * hx + hz * hz) + 2 };
}
