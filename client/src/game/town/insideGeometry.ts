/**
 * The room a player stands in, as arrays. It is not the one drawn behind the shop's glass: it is the same room (the same unit, the same plan
 * record `Unit.interior`, the same frame along the wall) built a second time, `LIFT` metres over the street at the same place on the map
 * (`sim/inside/rooms.ts`), where nothing of the town reaches. It is built whole (`RoomIn.whole`): to its back wall, with every face of everything
 * and a front wall on the inside, into a builder that lays every face's back (`MeshBuilder`'s `backs`), so no face of it is see-through from any
 * side. `insideParts.ts` makes a mesh of it while a player is in it and lets it go when they leave.
 *
 * That is the room whose design is the converter's (`legacy`); a room with a design of its own is drawn from it by `designGeometry.ts` (`designedGeometry` below), with the same front wall.
 *
 * What it is built from is what the street side is built from (`planFront`, `frontGeometry.ts`): the unit's own state, hours, finish and light, so
 * a shop shut for the night is as dark inside as it looks from the street. Only its place differs: the floor is at the height the simulation
 * holds the player's feet at, and the frame is the building's own (a test holds it equal to the room's).
 */
import type { InsideRoom } from "../../sim/inside/rooms.js";
import { municipalFrame } from "../../sim/inside/designs/municipal.js";
import type { Opening } from "../../sim/town/types.js";
import { buildingLevels } from "./buildingGeometry.js";
import { pickOf } from "./buildingKit.js";
import { designMesh, type DrawIn } from "./designGeometry.js";
import { unitHours } from "./hours.js";
import { villageOfRoom } from "../../sim/inside/villageRooms.js";
import { MeshBuilder, type MeshArrays } from "./meshBuilder.js";
import { villageGround, villageRecords } from "./villageBuildings.js";
import { roomGeometry } from "./roomGeometry.js";
import type { RoomIn } from "./roomShell.js";
import { glassOffOf, isMasonry } from "./windowGeometry.js";
import type { Detail, TownGround } from "./townTypes.js";

/** How far over the floor's own height the shell draws its floor: the room is drawn at `floorY` with its floor at `floorY + FLOOR_LIFT` (`roomShell.ts`). */
export const FLOOR_LIFT = 0.08;

/** The head of a unit's door over its floor as the street side draws it (`planFront`): 2.2 m, or on an old tall front 2.65. */
export function doorHeadOf(era: number, fascia: number): number {
  return era < 1940 && fascia > 3.1 ? 2.65 : 2.2;
}

/** The room's arrays, as built into: what `insideArrays` returns. */
export type InsideArrays = MeshArrays & { readonly through?: MeshArrays | null; readonly outside?: MeshArrays | null };

/**
 * What a room is built from, made on the page's thread (it reads the plan and the terrain) and plain data all through, so that it can be posted to a worker (`insideBuild.ts`): a designed room's `DrawIn`
 * (with no `report`), or the converter's room's `RoomIn`. `insideArrays` makes the arrays from it and reads nothing else.
 */
export type InsideWork = { readonly kind: "designed"; readonly drawIn: DrawIn } | { readonly kind: "legacy"; readonly roomIn: RoomIn };

/** The hidden room's work: the cheap half of `insideGeometry`. Throws for a room the plan has no unit for. */
export function insideWork(g: TownGround, room: InsideRoom, detail: Detail, glass = false): InsideWork {
  if (!room.design.legacy) return { kind: "designed", drawIn: room.unit === -1 ? municipalDrawIn(g, room, detail, glass) : unitDrawIn(g, room, detail, undefined, glass) };
  const b = g.plan.buildings[room.building];
  const use = g.plan.uses[room.building];
  const u = use?.units.find((x) => x.id === room.unit);
  if (b === undefined || b.id !== room.building || use === undefined || u === undefined) throw new Error(`the town has no unit ${room.unit} of building ${room.building} for the room ${room.id}`);
  const xf = buildingLevels(g, b).xf;
  if (xf === null) throw new Error(`building ${room.building} has no front wall frame`);
  return {
    kind: "legacy",
    roomIn: {
      whole: true,
      xf,
      // The room is drawn with its floor at `FLOOR_LIFT` over the height it is given, and the simulation's floor is the surface itself.
      floorY: room.floorY - FLOOR_LIFT,
      // As the street side: 4 cm in from the party walls, which is where the room's own walls are drawn.
      s0: u.s0 + 0.04,
      s1: u.s1 - 0.04,
      interior: u.interior,
      state: u.state,
      lit: u.state === "open",
      hours: unitHours(b, u),
      trade: u.tenant?.trade ?? null,
      id: b.id * 31 + u.id,
      era: b.era,
      opened: u.tenant?.opened ?? 0,
      detail,
      openings: u.openings,
      remodel: u.remodel,
      past: u.past,
      vacantSince: u.vacantSince,
      door: { s: u.door.s, width: u.door.width, head: doorHeadOf(b.era, u.fascia) },
      glassIn: -glassOffOf(detail === "full", isMasonry(b.material)) - 0.07,
    },
  };
}

