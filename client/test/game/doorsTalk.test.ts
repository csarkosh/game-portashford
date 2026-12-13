// The talk line stands only where the host's press would do nothing: never over a door, a seat, the counter, the desk or a hold.
import "../../src/terrain.js";
import { afterEach, describe, expect, it } from "vitest";
import { PLAYER_HALF } from "@csarkosh/engine/sim/constants";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import { doorLine } from "../../src/game/doors.js";
import { resetTalkFeed, TALK_FEED } from "../../src/game/town/room/talkFeed.js";
import { BUY, GET_UP, GO_IN, GO_OUT, TALK } from "../../src/game/words.js";
import { WALK_RULES, type Walker, type WalkWorld } from "../../src/sim.js";
import { newRide } from "../../src/sim/car/rules.js";
import { INTERACT_BIT } from "../../src/sim/car/tuning.js";
import { checkInPressed, deskAt, lockLineAt } from "../../src/sim/inside/checkIn.js";
import { arriveIn, arriveOut, BUYING, fromRoom, INSIDE, insideRooms, newInside, OUTSIDE, roomDoorAt, SITTING, type Inside, type InsideRoom } from "../../src/sim/inside/rooms.js";
import { insidePressed } from "../../src/sim/inside/rules.js";
import { newNeeds } from "../../src/sim/needs/needs.js";
import { needsPressed } from "../../src/sim/needs/rules.js";
import { spotAt, spotsOf } from "../../src/sim/needs/spots.js";
import { fitsDesign } from "../../src/sim/inside/designWalk.js";
import { HULL_RADIUS } from "../../src/sim/town/hull.js";
import { worldFor } from "../townWorld/world.js";
import { GAME_SEEDS } from "../inside/seeds.js";

const walker = (pos: { x: number; y: number; z: number }, inside: Inside = newInside()): Walker => ({
  id: 1, pos, vel: { x: 0, y: 0, z: 0 }, yaw: 0, pitch: 0, grounded: true, lastProcessedInput: 0, ride: newRide(), needs: newNeeds(), inside, order: { item: -1, ticks: 0 }, key: false,
});

/** The first grocery of the game seeds. */
function grocery(): { seed: number; room: InsideRoom } {
  for (const seed of GAME_SEEDS) {
    const room = insideRooms(seed).find((r) => r.name === "grocery");
    if (room !== undefined) return { seed, room };
  }
  throw new Error("no grocery in the game seeds");
}

/** A place on the room's floor where no spot, door, desk or lock reaches and a hull fits. */
function freePlace(room: InsideRoom): { x: number; y: number; z: number } {
  for (let d = 2; d < room.design.depth; d += 0.5) {
    for (let s = 0.5; s < room.design.width; s += 0.5) {
      const p = fromRoom(room, room.s0 + s, d);
      const feet = room.floorY;
      if (!fitsDesign(room.design, s, d, 0, HULL_RADIUS, 0)) continue;
      const pos = { x: p.x, y: feet + PLAYER_HALF.y, z: p.z };
      if (spotAt(room, pos.x, pos.z, room.floorY) !== undefined || roomDoorAt(room, pos) || deskAt(room, pos) || lockLineAt(room, pos)) continue;
      return pos;
    }
  }
  throw new Error("no free place");
}

afterEach(resetTalkFeed);

describe("the talk line beside the door's", () => {
  it("shows where nothing else acts, and never at a door, a seat, the counter, a hold or the street", () => {
    const { seed, room } = grocery();
    const free = freePlace(room);
    const inside: Inside = { place: room.id, phase: INSIDE, ticks: 0, spot: 0 };
    // Nothing offered: nothing shown.
    expect(doorLine(walker(free, inside), seed)).toBeNull();
    TALK_FEED.line = TALK;
    expect(doorLine(walker(free, inside), seed)).toBe(TALK);
    // At the room's door the door's line wins.
    expect(doorLine(walker(arriveIn(room), inside), seed)).toBe(GO_OUT);
    // At the counter spot: the buy line.
    const counter = spotsOf(room).find((sp) => sp.kind === "counter");
    if (counter !== undefined) {
      const at = fromRoom(room, room.s0 + counter.s, counter.d);
      expect(doorLine(walker({ x: at.x, y: room.floorY + PLAYER_HALF.y, z: at.z }, inside), seed)).toBe(BUY);
    }
    // Sitting and buying: their own, or none.
    expect(doorLine(walker(free, { ...inside, phase: SITTING }), seed)).toBe(GET_UP);
    expect(doorLine(walker(free, { ...inside, phase: BUYING }), seed)).toBeNull();
    // In the street: the door's or none, never the talk.
    const out = arriveOut(room);
    const street = walker({ x: out.x, y: room.streetY + PLAYER_HALF.y, z: out.z });
    expect(doorLine(street, seed)).toBe(GO_IN);
    const away = walker({ x: out.x + room.nx * 6, y: street.pos.y, z: out.z + room.nz * 6 });
    expect(doorLine(away, seed)).toBeNull();
    expect(street.inside.phase).toBe(OUTSIDE);
  }, timeLimit(60_000));

  it("leaves the host's press nothing to do where the talk is offered", () => {
    const { seed, room } = grocery();
    const free = freePlace(room);
    const world = worldFor(seed) as WalkWorld;
    const p = walker(free, { place: room.id, phase: INSIDE, ticks: 0, spot: 0 });
    TALK_FEED.line = TALK;
    expect(insidePressed(world, p, INTERACT_BIT)).toBe(false);
    expect(needsPressed(world, p, INTERACT_BIT, [p])).toBe(false);
    expect(checkInPressed(world, p, INTERACT_BIT)).toBe(false);
    expect(WALK_RULES).toBeDefined();
    expect(p.inside.phase).toBe(INSIDE);
  }, timeLimit(60_000));
});
