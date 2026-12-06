/**
 * The tower's plan (`sim/forest/tower.ts`) over the first 16 towers found by scanning the project's worlds (tower cells ti 0..11, tj -6..5): null where no tower stands, frames exact, the base the highest of
 * 25 samples and every stored ground the engine's, the variants' rules (by the pure helper `towerDetails` as well, whatever the world holds), the same plan twice, and the ring within 8 m of the centre.
 */
import "../../src/terrain.js";
import { elevationSampleAt } from "@csarkosh/engine/sim/terrain";
import { describe, expect, it } from "vitest";
import { SITE_OK, SITE_X, SITE_Z, towerSite } from "../../src/sim/forest/towerSite.js";
import { DECK_HALF, LEGS, OUTER_POSTS, START_CENTRE, STAIR_W, towerDetails, towerPlan } from "../../src/sim/forest/tower.js";
import { sixteenTowers } from "./towers.js";

const SEED = 20261121;
const { found, scanned } = sixteenTowers();
const at = (p: { x: number; z: number; fx: number; fz: number }, a: number, b: number): [number, number] => [p.x + p.fx * a - p.fz * b, p.z + p.fz * a + p.fx * b];

describe("the tower's plan", () => {
  it("finds sixteen towers, and every variant among them", () => {
    process.stderr.write(`tower scan: ${scanned} cells scanned for 16 towers, variants ${[0, 1, 2, 3].map((v) => found.filter((t) => t.plan.variant === v).length).join("/")}\n`);
    expect(found.length).toBeGreaterThanOrEqual(16);
    expect(new Set(found.map((t) => t.plan.variant)).size).toBe(4);
  });

  it("is null where no tower stands in the tower cell and a plan on the site where one does", () => {
    let towers = 0;
    let none = 0;
    for (let i = 0; i < 12; i++) {
      for (let j = -6; j < 6; j++) {
        const slot = towerSite(SEED, i, j);
        const ok = SITE_OK[slot] === 1;
        const x = SITE_X[slot] as number;
        const z = SITE_Z[slot] as number;
        const p = towerPlan(SEED, i, j);
        expect(p === null).toBe(!ok);
        if (p !== null) {
          expect([p.x, p.z]).toEqual([x, z]);
          towers++;
        } else none++;
      }
    }
    expect(towers).toBeGreaterThan(0);
    expect(none).toBeGreaterThan(50);
  }, 120_000);

  it("has a unit front, a base that is the highest of the 25 samples, and every ground the engine's", () => {
    for (const { seed, plan: p } of found) {
      expect(Math.abs(p.fx * p.fx + p.fz * p.fz - 1)).toBeLessThan(1e-12);
      let high = -Infinity;
      for (let a = -4; a <= 4; a += 2) for (let b = -4; b <= 4; b += 2) {
        const [x, z] = at(p, a, b);
        high = Math.max(high, elevationSampleAt(seed, x, z).h);
      }
      expect(p.base).toBe(high);
      expect(p.ground.length).toBe(LEGS.length + OUTER_POSTS.length + 1);
      const pts = [...LEGS, ...OUTER_POSTS, START_CENTRE];
      pts.forEach(([a, b], k) => {
        const [x, z] = at(p, a, b);
        expect(p.ground[k], `ground ${k}`).toBe(elevationSampleAt(seed, x, z).h);
        expect(p.ground[k] as number).toBeLessThanOrEqual(p.base + 0.5);
      });
    }
  }, 120_000);

  it("has all four variants, with the rules of each", () => {
    for (const { plan: p } of found) {
      expect(p.doorSide).toBe(1);
      const d = towerDetails(p.variant, p.hash);
      expect([p.door, p.shutters, p.chair, p.inside, p.mast]).toEqual([d.door, d.shutters, d.chair, d.inside, d.mast]);
    }
  });

  it("follows the variant rules for any hash (towerDetails)", () => {
    for (let h = 0; h < 4096; h += 7) {
      const hash = Math.imul(h, 0x9e3779b1) >>> 2;
      const v0 = towerDetails(0, hash);
      expect([v0.door, ...v0.shutters, v0.chair?.tipped, v0.inside, v0.mast]).toEqual([0, 0, 0, 0, 0, false, null, true]);
      const v1 = towerDetails(1, hash);
      expect(v1.door).toBe(1);
      expect(v1.shutters.filter((s) => s === 2).length).toBe(1);
      expect(v1.shutters.filter((s) => s === 0).length).toBe(3);
      expect(v1.inside).toEqual({ tipped: true });
      expect(v1.chair).toBeNull();
      const v2 = towerDetails(2, hash);
      expect(v2.door).toBe(1);
      expect(v2.shutters.filter((s) => s === 1).length).toBe(3);
      expect(v2.shutters.filter((s) => s === 0).length).toBe(1);
      expect(v2.shutters[1], "never the door's side").toBe(1);
      expect(v2.inside).toEqual({ tipped: false });
      expect(v2.chair).toBeNull();
      expect(v2.mast).toBe(true);
      const v3 = towerDetails(3, hash);
      expect(v3.door).toBe(2);
      expect(v3.shutters).toEqual([1, 1, 1, 1]);
      expect(v3.chair?.tipped).toBe(true);
      expect(v3.inside).toBeNull();
      expect(v3.mast).toBe(false);
      for (const c of [v0.chair, v3.chair]) {
        expect(c!.side).toBeGreaterThanOrEqual(0);
        expect(c!.side).toBeLessThan(4);
        expect(Math.abs(c!.along)).toBeLessThanOrEqual(1.2);
        if (c!.side === 3) expect(c!.along, "clear of the top landing").toBeLessThan(1.5);
      }
    }
  });

  it("is the same plan twice, and its ring is within 8 m of the centre", () => {
    for (const { seed, i, j, plan: p } of found) {
      expect(towerPlan(seed, i, j)).toEqual(p);
      const far = (DECK_HALF + STAIR_W) * Math.SQRT2;
      expect(far).toBeLessThan(8);
      for (const [a, b] of OUTER_POSTS) expect(Math.hypot(a, b)).toBeLessThanOrEqual(8);
    }
  }, 120_000);
});
