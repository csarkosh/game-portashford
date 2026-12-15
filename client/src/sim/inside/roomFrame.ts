// A room's frame: the arithmetic between the world and a room's own places, which reads only the room's own fields (never the plan), so that a worker can use it (`game/town/room/roomNav.ts`). `rooms.ts` re-exports it.
import { PLAYER_HALF } from "@csarkosh/engine/sim/constants";
import { groundAt } from "./designWalk.js";
import type { InsideRoom } from "./rooms.js";

/** A place of the world in a room's frame: metres along its wall, and into the room (negative in the street). */
export function inRoom(room: InsideRoom, x: number, z: number): { s: number; d: number } {
  const dx = x - room.ox;
  const dz = z - room.oz;
  return { s: dx * room.tx + dz * room.tz, d: -(dx * room.nx + dz * room.nz) };
}

/** A place of a room's frame in the world. */
export function fromRoom(room: InsideRoom, s: number, d: number): { x: number; z: number } {
  return { x: room.ox + room.tx * s - room.nx * d, z: room.oz + room.tz * s - room.nz * d };
}

/** Where a hull's centre arrives in a room: inside its door, on the ground the design has there. */
export function arriveIn(room: InsideRoom): { x: number; y: number; z: number } {
  const at = room.design.arrive;
  const p = fromRoom(room, room.s0 + at.s, at.d);
  const g = groundAt(room.design, at.s, at.d, 0) ?? 0;
  return { x: p.x, y: room.floorY + g + PLAYER_HALF.y, z: p.z };
}
