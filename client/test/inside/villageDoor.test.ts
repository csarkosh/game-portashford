/** Going through the door of a village's bar or cafe: the street's height at the door, the door tests, the whole trip in and out, two villages' rooms kept apart, and a room that cannot be made now. */
import { describe, expect, it } from "vitest";
import { PLAYER_HALF } from "@csarkosh/engine/sim/constants";
import { addPlayer } from "@csarkosh/engine/sim/tick";
import { whereIs } from "../../src/net.js";
import { WALK_RULES, type Walker, type WalkWorld } from "../../src/sim.js";
import { newCar } from "../../src/sim/car/start.js";
import { INTERACT_BIT } from "../../src/sim/car/tuning.js";
import { footGround } from "../../src/sim/footGround.js";
import {
  arriveIn, arriveOut, DOOR_TICKS, fromRoom, GOING_IN, GOING_OUT, INSIDE, OUTSIDE, roomDoorAt, roomOf, streetDoorAt, VILLAGE_PLACE, type InsideRoom,
} from "../../src/sim/inside/rooms.js";
import { insideMove, insidePressed, insideStep } from "../../src/sim/inside/rules.js";
import { HULL_RADIUS } from "../../src/sim/town/hull.js";
import { B_HU, B_HV, B_NX, B_NZ, B_UX, B_UZ, B_X, B_Z, BUILDING_STRIDE } from "../../src/sim/villages/record.js";
import { groundOf, worldFor } from "../townWorld/world.js";
import { shops, type Shop } from "./villageRoomsHelp.js";

const SEED = 20261121;
const here = shops([SEED]);

function fresh(): WalkWorld {
  const world = worldFor(SEED);
  world.state = { tick: 0, players: new Map(), nextEntityId: 1, clockShift: 0, rngSeed: SEED | 0, cars: [newCar(SEED, 1)] };
  return world;
}

function atDoor(world: WalkWorld, room: InsideRoom): Walker {
  const p = addPlayer(world, WALK_RULES);
  const at = arriveOut(room);
  p.pos = { x: at.x, y: groundOf(world).heightAt(at.x, at.z) + PLAYER_HALF.y, z: at.z };
  p.grounded = true;
  return p;
}

/** How far a point is outside the building's box (negative inside it). */
function outsideBox(s: Shop, x: number, z: number): number {
  const o = s.index * BUILDING_STRIDE;
  const b = s.v.buildings;
  const dx = x - (b[o + B_X] as number);
  const dz = z - (b[o + B_Z] as number);
  const along = Math.abs(dx * (b[o + B_UX] as number) + dz * (b[o + B_UZ] as number)) - (b[o + B_HU] as number);
  const across = Math.abs(dx * (b[o + B_NX] as number) + dz * (b[o + B_NZ] as number)) - (b[o + B_HV] as number);
  return Math.max(along, across);
}

describe("the street's height at a village room's door", () => {
  it("is the walked ground's, to within 5 cm, at every bar and cafe of the census", () => {
    const ground = footGround(SEED);
    for (const s of here) {
      const room = roomOf(SEED, s.place) as InsideRoom;
      const at = fromRoom(room, room.doorS, -0.9);
      expect(Math.abs(ground.heightAt(at.x, at.z) - room.streetY), s.label).toBeLessThan(0.05);
    }
  });
});

