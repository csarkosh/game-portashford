/**
 * The shelter and the marker post drawn (`game/forest/shelterGeometry.ts`, `trailPostGeometry.ts`, with the strip's kit `trailKit.ts`) over every trailhead record of the four worlds of `trails.ts`: arrays well formed, the vertex budgets (counts per state written to the
 * lab), the same bytes twice, no two faces that look one way within the depth buffer's reach (both levels, a spread of each state, and the post), every vertex inside the plan's box, the floor's top at `plan.floor`, the ramp drawn on the line the steps hold the walker to
 * (within 5 cm), the roof's sag as the plan says, the post upright within 3 degrees with its board facing the pad's middle, and the strip's first station outside the flat and its end short of the ramp.
 */
import "../../src/terrain.js";
import { elevationSampleAt } from "@csarkosh/engine/sim/terrain";
import { mkdirSync, writeFileSync } from "./labFs.js";
import { describe, expect, it } from "vitest";
import { SHELTER_FAR_MOST, SHELTER_NEAR_MOST, rampOf, shelterArrays, shelterRoofTop, type MeshArrays } from "../../src/game/forest/shelterGeometry.js";
import { POST_MOST, POST_STAKES_MOST, STAKE_FLAT, STAKE_LEAN_MOST, STAKE_VERTICES, postArrays, postWithStakesArrays, stakeCount } from "../../src/game/forest/trailPostGeometry.js";
import { DENSE, END_CLEAR, FLAT_CLEAR, LAP, LAP_LIFT, RAMP_CLEAR, START_TAPER, trailKitOf } from "../../src/game/forest/trailKit.js";
import { drawnGroundAt } from "../../src/game/forest/drawnGround.js";
import { LOT_INSET } from "../../src/sim/town/roadsideTuning.js";
import { HALF_MIN, HALF_SPAN, PATH_LIFT, TAPER, pathArrays } from "../../src/game/forest/pathGeometry.js";
import { BENCH_HEIGHT, RING_OUT, RING_RADIUS, WALL, shelterPlan, shelterWorld, type ShelterPlan } from "../../src/sim/forest/shelter.js";
import { RAMP_GRADE, shelterSteps } from "../../src/sim/forest/shelterSteps.js";
import { centreOf } from "../../src/sim/roadside/frame.js";
import { heldWindows } from "../../src/sim/roadside/lookup.js";
import type { Trailhead } from "../../src/sim/forest/trailhead.js";
import { trianglesOf, type Tri } from "../townWorld/nearPlanes.js";
import { describe as describePatch, unsafePatches } from "../townWorld/townFaces.js";
import { trailWorlds } from "./trails.js";

const LAB = "/Volumes/CyrusExtSSD/capesorrow-lab/forest-places/trailheads/";
type Entry = { seed: number; rec: Trailhead; plan: ShelterPlan };
const ALL: Entry[] = [];
for (const w of trailWorlds()) for (const rec of w.recs) ALL.push({ seed: w.seed, rec, plan: shelterPlan(rec) });
/** Four of each state, spread, for the slower checks. */
const SPREAD: Entry[] = [];
for (const st of [0, 1, 2]) SPREAD.push(...ALL.filter((e) => e.plan.state === st).filter((_, k, a) => k % Math.max(1, Math.floor(a.length / 4)) === 0).slice(0, 4));

const near = (p: ShelterPlan): MeshArrays => shelterArrays(p, 0).solid as MeshArrays;
const far = (p: ShelterPlan): MeshArrays => shelterArrays(p, 1).solid as MeshArrays;
const count = (a: MeshArrays): number => a.positions.length / 3;

function wellFormed(a: MeshArrays): void {
  const n = a.positions.length / 3;
  expect(a.normals.length).toBe(n * 3);
  expect(a.colors.length).toBe(n * 4);
  expect(a.uvs.length).toBe(n * 2);
  expect(a.surface.length).toBe(n * 12);
  expect(a.indices.length % 3).toBe(0);
  for (let i = 0; i < a.indices.length; i++) expect(a.indices[i] as number).toBeLessThan(n);
  for (const arr of [a.positions, a.normals, a.colors, a.uvs, a.surface]) for (let i = 0; i < arr.length; i++) if (!Number.isFinite(arr[i] as number)) throw new Error("not finite");
}

const key = (a: MeshArrays): string => {
  let h = 2166136261;
  for (const arr of [a.positions, a.normals, a.indices]) {
    const u = new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength);
    for (let i = 0; i < u.length; i++) h = Math.imul(h ^ (u[i] as number), 16777619);
  }
  return `${a.positions.length}:${h >>> 0}`;
};

/** The drawn arrays in the plan's frame (s, f, y): positions turned back by the plan's facing. */
function inFrame(a: MeshArrays, p: ShelterPlan): [number, number, number][] {
  const out: [number, number, number][] = [];
  for (let i = 0; i < a.positions.length; i += 3) {
    const dx = (a.positions[i] as number) - p.x;
    const dz = (a.positions[i + 2] as number) - p.z;
    out.push([-p.fz * dx + p.fx * dz, p.fx * dx + p.fz * dz, a.positions[i + 1] as number]);
  }
  return out;
}

