/**
 * The adit's plan (`sim/forest/mine.ts`): a pure function of the cell. The sill is the highest ground under the dump's top and the collar's floor, so that the land never stands over them; the dump is a flat top 3.6 m wide
 * widening to 5 m, 9 to 16 m long, its skirt's rays ending where the side (3 down for 4 out) meets the land; the track, the car, the closure, the things and the lagging are as built; the variants differ; and the portal (the closure's
 * centre, the facing and the opening) is kept for a later stage that opens the mine.
 */
import "../../src/terrain.js";
import { elevationSampleAt } from "@csarkosh/engine/sim/terrain";
import { describe, expect, it } from "vitest";
import { CLOSURE_F, OUTER_F, DUMP_HALF0, DUMP_HALF1, DUMP_LEN_MIN, DUMP_LENS, DUMP_SLOPE, GAUGE, OPEN_H, OPEN_W, RAY_MOST, SKIRT_N, TIE_PITCH, dumpHalf, minePlan, mineWorld, type MinePlan } from "../../src/sim/forest/mine.js";
import { FACINGS } from "../../src/sim/forest/kinds.js";
import { MINE_SITE_H, MINE_SITE_X, MINE_SITE_Z, mineSite } from "../../src/sim/forest/mineSite.js";
import { manyMines } from "./mines.js";

const MINES = manyMines();
const h = (p: MinePlan, s: number, f: number): number => {
  const w = mineWorld(p, s, f, 0);
  return elevationSampleAt(p.seed, w[0], w[2]).h;
};

