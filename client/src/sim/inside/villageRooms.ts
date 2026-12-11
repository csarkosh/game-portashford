/**
 * The rooms of the villages: the bar, the cafe and the general store of every village, valley or highway, as rooms a player can walk into, made as the town's are (`rooms.ts`): the same `InsideRoom`, built `VILLAGE_LIFT` metres over the street
 * at the same place on the map, the same door rules. A village's building stays the solid shell it is in the street.
 *
 * - **The id.** A village room's id (what `Inside.place` holds, and the wire's uint32) is `VILLAGE_PLACE + B_ID` of its building (`record.ts`: `(k + VG_K_BIAS) * 32 + index`; a highway village's `k` is `VH_K0 + window`), so it names the
 *   village and the building alone, whatever the player's place, and no two villages' rooms share one. The town's rooms are 1 to 5, below `VILLAGE_PLACE`.
 * - **The frame and the door** are the shell's: the building's `frontFrame` and the door of the shop's one unit (`shopFrame.ts`), so the room is not mirrored and its door is the drawn door. The street's height at the door is the
 *   village's plane (`villagePlaneAt`), not the walked ground, which answers nothing while a village is being made.
 * - **Not now is not none.** A village cannot always be made when asked (a highway village's stops' tables may not be held yet, or another is being made): then `villageRoomOf` answers undefined and keeps nothing, and a caller that
 *   holds a village's id (`isVillagePlace`) waits instead of putting the player in the street. A building that is no bar, cafe or store, or whose room the design cannot fit, has none for good (kept as null).
 *
 * Simulation code: `+ - * /`, `floor`, `abs`, `min`, `max` only; the cache is only a lookup, and a walker's step allocates nothing.
 */
import { PLAYER_HALF } from "@csarkosh/engine/sim/constants";
import { r1 } from "../town/port/business/ctx.js";
import { VG_K_BIAS, VH_K0 } from "../town/villageTuning.js";
import { wantsHighway } from "../villages/highway.js";
import { ASK, heldVillage, highwayHeld, highwayVillageOf, villageHeld, villageOf } from "../villages/lookup.js";
import { B_HU, B_HV, B_ID, B_KIND, B_X, B_Z, BUILDING_STRIDE, KIND_BAR, KIND_CAFE, KIND_STORE, villagePlaneAt, wantsVillage, type Village } from "../villages/record.js";
import { buildingOf, planIdOf, recordOf, shopOpening } from "../villages/shopFrame.js";
import { barDesign } from "./designs/bar.js";
import { cafeDesign } from "./designs/cafe.js";
import { STORE_DEPTH_MIN, storeDesign } from "./designs/store.js";
import { ARRIVE_OUT, DOOR_HEIGHT, DOOR_OUT, DOOR_SIDE, VILLAGE_LIFT, solidsOf, type InsideRoom } from "./rooms.js";

const { abs, floor } = Math;

/** The first id of a village's room: the town's rooms are below it. */
export const VILLAGE_PLACE = 256;

/** Whether an `Inside.place` names a village's room (a room of the town, 1 to 5, is not, nor is a mine's, from 2^30: `MINE_PLACE` of `mineRooms.ts`). */
export function isVillagePlace(place: number): boolean {
  return place >= VILLAGE_PLACE && place < 1073741824;
}

/** The room id of a village's building (the record's `B_ID`). */
export function villagePlaceOf(buildingId: number): number {
  return VILLAGE_PLACE + buildingId;
}

/** The rooms made for one seed, by id; null for a building that has none for good. Held for the seed last asked: another seed's ask empties it (a world is one seed). */
const ROOMS = new Map<number, InsideRoom | null>();
let roomsSeed = NaN;

/** Forgets the rooms made (a test). */
export function dropVillageRooms(): void {
  ROOMS.clear();
  roomsSeed = NaN;
  MAKES[0] = NaN;
}

/** The largest highway window a place id may name (the wire's own test goes to 40,000 of them, 327,680 km of coast). */
export const PLACE_WINDOW_MAX = 40000;