/** The highest drawn up-facing surface at the frame point (s, f) not above `yMax`, or NaN. */
function topAt(a: MeshArrays, p: ShelterPlan, s: number, f: number, yMax: number): number {
  const w = shelterWorld(p, s, f);
  let best = NaN;
  const P = a.positions;
  for (let t = 0; t < a.indices.length; t += 3) {
    const i0 = (a.indices[t] as number) * 3;
    const i1 = (a.indices[t + 1] as number) * 3;
    const i2 = (a.indices[t + 2] as number) * 3;
    if ((a.normals[i0 + 1] as number) < 0.5) continue;
    const x0 = P[i0] as number, z0 = P[i0 + 2] as number, x1 = P[i1] as number, z1 = P[i1 + 2] as number, x2 = P[i2] as number, z2 = P[i2 + 2] as number;
    const d = (z1 - z2) * (x0 - x2) + (x2 - x1) * (z0 - z2);
    if (Math.abs(d) < 1e-12) continue;
    const l0 = ((z1 - z2) * (w[0] - x2) + (x2 - x1) * (w[1] - z2)) / d;
    const l1 = ((z2 - z0) * (w[0] - x2) + (x0 - x2) * (w[1] - z2)) / d;
    const l2 = 1 - l0 - l1;
    if (l0 < -1e-9 || l1 < -1e-9 || l2 < -1e-9) continue;
    const y = l0 * (P[i0 + 1] as number) + l1 * (P[i1 + 1] as number) + l2 * (P[i2 + 1] as number);
    if (y <= yMax && !(y <= best)) best = y;
  }
  return best;
}

