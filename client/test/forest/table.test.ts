/**
 * The table's plan (`sim/forest/table.ts`) over the first six worlds of `ALL_SEEDS`, cells i 0..15, j -16..15 (3,072 cells): it is a pure function of the world and the cell and is kept; of the cells that were camps 15 to 35 percent
 * are tables, and no cabin moved or changed (a digest of every cabin's plan, computed before the record turned any camp into a table, is pinned here); every bench, the thing standing off and every thing laid lies within 4 m of the table's middle and inside the
 * glade's clear radius; the benches stand clear of the top and the things lie on it, clear of one another; all three states and all three lengths occur, each with what defines it; the lamp is on the table; every place is a whole number of
 * centimetres; every ground is the engine's.
 */
import "../../src/terrain.js";
import { elevationSampleAt } from "@csarkosh/engine/sim/terrain";
import { describe, expect, it } from "vitest";
import { cabinPlan } from "../../src/sim/forest/cabin.js";
import { campPlan } from "../../src/sim/forest/camp.js";
import { GLADE_RADIUS } from "../../src/sim/forest/tunables.js";
import { ITEM_BOWL, ITEM_CLOTH, ITEM_JUG, ITEM_LAMP, ITEM_LOAF, ITEM_MUG, ITEM_PLATE, ITEM_POT, ITEM_SPOON, PLANS_MOST, SPREAD_MOST, TABLE_HEIGHT, TABLE_REACH, benchFeet, makeTablePlan, tablePlan, tablePlansHeld, tableWorld, type TablePlan } from "../../src/sim/forest/table.js";
import { ALL_SEEDS } from "../town/estuaryZones.js";

const SEEDS = ALL_SEEDS.slice(0, 6);

/** The digest of all cabin plans over the first six worlds, cells i 0..15, j -16..15, as computed BEFORE `record.ts` turned any camp into a table (FNV-1a over each plan's JSON). */
// History: 357 plans, digest "2e3ce6f8" until the mixed coast (`ROADSIDE_GEN` 5), whose foothill ground moves the land behind the highway.
// FOREST_GEN 11 reserves six cabin sites for the new passes. Three tables and one camp also lose their sites.
export const CABIN_DIGEST = "713402da";
export const CABIN_COUNT = 349;
/** How many cells were camps over the same cells before any became a table (tables and camps now add up to it). */
export const CAMP_COUNT_BEFORE = 313;

const FOUND: { seed: number; i: number; j: number; plan: TablePlan }[] = [];
let camps = 0;
let digest = 0x811c9dc5 | 0;
let cabins = 0;
for (const seed of SEEDS) {
  for (let i = 0; i < 16; i++) {
    for (let j = -16; j < 16; j++) {
      const c = cabinPlan(seed, i, j);
      if (c !== null) {
        cabins++;
        const s = `${seed},${i},${j}:` + JSON.stringify(c);
        for (let k = 0; k < s.length; k++) digest = Math.imul(digest ^ s.charCodeAt(k), 0x01000193);
      }
      if (campPlan(seed, i, j) !== null) camps++;
      const t = tablePlan(seed, i, j);
      if (t !== null) FOUND.push({ seed, i, j, plan: t });
    }
  }
}

const local = (p: TablePlan, s: number, f: number): [number, number] => [s - p.s, f - p.f];
const ground = (p: TablePlan, s: number, f: number): number => {
  const [x, z] = tableWorld(p, s, f);
  return elevationSampleAt(p.seed, x, z).h;
};
const onTop = (p: TablePlan, s: number, f: number): boolean => {
  const [a, b] = local(p, s, f);
  return Math.abs(a) <= p.width / 2 && Math.abs(b) <= p.length / 2;
};
const whole = (v: number): boolean => Math.abs(v * 100 - Math.round(v * 100)) < 1e-9;

