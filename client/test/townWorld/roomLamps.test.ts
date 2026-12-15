// The room's lights as the people's lamps: every room has some, inside its box, cached; a person at its centre is lit; and the switch gives the list once on entering and the street's on leaving.
import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { insideRooms, roomOf, type InsideRoom } from "../../src/sim/inside/rooms.js";
import { MAX_LAMPS, emptyLampList } from "../../src/game/town/lampLight.js";
import { PEOPLE_GAIN } from "../../src/game/town/peopleLight.js";
import { LAMP_FULL, LAMP_GAIN } from "../../src/game/town/townMaterial.js";
import { ROOM_LAMP_GAIN, peopleLampsFor, roomLampsOf } from "../../src/game/town/room/roomLamps.js";

const SEEDS = [20261121, 7];

/** The plugin's sum for a body at a point facing up (the wrap is 1 for a lamp straight above: `lw` at its best), as `PEOPLE_LAMP_CODE` adds it, times the gains. */
function lit(room: InsideRoom, x: number, y: number, z: number): number {
  const list = roomLampsOf(room);
  let sum = 0;
  for (let i = 0; i < list.count; i++) {
    const lr = Math.hypot(list.pos[i * 4]! - x, list.pos[i * 4 + 1]! - y, list.pos[i * 4 + 2]! - z);
    const range = list.pos[i * 4 + 3]!;
    if (lr >= range) continue;
    const q = Math.min(1, Math.max(0, (lr - range * LAMP_FULL) / (range * (1 - LAMP_FULL))));
    sum += (list.col[i * 4]! + list.col[i * 4 + 1]! + list.col[i * 4 + 2]!) / 3 * list.col[i * 4 + 3]! * (1 - q * q * (3 - 2 * q));
  }
  return sum * LAMP_GAIN * PEOPLE_GAIN * ROOM_LAMP_GAIN;
}

describe("a room's lamps for the people", () => {
  for (const seed of SEEDS) {
    it(`gives every room of seed ${seed} 1 to MAX_LAMPS lamps in its box, cached, and lights its centre`, () => {
      for (const room of insideRooms(seed)) {
        const list = roomLampsOf(room);
        expect(list.count).toBeGreaterThanOrEqual(1);
        expect(list.count).toBeLessThanOrEqual(MAX_LAMPS);
        expect(roomLampsOf(room)).toBe(list);
        const d = room.design;
        const xs = [0, d.width].flatMap((s) => [0, d.depth].map((dd) => room.ox + room.tx * (room.s0 + s) - room.nx * dd));
        const zs = [0, d.width].flatMap((s) => [0, d.depth].map((dd) => room.oz + room.tz * (room.s0 + s) - room.nz * dd));
        for (let i = 0; i < list.count; i++) {
          for (let k = 0; k < 4; k++) {
            expect(Number.isFinite(list.pos[i * 4 + k])).toBe(true);
            expect(Number.isFinite(list.col[i * 4 + k])).toBe(true);
          }
          expect(list.pos[i * 4]!).toBeGreaterThanOrEqual(Math.min(...xs) - 0.01);
          expect(list.pos[i * 4]!).toBeLessThanOrEqual(Math.max(...xs) + 0.01);
          expect(list.pos[i * 4 + 2]!).toBeGreaterThanOrEqual(Math.min(...zs) - 0.01);
          expect(list.pos[i * 4 + 2]!).toBeLessThanOrEqual(Math.max(...zs) + 0.01);
          expect(list.pos[i * 4 + 1]!).toBeGreaterThanOrEqual(room.floorY);
          expect(list.pos[i * 4 + 1]!).toBeLessThanOrEqual(room.floorY + d.height + 0.01);
          expect(list.pos[i * 4 + 3]!).toBeGreaterThan(0);
          expect(list.col[i * 4 + 3]!).toBeGreaterThan(0);
        }
        const cx = room.ox + room.tx * (room.s0 + d.width / 2) - room.nx * (d.depth / 2);
        const cz = room.oz + room.tz * (room.s0 + d.width / 2) - room.nz * (d.depth / 2);
        expect(lit(room, cx, room.floorY + 1.2, cz), `${room.name} ${room.id} ${JSON.stringify(d.lights.map((l) => [l.s, l.d, l.y, l.reach, l.power]))} ${d.width} ${d.depth}`).toBeGreaterThan(0.01);
      }
    });
  }

  it("gives a room with no lights one soft fill lamp at its centre", () => {
    const room = insideRooms(SEEDS[0]!)[0]!;
    const bare = { ...room, design: { ...room.design, lights: [] } } as InsideRoom;
    const list = roomLampsOf(bare);
    expect(list.count).toBe(1);
    const cx = room.ox + room.tx * (room.s0 + room.design.width / 2) - room.nx * (room.design.depth / 2);
    expect(list.pos[0]).toBeCloseTo(cx, 3);
  });
});

describe("the people's lamps switch", () => {
  it("gives the room's list on entering, nothing while inside, the street on leaving", () => {
    const seed = SEEDS[0]!;
    const room = insideRooms(seed)[0]!;
    const state = { last: 0 };
    const by = (id: number): InsideRoom | undefined => roomOf(seed, id);
    expect(peopleLampsFor(state, 0, by)).toBeNull();
    const got = peopleLampsFor(state, room.id, by);
    expect(got).toBe(roomLampsOf(room));
    for (let i = 0; i < 5; i++) expect(peopleLampsFor(state, room.id, by)).toBeNull();
    expect(peopleLampsFor(state, 0, by)).toBe("street");
    expect(peopleLampsFor(state, 0, by)).toBeNull();
    expect(peopleLampsFor({ last: 0 }, 9999, () => undefined)).toBeNull();
    expect(emptyLampList().count).toBe(0);
  });
});
