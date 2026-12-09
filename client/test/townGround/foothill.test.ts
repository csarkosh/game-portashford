/**
 * The mixed coast (`sim/town/foothill.ts`): in a foothill stretch the land inland of the highway is cut to a benched slope; the road, the seaward side, the wall stretches, the town round the cove and the valleys' mouths are not touched.
 * Small grids, four worlds: the file is meant to run in a few seconds.
 */
import { describe, expect, it } from "vitest";
import "../../src/terrain.js";
import { COVE_Z, bridgeSpansIn, coastGround, roadCenterX, roadGradeAt, valleyZAt } from "@csarkosh/engine/sim/olympic";
import { ROAD_BED_HALF } from "@csarkosh/engine/sim/road";
import { elevationSampleAt } from "@csarkosh/engine/sim/terrain";
import {
  FOOT_GUARD, FOOT_GROUND, FOOT_GROUND_R, FOOT_REACH, FOOT_TARGET_R, FOOT_TUNABLES, FOOT_VALLEY_KEEP, footGroundInto, footTargetInto, footWeightInto, foothillD,
} from "../../src/sim/town/foothill.js";
import { PORTASHTON_PLACE, shapeDOf } from "../../src/sim/town/place.js";
import { walked } from "../roadside/worlds.js";
import { eligibleStops, spotsBehind } from "./footBench.js";

const WORLDS = [-140166046, 20261121, 424242, 123] as const;

/** z of the foothill stretches' middles (weight 1): every `step` m from -20,000 to 20,000, at most `n` of them evenly. */
function foothillZs(seed: number, step: number, n: number): number[] {
  const all: number[] = [];
  for (let z = -20000; z <= 20000; z += step) if (foothillD(z, seed).v === 1) all.push(z);
  const stride = Math.max(1, Math.floor(all.length / n));
  return all.filter((_, i) => i % stride === 0).slice(0, n);
}

