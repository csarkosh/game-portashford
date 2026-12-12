/**
 * When a village's general store is open, in the simulation: the same hours the drawing keeps for it (`game/town/hours.ts`: the table's line for the store's trade, "hardware", 7 to 18, moved by an hour or none by a hash of the unit's seed),
 * so that the host refuses a purchase at the hours the clerk is not there, and every machine says the same. A test holds this to `unitHours` of the drawn record for every store of the census, so the two cannot drift.
 *
 * Simulation code: `+ - * /`, `floor`, `imul` only.
 */
import { hash01 } from "../town/hash.js";
import { recordOf, planIdOf } from "../villages/shopFrame.js";
import { villageOfRoom } from "./villageRooms.js";
import type { InsideRoom } from "./rooms.js";

/** The store trade's table hours (`TABLE.hardware` of `hours.ts`). */
export const STORE_OPEN = 7;
export const STORE_CLOSE = 18;

/** -1, 0 or +1 hour by a hash of the unit's seed and what is moved (`nudge` of `hours.ts`, which hashes with `hashN(seed, salt, 0, 4417)`). */
function nudge(seed: number, salt: number): number {
  const r = hash01(Math.imul(seed | 0, 73856093) ^ Math.imul(salt | 0, 19349663), 4417 + 7);
  return r < 0.2 ? -1 : r >= 0.8 ? 1 : 0;
}

/** The hours a store of the plan id `planId` (its unit 0) keeps: [open, close], whole hours. */
export function storeHoursOf(planId: number): readonly [number, number] {
  const seed = planId * 31;
  return [STORE_OPEN + nudge(seed, 1), STORE_CLOSE + nudge(seed, 2)];
}

/** Whether a store of the plan id `planId` is open at `hour` of the day (any real; wrapped). */
export function storeOpenAt(planId: number, hour: number): boolean {
  const [open, close] = storeHoursOf(planId);
  const t = hour - 24 * Math.floor(hour / 24);
  return t >= open && t < close;
}

/** The grocery trade's table hours (`TABLE.grocery` of `hours.ts`). */
export const GROCERY_OPEN = 7;
export const GROCERY_CLOSE = 22;

/** The hours a town's grocery in unit `unitId` of building `buildingId` keeps: [open, close], whole hours, the unit's seed being `buildingId * 31 + unitId` as `unitHours` has it. */
export function groceryHoursOf(buildingId: number, unitId: number): readonly [number, number] {
  const seed = buildingId * 31 + unitId;
  return [GROCERY_OPEN + nudge(seed, 1), GROCERY_CLOSE + nudge(seed, 2)];
}

const PLAN_IDS = new Map<InsideRoom, number>();

/** Whether a room is open for buying at `hour`: a village store or a town grocery at its hours, and any other room always (a bar's and cafe's seats are not held to hours). A store whose village cannot be made now is shut. */
export function roomOpenAt(seed: number, room: InsideRoom, hour: number): boolean {
  if (room.name === "grocery") {
    const [open, close] = groceryHoursOf(room.building, room.unit);
    const t = hour - 24 * Math.floor(hour / 24);
    return t >= open && t < close;
  }
  if (room.name !== "store") return true;
  let id = PLAN_IDS.get(room);
  if (id === undefined) {
    const at = villageOfRoom(seed, room);
    if (at === null) return false;
    id = planIdOf(recordOf(at.village, at.index));
    PLAN_IDS.set(room, id);
  }
  return storeOpenAt(id, hour);
}
