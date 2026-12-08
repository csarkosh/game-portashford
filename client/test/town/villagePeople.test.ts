/** Who is in a village's bar or cafe: one server and 0, 1 or 2 patrons by the room and the hour, on the design's own seats, nobody when shut. */
import { describe, expect, it } from "vitest";
import { createVillageSpares, villageVisit, VILLAGE_PATRONS_MAX } from "../../src/game/town/villagePeople.js";
import { roomOf } from "../../src/sim/inside/rooms.js";
import { spotsOf } from "../../src/sim/needs/spots.js";
import { shops } from "../inside/villageRoomsHelp.js";

const SEED = 20261121;
const rooms = shops([SEED]).flatMap((s) => {
  const r = roomOf(SEED, s.place);
  return r === undefined ? [] : [r];
});

describe("villageVisit", () => {
  it("has rooms to test", () => expect(rooms.length).toBeGreaterThan(10));

  it("is one server and at most two patrons, on seats the design has, no seat twice", () => {
    for (const room of rooms) {
      const people = room.design.people;
      const spots = spotsOf(room);
      for (let hour = 0; hour < 24; hour++) {
        const v = villageVisit(room.id, hour, people, null);
        expect(v.patrons.length).toBeLessThanOrEqual(VILLAGE_PATRONS_MAX);
        if (v.server >= 0) expect(people[v.server]?.role).toBe("staff");
        const seen: string[] = [];
        for (const i of v.patrons) {
          const p = people[i]!;
          expect(p.role).toBe("customer");
          expect(p.sits).not.toBeNull();
          // a seat of the design: a seat spot within a body's reach of where the design seats the person
          // (a banquette is one spot at its middle but seats along its whole length)
          const onSeat = spots.some((sp) => sp.kind === "seat" && Math.hypot(sp.s - p.s, sp.d - p.d) < 0.8) ||
            room.design.items.some((it) => it.kind === "banquette" && Math.abs(it.d - p.d) < 0.8 && Math.abs(it.s - p.s) <= ((it.p as readonly number[] | undefined)?.[0] ?? 0) / 2 + 0.3);
          expect(onSeat, `${room.id} person ${i}`).toBe(true);
          const key = `${p.s.toFixed(2)},${p.d.toFixed(2)}`;
          expect(seen).not.toContain(key);
          seen.push(key);
        }
        expect(new Set(v.patrons).size).toBe(v.patrons.length);
      }
    }
  });

  it("is deterministic", () => {
    for (const room of rooms.slice(0, 6)) expect(villageVisit(room.id, 20, room.design.people, null)).toEqual(villageVisit(room.id, 20, room.design.people, null));
  });

  it("is nobody while shut", () => {
    const room = rooms[0]!;
    const hours = { open: 10, close: 22 };
    for (let h = 0; h < 24; h++) {
      const v = villageVisit(room.id, h + 0.5, room.design.people, hours);
      if (h < 10 || h >= 22) expect(v).toEqual({ server: -1, patrons: [] });
      else expect(v.server).toBeGreaterThanOrEqual(0);
    }
  });

  it("is near 40 / 40 / 20 percent over many rooms and hours", () => {
    const n = [0, 0, 0];
    // Rooms with at least two customers, so a roll of two is not cut short.
    const full = rooms.filter((r) => r.design.people.filter((p) => p.role === "customer").length >= 2);
    expect(full.length).toBeGreaterThan(5);
    let all = 0;
    for (const room of full) for (let h = 0; h < 24; h++) { n[villageVisit(room.id, h, room.design.people, null).patrons.length]!++; all++; }
    // Also across many room ids on one design, for the sample size.
    const people = full[0]!.design.people;
    for (let id = 300; id < 1800; id++) for (let h = 0; h < 24; h += 3) { n[villageVisit(id, h, people, null).patrons.length]!++; all++; }
    expect(n[0]! / all).toBeGreaterThan(0.35);
    expect(n[0]! / all).toBeLessThan(0.45);
    expect(n[1]! / all).toBeGreaterThan(0.35);
    expect(n[1]! / all).toBeLessThan(0.45);
    expect(n[2]! / all).toBeGreaterThan(0.15);
    expect(n[2]! / all).toBeLessThan(0.25);
  });
});

describe("createVillageSpares", () => {
  it("poses the spares for a room, hides them in the street, and keeps the same objects", () => {
    const sp = createVillageSpares();
    const list = [...sp.list];
    expect(list.every((p) => p.room === -1)).toBe(true);
    const room = rooms.find((r) => r.design.people.some((p) => p.role === "staff"))!;
    let shown = 0;
    for (let h = 0; h < 24; h++) {
      sp.enter(SEED, room.id, h);
      const on = sp.list.filter((p) => p.room === room.id);
      expect(on.length).toBeGreaterThan(0);
      expect(on.length).toBeLessThanOrEqual(1 + VILLAGE_PATRONS_MAX);
      expect(on.filter((p) => p.person.role === "staff").length).toBe(1);
      for (const p of on) expect(Number.isFinite(p.at.x + p.at.y + p.at.z + p.at.yaw)).toBe(true);
      shown += on.length;
      sp.enter(SEED, 0, h);
      expect(sp.list.every((p) => p.room === -1)).toBe(true);
    }
    expect(shown).toBeGreaterThan(24);
    expect(sp.list).toEqual(list);
    list.forEach((p, i) => expect(sp.list[i]).toBe(p));
  });
});
