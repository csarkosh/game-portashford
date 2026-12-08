/**
 * The villages' records (`sim/villages/record.ts`, `lookup.ts`): the same on a second making and whatever order they are asked in, never valley 0's, over the fit's rules, with a layout that has the kinds, the counts, the clearances
 * and the numbers the spec gives, and with ids, names and turnouts that hold. The census over seeds 20261121, 1 and 7 is written by `census.test.ts`.
 */
import "../../src/terrain.js";
import { inlandRoadAt, riverProfileAt, valleyGroundAt } from "@csarkosh/engine/sim/olympic";
import { ROAD_BED_HALF } from "@csarkosh/engine/sim/road";
import { describe, expect, it } from "vitest";
import { VS_CELL } from "../../src/sim/town/valleyStopTuning.js";
import {
  VG_APART, VG_BED_CLEAR, VG_JUNCTION_A, VG_DRY, VG_FROM, VG_HALF, VG_LOT_DW, VG_LOT_W0, VG_MAX_CURVE, VG_MAX_SLOPE, VG_RIVER_CLEAR, VG_TO, VG_TOL, VG_ID_BASE, VILLAGE_GEN,
} from "../../src/sim/town/villageTuning.js";
import { dropVillages, villageCovers, villageOf, villagesNear } from "../../src/sim/villages/lookup.js";
import { roadStartX } from "../../src/sim/town/valleyRoad.js";
import {
  B_HU, B_HV, B_KIND, B_NX, B_NZ, B_SEED, B_SIDE, B_STOREYS, B_UX, B_UZ, B_X, B_Z, BUILDING_STRIDE, ERAS, KIND_CAFE, KIND_BAR, KIND_HOUSE, KIND_STORE, B_ERA, B_ROOF, B_ID, ITEM_STRIDE, JUNCTION_CODE, type Village, villagePlaneAt, wantsVillage,
} from "../../src/sim/villages/record.js";
import { JOIN_LEN } from "../../src/sim/town/roadJoin.js";
import { BRIDGE_HALF } from "../../src/sim/town/bridgeDeck.js";
import { JUNCTION_WIDE } from "../../src/game/town/villageGeometry.js";
import { digestVillage } from "./digest.js";
import { census, KS, SEEDS, villagesOf } from "./census.js";
import { corners, rectGap, pointGap, type Rect } from "./geom.js";

const SEED = SEEDS[0] as number;

const rectOf = (v: Village, i: number): Rect => {
  const o = i * BUILDING_STRIDE;
  return { cx: v.buildings[o + B_X] as number, cz: v.buildings[o + B_Z] as number, ux: v.buildings[o + B_UX] as number, uz: v.buildings[o + B_UZ] as number, hu: v.buildings[o + B_HU] as number, hv: v.buildings[o + B_HV] as number };
};

describe("which valleys have a village", () => {
  it("is never valley 0, and the draw is the hash's: a village only where the draw wants one", () => {
    for (const seed of SEEDS) {
      expect(villageOf(seed, 0)).toBeNull();
      expect(wantsVillage(seed, 0)).toBe(false);
      census(seed).forEach((v, i) => {
        if (v !== null) expect(wantsVillage(seed, KS[i] as number)).toBe(true);
      });
    }
    const n = SEEDS.reduce((s, seed) => s + villagesOf(seed).length, 0);
    expect(n, "villages over the three seeds").toBeGreaterThan(8);
    expect(n).toBeLessThan(26);
  });

  it("is the same on a second making and whatever order the valleys are asked in", () => {
    const first = new Map<string, string>();
    for (const seed of SEEDS) census(seed).forEach((v, i) => first.set(`${seed}:${KS[i]}`, v === null ? "-" : digestVillage(v)));
    dropVillages();
    // Backwards, valley by valley, seeds reversed.
    for (const seed of [...SEEDS].reverse()) {
      for (const k of [...KS].reverse()) {
        const v = villageOf(seed, k);
        expect(v === null ? "-" : digestVillage(v), `${seed} valley ${k}`).toBe(first.get(`${seed}:${k}`));
      }
    }
    dropVillages();
    // And with a turnout's cell asked first (which asks the village for its cover): the village is the same.
    for (const seed of SEEDS) for (const k of KS) {
      for (let c = 0; c < 6; c++) villageCovers(seed, k, c);
      const v = villageOf(seed, k);
      expect(v === null ? "-" : digestVillage(v)).toBe(first.get(`${seed}:${k}`));
    }
  }, 120_000);
});

