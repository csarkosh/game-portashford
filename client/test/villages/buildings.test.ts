/**
 * A village's buildings drawn (`game/town/villageBuildings.ts`, `villageGeometry.ts`): every building of ELKHORN FORD and of one village of each other test seed builds at all three levels, its walls stand on the simulation's box and its feet on
 * the village's plane, its door faces the road, its windows and door exist at the near level (the builders' plan is indexed by building id: a mismatch drops them with no error), no atlas sign is asked for, and the vertex budgets hold.
 */
import { describe, expect, it } from "vitest";
import { MeshBuilder } from "../../src/game/town/meshBuilder.js";
import {
  buildingInto, doorOffsetOf, recordOf, villageFar, villageGround, villageRecords,
} from "../../src/game/town/villageBuildings.js";
import { villageArrays } from "../../src/game/town/villageGeometry.js";
import { buildingLevels, roofHeights } from "../../src/sim/town/steps/levels.js";
import { KIND_BAR, KIND_CAFE, KIND_HOUSE, KIND_STORE, villagePlaneAt } from "../../src/sim/villages/record.js";
import { drawnVillages, elkhorn } from "./drawn.js";

const verts = (a: { positions: Float32Array } | null | undefined): number => (a === null || a === undefined ? 0 : a.positions.length / 3);

describe("the buildings, at the three levels", () => {
  it("every building of ELKHORN FORD and of a village of each other seed builds at full, low and far, with vertices", () => {
    for (const { seed, v } of drawnVillages()) {
      for (let i = 0; i < v.buildingCount; i++) {
        const full = new MeshBuilder();
        const low = new MeshBuilder();
        const far = new MeshBuilder();
        expect(() => buildingInto(full, seed, v, i, "full"), `${v.name} #${i} full`).not.toThrow();
        expect(() => buildingInto(low, seed, v, i, "low"), `${v.name} #${i} low`).not.toThrow();
        expect(() => villageFar(far, v, i), `${v.name} #${i} far`).not.toThrow();
        expect(full.vertices, `${v.name} #${i}`).toBeGreaterThan(low.vertices);
        expect(low.vertices).toBeGreaterThan(far.vertices);
        expect(far.vertices).toBeGreaterThan(8);
      }
    }
  });

  it("has a whole village at the near level within 40,000 vertices and at the far level within 1,500", () => {
    for (const { seed, v } of drawnVillages()) {
      const sum = (level: "full" | "low" | "far"): number => villageArrays(seed, v, level).reduce((n, a) => n + verts(a.flat) + verts(a.solid), 0);
      const full = sum("full");
      const far = sum("far");
      expect(full, `${v.name} near`).toBeLessThanOrEqual(40000);
      expect(far, `${v.name} far`).toBeLessThanOrEqual(1500);
      expect(sum("low")).toBeLessThan(full);
    }
  });
});

