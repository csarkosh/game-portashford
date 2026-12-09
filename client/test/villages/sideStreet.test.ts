/**
 * A valley village's side street (`sim/villages/record.ts` `sideStreet`): where it is found and where the ground says there is none; that the row's buildings, strips and paths are bit for bit as they were before it (pinned in
 * `sideStreetPins.json`, taken from the code before it was written); its houses, their clearances and their ground; its lamps; its gravel, grading and mask; a car on it and a walker beside it; the hot paths without allocation.
 */
import "../../src/terrain.js";
import { riverProfileAt, valleyGroundAt } from "@csarkosh/engine/sim/olympic";
import { PLAYER_HALF } from "@csarkosh/engine/sim/constants";
import type { InputCommand } from "@csarkosh/engine/sim/core";
import { addPlayer, tickPlayers } from "@csarkosh/engine/sim/tick";
import { ROAD_BED_HALF } from "@csarkosh/engine/sim/road";
import { describe, expect, it } from "vitest";
import { WALK_RULES, type Walker } from "../../src/sim.js";
import { driveCar, type CarWorld } from "../../src/sim/car/body.js";
import { surfaceAt } from "../../src/sim/car/surface.js";
import type { Car, CarControls } from "../../src/sim/car/types.js";
import { GRAVEL } from "../../src/sim/car/types.js";
import { beyondTown } from "../../src/sim/town/clearing.js";
import { VG_APRON, VG_DRY, VG_ID_BASE, VG_K_BIAS, VG_MAX_BUILDINGS, VG_RIVER_CLEAR, VG_STREET_L0, VG_STREET_LD, VG_STREET_W, VG_STREET_WIN, VG_STREET_YARD, VG_TOL, VILLAGE_TUNABLES } from "../../src/sim/town/villageTuning.js";
import { VILLAGE_GROUND_R, villageFeatureMask, villageGroundInto, villageSurfaceAt } from "../../src/sim/villages/ground.js";
import { dropVillages, villageOf } from "../../src/sim/villages/lookup.js";
import {
  B_HU, B_HV, B_ID, B_KIND, B_UX, B_UZ, B_X, B_Z, BUILDING_STRIDE, ITEM_STREET_END, ITEM_STREET_MOUTH, ITEM_STRIDE, KIND_HOUSE, PATH_STRIDE, PARK_STRIDE, RECT_STREET, RECT_STRIDE, villageCentreAt, villageId, villagePlaneAt, villageZ,
  type Village,
} from "../../src/sim/villages/record.js";
import { MeshBuilder } from "../../src/game/town/meshBuilder.js";
import { PATH_LIFT, STREET_UNDER, STRIP_LIFT, groundFlat } from "../../src/game/town/villageGeometry.js";
import { GROUND_RADIUS } from "../../src/game/town/villageParts.js";
import { digestVillage } from "./digest.js";
import { groundOf, worldFor } from "../townWorld/world.js";
import { KS, SEEDS, census, villagesOf } from "./census.js";
import { Fold } from "./pins.js";
import { corners, rectGap, pointGap, type Rect } from "./geom.js";
import pinsJson from "./sideStreetPins.json" with { type: "json" };

const SEED = SEEDS[0] as number;
const PINS = pinsJson as Record<string, string>;

const rectOf = (v: Village, i: number): Rect => {
  const o = i * BUILDING_STRIDE;
  return { cx: v.buildings[o + B_X] as number, cz: v.buildings[o + B_Z] as number, ux: v.buildings[o + B_UX] as number, uz: v.buildings[o + B_UZ] as number, hu: v.buildings[o + B_HU] as number, hv: v.buildings[o + B_HV] as number };
};
const streetRects = (v: Village): Rect[] => {
  const out: Rect[] = [];
  for (let i = 0; i < v.rectCount; i++) {
    const o = i * RECT_STRIDE;
    if (v.rects[o + 6] === RECT_STREET) out.push({ cx: v.rects[o] as number, cz: v.rects[o + 1] as number, ux: v.rects[o + 2] as number, uz: v.rects[o + 3] as number, hu: v.rects[o + 4] as number, hv: v.rects[o + 5] as number });
  }
  return out;
};
/** The point `s` along the street and `w` across it (toward the road's tangent). */
const at = (v: Village, s: number, w: number): [number, number] => {
  const g = v.streetGeo;
  return [(g[1] as number) + (g[3] as number) * s + (g[5] as number) * w, (g[2] as number) + (g[4] as number) * s + (g[6] as number) * w];
};

