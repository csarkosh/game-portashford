/**
 * The rooms of the villages: the bar and the cafe of every village, valley or highway, as rooms a player can walk into, made as the town's are (`rooms.ts`): the same `InsideRoom`, built `VILLAGE_LIFT` metres over the street
 * at the same place on the map, the same door rules. A village's building stays the solid shell it is in the street.
 *
 * - **The id.** A village room's id (what `Inside.place` holds, and the wire's uint32) is `VILLAGE_PLACE + B_ID` of its building (`record.ts`: `(k + VG_K_BIAS) * 32 + index`; a highway village's `k` is `VH_K0 + window`), so it names the
 *   village and the building alone, whatever the player's place, and no two villages' rooms share one. The town's rooms are 1 to 5, below `VILLAGE_PLACE`.
 * - **The frame and the door** are the shell's: the building's `frontFrame` and the door of the shop's one unit (`shopFrame.ts`), so the room is not mirrored and its door is the drawn door. The street's height at the door is the
 *   village's plane (`villagePlaneAt`), not the walked ground, which answers nothing while a village is being made.
 * - **Not now is not none.** A village cannot always be made when asked (a highway village's stops' tables may not be held yet, or another is being made): then `villageRoomOf` answers undefined and keeps nothing, and a caller that
 *   holds a village's id (`isVillagePlace`) waits instead of putting the player in the street. A building that is no bar or cafe, or whose room the design cannot fit, has none for good (kept as null).
 *
 * Simulation code: `+ - * /`, `floor`, `abs`, `min`, `max` only; the cache is only a lookup, and a walker's step allocates nothing.
 */
import { PLAYER_HALF } from "@csarkosh/engine/sim/constants";
import { r1 } from "../town/port/business/ctx.js";
import { VG_K_BIAS, VH_K0 } from "../town/villageTuning.js";
import { ASK, heldVillage, highwayVillageOf, villageOf } from "../villages/lookup.js";
import { B_HU, B_HV, B_ID, B_KIND, B_X, B_Z, BUILDING_STRIDE, KIND_BAR, KIND_CAFE, villagePlaneAt, type Village } from "../villages/record.js";
import { buildingOf, planIdOf, recordOf, shopOpening } from "../villages/shopFrame.js";
import { barDesign } from "./designs/bar.js";
import { cafeDesign } from "./designs/cafe.js";
import { ARRIVE_OUT, DOOR_HEIGHT, DOOR_OUT, DOOR_SIDE, VILLAGE_LIFT, solidsOf, type InsideRoom } from "./rooms.js";

const { abs, floor } = Math;

/** The first id of a village's room: the town's rooms are below it. */
export const VILLAGE_PLACE = 256;

/** Whether an `Inside.place` names a village's room (a room of the town, 1 to 5, is not). */
export function isVillagePlace(place: number): boolean {
  return place >= VILLAGE_PLACE;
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
}

/** The village a room id names and the building's index in it, or null: none (or not now). */
function villageOfPlace(seed: number, place: number, out: { index: number }): Village | null {
  const id = place - VILLAGE_PLACE;
  if (id < 0) return null;
  const q = floor(id / 32);
  out.index = id - q * 32;
  const k = q - VG_K_BIAS;
  // A highway village's `k` is `VH_K0 + window` (a negative window is under `VH_K0`); a valley's is a few hundred at most.
  const v = k > VH_K0 / 2 ? highwayVillageOf(seed, k - VH_K0) : villageOf(seed, k);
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
  if ((kind !== KIND_BAR && kind !== KIND_CAFE) || v.buildings[o + B_ID] !== place - VILLAGE_PLACE) return null;
  const r = recordOf(v, index);
  const id = planIdOf(r);
  const b = buildingOf(r, id);
  const { frame: fr, geo } = shopOpening(b, r.seed);
  const ceiling = r1(Math.min(3.1, b.height - 0.7));
  const site = { id: id * 31, width: geo.s1 - geo.s0, maxDepth: fr.depth - 1, height: ceiling, doorS: geo.door.s - geo.s0, doorWidth: geo.door.width };
  const bar = kind === KIND_BAR;
  // A building too shallow for its design (a bar is 8 m deep at least, a cafe 7.5) has no room.
  if (site.maxDepth < (bar ? 8 : 7.5)) return null;
  const design = bar ? barDesign({ ...site, name: "BAR" }) : cafeDesign(site);
  const doorS = geo.door.s;
  const px = fr.origin.x + fr.t.x * doorS + fr.n.x * ARRIVE_OUT;
  const pz = fr.origin.z + fr.t.z * doorS + fr.n.z * ARRIVE_OUT;
  const streetY = villagePlaneAt(v, px, pz);
  return {
    id: place,
    name: bar ? "bar" : "cafe",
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
 * Asks the village that holds the hull (none far from one), and makes a room only for a bar or cafe the hull is near.
 */
export function villageDoorAt(seed: number, pos: { x: number; y: number; z: number }): InsideRoom | undefined {
  ASK[0] = pos.x;
  ASK[1] = pos.z;
  const v = heldVillage(seed);
  if (v === null) return undefined;
  for (let i = 0; i < v.buildingCount; i++) {
    const o = i * BUILDING_STRIDE;
    const kind = v.buildings[o + B_KIND] as number;
    if (kind !== KIND_BAR && kind !== KIND_CAFE) continue;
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