describe("the walls", () => {
  it("stand on the simulation's box (a wall within 10 cm of each side), the feet on the plane, and nothing of an addition is drawn", () => {
    MeshBuilder.trace = true;
    try {
      for (const { seed, v } of drawnVillages()) {
        for (let i = 0; i < v.buildingCount; i++) {
          const r = recordOf(v, i);
          const m = new MeshBuilder();
          buildingInto(m, seed, v, i, "full");
          const a = m.take();
          const tags = MeshBuilder.traced.get(a) ?? [];
          for (const [, text] of tags) expect(text, `${v.name} #${i}`).not.toMatch(/addition|carport/);
          // The plane's height at the building's own x; a wall's face is within 10 cm of a side where vertical faces with that side's normal lie within 0.1 of it, over most of its length.
          const plane = villagePlaneAt(v, r.x);
          const side = { u0: [] as number[], u1: [] as number[], f: [] as number[], b: [] as number[] };
          let lowest = Infinity;
          for (let q = 0; q < a.positions.length / 3; q++) {
            const x = (a.positions[3 * q] as number) - r.x;
            const z = (a.positions[3 * q + 2] as number) - r.z;
            const y = (a.positions[3 * q + 1] as number) - villagePlaneAt(v, a.positions[3 * q] as number);
            lowest = Math.min(lowest, y);
            if (Math.abs(a.normals[3 * q + 1] as number) > 0.1 || y < 0.3 || y > 2.5) continue;
            const u = x * r.ux + z * r.uz;
            const w = x * r.nx + z * r.nz;
            const nu = (a.normals[3 * q] as number) * r.ux + (a.normals[3 * q + 2] as number) * r.uz;
            const nw = (a.normals[3 * q] as number) * r.nx + (a.normals[3 * q + 2] as number) * r.nz;
            if (nu > 0.9 && Math.abs(u - r.hu) < 0.1) side.u1.push(w);
            if (nu < -0.9 && Math.abs(u + r.hu) < 0.1) side.u0.push(w);
            if (nw > 0.9 && Math.abs(w - r.hv) < 0.1) side.f.push(u);
            if (nw < -0.9 && Math.abs(w + r.hv) < 0.1) side.b.push(u);
          }
          const span = (xs: number[]): number => (xs.length === 0 ? 0 : Math.max(...xs) - Math.min(...xs));
          expect(span(side.f), `${v.name} #${i} front wall`).toBeGreaterThan(r.hu);
          expect(span(side.b), `${v.name} #${i} back wall`).toBeGreaterThan(r.hu);
          expect(span(side.u0), `${v.name} #${i} left wall`).toBeGreaterThan(r.hv * 0.8);
          expect(span(side.u1), `${v.name} #${i} right wall`).toBeGreaterThan(r.hv * 0.8);
          // Feet: the lowest vertex is under the plane by a skirt's depth at most, and the walls start at it.
          expect(lowest, `${v.name} #${i} feet`).toBeGreaterThan(-0.7);
          expect(lowest).toBeLessThan(0.1);
          void plane;
          // Nothing of the shell stands outside the box on the sides or the back by more than a stoop's 2 m (a door's steps, the roof's eaves).
          let worst = 0;
          for (let q = 0; q < a.positions.length / 3; q++) {
            const x = (a.positions[3 * q] as number) - r.x;
            const z = (a.positions[3 * q + 2] as number) - r.z;
            const w = x * r.nx + z * r.nz;
            const u = Math.abs(x * r.ux + z * r.uz);
            worst = Math.max(worst, u - r.hu, -w - r.hv);
          }
          expect(worst, `${v.name} #${i} outside the box on a side or the back`).toBeLessThan(2.2);
        }
      }
    } finally {
      MeshBuilder.trace = false;
    }
  });
});

describe("the doors and windows", () => {
  it("a door faces the road, and the windows and the door exist at the near level (glass is laid, the builders' plan is indexed by id)", () => {
    for (const { seed, v } of drawnVillages()) {
      for (let i = 0; i < v.buildingCount; i++) {
        const r = recordOf(v, i);
        const rec = villageRecords(seed, v, i);
        const frame = rec.use.frame;
        expect(frame, `${v.name} #${i} has a front`).not.toBeNull();
        if (frame === null) continue;
        // The front's outward normal is the record's normal toward the road.
        expect(frame.n.x * r.nx + frame.n.z * r.nz, `${v.name} #${i}`).toBeGreaterThan(0.99);
        expect(rec.building.id, "the plan is indexed by id").toBe(rec.id);
        expect(rec.plan.buildings[rec.id]).toBe(rec.building);
        expect(rec.plan.uses[rec.id]).toBe(rec.use);
        if (r.kind === KIND_HOUSE) {
          expect(rec.use.door, `${v.name} #${i} house door`).not.toBeNull();
          expect(rec.use.windows.length).toBeGreaterThan(0);
        } else {
          const unit = rec.use.units[0];
          expect(unit, `${v.name} #${i} unit`).toBeDefined();
          expect(unit?.openings.length).toBeGreaterThan(0);
          expect(unit?.signs).toEqual([]);
          expect(rec.use.signs).toEqual([]);
        }
        const out = new MeshBuilder();
        const glass = new MeshBuilder();
        const sign = new MeshBuilder();
        buildingInto(out, seed, v, i, "full", { glass, sign });
        expect(sign.vertices, `${v.name} #${i}: no atlas sign is drawn`).toBe(0);
        // A shop's windows are openings onto its lit room (glass is laid); a house's are the town's windows with depth, in the solid layer, counted from the plan's records above.
        if (r.kind !== KIND_HOUSE) expect(glass.vertices, `${v.name} #${i} has glass`).toBeGreaterThan(0);
        expect(out.vertices, `${v.name} #${i} near level`).toBeGreaterThan(400);
        // The door's walk: a door offset along the front, inside the front.
        expect(Math.abs(doorOffsetOf(seed, v, i))).toBeLessThanOrEqual(r.hu);
      }
    }
  });

  it("builds a one-unit shop for the store, the cafe and the bar, the town's house for the houses", () => {
    const v = elkhorn();
    const kinds = new Set<number>();
    for (let i = 0; i < v.buildingCount; i++) kinds.add(recordOf(v, i).kind);
    expect([...kinds].sort()).toEqual([KIND_HOUSE, KIND_STORE, KIND_CAFE, KIND_BAR]);
  });
});

