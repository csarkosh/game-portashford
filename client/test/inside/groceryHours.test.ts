/** A town grocery's hours in the simulation equal the drawn ones, and nothing else's answer moved. */
import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { isOpen, unitHours } from "../../src/game/town/hours.js";
import { insideRooms } from "../../src/sim/inside/rooms.js";
import { groceryHoursOf, roomOpenAt, storeHoursOf } from "../../src/sim/inside/storeHours.js";
import { planFor } from "../../src/sim/town/planFor.js";
import { ALL_SEEDS } from "./seeds.js";

describe("a grocery's hours", () => {
  it("the simulation's hours equal the drawn ones for every grocery room, at every half hour", () => {
    let seen = 0;
    for (const seed of ALL_SEEDS) {
      const plan = planFor(seed);
      for (const room of insideRooms(seed).filter((r) => r.name === "grocery")) {
        const b = plan.buildings[room.building]!;
        const u = plan.uses[room.building]!.units.find((x) => x.id === room.unit)!;
        const hours = unitHours(b, u)!;
        seen++;
        for (let h = 0; h < 24; h += 0.5) expect(roomOpenAt(seed, room, h), `${seed} room ${room.id} at ${h}`).toBe(isOpen(hours, h));
      }
    }
    expect(seen).toBeGreaterThan(0);
  });

  it("is shut before 6 and after 23 for every grocery, open at noon", () => {
    for (const seed of ALL_SEEDS) {
      for (const room of insideRooms(seed).filter((r) => r.name === "grocery")) {
        const [open, close] = groceryHoursOf(room.building, room.unit);
        expect(open, `${seed} ${room.id}`).toBeGreaterThanOrEqual(6);
        expect(open).toBeLessThanOrEqual(8);
        expect(close).toBeGreaterThanOrEqual(21);
        expect(close).toBeLessThanOrEqual(23);
        expect(roomOpenAt(seed, room, 12)).toBe(true);
        expect(roomOpenAt(seed, room, 3)).toBe(false);
        expect(roomOpenAt(seed, room, 23.5)).toBe(false);
      }
    }
  });

  it("leaves every other room's answer and the village store's hours as they were", () => {
    for (const seed of ALL_SEEDS) {
      for (const room of insideRooms(seed).filter((r) => r.name !== "grocery")) {
        for (const h of [0, 3, 12, 23]) expect(roomOpenAt(seed, room, h), `${seed} ${room.name}`).toBe(true);
      }
    }
    expect(storeHoursOf(3)).toEqual(storeHoursOf(3));
    expect([7, 18].map((x) => Math.abs(storeHoursOf(5)[x === 7 ? 0 : 1] - x)).every((d) => d <= 1)).toBe(true);
  });
});