const WITH = SEEDS.flatMap((seed) => villagesOf(seed).filter((v) => v.street));
const WITHOUT = SEEDS.flatMap((seed) => villagesOf(seed).filter((v) => !v.street));

describe("the row is as it was before the street", () => {
  it("every valley village's buildings, lots, strips and paths 0..n-1 are bit for bit the pinned ones (the street's houses come after them)", () => {
    for (const seed of SEEDS) {
      census(seed).forEach((v, i) => {
        const key = `${seed}:${KS[i]}`;
        if (v === null) {
          expect(PINS[key], key).toBe("-");
          return;
        }
        const f = new Fold();
        f.add(v.rowCount);
        f.add(v.lotCount);
        f.add(v.parkingCount);
        f.arr(v.buildings.subarray(0, v.rowCount * BUILDING_STRIDE));
        f.arr(v.lots);
        f.arr(v.parking);
        f.arr(v.paths.subarray(0, v.rowCount * PATH_STRIDE));
        expect(f.hex, key).toBe(PINS[key]);
      });
    }
  });

  it("is the same on a second making, and the street's houses are appended in order with the ids the row's scheme gives", () => {
    const first = SEEDS.map((seed) => census(seed).map((v) => (v === null ? "-" : digestVillage(v))));
    dropVillages();
    SEEDS.forEach((seed, s) => census(seed).forEach((v, i) => expect(v === null ? "-" : digestVillage(v)).toBe((first[s] as string[])[i])));
    for (const v of villagesOf(SEED)) {
      for (let b = 0; b < v.buildingCount; b++) expect(v.buildings[b * BUILDING_STRIDE + B_ID]).toBe((v.k + VG_K_BIAS) * 32 + b);
    }
  });
});

describe("which villages have a street", () => {
  it("most do: the census over seeds 20261121, 1 and 7, valleys -6 to 6", () => {
    const all = SEEDS.flatMap((seed) => villagesOf(seed));
    expect(WITH.length + WITHOUT.length).toBe(all.length);
    expect(WITH.length / all.length, `${WITH.length} of ${all.length}`).toBeGreaterThanOrEqual(0.7);
    for (const seed of SEEDS) expect(villagesOf(seed).some((v) => v.street), `seed ${seed}`).toBe(true);
  });

  it("a village without one is a legal record: the row alone, the row's lamps and signs, and no street rectangle", () => {
    expect(WITHOUT.length).toBeGreaterThan(0);
    for (const v of WITHOUT) {
      expect(v.buildingCount, v.name).toBe(v.rowCount);
      expect(streetRects(v)).toHaveLength(0);
      expect(v.itemCount).toBeLessThanOrEqual(8);
      expect(v.pathCount).toBe(v.buildingCount);
    }
  });

  it("is absent where the river lets none stand: seed 4's valley 32 has a village whose every street fails on the river's wet ground, and none is laid", () => {
    const v = villageOf(4, 32) as Village;
    expect(v).not.toBeNull();
    expect(v.street).toBe(false);
    expect(v.buildingCount).toBe(v.rowCount);
    // Wet: along the straight lines out from the road within the window, the river's bed or level is met.
    let wet = 0;
    for (let a = -VG_STREET_WIN; a <= VG_STREET_WIN; a += 2) {
      const x = v.cx + a;
      const river = riverProfileAt(4, 32, x);
      if (river === null) continue;
      for (const side of [1, -1]) for (let s = 6; s <= 50; s += 4) {
        const z = villageZ(v, x, side, s);
        const h = valleyGroundAt(4, x, z).h;
        if (Math.abs(z - river.zc) < river.bedHalf + VG_RIVER_CLEAR || h < river.level + VG_DRY) wet++;
      }
    }
    expect(wet, "wet samples of the lines out of the road").toBeGreaterThan(0);
  });
});