/** The hidden room's arrays from its work: the heavy half of `insideGeometry`, pure (the worker runs it). `report` is told what each part took, for a measuring read-out. */
export function insideArrays(work: InsideWork, report?: (part: string, vertices: number) => void): InsideArrays {
  if (work.kind === "designed") return designMesh(report === undefined ? work.drawIn : { ...work.drawIn, report });
  const out = new MeshBuilder(true);
  roomGeometry(out, work.roomIn);
  return out.take();
}

/**
 * The hidden room as arrays: one set for the solid layer (a whole room has no haze, and its panes are sheets in it). A room whose design is not the converter's is drawn from its
 * design (`designGeometry.ts`); the rest by the street's room builder, as they always were. It is `insideWork` and then `insideArrays`.
 */
export function insideGeometry(g: TownGround, room: InsideRoom, detail: Detail, report?: (part: string, vertices: number) => void, glass = false): InsideArrays {
  return insideArrays(insideWork(g, room, detail, glass), report);
}

/**
 * What a unit's designed room is drawn with: its frame in the world, its floor, its hours and the plan's front. A village's room (`room.site` set) is drawn from the village's own records of the building (`villageRecords`: the shop
 * the street side draws, on the village's plane), never from the town's plan, whose building of that index is another one. Throws for a room with no unit.
 */
export function unitDrawIn(g: TownGround, room: InsideRoom, detail: Detail, report?: (part: string, vertices: number) => void, glass = false): DrawIn {
  let ground = g;
  if (room.site !== undefined) {
    const at = villageOfRoom(g.seed, room);
    if (at === null) throw new Error(`the village of the room ${room.id} cannot be made`);
    ground = villageGround(g.seed, at.village, villageRecords(g.seed, at.village, at.index).plan);
  }
  const b = ground.plan.buildings[room.building];
  const use = ground.plan.uses[room.building];
  const u = use?.units.find((x) => x.id === room.unit);
  if (b === undefined || b.id !== room.building || use === undefined || u === undefined) throw new Error(`the town has no unit ${room.unit} of building ${room.building} for the room ${room.id}`);
  const frame = buildingLevels(ground, b).xf;
  if (frame === null) throw new Error(`building ${room.building} has no front wall frame`);
  // The design's own `s` runs from the unit's left end: the frame is the building's, moved along its wall to there.
  const xf = { ...frame, ox: frame.ox + frame.tx * u.s0, oz: frame.oz + frame.tz * u.s0, width: room.design.width, depth: room.design.depth };
  return {
    design: room.design,
    xf,
    floorY: room.floorY,
    seed: b.id * 31 + u.id,
    hours: unitHours(b, u),
    detail,
    glass,
    front: { openings: u.openings.map((o) => ({ ...o, s0: o.s0 - u.s0, s1: o.s1 - u.s0 })), era: b.era, doorHead: doorHeadOf(b.era, u.fascia) },
    ...(report === undefined ? {} : { report }),
  };
}


/**
 * The municipal building's hall, drawn from its design (`sim/inside/designs/hall.ts`) behind the building's own front frame (the plan holds no unit for it). Its front windows are at the stations
 * the street side lays out (`plainFront`, `openingsGeometry.ts`), but tall, a row to each storey, in the look the street side rolls for each (blinds, or a bright pane).
 */
function municipalDrawIn(g: TownGround, room: InsideRoom, detail: Detail, glass = false): DrawIn {
  const b = g.plan.buildings[room.building];
  if (b === undefined || b.id !== room.building) throw new Error(`the town has no building ${room.building} for the room ${room.id}`);
  const levels = buildingLevels(g, b);
  const frame = levels.xf;
  if (frame === null) throw new Error(`building ${room.building} has no front wall frame`);
  const m = municipalFrame(g.seed);
  // The street side's front wall runs from its end `a` along `t`, which may run the other way from the frame's `s`: a wall station `w` is the frame's `(w - s0w) * sign`.
  const fs = levels.sides[levels.frontAt] as (typeof levels.sides)[number];
  const [ax, az] = levels.corner(fs[0], fs[1]);
  const [bx, bz] = levels.corner(fs[2], fs[3]);
  const len = Math.sqrt((bx - ax) * (bx - ax) + (bz - az) * (bz - az));
  const tx = (bx - ax) / len;
  const tz = (bz - az) / len;
  const sign = tx * frame.tx + tz * frame.tz >= 0 ? 1 : -1;
  const s0w = (frame.ox - ax) * tx + (frame.oz - az) * tz;
  const storey = room.design.height / Math.max(1, m.storeys >= 3 ? 3 : 2);
  const openings: Opening[] = [];
  for (const bay of m.bays) {
    const state = pickOf(["blinds", "curtained", "lit", "dark", "blinds"] as const, b.id * 5 + bay.index, 483);
    const frameS = sign * (bay.s - s0w);
    for (let f = 0; f < (m.storeys >= 3 ? 3 : 2); f++) openings.push({ s0: frameS - 0.7, s1: frameS + 0.7, sill: storey * f + 0.7, head: storey * (f + 1) - 0.6, cover: state === "blinds" ? "blinds" : "none", widened: false });
  }
  const xf = { ...frame, width: room.design.width, depth: room.design.depth };
  return {
    design: room.design,
    xf,
    floorY: room.floorY,
    seed: b.id * 31 + 7,
    hours: null,
    detail,
    glass,
    front: { openings, era: b.era, doorHead: 2.9 },
  };
}