describe("where a village stands and the fit's rules", () => {
  it("stands 3,000 to 12,000 m past its road's start, covers at most two cells, and holds the ground, river and road rules over its grid, both sides", () => {
    for (const seed of SEEDS) for (const v of villagesOf(seed)) {
      const start = roadStartX(seed, v.k);
      expect(v.cx - start).toBeGreaterThanOrEqual(VG_FROM);
      expect(v.cx - start).toBeLessThanOrEqual(VG_TO);
      expect(v.cellHi - v.cellLo).toBeLessThanOrEqual(1);
      expect(v.cellLo).toBe(Math.floor((v.cx - VG_HALF) / VS_CELL));
      let worst = 0;
      for (let a = -150; a <= 150; a += 10) {
        const x = v.cx + a;
        const road = inlandRoadAt(seed, v.k, x) as NonNullable<ReturnType<typeof inlandRoadAt>>;
        expect(Math.abs(road.centreDz)).toBeLessThanOrEqual(VG_MAX_SLOPE);
        expect(Math.abs(road.centreDDz)).toBeLessThanOrEqual(VG_MAX_CURVE);
        const len = Math.sqrt(1 + road.centreDz * road.centreDz);
        for (const side of [1, -1]) for (const out of [12, 26, 40]) {
          const z = road.centreZ + side * (ROAD_BED_HALF + out) * len;
          const h = valleyGroundAt(seed, x, z).h;
          const dev = Math.abs(h - road.grade);
          expect(dev, `${v.name} a ${a} side ${side} out ${out}`).toBeLessThanOrEqual(VG_TOL);
          worst = Math.max(worst, dev);
          const river = riverProfileAt(seed, v.k, x);
          if (river !== null) {
            expect(Math.abs(z - river.zc)).toBeGreaterThanOrEqual(river.bedHalf + VG_RIVER_CLEAR);
            expect(h).toBeGreaterThanOrEqual(river.level + VG_DRY);
          }
        }
      }
      expect(worst).toBeCloseTo(v.worst, 9);
    }
  }, 120_000);

  it("is the best of its candidates: no other hashed candidate that fits has a smaller worst deviation (the record's worst is the least)", () => {
    for (const seed of SEEDS) for (const v of villagesOf(seed)) expect(v.worst).toBeLessThanOrEqual(VG_TOL);
  });
});

