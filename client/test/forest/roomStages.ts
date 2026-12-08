/** Shared by the cabin room's tests: one stage of a room's drawing built on its own. */
import "../../src/terrain.js";
import { Cx, roofUnderOf, type MeshArrays } from "../../src/game/forest/cabinGeometry.js";
import { roomDressOf } from "../../src/game/forest/cabinRoomDress.js";
import { roomOf } from "../../src/game/forest/cabinRoomGeometry.js";
import { roomShellOf } from "../../src/game/forest/cabinRoomShell.js";
import { MeshBuilder } from "../../src/game/town/meshBuilder.js";
import type { RoomPlan } from "../../src/sim/forest/cabinRoom.js";
import type { RoomCell } from "./rooms.js";

export type Stage = "items" | "shell" | "dress";

/** The positions of one stage of a room's drawing, built on its own. */
export function stagePositions(c: RoomCell, room: RoomPlan, stage: Stage): Float32Array {
  const m = new MeshBuilder();
  const cx = new Cx(m, c.cabin);
  const roof = roofUnderOf(cx);
  if (stage === "items") roomOf(cx, room);
  else if (stage === "shell") roomShellOf(cx, room, roof);
  else roomDressOf(cx, room, roof);
  const a = m.take();
  return a === null || a === undefined ? new Float32Array(0) : (a as MeshArrays).positions;
}