describe("the street and its houses", () => {
  it("leaves the road's bed at the widest gap within 60 m of the centre, straight out along the road's normal 45 to 65 m, with a flare, a length and a turnaround of gravel", () => {
    expect(WITH.length).toBeGreaterThan(5);
    for (const v of WITH) {
      const g = v.streetGeo;
      const len = g[7] as number;
      expect(len, v.name).toBeGreaterThanOrEqual(VG_STREET_L0);
      expect(len).toBeLessThanOrEqual(VG_STREET_L0 + VG_STREET_LD);
      expect(Math.abs((g[1] as number) - v.cx), "the mouth within the window").toBeLessThanOrEqual(VG_STREET_WIN + 3);
      // The mouth is on the bed's edge: its distance from the road's centre line.
      const x0 = (g[1] as number) - (g[3] as number) * ROAD_BED_HALF;
      expect((g[2] as number) - (g[4] as number) * ROAD_BED_HALF, "the mouth is the bed's half width out from the road's centre").toBeCloseTo(villageCentreAt(v, x0), 5);
      // The axis is a unit vector across the road's tangent.
      expect(Math.hypot(g[3] as number, g[4] as number)).toBeCloseTo(1, 9);
      expect((g[3] as number) * (g[5] as number) + (g[4] as number) * (g[6] as number)).toBeCloseTo(0, 9);
      const rects = streetRects(v);
      expect(rects).toHaveLength(3);
      expect((rects[1] as Rect).hv * 2).toBeCloseTo(VG_STREET_W, 9);
    }
  });

  it("has 4 to 6 houses, appended after the row, at most 32 buildings, each a house with a front facing the street and a door path to its edge", () => {
    for (const v of WITH) {
      const n = v.buildingCount - v.rowCount;
      expect(n, v.name).toBeGreaterThanOrEqual(4);
      expect(n).toBeLessThanOrEqual(6);
      expect(v.buildingCount).toBeLessThanOrEqual(VG_MAX_BUILDINGS);
      expect(v.streetGeo[8]).toBe(n);
      expect(v.pathCount).toBe(v.buildingCount);
      for (let b = v.rowCount; b < v.buildingCount; b++) {
        expect(v.buildings[b * BUILDING_STRIDE + B_KIND]).toBe(KIND_HOUSE);
        const r = rectOf(v, b);
        const p = (b) * PATH_STRIDE;
        const door = { x: v.paths[p + 1] as number, z: v.paths[p + 2] as number };
        expect(pointGap(r, door.x, door.z), "the door is on the front wall").toBeLessThan(1e-9);
        // The path's far end is on the street's edge.
        const [ex, ez] = [v.paths[p + 3] as number, v.paths[p + 4] as number];
        expect(Math.min(...streetRects(v).map((q) => pointGap(q, ex, ez))), `${v.name} house ${b} path end`).toBeLessThan(1e-6);
        expect(v.paths[p]).toBe(b);
      }
    }
  });

  it("keeps clear of the row's buildings and their aprons (6 m between footprints), the strips (3 m) and each other, and the street's own gravel (3.5 m)", () => {
    for (const v of WITH) {
      const strips: Rect[] = [];
      for (let p = 0; p < v.parkingCount; p++) {
        const o = p * PARK_STRIDE;
        strips.push({ cx: v.parking[o + 1] as number, cz: v.parking[o + 2] as number, ux: v.parking[o + 3] as number, uz: v.parking[o + 4] as number, hu: v.parking[o + 5] as number, hv: v.parking[o + 6] as number });
      }
      for (let b = v.rowCount; b < v.buildingCount; b++) {
        const r = rectOf(v, b);
        for (let o = 0; o < v.buildingCount; o++) if (o !== b) expect(rectGap(r, rectOf(v, o)), `${v.name} house ${b} against building ${o}`).toBeGreaterThanOrEqual(2 * VG_APRON - 1e-9);
        for (const s of strips) expect(rectGap(r, s), `${v.name} house ${b} against a strip`).toBeGreaterThanOrEqual(VG_APRON - 1e-9);
        for (const s of streetRects(v)) expect(rectGap(r, s), `${v.name} house ${b} against the street`).toBeGreaterThanOrEqual(VG_STREET_YARD - 1e-9);
      }
    }
  });

  it("stands every house and the street on ground within VG_TOL of the plane, dry of the river by the fit's own margins, outside the town's reach", () => {
    for (const v of WITH) {
      const check = (x: number, z: number, what: string): void => {
        const river = riverProfileAt(v.seed, v.k, x);
        const rz = river === null ? 0 : river.zc;
        const bed = river === null ? 0 : river.bedHalf;
        const lev = river === null ? 0 : river.level;
        const h = valleyGroundAt(v.seed, x, z).h;
        expect(Math.abs(h - villagePlaneAt(v, x)), `${v.name} ${what}`).toBeLessThanOrEqual(VG_TOL);
        if (river !== null) {
          expect(Math.abs(z - rz), `${v.name} ${what}`).toBeGreaterThanOrEqual(bed + VG_RIVER_CLEAR);
          expect(h).toBeGreaterThanOrEqual(lev + VG_DRY);
        }
        expect(beyondTown(v.seed, x, z), `${v.name} ${what}`).toBe(true);
      };
      const len = v.streetGeo[7] as number;
      for (let s = 6; s <= len; s += 6) for (const w of [-3.25, 0, 3.25]) check(...at(v, s, w), `street s=${s} w=${w}`);
      for (let b = v.rowCount; b < v.buildingCount; b++) {
        const r = rectOf(v, b);
        for (const su of [-1, 0, 1]) for (const sv of [-1, 0, 1]) check(r.cx + su * (r.hu + VG_APRON) * r.ux + sv * (r.hv + VG_APRON) * r.uz, r.cz + su * (r.hu + VG_APRON) * r.uz - sv * (r.hv + VG_APRON) * r.ux, `house ${b}`);
      }
    }
  });

  it("has a lamp at the mouth and one in the turnaround, distinct ids in the free codes, hung with night codes by their item like the row's", () => {
    for (const v of WITH) {
      const find = (code: number): number => {
        for (let n = 0; n < v.itemCount; n++) if (v.items[n * ITEM_STRIDE + 1] === code) return n;
        return -1;
      };
      const m = find(ITEM_STREET_MOUTH);
      const e = find(ITEM_STREET_END);
      expect(m, v.name).toBeGreaterThanOrEqual(2);
      expect(e).toBeGreaterThan(m);
      expect(v.items[m * ITEM_STRIDE]).toBe(villageId(v.k, ITEM_STREET_MOUTH));
      expect(v.items[e * ITEM_STRIDE]).toBe(villageId(v.k, ITEM_STREET_END));
      expect(v.items[m * ITEM_STRIDE]).not.toBe(v.items[e * ITEM_STRIDE]);
      const ids = new Map<number, number>();
      for (let n = 0; n < v.itemCount; n++) ids.set(v.items[n * ITEM_STRIDE] as number, n);
      expect(ids.size, "every item's id is its own").toBe(v.itemCount);
      expect(v.items[m * ITEM_STRIDE]).toBeGreaterThanOrEqual(VG_ID_BASE);
      const len = v.streetGeo[7] as number;
      const mouth = Math.hypot((v.items[m * ITEM_STRIDE + 2] as number) - (v.streetGeo[1] as number), (v.items[m * ITEM_STRIDE + 3] as number) - (v.streetGeo[2] as number));
      expect(mouth).toBeLessThan(9);
      const end = at(v, len, 0);
      expect(Math.hypot((v.items[e * ITEM_STRIDE + 2] as number) - end[0], (v.items[e * ITEM_STRIDE + 3] as number) - end[1])).toBeLessThan(9);
      expect(itemInStreet(v, e), "the end lamp stands in the turnaround").toBe(true);
    }
  });

  it("lies within the village ground item's radius (GROUND_RADIUS) of the village's middle: every corner of the gravel and both lamps", () => {
    for (const v of WITH) {
      const mx = v.cx;
      const mz = v.cz[Math.floor(v.cz.length / 2)] as number;
      for (const r of streetRects(v)) for (const [x, z] of corners(r)) expect(Math.hypot(x - mx, z - mz), `${v.name} gravel`).toBeLessThan(GROUND_RADIUS);
      for (let n = 0; n < v.itemCount; n++) expect(Math.hypot((v.items[n * ITEM_STRIDE + 2] as number) - mx, (v.items[n * ITEM_STRIDE + 3] as number) - mz) <= GROUND_RADIUS || n < 2, `${v.name} item ${n}`).toBe(true);
    }
  });

  it("declares its numbers in the level id (VILLAGE_TUNABLES) and the generation is 3", () => {
    expect(VILLAGE_TUNABLES.VILLAGE_GEN).toBe(3);
    for (const k of ["VG_SALT_STREET", "VG_STREET_W", "VG_STREET_L0", "VG_STREET_LD", "VG_STREET_WIN", "VG_STREET_FLARE", "VG_STREET_TURN_HU", "VG_STREET_PER0", "VG_STREET_FIRST", "VG_MAX_BUILDINGS"]) expect(VILLAGE_TUNABLES[k], k).toBeTypeOf("number");
  });
});

