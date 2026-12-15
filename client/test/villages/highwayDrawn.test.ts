/**
 * Highway villages drawn (`game/town/villageBuildings.ts`, `villageGeometry.ts`, `villageHighway.ts`, `villageLamps.ts`, `villageWarm.ts`), on the four fixtures (COOPER VALLEY and PARKER MEADOWS of the played world, window 0 and -1, and the seeds' 9-building
 * villages): every building at three levels with its walls on the simulation's box and its feet on the highway's grade at its own z, its door toward the highway, the boards, the lane and shoulder as one continuous gravel at their lift, the paths, the end signs
 * (two-sided, on their items), the lamps (lit at night through the lamp list), and nothing drawn up the cut face (u past 30.3).
 */
import { describe, expect, it } from "vitest";
import { elevationSampleAt } from "@csarkosh/engine/sim/terrain";
import { KNOCK_ALPHA } from "../../src/game/town/paint.js";
import { MeshBuilder, type MeshArrays } from "../../src/game/town/meshBuilder.js";
import { nearestBridgeLamps } from "../../src/game/town/bridgeLamps.js";
import { emptyLampList, fillLamps } from "../../src/game/town/lampLight.js";
import { textRuns } from "../../src/game/town/signFont.js";
import {
  ATLAS_ASKS, BOARD_BAR, BOARD_CAFE, BOARD_STORE, boardWords, buildingInto, doorOffsetOf, recordOf, villageFar, villageGround, villageRecords,
} from "../../src/game/town/villageBuildings.js";
import { LAMP_HEIGHT, PATH_LIFT, SIGN_WIDE, STRIP_LIFT, endSign, endSignSize, groundFlat, groundSolid, lamp, villageArrays } from "../../src/game/town/villageGeometry.js";
import { SHOULDER_FROM, TAPER_ROW, groundItemOf, rowsOf, taperRows } from "../../src/game/town/villageHighway.js";
import { villageLamps, villageLampsNear } from "../../src/game/town/villageLamps.js";
import { forgetWarmed, warmedOf } from "../../src/game/town/villageWarm.js";
import { buildingLevels, roofHeights } from "../../src/sim/town/steps/levels.js";
import { VH_FLAT, VH_K0, VH_LANE_HI, VH_LANE_LO } from "../../src/sim/town/villageTuning.js";
import {
  B_HU, B_HV, B_KIND, B_NX, B_NZ, B_UX, B_UZ, B_X, B_Z, BUILDING_STRIDE, ITEM_LAMP0, ITEM_SIGN_HIGH, ITEM_SIGN_LOW, ITEM_STRIDE, KIND_BAR, KIND_CAFE, KIND_HOUSE, KIND_STORE, PATH_STRIDE,
  highwayCentreAt, villagePlaneAt, type Village,
} from "../../src/sim/villages/record.js";
import { fixtures } from "./highwayCensus.js";

const verts = (a: { positions: Float32Array } | null | undefined): number => (a === null || a === undefined ? 0 : a.positions.length / 3);
/** The drawn ground's height: the highway's grade at the point's own z. */
const plane = (v: Village, x: number, z: number): number => villagePlaneAt(v, x, z);
/** Metres inland of the highway's centre line at the point's z. */
const inland = (v: Village, x: number, z: number): number => x - highwayCentreAt(v, z);