describe("the table's plan", () => {
  it("is null where the cell holds no table, a plan where it does, the same object on the second ask, and a pure function of the world and the cell", () => {
    expect(FOUND.length).toBeGreaterThan(60);
    let nulls = 0;
    for (const f of FOUND.slice(0, 20)) {
      // Held (the cache keeps 64 plans; those of the scan above have gone): the second ask is the first's object.
      const first = tablePlan(f.seed, f.i, f.j);
      expect(first).toEqual(f.plan);
      expect(tablePlan(f.seed, f.i, f.j)).toBe(first);
      expect(makeTablePlan(f.seed, f.i, f.j)).toEqual(f.plan);
      expect(cabinPlan(f.seed, f.i, f.j)).toBeNull();
      expect(campPlan(f.seed, f.i, f.j)).toBeNull();
    }
    for (let i = 0; i < 16; i++) for (let j = -16; j < 16; j += 5) if (tablePlan(SEEDS[0] as number, i, j) === null) nulls++;
    expect(nulls).toBeGreaterThan(20);
  });

  it("keeps at most PLANS_MOST plans, and makes a plan again to the same value after the cache let it go", () => {
    const first = FOUND[0] as (typeof FOUND)[number];
    for (let k = 0; k < 200; k++) tablePlan(first.seed, 100 + (k % 40), -20 + Math.floor(k / 40));
    expect(tablePlansHeld()).toBeLessThanOrEqual(PLANS_MOST);
    expect(tablePlan(first.seed, first.i, first.j)).toEqual(first.plan);
  });

  it("leaves every cabin as it was: the same plans, to the digest computed before the change", () => {
    process.stderr.write(`cabins: ${cabins} plans, digest ${(digest >>> 0).toString(16)}\n`);
    expect(cabins).toBe(CABIN_COUNT);
    expect((digest >>> 0).toString(16)).toBe(CABIN_DIGEST);
  });

  it("makes 15 to 35 percent of what were camps tables", () => {
    const share = FOUND.length / (FOUND.length + camps);
    process.stderr.write(`tables ${FOUND.length}, camps ${camps}: ${(100 * share).toFixed(1)} percent of what were camps\n`);
    expect(FOUND.length + camps).toBe(CAMP_COUNT_BEFORE);
    expect(share).toBeGreaterThan(0.15);
    expect(share).toBeLessThan(0.35);
  });

  it("has unit directions, whole centimetres, and the engine's ground under the legs, the benches and the top's height", () => {
    for (const { plan: p } of FOUND) {
      expect(Math.abs(p.fx * p.fx + p.fz * p.fz - 1)).toBeLessThan(1e-12);
      expect(whole(p.s) && whole(p.f) && whole(p.length)).toBe(true);
      const hw = p.width / 2 - 0.06;
      const hl = p.length / 2 - 0.06;
      [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([a, b], k) => expect(p.ground[k]).toBe(ground(p, p.s + (a as number) * hw, p.f + (b as number) * hl)));
      expect(p.top).toBe(Math.max(...p.ground) + TABLE_HEIGHT);
      expect(p.rest).toBeGreaterThanOrEqual(p.top);
      for (const b of p.benches) {
        expect(Math.abs(b.ds * b.ds + b.df * b.df - 1)).toBeLessThan(1e-12);
        expect(whole(b.s) && whole(b.f) && whole(b.length)).toBe(true);
        expect(b.ground).toBe(ground(p, b.s, b.f));
        expect(b.length).toBeCloseTo(p.length - 0.2, 9);
      }
      const l = p.loose;
      if (l !== null) {
        expect(Math.abs(l.ds * l.ds + l.df * l.df - 1)).toBeLessThan(1e-12);
        expect(whole(l.s) && whole(l.f)).toBe(true);
        expect(l.ground).toBe(ground(p, l.s, l.f));
      }
      for (const it of p.items) {
        expect(Math.abs(it.ds * it.ds + it.df * it.df - 1)).toBeLessThan(1e-12);
        expect(whole(it.s) && whole(it.f)).toBe(true);
      }
    }
  });

  /** The ground under every foot the plan's level rule reads (the legs, a standing bench's trestles, a fallen one's middle, the loose one's), as the test works it out. */
  const spreadOf = (p: TablePlan): number => {
    const g: number[] = [...p.ground];
    for (const b of p.benches) {
      if (b.pose === 2) g.push(b.ground);
      else for (const x of benchFeet(b.length)) if (!(b.pose === 3 && Math.sign(x) === b.drop)) g.push(ground(p, b.s + b.df * x, b.f - b.ds * x));
    }
    const l = p.loose;
    if (l !== null) {
      if (l.kind === 1) g.push(l.ground);
      else for (const x of benchFeet(l.length)) g.push(ground(p, l.s + l.df * x, l.f - l.ds * x));
    }
    return Math.max(...g) - Math.min(...g);
  };

  it("stands on level ground: the ground under the four legs and every bench's trestles differs by at most 0.25 m, or (where no place within 5 m does) the table is 1.8 m with at most four places and nothing standing off", () => {
    let worst = 0;
    let worstFlat = 0;
    let short = 0;
    for (const { plan: p } of FOUND) {
      const spread = spreadOf(p);
      expect(p.spread).toBeCloseTo(spread, 12);
      worst = Math.max(worst, spread);
      if (spread <= SPREAD_MOST) worstFlat = Math.max(worstFlat, spread);
      else {
        short++;
        expect(p.length, "an unlevel table is the short one").toBe(1.8);
        expect(p.items.filter((q) => q.kind === ITEM_PLATE).length).toBeLessThanOrEqual(4);
        expect(p.loose).toBeNull();
      }
      expect(Math.abs(p.s)).toBeLessThanOrEqual(5);
      expect(Math.abs(p.f)).toBeLessThanOrEqual(5);
    }
    process.stderr.write(`table ground spread: worst ${worst.toFixed(3)} m; worst of the level ones ${worstFlat.toFixed(3)} m; ${short} of ${FOUND.length} shortened\n`);
    expect(worstFlat).toBeLessThanOrEqual(SPREAD_MOST);
    expect(short).toBeLessThan(FOUND.length / 4);
  });

  it("keeps every bench, the thing standing off and every thing laid within 4 m of the table's middle, and inside the glade's clear radius", () => {
    for (const { plan: p } of FOUND) {
      const mid = tableWorld(p, p.s, p.f);
      const all: { s: number; f: number }[] = [...p.benches, ...p.items];
      if (p.loose !== null) all.push(p.loose);
      for (const q of all) {
        const w = tableWorld(p, q.s, q.f);
        expect(Math.hypot(w[0] - mid[0], w[1] - mid[1])).toBeLessThan(TABLE_REACH);
        expect(Math.hypot(w[0] - p.x, w[1] - p.z) + 0.5).toBeLessThan(GLADE_RADIUS);
      }
    }
  });

  it("puts a bench on each long side (both, mostly, or one) and none at an end, as long as the table less 20 cm, 10 to 20 cm from its edge when it stands square; and settings on the top clear of one another", () => {
    const radius: Record<number, number> = { [ITEM_PLATE]: 0.1, [ITEM_MUG]: 0.056, [ITEM_SPOON]: 0.06, [ITEM_POT]: 0.1, [ITEM_BOWL]: 0.105, [ITEM_LOAF]: 0.1, [ITEM_JUG]: 0.065, [ITEM_CLOTH]: 0.09, [ITEM_LAMP]: 0.065 };
    let both = 0;
    let tucked = 0;
    for (const { plan: p } of FOUND) {
      expect(p.benches.length).toBeGreaterThanOrEqual(1);
      expect(p.benches.length).toBeLessThanOrEqual(2);
      if (p.benches.length === 2) both++;
      expect(new Set(p.benches.map((b) => b.side)).size).toBe(p.benches.length);
      for (const b of p.benches) {
        const [a, c] = local(p, b.s, b.f);
        expect(Math.sign(a), "on its own side").toBe(b.side);
        expect(Math.abs(c), "not toward an end").toBeLessThan(0.01);
        expect(Math.abs(a) - p.width / 2 - 0.14, "its edge clear of the top's").toBeGreaterThan(0.05);
        if (b.pose === 0 || b.pose === 3) {
          // Square to the table: the facing is along `s`, the near edge 10 to 20 cm from the table's.
          expect(Math.abs(b.df)).toBe(0);
          const gap = Math.abs(a) - p.width / 2 - 0.14;
          expect(gap).toBeGreaterThanOrEqual(0.0999);
          expect(gap).toBeLessThanOrEqual(0.2001);
          tucked++;
        }
      }
      for (const it of p.items) expect(onTop(p, it.s, it.f), `a thing is on the top`).toBe(true);
      for (let a = 0; a < p.items.length; a++) {
        for (let b = a + 1; b < p.items.length; b++) {
          const x = p.items[a] as TablePlan["items"][number];
          const y = p.items[b] as TablePlan["items"][number];
          const d = Math.hypot(x.s - y.s, x.f - y.f);
          expect(d, `thing ${x.kind} and ${y.kind} too close (${d.toFixed(3)} m)`).toBeGreaterThanOrEqual((radius[x.kind] as number) + (radius[y.kind] as number) - 0.04);
        }
      }
    }
    expect(both / FOUND.length).toBeGreaterThan(0.6);
    expect(both).toBeLessThan(FOUND.length);
    expect(tucked).toBeGreaterThan(50);
  });

  it("has 2 to 8 places, a plate, a mug and a spoon at each, opposite pairs first, and one lamp on the table near its middle", () => {
    const counts = new Set<number>();
    for (const { plan: p } of FOUND) {
      const places = p.items.filter((q) => q.kind === ITEM_PLATE);
      counts.add(places.length);
      expect(places.length).toBeGreaterThanOrEqual(2);
      expect(places.length).toBeLessThanOrEqual(8);
      for (let k = 0; k < places.length; k++) for (const kind of [ITEM_PLATE, ITEM_MUG, ITEM_SPOON]) expect(p.items.filter((q) => q.kind === kind && q.seat === k).length).toBe(1);
      if (p.benches.length === 2) {
        // Places come in opposite pairs (the same place along the table) before any stands alone: all but at most the last of an odd count.
        for (let k = 0; k + 1 < places.length; k += 2) expect((places[k] as TablePlan["items"][number]).f).toBeCloseTo((places[k + 1] as TablePlan["items"][number]).f, 9);
      }
      const lamps = p.items.filter((q) => q.kind === ITEM_LAMP);
      expect(lamps.length).toBe(1);
      const lamp = lamps[0] as TablePlan["items"][number];
      expect(onTop(p, lamp.s, lamp.f)).toBe(true);
      expect(p.lamp).toEqual({ s: lamp.s, f: lamp.f });
      expect(Math.abs(lamp.f - p.f)).toBeLessThan(0.5);
      expect(Math.abs(lamp.s - p.s)).toBeLessThan(0.1);
    }
    expect(counts.size).toBeGreaterThanOrEqual(5);
    for (const kind of [ITEM_POT, ITEM_BOWL, ITEM_LOAF, ITEM_JUG, ITEM_CLOTH]) expect(FOUND.some((f) => f.plan.items.some((q) => q.kind === kind)), `kind ${kind} occurs`).toBe(true);
  });

  it("shows all three states and all three lengths, each state with what makes it, and a bench or a log standing off by hash", () => {
    expect(new Set(FOUND.map((f) => f.plan.state)).size).toBe(3);
    expect(new Set(FOUND.map((f) => f.plan.length))).toEqual(new Set([1.8, 2.4, 3.0]));
    expect(new Set(FOUND.map((f) => f.plan.cloth)).size).toBe(3);
    let pushed = 0;
    let lying = 0;
    for (const { plan: p } of FOUND) {
      const sideMugs = p.items.filter((q) => q.kind === ITEM_MUG && q.state === 1);
      const poses = p.benches.map((b) => b.pose);
      if (p.state === 1) {
        expect(poses.filter((q) => q === 1 || q === 2).length, "an interrupted table has a bench pushed back or over").toBe(1);
        expect(sideMugs.length, "and one mug on its side").toBe(1);
        expect(p.cloth, "under a cloth").toBe(2);
        expect(p.drag, "dragged at a corner").toBeGreaterThanOrEqual(0);
        pushed += poses.filter((q) => q === 1).length;
        lying += poses.filter((q) => q === 2).length;
      } else {
        expect(sideMugs.length).toBe(0);
        expect(p.drag).toBe(-1);
        expect(poses.filter((q) => q === 1 || q === 2).length).toBe(0);
        expect(poses.filter((q) => q === 3).length, "an old table has a bench collapsed at an end").toBe(p.state === 2 ? 1 : 0);
        for (const b of p.benches) expect(b.pose === 3 ? Math.abs(b.drop) === 1 : b.drop === 0).toBe(true);
      }
      if (p.loose !== null) {
        const out = Math.abs(local(p, p.loose.s, p.loose.f)[0]) - p.width / 2;
        expect(out).toBeGreaterThan(1.9);
        expect(out).toBeLessThan(3.1);
        const [a, c] = local(p, p.loose.s, p.loose.f);
        expect(p.loose.ds * a + p.loose.df * c, "facing the trees, away from the table").toBeGreaterThan(0);
      }
    }
    expect(pushed).toBeGreaterThan(0);
    expect(lying).toBeGreaterThan(0);
    expect(FOUND.some((f) => f.plan.loose?.kind === 0), "a short bench stands off").toBe(true);
    expect(FOUND.some((f) => f.plan.loose?.kind === 1), "a log round stands off").toBe(true);
  });

  it("keeps a pushed-back bench at an angle the rules allow (the triple 5, 12, 13) and clear of the top by 10 cm", () => {
    let n = 0;
    for (const { plan: p } of FOUND) {
      for (const b of p.benches.filter((q) => q.pose === 1)) {
        n++;
        expect(Math.abs(Math.abs(b.df) - 5 / 13)).toBeLessThan(1e-12);
        expect(Math.abs(Math.abs(b.ds) - 12 / 13)).toBeLessThan(1e-12);
        // Its four corners, in the table's frame: none inside the top's rectangle grown by 10 cm less the centimetre of rounding.
        const ax = b.df;
        for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
          const cs = b.s - p.s + ax * u * (b.length / 2) + b.ds * v * 0.14;
          expect(Math.abs(cs) - p.width / 2, "a corner of the bench is clear of the top").toBeGreaterThan(0.09);
        }
      }
    }
    expect(n).toBeGreaterThan(0);
  });
});