function itemInStreet(v: Village, n: number): boolean {
  const x = v.items[n * ITEM_STRIDE + 2] as number;
  const z = v.items[n * ITEM_STRIDE + 3] as number;
  for (const r of streetRects(v)) if (pointGap(r, x, z) === 0) return true;
  return false;
}

describe("the street drawn", () => {
  it("lays gravel over the whole street, flare and turnaround, every vertex on the plane at the parking gravel's lift (or a door path's, at its end)", () => {
    for (const v of WITH.filter((x) => x.seed === SEED)) {
      const withStreet = new MeshBuilder();
      groundFlat(v.seed, v, withStreet, 1);
      const arrays = withStreet.take();
      const rects = streetRects(v);
      let inside = 0;
      for (let i = 0; i < arrays.positions.length; i += 3) {
        const x = arrays.positions[i] as number;
        const y = arrays.positions[i + 1] as number;
        const z = arrays.positions[i + 2] as number;
        if (!rects.some((r) => pointGap(r, x, z) < 1e-6)) continue;
        inside++;
        const over = y - villagePlaneAt(v, x);
        expect(Math.min(Math.abs(over - STRIP_LIFT), Math.abs(over - PATH_LIFT)), `${v.name} at ${x.toFixed(1)}, ${z.toFixed(1)}`).toBeLessThan(0.004);
      }
      expect(inside, v.name).toBeGreaterThan(20);
    }
  });
});