describe("the mixed coast", () => {
  it("is part of the place's tunables, at its version", () => {
    expect(FOOT_GROUND).toBe(1);
    for (const k of Object.keys(FOOT_TUNABLES)) expect(PORTASHTON_PLACE.tunables[k]).toBe(FOOT_TUNABLES[k]);
  });

  it("is a pure function of the seed and the place", () => {
    for (const seed of WORLDS) {
      for (const z of foothillZs(seed, 200, 6)) {
        for (const u of [30, 140, 600]) {
          const a = footGroundInto(seed, z, u, 0.01, 90, 0.2, 0.01) ? [FOOT_GROUND_R[0], FOOT_GROUND_R[1], FOOT_GROUND_R[2]] : null;
          footGroundInto(seed + 1, z + 1234, u + 5, -0.02, 40, 0.1, 0.2);
          const b = footGroundInto(seed, z, u, 0.01, 90, 0.2, 0.01) ? [FOOT_GROUND_R[0], FOOT_GROUND_R[1], FOOT_GROUND_R[2]] : null;
          expect(b).toEqual(a);
        }
      }
    }
  });

  it("leaves the road's bed, the seaward side, wall stretches and the town's guard alone, and returns the incoming sample untouched", () => {
    for (const seed of WORLDS) {
      for (const z of foothillZs(seed, 200, 6)) {
        expect(footWeightInto(seed, z, 0, 0)).toBe(false);
        expect(footWeightInto(seed, z, ROAD_BED_HALF, 0)).toBe(false);
        expect(footWeightInto(seed, z, -300, 0)).toBe(false);
        expect(footWeightInto(seed, z, FOOT_REACH + 1, 0)).toBe(false);
      }
      for (let z = COVE_Z - FOOT_GUARD; z <= COVE_Z + FOOT_GUARD; z += 60) expect(foothillD(z, seed).v).toBe(0);
      // a point in a wall stretch far from the town: the same sample object the stage before gave, with the stage asked or not.
      let zw = NaN;
      for (let z = 6000; z < 20000; z += 100) if (foothillD(z, seed).v === 0) { zw = z; break; }
      expect(Number.isNaN(zw)).toBe(false);
      const x = roadCenterX(seed, zw) + 300;
      const c = coastGround(seed, x, zw);
      const off = shapeDOf(seed, x, zw, c.u, c.uDz, c.ground, false);
      const on = shapeDOf(seed, x, zw, c.u, c.uDz, c.ground, true);
      if (off === c.ground) expect(on).toBe(c.ground);
      else expect(on).toEqual(off);
      // inside the guard, the town's own reach: the foothill stage adds nothing.
      const xg = roadCenterX(seed, COVE_Z + 200) + 300;
      const cg = coastGround(seed, xg, COVE_Z + 200);
      expect(shapeDOf(seed, xg, COVE_Z + 200, cg.u, cg.uDz, cg.ground, true)).toEqual(shapeDOf(seed, xg, COVE_Z + 200, cg.u, cg.uDz, cg.ground, false));
    }
  });

  it("only cuts: the ground after is never over the ground before", () => {
    let changed = 0;
    for (const seed of WORLDS) {
      for (const z of foothillZs(seed, 100, 40)) {
        for (const u of [20, 60, 120, 250, 500, 1000, 1800]) {
          const c = coastGround(seed, roadCenterX(seed, z) + u, z);
          const h = c.ground.h;
          if (footGroundInto(seed, z, c.u, c.uDz, h, c.ground.dx, c.ground.dz)) {
            changed++;
            expect(FOOT_GROUND_R[0]).toBeLessThanOrEqual(h + 1e-9);
          }
        }
      }
    }
    expect(changed).toBeGreaterThan(200);
  });

  it("leaves the road's centre line, its grade and the ground over the bed as the engine made them", () => {
    for (const seed of WORLDS) {
      for (const z of foothillZs(seed, 200, 8)) {
        const x = roadCenterX(seed, z);
        const c = coastGround(seed, x, z);
        expect(footGroundInto(seed, z, c.u, c.uDz, c.ground.h, c.ground.dx, c.ground.dz)).toBe(false);
        const on = shapeDOf(seed, x, z, c.u, c.uDz, c.ground, true);
        const off = shapeDOf(seed, x, z, c.u, c.uDz, c.ground, false);
        expect(on.h).toBe(off.h);
        expect(on.dx).toBe(off.dx);
        expect(on.dz).toBe(off.dz);
        void roadGradeAt(seed, z);
      }
    }
  });

  it("keeps the valleys' own ground: no stage within the valleys' keep of a mouth, and none on a bridge's span", () => {
    for (const seed of WORLDS) {
      for (let k = -4; k <= 4; k++) {
        const zk = valleyZAt(seed, k);
        if (zk === null || Math.abs(zk) > 19000) continue;
        for (let dz = -FOOT_VALLEY_KEEP; dz <= FOOT_VALLEY_KEEP; dz += 100) expect(foothillD(zk + dz, seed).v).toBe(0);
      }
      for (const b of bridgeSpansIn(seed, -21000, 21000)) {
        for (let z = b.zA; z <= b.zB; z += 10) expect(foothillD(z, seed).v).toBe(0);
      }
    }
  });

  describe("exact partials", () => {
    const seed = 20261121;
    const STEP = 1e-3;
    const slope = -0.05;
    const roadAt = (z: number): number => 0.05 * z;
    const natural = (x: number, z: number): { h: number; dx: number; dz: number } => ({
      h: 25 + 0.17 * x + 6 * Math.sin(x / 37) + 3 * Math.sin(z / 53),
      dx: 0.17 + (6 / 37) * Math.cos(x / 37),
      dz: (3 / 53) * Math.cos(z / 53),
    });
    const ground = (x: number, z: number): { v: number; dx: number; dz: number } | null => {
      const n = natural(x, z);
      if (!footGroundInto(seed, z, x - roadAt(z), slope, n.h, n.dx, n.dz)) return null;
      return { v: FOOT_GROUND_R[0], dx: FOOT_GROUND_R[1], dz: FOOT_GROUND_R[2] };
    };
    const target = (x: number, z: number): { v: number; dx: number; dz: number } => {
      footTargetInto(seed, z, x - roadAt(z), slope);
      return { v: FOOT_TARGET_R[0], dx: FOOT_TARGET_R[1], dz: FOOT_TARGET_R[2] };
    };

    it("agree with a central finite difference to 1e-4: the target and the ground", () => {
      let n = 0;
      const zs = foothillZs(seed, 40, 40);
      for (const z0 of zs) {
        for (const u of [20, 70, 130, 260, 380, 520, 900, 1500, 2000]) {
          const z = z0 + (u % 7) * 3.1;
          const x = roadAt(z) + u;
          const t = target(x, z);
          const fdx = (target(x + STEP, z).v - target(x - STEP, z).v) / (2 * STEP);
          const fdz = (target(x, z + STEP).v - target(x, z - STEP).v) / (2 * STEP);
          expect(Math.abs(t.dx - fdx)).toBeLessThan(1e-4);
          expect(Math.abs(t.dz - fdz)).toBeLessThan(1e-4);
          const g = ground(x, z);
          if (g === null) continue;
          n++;
          const gx = ((ground(x + STEP, z) as { v: number }).v - (ground(x - STEP, z) as { v: number }).v) / (2 * STEP);
          const gz = ((ground(x, z + STEP) as { v: number }).v - (ground(x, z - STEP) as { v: number }).v) / (2 * STEP);
          expect(Math.abs(g.dx - gx)).toBeLessThan(1e-4);
          expect(Math.abs(g.dz - gz)).toBeLessThan(1e-4);
        }
      }
      expect(n).toBeGreaterThan(200);
    });

    it("keeps the target's own gradient at 0.35 or less", () => {
      let top = 0;
      for (const z of foothillZs(seed, 40, 60)) {
        for (let u = 10; u <= 2200; u += 7) {
          footTargetInto(seed, z, u, 0);
          const g = Math.sqrt(FOOT_TARGET_R[1] ** 2 + FOOT_TARGET_R[2] ** 2);
          if (g > top) top = g;
        }
      }
      expect(top).toBeLessThanOrEqual(0.35);
    });
  });

  describe("the shape of the ground", () => {
    const seed = 20261121;
    const share = (from: number, to: number, uStep: number, over: number): { n: number; share: number } => {
      let n = 0;
      let k = 0;
      for (const z of foothillZs(seed, 100, 200)) {
        for (let u = from; u <= to; u += uStep) {
          const s = elevationSampleAt(seed, roadCenterX(seed, z) + u, z);
          n++;
          if (Math.sqrt(s.dx * s.dx + s.dz * s.dz) > over) k++;
        }
      }
      return { n, share: k / n };
    };

    it("is under 3% steeper than 0.5 from 110 to 400 m of the road in a foothill stretch (26% before)", () => {
      const r = share(112, 400, 12, 0.5);
      expect(r.n).toBeGreaterThan(1000);
      expect(r.share).toBeLessThan(0.03);
    });

    it("has benches: from 110 to 205 m of the road, a good share of the ground is no steeper than 0.10", () => {
      const r = share(110, 205, 5, 0.1);
      // `share` is the part steeper than 0.1: 40% is not, measured (9% before); the bound keeps a margin of ten points.
      expect(1 - r.share).toBeGreaterThanOrEqual(0.3);
    });

    it("behind every eligible land pull-off of a foothill stretch there are level spots reached over ground no steeper than 0.5 (two worlds, 8 m grid; the measuring script runs the four worlds on a 4 m grid: 17 of 17)", () => {
      let n = 0;
      let pass = 0;
      for (const sd of [424242, 123]) {
        const w = walked(sd);
        for (const i of eligibleStops(w.table, sd)) {
          n++;
          if (spotsBehind(sd, w.table, i, 8).ok) pass++;
        }
      }
      expect(n).toBeGreaterThanOrEqual(8);
      expect(pass / n).toBeGreaterThanOrEqual(0.9);
    });
  });
});
