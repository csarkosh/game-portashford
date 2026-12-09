/**
 * A village's ground (`sim/villages/ground.ts`), as the terrain's own sample gives it (the engine's, with the place's shape and the road inland's corridor over it): within 2 cm of the road's plane under every building, its 3 m apron,
 * each strip and each front path; continuous (no step the ease and the land do not explain); the ground with no village beyond 6 m from every rectangle, to the bit, and everywhere in valleys with no village, on the highway and in
 * the town; the partials the height's; the feature mask shut where specified and open 12 m away.
 */
import "../../src/terrain.js";
import { inlandRoadAt } from "@csarkosh/engine/sim/olympic";
import { elevationSampleAt } from "@csarkosh/engine/sim/terrain";
import { describe, expect, it } from "vitest";
import { setVillageHooks } from "../../src/sim/town/villageHooks.js";
import { VG_BLEND, VG_PARK } from "../../src/sim/town/villageTuning.js";
import { registerVillageHooks } from "../../src/sim/villages/hooks.js";
import { villageFeatureMask } from "../../src/sim/villages/ground.js";
import { B_HU, B_HV, B_NX, B_NZ, B_UX, B_UZ, B_X, B_Z, BUILDING_STRIDE, RECT_STRIDE, villagePlaneAt, type Village } from "../../src/sim/villages/record.js";
import { villageOf } from "../../src/sim/villages/lookup.js";
import { pointGap, type Rect } from "./geom.js";
import { SEEDS, villagesOf } from "./census.js";

const SEED = SEEDS[0] as number;

/** The terrain's sample with no village laid. */
function natural(seed: number, x: number, z: number): { h: number; dx: number; dz: number } {
  setVillageHooks(null);
  try {
    return elevationSampleAt(seed, x, z);
  } finally {
    registerVillageHooks();
  }
}

const rects = (v: Village, kind: number): Rect[] => {
  const out: Rect[] = [];
  for (let i = 0; i < v.rectCount; i++) {
    const o = i * RECT_STRIDE;
    if (v.rects[o + 6] === kind) out.push({ cx: v.rects[o] as number, cz: v.rects[o + 1] as number, ux: v.rects[o + 2] as number, uz: v.rects[o + 3] as number, hu: v.rects[o + 4] as number, hv: v.rects[o + 5] as number });
  }
  return out;
};

/** The distance from a point to the nearest graded shape of the village (a rectangle with its pad). */
const gapAll = (v: Village, x: number, z: number): number => {
  let best = Infinity;
  // Each kind is graded `pad` m beyond its rectangle: 3 m round a building, 0.8 m beside a path, none for a strip.
  for (const k of [0, 1, 2, 3]) for (const r of rects(v, k)) best = Math.min(best, Math.max(0, pointGap(r, x, z) - (k === 0 ? 3 : k === 2 ? 0.8 : 0)));
  return best;
};

const SAMPLE: Village[] = [...villagesOf(SEED), ...villagesOf(7).slice(0, 2)];