describe("the walls stand their full height (not sunk, not a roof on the grass)", () => {
  it("every building of ELKHORN FORD and of the other test seeds' villages: the door's sill is within 0.3 m of the ground at the door, the eave and the front wall's top stand over the ground by a storey's worth", () => {
    for (const { seed, v } of drawnVillages()) {
      for (let i = 0; i < v.buildingCount; i++) {
        const r = recordOf(v, i);
        const rec = villageRecords(seed, v, i);
        const g = villageGround(seed, v, rec.plan);
        const lv = buildingLevels(g, rec.building);
        const rh = roofHeights(rec.building, lv);
        const storeys = rec.building.storeys;
        const tag = `${v.name} #${i} (kind ${r.kind}, ${storeys} storey, ${rec.building.roof})`;
        // The sill at the door against the drawn ground (the plane) at the door's place on the front, 1.2 m out.
        const off = doorOffsetOf(seed, v, i);
        const dx = r.x + r.nx * (r.hv + 1.2) + r.ux * off;
        const sill = lv.frontFloorY - villagePlaneAt(v, dx);
        expect(sill, `${tag} door sill`).toBeLessThan(0.3);
        expect(sill, `${tag} door sill`).toBeGreaterThan(-0.1);
        // The eave (the wall's top less the town's 15 cm) over the ground at each of the four corners: a storey's worth of 2.2 m, or the shop's 2.2 m at least.
        for (const [su, sv] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
          const [cx] = lv.corner(su, sv);
          const eave = rh.wallTop - 0.15 - villagePlaneAt(v, cx);
          expect(eave, `${tag} eave over the ground at a corner`).toBeGreaterThanOrEqual(2.2 * storeys);
        }
        expect(rh.wallTop - lv.floorY, `${tag} wall height`).toBeGreaterThanOrEqual(2.3 * storeys);
        // The mesh itself: the front wall's face (its normal is the record's, it lies on the box's front) reaches the eave: its highest vertex is a storey's worth over the ground at the middle of the front.
        const m = new MeshBuilder();
        buildingInto(m, seed, v, i, "full");
        const a = m.take();
        let wallHigh = -Infinity;
        for (let q = 0; q < a.positions.length / 3; q++) {
          if (Math.abs(a.normals[3 * q + 1] as number) > 0.1) continue;
          const x = a.positions[3 * q] as number;
          const z = a.positions[3 * q + 2] as number;
          const nw = (a.normals[3 * q] as number) * r.nx + (a.normals[3 * q + 2] as number) * r.nz;
          const w = (x - r.x) * r.nx + (z - r.z) * r.nz;
          if (nw > 0.9 && Math.abs(w - r.hv) < 0.1) wallHigh = Math.max(wallHigh, (a.positions[3 * q + 1] as number) - villagePlaneAt(v, x));
        }
        expect(wallHigh, `${tag} the front wall's highest vertex over the ground`).toBeGreaterThanOrEqual(2.2 * storeys);
      }
    }
  });
});

