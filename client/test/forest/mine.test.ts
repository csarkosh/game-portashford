/**
 * The mine's plan (`sim/forest/mine.ts`): a pure function of the cell. The apron is level at the sill's height and 3.4 by 4.8 m, its outer end stands on piers down to the ground, a way onto it meets the land at grade, the rails run
 * from the boards to the buffer, the things lie inside the apron's bounds, 5 to 8 boards with gaps of 2 to 9 cm cover the opening (one may hang by an end), the variants differ, and the portal (sill point, facing, opening) is kept for a
 * later stage that opens the mine.
 */
import "../../src/terrain.js";
import { elevationSampleAt } from "@csarkosh/engine/sim/terrain";
import { describe, expect, it } from "vitest";
import { APRON_L, APRON_W, BUFFER_F, JAMB_HALF, OPEN_H, OPEN_W, RAMP_GRADE, STEPS_MOST, STEP_RISE, WING_DF, WING_DS, WING_LEN, WING_STEPS, minePlan, mineWorld, type MinePlan } from "../../src/sim/forest/mine.js";
import { MINE_SITE_H, MINE_SITE_X, MINE_SITE_Z, mineSite } from "../../src/sim/forest/mineSite.js";
import { FACINGS } from "../../src/sim/forest/kinds.js";
import { manyMines } from "./mines.js";

const MINES = manyMines();
const h = (p: MinePlan, s: number, f: number): number => {
  const w = mineWorld(p, s, f, 0);
  return elevationSampleAt(p.seed, w[0], w[2]).h;
};

