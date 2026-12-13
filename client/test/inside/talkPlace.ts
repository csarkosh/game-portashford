// A grocery and a place in it where no spot, door, desk or lock reaches: where the talk line may stand. Shared by the talk tests.
import { PLAYER_HALF } from "@csarkosh/engine/sim/constants";
import { deskAt, lockLineAt } from "../../src/sim/inside/checkIn.js";
import { fitsDesign } from "../../src/sim/inside/designWalk.js";
import { fromRoom, insideRooms, roomDoorAt, type InsideRoom } from "../../src/sim/inside/rooms.js";
import { spotAt } from "../../src/sim/needs/spots.js";
import { HULL_RADIUS } from "../../src/sim/town/hull.js";
import { GAME_SEEDS } from "./seeds.js";

/** The first grocery of the game seeds. */
export function grocery(): { seed: number; room: InsideRoom } {
  for (const seed of GAME_SEEDS) {
    const room = insideRooms(seed).find((r) => r.name === "grocery");
    if (room !== undefined) return { seed, room };
  }
  throw new Error("no grocery in the game seeds");
}

/** A place on the room's floor where no spot, door, desk or lock reaches and a hull fits, or null. */
export function tryFreePlace(room: InsideRoom): { x: number; y: number; z: number } | null {
  for (let d = 2; d < room.design.depth; d += 0.5) {
    for (let s = 0.5; s < room.design.width; s += 0.5) {
      const p = fromRoom(room, room.s0 + s, d);
      if (!fitsDesign(room.design, s, d, 0, HULL_RADIUS, 0)) continue;
      const pos = { x: p.x, y: room.floorY + PLAYER_HALF.y, z: p.z };
      if (spotAt(room, pos.x, pos.z, room.floorY) !== undefined || roomDoorAt(room, pos) || deskAt(room, pos) || lockLineAt(room, pos)) continue;
      return pos;
    }
  }
  return null;
}

/** The same, or an error. */
export function freePlace(room: InsideRoom): { x: number; y: number; z: number } {
  const at = tryFreePlace(room);
  if (at === null) throw new Error("no free place");
  return at;
}