describe("a village's ground", () => {
  it("is the road's plane to 2 cm under every building, its apron, each strip and each front path", () => {
    let n = 0;
    for (const v of SAMPLE) {
      const seed = v.seed;
      const check = (x: number, z: number, what: string): void => {
        const h = elevationSampleAt(seed, x, z).h;
        const road = inlandRoadAt(seed, v.k, x) as NonNullable<ReturnType<typeof inlandRoadAt>>;
        expect(Math.abs(h - villagePlaneAt(v, x)), `${v.name} ${what}`).toBeLessThan(0.02);
        expect(Math.abs(h - road.grade), `${v.name} ${what} against the grade line`).toBeLessThan(0.02);
        n++;
      };
      for (let i = 0; i < v.buildingCount; i++) {
        const o = i * BUILDING_STRIDE;
        const [cx, cz, ux, uz, hu, hv] = [v.buildings[o + B_X], v.buildings[o + B_Z], v.buildings[o + B_UX], v.buildings[o + B_UZ], v.buildings[o + B_HU], v.buildings[o + B_HV]] as [number, number, number, number, number, number];
        const nx = v.buildings[o + B_NX] as number;
        void nx;
        for (const f of [-0.9, -0.45, 0, 0.45, 0.9]) for (const g of [-0.9, 0, 0.9]) check(cx + f * hu * ux + g * hv * uz, cz + f * hu * uz - g * hv * ux, `building ${i} footprint ${f},${g}`);
        // The apron: 1.5 and 2.8 m out of each side's middle (clear of the neighbour's by the gap).
        for (const d of [1.5, 2.8]) {
          check(cx + (hu + d) * ux, cz + (hu + d) * uz, `building ${i} apron end ${d}`);
          check(cx - (hu + d) * ux, cz - (hu + d) * uz, `building ${i} apron end -${d}`);
          check(cx + (hv + d) * uz, cz - (hv + d) * ux, `building ${i} apron side ${d}`);
          check(cx - (hv + d) * uz, cz + (hv + d) * ux, `building ${i} apron side -${d}`);
        }
      }
      for (const r of rects(v, 1)) for (const f of [-0.9, 0, 0.9]) for (const g of [-0.8, 0, 0.8]) check(r.cx + f * r.hu * r.ux + g * r.hv * r.uz, r.cz + f * r.hu * r.uz - g * r.hv * r.ux, `strip ${f},${g}`);
      for (const r of rects(v, 2)) for (const f of [-0.9, 0, 0.9]) check(r.cx + f * r.hv * r.uz, r.cz - f * r.hv * r.ux, `path ${f}`);
      expect(VG_PARK).toBe(6);
    }
    expect(n).toBeGreaterThan(1000);
  }, 120_000);

  it("is continuous along and across the street and across each building: no step over what the ease and the land's own step explain", () => {
    for (const v of SAMPLE) {
      const gap = Math.max(v.cut, v.fill) + 0.8;
      // The cubic's slope is at most 1.5 / blend of the gap a metre; a quarter metre steps by that and the land's own.
      const easeStep = (0.25 * 1.5 * gap) / VG_BLEND;
      const line = (at: (i: number) => [number, number], n: number, what: string): void => {
        let last = Number.NaN;
        let lastNat = Number.NaN;
        for (let i = 0; i <= n; i++) {
          const [x, z] = at(i);
          const h = elevationSampleAt(v.seed, x, z).h;
          const nat = natural(v.seed, x, z).h;
          if (!Number.isNaN(last)) expect(Math.abs(h - last - (nat - lastNat)), `${v.name} ${what} ${i}`).toBeLessThanOrEqual(easeStep + 0.005);
          last = h;
          lastNat = nat;
        }
      };
      for (let i = 0; i < Math.min(v.buildingCount, 6); i++) {
        const o = i * BUILDING_STRIDE;
        const [cx, cz, ux, uz, hv] = [v.buildings[o + B_X], v.buildings[o + B_Z], v.buildings[o + B_UX], v.buildings[o + B_UZ], v.buildings[o + B_HV]] as [number, number, number, number, number];
        const nx = v.buildings[o + B_NX] as number;
        const nz = v.buildings[o + B_NZ] as number;
        // From the road's bed across the front, the building and out its back.
        line((j) => [cx + nx * (hv + 14) - nx * j * 0.25 + 0 * ux, cz + nz * (hv + 14) - nz * j * 0.25 + 0 * uz], (2 * hv + 40) * 4, `building ${i} across`);
        // Along its front, 2 m off the wall.
        line((j) => [cx + nx * (hv + 2) + ux * (-25 + j * 0.25), cz + nz * (hv + 2) + uz * (-25 + j * 0.25)], 200, `building ${i} along its front`);
      }
    }
  }, 240_000);

  it("leaves the natural ground to the bit beyond 6 m of every rectangle, in valleys with no village, on the highway and in the town; and the partials are the height's", () => {
    let beyond = 0;
    let inBlend = 0;
    for (const v of SAMPLE) {
      for (let i = 0; i < 4000; i++) {
        const x = v.xLo + ((v.xHi - v.xLo) * ((i * 0.6180339887) % 1));
        const z = v.zLo + ((v.zHi - v.zLo) * ((i * 0.7548776662) % 1));
        const gap = gapAll(v, x, z);
        const a = elevationSampleAt(v.seed, x, z);
        const b = natural(v.seed, x, z);
        if (gap > VG_BLEND + 0.001) {
          expect(a.h).toBe(b.h);
          expect(a.dx).toBe(b.dx);
          expect(a.dz).toBe(b.dz);
          beyond++;
        } else if (gap > 3.2 && gap < 5.8) inBlend++;
      }
    }
    expect(beyond).toBeGreaterThan(1000);
    expect(inBlend).toBeGreaterThan(50);
    // Valleys with no village, valley 0's road, the highway and the town: the same with the hook and without it.
    expect(villageOf(1, 1)).toBeNull();
    for (const [seed, k] of [[1, 1], [1, -1], [SEED, 2], [SEED, 0], [7, 3]] as const) {
      for (let x = 400; x < 14000; x += 331) {
        const road = inlandRoadAt(seed, k, x);
        const z = road === null ? k * 6000 : road.centreZ + 14;
        const a = elevationSampleAt(seed, x, z);
        const b = natural(seed, x, z);
        expect([a.h, a.dx, a.dz]).toEqual([b.h, b.dx, b.dz]);
      }
    }
    for (let z = -3000; z <= 3000; z += 211) for (const x of [-200, 20, 300, 900]) expect(elevationSampleAt(SEED, x, z)).toEqual(natural(SEED, x, z));
  }, 240_000);

  it("has partials that match the height's: a central difference of the height agrees with the sample's slope in the blend", () => {
    const v = SAMPLE[0] as Village;
    let checked = 0;
    const o = 3 * BUILDING_STRIDE;
    const cx = v.buildings[o + B_X] as number;
    const cz = v.buildings[o + B_Z] as number;
    for (let i = 0; i < 60; i++) {
      const x = cx - 14 + i * 0.4;
      const z = cz - 14 + ((i * 7) % 13) * 0.9;
      const s = elevationSampleAt(v.seed, x, z);
      const e = 0.01;
      const fx = (elevationSampleAt(v.seed, x + e, z).h - elevationSampleAt(v.seed, x - e, z).h) / (2 * e);
      const fz = (elevationSampleAt(v.seed, x, z + e).h - elevationSampleAt(v.seed, x, z - e).h) / (2 * e);
      expect(Math.abs(fx - s.dx), `dx at ${i}`).toBeLessThan(0.02);
      expect(Math.abs(fz - s.dz), `dz at ${i}`).toBeLessThan(0.02);
      checked++;
    }
    expect(checked).toBe(60);
  });
});

