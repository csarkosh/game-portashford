/**
 * The adit drawn (`game/forest/mineGeometry.ts`) over the mines of `mines.ts` and both levels: arrays well formed, vertex budgets (near at most 7,000, far at most 300), the closure a group of its own (in the second set of six, the black
 * end wall of the decline behind it, or the black backing in the last set where no decline fits), the dump's top at the sill and its skirt on the real ground, the mound's ring on the ground, every face wound outward (none lit from behind), no two faces of one look within the depth buffer's reach, the far form
 * standing where the near does, the same bytes twice, and the variants unlike one another.
 */
import "../../src/terrain.js";
import { elevationSampleAt } from "@csarkosh/engine/sim/terrain";
import { describe, expect, it } from "vitest";
import { BACKING_COL, LOWER_BOARD, MINE_FAR_MOST, MINE_NEAR_MOST, STAIN_COL, capTop, footY, joinArrays, mineArrays, mineGroups, moundGrid, vertexCount, type MeshArrays } from "../../src/game/forest/mineGeometry.js";
import { frameCx } from "../../src/game/forest/cabinGeometry.js";
import { MeshBuilder } from "../../src/game/town/meshBuilder.js";
import { BACKING_F, CLOSURE_F, LIP_OVER, OPEN_H, OPEN_W, POST_R, SET_F, SKIRT_N, dumpHalf, type MinePlan } from "../../src/sim/forest/mine.js";
import { deviation } from "../roadside/deviation.js";
import { trianglesOf, type Tri } from "../townWorld/nearPlanes.js";
import { unsafePatches } from "../townWorld/townFaces.js";
import { manyMines, type FoundMine } from "./mines.js";
import { minePlan } from "../../src/sim/forest/mine.js";
import { ALL_SEEDS } from "../town/estuaryZones.js";

const MINES: FoundMine[] = manyMines();
const nearOf = (p: MinePlan): MeshArrays => mineArrays(p, 0).solid as MeshArrays;
const farOf = (p: MinePlan): MeshArrays => mineArrays(p, 1).solid as MeshArrays;

function wellFormed(a: MeshArrays): void {
  const n = a.positions.length / 3;
  expect(a.normals.length).toBe(n * 3);
  expect(a.colors.length).toBe(n * 4);
  expect(a.uvs.length).toBe(n * 2);
  expect(a.surface.length).toBe(n * 12);
  expect(a.indices.length % 3).toBe(0);
  for (let i = 0; i < a.indices.length; i++) expect(a.indices[i] as number).toBeLessThan(n);
  for (const arr of [a.positions, a.normals, a.colors, a.uvs, a.surface]) for (let i = 0; i < arr.length; i++) if (!Number.isFinite(arr[i] as number)) throw new Error("not finite");
  for (let i = 0; i < n; i++) {
    const l = Math.hypot(a.normals[i * 3] as number, a.normals[i * 3 + 1] as number, a.normals[i * 3 + 2] as number);
    if (Math.abs(l - 1) > 1e-3) throw new Error(`normal ${l}`);
  }
}

const key = (a: MeshArrays): string => {
  let h = 2166136261;
  for (const arr of [a.positions, a.normals, a.indices]) {
    const u = new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength);
    for (let i = 0; i < u.length; i++) h = Math.imul(h ^ (u[i] as number), 16777619);
  }
  return `${a.positions.length}:${h >>> 0}`;
};

type V = { s: number; f: number; y: number; r: number; g: number; b: number; a: number };
/** A vertex of a mesh in the mine's frame: `s` across, `f` out from P, `y` over the sill. */
function* local(a: MeshArrays | null, p: MinePlan): Generator<V> {
  if (a === null) return;
  for (let i = 0; i < a.positions.length / 3; i++) {
    const dx = (a.positions[i * 3] as number) - p.x;
    const dz = (a.positions[i * 3 + 2] as number) - p.z;
    yield { s: -dx * p.fz + dz * p.fx, f: dx * p.fx + dz * p.fz, y: (a.positions[i * 3 + 1] as number) - p.sill, r: a.colors[i * 4] as number, g: a.colors[i * 4 + 1] as number, b: a.colors[i * 4 + 2] as number, a: a.colors[i * 4 + 3] as number };
  }
}
const land = (p: MinePlan, s: number, f: number): number => elevationSampleAt(p.seed, p.x - p.fz * s + p.fx * f, p.z + p.fx * s + p.fz * f).h;

