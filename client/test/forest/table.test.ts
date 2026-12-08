/**
 * The table's plan (`sim/forest/table.ts`) over the first six worlds of `ALL_SEEDS`, cells i 0..15, j -16..15 (3,072 cells): it is a pure function of the world and the cell and is kept; of the cells that were camps 15 to 35 percent
 * are tables, and no cabin moved or changed (a digest of every cabin's plan, computed before the record turned any camp into a table, is pinned here); every chair and thing lies within 4 m of the table's middle and inside the
 * glade's clear radius; the chairs stand clear of the top and the things lie on it, clear of one another; all three states and all three lengths occur, each with what defines it; the lamp is on the table; every place is a whole number of
 * centimetres; every ground is the engine's.
 */
import "../../src/terrain.js";
import { elevationSampleAt } from "@csarkosh/engine/sim/terrain";
import { describe, expect, it } from "vitest";
import { cabinPlan } from "../../src/sim/forest/cabin.js";
import { campPlan } from "../../src/sim/forest/camp.js";
import { GLADE_RADIUS } from "../../src/sim/forest/tunables.js";
import { ITEM_BOWL, ITEM_CLOTH, ITEM_JUG, ITEM_LAMP, ITEM_LOAF, ITEM_MUG, ITEM_PLATE, ITEM_POT, ITEM_SPOON, PLANS_MOST, SPREAD_MOST, TABLE_HEIGHT, TABLE_REACH, makeTablePlan, tablePlan, tablePlansHeld, tableWorld, type TablePlan } from "../../src/sim/forest/table.js";
import { ALL_SEEDS } from "../town/estuaryZones.js";

const SEEDS = ALL_SEEDS.slice(0, 6);