/**
 * Whether a number is a well-formed village room id: 256 or more, whole, within a uint32, naming a valley the world has (1 to 1023 either side of the town's)
 * or a highway window within `PLACE_WINDOW_MAX`. Says nothing of whether that place has a village: only that the id is one a world could have made (a peer's or a save's is held to it before it is believed).
 */
export function isVillagePlaceId(place: number): boolean {
  if (!(place >= VILLAGE_PLACE) || !(place < 4294967296) || place !== floor(place)) return false;
  const k = floor((place - VILLAGE_PLACE) / 32) - VG_K_BIAS;
  if (k > VH_K0 / 2) return k >= VH_K0 - PLACE_WINDOW_MAX && k <= VH_K0 + PLACE_WINDOW_MAX;
  return k !== 0 && k > -VG_K_BIAS && k < VG_K_BIAS;
}

/**
 * How many villages a place id may make that the world has not (a village is made by walking up to it: `heldVillage`): the ids that reach `villageRoomOf` from a peer's snapshot or a save, for a player who is in a room of a village
 * this machine has not walked to. Past it a place of an unmade village is "not now", as one whose village cannot be made yet is, and nothing more is made on an id's say-so. A village made costs about 15 ms.
 */
export const PLACE_MAKES_MAX = 24;
const MAKES = new Float64Array(2).fill(NaN);

/** Whether an id may still make a village this world has not made, and the count of those made (for the seed asked). */
function mayMake(seed: number): boolean {
  if (MAKES[0] !== seed) {
    MAKES[0] = seed;
    MAKES[1] = 0;
  }
  return (MAKES[1] as number) < PLACE_MAKES_MAX;
}

/** The rooms made and kept (a test's count). */
export function villageRoomCount(): number {
  return ROOMS.size;
}

/** The village a room id names and the building's index in it, or null: none (or not now). Makes nothing for an id that is no well-formed place or names no village (no hash says one stands there), and at most `PLACE_MAKES_MAX` of those that do. */
function villageOfPlace(seed: number, place: number, out: { index: number }): Village | null {
  if (!isVillagePlaceId(place)) return null;
  const id = place - VILLAGE_PLACE;
  const q = floor(id / 32);
  out.index = id - q * 32;
  const k = q - VG_K_BIAS;
  // A highway village's `k` is `VH_K0 + window` (a negative window is under `VH_K0`); a valley's is a few hundred at most.
  if (k > VH_K0 / 2) {
    const w = k - VH_K0;
    if (!wantsHighway(seed, w)) return null;
    const held = highwayHeld(seed, w);
    if (!held && !mayMake(seed)) return null;
    const v = highwayVillageOf(seed, w);
    if (!held && highwayHeld(seed, w)) MAKES[1] = (MAKES[1] as number) + 1;
    return v;
  }
  if (!wantsVillage(seed, k)) return null;
  const held = villageHeld(seed, k);
  if (!held && !mayMake(seed)) return null;
  const v = villageOf(seed, k);
  if (!held && villageHeld(seed, k)) MAKES[1] = (MAKES[1] as number) + 1;
  return v;
}

const WHERE = { index: 0 };

/** The village a room names and its building's index in the village's record, or null: the village cannot be made now (or the id is not a village's). For the drawing, which reads the building's records. */
export function villageOfRoom(seed: number, room: { readonly id: number }): { readonly village: Village; readonly index: number } | null {
  const v = villageOfPlace(seed, room.id, WHERE);
  return v === null ? null : { village: v, index: WHERE.index };
}

/** The room of a village's id, or undefined: not now (the village cannot be made yet), or none (kept: it is no bar or cafe, or the design does not fit it). */
export function villageRoomOf(seed: number, place: number): InsideRoom | undefined {
  if (seed !== roomsSeed) {
    ROOMS.clear();
    roomsSeed = seed;
  }
  const kept = ROOMS.get(place);
  if (kept !== undefined) return kept === null ? undefined : kept;
  const v = villageOfPlace(seed, place, WHERE);
  if (v === null) return undefined;
  const made = make(seed, v, WHERE.index, place);
  ROOMS.set(place, made);
  return made === null ? undefined : made;
}