describe("an adit's mesh", () => {
  it("is well formed at both levels, within the vertex budgets (near at most 7,000, far at most 300)", () => {
    let worstNear = 0;
    let worstFar = 0;
    for (const { plan: p } of MINES) {
      const n = nearOf(p);
      const f = farOf(p);
      wellFormed(n);
      wellFormed(f);
      worstNear = Math.max(worstNear, vertexCount(n));
      worstFar = Math.max(worstFar, vertexCount(f));
      expect(vertexCount(n), `v${p.variant}`).toBeGreaterThan(1200);
      expect(vertexCount(n)).toBeLessThanOrEqual(MINE_NEAR_MOST);
      expect(vertexCount(f)).toBeLessThanOrEqual(MINE_FAR_MOST);
      expect(vertexCount(f)).toBeGreaterThan(60);
    }
    process.stderr.write(`mine vertices: worst near ${worstNear}, worst far ${worstFar}\n`);
  }, 280_000);

  it("is the same bytes built twice", () => {
    for (const { plan: p } of MINES.slice(0, 6)) {
      expect(key(nearOf(p))).toBe(key(nearOf(p)));
      expect(key(farOf(p))).toBe(key(farOf(p)));
    }
  }, 280_000);

  it("keeps the closure a group of its own, across the second set and nothing else, the stream's mesh the two joined, the far form with none", () => {
    for (const { plan: p } of MINES) {
      const g = mineGroups(p, 0);
      expect(g.boards, "the closure").not.toBeNull();
      expect(g.body, "the rest").not.toBeNull();
      for (const v of local(g.boards, p)) {
        expect(v.f, `v${p.variant} closure ${p.closure}: in front of the second set's middle`).toBeGreaterThan(CLOSURE_F - 0.05);
        expect(v.f).toBeLessThan(CLOSURE_F + 1.6);
        expect(Math.abs(v.s)).toBeLessThanOrEqual(1.1);
        expect(v.y).toBeGreaterThanOrEqual(-0.1);
        expect(v.y).toBeLessThanOrEqual(OPEN_H + 0.1);
      }
      // Nothing of the body hangs across the opening between the posts and above the track (the rails and ties run through it).
      for (const v of local(g.body, p)) {
        const inBox = Math.abs(v.s) < 0.55 && v.f > CLOSURE_F + POST_R && v.f < CLOSURE_F + POST_R + 0.2 && v.y > 0.3 && v.y < OPEN_H - 0.1;
        expect(inBox, `v${p.variant}: a body vertex at (${v.s.toFixed(2)}, ${v.f.toFixed(2)}, ${v.y.toFixed(2)}) across the opening`).toBe(false);
      }
      const joined = joinArrays(g.body, g.boards) as MeshArrays;
      expect(key(joined)).toBe(key(nearOf(p)));
      expect(mineGroups(p, 1).boards).toBeNull();
    }
    expect(new Set(MINES.map((m) => m.plan.closure)).size).toBe(2);
  }, 280_000);

  it("takes a boarded mine's lower boards off: none stands under 1.25 m, the same boards are drawn, each fallen one lies on the collar's floor inside its width, and no two faces about the closure are within the depth buffer's reach", () => {
    const boarded: MinePlan[] = [];
    for (const seed of ALL_SEEDS) {
      for (let i = 0; i < 12 && boarded.length < 30; i++) {
        for (let j = -6; j < 6 && boarded.length < 30; j++) {
          const plan = minePlan(seed, i, j);
          if (plan !== null && plan.closure === 0) boarded.push(plan);
        }
      }
    }
    expect(boarded.length).toBe(30);
    let laid = 0;
    let standing = 0;
    for (const p of boarded) {
      const g = mineGroups(p, 0);
      const verts = [...local(g.boards, p)];
      // A lying board is a box of five faces (20 vertices), a standing one a slab of four (16), in the plan's order.
      const lyingOf = (b: MinePlan["boards"][number]): boolean => b.fallen || b.y < LOWER_BOARD;
      expect(verts.length, `v${p.variant}: the same boards drawn`).toBe(p.boards.reduce((n, b) => n + (lyingOf(b) ? 20 : 16), 0));
      let at = 0;
      for (const b of p.boards) {
        const n = lyingOf(b) ? 20 : 16;
        const vs = verts.slice(at, at + n);
        at += n;
        if (lyingOf(b)) {
          laid++;
          const low = Math.min(...vs.map((v) => v.y));
          expect(low, "on the floor").toBeGreaterThanOrEqual(-0.001);
          expect(low).toBeLessThanOrEqual(0.02);
          expect(Math.max(...vs.map((v) => v.y))).toBeLessThan(0.4);
          for (const v of vs) {
            expect(Math.abs(v.s), "inside the collar's width").toBeLessThanOrEqual(OPEN_W / 2 + 0.02);
            expect(v.f).toBeGreaterThan(CLOSURE_F);
            expect(v.f).toBeLessThan(CLOSURE_F + 1.6);
          }
        } else {
          standing++;
          expect(vs.reduce((m, v) => m + v.y, 0) / n, "a standing board's centre").toBeGreaterThanOrEqual(LOWER_BOARD - 1e-6);
        }
      }
      // The backing sheet behind the closure is the body's, and stays.
      expect(g.body, "the body").not.toBeNull();
      const tris: Tri[] = [];
      const all = nearOf(p);
      const shifted = new Float32Array(all.positions.length);
      for (let i = 0; i < shifted.length; i += 3) {
        shifted[i] = (all.positions[i] as number) - p.x;
        shifted[i + 1] = all.positions[i + 1] as number;
        shifted[i + 2] = (all.positions[i + 2] as number) - p.z;
      }
      trianglesOf({ ...all, positions: shifted }, "solid", tris);
      const found = unsafePatches({ tris, seed: p.seed, detail: "full", vertices: 0, triangles: 0 } as never, (x, z) => elevationSampleAt(p.seed, x + p.x, z + p.z).h, -100);
      expect(found.found.filter((f) => f.patch.area >= 0.0025 && f.patch.at[0]! * p.fx + f.patch.at[2]! * p.fz > CLOSURE_F - 0.2 && f.patch.at[0]! * p.fx + f.patch.at[2]! * p.fz < CLOSURE_F + 1.8).length, `v${p.variant}: faces too near one another: ${found.found.map((f) => `${(f.patch.area * 1e4).toFixed(0)}cm2 at s ${(-f.patch.at[0]! * p.fz + f.patch.at[2]! * p.fx).toFixed(2)} f ${(f.patch.at[0]! * p.fx + f.patch.at[2]! * p.fz).toFixed(2)} y ${(f.patch.at[1]! - p.sill).toFixed(3)} gap ${f.patch.gap.toFixed(4)}`).join("; ")}`).toBe(0);
    }
    expect(laid).toBeGreaterThan(30);
    expect(standing).toBeGreaterThan(0);
  }, 280_000);

  it("has the black backing across the opening (in the last set where no decline fits, as the decline's end wall where one does), and the collar's inner faces dark", () => {
    for (const { plan: p } of MINES) {
      const g = mineGroups(p, 0);
      const dark = [...local(g.body, p)].filter((v) => Math.abs(v.r - BACKING_COL[0]) < 1e-4 && Math.abs(v.g - BACKING_COL[1]) < 1e-4 && Math.abs(v.b - BACKING_COL[2]) < 1e-4);
      if (p.decline === null) {
        const back = dark.filter((v) => Math.abs(v.f - BACKING_F) < 2e-3 && Math.abs(Math.abs(v.s) - 0.7) < 2e-3 && v.y >= -2e-3 && v.y <= OPEN_H + 2e-3);
        expect(back.length, `v${p.variant}: the backing's corners`).toBe(4);
        expect(Math.max(...back.map((v) => v.y))).toBeCloseTo(OPEN_H, 3);
        expect(dark.length, "walls and roof as well").toBeGreaterThanOrEqual(16);
      } else {
        const dc = p.decline;
        const end = dark.filter((v) => Math.abs(v.f - dc.f1) < 2e-3 && Math.abs(Math.abs(v.s) - 0.7) < 2e-3);
        for (const sg of [-1, 1]) for (const dy of [0, OPEN_H + 0.03]) expect(end.some((v) => Math.abs(v.s - sg * 0.7) < 2e-3 && Math.abs(v.y - (dc.y1 - p.sill + dy)) < 2e-3), `v${p.variant}: the end wall's corner (${sg}, ${dy})`).toBe(true);
        expect(dark.length, "the last stretch as well").toBeGreaterThanOrEqual(16);
      }
    }
  }, 280_000);

  it("lays the dump's top at the sill, and the skirt from the top's edge to the land: the foot on the ground (or on the side's line), none under it", () => {
    for (const { plan: p } of MINES) {
      const a = nearOf(p);
      let top = 0;
      const all = [...local(a, p)];
      for (const v of all) if (Math.abs(v.y) < 2e-3 && v.f > 2.5 && v.f < p.len + 0.01 && Math.abs(v.s) <= dumpHalf(p.len, Math.min(Math.max(v.f, 0), p.len)) + 1e-3) top++;
      expect(top, "the top is laid at the sill").toBeGreaterThanOrEqual(4);
      // The skirt's foot ring: each foot vertex over the land by at most a hand and not under it.
      for (let k = 0; k < SKIRT_N; k++) {
        const d = Math.max(p.skirt.d[k] as number, 0.05);
        const s = (p.skirt.s[k] as number) + (p.skirt.ns[k] as number) * d;
        const f = (p.skirt.f[k] as number) + (p.skirt.nf[k] as number) * d;
        const y = footY(p, k) - p.sill;
        const found = all.some((v) => Math.abs(v.s - s) < 2e-3 && Math.abs(v.f - f) < 2e-3 && Math.abs(v.y - y) < 2e-3);
        expect(found, `v${p.variant}: foot ${k} is in the mesh`).toBe(true);
        expect(y + p.sill, `foot ${k} not under the land`).toBeGreaterThanOrEqual(land(p, s, f) - 1e-6);
        if (d < 14 - 1e-9) expect(y + p.sill - land(p, s, f), `foot ${k} on the land`).toBeLessThan(0.6);
      }
    }
  }, 280_000);

  it("is paler and greyer in its rock than the hill's, and the track's iron rust, the stain a paint overlay: the flat colours", () => {
    for (const { plan: p } of MINES.slice(0, 12)) {
      const all = [...local(nearOf(p), p)];
      const lum = (v: V): number => (v.r + v.g + v.b) / 3;
      // The top's far corners: the rock's flat colour, pale and grey.
      const corners = all.filter((v) => Math.abs(v.y) < 2e-3 && Math.abs(v.f - p.len) < 2e-3 && Math.abs(Math.abs(v.s) - dumpHalf(p.len, p.len)) < 2e-3);
      expect(corners.length).toBeGreaterThanOrEqual(2);
      for (const v of corners) {
        expect(lum(v), "the top's rock is pale").toBeGreaterThan(0.5);
        expect(Math.abs(v.r - v.b), "and grey").toBeLessThan(0.1);
      }
      const stain = all.filter((v) => Math.abs(v.r - STAIN_COL[0]) < 1e-3 && Math.abs(v.g - STAIN_COL[1]) < 1e-3 && Math.abs(v.b - STAIN_COL[2]) < 1e-3);
      expect(stain.length, "the stain's quads").toBeGreaterThanOrEqual(12);
      expect(stain.every((v) => v.a > 0), "laid as paint (rank in the colour's alpha)").toBe(true);
      expect(Math.max(...stain.map((v) => v.f))).toBeGreaterThan(p.len);
      const rails = all.filter((v) => v.f > p.len + 0.3 && v.f < p.len + LIP_OVER + 0.05 && Math.abs(v.s) < 0.6 && v.y > 0.1 && v.y < 0.3);
      expect(rails.length, "the rails run out over the lip").toBeGreaterThan(8);
    }
  }, 280_000);

  it("has an earth mound of a 7 by 5 grid, a horseshoe from the first (outermost) set round both sides and over the long collar and back into the hill: its outer ring 5 cm over the real ground, its middle over the collar", () => {
    for (const { plan: p } of MINES.slice(0, 12)) {
      const c = frameCx(new MeshBuilder(), p);
      const g = moundGrid(c, p);
      expect(g.s.length).toBe(7);
      expect(g.f.length).toBe(5);
      for (let j = 0; j < 7; j++) expect((g.f[0] as number[])[j]).toBeCloseTo(-3, 9);
      expect((g.f[4] as number[])[3], "starts at the first set").toBeCloseTo((SET_F[0] as number) + 0.1, 9);
      expect((g.f[4] as number[])[1], "its shoulders run well out along the collar's sides").toBeGreaterThan(3);
      expect((g.f[4] as number[])[0], "wraps both sides").toBeLessThan(1);
      for (let i = 0; i < 5; i++) for (let j = 0; j < 7; j++) {
        const ring = i === 0 || j === 0 || j === 6 || (i === 4 && (j <= 1 || j >= 5));
        const ground = c.ground(g.s[j] as number, (g.f[i] as number[])[j] as number);
        const y = (g.y[i] as number[])[j] as number;
        if (ring) expect(y, `v${p.variant}: ring (${i}, ${j})`).toBeCloseTo(ground + 0.05, 6);
        else expect(y, `inner (${i}, ${j}) over the ground`).toBeGreaterThanOrEqual(ground + 0.05 - 1e-9);
      }
      for (let i = 1; i < 4; i++) for (let j = 2; j <= 4; j++) expect((g.y[i] as number[])[j] as number).toBeGreaterThanOrEqual(capTop(p) + 0.35 - 1e-9);
    }
  }, 280_000);

  it("is wound outward on every face of the near form: no triangle's winding opposes its normal, so none is lit from behind", () => {
    for (const { plan: p } of MINES.slice(0, 12)) {
      const a = nearOf(p);
      let bad = 0;
      for (let t = 0; t < a.indices.length; t += 3) {
        const i = [a.indices[t], a.indices[t + 1], a.indices[t + 2]] as number[];
        const P = i.map((k) => [a.positions[k * 3], a.positions[k * 3 + 1], a.positions[k * 3 + 2]] as number[]);
        const u = [0, 1, 2].map((k) => (P[1] as number[])[k]! - (P[0] as number[])[k]!);
        const w = [0, 1, 2].map((k) => (P[2] as number[])[k]! - (P[0] as number[])[k]!);
        const n = [u[1]! * w[2]! - u[2]! * w[1]!, u[2]! * w[0]! - u[0]! * w[2]!, u[0]! * w[1]! - u[1]! * w[0]!];
        const vn = [0, 1, 2].map((k) => (a.normals[i[0]! * 3 + k] as number) + (a.normals[i[1]! * 3 + k] as number) + (a.normals[i[2]! * 3 + k] as number));
        // The builder winds a face the other way round from the cross product of its corners (as the tower's every triangle is): an agreeing triangle has a negative dot.
        if (n[0]! * vn[0]! + n[1]! * vn[1]! + n[2]! * vn[2]! > 1e-12) bad++;
      }
      expect(bad, `v${p.variant}: faces wound against their normals`).toBe(0);
    }
  }, 280_000);

  it("keeps faces that look the same way 2 cm or more apart, in both levels", () => {
    const shiftedTo = (a: MeshArrays, p: MinePlan): MeshArrays => {
      const positions = new Float32Array(a.positions.length);
      for (let i = 0; i < positions.length; i += 3) {
        positions[i] = (a.positions[i] as number) - p.x;
        positions[i + 1] = a.positions[i + 1] as number;
        positions[i + 2] = (a.positions[i + 2] as number) - p.z;
      }
      return { ...a, positions };
    };
    for (const lod of [0, 1] as const) {
      const bad: string[] = [];
      let total = 0;
      for (const { seed, plan: p } of MINES.slice(0, 12)) {
        const tris: Tri[] = [];
        trianglesOf(shiftedTo(mineArrays(p, lod).solid as MeshArrays, p), "solid", tris);
        total += tris.length;
        const found = unsafePatches({ tris, seed, detail: "full", vertices: 0, triangles: 0 } as never, (x, z) => elevationSampleAt(seed, x + p.x, z + p.z).h, -100);
        for (const f of found.found) if (f.patch.area >= 0.0025) bad.push(`v${p.variant}: ${(f.patch.area * 1e4).toFixed(0)} cm2 at s ${(-f.patch.at[0]! * p.fz + f.patch.at[2]! * p.fx).toFixed(2)} f ${(f.patch.at[0]! * p.fx + f.patch.at[2]! * p.fz).toFixed(2)} y ${(f.patch.at[1]! - p.sill).toFixed(3)} gap ${f.patch.gap.toFixed(4)}`);
      }
      expect(total).toBeGreaterThan(500);
      expect(bad.slice(0, 12).join("; "), `lod ${lod}: ${bad.length} patches`).toBe("");
    }
  }, 900_000);

  it("has a far form that stands where the near does (under 1.5 m)", () => {
    for (const { plan: p } of MINES.slice(0, 12)) expect(deviation(nearOf(p), farOf(p)), `variant ${p.variant}`).toBeLessThan(1.5);
  }, 900_000);

  it("differs between mines: bounds or vertex count", () => {
    expect(new Set(MINES.map((m) => key(nearOf(m.plan)))).size).toBe(MINES.length);
    expect(new Set(MINES.map((m) => vertexCount(nearOf(m.plan)))).size).toBeGreaterThan(MINES.length / 2);
  }, 280_000);
});