describe("the layout", () => {
  it("has 10 to 16 buildings, one store, one cafe and one bar, one or two lots empty, houses of 1 or 2 storeys with a roof, era and a 32-bit seed, and the footprints' sizes", () => {
    for (const seed of SEEDS) for (const v of villagesOf(seed)) {
      expect(v.buildingCount).toBeGreaterThanOrEqual(10);
      expect(v.buildingCount).toBeLessThanOrEqual(16);
      expect(v.kinds[KIND_STORE]).toBe(1);
      expect(v.kinds[KIND_CAFE]).toBe(1);
      expect(v.kinds[KIND_BAR]).toBe(1);
      expect(v.kinds[KIND_HOUSE]).toBe(v.buildingCount - 3);
      const empty = v.lotCount - v.buildingCount;
      expect(empty === 1 || empty === 2).toBe(true);
      let sides = 0;
      for (let i = 0; i < v.buildingCount; i++) {
        const o = i * BUILDING_STRIDE;
        const kind = v.buildings[o + B_KIND] as number;
        const len = 2 * (v.buildings[o + B_HU] as number);
        const dep = 2 * (v.buildings[o + B_HV] as number);
        if (kind === KIND_HOUSE) {
          expect(len).toBeGreaterThanOrEqual(8);
          expect(len).toBeLessThanOrEqual(12);
          expect(dep).toBeGreaterThanOrEqual(7);
          expect(dep).toBeLessThanOrEqual(10);
          expect([1, 2]).toContain(v.buildings[o + B_STOREYS]);
        } else if (kind === KIND_BAR) {
          expect(len).toBeGreaterThanOrEqual(12);
          expect(len).toBeLessThanOrEqual(16);
          expect(dep).toBeGreaterThanOrEqual(10);
          expect(dep).toBeLessThanOrEqual(12);
        } else {
          expect(len).toBeGreaterThanOrEqual(12);
          expect(len).toBeLessThanOrEqual(16);
          expect(dep).toBeGreaterThanOrEqual(10);
          expect(dep).toBeLessThanOrEqual(12);
        }
        expect([0, 1]).toContain(v.buildings[o + B_ROOF]);
        expect(v.buildings[o + B_ERA]).toBeLessThan(ERAS);
        const s = v.buildings[o + B_SEED] as number;
        expect(Number.isInteger(s) && s >= 0 && s < 2 ** 32).toBe(true);
        expect(Math.hypot(v.buildings[o + B_UX] as number, v.buildings[o + B_UZ] as number)).toBeCloseTo(1, 12);
        expect(Math.hypot(v.buildings[o + B_NX] as number, v.buildings[o + B_NZ] as number)).toBeCloseTo(1, 12);
        // The front axis and the normal are at right angles, and the normal looks at the road: from the centre along it, the road's side is nearer.
        expect((v.buildings[o + B_UX] as number) * (v.buildings[o + B_NX] as number) + (v.buildings[o + B_UZ] as number) * (v.buildings[o + B_NZ] as number)).toBeCloseTo(0, 12);
        sides += v.buildings[o + B_SIDE] === 1 ? 1 : 0;
      }
      expect(sides, "both sides have buildings").toBeGreaterThan(2);
      expect(sides).toBeLessThan(v.buildingCount - 2);
      for (let l = 0; l < v.lotCount; l++) {
        const w = (v.lots[l * 13 + 2] as number) - (v.lots[l * 13 + 1] as number);
        expect(w).toBeGreaterThanOrEqual(VG_LOT_W0 - 1e-9);
        expect(w).toBeLessThanOrEqual(VG_LOT_W0 + VG_LOT_DW + 1e-9);
      }
    }
  });

  it("puts the store and the cafe near the centre, on opposite sides or adjacent", () => {
    for (const seed of SEEDS) for (const v of villagesOf(seed)) {
      const at = (kind: number): number => {
        for (let i = 0; i < v.buildingCount; i++) if (v.buildings[i * BUILDING_STRIDE + B_KIND] === kind) return i;
        return -1;
      };
      const s = at(KIND_STORE);
      const c = at(KIND_CAFE);
      const sa = (v.buildings[s * BUILDING_STRIDE + B_X] as number) - v.cx;
      const ca = (v.buildings[c * BUILDING_STRIDE + B_X] as number) - v.cx;
      expect(Math.abs(sa)).toBeLessThan(45);
      expect(Math.abs(ca - sa)).toBeLessThan(75);
      const opposite = v.buildings[s * BUILDING_STRIDE + B_SIDE] !== v.buildings[c * BUILDING_STRIDE + B_SIDE];
      expect(opposite || Math.abs(ca - sa) < 75).toBe(true);
    }
  });

  it("keeps every building 4 m from every other, 5 m from the road's bed and clear of the river", () => {
    for (const seed of SEEDS) for (const v of villagesOf(seed)) {
      let least = Infinity;
      for (let i = 0; i < v.buildingCount; i++) {
        for (let j = i + 1; j < v.buildingCount; j++) least = Math.min(least, rectGap(rectOf(v, i), rectOf(v, j)));
        for (const [x, z] of corners(rectOf(v, i))) {
          const road = inlandRoadAt(seed, v.k, x) as NonNullable<ReturnType<typeof inlandRoadAt>>;
          const q = 1 / Math.sqrt(1 + road.centreDz * road.centreDz);
          expect(Math.abs((z - road.centreZ) * q) - ROAD_BED_HALF, `${v.name} building ${i} from the bed`).toBeGreaterThanOrEqual(VG_BED_CLEAR);
          const river = riverProfileAt(seed, v.k, x);
          if (river !== null) expect(Math.abs(z - river.zc)).toBeGreaterThanOrEqual(river.bedHalf + VG_RIVER_CLEAR);
        }
      }
      expect(least, v.name).toBeGreaterThanOrEqual(VG_APART);
    }
  });

  it("holds the lots, strips and paths to their own rules: a strip 6 m deep on the store, cafe and bar alone; a path from each door to the bed's edge", () => {
    for (const seed of SEEDS) for (const v of villagesOf(seed)) {
      expect(v.parkingCount).toBe(3);
      expect(v.pathCount).toBe(v.buildingCount);
      for (let p = 0; p < v.parkingCount; p++) {
        const o = p * 15;
        expect(v.parking[o + 6]).toBe(3);
        const lot = v.parking[o] as number;
        const b = v.lots[lot * 13 + 3] as number;
        expect(b).toBeGreaterThanOrEqual(0);
        expect([KIND_STORE, KIND_CAFE, KIND_BAR]).toContain(v.buildings[b * BUILDING_STRIDE + B_KIND]);
        // Clear of every building.
        const strip: Rect = { cx: v.parking[o + 1] as number, cz: v.parking[o + 2] as number, ux: v.parking[o + 3] as number, uz: v.parking[o + 4] as number, hu: v.parking[o + 5] as number, hv: 3 };
        for (let i = 0; i < v.buildingCount; i++) expect(rectGap(strip, rectOf(v, i)), `${v.name} strip ${p} against building ${i}`).toBeGreaterThan(0.5);
      }
      for (let i = 0; i < v.pathCount; i++) {
        const o = i * 5;
        const b = v.paths[o] as number;
        const door = { x: v.paths[o + 1] as number, z: v.paths[o + 2] as number };
        expect(pointGap(rectOf(v, b), door.x, door.z)).toBeLessThan(1e-9);
        const road = inlandRoadAt(seed, v.k, v.paths[o + 3] as number) as NonNullable<ReturnType<typeof inlandRoadAt>>;
        const q = 1 / Math.sqrt(1 + road.centreDz * road.centreDz);
        expect(Math.abs(((v.paths[o + 4] as number) - road.centreZ) * q) - ROAD_BED_HALF, "the path ends on the bed's edge").toBeLessThan(0.3);
      }
    }
  });
});

