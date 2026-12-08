/**
 * A forest light's mesh (`game/forest/lightGeometry.ts`): a few quads of a glowing pane or lens, well formed, on the window, lantern or cab it belongs to, carrying the glow and the night code asked of it (read back from the surface
 * floats `meshBuilder.ts` documents: 12 a vertex, the glow third, the hours' code tenth), lit from dusk to dawn and out at noon, and in front of the static dark pane.
 */
import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { cabinPlan } from "../../src/sim/forest/cabin.js";
import { campPlan } from "../../src/sim/forest/camp.js";
import { tablePlan } from "../../src/sim/forest/table.js";
import { towerPlan } from "../../src/sim/forest/tower.js";
import type { MeshArrays } from "../../src/game/town/meshBuilder.js";
import { SURFACE_FLOATS } from "../../src/game/town/meshBuilder.js";
import { nightShare } from "../../src/game/town/hours.js";
import { PORCH_GLOW } from "../../src/game/town/windowNight.js";
import { cabinArrays, cabinWindow } from "../../src/game/forest/cabinGeometry.js";
import { lanternGlassAt } from "../../src/game/forest/campGeometry.js";
import { cabCentre, towerArrays } from "../../src/game/forest/towerGeometry.js";
import { LAMP_GLASS_R, lampGlassAt } from "../../src/game/forest/tableGeometry.js";
import { CABIN_GLOW, CAMP_GLOW, LAMP_LENS_R, LIGHT_CODE, TOWER_GLOW, lightArrays, lightSlices } from "../../src/game/forest/lightGeometry.js";
import { cabinLight, campLight, tableLight, towerLight, type ForestLight } from "../../src/game/forest/lights.js";
import { ALL_SEEDS } from "../town/estuaryZones.js";

const SEEDS = ALL_SEEDS.slice(0, 6);
const GLOW_AT = 3;
const HOURS_AT = 10;

type Lit = { light: ForestLight };
function first(kind: 1 | 2 | 3 | 4, n: number): Lit[] {
  const out: Lit[] = [];
  for (const seed of SEEDS) {
    if (kind === 4) {
      for (let i = 0; i < 40 && out.length < n; i++) {
        for (let j = -40; j < 40 && out.length < n; j++) {
          const p = tablePlan(seed, i, j);
          if (p !== null) out.push({ light: tableLight(p, seed, i, j) });
        }
      }
      if (out.length >= n) break;
      continue;
    }
    if (kind === 3) {
      for (let i = 0; i < 12 && out.length < n; i++) {
        for (let j = -6; j < 6 && out.length < n; j++) {
          const p = towerPlan(seed, i, j);
          const l = p === null ? null : towerLight(p, seed, i, j);
          if (l !== null) out.push({ light: l });
        }
      }
    } else {
      for (let i = 0; i < 40 && out.length < n; i++) {
        for (let j = -40; j < 40 && out.length < n; j++) {
          const l = kind === 1 ? (() => { const p = cabinPlan(seed, i, j); return p === null ? null : cabinLight(p, seed, i, j); })() : (() => { const p = campPlan(seed, i, j); return p === null ? null : campLight(p, seed, i, j); })();
          if (l !== null) out.push({ light: l });
        }
      }
    }
    if (out.length >= n) break;
  }
  return out;
}

function solidOf(light: ForestLight): MeshArrays {
  const a = lightArrays(light);
  expect(a.flat ?? null).toBeNull();
  expect(a.solid).not.toBeNull();
  return a.solid as MeshArrays;
}

function wellFormed(a: MeshArrays): void {
  const v = a.positions.length / 3;
  expect(v).toBeGreaterThan(3);
  expect(v).toBeLessThan(120);
  expect(a.normals.length).toBe(v * 3);
  expect(a.colors.length / v).toBeGreaterThanOrEqual(3);
  expect(a.uvs.length).toBe(v * 2);
  expect(a.surface.length).toBe(v * SURFACE_FLOATS);
  expect(a.indices.length % 3).toBe(0);
  for (let k = 0; k < a.indices.length; k++) expect(a.indices[k] as number).toBeLessThan(v);
  for (const x of a.positions) expect(Number.isFinite(x)).toBe(true);
  for (const x of a.normals) expect(Number.isFinite(x)).toBe(true);
}

