/**
 * The mines as rooms a player can walk into: the third family of the game's walk-in rooms, after the town's and the villages'. A boarded mine's inside is a maze of rock blocks made from the world's seed (`sim/forest/mineMaze.ts`),
 * built `MINE_LIFT` metres over its portal so that nothing of the land or the forest reaches it, as an `InsideRoom` like the others: the fade, the walking, the wire and the save are the rooms' own.
 *
 * - **The id.** A mine's room id (what `Inside.place` holds, and the wire's uint32) is `MINE_PLACE + (mi + MINE_CELL_BIAS) * 32768 + (mj + MINE_CELL_BIAS)` of its mine cell (`sim/forest/mineSite.ts`: a cell holds at most one mine). `MINE_PLACE` is 2^30, far over every village's id.
 * - **The frame.** The room's front wall is the plane across the mine's portal (the closure's centre): `n` is the mine's facing, out of the hill, and `t` its right-hand turn (`(-nz, nx)`, the town's), so a place (s, d) of the room is `o + t * s - n * d`, and the box
 *   runs into the hill. The door is column 20 of the maze (`doorS` 61.5), over the portal.
 * - **A gated mine, or none.** A cell with no mine, or a mine behind a steel gate (closure 1), has no room: `mineRoomOf` answers undefined and a caller that holds such an id puts the player in the street. A cell is asked at most once (the answer is kept, a missing room as null).
 *
 * Simulation code: `+ - * /`, `floor`, `abs`, `min`, `max` only; the cache is only a lookup, and `mineDoorAt` allocates nothing once the cell's room is made.
 */
import { PLAYER_HALF } from "@csarkosh/engine/sim/constants";
import { minePlan } from "../forest/mine.js";
import { MINE_CELL } from "../forest/mineSite.js";
import { descentMaze } from "../forest/descent.js";
import { MOUTH_COL, mineMaze, type MineMaze } from "../forest/mineMaze.js";
import { FOREST_ORIGIN_X } from "../forest/tunables.js";
import { mineDesign, MINE_BOX, MINE_CEILING, cellS } from "./designs/mine.js";
import { DOOR_HEIGHT, DOOR_OUT, DOOR_SIDE, solidsOf, type InsideRoom } from "./rooms.js";

const { abs, floor } = Math;

/** The first id of a mine's room: 2^30, over every village's. */
export const MINE_PLACE = 1073741824;
/** How far over its portal's sill a mine's floor is: over the land and every tree (a giant is at most 90 m tall). */
export const MINE_LIFT = 300;
/** A mine cell's `(mi, mj)` are within +-16383 of the bias. */
export const MINE_CELL_BIAS = 16384;
const SPAN = 32768;

/** The room id of mine cell `(mi, mj)`. */
export const minePlaceOf = (mi: number, mj: number): number => MINE_PLACE + (mi + MINE_CELL_BIAS) * SPAN + (mj + MINE_CELL_BIAS);

/** Whether an `Inside.place` is a mine's (a village's or the town's is not). */
export const isMinePlace = (place: number): boolean => place >= MINE_PLACE;

/** Whether a number is a well-formed mine room id: whole, from `MINE_PLACE` to under 2^32, and both its cell numbers within range. Says nothing of whether the cell holds a mine. */
export function isMinePlaceId(place: number): boolean {
  if (!(place >= MINE_PLACE) || !(place < 4294967296) || place !== floor(place)) return false;
  const id = place - MINE_PLACE;
  const q = floor(id / SPAN);
  const a = q - MINE_CELL_BIAS;
  const b = id - q * SPAN - MINE_CELL_BIAS;
  return a >= -MINE_CELL_BIAS + 1 && a <= MINE_CELL_BIAS - 1 && b >= -MINE_CELL_BIAS + 1 && b <= MINE_CELL_BIAS - 1;
}

/** The rooms (null: the cell has none, kept) of the seed last asked, by id; asking another seed empties it. At most `CACHE_MAX` entries: past that it is emptied, and rooms are made again on ask. */
const ROOMS = new Map<number, InsideRoom | null>();
const CACHE_MAX = 512;
let roomsSeed = NaN;
let made = 0;
/** The room last answered, for the door's test each frame. */
let lastPlace = -1;
let lastRoom: InsideRoom | undefined;

/** Forgets the rooms made (a test). */
export function dropMineRooms(): void {
  ROOMS.clear();
  roomsSeed = NaN;
  made = 0;
  lastPlace = -1;
  lastRoom = undefined;
}

/** How many mine rooms are kept (a test's count: a cell with no mine, or a gated one, adds none). */
export const mineRoomCount = (): number => made;

// Solo case preview. The ordinary room cache, saved worlds and network rules
// keep their original plans. Only the active case uses the inclined design.
export const activeWorking: { seed: number; room: InsideRoom | null; maze: MineMaze | null } = { seed: 0, room: null, maze: null };
export function openWorking(seed: number, place: number, layout = 0, expanded = false): void {
  activeWorking.seed = seed;
  activeWorking.maze = null;
  activeWorking.room = place === 0 ? null : makeRoom(seed, place, true, layout, expanded);
}

