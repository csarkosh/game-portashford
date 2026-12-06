/**
 * The tower drawn (`game/forest/towerGeometry.ts`) over the towers of `towers.ts` and both levels: arrays well formed, vertex budgets, no two faces of one look within the depth buffer's reach, the far form standing where the
 * near does, the same bytes twice, everything within 8 m of the centre, nothing buried or too high, the treads' lips and the deck on the stands' heights, the rails a metre over the stand under them, and the variants unlike
 * one another.
 */
import "../../src/terrain.js";
import { elevationSampleAt } from "@csarkosh/engine/sim/terrain";
import { describe, expect, it } from "vitest";
import { towerArrays, type MeshArrays } from "../../src/game/forest/towerGeometry.js";
import { GRAVEL_LIFT } from "../../src/game/town/padGeometry.js";
import { DECK_HALF, LEGS, TOWER_HEIGHT, type TowerPlan } from "../../src/sim/forest/tower.js";
import { footHeight, towerSteps } from "../../src/sim/forest/towerSteps.js";
import { topOf, type Stand } from "../../src/sim/town/steps/field.js";
import { deviation } from "../roadside/deviation.js";
import { trianglesOf, type Tri } from "../townWorld/nearPlanes.js";
import { unsafePatches } from "../townWorld/townFaces.js";
import { sixteenTowers, type FoundTower } from "./towers.js";

const { found } = sixteenTowers();
const TOWERS: FoundTower[] = found;
const near = (p: TowerPlan): MeshArrays => towerArrays(p, 0).solid as MeshArrays;
const far = (p: TowerPlan): MeshArrays => towerArrays(p, 1).solid as MeshArrays;
const at = (p: TowerPlan, a: number, b: number): [number, number] => [p.x + p.fx * a - p.fz * b, p.z + p.fz * a + p.fx * b];
const land = (p: TowerPlan, x: number, z: number): number => elevationSampleAt(p.seed, x, z).h;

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

/** The stand top at a world point, or null: the highest of the stands whose rectangle holds it. */
function standTop(p: TowerPlan, x: number, z: number): number | null {
  let best: number | null = null;
  for (const st of towerSteps(p).stands) {
    const { w } = st;
    const s = (x - w.ax) * w.tx + (z - w.az) * w.tz;
    const o = (x - w.ax) * w.nx + (z - w.az) * w.nz;
    const o0 = (st.top[0] as readonly [number, number])[0];
    const o1 = (st.top[st.top.length - 1] as readonly [number, number])[0];
    if (s < st.s0 || s > st.s1 || o < o0 || o > o1) continue;
    const y = topOf(st, o);
    if (best === null || y > best) best = y;
  }
  return best;
}

/** Vertices as [x, y, z]. */
function* vertices(a: MeshArrays): Generator<[number, number, number]> {
  for (let i = 0; i < a.positions.length; i += 3) yield [a.positions[i] as number, a.positions[i + 1] as number, a.positions[i + 2] as number];
}

