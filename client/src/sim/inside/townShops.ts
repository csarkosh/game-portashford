/**
 * The town's walk-in shops beyond the five fixed rooms: every open grocery of the downtown whose building is deep and wide enough for the smallest aisle arrangement
 * gets a room of its own, ids `FIXED_ROOMS + 1` upward in plan order. The list is derived from the finished plan alone (nothing under `sim/town/` changes), so every peer
 * makes the same one.
 */
import type { Building, TownPlan } from "../town/types.js";

/** The bar, the cafe, the lodging, the municipal building and the restaurant: rooms 1 to 5. */
export const FIXED_ROOMS = 5;
/** The last id a town room may take (a village's rooms start at 256, `VILLAGE_PLACE`). */
export const TOWN_ROOM_LAST = 255;
/** The smallest room, in metres across the wall and deep (the building's depth less one metre), that holds the aisle family's simplest arrangement. */
export const AISLE_MIN_WIDTH = 6.5, AISLE_MIN_DEPTH = 7.0;

/** A grocery with a room: its id, and the building and unit of the plan it is. */
export type TownShop = { readonly id: number; readonly name: "grocery"; readonly building: number; readonly unit: number };

/** The kinds of building that are never shut, mirroring `ROUND_THE_CLOCK` of `game/town/hours.ts`: their hours would not be the grocery's. */
const NEVER_SHUT: readonly Building["kind"][] = ["gas station", "motel", "hotel", "boarding house"];

/** Whether a room `width` along the wall and a building `maxDepth` deep (already less one metre) holds the smallest arrangement. */
export function groceryFits(width: number, maxDepth: number): boolean {
  return width >= AISLE_MIN_WIDTH && maxDepth >= AISLE_MIN_DEPTH;
}

type Front = { readonly building: number; readonly unit: number; readonly fits: boolean };

/** The open downtown groceries of a plan, in plan order, each with whether its room fits the smallest arrangement. */
function frontsOf(plan: TownPlan): Front[] {
  const out: Front[] = [];
  for (let i = 0; i < plan.uses.length; i++) {
    const use = plan.uses[i];
    const frame = use?.frame;
    if (use === undefined || frame === null || frame === undefined) continue;
    const b = plan.buildings[use.building];
    const lot = b === undefined ? undefined : plan.lots[b.lot];
    if (b === undefined || lot === undefined || !plan.downtown.includes(lot.block) || NEVER_SHUT.includes(b.kind)) continue;
    for (let k = 0; k < use.units.length; k++) {
      const u = use.units[k]!;
      if (u.state !== "open" || u.tenant === null || u.tenant.trade !== "grocery") continue;
      out.push({ building: use.building, unit: u.id, fits: groceryFits(u.s1 - u.s0, frame.depth - 1) });
    }
  }
  return out;
}

/** The town's open downtown groceries that fit, in plan order, ids `FIXED_ROOMS + 1` upward, at most `TOWN_ROOM_LAST - FIXED_ROOMS`. */
export function townShopsOf(plan: TownPlan): readonly TownShop[] {
  const out: TownShop[] = [];
  const fronts = frontsOf(plan);
  for (let i = 0; i < fronts.length && out.length < TOWN_ROOM_LAST - FIXED_ROOMS; i++) {
    const f = fronts[i]!;
    if (f.fits) out.push({ id: FIXED_ROOMS + 1 + out.length, name: "grocery", building: f.building, unit: f.unit });
  }
  return out;
}

/** How many downtown groceries are open in the plan (the fronts) and how many of them got a room. */
export function groceryCount(plan: TownPlan): { fronts: number; opens: number } {
  return { fronts: frontsOf(plan).length, opens: townShopsOf(plan).length };
}
