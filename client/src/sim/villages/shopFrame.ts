/**
 * What a village's building is to the town's builders and to the walk-in rooms alike: the record (`sim/villages/record.ts`), the town's `Building` made from it, and a shop's front frame and door (`shopOpening`). Drawing
 * (`game/town/villageBuildings.ts`) and the rooms a player walks into (`sim/inside/villageRooms.ts`) read the same frame and the same door, so the room's door is the drawn door. Simulation code: the arithmetic of AGENTS.md applies.
 */
import { frontFrame } from "../town/port/business/frame.js";
import { bayGeo } from "../town/port/business/units.js";
import type { Rng } from "../town/rng.js";
import type { Building, FrontFrame, Material } from "../town/types.js";
import { B_ERA, B_HU, B_HV, B_KIND, B_NX, B_NZ, B_ROOF, B_SEED, B_STOREYS, B_UX, B_UZ, B_X, B_Z, BUILDING_STRIDE, KIND_BAR, KIND_HOUSE, ROOF_GABLE, type Village } from "./record.js";

/** The ids the simulation's box and the drawn building are named by in the builders' plan: 4 to 253 (the plan's arrays are indexed by id), 1 to 3 held by the phantom neighbours. */
const ID_FIRST = 4;
const ID_SPAN = 250;

/** The eras the record's `B_ERA` (0 to 3) draws: the decade the building was built. */
export const ERA_YEAR: readonly number[] = [1900, 1930, 1960, 1990];

/** One building of a village as the record has it. */
export type VillageBuilding = {
  readonly index: number;
  readonly kind: number;
  readonly x: number;
  readonly z: number;
  readonly ux: number;
  readonly uz: number;
  readonly nx: number;
  readonly nz: number;
  readonly hu: number;
  readonly hv: number;
  readonly storeys: number;
  readonly seed: number;
  readonly roof: number;
  readonly era: number;
};

export function recordOf(v: Village, index: number): VillageBuilding {
  const o = index * BUILDING_STRIDE;
  const f = (k: number): number => v.buildings[o + k] as number;
  return { index, kind: f(B_KIND), x: f(B_X), z: f(B_Z), ux: f(B_UX), uz: f(B_UZ), nx: f(B_NX), nz: f(B_NZ), hu: f(B_HU), hv: f(B_HV), storeys: f(B_STOREYS), seed: f(B_SEED) | 0, roof: f(B_ROOF), era: f(B_ERA) };
}

/** The id the town's builders know this building by (4 to 253, from the record's seed). */
export function planIdOf(r: VillageBuilding): number {
  return ID_FIRST + (((r.seed >>> 8) & 0xffffff) % ID_SPAN);
}

function materialOf(r: VillageBuilding): Material {
  const era = ERA_YEAR[r.era] as number;
  const h = (r.seed >>> 3) & 7;
  if (r.kind === KIND_HOUSE) return era < 1950 ? "wood" : h < 5 ? "stucco" : "wood";
  // (A brick block of two storeys and an old date has the town's iron fire escape on a side or back wall, outside the box: a two-storey shop is of wood.)
  return era < 1950 ? (h < 4 && r.storeys < 2 ? "brick" : "wood") : h < 4 ? "stucco" : "concrete";
}

/**
 * What the town's `height` of a house holds over its walls: the roof's rise (`sim/town/port/buildings.ts` `heightFor`: `2.8 * storeys + 0.3` plus 2.2 for a gable and 1.9 for a hip). The drawing (`roofHeights`) takes the rise off the height
 * again to find the walls' top, so a house given the walls' height alone is built with walls `rise` lower: a one-storey house's eave stood 0.4 m to 1.1 m over the ground.
 */
export const HOUSE_RISE_GABLE = 2.2;
export const HOUSE_RISE_HIP = 1.9;

/** The height of a house's walls over its floor (the town's `2.8 * storeys + 0.3`), which the far level's box is built to. */
export function houseWallHeight(storeys: number): number {
  return 2.8 * storeys + 0.3;
}

/** The town's `Building` for a record, at plan id `id`. */
export function buildingOf(r: VillageBuilding, id: number): Building {
  const era = ERA_YEAR[r.era] as number;
  const kind = r.kind === KIND_HOUSE ? "house" : "storefront";
  const storeys = r.kind === KIND_HOUSE || r.kind === KIND_BAR ? Math.max(1, Math.min(2, r.storeys)) : 1;
  const roof = r.kind === KIND_HOUSE ? (r.roof === ROOF_GABLE ? "gable" : "hip") : "flat";
  const height = r.kind === KIND_HOUSE ? houseWallHeight(storeys) + (roof === "gable" ? HOUSE_RISE_GABLE : HOUSE_RISE_HIP) : 4.2 + 3 * (storeys - 1);
  return {
    id, lot: 0, centre: { x: r.x, z: r.z }, halfAlong: r.hu, halfAcross: r.hv, bearing: { a: r.ux, b: r.uz, c: 1, deg: 0 }, storeys, height, roof, kind,
    era, material: materialOf(r), state: "open", front: { x: r.nx, z: r.nz },
  } as Building;
}


/** A shop's front frame and the door and bays of its one unit, made as `shopUse` makes them (the rng is returned, its state after the bays, for the draws that follow). Throws for a building with no front. */
export function shopOpening(b: Building, seed: number): { frame: FrontFrame; rng: Rng; geo: ReturnType<typeof bayGeo> } {
  const frame = frontFrame(b);
  if (frame === null) throw new Error("a shop has a front");
  const rng: Rng = { state: (seed ^ 0x6a09e667) | 0 };
  const geo = bayGeo(rng, 0, frame.width, 0, frame.width, b.era, false);
  return { frame, rng, geo };
}