/** The digest of all cabin plans over the first six worlds, cells i 0..15, j -16..15, as computed BEFORE `record.ts` turned any camp into a table (FNV-1a over each plan's JSON). */
export const CABIN_DIGEST = "2e3ce6f8";
export const CABIN_COUNT = 357;
/** How many cells were camps over the same cells before any became a table (tables and camps now add up to it). */
export const CAMP_COUNT_BEFORE = 317;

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

  it("leaves every cabin as it was: the same 357 plans, to the digest computed before the change", () => {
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

  it("has unit directions, whole centimetres, and the engine's ground under the legs, the chairs and the top's height", () => {
    for (const { plan: p } of FOUND) {
      expect(Math.abs(p.fx * p.fx + p.fz * p.fz - 1)).toBeLessThan(1e-12);
      expect(whole(p.s) && whole(p.f) && whole(p.length)).toBe(true);
      const hw = p.width / 2 - 0.06;
      const hl = p.length / 2 - 0.06;
      [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([a, b], k) => expect(p.ground[k]).toBe(ground(p, p.s + (a as number) * hw, p.f + (b as number) * hl)));
      expect(p.top).toBe(Math.max(...p.ground) + TABLE_HEIGHT);
      expect(p.rest).toBeGreaterThanOrEqual(p.top);
      for (const c of p.chairs) {
        expect(Math.abs(c.ds * c.ds + c.df * c.df - 1)).toBeLessThan(1e-12);
        expect(whole(c.s) && whole(c.f)).toBe(true);
        expect(c.ground).toBe(ground(p, c.s, c.f));
      }
      for (const it of p.items) {
        expect(Math.abs(it.ds * it.ds + it.df * it.df - 1)).toBeLessThan(1e-12);
        expect(whole(it.s) && whole(it.f)).toBe(true);
      }
    }
  });

  it("stands on level ground: the ground under the four legs and every chair differs by at most 0.25 m, or (where no place within 5 m does) the table is 1.8 m with at most four chairs", () => {
    let worst = 0;
    let worstFlat = 0;
    let short = 0;
    for (const { plan: p } of FOUND) {
      const g = [...p.ground, ...p.chairs.map((c) => c.ground)];
      const spread = Math.max(...g) - Math.min(...g);
      expect(p.spread).toBeCloseTo(spread, 12);
      worst = Math.max(worst, spread);
      if (spread <= SPREAD_MOST) worstFlat = Math.max(worstFlat, spread);
      else {
        short++;
        expect(p.length, "an unlevel table is the short one").toBe(1.8);
        expect(p.chairs.length).toBeLessThanOrEqual(4);
      }
      // Every chair's ground is within 0.25 m of the top's own standing (the highest leg), whatever else.
      for (const c of p.chairs) if (spread <= SPREAD_MOST) expect(c.ground).toBeGreaterThanOrEqual(p.top - TABLE_HEIGHT - SPREAD_MOST);
      // The middle is within 5 m of the glade's centre in each of its frame's axes (and so everything is inside the clear radius).
      expect(Math.abs(p.s)).toBeLessThanOrEqual(5);
      expect(Math.abs(p.f)).toBeLessThanOrEqual(5);
    }
    process.stderr.write(`table ground spread: worst ${worst.toFixed(3)} m (before the rule 0.970 m, 61 of 95 over 0.25 m); worst of the level ones ${worstFlat.toFixed(3)} m; ${short} shortened\n`);
    expect(worstFlat).toBeLessThanOrEqual(SPREAD_MOST);
    expect(short).toBeLessThan(FOUND.length / 4);
  });

  it("keeps every chair and thing within 4 m of the table's middle, and inside the glade's clear radius", () => {
    for (const { plan: p } of FOUND) {
      const mid = tableWorld(p, p.s, p.f);
      for (const q of [...p.chairs, ...p.items]) {
        const w = tableWorld(p, q.s, q.f);
        expect(Math.hypot(w[0] - mid[0], w[1] - mid[1])).toBeLessThan(TABLE_REACH);
        expect(Math.hypot(w[0] - p.x, w[1] - p.z) + 0.5).toBeLessThan(GLADE_RADIUS);
      }
    }
  });

  it("stands the chairs clear of the table's top (nothing overlaps its bar but what is laid on it), lays every thing on the top, and keeps things and chairs apart", () => {
    // A thing's footprint as a radius to the middle, generous for the long ones (a spoon, a loaf, a cloth).
    const radius: Record<number, number> = { [ITEM_PLATE]: 0.1, [ITEM_MUG]: 0.056, [ITEM_SPOON]: 0.06, [ITEM_POT]: 0.1, [ITEM_BOWL]: 0.105, [ITEM_LOAF]: 0.1, [ITEM_JUG]: 0.065, [ITEM_CLOTH]: 0.09, [ITEM_LAMP]: 0.065 };
    for (const { plan: p } of FOUND) {
      for (const c of p.chairs) expect(onTop(p, c.s, c.f), `a chair's middle is off the top`).toBe(false);
      for (const it of p.items) expect(onTop(p, it.s, it.f), `a thing is on the top`).toBe(true);
      for (let a = 0; a < p.items.length; a++) {
        for (let b = a + 1; b < p.items.length; b++) {
          const x = p.items[a] as TablePlan["items"][number];
          const y = p.items[b] as TablePlan["items"][number];
          const d = Math.hypot(x.s - y.s, x.f - y.f);
          // A mug and the plate and spoon of its own place sit by design a hand apart; every other pair keeps its footprints clear.
          expect(d, `thing ${x.kind} and ${y.kind} too close (${d.toFixed(3)} m)`).toBeGreaterThanOrEqual((radius[x.kind] as number) + (radius[y.kind] as number) - 0.04);
        }
      }
      for (let a = 0; a < p.chairs.length; a++) {
        for (let b = a + 1; b < p.chairs.length; b++) {
          const x = p.chairs[a] as TablePlan["chairs"][number];
          const y = p.chairs[b] as TablePlan["chairs"][number];
          expect(Math.hypot(x.s - y.s, x.f - y.f), `two chairs overlap`).toBeGreaterThanOrEqual(0.4);
        }
      }
    }
  });

  it("has two to eight chairs, a plate, a mug and a spoon at each chair's place, and one lamp on the table near its middle", () => {
    const counts = new Set<number>();
    for (const { plan: p } of FOUND) {
      counts.add(p.chairs.length);
      expect(p.chairs.length).toBeGreaterThanOrEqual(2);
      expect(p.chairs.length).toBeLessThanOrEqual(8);
      for (let k = 0; k < p.chairs.length; k++) {
        expect((p.chairs[k] as TablePlan["chairs"][number]).seat).toBe(k);
        for (const kind of [ITEM_PLATE, ITEM_MUG, ITEM_SPOON]) expect(p.items.filter((q) => q.kind === kind && q.seat === k).length).toBe(1);
      }
      const lamps = p.items.filter((q) => q.kind === ITEM_LAMP);
      expect(lamps.length).toBe(1);
      const lamp = lamps[0] as TablePlan["items"][number];
      expect(onTop(p, lamp.s, lamp.f)).toBe(true);
      expect(p.lamp).toEqual({ s: lamp.s, f: lamp.f });
      expect(Math.abs(lamp.f - p.f)).toBeLessThan(0.5);
      expect(Math.abs(lamp.s - p.s)).toBeLessThan(0.1);
    }
    expect(counts.size).toBe(7);
    // A few of the middle's things occur.
    for (const kind of [ITEM_POT, ITEM_BOWL, ITEM_LOAF, ITEM_JUG, ITEM_CLOTH]) expect(FOUND.some((f) => f.plan.items.some((q) => q.kind === kind)), `kind ${kind} occurs`).toBe(true);
  });

  it("shows all three states and all three lengths, each state with what makes it", () => {
    expect(new Set(FOUND.map((f) => f.plan.state)).size).toBe(3);
    expect(new Set(FOUND.map((f) => f.plan.length))).toEqual(new Set([1.8, 2.4, 3.0]));
    expect(new Set(FOUND.map((f) => f.plan.cloth)).size).toBe(3);
    for (const { plan: p } of FOUND) {
      const lying = p.chairs.filter((c) => c.pose === 1);
      const sideMugs = p.items.filter((q) => q.kind === ITEM_MUG && q.state === 1);
      const broken = p.chairs.filter((c) => c.broken);
      if (p.state === 1) {
        expect(lying.length, "an interrupted table has a chair over").toBe(1);
        expect(sideMugs.length, "and one mug on its side").toBe(1);
        expect(p.cloth, "under a cloth").toBe(2);
        expect(p.drag, "dragged at a corner").toBeGreaterThanOrEqual(0);
        expect(broken.length).toBe(0);
      } else {
        expect(sideMugs.length).toBe(0);
        expect(p.drag).toBe(-1);
        expect(lying.length).toBeLessThanOrEqual(1);
        if (p.state === 2) expect(broken.length, "an old table has a chair with a leg broken").toBe(1);
        else expect(broken.length).toBe(0);
      }
      expect(p.chairs.filter((c) => c.pose === 2).length).toBeLessThanOrEqual(1);
      // A chair standing off is two to three and a bit metres from the top's edge and turned away from it.
      for (const c of p.chairs.filter((q) => q.pose === 2)) {
        const [a, b] = local(p, c.s, c.f);
        const out = Math.max(Math.abs(a) - p.width / 2, Math.abs(b) - p.length / 2);
        expect(out).toBeGreaterThan(1.9);
        expect(out).toBeLessThan(3.1);
        expect(c.ds * a + c.df * b, "turned away").toBeGreaterThan(0);
      }
    }
    expect(FOUND.some((f) => f.plan.chairs.some((c) => c.pose === 1) && f.plan.state !== 1), "a chair on its back by hash on a table not interrupted").toBe(true);
    expect(FOUND.some((f) => f.plan.chairs.some((c) => c.pose === 2)), "a chair standing off").toBe(true);
  });

  it("places the settings at the chair's place whatever the chair has done, and tucks most chairs in or draws them back a little", () => {
    let atPlace = 0;
    let near = 0;
    for (const { plan: p } of FOUND) {
      for (const c of p.chairs) {
        if (c.pose !== 0) continue;
        atPlace++;
        const plate = p.items.find((q) => q.kind === ITEM_PLATE && q.seat === c.seat) as TablePlan["items"][number];
        // The chair is at its plate, back from the top's edge by at most 0.7 m.
        const [a, b] = local(p, c.s, c.f);
        const out = Math.max(Math.abs(a) - p.width / 2, Math.abs(b) - p.length / 2);
        expect(out).toBeGreaterThan(0.05);
        expect(out).toBeLessThan(0.7);
        expect(Math.hypot(c.s - plate.s, c.f - plate.f)).toBeLessThan(0.7);
        // And it faces the plate.
        expect((plate.s - c.s) * c.ds + (plate.f - c.f) * c.df).toBeGreaterThan(0);
        if (out < 0.5) near++;
      }
    }
    expect(near / atPlace).toBeGreaterThan(0.9);
  });
});
