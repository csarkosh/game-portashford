// The door with the player in it: an arrival waits outside the door's plane while the doorway is blocked, a leaver waits inside and does not step aside, and a room's catch-up leaves nobody near the player who has come in.
import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import { HOUR_S } from "../../src/game/dayClock.js";
import { insideRooms, type InsideRoom } from "../../src/sim/inside/rooms.js";
import { STEP, advanceTo, forceVisit, newRoomSim, setCap, type Actor, type LocalFeed, type RoomSim } from "../../src/game/town/room/roomActors.js";
import { HEAVY_SEEDS } from "../inside/seeds.js";

function groceries(): InsideRoom[] {
  const out: InsideRoom[] = [];
  for (const seed of HEAVY_SEEDS) for (const room of insideRooms(seed)) if (room.name === "grocery") out.push(room);
  return out;
}

describe("the door with the player in it", () => {
  /** The player standing `m` metres inside the door node (negative: out on the lane), facing the room. */
  const at = (sim: RoomSim, m: number): LocalFeed => ({ x: sim.door.x + sim.door.fx * m, z: sim.door.z + sim.door.fz * m, vx: 0, vz: 0, onFoot: true, fx: sim.door.fx, fz: sim.door.fz });
  /** How far along the way in a place is from the door's plane (negative: out in the street). */
  const inside = (sim: RoomSim, x: number, z: number): number => (x - sim.door.x) * sim.door.fx + (z - sim.door.z) * sim.door.fz + sim.room.design.arrive.d;
  /** A sim at noon with nobody in it and no arrivals of its own. */
  function empty(room: InsideRoom): RoomSim {
    const sim = newRoomSim(room);
    advanceTo(sim, 12 * HOUR_S, null);
    // Nobody in it, and neither arrivals of the day's own nor the rounds-staff.
    setCap(sim, 0);
    setCap(sim, 4);
    sim.hold = true;
    sim.blocks.length = 0;
    expect(sim.actors.every((a) => a.parked), "emptied").toBe(true);
    return sim;
  }

  it("keeps an arrival outside the door plane while the player stands in the doorway, and lets it in once the way is clear", () => {
    for (const room of groceries().slice(0, 4)) {
      const sim = empty(room);
      expect(sim.out, "a propped door").not.toBeNull();
      let t = sim.step * STEP;
      forceVisit(sim, "solo");
      const me = at(sim, 0.5);
      let seen = false;
      for (let i = 0; i < 30 / STEP; i++) {
        t += STEP;
        advanceTo(sim, t, me);
        const a = sim.actors.find((x) => !x.parked);
        if (a === undefined) continue;
        seen = true;
        expect(inside(sim, a.x, a.z), `room ${room.id}: outside the plane at ${i * STEP} s`).toBeLessThanOrEqual(1e-6);
      }
      expect(seen, "the arrival was made and waited").toBe(true);
      // The player steps away: it comes in.
      const away = { ...at(sim, 4), fx: sim.door.fx, fz: sim.door.fz };
      let got = -1e9;
      for (let i = 0; i < 40 / STEP; i++) {
        t += STEP;
        advanceTo(sim, t, away);
        const a = sim.actors.find((x) => !x.parked);
        if (a !== undefined) got = Math.max(got, inside(sim, a.x, a.z));
      }
      expect(got, `room ${room.id}: it walked in`).toBeGreaterThan(0.5);
    }
  }, timeLimit(120_000));

  it("lets a body that is leaving wait inside, facing the door, while the player is in its way at the door", () => {
    for (const room of groceries().slice(0, 4)) {
      const sim = empty(room);
      let t = sim.step * STEP;
      forceVisit(sim, "solo");
      // In, and some way into the shop.
      for (let i = 0; i < 25 / STEP; i++) {
        t += STEP;
        advanceTo(sim, t, null);
      }
      const a = sim.actors.find((x) => !x.parked) as Actor;
      expect(a, "the shopper is in").toBeDefined();
      a.abandon = true;
      // The player stands in the doorway; the shopper goes for the door, and waits.
      const me = at(sim, 0);
      let left = false;
      const faces: number[] = [];
      for (let i = 0; i < 60 / STEP; i++) {
        t += STEP;
        advanceTo(sim, t, me);
        if (a.parked) left = true;
        if ((a.state === "leaving" || (a.state === "aside" && a.resume === "leaving")) && !a.parked) {
          expect(inside(sim, a.x, a.z), `room ${room.id}: inside the room`).toBeGreaterThan(0);
          expect(Math.hypot(a.x - me.x, a.z - me.z), `room ${room.id}: not on the player`).toBeGreaterThan(0.55);
          // Once still, it faces the door.
          if (i * STEP > 20 && a.speed < 0.05) {
            const dx = sim.door.x - a.x;
            const dz = sim.door.z - a.z;
            const d = Math.hypot(dx, dz);
            if (d > 0.3) faces.push((Math.sin(a.yaw) * dx + Math.cos(a.yaw) * dz) / d);
          }
        }
      }
      expect(left, `room ${room.id}: still held by the player`).toBe(false);
      expect(a.state === "leaving" || a.resume === "leaving", "still on its way out").toBe(true);
      expect(faces.length, `room ${room.id}: it stood still for a while`).toBeGreaterThan(0);
      for (const c of faces) expect(c, "facing the door").toBeGreaterThan(0.3);
      // The player goes away: out it goes.
      const away = at(sim, 5);
      for (let i = 0; i < 60 / STEP && !a.parked; i++) {
        t += STEP;
        advanceTo(sim, t, away);
      }
      expect(a.parked, `room ${room.id}: it left once the way was clear`).toBe(true);
    }
  }, timeLimit(120_000));

  it("places nobody within 1.5 m of the player or in the doorway lane when the room's catch-up is over and the player is at the door", () => {
    let exercised = 0;
    for (const room of groceries().slice(0, 4)) {
      const sim = newRoomSim(room);
      advanceTo(sim, 9 * HOUR_S, null);
      for (let t = 9 * HOUR_S + STEP; t < 21 * HOUR_S; t += STEP) {
        advanceTo(sim, t, null);
        const near = sim.actors.some((a) => !a.parked && Math.hypot(a.x - sim.door.x, a.z - sim.door.z) < 1.2);
        if (!near) continue;
        exercised++;
        sim.guard = true;
        const me = at(sim, 0);
        advanceTo(sim, t + STEP, me);
        for (const a of sim.actors) {
          if (a.parked) continue;
          expect(Math.hypot(a.x - me.x, a.z - me.z), `room ${room.id} slot ${a.slot} (${a.state}) at ${t}`).toBeGreaterThanOrEqual(1.5);
        }
        // Held outside, and in once it is clear: nobody is lost in the room.
        const held = sim.actors.filter((a) => !a.parked).length;
        for (let k = 0; k < 20 / STEP; k++) advanceTo(sim, t + (k + 2) * STEP, at(sim, 4));
        expect(sim.actors.filter((a) => !a.parked).length, `room ${room.id}: bodies kept`).toBeLessThanOrEqual(held + 1);
        t += 20;
        if (exercised % 3 === 0) break;
      }
    }
    expect(exercised, "a body was near the door when the player came").toBeGreaterThan(2);
  }, timeLimit(240_000));
});

