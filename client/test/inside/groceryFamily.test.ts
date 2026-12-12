import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import { aisleDesign, type AisleSite } from "../../src/sim/inside/designs/aisle.js";
import { insideRooms } from "../../src/sim/inside/rooms.js";
import { spotsOf } from "../../src/sim/needs/spots.js";
import { ACTIVITIES } from "../../src/game/town/people.js";
import { CELL, centre, floodOf, roomOfDesign } from "./designHelpers.js";
import { ALL_SEEDS } from "./seeds.js";

const site: AisleSite = { id: 77, width: 9, maxDepth: 10, height: 3.0, doorS: 4.5, doorWidth: 1.8, name: "TEST GROCERY" };

function groceries(): ReturnType<typeof insideRooms> {
  const out: ReturnType<typeof insideRooms>[number][] = [];
  for (const seed of ALL_SEEDS) for (const room of insideRooms(seed)) if (room.name === "grocery") out.push(room);
  return out;
}

describe("the grocery's aisle family", () => {
  it("makes every grocery room of every seed a grocery design the player can leave and cross", () => {
    for (const seed of ALL_SEEDS) {
      for (const room of insideRooms(seed).filter((r) => r.name === "grocery")) {
        expect(room.design.name).toBe("grocery");
        expect(room.design.legacy).toBe(false);
        const f = floodOf(room.design);
        // The flood reaches the whole floor's middle: its deepest cell is near the back wall, and the arrival's own cell is its first.
        expect(f.states.length, `${seed} room ${room.id}`).toBeGreaterThan(20);
        expect(f.deepest, `${seed} room ${room.id}`).toBeGreaterThan(room.design.depth - 2.5);
      }
    }
  }, timeLimit(300_000));

  it("has a counter spot reached from the arrival, in the customer's lane", () => {
    for (const seed of ALL_SEEDS) {
      for (const room of insideRooms(seed).filter((r) => r.name === "grocery")) {
        const sp = spotsOf(room).find((s) => s.kind === "counter");
        expect(sp, `${seed} room ${room.id}`).toBeDefined();
        const f = floodOf(room.design);
        const near = f.states.some((s) => Math.abs(centre(s.i, s.j).s - sp!.s) < CELL && Math.abs(centre(s.i, s.j).d - sp!.d) < CELL);
        expect(near, `${seed} room ${room.id}: the counter's place is reached`).toBe(true);
      }
    }
  }, timeLimit(300_000));

  it("holds one keeper at the till and 0 to 2 customers, all with activities the people system has", () => {
    const split = [0, 0, 0];
    for (const room of groceries()) {
      const people = room.design.people;
      expect(people.length).toBeGreaterThanOrEqual(1);
      expect(people.length).toBeLessThanOrEqual(3);
      expect(people[0]!.activity).toBe("till");
      expect(people[0]!.role).toBe("staff");
      for (const p of people.slice(1)) {
        expect(p.activity).toBe("browse");
        expect(p.role).toBe("customer");
        expect(p.sits).toBeNull();
      }
      for (const p of people) expect(ACTIVITIES as readonly string[]).toContain(p.activity);
      split[people.length - 1]!++;
    }
    console.log(`grocery customers 0/1/2: ${split.join("/")}`);
    expect(split.every((n) => n > 0)).toBe(true);
  }, timeLimit(300_000));

  it("is the same on every call (a pure function of the site)", () => {
    expect(JSON.stringify(aisleDesign(site))).toBe(JSON.stringify(aisleDesign(site)));
  });

  it("refuses a site under the minimum, and keeps its way in clear on a minimum one", () => {
    expect(() => aisleDesign({ ...site, width: 6.4 })).toThrow();
    expect(() => aisleDesign({ ...site, maxDepth: 6.9 })).toThrow();
    const d = aisleDesign({ ...site, width: 6.5, maxDepth: 7 });
    const room = roomOfDesign(d);
    const f = floodOf(room.design);
    expect(f.deepest).toBeGreaterThan(d.depth - 2.5);
  });
});