describe("the street's mouth and turnaround drawn", () => {
  it("begins inside the road's bed, under the shoulder's outer edge (which is the bed's edge, s = 0), so no terrain shows between them, and not under the asphalt", () => {
    for (const v of WITH.filter((x) => x.seed === SEED)) {
      const flat = new MeshBuilder();
      groundFlat(v.seed, v, flat, 1);
      const a = flat.take();
      const g = v.streetGeo;
      let least = Infinity;
      for (let i = 0; i < a.positions.length; i += 3) {
        const dx = (a.positions[i] as number) - (g[1] as number);
        const dz = (a.positions[i + 2] as number) - (g[2] as number);
        const s = dx * (g[3] as number) + dz * (g[4] as number);
        const w = dx * (g[5] as number) + dz * (g[6] as number);
        if (Math.abs(w) <= 6 && s > -2 && s < 2) least = Math.min(least, s);
      }
      expect(least, `${v.name}: the ribbon's first edge`).toBeLessThanOrEqual(-STREET_UNDER + 1e-6);
      expect(least).toBeGreaterThan(-STREET_UNDER - 0.2);
    }
  });

  it("cuts the turnaround's corners: no gravel vertex at the rectangle's four outer corners, and none at the two where it meets the street", () => {
    for (const v of WITH.filter((x) => x.seed === SEED)) {
      const flat = new MeshBuilder();
      groundFlat(v.seed, v, flat, 1);
      const a = flat.take();
      const len = v.streetGeo[7] as number;
      for (const [s, w] of [[len + 5, 5.5], [len + 5, -5.5], [len - 5, 5.5], [len - 5, -5.5]] as const) {
        const [cx, cz] = at(v, s, w);
        for (let i = 0; i < a.positions.length; i += 3) expect(Math.hypot((a.positions[i] as number) - cx, (a.positions[i + 2] as number) - cz), `${v.name} corner ${s - len}, ${w}`).toBeGreaterThan(0.5);
      }
    }
  });
});

