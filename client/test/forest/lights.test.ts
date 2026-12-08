/**
 * Which forest places show a night light, and where (`game/forest/lights.ts`): a cabin whose door is shut and whose window is whole and not boarded (half of them), a camp with a lantern standing on its pole (two in three), a tower of
 * the first variant (all of them), a table's lamp (every table); each light's point is on the window's glass, the lantern's glass body or the cab's window band, as the geometry puts it.
 */
import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { cabinPlan, type CabinPlan } from "../../src/sim/forest/cabin.js";
import { campPlan, type CampPlan } from "../../src/sim/forest/camp.js";
import { tablePlan, type TablePlan } from "../../src/sim/forest/table.js";
import { towerPlan, type TowerPlan } from "../../src/sim/forest/tower.js";
import { cabinWindow } from "../../src/game/forest/cabinGeometry.js";
import { lanternGlassAt } from "../../src/game/forest/campGeometry.js";
import { lampGlassAt } from "../../src/game/forest/tableGeometry.js";
import { cabCentre } from "../../src/game/forest/towerGeometry.js";
import { CABIN_BACK, CABIN_TRIP, CAMP_BACK, CAMP_TRIP, TABLE_BACK, TABLE_TRIP, TOWER_BACK, TOWER_TRIP, cabinLight, campLight, tableLight, towerLight, type ForestLight } from "../../src/game/forest/lights.js";
import { ALL_SEEDS } from "../town/estuaryZones.js";

const SEEDS = ALL_SEEDS.slice(0, 6);

type Found<P> = { seed: number; i: number; j: number; plan: P };
let cache: { cabins: Found<CabinPlan>[]; camps: Found<CampPlan>[]; towers: Found<TowerPlan>[]; tables: Found<TablePlan>[] } | null = null;

/** The cabins and camps of cells i 0..15, j -16..15 and the towers of tower cells i 0..11, j -6..5, of the first six worlds. */
function places(): NonNullable<typeof cache> {
  if (cache !== null) return cache;
  const cabins: Found<CabinPlan>[] = [];
  const camps: Found<CampPlan>[] = [];
  const towers: Found<TowerPlan>[] = [];
  const tables: Found<TablePlan>[] = [];
  for (const seed of SEEDS) {
    for (let i = 0; i < 16; i++) {
      for (let j = -16; j < 16; j++) {
        const cabin = cabinPlan(seed, i, j);
        if (cabin !== null) cabins.push({ seed, i, j, plan: cabin });
        else {
          const camp = campPlan(seed, i, j);
          if (camp !== null) camps.push({ seed, i, j, plan: camp });
          const table = tablePlan(seed, i, j);
          if (table !== null) tables.push({ seed, i, j, plan: table });
        }
      }
    }
    for (let i = 0; i < 12; i++) {
      for (let j = -6; j < 6; j++) {
        const t = towerPlan(seed, i, j);
        if (t !== null) towers.push({ seed, i, j, plan: t });
      }
    }
  }
  cache = { cabins, camps, towers, tables };
  return cache;
}