/** The static meshes' vertices with the normal `(nx, nz)`, within `lateral` of the point, and how far in front of the point along the normal each is. */
function staticOffsets(a: MeshArrays | null, p: readonly [number, number, number], nx: number, nz: number, lateral: number): number[] {
  const out: number[] = [];
  if (a === null) return out;
  for (let k = 0; k < a.positions.length / 3; k++) {
    if ((a.normals[3 * k] as number) * nx + (a.normals[3 * k + 2] as number) * nz < 0.98) continue;
    const dx = (a.positions[3 * k] as number) - p[0];
    const dy = (a.positions[3 * k + 1] as number) - p[1];
    const dz = (a.positions[3 * k + 2] as number) - p[2];
    const off = dx * nx + dz * nz;
    if (Math.hypot(dx - nx * off, dy, dz - nz * off) > lateral) continue;
    out.push(off);
  }
  return out;
}

describe("a cabin's light", () => {
  const cabins = first(1, 3);
  it("is one pane inside the window's frame, well formed and under 120 vertices", () => {
    expect(cabins.length).toBeGreaterThan(1);
    for (const { light } of cabins) {
      const a = solidOf(light);
      wellFormed(a);
      expect(a.positions.length / 3).toBe(4);
      const w = cabinWindow(light.cabin as NonNullable<ForestLight["cabin"]>);
      for (let k = 0; k < 4; k++) {
        const dx = (a.positions[3 * k] as number) - w.x;
        const dy = (a.positions[3 * k + 1] as number) - w.y;
        const dz = (a.positions[3 * k + 2] as number) - w.z;
        expect(Math.hypot(dx, dy, dz), "a corner of a 0.78 m pane (0.55 m from its middle) and 6 cm out").toBeLessThan(0.6);
        // Inside the opening's width and height (the glass is 0.78 across, 0.39 from the middle), out of the wall.
        expect(Math.abs(dx * w.ax + dz * w.az)).toBeLessThanOrEqual(w.half + 1e-3);
        expect(Math.abs(dy)).toBeLessThanOrEqual(w.half + 1e-3);
        expect(dx * w.nx + dz * w.nz).toBeCloseTo(0.06, 2);
        // It faces out.
        expect((a.normals[3 * k] as number) * w.nx + (a.normals[3 * k + 2] as number) * w.nz).toBeGreaterThan(0.99);
      }
    }
  });

  it("carries the glow and the night code asked, lit at night and out at noon", () => {
    for (const { light } of cabins) {
      const a = solidOf(light);
      for (let k = 0; k < a.positions.length / 3; k++) {
        expect(a.surface[k * SURFACE_FLOATS + GLOW_AT]).toBeCloseTo(CABIN_GLOW, 6);
        expect(a.surface[k * SURFACE_FLOATS + HOURS_AT]).toBe(LIGHT_CODE);
      }
    }
    expect(CABIN_GLOW).toBeGreaterThan(0);
    expect(nightShare(LIGHT_CODE, 23)).toBe(1);
    expect(nightShare(LIGHT_CODE, 12)).toBe(0);
    expect(nightShare(LIGHT_CODE, 3)).toBe(1);
    expect(nightShare(LIGHT_CODE, 19)).toBe(1);
  });

  it("stands in front of the static dark pane of both forms, and there is one to stand in front of", () => {
    for (const { light } of cabins) {
      const plan = light.cabin as NonNullable<ForestLight["cabin"]>;
      const w = cabinWindow(plan);
      const a = solidOf(light);
      const mine: [number, number, number] = [w.x, w.y, w.z];
      const lightOffs = staticOffsets(a, mine, w.nx, w.nz, 0.7);
      expect(lightOffs.length).toBe(4);
      const farPane = staticOffsets(cabinArrays(plan, 1).solid, mine, w.nx, w.nz, 0.7).filter((o) => o > 0.01 && o < 0.05);
      expect(farPane.length, "the far form's dark quad").toBeGreaterThanOrEqual(4);
      // (What stands further out than 20 cm is something else: a barrel, a chair.)
      const nearAll = staticOffsets(cabinArrays(plan, 0).solid, mine, w.nx, w.nz, 0.7).filter((o) => o > -0.2 && o < 0.2);
      for (const o of lightOffs) {
        for (const f of farPane) expect(o - f).toBeGreaterThan(0.025);
        for (const n of nearAll) expect(o - n, "the near form's frame, mullions and glass").toBeGreaterThan(0.025);
      }
    }
  });
});