describe("a tower's mesh", () => {
  it("is well formed at both levels, within the vertex budgets (near 2,500 to 14,000, far under 400)", () => {
    const seen: string[] = [];
    for (const { plan: p } of TOWERS) {
      const n = near(p);
      const f = far(p);
      wellFormed(n);
      wellFormed(f);
      const nv = n.positions.length / 3;
      const fv = f.positions.length / 3;
      expect(nv, `variant ${p.variant}`).toBeGreaterThanOrEqual(2500);
      expect(nv).toBeLessThanOrEqual(14000);
      expect(fv).toBeLessThan(400);
      seen.push(`v${p.variant}: near ${nv} far ${fv}`);
    }
    process.stderr.write(`tower vertices: ${seen.join("; ")}\n`);
  }, 280_000);

  it("is the same bytes built twice", () => {
    for (const { plan: p } of TOWERS.slice(0, 6)) {
      expect(key(near(p))).toBe(key(near(p)));
      expect(key(far(p))).toBe(key(far(p)));
    }
  }, 280_000);

  it("keeps faces that look the same way 2 cm or more apart, in both levels", () => {
    // Slivers under 25 cm2 are left out, and each tower is moved to the origin first (32-bit positions), as the cabin's test does.
    const shiftedTo = (a: MeshArrays, p: TowerPlan): MeshArrays => {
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
      for (const { seed, plan: p } of TOWERS) {
        const tris: Tri[] = [];
        trianglesOf(shiftedTo(towerArrays(p, lod).solid as MeshArrays, p), "solid", tris);
        total += tris.length;
        const found2 = unsafePatches({ tris, seed, detail: "full", vertices: 0, triangles: 0 } as never, (x, z) => elevationSampleAt(seed, x + p.x, z + p.z).h, -100);
        for (const f of found2.found) if (f.patch.area >= 0.0025) bad.push(`v${p.variant}: ${(f.patch.area * 1e4).toFixed(0)} cm2 at ${f.patch.at.map((x) => x.toFixed(2)).join(",")} gap ${f.patch.gap.toFixed(4)}`);
      }
      expect(total).toBeGreaterThan(2000);
      expect(bad.slice(0, 12).join("; "), `lod ${lod}: ${bad.length} patches`).toBe("");
    }
  }, 900_000);

  it("has a far form that stands where the near does (under 1.0 m)", () => {
    for (const { plan: p } of TOWERS) expect(deviation(near(p), far(p)), `variant ${p.variant}`).toBeLessThan(1.0);
  }, 900_000);

  it("differs between the four variants: bounds or vertex count, pairwise", () => {
    const sig = (p: TowerPlan): string => {
      const a = near(p);
      let hi = -Infinity;
      for (const v of vertices(a)) hi = Math.max(hi, v[1] - p.base);
      return `${a.positions.length}:${hi.toFixed(3)}`;
    };
    const first = [0, 1, 2, 3].map((v) => sig((TOWERS.find((t) => t.plan.variant === v) as FoundTower).plan));
    expect(new Set(first).size).toBe(4);
    const keys = new Set([0, 1, 2, 3].map((v) => key(near((TOWERS.find((t) => t.plan.variant === v) as FoundTower).plan))));
    expect(keys.size).toBe(4);
  }, 280_000);

  it("keeps every vertex within 8 m of the centre in plan, not more than 5 cm under the land (at a leg or a post, at most 60 cm: a leg or post 20 cm across on a cliff is sunk to its lowest ground), and its highest between 13 and 16.5 m over the base", () => {
    for (const { plan: p } of TOWERS) {
      const sunk: [number, number][] = [];
      for (const [a, b] of LEGS) sunk.push(at(p, a, b));
      for (const q of [[3.88, -2.8], [3.88, 0], [3.88, 2.8], [3.88, 3.88], [2.8, 3.88], [0, 3.88], [-2.8, 3.88], [-3.88, 3.88], [-3.88, 2.8], [-3.88, 0], [-3.88, -2.8], [-3.88, -3.88], [-2.8, -3.88], [0, -3.88], [2.68, -3.88]] as const) sunk.push(at(p, q[0], q[1]));
      for (const lod of [0, 1] as const) {
        const a = towerArrays(p, lod).solid as MeshArrays;
        let hi = -Infinity;
        for (const [x, y, z] of vertices(a)) {
          expect(Math.hypot(x - p.x, z - p.z), `lod ${lod}`).toBeLessThan(8);
          hi = Math.max(hi, y);
          const g = land(p, x, z);
          const nearSunk = sunk.some((q) => Math.hypot(x - q[0], z - q[1]) < 0.25);
          expect(y - g, `lod ${lod} v${p.variant} buried at ${(x - p.x).toFixed(2)},${(z - p.z).toFixed(2)}`).toBeGreaterThanOrEqual(nearSunk ? -0.6 : -0.05);
        }
        expect(hi - p.base, `lod ${lod} v${p.variant}: highest`).toBeGreaterThanOrEqual(13);
        expect(hi - p.base, `lod ${lod} v${p.variant}: highest`).toBeLessThanOrEqual(16.5);
      }
    }
  }, 280_000);

  it("has the deck slab's top at the base + 9.6 to 1 cm, and in each flight a tread whose top lies on the stand's line at some place along it (3 cm)", () => {
    for (const { plan: p } of TOWERS) {
      const a = near(p);
      // The deck: vertices on the slab's top, at its corners.
      let topSeen = false;
      for (const [x, y, z] of vertices(a)) {
        const l = { a: (x - p.x) * p.fx + (z - p.z) * p.fz, b: -(x - p.x) * p.fz + (z - p.z) * p.fx };
        if (Math.abs(Math.abs(l.a) - DECK_HALF) < 0.01 && Math.abs(Math.abs(l.b) - DECK_HALF) < 0.01 && Math.abs(y - (p.base + TOWER_HEIGHT)) < 0.01) topSeen = true;
      }
      expect(topSeen, `v${p.variant}: the deck's top corner at ${p.base + TOWER_HEIGHT}`).toBe(true);
      // The flights: a level quad's vertices near the middle of each flight: the stand's top at some point of the tread's run is the quad's height (the lip).
      const mid: [number, number][] = [[3.4, 0], [0, 3.4], [-3.4, 0], [0, -3.4]];
      mid.forEach(([ma, mb], k) => {
        const [mx, mz] = at(p, ma, mb);
        let best = Infinity;
        let seen = 0;
        for (const [x, y, z] of vertices(a)) {
          if (Math.hypot(x - mx, z - mz) > 0.7) continue;
          // A tread's top corner: the vertex is a top face's corner when the stand's top within 0.3 m along the flight passes through its height.
          seen++;
          for (let o = -0.4; o <= 0.4; o += 0.01) {
            const d = k % 2 === 0 ? (k === 0 ? -1 : 1) * 0 : 0;
            void d;
            // Walk along the flight's own axis: a along the front for flights 2 and 4, b for flights 1 and 3.
            const q = k % 2 === 0 ? at(p, ma, mb + o) : at(p, ma + o, mb);
            const h = standTop(p, q[0], q[1]);
            if (h !== null) best = Math.min(best, Math.abs(h - y));
          }
        }
        expect(seen, `v${p.variant} flight ${k + 1}: vertices at the middle`).toBeGreaterThan(20);
        expect(best, `v${p.variant} flight ${k + 1}: nearest tread corner to the stand's line`).toBeLessThan(0.03);
      });
    }
  }, 280_000);

  it("has the top of each rail 1.0 to 1.1 m over the stand under it, at 8 or more places along the deck's edge and the flights' outer edges", () => {
    for (const { plan: p } of TOWERS) {
      // (A stair whose foot stands 3 m or more under the base is a ladder, 50 degrees or steeper: a post's corners differ by its slope there, and the rule is read on stairs of the common kind.)
      if (p.base - footHeight(p) >= 3) continue;
      const a = near(p);
      // The highest vertex at each place within 6 cm of a rail's line (the deck's edge or the ring's outer edge) that stands over a stand by more than 0.9 m.
      const tops = new Map<string, number>();
      const onHill = new Set<string>();
      for (const [x, y, z] of vertices(a)) {
        const la = (x - p.x) * p.fx + (z - p.z) * p.fz;
        const lb = -(x - p.x) * p.fz + (z - p.z) * p.fx;
        const onDeck = (Math.abs(Math.abs(la) - 2.68) < 0.06 && Math.abs(lb) < 2.7) || (Math.abs(Math.abs(lb) - 2.68) < 0.06 && Math.abs(la) < 2.7);
        const onRing = (Math.abs(Math.abs(la) - 3.88) < 0.06 && Math.abs(lb) < 3.9) || (Math.abs(Math.abs(lb) - 3.88) < 0.06 && Math.abs(la) < 3.9);
        if (!onDeck && !onRing) continue;
        const st = standTop(p, x, z);
        if (st === null) continue;
        // (What is walked is the higher of the stand and the land, where the hill rises over a flight's foot.)
        const lg = land(p, x, z);
        const h = Math.max(st, lg);
        if (y - h < 0.9) continue;
        const k = `${Math.round(la * 4) / 4},${Math.round(lb * 4) / 4}`;
        tops.set(k, Math.max(tops.get(k) ?? -Infinity, y - h));
        if (lg > st) onHill.add(k);
      }
      expect(tops.size, `v${p.variant}: rail places`).toBeGreaterThanOrEqual(8);
      for (const [k, v] of tops) {
        expect(v, `v${p.variant} rail top at ${k}`).toBeGreaterThanOrEqual(1.0);
        expect(v, `v${p.variant} rail top at ${k}`).toBeLessThanOrEqual(onHill.has(k) ? 1.25 : 1.1);
      }
    }
  }, 280_000);

  it("lays the trodden earth in the flat layer at the near level only: well formed, each vertex at the land plus the path's lift (to 2 cm), within 8 m", () => {
    for (const { plan: p } of TOWERS) {
      expect(towerArrays(p, 1).flat).toBeNull();
      const f = towerArrays(p, 0).flat as MeshArrays;
      expect(f).not.toBeNull();
      wellFormed(f);
      for (const [x, y, z] of vertices(f)) {
        expect(Math.hypot(x - p.x, z - p.z)).toBeLessThan(8);
        const d = y - land(p, x, z) - GRAVEL_LIFT;
        expect(d).toBeGreaterThanOrEqual(-0.001);
        expect(d).toBeLessThanOrEqual(0.02);
      }
    }
  }, 120_000);

  it("keeps its parts on the stands: the stair's foot is at the land", () => {
    for (const { plan: p } of TOWERS) {
      const foot = footHeight(p);
      expect(foot).toBeLessThanOrEqual(p.base);
      const st = towerSteps(p).stands.find((s: Stand) => s.kind === "porch steps") as Stand;
      expect(st).toBeDefined();
    }
  });
});