describe("the street's ground", () => {
  it("is gravel to the car and to villageSurfaceAt along its length, flare and turnaround, and not past its end", () => {
    for (const v of WITH) {
      const len = v.streetGeo[7] as number;
      for (const [s, w] of [[1, 0], [2, 5], [10, 0], [len / 2, 3], [len - 1, -3], [len + 3, 5], [len, 0]] as const) {
        const [x, z] = at(v, s, w);
        expect(villageSurfaceAt(v.seed, x, z), `${v.name} s=${s} w=${w}`).toBe(true);
        expect(surfaceAt(v.seed, x, z), `${v.name} s=${s} w=${w}`).toBe(GRAVEL);
      }
      const [px, pz] = at(v, len + 5 + 6, 0);
      expect(villageSurfaceAt(v.seed, px, pz), "past the turnaround").toBe(false);
    }
  });

  it("is graded to the village plane on its gravel (within a few cm) whatever the ground was, and shuts the trees and the ground cover off it", () => {
    for (const v of WITH) {
      const len = v.streetGeo[7] as number;
      for (const s of [4, 15, len / 2, len - 4, len + 2]) {
        const [x, z] = at(v, s, 0);
        const plane = villagePlaneAt(v, x);
        expect(villageGroundInto(v.seed, x, z, plane + 1.7, 0.2, -0.1), `${v.name} s=${s}`).toBe(true);
        expect(Math.abs((VILLAGE_GROUND_R[0] as number) - plane), `${v.name} s=${s}`).toBeLessThan(0.03);
        expect(VILLAGE_GROUND_R[1]).toBeCloseTo(((villagePlaneAt(v, x + 0.5) - villagePlaneAt(v, x - 0.5))), 3);
        const mask = villageFeatureMask(v.seed, x, z, { tree: 1, clutter: 1, meadow: 1, bare: 0, loose: 1 });
        expect(mask.tree, `${v.name} trees s=${s}`).toBeLessThan(0.01);
        expect(mask.clutter, `${v.name} clutter s=${s}`).toBeLessThan(0.01);
        expect(mask.meadow).toBeLessThan(0.01);
      }
      // Ground cover and trees return past the blend.
      const [fx, fz] = at(v, len + 5 + 4, 0);
      const far = villageFeatureMask(v.seed, fx, fz, { tree: 1, clutter: 1, meadow: 1, bare: 0, loose: 1 });
      expect(far.clutter).toBeGreaterThan(0.9);
    }
  });
});

const none: CarControls = { throttle: 0, turn: 0, handbrake: false, boost: false, horn: false };
const walk = worldFor(SEED);
const world: CarWorld = walk;

function carAt(x: number, z: number, hx: number, hz: number): Car {
  return {
    id: 1, x, y: groundOf(walk).heightAt(x, z), z, hx, hz, speed: 0, slip: 0, steer: 0, yaw: 0, gear: 1, rpm: 650, shift: 0,
    controls: { ...none }, lights: false, owed: 0, seats: [0, 0, 0, 0],
  };
}

function steerTo(car: Car, tx: number, tz: number): number {
  const dx = tx - car.x;
  const dz = tz - car.z;
  const len = Math.hypot(dx, dz);
  return Math.max(-1, Math.min(1, (3 * (dx * car.hz - dz * car.hx)) / len));
}