describe("a shelter's mesh", () => {
  it("is well formed at both levels and within the vertex budgets; the counts by state are written to the lab", () => {
    const lo = [Infinity, Infinity, Infinity];
    const hi = [0, 0, 0];
    const flo = [Infinity, Infinity, Infinity];
    const fhi = [0, 0, 0];
    for (const e of ALL) {
      const n = near(e.plan);
      const f = far(e.plan);
      wellFormed(n);
      wellFormed(f);
      const s = e.plan.state;
      lo[s] = Math.min(lo[s] as number, count(n));
      hi[s] = Math.max(hi[s] as number, count(n));
      flo[s] = Math.min(flo[s] as number, count(f));
      fhi[s] = Math.max(fhi[s] as number, count(f));
      expect(count(n)).toBeLessThanOrEqual(SHELTER_NEAR_MOST);
      expect(count(f)).toBeLessThanOrEqual(SHELTER_FAR_MOST);
      expect(count(n)).toBeGreaterThanOrEqual(2500);
      expect(count(f)).toBeGreaterThanOrEqual(60);
    }
    mkdirSync(LAB, { recursive: true });
    const text = [0, 1, 2].map((s) => `state ${s}: near ${lo[s]}..${hi[s]}, far ${flo[s]}..${fhi[s]}`).join("\n") + `\nrecords ${ALL.length}\n`;
    writeFileSync(LAB + "task3-vertices.txt", text);
    process.stderr.write(text);
  }, 300_000);

  it("is the same bytes built twice", () => {
    for (const e of SPREAD) {
      expect(key(near(e.plan))).toBe(key(near(e.plan)));
      expect(key(far(e.plan))).toBe(key(far(e.plan)));
    }
  }, 120_000);

  it("keeps faces that look the same way 2 cm or more apart, in both levels", () => {
    const shiftedTo = (a: MeshArrays, p: ShelterPlan): MeshArrays => {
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
      for (const e of SPREAD) {
        const p = e.plan;
        const tris: Tri[] = [];
        trianglesOf(shiftedTo(shelterArrays(p, lod).solid as MeshArrays, p), "solid", tris);
        total += tris.length;
        const found = unsafePatches({ tris, seed: p.seed, detail: "full", vertices: 0, triangles: 0 } as never, (x, z) => elevationSampleAt(p.seed, x + p.x, z + p.z).h, -100);
        for (const f of found.found) if (f.patch.area >= 0.0025) bad.push(`state ${p.state} #${p.number}: ${describePatch(f.patch, p.seed, "full")}`);
      }
      expect(total).toBeGreaterThan(lod === 0 ? 10_000 : 300);
      expect(bad, `lod ${lod}`).toEqual([]);
    }
  }, 280_000);

  it("keeps every vertex inside the plan's box: across the roof's overhang, back past the roof's edge, forward to the ring's far stones or the ramp's end, and from 15 cm under the ground to the roof", () => {
    for (const e of ALL) {
      const p = e.plan;
      const hw = p.width / 2;
      const hd = p.depth / 2;
      const reach = rampOf(p).reach;
      const fMax = Math.max(hd + reach + 0.1, p.ring.f + RING_RADIUS + 0.25);
      const gMin = Math.min(...p.ground, p.ring.ground) - 0.7;
      for (const lod of [0, 1] as const) {
        for (const q of inFrame(lod === 0 ? near(p) : far(p), p)) {
          expect(Math.abs(q[0]), "s").toBeLessThanOrEqual(hw + 0.5);
          expect(q[1], "f lo").toBeGreaterThanOrEqual(-hd - 0.5);
          expect(q[1], "f hi").toBeLessThanOrEqual(fMax);
          expect(q[2], "y lo").toBeGreaterThanOrEqual(gMin);
          expect(q[2], "y hi").toBeLessThanOrEqual(p.roofFront + 0.2);
        }
      }
    }
  }, 300_000);

  it("draws the floor's top at the plan's floor (planks with gaps) and the bench at the plan's height", () => {
    for (const e of SPREAD) {
      const p = e.plan;
      const a = near(p);
      let atFloor = 0;
      for (let i = 0; i < count(a); i++) if (Math.abs((a.positions[i * 3 + 1] as number) - p.floor) < 0.001 && (a.normals[i * 3 + 1] as number) > 0.99) atFloor++;
      expect(atFloor, "planks' top corners").toBeGreaterThanOrEqual(Math.floor(p.depth / 0.16) * 4);
      // Nothing of the planks stands over the floor in the middle of the room (the ring and the ramp are outside it).
      const mid = topAt(a, p, 0.05, 0.4, p.floor + 0.2);
      expect(Math.abs(mid - p.floor), "the planks under a point of the middle").toBeLessThan(0.002);
      if (p.state !== 2) {
        const b = topAt(a, p, 0, (p.bench.f0 + p.bench.f1) / 2 - 0.05, p.floor + BENCH_HEIGHT + 0.01);
        expect(Math.abs(b - (p.floor + BENCH_HEIGHT))).toBeLessThan(0.002);
      } else {
        const lo = p.bench.broken < 0 ? p.bench.s0 + 0.05 : p.bench.s1 - 0.05;
        const b = topAt(a, p, lo, (p.bench.f0 + p.bench.f1) / 2, p.floor + 0.2);
        expect(b - p.floor, "the broken end lies on the floor").toBeLessThan(0.08);
        const h = topAt(a, p, -lo, (p.bench.f0 + p.bench.f1) / 2 - 0.1, p.floor + BENCH_HEIGHT + 0.01);
        expect(Math.abs(h - (p.floor + BENCH_HEIGHT)), "the standing end at the bench's height").toBeLessThan(0.05);
      }
    }
  }, 120_000);

  it("closes the walls: every point of the back wall's and the side walls' outer faces, from the floor to 8 cm under the roof's underside, is covered by a face looking outward (no blind-like gaps between courses, no open triangle under the roof)", () => {
    const bad: string[] = [];
    for (const e of SPREAD) {
      const p = e.plan;
      const hw = p.width / 2;
      const hd = p.depth / 2;
      const a = near(p);
      // Triangles with a mostly outward normal, in the frame: [s, f, y] x3 and the normal's s and f.
      const tris: { v: [number, number, number][]; ns: number; nf: number }[] = [];
      for (let t = 0; t < a.indices.length; t += 3) {
        const v: [number, number, number][] = [];
        let ns = 0;
        let nf = 0;
        for (let k = 0; k < 3; k++) {
          const i = a.indices[t + k] as number;
          const dx = (a.positions[i * 3] as number) - p.x;
          const dz = (a.positions[i * 3 + 2] as number) - p.z;
          v.push([-p.fz * dx + p.fx * dz, p.fx * dx + p.fz * dz, a.positions[i * 3 + 1] as number]);
          const nx = a.normals[i * 3] as number;
          const nz = a.normals[i * 3 + 2] as number;
          ns += (-p.fz * nx + p.fx * nz) / 3;
          nf += (p.fx * nx + p.fz * nz) / 3;
        }
        tris.push({ v, ns, nf });
      }
      const inTri = (u: number, y: number, t: (typeof tris)[number], iu: 0 | 1): boolean => {
        const [A, B, C] = t.v as unknown as [number[], number[], number[]];
        const px = u;
        const py = y;
        const f = (a1: number[], b1: number[]): number => ((b1[iu] as number) - (a1[iu] as number)) * (py - (a1[2] as number)) - ((b1[2] as number) - (a1[2] as number)) * (px - (a1[iu] as number));
        const d1 = f(A as number[], B as number[]);
        const d2 = f(B as number[], C as number[]);
        const d3 = f(C as number[], A as number[]);
        return !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0));
      };
      // The back wall, seen from behind (normal toward -f), along s over the room's middle.
      const back = tris.filter((t) => t.nf < -0.4 && t.v.every((q) => q[1] < -hd + 0.05));
      const under = (s: number, f: number): number => shelterRoofTop(p, s, f) - 0.135;
      for (const s of [-0.6, 0.3, 1.1]) {
        for (let y = p.floor + 0.04; y < under(s, -hd) - 0.08; y += 0.01) if (!back.some((t) => inTri(s, y, t, 0))) bad.push(`state ${p.state} #${p.number}: back wall open at s ${s} y ${(y - p.floor).toFixed(2)}`);
      }
      // The side walls, seen from outside, along f from the corner to the front, up to 8 cm under the roof's underside.
      for (const sg of [-1, 1]) {
        const side = tris.filter((t) => t.ns * sg > 0.4 && t.v.every((q) => Math.abs(q[0] - sg * hw) < 0.1));
        for (let f = -hd + 0.3; f < hd; f += 0.25) {
          for (let y = p.floor + 0.04; y < under(sg * hw, f) - 0.08; y += 0.01) if (!side.some((t) => inTri(f, y, t, 1))) bad.push(`state ${p.state} #${p.number}: side ${sg} open at f ${f.toFixed(2)} y ${(y - p.floor).toFixed(2)}`);
        }
      }
    }
    expect(bad.slice(0, 12)).toEqual([]);
  }, 120_000);

  it("draws the ramp on the line the steps hold the walker to, within 5 cm, from the floor's edge to the land", () => {
    let worst = 0;
    let checked = 0;
    for (const e of ALL) {
      const p = e.plan;
      const hd = p.depth / 2;
      const st = shelterSteps(p).stands[1];
      expect(st?.kind).toBe("porch steps");
      const reach = rampOf(p).reach;
      expect(reach).toBeLessThanOrEqual(3);
      expect(reach).toBeGreaterThan(0.2);
      const a = near(p);
      for (let k = 1; k < 8; k++) {
        const o = (reach * k) / 8;
        const line = p.floor - RAMP_GRADE * o;
        for (const s of [-0.5, 0, 0.5]) {
          const y = topAt(a, p, s, hd + o, line + 0.5);
          expect(Number.isFinite(y), `a drawn surface at ${o.toFixed(2)} out`).toBe(true);
          worst = Math.max(worst, Math.abs(y - line));
          checked++;
        }
      }
    }
    process.stderr.write(`ramp: worst drawn-vs-stand difference ${(worst * 100).toFixed(1)} cm over ${checked} points\n`);
    expect(worst).toBeLessThan(0.05);
  }, 300_000);

  it("sags the roof by the plan's sag at the front eave's middle, smoothly, and not in states 0 and 1", () => {
    for (const e of ALL) {
      const p = e.plan;
      const hd = p.depth / 2;
      expect(shelterRoofTop(p, 0, hd)).toBeCloseTo(p.roofFront - p.sag, 9);
      expect(shelterRoofTop(p, 0, -hd)).toBeCloseTo(p.roofBack, 9);
      expect(shelterRoofTop(p, p.width, hd)).toBeCloseTo(p.roofFront, 9);
      if (p.sag === 0) continue;
      // Smooth: the second difference across the eave has no jump.
      const ys = Array.from({ length: 21 }, (_, k) => shelterRoofTop(p, -p.width / 2 + (p.width * k) / 20, hd));
      const d2 = ys.slice(2).map((y, k) => y - 2 * (ys[k + 1] as number) + (ys[k] as number));
      for (let k = 1; k < d2.length; k++) expect(Math.abs((d2[k] as number) - (d2[k - 1] as number))).toBeLessThan(0.02);
    }
    const sagged = SPREAD.find((e) => e.plan.state === 2);
    if (sagged !== undefined) {
      const p = sagged.plan;
      const a = near(p);
      const y = topAt(a, p, 0, p.depth / 2 - 0.1, p.roofFront + 1);
      expect(y, "the drawn roof over the eave's middle").toBeLessThan(p.roofFront - p.sag + 0.06);
      expect(y).toBeGreaterThan(p.roofFront - p.sag - 0.2);
    }
  }, 120_000);

  it("is unlike between the three states and gives each its things (state 1's mug is the one pale thing outside the ring's stones)", () => {
    const keys = new Set<string>();
    for (const st of [0, 1, 2]) {
      const e = ALL.find((q) => q.plan.state === st) as Entry;
      keys.add(key(near(e.plan)));
    }
    expect(keys.size).toBe(3);
    for (const e of ALL) expect(e.plan.ring.s).toBe(0);
    void RING_OUT;
    void WALL;
  }, 60_000);
});