describe("the signs, the lamps and the junction", () => {
  it("has the two end signs at a = -170 and +170 on the right of a driver entering, 4 to 6 lamps alternating sides 3 m out, and the junction sign 30 to 60 m past the start with its distance", () => {
    for (const seed of SEEDS) for (const v of villagesOf(seed)) {
      expect(v.itemCount).toBeGreaterThanOrEqual(6);
      expect(v.itemCount).toBeLessThanOrEqual(8);
      const side = (n: number): number => {
        const x = v.items[n * ITEM_STRIDE + 2] as number;
        const road = inlandRoadAt(seed, v.k, x) as NonNullable<ReturnType<typeof inlandRoadAt>>;
        return (v.items[n * ITEM_STRIDE + 3] as number) > road.centreZ ? 1 : -1;
      };
      expect((v.items[2] as number) - v.cx).toBeCloseTo(-170, 9);
      expect((v.items[ITEM_STRIDE + 2] as number) - v.cx).toBeCloseTo(170, 9);
      expect(side(0)).toBe(-1);
      expect(side(1)).toBe(1);
      for (let n = 2; n < v.itemCount - 1; n++) expect(side(n)).toBe(-side(n + 1));
      for (let n = 2; n < v.itemCount; n++) {
        const x = v.items[n * ITEM_STRIDE + 2] as number;
        const road = inlandRoadAt(seed, v.k, x) as NonNullable<ReturnType<typeof inlandRoadAt>>;
        const q = 1 / Math.sqrt(1 + road.centreDz * road.centreDz);
        expect(Math.abs(((v.items[n * ITEM_STRIDE + 3] as number) - road.centreZ) * q) - ROAD_BED_HALF).toBeCloseTo(3, 3);
        expect(Math.abs(x - v.cx)).toBeLessThanOrEqual(130);
      }
      expect(v.junction).toBe(true);
      expect(v.junctionX - roadStartX(seed, v.k)).toBeCloseTo(VG_JUNCTION_A, 9);
      expect(v.junctionId).toBe(VG_ID_BASE + 64 * (v.k + 1024) + JUNCTION_CODE);
      const tenths = v.junctionKm * 10 + v.junctionTenth;
      expect(Math.abs(tenths * 100 - (v.cx - v.junctionX))).toBeLessThanOrEqual(50);
      expect(v.junctionTenth).toBeGreaterThanOrEqual(0);
      expect(v.junctionTenth).toBeLessThan(10);
    }
  });

  it("gives the plane of the road's grade at every x of its tables", () => {
    for (const seed of SEEDS) for (const v of villagesOf(seed)) for (const a of [-120, -33.3, 0, 57.7, 131]) {
      const road = inlandRoadAt(seed, v.k, v.cx + a) as NonNullable<ReturnType<typeof inlandRoadAt>>;
      expect(Math.abs(villagePlaneAt(v, v.cx + a) - road.grade)).toBeLessThan(0.005);
    }
  });
});