describe("a camp's light", () => {
  const camps = first(2, 6);
  it("is a six-sided lens round the lantern's glass: well formed, under 120 vertices, within 0.2 m of the lantern", () => {
    expect(camps.length).toBeGreaterThan(2);
    for (const { light } of camps) {
      const a = solidOf(light);
      wellFormed(a);
      const plan = light.camp as NonNullable<ForestLight["camp"]>;
      const t = plan.things.find((q) => q.kind === 4 && !q.tipped) as NonNullable<ReturnType<typeof plan.things.find>>;
      const g = lanternGlassAt(plan, t);
      for (let k = 0; k < a.positions.length / 3; k++) {
        expect(Math.hypot((a.positions[3 * k] as number) - g.x, (a.positions[3 * k + 1] as number) - g.y, (a.positions[3 * k + 2] as number) - g.z)).toBeLessThan(0.2);
      }
    }
  });

  it("carries a porch light's glow and the night code, lit at night and out at noon", () => {
    for (const { light } of camps) {
      const a = solidOf(light);
      for (let k = 0; k < a.positions.length / 3; k++) {
        expect(a.surface[k * SURFACE_FLOATS + GLOW_AT]).toBeCloseTo(PORCH_GLOW, 6);
        expect(a.surface[k * SURFACE_FLOATS + HOURS_AT]).toBe(LIGHT_CODE);
      }
    }
    expect(CAMP_GLOW).toBe(PORCH_GLOW);
    expect(PORCH_GLOW).toBeGreaterThanOrEqual(1);
  });

  it("covers the lantern's glass box: every corner of the box is inside the lens's hexagon (1.5 cm proud at the flats)", () => {
    for (const { light } of camps) {
      const a = solidOf(light);
      const plan = light.camp as NonNullable<ForestLight["camp"]>;
      const t = plan.things.find((q) => q.kind === 4 && !q.tipped) as NonNullable<ReturnType<typeof plan.things.find>>;
      const g = lanternGlassAt(plan, t);
      let ymin = Infinity;
      let ymax = -Infinity;
      let rmin = Infinity;
      for (let k = 0; k < a.positions.length / 3; k++) {
        const y = a.positions[3 * k + 1] as number;
        ymin = Math.min(ymin, y);
        ymax = Math.max(ymax, y);
        rmin = Math.min(rmin, Math.hypot((a.positions[3 * k] as number) - g.x, (a.positions[3 * k + 2] as number) - g.z));
      }
      expect(ymin).toBeLessThan(g.y - 0.08);
      expect(ymax).toBeGreaterThan(g.y + 0.08);
      expect(rmin).toBeGreaterThan(0.07);
    }
  });
});

describe("a table's light", () => {
  const tables = first(4, 6);
  it("is a six-sided lens round the lamp's chimney: well formed, under 120 vertices, within 0.2 m of the lamp, about 13 cm across its flats and 24 cm tall", () => {
    expect(tables.length).toBe(6);
    for (const { light } of tables) {
      const a = solidOf(light);
      wellFormed(a);
      const g = lampGlassAt(light.table as NonNullable<ForestLight["table"]>);
      let ymin = Infinity;
      let ymax = -Infinity;
      let rmin = Infinity;
      let rmax = 0;
      for (let k = 0; k < a.positions.length / 3; k++) {
        const dx = (a.positions[3 * k] as number) - g.x;
        const dz = (a.positions[3 * k + 2] as number) - g.z;
        expect(Math.hypot(dx, (a.positions[3 * k + 1] as number) - g.y, dz)).toBeLessThan(0.2);
        const y = a.positions[3 * k + 1] as number;
        ymin = Math.min(ymin, y);
        ymax = Math.max(ymax, y);
        rmin = Math.min(rmin, Math.hypot(dx, dz));
        rmax = Math.max(rmax, Math.hypot(dx, dz));
      }
      // The glass is 22 cm tall; the lens 1 cm over each end, and a hexagon of circumradius `LAMP_LENS_R` whose flats are 1.2 cm proud of the chimney's.
      expect(ymax - ymin).toBeCloseTo(0.24, 3);
      expect(ymin).toBeLessThan(g.y - 0.11);
      expect(ymax).toBeGreaterThan(g.y + 0.11);
      expect(Math.abs(rmax - LAMP_LENS_R)).toBeLessThan(0.002);
      expect(rmin * 2).toBeGreaterThan(0.12);
      expect(rmin).toBeGreaterThan(LAMP_GLASS_R * 0.866 + 0.011);
    }
  });

  it("carries the tower's glow and the camp lantern's hours, lit at night and out at noon", () => {
    expect(TOWER_GLOW).toBeGreaterThanOrEqual(1);
    for (const { light } of tables) {
      const a = solidOf(light);
      for (let k = 0; k < a.positions.length / 3; k++) {
        expect(a.surface[k * SURFACE_FLOATS + GLOW_AT]).toBeCloseTo(TOWER_GLOW, 6);
        expect(a.surface[k * SURFACE_FLOATS + HOURS_AT]).toBe(LIGHT_CODE);
      }
    }
    expect(nightShare(LIGHT_CODE, 23)).toBe(1);
    expect(nightShare(LIGHT_CODE, 12)).toBe(0);
  });
});