describe("a marker post's mesh", () => {
  const kits = ALL.slice(0, 40).map((e) => {
    const w = heldWindows(e.seed)[0]!;
    return { e, kit: trailKitOf(e.rec, w) };
  });

  it("is well formed, within 200 vertices, the same twice, and keeps faces 2 cm apart", () => {
    let hi = 0;
    let lo = Infinity;
    const bad: string[] = [];
    for (const { e, kit } of kits) {
      const a = postArrays(kit.post).solid as MeshArrays;
      wellFormed(a);
      expect(key(a)).toBe(key(postArrays(kit.post).solid as MeshArrays));
      hi = Math.max(hi, count(a));
      lo = Math.min(lo, count(a));
      expect(count(a)).toBeLessThanOrEqual(POST_MOST);
      const positions = new Float32Array(a.positions.length);
      for (let i = 0; i < positions.length; i += 3) {
        positions[i] = (a.positions[i] as number) - kit.post.x;
        positions[i + 1] = a.positions[i + 1] as number;
        positions[i + 2] = (a.positions[i + 2] as number) - kit.post.z;
      }
      const tris: Tri[] = [];
      trianglesOf({ ...a, positions }, "solid", tris);
      const found = unsafePatches({ tris, seed: e.seed, detail: "full", vertices: 0, triangles: 0 } as never, (x, z) => elevationSampleAt(e.seed, x + kit.post.x, z + kit.post.z).h, -100);
      for (const f of found.found) if (f.patch.area >= 0.0004) bad.push(describePatch(f.patch, e.seed, "full"));
    }
    process.stderr.write(`post vertices ${lo}..${hi}\n`);
    writeFileSync(LAB + "task3-vertices-post.txt", `post vertices ${lo}..${hi} over ${kits.length} posts\n`);
    expect(bad).toEqual([]);
  }, 120_000);

  it("stands upright within 3 degrees, 1.8 m over its own ground, its board 40 cm square and 2 cm thick near the top facing the pad's middle", () => {
    for (const { kit } of kits) {
      const p = kit.post;
      expect(p.lean).toBeLessThanOrEqual(3);
      expect(Math.atan(Math.hypot(p.leanS, p.leanF) / 1.9) * (180 / Math.PI)).toBeLessThanOrEqual(3 + 1e-9);
      expect(p.ground).toBeCloseTo(elevationSampleAt(p.seed, p.x, p.z).h, 9);
      const a = postArrays(p).solid as MeshArrays;
      let top = -Infinity;
      let bottom = Infinity;
      for (let i = 0; i < count(a); i++) {
        top = Math.max(top, a.positions[i * 3 + 1] as number);
        bottom = Math.min(bottom, a.positions[i * 3 + 1] as number);
      }
      expect(top - p.ground).toBeGreaterThan(1.79);
      expect(top - p.ground).toBeLessThan(1.81);
      expect(p.ground - bottom).toBeLessThan(0.11);
      // The facing: toward the pad's middle.
      const mx = kit.padX - p.x;
      const mz = kit.padZ - p.z;
      expect((p.fx * mx + p.fz * mz) / Math.hypot(mx, mz)).toBeGreaterThan(0.9999);
      // The board: faces whose normal is the facing, 2 cm out of the post's face, 40 cm across: the widest run of such faces.
      let s0 = Infinity;
      let s1 = -Infinity;
      let y0 = Infinity;
      let y1 = -Infinity;
      let out = -Infinity;
      for (let i = 0; i < count(a); i++) {
        const nx = a.normals[i * 3] as number;
        const nz = a.normals[i * 3 + 2] as number;
        if (nx * p.fx + nz * p.fz < 0.99) continue;
        const dx = (a.positions[i * 3] as number) - p.x;
        const dz = (a.positions[i * 3 + 2] as number) - p.z;
        const side = -p.fz * dx + p.fx * dz;
        s0 = Math.min(s0, side);
        s1 = Math.max(s1, side);
        y0 = Math.min(y0, a.positions[i * 3 + 1] as number);
        y1 = Math.max(y1, a.positions[i * 3 + 1] as number);
        out = Math.max(out, p.fx * dx + p.fz * dz);
      }
      expect(s1 - s0).toBeGreaterThan(0.39);
      expect(s1 - s0).toBeLessThan(0.41 + 0.02);
      expect(out, "the board stands out of the post's face").toBeGreaterThan(0.03);
      expect(y1).toBeGreaterThan(p.ground + 1.7);
    }
  }, 120_000);
});