function make(seed: number, v: Village, index: number, place: number): InsideRoom | null {
  if (index >= v.buildingCount) return null;
  const o = index * BUILDING_STRIDE;
  const kind = v.buildings[o + B_KIND] as number;
  if ((kind !== KIND_BAR && kind !== KIND_CAFE && kind !== KIND_STORE) || v.buildings[o + B_ID] !== place - VILLAGE_PLACE) return null;
  const r = recordOf(v, index);
  const id = planIdOf(r);
  const b = buildingOf(r, id);
  const { frame: fr, geo } = shopOpening(b, r.seed);
  const ceiling = r1(Math.min(3.1, b.height - 0.7));
  const site = { id: id * 31, width: geo.s1 - geo.s0, maxDepth: fr.depth - 1, height: ceiling, doorS: geo.door.s - geo.s0, doorWidth: geo.door.width };
  const bar = kind === KIND_BAR;
  const store = kind === KIND_STORE;
  // A building too shallow for its design (a bar is 8 m deep at least, a cafe 7.5, a store 7) has no room.
  if (site.maxDepth < (bar ? 8 : store ? STORE_DEPTH_MIN : 7.5)) return null;
  const design = bar ? barDesign({ ...site, name: "BAR" }) : store ? storeDesign(site) : cafeDesign(site);
  const doorS = geo.door.s;
  const px = fr.origin.x + fr.t.x * doorS + fr.n.x * ARRIVE_OUT;
  const pz = fr.origin.z + fr.t.z * doorS + fr.n.z * ARRIVE_OUT;
  const streetY = villagePlaneAt(v, px, pz);
  return {
    id: place,
    name: bar ? "bar" : store ? "store" : "cafe",
    building: id,
    unit: 0,
    site: place - VILLAGE_PLACE,
    ox: fr.origin.x,
    oz: fr.origin.z,
    nx: fr.n.x,
    nz: fr.n.z,
    tx: fr.t.x,
    tz: fr.t.z,
    s0: geo.s0,
    s1: geo.s1,
    depth: design.depth,
    ceiling: design.height,
    doorS,
    doorWidth: geo.door.width,
    streetY,
    floorY: streetY + VILLAGE_LIFT,
    solids: solidsOf(design, geo.s0),
    design,
  };
}

/** How far from a building's centre a hull may be and still be at its door: the half sizes' reach and the wall's front margin. */
const NEAR = 4;

/**
 * The village room whose street door a hull's centre is at, or undefined: the same tests as the town's (`streetDoorAt`): in front of the door, within reach of the wall, with its feet near the ground there.
 * Asks the village that holds the hull (none far from one), and makes a room only for a bar, cafe or store the hull is near.
 */
export function villageDoorAt(seed: number, pos: { x: number; y: number; z: number }): InsideRoom | undefined {
  ASK[0] = pos.x;
  ASK[1] = pos.z;
  const v = heldVillage(seed);
  if (v === null) return undefined;
  for (let i = 0; i < v.buildingCount; i++) {
    const o = i * BUILDING_STRIDE;
    const kind = v.buildings[o + B_KIND] as number;
    if (kind !== KIND_BAR && kind !== KIND_CAFE && kind !== KIND_STORE) continue;
    const reach = (v.buildings[o + B_HU] as number) + (v.buildings[o + B_HV] as number) + NEAR;
    const dx = pos.x - (v.buildings[o + B_X] as number);
    const dz = pos.z - (v.buildings[o + B_Z] as number);
    if (dx * dx + dz * dz > reach * reach) continue;
    const room = villageRoomOf(seed, VILLAGE_PLACE + (v.buildings[o + B_ID] as number));
    if (room === undefined) continue;
    if (abs(pos.y - PLAYER_HALF.y - room.streetY) > DOOR_HEIGHT) continue;
    // The hull in the room's frame (`inRoom`, without its allocation): along the wall, and into the room.
    const rx = pos.x - room.ox;
    const rz = pos.z - room.oz;
    const d = -(rx * room.nx + rz * room.nz);
    if (d > 0.3 || d < -DOOR_OUT) continue;
    if (abs(rx * room.tx + rz * room.tz - room.doorS) > room.doorWidth / 2 + DOOR_SIDE) continue;
    return room;
  }
  return undefined;
}