describe("a tower's light", () => {
  const towers = first(3, 4);
  it("is a pane over each window bay: eleven in all (three on three sides, two on the door's), well formed and under 120 vertices", () => {
    expect(towers.length).toBeGreaterThan(1);
    for (const { light } of towers) {
      const a = solidOf(light);
      wellFormed(a);
      expect(a.positions.length / 3).toBe(11 * 4);
      const c = cabCentre(light.tower as NonNullable<ForestLight["tower"]>);
      for (let k = 0; k < a.positions.length / 3; k++) {
        expect(Math.hypot((a.positions[3 * k] as number) - c.x, (a.positions[3 * k + 1] as number) - c.y, (a.positions[3 * k + 2] as number) - c.z)).toBeLessThan(2.2);
      }
    }
  });

  it("carries the tower's glow and the night code, lit at night and out at noon", () => {
    for (const { light } of towers) {
      const a = solidOf(light);
      for (let k = 0; k < a.positions.length / 3; k++) {
        expect(a.surface[k * SURFACE_FLOATS + GLOW_AT]).toBeCloseTo(TOWER_GLOW, 6);
        expect(a.surface[k * SURFACE_FLOATS + HOURS_AT]).toBe(LIGHT_CODE);
      }
    }
    expect(TOWER_GLOW).toBeGreaterThan(0);
  });

  it("stands 3 cm in front of the far form's window band on every side, and in front of the near form's wall and mullions", () => {
    for (const { light } of towers) {
      const plan = light.tower as NonNullable<ForestLight["tower"]>;
      const a = solidOf(light);
      const c = cabCentre(plan);
      const far = towerArrays(plan, 1).solid;
      const near = towerArrays(plan, 0).solid;
      for (const [nx, nz] of [[plan.fx, plan.fz], [-plan.fz, plan.fx], [-plan.fx, -plan.fz], [plan.fz, -plan.fx]] as const) {
        const mine = staticOffsets(a, [c.x, c.y, c.z], nx, nz, 2).filter((o) => o > 0);
        expect(mine.length).toBeGreaterThan(0);
        const band = staticOffsets(far, [c.x, c.y, c.z], nx, nz, 1.5).filter((o) => o > 1.5 && o < 1.55);
        expect(band.length, "the far form's band").toBeGreaterThanOrEqual(4);
        for (const o of mine) for (const b of band) expect(o - b).toBeCloseTo(0.03, 3);
        for (const n of staticOffsets(near, [c.x, c.y, c.z], nx, nz, 1.5).filter((o) => o > 1.0 && o < 1.7)) {
          for (const o of mine) expect(o - n).toBeGreaterThan(0.02);
        }
      }
    }
  });
});

describe("the slices", () => {
  it("give the same arrays as lightArrays, in the scheduler's shape", () => {
    const l = (first(1, 1)[0] as Lit).light;
    const it = lightSlices(l);
    let r = it.next();
    while (r.done !== true) r = it.next();
    expect(r.value.solid?.positions).toEqual(solidOf(l).positions);
    expect(r.value.flat ?? null).toBeNull();
  });
});