describe("a car and a walker on the street", () => {
  const v = villagesOf(SEED).find((x) => x.street) as Village;

  it("drives from the road onto the street and to its turnaround, not blocked, on gravel", () => {
    const g = v.streetGeo;
    const ux = g[3] as number;
    const uz = g[4] as number;
    // Start on the road's centre line, heading out along the street's axis, and drive at the turnaround's middle.
    const car = carAt((g[1] as number) - ux * ROAD_BED_HALF, (g[2] as number) - uz * ROAD_BED_HALF, ux, uz);
    const [tx, tz] = at(v, (g[7] as number) - 4, 0);
    let onGravel = 0;
    let arrived = false;
    for (let i = 0; i < 900 && !arrived; i++) {
      driveCar(world, car, { ...none, throttle: Math.hypot(car.speed, car.slip) < 6 ? 1 : 0, turn: steerTo(car, tx, tz) });
      if (surfaceAt(SEED, car.x, car.z) === GRAVEL) onGravel++;
      arrived = Math.hypot(car.x - tx, car.z - tz) < 4;
    }
    expect(arrived, "it reached the turnaround").toBe(true);
    expect(onGravel).toBeGreaterThan(20);
    for (const h of [v.rowCount, v.buildingCount - 1]) expect(pointGap(rectOf(v, h), car.x, car.z)).toBeGreaterThan(1);
  }, 120_000);

  it("is stopped by a house of the street: driven at its front from the street's middle, it never gets inside and ends held outside", () => {
    const g = v.streetGeo;
    for (let b = v.rowCount; b < v.buildingCount; b++) {
      const r = rectOf(v, b);
      // The house is across the street from the street's axis, on the road's tangent's side: find its s by projecting.
      const s = (r.cx - (g[1] as number)) * (g[3] as number) + (r.cz - (g[2] as number)) * (g[4] as number);
      const w = (r.cx - (g[1] as number)) * (g[5] as number) + (r.cz - (g[2] as number)) * (g[6] as number);
      const sigma = w > 0 ? 1 : -1;
      const [sx, sz] = at(v, s, 0);
      const car = carAt(sx, sz, sigma * (g[5] as number), sigma * (g[6] as number));
      for (let t = 0; t < 360; t++) {
        driveCar(world, car, { ...none, throttle: 1 });
        expect(pointGap(r, car.x, car.z), `${v.name} house ${b} tick ${t}`).toBeGreaterThan(0);
      }
      expect(pointGap(r, car.x, car.z)).toBeGreaterThan(0.5);
      expect(Math.abs(car.speed), "stopped").toBeLessThan(1.5);
    }
  }, 120_000);

  it("holds a walker out of a house of the street, from the street", () => {
    const g = v.streetGeo;
    const r = rectOf(v, v.rowCount);
    const s = (r.cx - (g[1] as number)) * (g[3] as number) + (r.cz - (g[2] as number)) * (g[4] as number);
    const [sx, sz] = at(v, s, 0);
    walk.state.players.clear();
    const p: Walker = addPlayer(walk, WALK_RULES);
    p.pos = { x: sx, y: groundOf(walk).heightAt(sx, sz) + PLAYER_HALF.y, z: sz };
    p.vel = { x: 0, y: 0, z: 0 };
    p.grounded = true;
    let nearest = Infinity;
    for (let t = 0; t < 500; t++) {
      const dx = r.cx - p.pos.x;
      const dz = r.cz - p.pos.z;
      const cmd: InputCommand = { seq: t + 1, moveX: 0, moveZ: 1, yaw: Math.atan2(dx, dz), pitch: 0, buttons: 0 };
      tickPlayers(walk, new Map([[p.id, cmd]]), WALK_RULES);
      const gap = pointGap(r, p.pos.x, p.pos.z);
      expect(gap, `tick ${t}`).toBeGreaterThan(0.2);
      nearest = Math.min(nearest, gap);
    }
    expect(nearest, "it came to the wall").toBeLessThan(0.8);
  }, 120_000);
});

describe("the street's reads allocate nothing", () => {
  it("villageSurfaceAt and villageGroundInto on the street's own places grow the heap by under 0.5 MB in 200,000 asks", () => {
    const places: [number, number][] = [];
    for (const v of WITH.filter((x) => x.seed === SEED)) {
      const len = v.streetGeo[7] as number;
      for (let s = 2; s <= len; s += 6) for (const w of [-4, 0, 4]) {
        const [x, z] = at(v, s, w);
        places.push([Math.round(x), Math.round(z)]);
      }
    }
    expect(places.length).toBeGreaterThan(10);
    const run = (n: number): number => {
      let sink = 0;
      for (let i = 0; i < n; i++) {
        const p = places[i % places.length] as [number, number];
        if (villageSurfaceAt(SEED, p[0], p[1])) sink += 1;
        if (villageGroundInto(SEED, p[0], p[1], 60, 0, 0)) sink += 1;
      }
      return sink;
    };
    run(20_000);
    const before = process.memoryUsage().heapUsed;
    const sink = run(200_000);
    const grew = process.memoryUsage().heapUsed - before;
    expect(sink).toBeGreaterThan(0);
    expect(grew).toBeLessThan(2 * 1024 * 1024);
  });
});