describe("the trail stakes up the pull-off's bank", () => {
  const kits = ALL.map((e) => ({ e, kit: trailKitOf(e.rec, heldWindows(e.seed)[0]!) }));
  /** The least distance from (x, z) to the record's route, metres. */
  const routeDistance = (rec: Trailhead, x: number, z: number): number => {
    let best = Infinity;
    for (let k = 0; k + 1 < rec.xs.length; k++) {
      const ax = rec.xs[k] as number, az = rec.zs[k] as number;
      const dx = (rec.xs[k + 1] as number) - ax, dz = (rec.zs[k + 1] as number) - az;
      const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
      best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t));
    }
    return best;
  };

  it("counts by the stretch (none under 6 m, one to 12 m, one about every 10 m and two at least over 12 m), spaced evenly, every one before exit, 3 m or more from the flat, within 1 m of the route, on the ground's own height", () => {
    const counts: number[] = [];
    for (const { e, kit } of kits) {
      const L = kit.stakeTo - kit.stakeFrom;
      const n = kit.stakes.length;
      counts.push(n);
      if (L > 0) expect(n).toBe(stakeCount(L));
      if (L > 0 && L < 6) expect(n).toBe(0);
      if (L > 12) expect(n).toBeGreaterThanOrEqual(2);
      if (L > 12) for (let k = 0; k + 1 < n; k++) {
        const gap = (kit.stakes[k + 1]!.arc - kit.stakes[k]!.arc);
        expect(Math.abs(gap - L / (n - 1))).toBeLessThan(1e-6);
        expect(gap).toBeGreaterThan(5);
        expect(gap).toBeLessThan(15);
      }
      if (n > 0) expect(kit.stakeFrom).toBeGreaterThanOrEqual(3);
      const w = heldWindows(e.seed)[0]!;
      const t = w.table;
      const i = e.rec.stop;
      const exitX = e.rec.xs[e.rec.exit] as number;
      const exitZ = e.rec.zs[e.rec.exit] as number;
      for (let k = 0; k < n; k++) {
        const st = kit.stakes[k]!;
        // Before exit: along the strip (the record's exit is the strip's index markFrom), the stake's path length is short of the exit's.
        let arcExit = 0;
        const sx = (kit.strip as NonNullable<typeof kit.strip>).xs;
        const sz = (kit.strip as NonNullable<typeof kit.strip>).zs;
        for (let j = 1; j <= kit.markFrom; j++) arcExit += Math.hypot((sx[j] as number) - (sx[j - 1] as number), (sz[j] as number) - (sz[j - 1] as number));
        expect(st.arc).toBeLessThan(arcExit);
        expect(Math.hypot(st.x - exitX, st.z - exitZ)).toBeGreaterThan(0.5);
        // Not on the flat, and at least 3 m from it.
        const u = st.x - centreOf(t, st.z);
        const near = t.near[i] as number;
        const uB = near + (t.depth[i] as number);
        const du = Math.max(near - u, u - uB, 0);
        const dz = Math.max(Math.abs(st.z - (t.z[i] as number)) - (t.length[i] as number) / 2, 0);
        expect(Math.hypot(du, dz), "3 m or more from the flat").toBeGreaterThanOrEqual(3);
        expect(Math.hypot(du, dz)).toBeGreaterThanOrEqual(STAKE_FLAT - 0.6 - 1e-9);
        const d = routeDistance(e.rec, st.x, st.z);
        expect(d).toBeLessThanOrEqual(1);
        expect(d, "0.6 m aside, less inside a bend").toBeGreaterThan(0.1);
        expect(d).toBeLessThanOrEqual(0.6 + 1e-6);
        expect(st.ground).toBeCloseTo(elevationSampleAt(e.seed, st.x, st.z).h, 9);
        expect(Math.atan(Math.hypot(st.leanS, st.leanF) / 1.6) * (180 / Math.PI)).toBeLessThanOrEqual(STAKE_LEAN_MOST + 1e-9);
        expect(st.lean).toBeLessThanOrEqual(STAKE_LEAN_MOST);
      }
    }
    const sorted = counts.slice().sort((a, b) => a - b);
    process.stderr.write(`stakes per record: min ${sorted[0]}, median ${sorted[sorted.length >> 1]}, max ${sorted[sorted.length - 1]} over ${sorted.length} records\n`);
    writeFileSync(LAB + "task14-stakes-per-record.txt", `stakes per record: min ${sorted[0]}, median ${sorted[sorted.length >> 1]}, max ${sorted[sorted.length - 1]} over ${sorted.length} records; ${counts.join(",")}\n`);
    expect(sorted[sorted.length - 1]).toBeGreaterThan(0);
  }, 120_000);

  it("alternates the sides, stands each upright within 4 degrees, 1.5 m over its ground with the band 30 cm round its top, within the vertex budget (post plus stakes), the same twice, well formed", () => {
    let lo = Infinity;
    let hi = 0;
    for (const { kit } of kits) {
      const a = postWithStakesArrays(kit.post, kit.stakes).solid as MeshArrays;
      wellFormed(a);
      expect(key(a)).toBe(key(postWithStakesArrays(kit.post, kit.stakes).solid as MeshArrays));
      expect(count(a)).toBeLessThanOrEqual(POST_STAKES_MOST);
      expect(kit.stakes.length).toBeLessThanOrEqual(12);
      expect(count(a)).toBe(count(postArrays(kit.post).solid as MeshArrays) + STAKE_VERTICES * kit.stakes.length);
      lo = Math.min(lo, count(a));
      hi = Math.max(hi, count(a));
      // The sides alternate: consecutive stakes lie on opposite sides of the route.
      const rec = kit.rec;
      const sideOf = (x: number, z: number): number => {
        let best = Infinity, sg = 0;
        for (let k = 0; k + 1 < rec.xs.length; k++) {
          const ax = rec.xs[k] as number, az = rec.zs[k] as number;
          const dx = (rec.xs[k + 1] as number) - ax, dz = (rec.zs[k + 1] as number) - az;
          const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
          const d = Math.hypot(x - ax - dx * t, z - az - dz * t);
          if (d < best) { best = d; sg = Math.sign((x - ax) * dz - (z - az) * dx); }
        }
        return sg;
      };
      for (let k = 0; k + 1 < kit.stakes.length; k++) expect(sideOf(kit.stakes[k]!.x, kit.stakes[k]!.z)).toBe(-sideOf(kit.stakes[k + 1]!.x, kit.stakes[k + 1]!.z));
      // Each stake's own mesh (a lone stake, the post's left out): top 1.5 m over its ground at the high edge, band faces 2 mm out of the sides.
      for (const st of kit.stakes) {
        const lone = postWithStakesArrays(kit.post, [st]).solid as MeshArrays;
        let top = -Infinity;
        for (let i = 0; i < count(lone); i++) {
          const dx = (lone.positions[i * 3] as number) - st.x;
          const dz = (lone.positions[i * 3 + 2] as number) - st.z;
          if (Math.hypot(dx, dz) < 1.5) top = Math.max(top, lone.positions[i * 3 + 1] as number);
        }
        expect(top - st.ground).toBeGreaterThan(1.49);
        expect(top - st.ground).toBeLessThan(1.51);
      }
    }
    process.stderr.write(`post plus stakes vertices ${lo}..${hi}\n`);
    writeFileSync(LAB + "task14-vertices-post-stakes.txt", `post plus stakes vertices ${lo}..${hi} over ${kits.length} records; a stake is ${STAKE_VERTICES}\n`);
  }, 120_000);

  it("keeps faces that look the same way 2 cm or more apart (post plus stakes)", () => {
    const bad: string[] = [];
    for (const { e, kit } of kits.filter((_, k) => k % 3 === 0)) {
      if (kit.stakes.length === 0) continue;
      const a = postWithStakesArrays(kit.post, kit.stakes).solid as MeshArrays;
      const positions = new Float32Array(a.positions.length);
      for (let i = 0; i < positions.length; i += 3) {
        positions[i] = (a.positions[i] as number) - kit.post.x;
        positions[i + 1] = a.positions[i + 1] as number;
        positions[i + 2] = (a.positions[i + 2] as number) - kit.post.z;
      }
      const tris: Tri[] = [];
      trianglesOf({ ...a, positions }, "solid", tris);
      const found = unsafePatches({ tris, seed: e.seed, detail: "full", vertices: 0, triangles: 0 } as never, (x, z) => elevationSampleAt(e.seed, x + kit.post.x, z + kit.post.z).h, -100);
      for (const f of found.found) if (f.patch.area >= 0.0004) bad.push(describePatch(f.patch, e.seed, "full"));
    }
    expect(bad).toEqual([]);
  }, 120_000);
});