describe("the mine's plan", () => {
  it("picks mines of every variant, with a flight of steps, a tipped cart and a cart on the rails among them", () => {
    expect(MINES.length).toBeGreaterThanOrEqual(24);
    expect(new Set(MINES.map((m) => m.plan.variant)).size).toBe(4);
    expect(MINES.some((m) => m.plan.steps !== null)).toBe(true);
    expect(MINES.some((m) => m.plan.cart.mode === 2)).toBe(true);
    expect(MINES.some((m) => m.plan.cart.mode === 1)).toBe(true);
    expect(MINES.some((m) => m.plan.boards.some((b) => b.hang !== 0))).toBe(true);
  });

  it("is the same twice, and null where no mine stands", () => {
    for (const m of MINES.slice(0, 6)) expect(minePlan(m.seed, m.i, m.j)).toEqual(m.plan);
    expect(minePlan(MINES[0]?.seed as number, -1, 0)).toBeNull();
  });

  it("keeps the sill point, the facing and the opening's size for a later stage that opens the mine", () => {
    for (const m of MINES) {
      const p = m.plan;
      const s = mineSite(m.seed, m.i, m.j);
      expect(p.portal).toEqual({ x: MINE_SITE_X[s], y: MINE_SITE_H[s], z: MINE_SITE_Z[s], fx: p.fx, fz: p.fz, w: OPEN_W, h: OPEN_H });
      expect(FACINGS.some((f) => f[0] / f[2] === p.fx && f[1] / f[2] === p.fz)).toBe(true);
      expect(Math.abs(p.sill - h(p, 0, 0))).toBeLessThan(1e-9);
      expect(OPEN_W).toBe(1.8);
      expect(OPEN_H).toBe(2.0);
    }
  });

  it("has an apron 3.4 by 4.8 m at the sill's height whose outer end stands on piers down to the ground", () => {
    expect(APRON_W).toBe(3.4);
    expect(APRON_L).toBe(4.8);
    for (const m of MINES) {
      const p = m.plan;
      // The ground under the outer end and each pier is the plan's, read at the apron's own points, and falls (the site's rule).
      expect(p.endGround[1]).toBeCloseTo(h(p, 0, APRON_L), 9);
      expect(p.endGround[0]).toBeCloseTo(h(p, -APRON_W / 2, APRON_L), 9);
      expect(p.endGround[2]).toBeCloseTo(h(p, APRON_W / 2, APRON_L), 9);
      expect(p.pierGround.length).toBe(2);
      for (const row of p.pierGround) expect(row.length).toBe(3);
      // The outer end is over the falling ground: the middle of its end is under the sill by at least what the site's front rule gives, less the grade between 4.8 and 5 m.
      expect(p.sill - p.endGround[1], `${m.seed},${m.i},${m.j}: the end over the ground`).toBeGreaterThan(0.3);
      expect(p.crib === false || p.sill - Math.min(...p.endGround) > 1.2, "cribbing only where the end stands over 1.2 m").toBe(true);
    }
  });

  it("has a way onto the apron: an earth ramp at each inner corner that is under the land by its reach, and a flight of steps only where the outer end stands over 0.8 m, short enough", () => {
    let ramps = 0;
    for (const m of MINES) {
      const p = m.plan;
      for (const r of p.ramps) {
        ramps++;
        expect(r.reach).toBeGreaterThanOrEqual(0);
        expect(r.reach).toBeLessThanOrEqual(5);
        const end = p.sill - RAMP_GRADE * r.reach;
        for (const f of [r.f0, (r.f0 + r.f1) / 2, r.f1]) expect(end, `${m.seed},${m.i},${m.j}: the ramp's end is under the land`).toBeLessThanOrEqual(h(p, r.side * (APRON_W / 2 + r.reach), f) + 1e-9);
      }
      if (p.steps !== null) {
        expect(p.sill - Math.min(...p.endGround)).toBeGreaterThan(0.8);
        expect(p.steps.count).toBeLessThanOrEqual(STEPS_MOST);
        expect(p.steps.rise).toBeLessThanOrEqual(STEP_RISE * 1.25 + 1e-9);
        expect(p.steps.f).toBeGreaterThan(3.4);
        expect(p.steps.f).toBeLessThan(4.2);
      }
    }
    expect(ramps).toBeGreaterThan(MINES.length);
  });

  it("has 5 to 8 boards across the opening, uneven, with gaps of 2 to 9 cm, whole inside the opening's height; at most one hangs by an end", () => {
    for (const m of MINES) {
      const b = m.plan.boards;
      expect(b.length).toBeGreaterThanOrEqual(5);
      expect(b.length).toBeLessThanOrEqual(8);
      expect(b.filter((q) => q.hang !== 0).length).toBeLessThanOrEqual(1);
      expect(b[0]?.y0).toBeCloseTo(0, 9);
      expect(b[b.length - 1]?.y1).toBeCloseTo(OPEN_H, 9);
      const heights = b.map((q) => q.y1 - q.y0);
      for (let k = 0; k + 1 < b.length; k++) {
        const gap = (b[k + 1] as (typeof b)[number]).y0 - (b[k] as (typeof b)[number]).y1;
        expect(gap, `${m.seed},${m.i},${m.j}: gap ${k}`).toBeGreaterThanOrEqual(0.02 - 1e-9);
        expect(gap).toBeLessThanOrEqual(0.09 + 1e-9);
      }
      expect(Math.max(...heights) - Math.min(...heights), "uneven").toBeGreaterThan(0.01);
      for (const q of b) {
        expect(q.s0).toBeLessThanOrEqual(-OPEN_W / 2);
        expect(q.s1).toBeGreaterThanOrEqual(OPEN_W / 2);
      }
    }
    expect(new Set(MINES.map((m) => m.plan.boards.length)).size, "the number of boards differs between mines").toBeGreaterThan(2);
  });

  it("keeps the things on the apron inside its bounds and clear of the rails, the cart on its rails short of the buffer, and a tipped cart off the end", () => {
    for (const m of MINES) {
      const p = m.plan;
      for (const t of p.things) {
        expect(t.s - t.hs, `${m.seed},${m.i},${m.j}: kind ${t.kind}`).toBeGreaterThanOrEqual(-APRON_W / 2);
        expect(t.s + t.hs).toBeLessThanOrEqual(APRON_W / 2);
        expect(t.f - t.hf).toBeGreaterThanOrEqual(0);
        expect(t.f + t.hf).toBeLessThanOrEqual(APRON_L);
        if (t.kind !== 2) expect(Math.abs(t.s) - t.hs, "clear of the rails").toBeGreaterThan(0.45);
      }
      // No two things overlap.
      for (let a = 0; a < p.things.length; a++) for (let b = a + 1; b < p.things.length; b++) {
        const A = p.things[a] as (typeof p.things)[number];
        const B = p.things[b] as (typeof p.things)[number];
        expect(Math.abs(A.s - B.s) >= A.hs + B.hs - 1e-9 || Math.abs(A.f - B.f) >= A.hf + B.hf - 1e-9, `${m.seed},${m.i},${m.j}: kinds ${A.kind} and ${B.kind} overlap`).toBe(true);
      }
      if (p.cart.mode === 1) {
        expect(p.cart.f - p.cart.hf).toBeGreaterThan(1);
        expect(p.cart.f + p.cart.hf).toBeLessThan(BUFFER_F);
      } else expect(p.cart.f - p.cart.hf, "past the apron's end").toBeGreaterThan(APRON_L);
    }
  });

  it("differs between mines: the variants' proportions and things, and the cells' hashes", () => {
    const keys = new Set(MINES.map((m) => `${m.plan.variant}/${m.plan.thingMask}/${m.plan.boards.length}/${m.plan.cart.mode}/${m.plan.steps === null ? 0 : m.plan.steps.side}`));
    expect(keys.size).toBeGreaterThan(8);
    const masks = new Set(MINES.map((m) => m.plan.thingMask));
    expect(masks.size).toBeGreaterThan(5);
    for (const v of [0, 1, 2, 3]) expect(MINES.some((m) => m.plan.variant === v)).toBe(true);
  });

  it("has wings that splay out and forward along a Pythagorean direction about 37 degrees off the face, 2.4 m long, their ground read along each line", () => {
    expect(WING_DS * WING_DS + WING_DF * WING_DF).toBeCloseTo(1, 12);
    expect(Math.atan2(WING_DF, WING_DS) * (180 / Math.PI)).toBeGreaterThan(30);
    expect(Math.atan2(WING_DF, WING_DS) * (180 / Math.PI)).toBeLessThan(40);
    expect(WING_LEN).toBe(2.4);
    for (const m of MINES) {
      const p = m.plan;
      const post = OPEN_W / 2 + 2 * (JAMB_HALF[p.variant] as number);
      expect(p.wingGround[0].length).toBe(WING_STEPS + 1);
      expect(p.wingGround[1].length).toBe(WING_STEPS + 1);
      for (const [k, sg] of [[0, -1], [1, 1]] as const) {
        for (let i = 0; i <= WING_STEPS; i++) {
          const t = (WING_LEN * i) / WING_STEPS;
          expect(p.wingGround[k][i], `${m.seed},${m.i},${m.j}: wing ${sg} station ${i}`).toBeCloseTo(h(p, sg * (post + WING_DS * t), WING_DF * t), 9);
        }
      }
    }
  });

  it("sits on a bank that stands over the portal: 3 m back at least 2.4 m, 6 m back 4.4 to 9 m, and a face (1.6 m) 2.5 m either side", () => {
    for (const m of MINES) {
      const p = m.plan;
      expect(h(p, 0, -3) - p.sill, `${m.seed},${m.i},${m.j}`).toBeGreaterThanOrEqual(2.4);
      expect(h(p, 0, -6) - p.sill).toBeGreaterThanOrEqual(4.4);
      expect(h(p, 0, -6) - p.sill).toBeLessThanOrEqual(9);
      expect(h(p, -2.5, -3) - p.sill).toBeGreaterThanOrEqual(1.6);
      expect(h(p, 2.5, -3) - p.sill).toBeGreaterThanOrEqual(1.6);
    }
  });
});