function makeRoom(seed: number, place: number, inclined = false, layout = 0, expanded = false): InsideRoom | null {
  const id = place - MINE_PLACE;
  const q = floor(id / SPAN);
  const mi = q - MINE_CELL_BIAS;
  const mj = id - q * SPAN - MINE_CELL_BIAS;
  if (mi < 0) return null;
  const plan = minePlan(seed, mi, mj);
  if (plan === null || plan.closure !== 0) return null;
  const maze = inclined ? descentMaze(seed, plan.hash, layout, expanded) : mineMaze(seed, plan.hash);
  if (inclined) activeWorking.maze = maze;
  const design = mineDesign(maze, plan);
  const p = plan.portal;
  // `t` is the right-hand turn of `n` the town's rooms use: (-nz, nx).
  const tx = -p.fz;
  const tz = p.fx;
  const doorS = cellS(MOUTH_COL);
  return {
    id: place,
    name: "mine",
    building: -3,
    unit: -1,
    site: id,
    ox: p.x - tx * doorS,
    oz: p.z - tz * doorS,
    nx: p.fx,
    nz: p.fz,
    tx,
    tz,
    s0: 0,
    s1: design.width,
    depth: MINE_BOX,
    ceiling: MINE_CEILING,
    doorS,
    doorWidth: design.doorWidth,
    streetY: p.y,
    floorY: p.y + MINE_LIFT,
    solids: solidsOf(design, 0),
    design,
  };
}

/** The room of a mine's id, or undefined: no mine in the cell, or a gated one, or no well-formed id. Cached by place for the seed last asked. */
export function mineRoomOf(seed: number, place: number): InsideRoom | undefined {
  if (activeWorking.room?.id === place && activeWorking.seed === seed) return activeWorking.room;
  if (seed !== roomsSeed) {
    ROOMS.clear();
    roomsSeed = seed;
    made = 0;
    lastPlace = -1;
    lastRoom = undefined;
  }
  if (place === lastPlace) return lastRoom;
  let room = ROOMS.get(place);
  if (room === undefined) {
    if (!isMinePlaceId(place)) return undefined;
    if (ROOMS.size >= CACHE_MAX) {
      ROOMS.clear();
      made = 0;
    }
    room = makeRoom(seed, place);
    ROOMS.set(place, room);
    if (room !== null) made++;
  }
  lastPlace = place;
  lastRoom = room === null ? undefined : room;
  return lastRoom;
}

/**
 * The mine room whose boards a hull's centre is at, or undefined: the same tests as the town's (`streetDoorAt`): feet within `DOOR_HEIGHT` of the sill, within `DOOR_SIDE` of the opening's sides, from 0.3 m behind the front
 * plane (the closure's centre, 5.4 m out from the old face: a hull held off the walker's bar stands 0.46 m in front of it) to `DOOR_OUT` in front. Asks the hull's own mine cell only (a portal is at least 100 m inside its cell).
 * Allocates nothing once the cell's room is made.
 */
export function mineDoorAt(seed: number, pos: { x: number; y: number; z: number }): InsideRoom | undefined {
  const mi = floor((pos.x - FOREST_ORIGIN_X) / MINE_CELL);
  if (mi < 0 || mi >= MINE_CELL_BIAS) return undefined;
  const mj = floor(pos.z / MINE_CELL);
  if (mj <= -MINE_CELL_BIAS || mj >= MINE_CELL_BIAS) return undefined;
  const room = mineRoomOf(seed, MINE_PLACE + (mi + MINE_CELL_BIAS) * SPAN + (mj + MINE_CELL_BIAS));
  if (room === undefined) return undefined;
  if (abs(pos.y - PLAYER_HALF.y - room.streetY) > DOOR_HEIGHT) return undefined;
  const rx = pos.x - room.ox;
  const rz = pos.z - room.oz;
  const d = -(rx * room.nx + rz * room.nz);
  if (d > 0.3 || d < -DOOR_OUT) return undefined;
  if (abs(rx * room.tx + rz * room.tz - room.doorS) > room.doorWidth / 2 + DOOR_SIDE) return undefined;
  return room;
}

/**
 * The open mine nearest to a point, searching the mine cells in rings out to `reachCells` cells (6: a 13 by 13 block), or undefined. Not hot: it makes the sites and rooms of the cells it reads.
 */
export function nearestOpenMine(seed: number, x: number, z: number, reachCells = 6): InsideRoom | undefined {
  const ci = floor((x - FOREST_ORIGIN_X) / MINE_CELL);
  const cj = floor(z / MINE_CELL);
  let best: InsideRoom | undefined;
  let bestD = Infinity;
  for (let ring = 0; ring <= reachCells; ring++) {
    // Every cell of a ring is at least `(ring - 1) * MINE_CELL` from the point; one found nearer than that ends the search.
    if (ring >= 1 && bestD <= (ring - 1) * MINE_CELL) break;
    for (let dj = -ring; dj <= ring; dj++) {
      for (let di = -ring; di <= ring; di++) {
        if (abs(di) !== ring && abs(dj) !== ring) continue;
        const mi = ci + di;
        const mj = cj + dj;
        if (mi < 0 || mi >= MINE_CELL_BIAS || mj <= -MINE_CELL_BIAS || mj >= MINE_CELL_BIAS) continue;
        const room = mineRoomOf(seed, minePlaceOf(mi, mj));
        if (room === undefined) continue;
        const dx = room.ox + room.tx * room.doorS - x;
        const dz = room.oz + room.tz * room.doorS - z;
        const dist = dx * dx + dz * dz;
        if (best === undefined || dist < bestD * bestD) {
          best = room;
          bestD = Math.sqrt(dist);
        }
      }
    }
  }
  return best;
}
