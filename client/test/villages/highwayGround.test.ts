/**
 * A highway village's ground, mask and keep (`sim/villages/ground.ts`, `keep.ts`): the terrace within 2 cm of the highway's grade plane, level across and continuous; the back face's slope; the bed, the sea side, the railroad's bench and the land beyond the
 * blend unchanged to the bit; the partials exact (against finite differences of the stage alone); the mask shut where it is said to be; the engine's cliff bands kept off the face.
 */
import "../../src/terrain.js";
import { CLIFF_ROAD_NEAR } from "@csarkosh/engine/sim/cliffs";
import { roadCenterX, roadGradeAt } from "@csarkosh/engine/sim/olympic";
import { elevationSampleAt } from "@csarkosh/engine/sim/terrain";
import { describe, expect, it } from "vitest";
import { villageEnter, villageLeave } from "../../src/sim/villages/guard.js";
import { VG_PATH_BAND, VH_FLAT } from "../../src/sim/town/villageTuning.js";
import { VILLAGE_GROUND_R, villageFeatureMask, villageGroundInto } from "../../src/sim/villages/ground.js";
import { villageKeepD } from "../../src/sim/villages/keep.js";
import { B_HU, B_HV, B_UX, B_UZ, B_X, B_Z, BUILDING_STRIDE, PARK_STRIDE, PATH_STRIDE, highwayCentreAt, type Village } from "../../src/sim/villages/record.js";
import { fixtures } from "./highwayCensus.js";
import type { Rect } from "./geom.js";

const rectOf = (v: Village, i: number): Rect => {
  const o = i * BUILDING_STRIDE;
  return { cx: v.buildings[o + B_X] as number, cz: v.buildings[o + B_Z] as number, ux: v.buildings[o + B_UX] as number, uz: v.buildings[o + B_UZ] as number, hu: v.buildings[o + B_HU] as number, hv: v.buildings[o + B_HV] as number };
};
/** The ground with no village laid (the villages' hooks answer nothing while one is being made; the stops' are asked as ever). */
const bare = (seed: number, x: number, z: number): { h: number; dx: number; dz: number } => {
  villageEnter();
  try {
    const s = elevationSampleAt(seed, x, z);
    return { h: s.h, dx: s.dx, dz: s.dz };
  } finally {
    villageLeave();
  }
};