describe("highway villages: the buildings", () => {
  it("every building of the four fixtures builds at full, low and far, with vertices", () => {
    for (const { seed, v } of fixtures()) {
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

  it("a whole village is within 30,000 vertices near and 1,000 far (the counts are printed)", () => {
    for (const { seed, v } of fixtures()) {
      const sum = (level: "full" | "low" | "far"): number => villageArrays(seed, v, level).reduce((n, a) => n + verts(a.flat) + verts(a.solid), 0);
      const full = sum("full");
      const low = sum("low");
      const far = sum("far");
      console.log(`${v.name} (${v.buildingCount} buildings) vertices: near ${full}, low ${low}, far ${far}`);
      expect(full, `${v.name} near`).toBeLessThanOrEqual(30000);
      expect(far, `${v.name} far`).toBeLessThanOrEqual(1000);
      expect(low).toBeLessThan(full);
    }
  });

  it("stand on the simulation's box (a wall within 10 cm of each side), their feet on the highway's grade at the vertex's own z", () => {
    MeshBuilder.trace = true;
    try {
      for (const { seed, v } of fixtures()) {
        for (let i = 0; i < v.buildingCount; i++) {
          const r = recordOf(v, i);
          const m = new MeshBuilder();
          buildingInto(m, seed, v, i, "full");
          const a = m.take();
          const tags = MeshBuilder.traced.get(a) ?? [];
          for (const [, text] of tags) expect(text, `${v.name} #${i}`).not.toMatch(/addition|carport/);
          const side = { u0: [] as number[], u1: [] as number[], f: [] as number[], b: [] as number[] };
          let lowest = Infinity;
          for (let q = 0; q < a.positions.length / 3; q++) {
            const px = a.positions[3 * q] as number;
            const pz = a.positions[3 * q + 2] as number;
            const x = px - r.x;
            const z = pz - r.z;
            const y = (a.positions[3 * q + 1] as number) - plane(v, px, pz);
            lowest = Math.min(lowest, y);
            // The wall's height over the grade at the highest ground under a footprint: a wall on a climb is a step taller at its high end: the heights here are over the ground at the vertex.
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
          expect(lowest, `${v.name} #${i} feet`).toBeGreaterThan(-0.7);
          expect(lowest).toBeLessThan(0.1);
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

  it("each door faces the highway (the front's normal is the record's, toward -x and toward the highway's centre line), windows and doors exist, no atlas sign", () => {
    for (const { seed, v } of fixtures()) {
      for (let i = 0; i < v.buildingCount; i++) {
        const r = recordOf(v, i);
        const rec = villageRecords(seed, v, i);
        const frame = rec.use.frame;
        expect(frame, `${v.name} #${i} has a front`).not.toBeNull();
        if (frame === null) continue;
        expect(frame.n.x * r.nx + frame.n.z * r.nz, `${v.name} #${i}`).toBeGreaterThan(0.99);
        // (The highway's heading is up to 20 degrees off z in the played world: the front faces -x within that.)
        expect(frame.n.x, `${v.name} #${i} faces -x`).toBeLessThan(-0.85);
        // The highway's centre line is on the front's side: the door point is nearer it than the building's middle.
        expect(inland(v, r.x + r.nx * (r.hv + 1), r.z + r.nz * (r.hv + 1))).toBeLessThan(inland(v, r.x, r.z));
        expect(rec.plan.buildings[rec.id]).toBe(rec.building);
        if (r.kind === KIND_HOUSE) expect(rec.use.door, `${v.name} #${i} house door`).not.toBeNull();
        else expect(rec.use.units[0]?.openings.length).toBeGreaterThan(0);
        const out = new MeshBuilder();
        const glass = new MeshBuilder();
        const sign = new MeshBuilder();
        buildingInto(out, seed, v, i, "full", { glass, sign });
        expect(sign.vertices, `${v.name} #${i}: no atlas sign is drawn`).toBe(0);
        if (r.kind !== KIND_HOUSE) expect(glass.vertices, `${v.name} #${i} has glass`).toBeGreaterThan(0);
        expect(out.vertices).toBeGreaterThan(400);
        expect(Math.abs(doorOffsetOf(seed, v, i))).toBeLessThanOrEqual(r.hu);
      }
    }
  });

  it("stand their full height on the climbing plane: the door's sill within 0.3 m of the grade at the door, the eave a storey's worth over the grade at every corner, the front wall to the eave", () => {
    for (const { seed, v } of fixtures()) {
      for (let i = 0; i < v.buildingCount; i++) {
        const r = recordOf(v, i);
        const rec = villageRecords(seed, v, i);
        const g = villageGround(seed, v, rec.plan);
        const lv = buildingLevels(g, rec.building);
        const rh = roofHeights(rec.building, lv);
        const storeys = rec.building.storeys;
        const tag = `${v.name} #${i} (kind ${r.kind}, ${storeys} storey)`;
        const off = doorOffsetOf(seed, v, i);
        const dx = r.x + r.nx * (r.hv + 1.2) + r.ux * off;
        const dz = r.z + r.nz * (r.hv + 1.2) + r.uz * off;
        const sill = lv.frontFloorY - plane(v, dx, dz);
        // The builders put the front floor at the front's middle: a door off the middle stands on a grade of up to 0.05 away from it.
        expect(sill, `${tag} door sill`).toBeLessThan(0.3 + 0.05 * Math.abs(off) + 0.02);
        expect(sill, `${tag} door sill`).toBeGreaterThan(-0.1 - 0.05 * Math.abs(off));
        for (const [su, sv] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
          const [cx, cz] = lv.corner(su, sv);
          expect(rh.wallTop - 0.15 - plane(v, cx, cz), `${tag} eave at a corner`).toBeGreaterThanOrEqual(2.2 * storeys);
        }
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
          if (nw > 0.9 && Math.abs(w - r.hv) < 0.1) wallHigh = Math.max(wallHigh, (a.positions[3 * q + 1] as number) - plane(v, x, z));
        }
        expect(wallHigh, `${tag} the front wall's highest vertex`).toBeGreaterThanOrEqual(2.2 * storeys);
      }
    }
  });

  it("nothing is drawn up the cut face: no vertex over 1.3 m over the grade is past u 30.8 (a roof's eave over the back wall's 29.77), none at all past 31.9 (the face stands from 32), at every level, and none nearer the centre line than the bed's edge", () => {
    let widest = 0;
    for (const { seed, v } of fixtures()) {
      for (const level of ["full", "low", "far"] as const) {
        for (const [item, a] of villageArrays(seed, v, level).entries()) {
          for (const arr of [a.flat, a.solid]) {
            if (arr === null) continue;
            for (let q = 0; q < arr.positions.length / 3; q++) {
              const u = inland(v, arr.positions[3 * q] as number, arr.positions[3 * q + 2] as number);
              widest = Math.max(widest, u);
              // Past 30.3 only the foot of a wall: the town's back landings and units (a grey box 1.1 m tall and 3 m wide, 1.8 m behind the back wall of one cafe) stand on the terrace, which is level to 32.
              const over = (arr.positions[3 * q + 1] as number) - plane(v, arr.positions[3 * q] as number, arr.positions[3 * q + 2] as number);
              if (over > 1.3) expect(u, `${v.name} ${level} a vertex up the face`).toBeLessThanOrEqual(30.8);
              expect(u, `${v.name} ${level} a vertex in the face`).toBeLessThanOrEqual(31.9);
              // Only the ground batch's surveyed crossing and descent can sit
              // on the sea side. The same 5.5 m clearance holds on both sides.
              if (u < 0 && item === v.buildingCount && v.access) {
                const { way, boards } = v.access;
                const x = arr.positions[3 * q]!, z = arr.positions[3 * q + 2]!;
                const distance = (ax: number, az: number, bx: number, bz: number) => {
                  const dx = bx - ax, dz = bz - az;
                  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
                  return Math.hypot(x - ax - t * dx, z - az - t * dz);
                };
                expect(Math.min(distance(boards.x, boards.z, way.hx, way.hz), distance(way.hx, way.hz, way.fx, way.fz))).toBeLessThan(1.5);
                expect(u, `${v.name} ${level} a beach vertex in the bed`).toBeLessThanOrEqual(-5.5);
              } else expect(u, `${v.name} ${level} a vertex in the bed`).toBeGreaterThanOrEqual(5.5);
            }
          }
        }
      }
      expect(VH_FLAT).toBeGreaterThan(30.3);
    }
    console.log(`the widest vertex of any highway village fixture stands ${widest.toFixed(2)} m inland`);
  });
});

describe("highway villages: the boards and the words", () => {
  const TABOO = /beer|\bale\b|lager|wine|liquor|spirits|whisk|vodka|\brum\b|tobacco|cigar|smok|vape|nicotine|lotter|gambl|casino|poker|bet\b|pull.?tab|firearm|\bguns?\b|ammo|rifle|pistol|cannabis|marijuana|\bweed\b|\bpot\b|hemp|420|hunt|\bhall\b|tavern|\bbar\b|\bpub\b|saloon/i;
  const BAR_WORDS = /\bbar\b|tavern/gi;

  it("say exactly GENERAL STORE, CAFE and BAR, one each, lettered in geometry (a slab and a quad for each run), and nothing else", () => {
    expect([BOARD_STORE, BOARD_CAFE, BOARD_BAR]).toEqual(["GENERAL STORE", "CAFE", "BAR"]);
    MeshBuilder.trace = true;
    try {
      for (const { seed, v } of fixtures()) {
        expect(v.kinds.slice(1)).toEqual([1, 1, 1]);
        for (let i = 0; i < v.buildingCount; i++) {
          const r = recordOf(v, i);
          const words = boardWords(r.kind);
          expect(words).toBe(r.kind === KIND_STORE ? "GENERAL STORE" : r.kind === KIND_CAFE ? "CAFE" : r.kind === KIND_BAR ? "BAR" : null);
          const m = new MeshBuilder();
          buildingInto(m, seed, v, i, "full");
          const a = m.take();
          const board = (MeshBuilder.traced.get(a) ?? []).filter(([, t]) => t.includes("boardInto")).length;
          expect(board, `${v.name} #${i}`).toBe(words === null ? 0 : 6 + textRuns(words).length);
        }
      }
    } finally {
      MeshBuilder.trace = false;
    }
  });

  it("the board stands over the openings of the front on the climbing floor, on the wall's face, and the name and every string of every building is clean (BAR only on the bar)", () => {
    let barSeen = 0;
    for (const { seed, v } of fixtures()) {
      expect(v.name, "the name").not.toMatch(TABOO);
      for (let i = 0; i < v.buildingCount; i++) {
        const r = recordOf(v, i);
        const rec = villageRecords(seed, v, i);
        ATLAS_ASKS.record = true;
        ATLAS_ASKS.lines.length = 0;
        const out = new MeshBuilder();
        buildingInto(out, seed, v, i, "full");
        ATLAS_ASKS.record = false;
        const strings: string[] = [rec.building.kind, rec.building.material, rec.building.state, ...ATLAS_ASKS.lines, boardWords(r.kind) ?? ""];
        for (const u of rec.use.units) {
          strings.push(u.tenant?.name ?? "", u.tenant?.trade ?? "", u.interior.type, u.state, ...u.past.map((p) => p.name + p.trade));
          for (const f of u.interior.furnishings) strings.push(f.kind);
          for (const l of u.interior.lights) strings.push(l.kind);
          expect(u.signs).toEqual([]);
        }
        for (const w of rec.use.windows) strings.push(JSON.stringify(w));
        for (const s of strings) expect(r.kind === KIND_BAR ? s.replace(BAR_WORDS, "") : s, `"${s}" of ${v.name} #${i}`).not.toMatch(TABOO);
        expect(rec.use.signs).toEqual([]);
        if (r.kind === KIND_BAR) barSeen++;
        if (boardWords(r.kind) !== null) {
          // The board's slab: its lowest vertex stands over the highest opening's top at the front's floor.
          const a = out.take();
          const lv = buildingLevels(villageGround(seed, v, rec.plan), rec.building);
          let slabLow = Infinity;
          for (let q = 0; q < a.positions.length / 3; q++) {
            const x = a.positions[3 * q] as number;
            const z = a.positions[3 * q + 2] as number;
            const w = (x - r.x) * r.nx + (z - r.z) * r.nz;
            if (Math.abs(w - (r.hv + 0.03)) < 0.04 && Math.abs((a.normals[3 * q] as number) * r.nx + (a.normals[3 * q + 2] as number) * r.nz) > 0.9 && (a.colors[4 * q] as number) < 0.2 && (a.positions[3 * q + 1] as number) > lv.frontFloorY + 2) slabLow = Math.min(slabLow, a.positions[3 * q + 1] as number);
          }
          expect(slabLow, `${v.name} #${i} board over the front's openings`).toBeGreaterThan(lv.frontFloorY + 2.2);
        }
      }
    }
    expect(barSeen).toBe(4);
  });
});

/** The xz triangles of an array laid at `lift` over the plane (within 4 mm), as [ax, az, bx, bz, cx, cz]. */
function laidAt(v: Village, a: MeshArrays, lift: number): number[][] {
  const out: number[][] = [];
  const at = (i: number): [number, number, number] => [a.positions[3 * i] as number, a.positions[3 * i + 1] as number, a.positions[3 * i + 2] as number];
  for (let t = 0; t < a.indices.length; t += 3) {
    const p = [at(a.indices[t] as number), at(a.indices[t + 1] as number), at(a.indices[t + 2] as number)];
    if (p.every((q) => q[2] >= v.zA - 1e-6 && q[2] <= v.zB + 1e-6 && Math.abs(q[1] - plane(v, q[0], q[2]) - lift) < 0.004)) out.push([p[0]![0], p[0]![2], p[1]![0], p[1]![2], p[2]![0], p[2]![2]]);
  }
  return out;
}
const area = (t: number[]): number => Math.abs(((t[2] as number) - (t[0] as number)) * ((t[5] as number) - (t[1] as number)) - ((t[4] as number) - (t[0] as number)) * ((t[3] as number) - (t[1] as number))) / 2;
function inside(tris: number[][], x: number, z: number): boolean {
  for (const t of tris) {
    const [ax, az, bx, bz, cx, cz] = t as [number, number, number, number, number, number];
    const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
    if (Math.abs(d) < 1e-12) continue;
    const l1 = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d;
    const l2 = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d;
    if (l1 >= -1e-6 && l2 >= -1e-6 && 1 - l1 - l2 >= -1e-6) return true;
  }
  return false;
}

describe("highway villages: the gravel's tapered ends", () => {
  /** The flat layer's vertices beyond `zA` (side -1) or `zB` (side 1), with u (metres inland of the centre at the vertex's z), grouped by row z, nearest the end first. */
  function taperVerts(seed: number, v: Village, side: 1 | -1): { z: number; us: number[]; ys: number[]; xs: number[] }[] {
    const flat = new MeshBuilder();
    groundFlat(seed, v, flat);
    const a = flat.take();
    const rows = new Map<number, { z: number; us: number[]; ys: number[]; xs: number[] }>();
    for (let i = 0; i < a.positions.length / 3; i++) {
      const x = a.positions[3 * i] as number;
      const y = a.positions[3 * i + 1] as number;
      const z = a.positions[3 * i + 2] as number;
      if (side < 0 ? !(z < v.zA - 1e-6) : !(z > v.zB + 1e-6)) continue;
      // (The paths and signs lie within the village's own length; anything beyond the ends is the taper's.)
      const key = Math.round(z * 1e4);
      const r = rows.get(key) ?? { z, us: [], ys: [], xs: [] };
      r.us.push(x - highwayCentreAt(v, z));
      r.ys.push(y);
      r.xs.push(x);
      rows.set(key, r);
    }
    return [...rows.values()].sort((p, q) => (side < 0 ? q.z - p.z : p.z - q.z));
  }

  it("goes on beyond each end over the end blend (at least 12 m), the rows at most a metre of z apart", () => {
    for (const { v } of fixtures()) {
      expect(v.weA).toBeGreaterThanOrEqual(12);
      expect(v.weB).toBeGreaterThanOrEqual(12);
      for (const [zEnd, we, dir] of [[v.zA, v.weA, -1], [v.zB, v.weB, 1]] as const) {
        const rows = taperRows(zEnd, we, dir);
        expect(rows[0]).toEqual([zEnd, VH_LANE_HI]);
        expect(Math.abs((rows[rows.length - 1] as [number, number])[0] - (zEnd + dir * we))).toBeLessThan(1e-9);
        for (let i = 1; i < rows.length; i++) expect(Math.abs((rows[i] as [number, number])[0] - (rows[i - 1] as [number, number])[0])).toBeLessThanOrEqual(TAPER_ROW + 1e-9);
      }
    }
  });

  it("narrows monotonically from the full width to under 0.3 m at the tip, none of it seaward of u 5.5 or past the lane's edge", () => {
    for (const { seed, v } of fixtures()) {
      for (const side of [-1, 1] as const) {
        const rows = taperVerts(seed, v, side);
        expect(rows.length, `${v.name} side ${side}`).toBeGreaterThan(10);
        let last = Infinity;
        for (const r of rows) {
          const lo = Math.min(...r.us);
          const hi = Math.max(...r.us);
          expect(lo, `${v.name} z ${r.z}`).toBeGreaterThanOrEqual(5.5);
          expect(hi, `${v.name} z ${r.z}`).toBeLessThanOrEqual(VH_LANE_HI + 1e-3);
          const w = hi - lo;
          expect(w, `${v.name} z ${r.z} width ${w}`).toBeLessThanOrEqual(last + 1e-3);
          last = w;
        }
        expect(Math.max(...(rows[0] as { us: number[] }).us) - Math.min(...(rows[0] as { us: number[] }).us), `${v.name} first row`).toBeGreaterThan(VH_LANE_HI - SHOULDER_FROM - 1);
        const tip = rows[rows.length - 1] as { us: number[] };
        expect(Math.max(...tip.us) - Math.min(...tip.us), `${v.name} tip`).toBeLessThan(0.3);
      }
    }
  });

  it("stands every vertex 3 to 6 cm over the engine's ground at its own point", () => {
    for (const { seed, v } of fixtures()) {
      let n = 0;
      for (const side of [-1, 1] as const) {
        for (const r of taperVerts(seed, v, side)) {
          r.xs.forEach((x, i) => {
            const over = (r.ys[i] as number) - elevationSampleAt(seed, x, r.z).h;
            expect(over, `${v.name} z ${r.z} x ${x}`).toBeGreaterThanOrEqual(0.03 - 1e-4);
            expect(over, `${v.name} z ${r.z} x ${x}`).toBeLessThanOrEqual(0.06);
            n++;
          });
        }
      }
      expect(n, v.name).toBeGreaterThan(40);
    }
  });
});

describe("highway villages: the frontage lane and shoulder", () => {
  it("lie at the gravel's lift over the grade at each vertex's own z, and the paths at theirs, every vertex of the flat layer", () => {
    for (const { seed, v } of fixtures()) {
      const flat = new MeshBuilder();
      groundFlat(seed, v, flat);
      const a = flat.take();
      let gravel = 0;
      let paths = 0;
      for (let i = 0; i < a.positions.length / 3; i++) {
        // (The tapers beyond the ends stand over the engine's ground, not the plane: their own test.)
        const vz = a.positions[3 * i + 2] as number;
        if (vz < v.zA - 1e-6 || vz > v.zB + 1e-6) continue;
        const lift = (a.positions[3 * i + 1] as number) - plane(v, a.positions[3 * i] as number, a.positions[3 * i + 2] as number);
        const isGravel = Math.abs(lift - STRIP_LIFT) < 0.004;
        const isPath = Math.abs(lift - PATH_LIFT) < 0.004;
        expect(isGravel || isPath, `${v.name} vertex ${i} lift ${lift}`).toBe(true);
        if (isGravel) gravel++;
        else paths++;
      }
      expect(gravel).toBeGreaterThan(100);
      expect(paths).toBeGreaterThan(0);
    }
  });

  it("is one continuous ribbon: the centre line of the lane (every metre) and of the shoulder is covered with no gap along the curve, the area is the length by the width (no overlap), and every sim strip's middle is on it", () => {
    for (const { seed, v } of fixtures()) {
      const flat = new MeshBuilder();
      groundFlat(seed, v, flat);
      const tris = laidAt(v, flat.take(), STRIP_LIFT);
      let sum = 0;
      for (const t of tris) sum += area(t);
      const want = (v.zB - v.zA) * (VH_LANE_HI - SHOULDER_FROM);
      expect(Math.abs(sum - want) / want, `${v.name} area ${sum.toFixed(1)} against ${want.toFixed(1)}`).toBeLessThan(0.002);
      let samples = 0;
      for (let z = Math.ceil(v.zA) + 0.01; z < v.zB; z += 1) {
        const cx = highwayCentreAt(v, z);
        for (const u of [SHOULDER_FROM + 0.05, (SHOULDER_FROM + VH_LANE_LO) / 2, VH_LANE_LO - 0.02, VH_LANE_LO + 0.02, (VH_LANE_LO + VH_LANE_HI) / 2, VH_LANE_HI - 0.05]) {
          expect(inside(tris, cx + u, z), `${v.name} z ${z} u ${u}`).toBe(true);
          samples++;
        }
        // Not past either edge.
        expect(inside(tris, cx + SHOULDER_FROM - 0.2, z), `${v.name} z ${z} inside the bed`).toBe(false);
        expect(inside(tris, cx + VH_LANE_HI + 0.2, z), `${v.name} z ${z} past the lane`).toBe(false);
      }
      expect(samples).toBeGreaterThan(900);
      for (let p = 0; p < v.parkingCount; p++) {
        const px = v.parking[p * 15 + 1] as number;
        const pz = v.parking[p * 15 + 2] as number;
        expect(inside(tris, px, Math.min(v.zB - 0.01, Math.max(v.zA + 0.01, pz))), `${v.name} strip ${p}`).toBe(true);
      }
      // The rows follow the bending highway: more rows than strips, none more than 2 m of z apart.
      const rows = rowsOf(v);
      for (let i = 1; i < rows.length; i++) expect((rows[i] as number) - (rows[i - 1] as number)).toBeLessThanOrEqual(2 + 1e-9);
      expect(rows.length).toBeGreaterThan(v.parkingCount);
    }
  });

  it("has a path from each door to the lane's inland edge, 4.5 cm over the grade, covering the sim's strip from 1.6 m out to its end", () => {
    for (const { seed, v } of fixtures()) {
      const flat = new MeshBuilder();
      groundFlat(seed, v, flat);
      const tris = laidAt(v, flat.take(), PATH_LIFT);
      expect(v.pathCount).toBe(v.buildingCount);
      for (let p = 0; p < v.pathCount; p++) {
        const o = p * PATH_STRIDE;
        const dx = v.paths[o + 1] as number;
        const dz = v.paths[o + 2] as number;
        const ex = v.paths[o + 3] as number;
        const ez = v.paths[o + 4] as number;
        const len = Math.hypot(ex - dx, ez - dz);
        for (let t = 1.6; t < len - 0.05; t += 0.2) expect(inside(tris, dx + ((ex - dx) * t) / len, dz + ((ez - dz) * t) / len), `${v.name} path ${p} at ${t}`).toBe(true);
        // Its end is the lane's inland edge: within 0.3 m of u 17.
        expect(Math.abs(inland(v, ex, ez) - VH_LANE_HI), `${v.name} path ${p} end`).toBeLessThan(0.3);
      }
    }
  });
});

function itemMesh(seed: number, v: Village, n: number): MeshArrays {
  const m = new MeshBuilder();
  if ((v.items[n * ITEM_STRIDE + 1] as number) >= ITEM_LAMP0) lamp(m, seed, v, n, 0);
  else endSign(m, seed, v, n, 0);
  return m.take();
}

function inItemBox(v: Village, n: number, x: number, z: number): boolean {
  const o = n * ITEM_STRIDE;
  const dx = x - (v.items[o + 2] as number);
  const dz = z - (v.items[o + 3] as number);
  if ((v.items[o + 1] as number) >= ITEM_LAMP0) return Math.abs(dx) < 0.25 + 1e-6 && Math.abs(dz) < 0.25 + 1e-6;
  const ux = v.items[o + 6] as number;
  const uz = v.items[o + 7] as number;
  return Math.abs(dx * ux + dz * uz) < (v.items[o + 8] as number) + 0.15 && Math.abs(dx * uz - dz * ux) < (v.items[o + 9] as number) + 0.15;
}

describe("highway villages: the end signs and the lamps", () => {
  it("stand on their items (centred, in the turned box, tagged to fall); the plate is 1.4 m across, the name 16 cm or more, lettered on both faces, which look along the highway to either direction's traffic", () => {
    for (const { seed, v } of fixtures()) {
      expect(v.itemCount).toBeGreaterThanOrEqual(5);
      expect(v.junction).toBe(false);
      for (let n = 0; n < v.itemCount; n++) {
        const code = v.items[n * ITEM_STRIDE + 1] as number;
        const x = v.items[n * ITEM_STRIDE + 2] as number;
        const z = v.items[n * ITEM_STRIDE + 3] as number;
        const a = itemMesh(seed, v, n);
        expect(a.positions.length).toBeGreaterThan(0);
        let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, high = 0;
        for (let i = 0; i < a.positions.length / 3; i++) {
          const px = a.positions[3 * i] as number;
          const pz = a.positions[3 * i + 2] as number;
          expect(inItemBox(v, n, px, pz), `${v.name} item ${n} vertex ${i}`).toBe(true);
          expect(a.colors[4 * i + 3], "knock tag").toBeCloseTo(KNOCK_ALPHA, 5);
          x0 = Math.min(x0, px); x1 = Math.max(x1, px); z0 = Math.min(z0, pz); z1 = Math.max(z1, pz);
          high = Math.max(high, a.positions[3 * i + 1] as number);
        }
        expect((x0 + x1) / 2, `${v.name} item ${n}`).toBeCloseTo(x, 1);
        expect((z0 + z1) / 2, `${v.name} item ${n}`).toBeCloseTo(z, 1);
        if (code === ITEM_SIGN_LOW || code === ITEM_SIGN_HIGH) {
          const ux = v.items[n * ITEM_STRIDE + 6] as number;
          const uz = v.items[n * ITEM_STRIDE + 7] as number;
          let across = 0;
          for (let i = 0; i < a.positions.length / 3; i++) across = Math.max(across, Math.abs(((a.positions[3 * i] as number) - x) * uz - ((a.positions[3 * i + 2] as number) - z) * ux));
          expect(across).toBeCloseTo(SIGN_WIDE / 2, 2);
          const { letter, lines } = endSignSize(v.name);
          expect(letter, `${v.name} letters`).toBeGreaterThanOrEqual(0.16);
          // Both faces carry the name: the letters' quads face +axis and -axis, a run of each line on each.
          const runs = lines.reduce((s, l) => s + textRuns(l).length, 0);
          let plus = 0;
          let minus = 0;
          for (let i = 0; i < a.positions.length / 3; i++) {
            const d = (a.normals[3 * i] as number) * ux + (a.normals[3 * i + 2] as number) * uz;
            if (d > 0.99) plus++;
            else if (d < -0.99) minus++;
          }
          expect(plus, `${v.name} +face`).toBeGreaterThanOrEqual(4 * runs);
          expect(minus, `${v.name} -face`).toBeGreaterThanOrEqual(4 * runs);
          // The face's direction is along the highway: the low end's looks down the road (toward -z), the high end's up it; both beyond the village's length and on the highway side of the row (u 8).
          // The face's direction (items 4, 5) is the box's axis, either way along the highway: the low end's looks down the road, the high end's up it.
          const face = (v.items[n * ITEM_STRIDE + 4] as number) * ux + (v.items[n * ITEM_STRIDE + 5] as number) * uz;
          if (code === ITEM_SIGN_LOW) {
            expect(face).toBeCloseTo(-1, 6);
            expect(z).toBeLessThan(v.zA);
          } else {
            expect(face).toBeCloseTo(1, 6);
            expect(z).toBeGreaterThan(v.zB);
          }
          expect(inland(v, x, z)).toBeCloseTo(8, 0);
        } else {
          expect(high).toBeGreaterThan(LAMP_HEIGHT - 1);
          expect(inland(v, x, z)).toBeCloseTo(10.2, 0);
        }
      }
    }
  });

  it("stand on the engine's ground at the item", () => {
    for (const { seed, v } of fixtures()) {
      const m = new MeshBuilder();
      groundSolid(seed, v, m, 0);
      const a = m.take();
      for (let n = 0; n < v.itemCount; n++) {
        const x = v.items[n * ITEM_STRIDE + 2] as number;
        const z = v.items[n * ITEM_STRIDE + 3] as number;
        const ground = elevationSampleAt(seed, x, z).h;
        let low = Infinity;
        for (let i = 0; i < a.positions.length / 3; i++) if (inItemBox(v, n, a.positions[3 * i] as number, a.positions[3 * i + 2] as number)) low = Math.min(low, a.positions[3 * i + 1] as number);
        expect(ground - low, `${v.name} item ${n} foot under the ground`).toBeGreaterThanOrEqual(0.15);
        expect(ground - low).toBeLessThanOrEqual(0.5);
      }
    }
  });

  it("enter the town's lamp list lit at night (02:00: every lamp is on from its own step at dusk) on a first fill with no warm-up job (a village made or reached after the first fill), none at noon, none for the eye in the town", () => {
    for (const { seed, w, v } of fixtures()) {
      forgetWarmed();
      const version = warmedOf(seed, VH_K0 + w);
      expect(version).toBeUndefined();
      const lamps = villageLamps(seed, v);
      expect(lamps.length).toBe(v.itemCount - 2);
      const l0 = lamps[0] as (typeof lamps)[number];
      const ex = l0.x - 6;
      const ez = l0.z + 8;
      const ey = l0.y - 3.5;
      const nearest = nearestBridgeLamps(seed, ex, ey, ez);
      expect(nearest.length, `${v.name}: the village's lamps are in the list at the first fill`).toBeGreaterThan(0);
      expect(nearest.some((l) => l === l0)).toBe(true);
      expect(warmedOf(seed, VH_K0 + w), "the village was taken into the warmed list").toBe(v);
      const out = emptyLampList();
      fillLamps([], ex, ey, ez, 2, out, 24, nearest);
      expect(out.count).toBeGreaterThan(0);
      // (The nearest lamp is the first: the others fall off with their distance from the eye.)
      expect(out.col[3] as number).toBeGreaterThan(0.3);
      // (The list holds float32: 4 mm of resolution 80 km out.)
      expect(out.pos[0]).toBeCloseTo(l0.x, 1);
      expect(out.pos[1]).toBeCloseTo(l0.y, 1);
      expect(out.pos[2]).toBeCloseTo(l0.z, 1);
      const day = emptyLampList();
      fillLamps([], ex, ey, ez, 12, day, 24, nearest);
      expect(day.count).toBe(0);
      // The town's own eye (the office at x 100, z 0): no village's lamps; and an eye far down the highway from the village: none at once.
      expect(villageLampsNear(seed, 100, 0).filter((l) => lamps.includes(l)).length).toBe(0);
      expect(villageLampsNear(seed, ex, v.zA - 3000).filter((l) => lamps.includes(l)).length).toBe(0);
    }
  });

  it("takes the village near the eye into the warmed list as a valley's is (a lookup, nothing made in the list when the eye stands in the town)", () => {
    forgetWarmed();
    const { seed, v } = fixtures()[0] as { seed: number; v: Village };
    // The eye in the town: window 0, but 3.6 km short of the village (z 3,673): nothing adopted.
    expect(villageLampsNear(seed, 100, 0).length).toBe(0);
    expect(warmedOf(seed, VH_K0 + v.window)).toBeUndefined();
    const l0 = (villageLamps(seed, v) as readonly { x: number; z: number }[])[0] as { x: number; z: number };
    expect(villageLampsNear(seed, l0.x - 5, l0.z).length).toBe(v.itemCount - 2);
    expect(warmedOf(seed, VH_K0 + v.window)).toBe(v);
  });
});

describe("highway villages: the ground item", () => {
  it("holds every vertex of the lane, paths, signs and lamps within its radius, and the reach box holds every building's footprint (a bending row is covered)", () => {
    for (const { seed, v } of fixtures()) {
      const g = groundItemOf(v);
      for (const arr of villageArrays(seed, v, "full").slice(v.buildingCount)) {
        for (const a of [arr.flat, arr.solid]) {
          if (a === null) continue;
          for (let i = 0; i < a.positions.length / 3; i++) expect(Math.hypot((a.positions[3 * i] as number) - g.x, (a.positions[3 * i + 2] as number) - g.z), `${v.name} ground vertex`).toBeLessThanOrEqual(g.r);
        }
      }
      for (let i = 0; i < v.buildingCount; i++) {
        const o = i * BUILDING_STRIDE;
        const x = v.buildings[o + B_X] as number;
        const z = v.buildings[o + B_Z] as number;
        const reach = Math.hypot(v.buildings[o + B_HU] as number, v.buildings[o + B_HV] as number);
        expect(x - reach).toBeGreaterThanOrEqual(v.xLo - 1);
        expect(x + reach).toBeLessThanOrEqual(v.xHi + 1);
        expect(z - reach).toBeGreaterThanOrEqual(v.zLo - 1);
        expect(z + reach).toBeLessThanOrEqual(v.zHi + 1);
        void B_KIND; void B_NX; void B_NZ; void B_UX; void B_UZ;
      }
    }
  });
});
