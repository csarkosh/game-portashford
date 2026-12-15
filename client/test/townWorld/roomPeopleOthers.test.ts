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
import { insideRooms, roomOf, type InsideRoom } from "../../src/sim/inside/rooms.js";
import { GAME_SEEDS } from "../inside/seeds.js";
import { isOpen, unitHours } from "../../src/game/town/hours.js";
import { createVillageSpares, villageHoursOf, villageVisit } from "../../src/game/town/villagePeople.js";
import { newReact, type Seen } from "../../src/game/town/peopleReact.js";
import { stepRoomLife } from "../../src/game/town/room/roomLife.js";
import { roomLampsOf } from "../../src/game/town/room/roomLamps.js";
import { setFeedClock, setFeedPlayer } from "../../src/game/town/room/roomFeed.js";
import { clearSaid } from "../../src/game/town/room/roomLifeDebug.js";
import { shops, stores } from "../inside/villageRoomsHelp.js";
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
  1: { inside: "1939fd85", rooms: "7f5712ff", street: "27d087e" },
  1175766972: { inside: "fc4559e7", rooms: "6245b801", street: "143ab3cd" },
  20261121: { inside: "223f96c0", rooms: "10da0f03", street: "750caf88" },
  6: { inside: "88a28ac3", rooms: "fdd1af36", street: "398f649" },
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

/** The hours the rig's report is about, and the rest of the day's busy ones. */
const HOURS = [9, 12, 15, 18, 21];

describe("the other rooms' people at 9, 12, 15, 18 and 21", () => {
  it("are those their units' hours show, as `people.ts` and the design have them: the cafe, bar, restaurant, lodging, office and every room that is not a grocery", () => {
    let checked = 0;
    for (const seed of GAME_SEEDS) {
      const g = groundOf(seed);
      const placed = insidePeople(g);
      for (const room of insideRooms(seed)) {
        if (room.name === "grocery" || room.site !== undefined) continue;
        const b = g.plan.buildings[room.building];
        const unit = g.plan.uses[room.building]?.units.find((u) => u.id === room.unit);
        // (The municipal building's room has no unit: its people are there always.)
        const hoursOfUnit = b === undefined || unit === undefined ? null : unitHours(b, unit);
        if (room.design.people.length === 0 && (b === undefined || unit === undefined)) continue;
        // Independently of `insidePeople`: the design's own people (each with its hours, or its unit's), or the unit's `roomPeople` (each with its own).
        const want = room.design.people.length > 0
          ? room.design.people.map((p) => `${p.activity}|${JSON.stringify(p.hours ?? hoursOfUnit)}`)
          : roomPeople(b!, unit!).map((p) => `${p.activity}|${JSON.stringify(p.hours)}`);
        const have = placed.filter((p) => p.room === room.id).map((p) => `${p.person.activity}|${JSON.stringify(p.hours)}`);
        expect(have.slice().sort(), `${room.name} ${room.id} of ${seed}`).toEqual(want.slice().sort());
        // And those shown at each hour (the rule of `peopleParts.ts`: no hours, always; else open at the hour) are those of the unit's windows.
        for (const hour of HOURS) {
          const shown = placed.filter((p) => p.room === room.id && (p.hours === null || isOpen(p.hours, hour))).length;
          const expected = (room.design.people.length > 0 ? room.design.people.map((p) => p.hours ?? hoursOfUnit) : roomPeople(b!, unit!).map((p) => p.hours)).filter((h) => h === null || isOpen(h, hour)).length;
          expect(shown, `${room.name} ${room.id} of ${seed} at ${hour}`).toBe(expected);
          checked++;
        }
      }
    }
    expect(checked, "rooms of every kind were checked at every hour").toBeGreaterThanOrEqual(100);
  }, timeLimit(300_000));

  it("are untouched by the grocery's glue and the room lamps: the hook moves nobody and says nothing in any other room (a village store's included), and the lamps read and change nothing", () => {
    const SEED = GAME_SEEDS[0] as number;
    const g = groundOf(SEED);
    const before = insidePeople(g).map(placedKey).join("|");
    const village: InsideRoom[] = [...shops([SEED]).slice(0, 6), ...stores([SEED]).slice(0, 6)].flatMap((s) => {
      const r = roomOf(SEED, s.place);
      return r === undefined ? [] : [r];
    });
    expect(village.some((r) => r.name === "store"), "a village store").toBe(true);
    const rooms = [...insideRooms(SEED).filter((r) => r.name !== "grocery" && r.site === undefined), ...village];
    for (const room of rooms) {
      const lamps = roomLampsOf(room);
      expect(lamps.count, `${room.name} has lamps`).toBeGreaterThan(0);
      const people: Seen[] = room.design.people.map((p, i) => ({ key: 10 + i, x: room.ox, y: room.floorY, z: room.oz, yaw: 0, scale: 1, walking: false, seated: p.sits !== null, sheltered: true, fixed: true, partner: -1, venue: "bar", staff: p.role === "staff", place: -1 }));
      for (const hour of HOURS) {
        const set = newReact();
        clearSaid();
        setFeedClock(hour, 1 / 60);
        setFeedPlayer({ x: room.ox, y: room.floorY, z: room.oz, vx: 0, vz: 0, onFoot: true });
        for (let f = 0; f < 120; f++) stepRoomLife(set, people, room, () => false);
        expect(set.minds.size, `${room.name} ${room.id} at ${hour}: nobody moved`).toBe(0);
        expect(set.said.length, `${room.name} ${room.id} at ${hour}: nothing said`).toBe(0);
      }
    }
    expect(insidePeople(g).map(placedKey).join("|"), "the placed people did not change").toBe(before);
  }, timeLimit(300_000));

  it("are a village's own: the bar's, cafe's and store's server and patrons at each hour are what `villageVisit` gives, posed by the page's spares", () => {
    const SEED = GAME_SEEDS[0] as number;
    const list = [...shops([SEED]).slice(0, 8), ...stores([SEED]).slice(0, 8)];
    let posedAny = 0;
    for (const s of list) {
      const room = roomOf(SEED, s.place);
      if (room === undefined) continue;
      for (const hour of HOURS) {
        const spares = createVillageSpares();
        spares.enter(SEED, s.place, hour);
        const posed = spares.list.filter((p) => p.room === room.id);
        const v = villageVisit(s.place, hour, room.design.people, villageHoursOf(SEED, room), room.name === "store");
        expect(posed.filter((p) => p.person.role === "staff").length, `${s.label} at ${hour}: staff`).toBe(v.server >= 0 ? 1 : 0);
        expect(posed.filter((p) => p.person.role === "customer").length, `${s.label} at ${hour}: patrons`).toBe(v.patrons.length);
        posedAny += posed.length;
      }
    }
    expect(posedAny, "somebody was in a village room").toBeGreaterThan(10);
  }, timeLimit(300_000));
});