describe("the door of a village's room", () => {
  it("is found in front of the door and nowhere beside it, and the town's rooms are not asked", () => {
    for (const s of here) {
      const room = roomOf(SEED, s.place) as InsideRoom;
      const at = arriveOut(room);
      expect(streetDoorAt(SEED, at)?.id, s.label).toBe(s.place);
      const far = fromRoom(room, room.doorS + room.doorWidth / 2 + 3, -0.9);
      expect(streetDoorAt(SEED, { x: far.x, y: room.streetY + PLAYER_HALF.y, z: far.z })?.id === s.place, s.label).toBe(false);
      // Not on the street's ground (a hull in the air over it) is no door.
      expect(streetDoorAt(SEED, { x: at.x, y: at.y + 5, z: at.z })).toBeUndefined();
    }
  });

  it("takes a player in at the press and out again at the room's door, clear of the building's walls", () => {
    for (const s of here.slice(0, 8)) {
      const room = roomOf(SEED, s.place) as InsideRoom;
      const world = fresh();
      const p = atDoor(world, room);
      expect(insidePressed(world as never, p as never, INTERACT_BIT), s.label).toBe(true);
      expect(p.inside).toEqual({ place: s.place, phase: GOING_IN, ticks: DOOR_TICKS, spot: 0 });
      for (let i = 0; i < DOOR_TICKS; i++) insideStep(world as never, p as never);
      expect(p.inside.phase).toBe(INSIDE);
      const arrive = arriveIn(room);
      expect([p.pos.x, p.pos.y, p.pos.z]).toEqual([arrive.x, arrive.y, arrive.z]);
      expect(p.pos.y).toBeGreaterThan(room.floorY);
      expect(roomDoorAt(room, p.pos)).toBe(true);
      expect(insidePressed(world as never, p as never, INTERACT_BIT)).toBe(true);
      expect(p.inside.phase).toBe(GOING_OUT);
      for (let i = 0; i < DOOR_TICKS; i++) insideStep(world as never, p as never);
      expect(p.inside.phase).toBe(OUTSIDE);
      expect(outsideBox(s, p.pos.x, p.pos.z), s.label).toBeGreaterThanOrEqual(HULL_RADIUS - 1e-6);
      expect(Math.abs(p.pos.y - PLAYER_HALF.y - groundOf(world).heightAt(p.pos.x, p.pos.z)), s.label).toBeLessThan(0.01);
    }
  });
});

describe("two villages' rooms", () => {
  it("are two rooms: their ids differ, so no one in one is where another is, and they stand in different places", () => {
    expect(here.length).toBeGreaterThan(4);
    for (let i = 0; i < here.length; i++) {
      for (let j = i + 1; j < here.length; j++) {
        const a = here[i] as Shop;
        const b = here[j] as Shop;
        expect(a.place === b.place, `${a.label} ${b.label}`).toBe(false);
        const ra = roomOf(SEED, a.place) as InsideRoom;
        const rb = roomOf(SEED, b.place) as InsideRoom;
        expect(whereIs({ place: a.place, phase: INSIDE, ticks: 0, spot: 0 })).not.toBe(whereIs({ place: b.place, phase: INSIDE, ticks: 0, spot: 0 }));
        expect(ra.ox === rb.ox && ra.oz === rb.oz).toBe(false);
      }
    }
  });
});

describe("a village's room that cannot be made now", () => {
  /** An id of a village that is not there (valley 700 has none we know of): "not now", as a highway village's tables not held would be. */
  const GONE = VILLAGE_PLACE + (700 + 1024) * 32 + 3;

  it("holds a player where they are, in a hold or in the room, and does not put them in the street", () => {
    expect(roomOf(SEED, GONE)).toBeUndefined();
    const world = fresh();
    const p = addPlayer(world, WALK_RULES);
    p.pos = { x: 10, y: 80, z: 10 };
    p.inside = { place: GONE, phase: INSIDE, ticks: 0, spot: 0 };
    expect(insideMove(world as never, p as never, { seq: 1, moveX: 0, moveZ: 1, yaw: 0, pitch: 0, buttons: 0 })).toBe(true);
    expect(p.inside).toEqual({ place: GONE, phase: INSIDE, ticks: 0, spot: 0 });
    expect(p.pos).toEqual({ x: 10, y: 80, z: 10 });
    p.inside = { place: GONE, phase: GOING_IN, ticks: 1, spot: 0 };
    for (let i = 0; i < 5; i++) insideStep(world as never, p as never);
    expect(p.inside.phase).toBe(GOING_IN);
    expect(p.inside.place).toBe(GONE);
    // A town room that is none still puts the player in the street, as before.
    p.inside = { place: 99, phase: INSIDE, ticks: 0, spot: 0 };
    expect(insideMove(world as never, p as never, { seq: 2, moveX: 0, moveZ: 0, yaw: 0, pitch: 0, buttons: 0 })).toBe(false);
    expect(p.inside.phase).toBe(OUTSIDE);
  });
});
