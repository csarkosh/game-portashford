/**
 * Which forest places show a light at night, and where: a cabin's window (every cabin whose door is shut and whose window is not boarded), a camp's lantern on its pole (a camp with one standing: two in three of
 * them) and a lookout tower's cab (the first variant, door shut and shutters propped open: all of them) and a table's oil lamp (every table). Pure and the screen's own (nothing in the simulation or on the wire): the choice is a hash of its own (`cellHash` of the world's seed
 * and the cell, salted), so the plans do not move; the light's place is read from the geometry files' own helpers, so it is where the glass is. What is drawn is `lightGeometry.ts`; when it is put out is `lightTrip.ts`.
 */
import type { CabinPlan } from "../../sim/forest/cabin.js";
import type { CampPlan } from "../../sim/forest/camp.js";
import type { MinePlan } from "../../sim/forest/mine.js";
import { cellHash } from "../../sim/forest/cells.js";
import type { TablePlan } from "../../sim/forest/table.js";
import type { TowerPlan } from "../../sim/forest/tower.js";
import { cabinWindow } from "./cabinGeometry.js";
import { lanternGlassAt } from "./campGeometry.js";
import { lampGlassAt } from "./tableGeometry.js";
import { cabCentre } from "./towerGeometry.js";

/** A light: one place's glowing mesh, and when the eye puts it out. */
export type ForestLight = {
  /** Unique among all forest lights of one world: the place's cell and kind (a whole number under 2^30, so a small integer to a map). */
  readonly key: number;
  /** 1 cabin, 2 camp, 3 tower, 4 table; 5 a mine's breath and drip (`mineVoice`: not a light, never drawn by the light stream, only heard). */
  readonly kind: 1 | 2 | 3 | 4 | 5;
  /** The light's own place (the window's, the lantern's or the cab's middle), world. */
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** Inside this distance of the eye, in plan, the light goes out; it comes back only when the eye is beyond `back`. */
  readonly trip: number;
  readonly back: number;
  readonly cabin: CabinPlan | null;
  readonly camp: CampPlan | null;
  readonly tower: TowerPlan | null;
  readonly table: TablePlan | null;
};

/** The distances, metres, inside which a light goes out and beyond which it comes back (a gap, so that it does not flicker at the boundary). */
export const CABIN_TRIP = 40;
export const CABIN_BACK = 200;
export const CAMP_TRIP = 30;
export const CAMP_BACK = 200;
export const TOWER_TRIP = 90;
export const TOWER_BACK = 320;
export const TABLE_TRIP = 25;
export const TABLE_BACK = 200;

/** The hash's salt ("LITE"). */
const SALT = 0x4c495445;

/** The key of a place of `kind` in cell `(i, j)`: its cell (as the stream's own keys are) times four, plus the kind (a table's 4 is the next cell's 0, which no kind is). */
const keyOf = (kind: 1 | 2 | 3 | 4, i: number, j: number): number => (i * 8192 + (j + 4096)) * 4 + kind;

/** The cabin's light, or null: every cabin whose door is shut and whose window is not boarded (a broken pane still shows the light; the first rule, whole panes and one in two, lit 2 cabins of 357). */
export function cabinLight(plan: CabinPlan, _seed: number, i: number, j: number): ForestLight | null {
  if (plan.door !== 0 || plan.boarded) return null;
  const w = cabinWindow(plan);
  return { key: keyOf(1, i, j), kind: 1, x: w.x, y: w.y, z: w.z, trip: CABIN_TRIP, back: CABIN_BACK, cabin: plan, camp: null, tower: null, table: null };
}

/** The camp's light, or null: only a camp with a lantern standing on its pole (the first listed), and of those two in three. */
export function campLight(plan: CampPlan, seed: number, i: number, j: number): ForestLight | null {
  const thing = plan.things.find((t) => t.kind === 4 && !t.tipped);
  if (thing === undefined) return null;
  if (((cellHash(seed ^ SALT, i, j) >>> 1) % 3) === 2) return null;
  const g = lanternGlassAt(plan, thing);
  return { key: keyOf(2, i, j), kind: 2, x: g.x, y: g.y, z: g.z, trip: CAMP_TRIP, back: CAMP_BACK, cabin: null, camp: plan, tower: null, table: null };
}

/** The tower's light, or null: every tower of the first variant (door shut, shutters propped open); `(ti, tj)` is its tower cell. */
export function towerLight(plan: TowerPlan, _seed: number, ti: number, tj: number): ForestLight | null {
  if (plan.variant !== 0) return null;
  const c = cabCentre(plan);
  return { key: keyOf(3, ti, tj), kind: 3, x: c.x, y: c.y, z: c.z, trip: TOWER_TRIP, back: TOWER_BACK, cabin: null, camp: null, tower: plan, table: null };
}

/** The table's light: every table has one, at its lamp's glass. */
export function tableLight(plan: TablePlan, _seed: number, i: number, j: number): ForestLight {
  const g = lampGlassAt(plan);
  return { key: keyOf(4, i, j), kind: 4, x: g.x, y: g.y, z: g.z, trip: TABLE_TRIP, back: TABLE_BACK, cabin: null, camp: null, tower: null, table: plan };
}

/** How high over the sill the mine's voice sounds, metres: the opening's middle. */
export const MINE_VOICE_UP = 1;

/**
 * The mine's voice: not a light (the light stream is never given it, and nothing is drawn for it), a record the places' sounds hear as they hear a light so that it is chosen among the nearest three and fades at its edge. Its place is the closure's (the portal's sill point). Its key is
 * negative (a light's is not, and -1 is a free slot's), unique to the cell: `-2 - (mi * 8192 + mj + 4096)`. It never goes out, so it has no trip.
 */
export function mineVoice(plan: MinePlan, mi: number, mj: number): ForestLight {
  return { key: -2 - (mi * 8192 + (mj + 4096)), kind: 5, x: plan.portal.x, y: plan.sill + MINE_VOICE_UP, z: plan.portal.z, trip: 0, back: 0, cabin: null, camp: null, tower: null, table: null };
}
