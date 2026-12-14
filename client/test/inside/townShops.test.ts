import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { FIXED_ROOMS, TOWN_ROOM_LAST, groceryCount, groceryFits, townShopsOf } from "../../src/sim/inside/townShops.js";
import { insideRooms, isPlaceId, roomOf } from "../../src/sim/inside/rooms.js";
import { planFor } from "../../src/sim/town/planFor.js";
import type { TownPlan } from "../../src/sim/town/types.js";
import { ALL_SEEDS } from "./seeds.js";

/** A plan whose uses hold `count` copies of one open grocery's building, each with its own building id, so the shop list has that many fronts. */
function manyGroceries(plan: TownPlan, count: number): TownPlan {
  const at = townShopsOf(plan)[0]!;
  const use = plan.uses[at.building]!;
  const building = plan.buildings[at.building]!;
  const uses = [];
  const buildings = [];
  for (let i = 0; i < count; i++) {
    uses.push({ ...use, building: i });
    buildings.push({ ...building, id: i });
  }
  return { ...plan, uses, buildings } as TownPlan;
}

describe("the town's grocery rooms", () => {
  it("gives ids 6 upward, in plan order, none past 255, every one a fitting open downtown grocery", () => {
    for (const seed of ALL_SEEDS) {
      const plan = planFor(seed);
      const shops = townShopsOf(plan);
      expect(shops.map((s) => s.id), `seed ${seed}`).toEqual(shops.map((_, i) => FIXED_ROOMS + 1 + i));
      expect(shops.length).toBeLessThanOrEqual(TOWN_ROOM_LAST - FIXED_ROOMS);
      for (const s of shops) {
        const u = plan.uses[s.building]!.units.find((x) => x.id === s.unit)!;
        expect(u.state).toBe("open");
        expect(u.tenant?.trade).toBe("grocery");
        expect(plan.downtown).toContain(plan.lots[plan.buildings[s.building]!.lot]!.block);
      }
    }
  });

  it("is the room list's tail: insideRooms is the five then the shops, same ids, roomOf finds each", () => {
    for (const seed of ALL_SEEDS) {
      const rooms = insideRooms(seed);
      const shops = townShopsOf(planFor(seed));
      expect(rooms.map((r) => r.id)).toEqual([1, 2, 3, 4, 5, ...shops.map((s) => s.id)]);
      for (const s of shops) {
        const r = roomOf(seed, s.id)!;
        expect([r.name, r.building, r.unit]).toEqual(["grocery", s.building, s.unit]);
      }
      expect(roomOf(seed, 6 + shops.length)).toBeUndefined();
    }
  });

  it("takes only the first 250 when a plan has more, and none that are too small", () => {
    expect([groceryFits(6.4, 12), groceryFits(6.5, 12), groceryFits(9, 6.9), groceryFits(9, 7.0)]).toEqual([false, true, false, true]);
    const plan = manyGroceries(planFor(ALL_SEEDS.find((s) => townShopsOf(planFor(s)).length > 0)!), 300);
    expect(townShopsOf(plan).map((s) => s.id).at(-1)).toBe(255);
  });

  it("prints and bounds the share of open downtown grocery fronts that open, over every seed", () => {
    let fronts = 0, opens = 0;
    for (const seed of ALL_SEEDS) {
      const c = groceryCount(planFor(seed));
      fronts += c.fronts;
      opens += c.opens;
    }
    console.log(`grocery fronts that open: ${opens} of ${fronts} over ${ALL_SEEDS.length} seeds (${((100 * opens) / Math.max(1, fronts)).toFixed(1)} percent)`);
    expect(fronts).toBeGreaterThan(0);
    expect(opens / fronts).toBeGreaterThanOrEqual(0.9);
  });

  it("isPlaceId accepts 0, 1 to 255 and refuses fractions and negatives", () => {
    expect([0, 1, 5, 6, 255].every(isPlaceId)).toBe(true);
    expect([-1, 5.5, 255.5].some(isPlaceId)).toBe(false);
  });
});