describe("the forest's lights", () => {
  it("lights a cabin only with a shut door and an unboarded window, every one", () => {
    const { cabins } = places();
    let eligible = 0;
    let lit = 0;
    for (const c of cabins) {
      const l = cabinLight(c.plan, c.seed, c.i, c.j);
      const ok = c.plan.door === 0 && !c.plan.boarded;
      if (!ok) expect(l, "an ineligible cabin has no light").toBeNull();
      if (ok) eligible++;
      if (l !== null) {
        expect(ok).toBe(true);
        lit++;
        expect(l.kind).toBe(1);
        expect(l.cabin).toBe(c.plan);
        expect(l.camp).toBeNull();
        expect(l.tower).toBeNull();
        expect(l.trip).toBe(CABIN_TRIP);
        expect(l.back).toBe(CABIN_BACK);
      }
    }
    console.log(`lit cabins ${lit} of ${cabins.length} (${eligible} eligible)`);
    expect(eligible).toBeGreaterThan(3);
    expect(lit).toBe(eligible);
  });

  it("lights a camp only with a standing lantern, and then about two in three", () => {
    const { camps } = places();
    let eligible = 0;
    let lit = 0;
    for (const c of camps) {
      const l = campLight(c.plan, c.seed, c.i, c.j);
      const ok = c.plan.things.some((t) => t.kind === 4 && !t.tipped);
      if (!ok) expect(l, "a camp with no standing lantern has no light").toBeNull();
      if (ok) eligible++;
      if (l !== null) {
        expect(ok).toBe(true);
        lit++;
        expect(l.kind).toBe(2);
        expect(l.camp).toBe(c.plan);
        expect(l.trip).toBe(CAMP_TRIP);
        expect(l.back).toBe(CAMP_BACK);
      }
    }
    console.log(`lit camps ${lit} of ${camps.length} (${eligible} eligible)`);
    expect(eligible).toBeGreaterThan(3);
    expect(lit).toBeGreaterThan(0);
    expect(lit).toBeLessThan(eligible);
  });

  it("lights every tower of the first variant and no other", () => {
    const { towers } = places();
    let lit = 0;
    let first = 0;
    for (const t of towers) {
      const l = towerLight(t.plan, t.seed, t.i, t.j);
      if (t.plan.variant === 0) {
        first++;
        expect(l).not.toBeNull();
      } else expect(l).toBeNull();
      if (l !== null) {
        lit++;
        expect(l.kind).toBe(3);
        expect(l.tower).toBe(t.plan);
        expect(l.trip).toBe(TOWER_TRIP);
        expect(l.back).toBe(TOWER_BACK);
      }
    }
    console.log(`lit towers ${lit} of ${towers.length}`);
    expect(first).toBeGreaterThan(0);
    expect(lit).toBe(first);
  });

  it("lights every table, once, with the lamp's glass as its point and its own trip and back distances", () => {
    const { tables } = places();
    expect(tables.length).toBeGreaterThan(60);
    for (const t of tables) {
      const l = tableLight(t.plan, t.seed, t.i, t.j);
      expect(l.kind).toBe(4);
      expect(l.table).toBe(t.plan);
      expect(l.cabin).toBeNull();
      expect(l.camp).toBeNull();
      expect(l.tower).toBeNull();
      expect(l.trip).toBe(TABLE_TRIP);
      expect(l.back).toBe(TABLE_BACK);
      expect(TABLE_TRIP).toBe(25);
      expect(TABLE_BACK).toBe(200);
      // On the table's lamp, within 5 cm, and on the table: its middle is 17 cm over what the lamp stands on, at the lamp's place.
      const g = lampGlassAt(t.plan);
      expect(Math.hypot(l.x - g.x, l.y - g.y, l.z - g.z)).toBeLessThan(0.05);
      expect(l.y).toBeGreaterThan(t.plan.rest + 0.1);
      expect(l.y).toBeLessThan(t.plan.rest + 0.25);
    }
  });

  it("has keys that are whole numbers under 2^30 and unique over all kinds and cells", () => {
    const { cabins, camps, towers, tables } = places();
    const all: ForestLight[] = [];
    for (const c of cabins) {
      const l = cabinLight(c.plan, c.seed, c.i, c.j);
      if (l !== null) all.push(l);
    }
    for (const c of camps) {
      const l = campLight(c.plan, c.seed, c.i, c.j);
      if (l !== null) all.push(l);
    }
    for (const t of towers) {
      const l = towerLight(t.plan, t.seed, t.i, t.j);
      if (l !== null) all.push(l);
    }
    for (const t of tables) all.push(tableLight(t.plan, t.seed, t.i, t.j));
    expect(all.length).toBeGreaterThan(10);
    // Within one world the key is unique; across worlds the same cell names a different place, so the check is per world.
    for (const l of all) {
      expect(Number.isInteger(l.key)).toBe(true);
      expect(l.key).toBeGreaterThanOrEqual(0);
      expect(l.key).toBeLessThan(2 ** 30);
    }
    for (const seed of SEEDS) {
      const keys = new Set<number>();
      for (const l of all) {
        const plan = l.cabin ?? l.camp ?? l.tower ?? l.table;
        if ((plan as { seed: number }).seed !== seed) continue;
        expect(keys.has(l.key), `key ${l.key} twice in one world`).toBe(false);
        keys.add(l.key);
      }
    }
  });

  it("puts a cabin's light on its window's glass, a camp's on its lantern's glass and a tower's on its cab's window band, within 5 cm of the geometry", () => {
    const { cabins, camps, towers } = places();
    let n = 0;
    for (const c of cabins) {
      const l = cabinLight(c.plan, c.seed, c.i, c.j);
      if (l === null) continue;
      const w = cabinWindow(c.plan);
      expect(Math.hypot(l.x - w.x, l.y - w.y, l.z - w.z)).toBeLessThan(0.05);
      n++;
    }
    for (const c of camps) {
      const l = campLight(c.plan, c.seed, c.i, c.j);
      if (l === null) continue;
      const t = c.plan.things.find((q) => q.kind === 4 && !q.tipped);
      const g = lanternGlassAt(c.plan, t as NonNullable<typeof t>);
      expect(Math.hypot(l.x - g.x, l.y - g.y, l.z - g.z)).toBeLessThan(0.05);
      n++;
    }
    for (const c of towers) {
      const l = towerLight(c.plan, c.seed, c.i, c.j);
      if (l === null) continue;
      const g = cabCentre(c.plan);
      expect(Math.hypot(l.x - g.x, l.y - g.y, l.z - g.z)).toBeLessThan(0.05);
      n++;
    }
    expect(n).toBeGreaterThan(10);
  });

  it("is a pure function of the plan and cell", () => {
    const { cabins } = places();
    const c = cabins.find((q) => cabinLight(q.plan, q.seed, q.i, q.j) !== null) as Found<CabinPlan>;
    expect(cabinLight(c.plan, c.seed, c.i, c.j)).toEqual(cabinLight(c.plan, c.seed, c.i, c.j));
  });
});