describe("a village's mask", () => {
  const open = { tree: 1, clutter: 1, meadow: 1, bare: 0, loose: 1 };

  it("is shut over each footprint and 2 m round it, over the strips and along the front paths, trees shut within 8 m of a building, and open 12 m away", () => {
    for (const v of SAMPLE) {
      for (let i = 0; i < v.buildingCount; i++) {
        const o = i * BUILDING_STRIDE;
        const [cx, cz, ux, uz, hu, hv] = [v.buildings[o + B_X], v.buildings[o + B_Z], v.buildings[o + B_UX], v.buildings[o + B_UZ], v.buildings[o + B_HU], v.buildings[o + B_HV]] as [number, number, number, number, number, number];
        const nx = v.buildings[o + B_NX] as number;
        const nz = v.buildings[o + B_NZ] as number;
        const mid = villageFeatureMask(v.seed, cx, cz, open);
        expect(mid.clutter).toBe(0);
        expect(mid.tree).toBe(0);
        for (const d of [0.5, 1.9]) expect(villageFeatureMask(v.seed, cx - nx * (hv + d), cz - nz * (hv + d), open).clutter, `${v.name} building ${i} at ${d} m behind`).toBe(0);
        expect(villageFeatureMask(v.seed, cx - nx * (hv + 7.9), cz - nz * (hv + 7.9), open).tree, "trees shut within 8 m").toBe(0);
        // Behind a building (nothing else stands there; a village with a street has more near), 12.5 m out: open.
        if (v.street) continue;
        const far = villageFeatureMask(v.seed, cx - nx * (hv + 12.5), cz - nz * (hv + 12.5), open);
        expect(far.tree).toBe(1);
        expect(far.clutter).toBe(1);
        expect(far).toBe(open);
        void hu;
        void ux;
        void uz;
      }
      for (const r of rects(v, 1)) expect(villageFeatureMask(v.seed, r.cx, r.cz, open).clutter, "over a strip").toBe(0);
      for (const r of rects(v, 2)) {
        expect(villageFeatureMask(v.seed, r.cx, r.cz, open).clutter, "along a path").toBe(0);
        // The band is 1.5 m wide: 0.75 m from the middle line is still shut, a metre and a half is not.
        expect(villageFeatureMask(v.seed, r.cx + 0.7 * r.ux, r.cz + 0.7 * r.uz, open).clutter).toBe(0);
        // Beside the path, where no building or strip is within 4.5 m of the point, the band has ended.
        const px = r.cx + 2.2 * r.ux;
        const pz = r.cz + 2.2 * r.uz;
        let near = Infinity;
        for (const k of [0, 1]) for (const q of rects(v, k)) near = Math.min(near, pointGap(q, px, pz));
        if (near > 4.5) expect(villageFeatureMask(v.seed, px, pz, open).clutter).toBeGreaterThan(0.5);
      }
    }
  });
});