describe("the adit's plan", () => {
  it("picks mines of every variant, both closures, a car on the rails and one tipped, and a spur among them", () => {
    expect(MINES.length).toBeGreaterThanOrEqual(24);
    expect(new Set(MINES.map((m) => m.plan.variant)).size).toBe(4);
    expect(new Set(MINES.map((m) => m.plan.closure)).size).toBe(2);
    expect(new Set(MINES.map((m) => m.plan.car.mode)).size).toBe(2);
    expect(MINES.some((m) => m.plan.spur !== 0)).toBe(true);
    expect(MINES.some((m) => m.plan.lean !== 0)).toBe(true);
    expect(MINES.some((m) => m.plan.crib !== 0)).toBe(true);
  });

  it("is the same twice, and null where no mine stands", () => {
    for (const m of MINES.slice(0, 6)) expect(minePlan(m.seed, m.i, m.j)).toEqual(m.plan);
    expect(minePlan(MINES[0]?.seed as number, -1, 0)).toBeNull();
  });

  it("keeps the closure's centre (the portal's sill point), the facing and the opening's size for a later stage that opens the mine", () => {
    expect(OPEN_W).toBe(1.4);
    expect(OPEN_H).toBe(1.9);
    for (const m of MINES) {
      const p = m.plan;
      expect(p.portal.x).toBeCloseTo(p.x + p.fx * CLOSURE_F, 9);
      expect(p.portal.z).toBeCloseTo(p.z + p.fz * CLOSURE_F, 9);
      expect([p.portal.y, p.portal.fx, p.portal.fz, p.portal.w, p.portal.h]).toEqual([p.sill, p.fx, p.fz, OPEN_W, OPEN_H]);
      expect(FACINGS.some((f) => f[0] / f[2] === p.fx && f[1] / f[2] === p.fz)).toBe(true);
      const s = mineSite(m.seed, m.i, m.j);
      expect(p.x).toBe(MINE_SITE_X[s]);
      expect(p.z).toBe(MINE_SITE_Z[s]);
    }
  });

  it("puts the sill 5 cm over the highest ground under the dump's top and the collar's floor: the land is never over it, on a 0.25 m grid (the plan's own and one half a step off)", () => {
    for (const m of MINES) {
      const p = m.plan;
      const label = `${m.seed},${m.i},${m.j}`;
      const ground = MINE_SITE_H[mineSite(m.seed, m.i, m.j)] as number;
      expect(p.sill, label).toBeGreaterThanOrEqual(ground + 0.05 - 1e-9);
      expect(p.sill - ground, `${label}: not far over P`).toBeLessThan(1.5);
      let hiOwn = -Infinity;
      let hiOff = -Infinity;
      for (let f = 0; f <= p.len + 1e-9; f += 0.25) {
        const half = dumpHalf(p.len, f);
        for (let s = -half; s <= half + 1e-9; s += 0.25) hiOwn = Math.max(hiOwn, h(p, s, f));
        for (let s = -half + 0.125; s <= half; s += 0.25) hiOff = Math.max(hiOff, h(p, s, f + 0.125 > p.len ? f : f + 0.125));
      }
      expect(hiOwn, `${label}: the land on the plan's own grid`).toBeLessThanOrEqual(p.sill - 0.05 + 1e-9);
      expect(hiOff, `${label}: the land half a step off`).toBeLessThanOrEqual(p.sill);
      // The collar's floor (the opening's width, from the old face to the first set) and the track's strip are inside the top.
      for (let f = 0; f <= OUTER_F + 0.1; f += 0.25) for (let s = -0.75; s <= 0.75; s += 0.25) expect(h(p, s, f), `${label}: the collar's floor`).toBeLessThanOrEqual(p.sill);
    }
  }, 600_000);

  it("has a dump 3.6 m wide at the portal widening to 5 m, 9 to 16 m long (by variant, shorter where the ground falls away), its skirt's rays ending where the side (3 down for 4 out) meets the land", () => {
    expect(DUMP_HALF0 * 2).toBeCloseTo(3.6, 9);
    expect(DUMP_HALF1 * 2).toBe(5);
    expect(DUMP_SLOPE).toBe(0.75);
    expect(Math.min(...DUMP_LENS)).toBe(9);
    expect(Math.max(...DUMP_LENS)).toBe(16);
    expect(new Set(MINES.map((m) => m.plan.len)).size, "the length differs between mines").toBeGreaterThan(3);
    for (const m of MINES) {
      const p = m.plan;
      expect(p.len).toBeGreaterThanOrEqual(DUMP_LEN_MIN);
      expect(p.len).toBeLessThanOrEqual(DUMP_LENS[p.variant] as number);
      expect(dumpHalf(p.len, p.len)).toBeCloseTo(DUMP_HALF1, 9);
      const sk = p.skirt;
      expect(sk.s.length).toBe(SKIRT_N);
      for (let k = 0; k < SKIRT_N; k++) {
        const d = sk.d[k] as number;
        const s = sk.s[k] as number;
        const f = sk.f[k] as number;
        const ns = sk.ns[k] as number;
        const nf = sk.nf[k] as number;
        expect(Math.hypot(ns, nf), "a unit direction").toBeCloseTo(1, 3);
        if (d === 0) {
          // No height: the land is at or over the top at the edge.
          expect(h(p, s, f), `${m.seed},${m.i},${m.j} ray ${k}`).toBeGreaterThanOrEqual(p.sill - 1e-9);
          continue;
        }
        if (d >= RAY_MOST - 1e-9) continue;
        // The foot: the land there is at or over the side's line, and half way out it was still under it.
        expect(h(p, s + ns * d, f + nf * d), `ray ${k}: the foot`).toBeGreaterThanOrEqual(p.sill - DUMP_SLOPE * d - 1e-6);
        expect(sk.g[k] as number).toBeCloseTo(h(p, s + ns * d, f + nf * d), 9);
        expect(h(p, s + ns * (d - 0.26), f + nf * (d - 0.26)), `ray ${k}: just short of the foot`).toBeLessThan(p.sill - DUMP_SLOPE * (d - 0.26) + 1e-6);
      }
    }
  }, 300_000);

  it("has a track of 18 inch gauge on ties every 0.6 m from the collar to the lip, a few skewed or sunk, and a car on the rails clear of the lip or tipped on the slope", () => {
    expect(GAUGE).toBe(0.46);
    expect(TIE_PITCH).toBe(0.6);
    let skewed = 0;
    let sunk = 0;
    for (const m of MINES) {
      const p = m.plan;
      expect(p.ties.length).toBeGreaterThan(10);
      p.ties.forEach((t, k) => {
        expect(t.f).toBeCloseTo(0.25 + 0.6 * k, 9);
        expect(t.f).toBeLessThan(p.len);
        if (t.skew !== 0) skewed++;
        if (t.sunk > 0) sunk++;
      });
      if (p.car.mode === 1) {
        expect(p.car.f + 0.55).toBeLessThan(p.len - 0.3);
        expect(p.car.f - 0.55).toBeGreaterThan(OUTER_F + 0.1);
      } else {
        expect(Math.abs(p.car.s)).toBeGreaterThan(dumpHalf(p.len, p.car.f));
        expect(p.car.f).toBeGreaterThan(2);
        expect(p.car.f).toBeLessThan(p.len);
      }
      if (p.spur !== 0) {
        expect(p.spurF).toBeGreaterThan(3);
        expect(p.spurF + 2.2).toBeLessThan(p.len - 0.5);
      }
    }
    expect(skewed).toBeGreaterThan(5);
    expect(sunk).toBeGreaterThan(3);
  });

  it("has a barricade of 4 to 6 uneven planks with gaps of 5 to 15 cm, one fallen, and the gate's closure the other way", () => {
    for (const m of MINES) {
      const b = m.plan.boards;
      expect(b.length).toBeGreaterThanOrEqual(4);
      expect(b.length).toBeLessThanOrEqual(6);
      expect(b.filter((q) => q.fallen).length).toBe(1);
      const heights = b.map((q) => q.h);
      for (let k = 0; k + 1 < b.length; k++) {
        const a = b[k] as (typeof b)[number];
        const c = b[k + 1] as (typeof b)[number];
        const gap = c.y - c.h / 2 - (a.y + a.h / 2);
        expect(gap).toBeGreaterThanOrEqual(0.05 - 1e-9);
        expect(gap).toBeLessThanOrEqual(0.15 + 1e-9);
      }
      expect(Math.max(...heights) - Math.min(...heights), "uneven").toBeGreaterThan(0.02);
      expect((b[b.length - 1] as (typeof b)[number]).y + (b[b.length - 1] as (typeof b)[number]).h / 2).toBeCloseTo(OPEN_H, 9);
    }
    expect(new Set(MINES.map((m) => m.plan.boards.length)).size).toBeGreaterThan(1);
  });

  it("keeps the things on the dump's top inside it, clear of the track, and no two overlapping", () => {
    for (const m of MINES) {
      const p = m.plan;
      for (const t of p.things) {
        expect(t.f - t.hf, `${m.seed},${m.i},${m.j}: kind ${t.kind}: beyond the collar`).toBeGreaterThanOrEqual(OUTER_F + 0.1);
        expect(t.f + t.hf).toBeLessThanOrEqual(p.len);
        expect(Math.abs(t.s) + t.hs).toBeLessThanOrEqual(dumpHalf(p.len, t.f - t.hf));
        expect(Math.abs(t.s) - t.hs, "clear of the ties").toBeGreaterThan(0.5);
      }
      for (let a = 0; a < p.things.length; a++) for (let b = a + 1; b < p.things.length; b++) {
        const A = p.things[a] as (typeof p.things)[number];
        const B = p.things[b] as (typeof p.things)[number];
        expect(Math.abs(A.s - B.s) >= A.hs + B.hs - 1e-9 || Math.abs(A.f - B.f) >= A.hf + B.hf - 1e-9, `${m.seed},${m.i},${m.j}: kinds ${A.kind} and ${B.kind} overlap`).toBe(true);
      }
    }
  });

  it("differs between mines: the variants' lengths, closures, cars, lagging and things", () => {
    const keys = new Set(MINES.map((m) => `${m.plan.variant}/${m.plan.closure}/${m.plan.car.mode}/${m.plan.thingMask}/${m.plan.lagMissing}/${m.plan.len}`));
    expect(keys.size).toBeGreaterThan(14);
    expect(new Set(MINES.map((m) => m.plan.lagMissing)).size).toBeGreaterThan(8);
  });

  it("sits on a bank that stands over the portal: 3 m back at least 2.4 m, 6 m back 4.4 to 9 m, a face either side, and the ground falling 1.5 to 9 m over the 10 m in front", () => {
    for (const m of MINES) {
      const p = m.plan;
      const g = h(p, 0, 0);
      expect(h(p, 0, -3) - g, `${m.seed},${m.i},${m.j}`).toBeGreaterThanOrEqual(2.4);
      expect(h(p, 0, -6) - g).toBeGreaterThanOrEqual(4.4);
      expect(h(p, 0, -6) - g).toBeLessThanOrEqual(9);
      expect(h(p, -2.5, -3) - g).toBeGreaterThanOrEqual(1.6);
      expect(h(p, 2.5, -3) - g).toBeGreaterThanOrEqual(1.6);
      expect(h(p, 0, 10) - g).toBeLessThanOrEqual(-1.5);
      expect(h(p, 0, 10) - g).toBeGreaterThanOrEqual(-9);
    }
  });
});
