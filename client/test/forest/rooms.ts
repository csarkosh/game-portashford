/** Shared by the cabin room's tests: every cabin of the first six worlds of `ALL_SEEDS`, cells i 0..15, j -16..15, with its room, made once. */
import "../../src/terrain.js";
import { cabinPlan, type CabinPlan } from "../../src/sim/forest/cabin.js";
import { roomPlan, type RoomPlan } from "../../src/sim/forest/cabinRoom.js";
import { ALL_SEEDS } from "../town/estuaryZones.js";

export type RoomCell = { seed: number; i: number; j: number; cabin: CabinPlan; room: RoomPlan };

let made: RoomCell[] | null = null;

export function roomCells(): RoomCell[] {
  if (made !== null) return made;
  const out: RoomCell[] = [];
  for (const seed of ALL_SEEDS.slice(0, 6)) {
    for (let i = 0; i < 16; i++) {
      for (let j = -16; j < 16; j++) {
        const cabin = cabinPlan(seed, i, j);
        if (cabin !== null) out.push({ seed, i, j, cabin, room: roomPlan(seed, i, j, cabin) });
      }
    }
  }
  made = out;
  return out;
}

/** A room's layout as text, for telling layouts apart. */
export function layoutKey(room: RoomPlan): string {
  return room.items.map((it) => `${it.kind}@${it.s},${it.f},${it.turn},${it.state}`).join("|");
}
