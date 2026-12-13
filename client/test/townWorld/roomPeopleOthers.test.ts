// Every room that is not a grocery keeps the people it had (the shoppers and staff walk only in a grocery), the street's doors do not open for a grocery's arrivals (shipped off, so that a door never opens for nobody),
// and with it on only a grocery's door is asked for. `people.ts` is unchanged by the stage (`git diff origin/main -- client/src/game/town/people.ts` is empty).
import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import { STREET_DOOR_PULSES, doorsFor, groceryCalls, unitKey } from "../../src/game/town/openDoors.js";
import { insidePeople } from "../../src/game/town/insideParts.js";
import { peopleFor, roomPeople, type Person } from "../../src/game/town/people.js";
import type { PlacedPerson } from "../../src/game/town/peopleParts.js";
import { doorEvents } from "../../src/game/town/room/visits.js";
import { HOUR_S } from "../../src/game/dayClock.js";
import { insideRooms } from "../../src/sim/inside/rooms.js";
import { GAME_SEEDS } from "../inside/seeds.js";
import { groundOf } from "./roomMeshes.js";

/** A 32-bit FNV over a string. */
function fnv(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16);
}

const r4 = (x: number): number => Math.round(x * 1e4) / 1e4;
const personKey = (p: Person): string =>
  [p.building, p.unit, r4(p.s), r4(p.d), r4(p.face.s), r4(p.face.d), p.model, r4(p.scale), r4(p.offset), r4(p.rate), JSON.stringify(p.hours), p.role, p.activity, JSON.stringify(p.seat), p.target].join(",");
const placedKey = (p: PlacedPerson): string =>
  [p.room, r4(p.at.x), r4(p.at.y), r4(p.at.z), r4(p.at.yaw), JSON.stringify(p.hours), p.outdoor, p.held, p.person.model, p.person.activity, r4(p.person.scale), r4(p.person.offset), r4(p.person.rate), p.person.role, p.person.building, p.person.unit, JSON.stringify(p.person.seat)].join(",");

/** The digests, taken on a tree where `people.ts` is byte for byte `origin/main`'s and `insidePeople`'s path for a room that is not a grocery is untouched (the stage only adds the groceries' slots after the design's own people). */
const PINNED: Record<number, { street: string; rooms: string; inside: string }> = {
  1: { inside: "7a377a8f", rooms: "7f5712ff", street: "27d087e" },
  1175766972: { inside: "63b2da29", rooms: "6245b801", street: "143ab3cd" },
  20261121: { inside: "8f06dc79", rooms: "10da0f03", street: "750caf88" },
  6: { inside: "f1da6d41", rooms: "fdd1af36", street: "398f649" },
};

describe("the other rooms' people", () => {
  it("are as they were: the street's people, each unit's people, and the rooms' that are not groceries", () => {
    const got: Record<number, { street: string; rooms: string; inside: string }> = {};
    for (const seed of GAME_SEEDS) {
      const g = groundOf(seed);
      const plan = g.plan;
      const street = peopleFor(plan).map(personKey).join("|");
      const rooms: string[] = [];
      for (const use of plan.uses) {
        const b = plan.buildings[use.building];
        if (b === undefined) continue;
        for (const u of use.units) rooms.push(`${use.building}:${u.id}:${roomPeople(b, u).map(personKey).join(";")}`);
      }
      const grocery = new Set(insideRooms(seed).filter((r) => r.name === "grocery").map((r) => r.id));
      const inside = insidePeople(g).filter((p) => !grocery.has(p.room as number)).map(placedKey).join("|");
      got[seed] = { street: fnv(street), rooms: fnv(rooms.join("|")), inside: fnv(inside) };
    }
    expect(got).toEqual(PINNED);
  }, timeLimit(300_000));

  it("leave a grocery with its keeper and its slots only: four or five bodies, shoppers and one staff, each at the door", () => {
    for (const seed of GAME_SEEDS) {
      const g = groundOf(seed);
      const people = insidePeople(g);
      for (const room of insideRooms(seed).filter((r) => r.name === "grocery")) {
        const here = people.filter((p) => p.room === room.id);
        const slots = here.filter((p) => p.person.building !== undefined);
        const staff2 = room.design.width * room.design.depth >= 64;
        expect(here.length, `room ${room.id}`).toBe(room.design.people.length + (staff2 ? 5 : 4));
        expect(slots.length).toBe(staff2 ? 5 : 4);
        expect(slots.filter((p) => p.person.role === "staff").length).toBe(staff2 ? 1 : 0);
      }
    }
  }, timeLimit(300_000));
});

describe("the street's doors for a grocery's arrivals", () => {
  it("are off as shipped, and with them on ask only for a grocery's door, by the hours its visits come and go", () => {
    expect(STREET_DOOR_PULSES).toBe(false);
    for (const seed of GAME_SEEDS) {
      const g = groundOf(seed);
      const off = doorsFor(g.plan, g.anchor, []);
      expect(doorsFor(g.plan, g.anchor, [], true).doors.length, `seed ${seed}: no seed, no door`).toBe(0);
      expect(off.doors.length, `seed ${seed}`).toBe(0);
      const on = doorsFor(g.plan, g.anchor, [], true, seed);
      const groceries = insideRooms(seed).filter((r) => r.name === "grocery");
      const keys = new Set(groceries.map((r) => unitKey(r.building, r.unit)));
      expect(on.doors.length, `seed ${seed}`).toBeGreaterThan(0);
      for (const d of on.doors) expect(keys.has(unitKey(d.building, d.unit)), `a door that is no grocery's: ${d.building}:${d.unit}`).toBe(true);
      const calls = groceryCalls(seed);
      expect(calls.size).toBeGreaterThan(0);
    }
  }, timeLimit(300_000));

  it("lists a room's arrivals and departures in hours: an arrival at each visit's start, a departure its budget on, none outside the opening hours' day", () => {
    const room = insideRooms(GAME_SEEDS[0] as number).find((r) => r.name === "grocery")!;
    const events = doorEvents(room, 0, 24);
    expect(events.length).toBeGreaterThan(10);
    expect(events.filter((e) => e.kind === "in").length).toBeGreaterThan(5);
    expect(events.filter((e) => e.kind === "out").length).toBeGreaterThan(5);
    for (let i = 1; i < events.length; i++) expect((events[i] as { at: number }).at).toBeGreaterThanOrEqual((events[i - 1] as { at: number }).at);
    const noon = doorEvents(room, 12, 13);
    for (const e of noon) {
      expect(e.at).toBeGreaterThanOrEqual(12);
      expect(e.at).toBeLessThan(13);
    }
    expect(HOUR_S).toBe(120);
  });
});