describe("the terrace", () => {
  it("is the highway's grade plane within 2 cm from the bed's edge to VH_FLAT (32) m inland over the whole length, level across", () => {
    for (const { seed, v } of fixtures()) {
      let worst = 0;
      let n = 0;
      for (let z = v.zA; z <= v.zB; z += 2.9) {
        const cx = roadCenterX(seed, z);
        const g = roadGradeAt(seed, z).h;
        for (let u = 5.6; u <= VH_FLAT; u += 0.7) {
          const h = elevationSampleAt(seed, cx + u, z).h;
          worst = Math.max(worst, Math.abs(h - g));
          n++;
        }
        // Level across: the same height at every u of one z.
        const a = elevationSampleAt(seed, cx + 7, z).h;
        const b = elevationSampleAt(seed, cx + VH_FLAT - 1, z).h;
        expect(Math.abs(a - b), `${v.name} z ${z}`).toBeLessThan(0.02);
      }
      expect(n).toBeGreaterThan(1000);
      expect(worst, `${v.name} worst departure from the plane`).toBeLessThan(0.02);
    }
  });

  it("is continuous over the terrace, its ends and its back face, and the back face's mean slope is within 1 / 1.1 (about 42 degrees), its steepest printed", () => {
    let steepest = 0;
    for (const { seed, v } of fixtures()) {
      for (let z = v.zA - v.weA - 6; z <= v.zB + v.weB + 6; z += 1.7) {
        const cx = roadCenterX(seed, z);
        let last = elevationSampleAt(seed, cx + 6, z).h;
        for (let u = 6.25; u <= VH_FLAT + v.wMax + 12; u += 0.25) {
          const s = elevationSampleAt(seed, cx + u, z);
          expect(Math.abs(s.h - last), `${v.name} z ${z} u ${u}`).toBeLessThan(0.25 * 3 + 0.05);
          steepest = Math.max(steepest, Math.hypot(s.dx, s.dz));
          last = s.h;
        }
      }
      // The mean slope of the face at the middle of the length: from the flat's edge to where the blend ends.
      for (let z = v.zA + 10; z <= v.zB - 10; z += 9) {
        const cx = roadCenterX(seed, z);
        const wz = v.hw[Math.floor(z) - v.hn0] as number;
        const rise = Math.abs(bare(seed, cx + VH_FLAT + wz, z).h - elevationSampleAt(seed, cx + VH_FLAT, z).h);
        expect(rise / wz, `${v.name} z ${z}`).toBeLessThanOrEqual(1 / 1.1 + 0.01);
      }
    }
    // The cubic ease is steepest at 1.5 x the mean: it is the face's own slope, over the land's.
    expect(steepest).toBeLessThan(1.9);
    console.log(`highway villages: steepest ground slope on a face or end ${steepest.toFixed(3)} (${Math.round((Math.atan(steepest) * 180) / Math.PI)} degrees)`);
  });

  it("leaves the bed, the sea side (the railroad's bench among it) and the land beyond the blend as they were, to the bit", () => {
    for (const { seed, v } of fixtures()) {
      let n = 0;
      for (let z = v.zA - v.weA - 30; z <= v.zB + v.weB + 30; z += 3.3) {
        const cx = roadCenterX(seed, z);
        // The bed and the sea side: u from -60 to the bed's edge.
        for (let u = -60; u <= 5.5; u += 1.9) {
          const a = elevationSampleAt(seed, cx + u, z);
          const b = bare(seed, cx + u, z);
          expect(a.h, `${v.name} z ${z} u ${u}`).toBe(b.h);
          expect(a.dx).toBe(b.dx);
          expect(a.dz).toBe(b.dz);
          n++;
        }
        // Beyond the blend (and the cliff keep's ramp, 20 m past it): the land.
        if (z > v.zA - v.weA - 25 && z < v.zB + v.weB + 25) {
          for (const u of [VH_FLAT + v.wMax + 22, VH_FLAT + v.wMax + 40]) {
            const a = elevationSampleAt(seed, cx + u, z);
            const b = bare(seed, cx + u, z);
            expect(a.h, `${v.name} z ${z} beyond (u ${u})`).toBe(b.h);
            n++;
          }
        }
      }
      // Along the highway past the ends.
      for (const z of [v.zA - v.weA - 3, v.zB + v.weB + 3, v.zA - 100, v.zB + 100]) {
        const cx = roadCenterX(seed, z);
        // (The cliff bands' keep, past 30 m, reaches 20 m beyond the ends: only the bands' own zero is held to the bit near them.)
        for (let u = 6; u <= (Math.abs(z - v.zA) > 60 && Math.abs(z - v.zB) > 60 ? 40 : 30); u += 2) expect(elevationSampleAt(seed, cx + u, z).h, `${v.name} z ${z - v.zA}/${z - v.zB} u ${u}`).toBe(bare(seed, cx + u, z).h);
      }
      expect(n).toBeGreaterThan(300);
    }
  });

  it("lays exact partials: the stage's height against central differences of itself, over a made-up staged ground, in the terrace, the face and the ends", () => {
    for (const { seed, v } of fixtures()) {
      const sh = (x: number, z: number): number => 40 + 0.31 * x - 0.17 * z + 3 * Math.sin(x / 9) * Math.cos(z / 7);
      const sx = (x: number, z: number): number => 0.31 + (3 / 9) * Math.cos(x / 9) * Math.cos(z / 7);
      const sz = (x: number, z: number): number => -0.17 - (3 / 7) * Math.sin(x / 9) * Math.sin(z / 7);
      const at = (x: number, z: number): boolean => villageGroundInto(seed, x, z, sh(x, z), sx(x, z), sz(x, z));
      let checked = 0;
      const e = 1e-4;
      for (let z = v.zA - v.weA + 0.3; z <= v.zB + v.weB; z += 4.7) {
        const cx = highwayCentreAt(v, z);
        for (let u = 6; u <= VH_FLAT + v.wMax; u += 1.3) {
          const x = cx + u;
          if (!at(x, z)) continue;
          const h = VILLAGE_GROUND_R[0] as number;
          const dx = VILLAGE_GROUND_R[1] as number;
          const dz = VILLAGE_GROUND_R[2] as number;
          if (!at(x + e, z)) continue;
          const hxp = VILLAGE_GROUND_R[0] as number;
          if (!at(x - e, z)) continue;
          const hxm = VILLAGE_GROUND_R[0] as number;
          if (!at(x, z + e)) continue;
          const hzp = VILLAGE_GROUND_R[0] as number;
          if (!at(x, z - e)) continue;
          const hzm = VILLAGE_GROUND_R[0] as number;
          // Skip the nodes of the table (a metre of z: the table is linear between them) and the ease's seams.
          if (Math.abs(z - Math.round(z)) < 1e-3 || Math.abs(u - VH_FLAT) < 1e-3) continue;
          expect((hxp - hxm) / (2 * e), `${v.name} x partial at u ${u} z ${z}`).toBeCloseTo(dx, 3);
          expect((hzp - hzm) / (2 * e), `${v.name} z partial at u ${u} z ${z}`).toBeCloseTo(dz, 3);
          expect(Number.isFinite(h)).toBe(true);
          checked++;
        }
      }
      expect(checked).toBeGreaterThan(300);
    }
  });
});

