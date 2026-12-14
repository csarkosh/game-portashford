/** A village's bar and cafe as rooms: their ids, their frame and door (the drawn shell's), and that the designs fit every one of the census. */
import { describe, expect, it } from "vitest";
import { villageRecords } from "../../src/game/town/villageBuildings.js";
import { arriveIn, fitsInRoom, insideRooms, roomOf, VILLAGE_LIFT, VILLAGE_PLACE } from "../../src/sim/inside/rooms.js";
import { villageRoomOf } from "../../src/sim/inside/villageRooms.js";
import { B_ID, B_KIND, BUILDING_STRIDE, KIND_BAR, KIND_HOUSE } from "../../src/sim/villages/record.js";
import { shops } from "./villageRoomsHelp.js";

const SEED = 20261121;
const all = shops();

describe("the ids of a village's rooms", () => {
  it("are 256 + the building's id, round-trip through roomOf, and never repeat, whatever the seed", () => {
    expect(all.length).toBeGreaterThan(10);
    const seen = new Map<string, string>();
    for (const s of all) {
      expect(s.place, s.label).toBeGreaterThanOrEqual(VILLAGE_PLACE);
      const room = roomOf(s.seed, s.place);
      expect(room, s.label).toBeDefined();
      expect(room?.id).toBe(s.place);
      expect(room?.name).toBe(s.kind === KIND_BAR ? "bar" : "cafe");
      expect(room?.site).toBe(s.place - VILLAGE_PLACE);
      const key = `${s.seed}:${s.place}`;
      expect(seen.has(key), `${s.label} repeats ${seen.get(key)}`).toBe(false);
      seen.set(key, s.label);
    }
  });

  it("leave the town's rooms 1 to 5 as they are, and the town's list town-only", () => {
    const rooms = insideRooms(SEED);
    // The first five are the fixed rooms; every further room is a town shop (a grocery) with an id below the villages', and none is a village's.
    expect(rooms.slice(0, 5).map((r) => r.id)).toEqual([1, 2, 3, 4, 5]);
    for (const r of rooms.slice(5)) {
      expect(r.id).toBeGreaterThanOrEqual(6);
      expect(r.id).toBeLessThan(VILLAGE_PLACE);
    }
    expect(new Set(rooms.map((r) => r.id)).size).toBe(rooms.length);
    expect(rooms.every((r) => r.site === undefined)).toBe(true);
    expect(roomOf(SEED, 3)?.name).toBe("lodging");
  });

  it("name no room for a house or a store, nor for a place with no village", () => {
    let houses = 0;
    for (const s of all.slice(0, 6)) {
      for (let i = 0; i < s.v.buildingCount; i++) {
        const o = i * BUILDING_STRIDE;
        if ((s.v.buildings[o + B_KIND] as number) === KIND_HOUSE) {
          houses++;
          expect(villageRoomOf(s.seed, VILLAGE_PLACE + (s.v.buildings[o + B_ID] as number))).toBeUndefined();
        }
      }
    }
    expect(houses).toBeGreaterThan(0);
    expect(villageRoomOf(SEED, VILLAGE_PLACE + (3 * 32 + 1))).toBeUndefined();
  });
});

describe("a village room's frame and door", () => {
  it("are the shell's: the building's front frame and its unit's door, handed as the town's are", () => {
    for (const s of all) {
      const room = roomOf(s.seed, s.place);
      if (room === undefined) continue;
      const rec = villageRecords(s.seed, s.v, s.index);
      const fr = rec.use.frame;
      const u = rec.use.units[0];
      expect(fr, s.label).not.toBeNull();
      if (fr === null || u === undefined) continue;
      expect([room.ox, room.oz, room.nx, room.nz, room.tx, room.tz]).toEqual([fr.origin.x, fr.origin.z, fr.n.x, fr.n.z, fr.t.x, fr.t.z]);
      expect([room.s0, room.s1, room.doorS, room.doorWidth]).toEqual([u.s0, u.s1, u.door.s, u.door.width]);
      // t is the way along the wall to the right as one looks at it from the street: (-nz, nx), the town's convention.
      expect(Math.abs(room.tx + room.nz) + Math.abs(room.tz - room.nx)).toBeLessThan(1e-9);
    }
  });
});

describe("the designs fit the villages", () => {
  it("make a room of every bar and cafe of the census, with the arrival free and a ceiling the shell has", () => {
    for (const s of all) {
      const room = roomOf(s.seed, s.place);
      expect(room, `${s.label} has a room`).toBeDefined();
      if (room === undefined) continue;
      expect(room.depth, s.label).toBeGreaterThanOrEqual(7.5);
      const at = arriveIn(room);
      expect(fitsInRoom(room, at, 0, true), `${s.label} arrival`).toBe(true);
      expect(room.floorY - room.streetY).toBeCloseTo(VILLAGE_LIFT, 9);
    }
  });
});