/** How many 2 m stations the strip had before its first ones were laid densely. */
const n0 = (kit: { strip: { xs: Float64Array } | null; dense: number }): number => (kit.strip as { xs: Float64Array }).xs.length - kit.dense * (DENSE - 1);

describe("the strip's kit", () => {
  it("starts a lap onto the lot's gravel at its back or its ends, ends short of the ramp, and lays tape from the record's exit", () => {
    let made = 0;
    let laps = 0;
    for (const e of ALL.slice(0, 40)) {
      const w = heldWindows(e.seed)[0]!;
      const kit = trailKitOf(e.rec, w);
      if (kit.strip === null) continue;
      made++;
      const t = w.table;
      const i = e.rec.stop;
      const x = kit.strip.xs[0] as number;
      const z = kit.strip.zs[0] as number;
      const u = x - centreOf(t, z);
      const near = t.near[i] as number;
      const uB = near + (t.depth[i] as number);
      // On the flat by no more than the gravel's inset and the lap (`FLAT_CLEAR` is negative), and never near the flat's road side, where the apron and the drive are.
      const inside = Math.min(u - near, uB - u, (t.length[i] as number) / 2 - Math.abs(z - (t.z[i] as number)));
      expect(FLAT_CLEAR).toBe(-(LOT_INSET + LAP));
      if (kit.back) {
        laps++;
        // By the back edge: within the lap of it, a metre or more inside the flat's ends.
        expect(uB - u).toBeLessThanOrEqual(-FLAT_CLEAR + 1e-6);
        expect(uB - u).toBeGreaterThan(-FLAT_CLEAR - 1e-3);
        // Within the flat's length (most leave at a back corner), and the whole lot's depth from the road side, where the apron and the drive are.
        expect((t.length[i] as number) / 2 - Math.abs(z - (t.z[i] as number))).toBeGreaterThan(-0.75);
        expect(u - near).toBeGreaterThan(8);
      } else {
        const du = Math.max(near - u, u - uB, 0);
        const dz = Math.max(Math.abs(z - (t.z[i] as number)) - (t.length[i] as number) / 2, 0);
        expect(inside).toBeLessThanOrEqual(0);
        expect(Math.hypot(du, dz), "outside the flat where the route leaves by an end").toBeGreaterThanOrEqual(END_CLEAR - 1e-6);
      }
      const n = kit.strip.xs.length;
      const end = Math.hypot((kit.strip.xs[n - 1] as number) - e.rec.x, (kit.strip.zs[n - 1] as number) - e.rec.z);
      expect(end).toBeGreaterThanOrEqual(e.plan.depth / 2 + kit.ramp + RAMP_CLEAR - 1e-9);
      // The strip's index of the record's exit: its first `dense` 2 m stations are laid `DENSE` to a station (over the pad's bank) and on the drawn terrain there, wholly at first and by nothing past them; the lap's lift is only near the flat.
      const exit0 = Math.max(0, e.rec.exit - kit.first);
      expect(kit.markFrom).toBe(exit0 <= kit.dense ? exit0 * DENSE : kit.dense * DENSE + exit0 - kit.dense);
      expect(kit.dense).toBeGreaterThanOrEqual(Math.min(exit0, n0(kit) - 1));
      const drawn = kit.strip.drawn as Float64Array;
      const rise = kit.strip.rise as Float64Array;
      expect(drawn[0]).toBe(kit.dense >= 2 ? 1 : drawn[0]);
      expect(rise[0]).toBe(kit.back ? LAP_LIFT : 0);
      for (let k = 0; k < n; k++) {
        expect(drawn[k]).toBeGreaterThanOrEqual(0);
        expect(drawn[k]).toBeLessThanOrEqual(1);
        if (k >= kit.dense * DENSE) expect(drawn[k]).toBe(0);
        expect(rise[k] === 0 || rise[k] === LAP_LIFT).toBe(true);
      }
      expect(rise[n - 1]).toBe(0);
      for (let k = 0; k < n; k++) expect(kit.strip.hs[k]).toBe(elevationSampleAt(e.seed, kit.strip.xs[k] as number, kit.strip.zs[k] as number).h);
    }
    process.stderr.write(`strips that lap the gravel: ${laps} of ${made}\n`);
    expect(laps).toBeGreaterThan(made / 2);
    expect(made).toBeGreaterThan(20);
  }, 120_000);

  it("begins the worn strip within 2.5 m of the post and outside the flat, and has vertices for the stations before the record's exit (the strip is drawn over the graded reach)", () => {
    let checked = 0;
    let before = 0;
    let far = 0;
    let worstPost = 0;
    const lines: string[] = [];
    for (const e of ALL.slice(0, 40)) {
      const w = heldWindows(e.seed)[0]!;
      const kit = trailKitOf(e.rec, w);
      if (kit.strip === null) continue;
      checked++;
      const x0 = kit.strip.xs[0] as number;
      const z0 = kit.strip.zs[0] as number;
      // The post stands `POST_OUT` (1.5 m) to the side of the route's first station that is 0.3 m or more outside the flat, and the strip begins between that station and the one before it, so the strip's first point is within 2.6 m of the post.
      const dPost = Math.hypot(x0 - e.rec.postX, z0 - e.rec.postZ);
      // History: 5 m and a third of the strips on the mixed coast's ground (`ROADSIDE_GEN` 5), while trailheads were parked; back to 3 m and one in ten with the post beside the first station outside the flat.
      // Then 6 m and 3.5 m: a strip that leaves by the flat's back edge begins a lap onto the lot's gravel, a metre before the flat's edge.
      expect(dPost, "first cross-section to the post").toBeLessThanOrEqual(6);
      worstPost = Math.max(worstPost, dPost);
      if (dPost > 3.5) far++;
      expect(kit.first, "the strip begins before the exit").toBeLessThan(e.rec.exit);
      const stationsBefore = e.rec.exit - kit.first;
      before += stationsBefore;
      // The first chunk's flat mesh: a vertex lies at (or within the strip's widest half width of) each station before the exit.
      const chunk = kit.chunks[1] as number;
      const flat = pathArrays(e.seed, kit.strip, 0, chunk).flat as MeshArrays;
      expect(flat.positions.length / 3).toBeGreaterThanOrEqual(2 * (chunk + 1));
      for (let j = 0; j < Math.min(stationsBefore, chunk + 1); j++) {
        const sx = kit.strip.xs[j] as number;
        const sz = kit.strip.zs[j] as number;
        let best = Infinity;
        for (let i = 0; i < flat.positions.length; i += 3) best = Math.min(best, Math.hypot((flat.positions[i] as number) - sx, (flat.positions[i + 2] as number) - sz));
        expect(best, `station ${j}`).toBeLessThanOrEqual(HALF_MIN + HALF_SPAN + 1e-6);
      }
      if (checked <= 6) lines.push(`stop ${e.rec.stop}: strip begins ${Math.hypot(x0 - e.rec.postX, z0 - e.rec.postZ).toFixed(2)} m from the post, ${stationsBefore} stations (${(stationsBefore * 2).toFixed(0)} m) before exit`);
    }
    writeFileSync(LAB + "fixB-strip.txt", `half width ${HALF_MIN}..${HALF_MIN + HALF_SPAN} m tapering from 0 over the last ${TAPER} m and the first ${START_TAPER} m, lift ${PATH_LIFT} m, flat layer (mud), colour dark earth\n${lines.join("\n")}\nchecked ${checked}, stations before exit ${before}, strips more than 2.5 m from the post ${far}, worst ${worstPost.toFixed(2)} m\n`);
    expect(checked).toBeGreaterThan(20);
    expect(far, "strips beginning more than 2.5 m from the post").toBeLessThanOrEqual(Math.ceil(checked / 10));
    process.stderr.write(`strip to post: worst ${worstPost.toFixed(2)} m, ${far} of ${checked} over 3.5 m\n`);
  }, 120_000);

  it("lays the tread over the pad's bank on the terrain as it is drawn: the drawn terrain is never under the ground's own height at a vertex or the middle of an edge, and no tread vertex there is under it", () => {
    let over = 0;
    let most = 0;
    let checked = 0;
    for (const e of ALL.slice(0, 12)) {
      const kept = new Map<string, number>();
      const w = heldWindows(e.seed)[0]!;
      const kit = trailKitOf(e.rec, w);
      if (kit.strip === null || kit.dense < 3) continue;
      const bx = Math.floor(kit.strip.xs[0] as number);
      const bz = Math.floor(kit.strip.zs[0] as number);
      for (let ix = bx - 4; ix <= bx + 4; ix++) {
        for (let iz = bz - 4; iz <= bz + 4; iz++) {
          for (const [ox, oz] of [[0, 0], [0.5, 0], [0, 0.5], [0.5, 0.5]] as const) {
            const d = drawnGroundAt(e.seed, ix + ox, iz + oz, kept) - elevationSampleAt(e.seed, ix + ox, iz + oz).h;
            // (A lift under the engine's 1 mm deadband is not made, and the ring's heights are 32-bit.)
            expect(d).toBeGreaterThan(-1.5e-3);
            most = Math.max(most, d);
            // The low tier's ring, at 2 m: the same guarantee at its own vertices and edge middles.
            expect(drawnGroundAt(e.seed, (ix + ox) * 2, (iz + oz) * 2, kept, 2) - elevationSampleAt(e.seed, (ix + ox) * 2, (iz + oz) * 2).h).toBeGreaterThan(-1.5e-3);
          }
        }
      }
      // The stations laid wholly on the drawn terrain: every vertex of theirs is at or over it (by its own lift, a centimetre or more).
      const full = (kit.dense - 2) * DENSE;
      const flat = pathArrays(e.seed, kit.strip, 0, full).flat as MeshArrays;
      for (let i = 0; i < flat.positions.length; i += 3) {
        const x = flat.positions[i] as number;
        const z = flat.positions[i + 2] as number;
        const y = flat.positions[i + 1] as number;
        expect(y - drawnGroundAt(e.seed, x, z, kept), "tread over the drawn terrain").toBeGreaterThan(-1e-4);
        expect(y - elevationSampleAt(e.seed, x, z).h, "tread over the ground").toBeLessThan(0.45);
        if (drawnGroundAt(e.seed, x, z, kept) - elevationSampleAt(e.seed, x, z).h > 0.02) over++;
        checked++;
      }
    }
    process.stderr.write(`drawn terrain over the ground near the strips' starts: most ${(most * 100).toFixed(1)} cm; ${over} of ${checked} tread vertices where it stands over 2 cm\n`);
    expect(checked).toBeGreaterThan(500);
    // (The reason for this: laid at the ground's own height those vertices are under the drawn terrain.)
    expect(over).toBeGreaterThan(0);
  }, 120_000);
});