describe("the mask", () => {
  const mask = { tree: 1, clutter: 1, meadow: 1, bare: 0, loose: 1 };

  it("is shut over the lane, each footprint and 2 m round it, and each path; trees shut within 8 m of a building; and over the cut's face", () => {
    for (const { seed, v } of fixtures()) {
      for (let p = 0; p < v.parkingCount; p++) {
        const o = p * PARK_STRIDE;
        const m = villageFeatureMask(seed, v.parking[o + 1] as number, v.parking[o + 2] as number, mask);
        expect(m.clutter, `${v.name} lane ${p}`).toBe(0);
        expect(m.tree).toBe(0);
      }
      for (let i = 0; i < v.buildingCount; i++) {
        const r = rectOf(v, i);
        const inside = villageFeatureMask(seed, r.cx, r.cz, mask);
        expect(inside.clutter).toBe(0);
        expect(inside.tree).toBe(0);
        // 2 m outside the wall: clutter is still shut (shut within 2 m), a tree within 8.
        const nx = -r.uz;
        const nz = r.ux;
        const out = (d: number): { clutter: number; tree: number } => villageFeatureMask(seed, r.cx + nx * (r.hv + d), r.cz + nz * (r.hv + d), mask);
        expect(out(1.9).clutter).toBeLessThan(0.01);
        expect(out(7.5).tree).toBeLessThan(0.05);
      }
      for (let i = 0; i < v.pathCount; i++) {
        const o = i * PATH_STRIDE;
        const x = ((v.paths[o + 1] as number) + (v.paths[o + 3] as number)) / 2;
        const z = ((v.paths[o + 2] as number) + (v.paths[o + 4] as number)) / 2;
        expect(villageFeatureMask(seed, x, z, mask).clutter, `${v.name} path ${i}`).toBeLessThan(1);
        expect(VG_PATH_BAND).toBeGreaterThan(0);
      }
      // The face: shut for trees and cover inside the blend, open beyond it.
      for (let z = v.zA + 20; z <= v.zB - 20; z += 37) {
        const cx = highwayCentreAt(v, z);
        const w = v.hw[Math.floor(z) - v.hn0] as number;
        const inFace = villageFeatureMask(seed, cx + VH_FLAT + w * 0.5, z, mask);
        expect(inFace.tree, `${v.name} face z ${z}`).toBe(0);
        expect(inFace.clutter).toBe(0);
        const far = villageFeatureMask(seed, cx + VH_FLAT + w + 12, z, mask);
        expect(far.tree).toBe(1);
        expect(far.clutter).toBe(1);
      }
      // The ends.
      const cxA = highwayCentreAt(v, v.zA - 4);
      expect(villageFeatureMask(seed, cxA + 20, v.zA - 4, mask).tree).toBe(0);
    }
  });

  it("answers the mask itself away from the village, on the highway's bed and on the sea side", () => {
    for (const { seed, v } of fixtures()) {
      const z = (v.zA + v.zB) / 2;
      const cx = highwayCentreAt(v, z);
      expect(villageFeatureMask(seed, cx, z, mask)).toBe(mask);
      expect(villageFeatureMask(seed, cx - 40, z, mask)).toBe(mask);
      expect(villageFeatureMask(seed, cx + 20, v.zA - 400, mask)).toBe(mask);
    }
  });
});

describe("the engine's cliff bands kept off the face", () => {
  it("is 0 over the terrace and the face, rises to 1 over 20 m, and is the town's keep (null) within the bands' own zero and away from the village", () => {
    for (const { seed, v } of fixtures()) {
      const z = (v.zA + v.zB) / 2;
      expect(villageKeepD(seed, CLIFF_ROAD_NEAR - 1, 0, z)).toBeNull();
      expect(villageKeepD(seed, CLIFF_ROAD_NEAR + 2, 0, z)?.v).toBe(0);
      expect(villageKeepD(seed, VH_FLAT + v.wMax, 0, z)?.v).toBe(0);
      let last = 0;
      for (let d = 0; d < 20; d += 1) {
        const k = villageKeepD(seed, VH_FLAT + v.wMax + d + 0.01, 0, z);
        expect(k, `d ${d}`).not.toBeNull();
        expect((k as { v: number }).v).toBeGreaterThanOrEqual(last);
        last = (k as { v: number }).v;
      }
      expect(villageKeepD(seed, VH_FLAT + v.wMax + 21, 0, z)).toBeNull();
      expect(villageKeepD(seed, 40, 0, v.zA - v.weA - 21)).toBeNull();
      expect(villageKeepD(seed, 40, 0, v.zA - 100)).toBeNull();
    }
  });

  it("is asked through the stops' hook, with the gas stations' keep first", async () => {
    const { roadsideHooks } = await import("../../src/sim/town/roadsideHooks.js");
    for (const { seed, v } of fixtures()) {
      const hooks = roadsideHooks();
      expect(hooks).not.toBeNull();
      const k = (hooks as NonNullable<typeof hooks>).keep(seed, VH_FLAT + 1, 0, (v.zA + v.zB) / 2);
      expect(k?.v).toBe(0);
    }
  });
});