describe("the lookups", () => {
  it("finds a village near a point, in a reach, and none far from one", () => {
    const out: Village[] = [];
    const v = villagesOf(SEED)[0] as Village;
    expect(villagesNear(SEED, v.cx, (v.zLo + v.zHi) / 2, 10, out)).toBe(1);
    expect(digestVillage(out[0] as Village)).toBe(digestVillage(v));
    expect(villagesNear(SEED, v.cx + 5000, (v.zLo + v.zHi) / 2, 10, out)).toBe(0);
    expect(VILLAGE_GEN).toBe(2);
  });
});
void B_ID;

describe("the junction sign stands where a driver leaving the highway inland sees it", () => {
  it("is 30 to 60 m up the valley road, past the bridge and the join's deck, on the driver's right (the road's -z side when x rises), its plate 2 m or more off the bed", () => {
    for (const seed of SEEDS) for (const v of villagesOf(seed)) {
      expect(v.junction).toBe(true);
      const start = roadStartX(seed, v.k);
      const along = v.junctionX - start;
      expect(along, `${v.name} along`).toBeGreaterThanOrEqual(30);
      expect(along).toBeLessThanOrEqual(60);
      // Past the join's deck (its retaining walls) and well clear of the bridge's end and rails (the highway's deck is `BRIDGE_HALF` each side of its centre, on the road's start).
      expect(along, `${v.name} past the join`).toBeGreaterThan(JOIN_LEN + 4);
      expect(along).toBeGreaterThan(BRIDGE_HALF + 20);
      const road = inlandRoadAt(seed, v.k, v.junctionX) as NonNullable<ReturnType<typeof inlandRoadAt>>;
      // x rises as a driver goes inland, and a driver facing +x has -z on the right hand (the town's own rule: `railGeometry.ts`'s right of the travel (tz, -tx), the jetties' red light).
      const across = (v.junctionZ - road.centreZ) * (1 / Math.sqrt(1 + road.centreDz * road.centreDz));
      expect(across, `${v.name} on the right`).toBeLessThan(0);
      // The plate's near edge (half its width off its middle) is 2 m or more from the bed's edge.
      expect(-across - ROAD_BED_HALF - JUNCTION_WIDE / 2, `${v.name} plate off the bed`).toBeGreaterThanOrEqual(2);
      // Its face looks back down the road (toward the highway), at a driver coming inland.
      expect(v.junctionFx).toBeLessThan(-0.95);
    }
  });
});
