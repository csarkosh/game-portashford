/**
 * The table drawn (`game/forest/tableGeometry.ts`) over the tables of the first six worlds, cells i 0..15, j -16..15, both levels: arrays well formed, the vertex budgets (near 3,500 in the worst case, far 120), the same bytes twice, no
 * two faces that look one way within the depth buffer's reach, the far form standing where the near does, every vertex within 5 m of the table's middle and none buried but by a leg's own depth, the lamp's glass where `tableLight`
 * says, the three states unlike one another, and a worst case built by hand (eight chairs, every kind of thing, the leaves and the dragged cloth).
 */
import "../../src/terrain.js";
import { elevationSampleAt } from "@csarkosh/engine/sim/terrain";
import { describe, expect, it } from "vitest";
import { tableLight } from "../../src/game/forest/lights.js";
import { LAMP_GLASS_R, TABLE_FAR_MOST, TABLE_NEAR_MOST, lampGlassAt, tableArrays, type MeshArrays } from "../../src/game/forest/tableGeometry.js";
import { ITEM_BOWL, ITEM_CLOTH, ITEM_JUG, ITEM_LAMP, ITEM_LOAF, ITEM_POT, tablePlan, tableWorld, type TableItem, type TablePlan } from "../../src/sim/forest/table.js";
import { deviation } from "../roadside/deviation.js";
import { trianglesOf, type Tri } from "../townWorld/nearPlanes.js";
import { describe as describePatch, unsafePatches } from "../townWorld/townFaces.js";
import { ALL_SEEDS } from "../town/estuaryZones.js";

const FOUND: { seed: number; i: number; j: number; plan: TablePlan }[] = [];
for (const seed of ALL_SEEDS.slice(0, 6)) for (let i = 0; i < 16; i++) for (let j = -16; j < 16; j++) {
  const plan = tablePlan(seed, i, j);
  if (plan !== null) FOUND.push({ seed, i, j, plan });
}
/** Every table of the sample, and thirty-two of them spread evenly for the slower checks. */
const TABLES = FOUND.map((f) => f.plan);
const SPREAD: TablePlan[] = [];
for (let k = 0; k < 32; k++) SPREAD.push(TABLES[Math.floor((k * TABLES.length) / 32)] as TablePlan);

const near = (p: TablePlan): MeshArrays => tableArrays(p, 0).solid as MeshArrays;
const far = (p: TablePlan): MeshArrays => tableArrays(p, 1).solid as MeshArrays;
const count = (a: MeshArrays): number => a.positions.length / 3;
const ground = (p: TablePlan, x: number, z: number): number => elevationSampleAt(p.seed, x, z).h;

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

/** The worst case by hand: the longest table with every chair (eight, a mix of poses, one broken), a setting at each, one of every thing in the middle, old (leaves) and with its cloth dragged. */
function worstPlan(): TablePlan {
  const base = TABLES.filter((p) => p.length === 3).sort((a, b) => b.chairs.length - a.chairs.length)[0] as TablePlan;
  const chairs = Array.from({ length: 8 }, (_, k) => {
    const c = base.chairs[k % base.chairs.length] as TablePlan["chairs"][number];
    return { ...c, seat: k, pose: (k === 0 ? 1 : k === 1 ? 2 : 0) as 0 | 1 | 2, broken: k === 7 };
  });
  const settings: TableItem[] = [];
  for (let k = 0; k < 8; k++) {
    const plate = base.items.find((q) => q.kind === 0) as TableItem;
    for (const [kind, off] of [[0, 0], [1, 0.19], [2, -0.17]] as const) settings.push({ ...plate, kind, s: plate.s + off, seat: k, state: kind === 1 && k === 0 ? 1 : 0 });
  }
  const middle: TableItem[] = [ITEM_LAMP, ITEM_POT, ITEM_LOAF, ITEM_JUG, ITEM_CLOTH, ITEM_BOWL].map((kind) => ({ kind, s: base.s, f: base.f, ds: 0, df: 1, state: 0, seat: -1 }));
  return { ...base, state: 2, cloth: 2, drag: 1, chairs, items: [...settings, ...middle] };
}

describe("a table's mesh", () => {
  it("is well formed at both levels and within the vertex budgets (near 3,500, far 120), the worst case by hand (eight chairs, every kind of thing, stacked on one another) among them", () => {
    let hi = 0;
    let lo = Infinity;
    let fhi = 0;
    for (const p of TABLES) {
      const n = near(p);
      const f = far(p);
      wellFormed(n);
      wellFormed(f);
      hi = Math.max(hi, count(n));
      lo = Math.min(lo, count(n));
      fhi = Math.max(fhi, count(f));
      expect(count(n)).toBeGreaterThanOrEqual(300);
      expect(count(n)).toBeLessThanOrEqual(TABLE_NEAR_MOST);
      expect(count(f)).toBeLessThanOrEqual(TABLE_FAR_MOST);
    }
    const worst = worstPlan();
    wellFormed(near(worst));
    process.stderr.write(`table vertices: near ${lo}..${hi} over ${TABLES.length} tables, by hand ${count(near(worst))}; far max ${fhi}\n`);
    expect(count(near(worst))).toBeLessThanOrEqual(TABLE_NEAR_MOST);
    expect(count(far(worst))).toBeLessThanOrEqual(TABLE_FAR_MOST);
    expect(count(near(worst))).toBeGreaterThanOrEqual(hi);
  }, 120_000);

  it("is the same bytes built twice, a pure function of the plan", () => {
    for (const p of SPREAD.slice(0, 12)) {
      expect(key(near(p))).toBe(key(near(p)));
      expect(key(far(p))).toBe(key(far(p)));
    }
  }, 120_000);

  it("keeps faces that look the same way 2 cm or more apart, in both levels", () => {
    const shiftedTo = (a: MeshArrays, p: TablePlan): MeshArrays => {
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
      for (const p of SPREAD) {
        const tris: Tri[] = [];
        trianglesOf(shiftedTo(tableArrays(p, lod).solid as MeshArrays, p), "solid", tris);
        total += tris.length;
        const found = unsafePatches({ tris, seed: p.seed, detail: "full", vertices: 0, triangles: 0 } as never, (x, z) => elevationSampleAt(p.seed, x + p.x, z + p.z).h, -100);
        for (const f of found.found) if (f.patch.area >= 0.01) bad.push(`state ${p.state}: ${describePatch(f.patch, p.seed, "full")}`);
      }
      expect(total).toBeGreaterThan(500);
      expect(bad, `lod ${lod}`).toEqual([]);
    }
  }, 280_000);

  it("has a far form that stands where the near does (under 1.0 m)", () => {
    for (const p of SPREAD) expect(deviation(near(p), far(p)), `state ${p.state}`).toBeLessThan(1.0);
  }, 280_000);

  it("keeps every vertex within 5 m of the table's middle and under 2.2 m over the ground, none more than 25 cm under it, and each leg's foot 3 cm into its own ground", () => {
    for (const p of TABLES) {
      const mid = tableWorld(p, p.s, p.f);
      const legs = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => tableWorld(p, p.s + (a as number) * (p.width / 2 - 0.06), p.f + (b as number) * (p.length / 2 - 0.06)));
      for (const lod of [0, 1] as const) {
        const a = tableArrays(p, lod).solid as MeshArrays;
        for (let i = 0; i < a.positions.length; i += 3) {
          const x = a.positions[i] as number;
          const y = a.positions[i + 1] as number;
          const z = a.positions[i + 2] as number;
          expect(Math.hypot(x - mid[0], z - mid[1]), `lod ${lod}`).toBeLessThan(5);
          const g = ground(p, x, z);
          expect(y - g, `lod ${lod} high`).toBeLessThanOrEqual(2.2);
          expect(y - g, `lod ${lod} buried at ${(x - mid[0]).toFixed(2)},${(z - mid[1]).toFixed(2)}`).toBeGreaterThanOrEqual(-0.25);
        }
      }
      // The legs (near level): the lowest vertex within 6 cm of a leg's middle is 3 cm under its ground there, within the ground's own tilt across the leg.
      const a = near(p);
      legs.forEach((q, k) => {
        let low = Infinity;
        for (let i = 0; i < a.positions.length; i += 3) {
          if (Math.hypot((a.positions[i] as number) - q[0], (a.positions[i + 2] as number) - q[1]) < 0.06) low = Math.min(low, (a.positions[i + 1] as number) - (p.ground[k] as number));
        }
        expect(low, `leg ${k}`).toBeGreaterThan(-0.045);
        expect(low, `leg ${k}`).toBeLessThan(-0.015);
      });
    }
  }, 120_000);

  it("draws the lamp's glass where tableLight says, to 5 cm (the glass is the only surface of its grey)", () => {
    for (const p of SPREAD) {
      const light = tableLight(p, p.seed, 0, 0);
      const g = lampGlassAt(p);
      expect(light.x).toBe(g.x);
      expect(light.y).toBe(g.y);
      expect(light.z).toBe(g.z);
      const a = near(p);
      let n = 0;
      let x0 = Infinity;
      let x1 = -Infinity;
      let y0 = Infinity;
      let y1 = -Infinity;
      let z0 = Infinity;
      let z1 = -Infinity;
      for (let i = 0; i < count(a); i++) {
        const r = a.colors[i * 4] as number;
        const gr = a.colors[i * 4 + 1] as number;
        const b = a.colors[i * 4 + 2] as number;
        if (Math.abs(r - 0.35) > 0.004 || Math.abs(gr - 0.36) > 0.004 || Math.abs(b - 0.37) > 0.004) continue;
        n++;
        x0 = Math.min(x0, a.positions[i * 3] as number);
        x1 = Math.max(x1, a.positions[i * 3] as number);
        y0 = Math.min(y0, a.positions[i * 3 + 1] as number);
        y1 = Math.max(y1, a.positions[i * 3 + 1] as number);
        z0 = Math.min(z0, a.positions[i * 3 + 2] as number);
        z1 = Math.max(z1, a.positions[i * 3 + 2] as number);
      }
      expect(n, "the chimney's vertices").toBeGreaterThan(10);
      expect(Math.abs((x0 + x1) / 2 - light.x)).toBeLessThan(0.05);
      expect(Math.abs((y0 + y1) / 2 - light.y)).toBeLessThan(0.05);
      expect(Math.abs((z0 + z1) / 2 - light.z)).toBeLessThan(0.05);
      // 12 cm across (corners) and 22 cm tall.
      expect(y1 - y0).toBeGreaterThan(0.21);
      expect(y1 - y0).toBeLessThan(0.23);
      expect(Math.max(x1 - x0, z1 - z0)).toBeLessThan(2 * LAMP_GLASS_R + 0.01);
      // And it stands on the top (or the cloth) at the middle of the table.
      expect(Math.abs(light.y - (p.rest + 0.2))).toBeLessThan(0.001);
    }
  }, 120_000);

  it("differs between the three states, and between two tables of one", () => {
    for (let s = 0; s < 3; s++) {
      const same = TABLES.filter((p) => p.state === s);
      expect(same.length).toBeGreaterThan(10);
      expect(key(near(same[0] as TablePlan))).not.toBe(key(near(same[1] as TablePlan)));
    }
    const firsts = [0, 1, 2].map((s) => key(near(TABLES.find((p) => p.state === s) as TablePlan)));
    expect(new Set(firsts).size).toBe(3);
  }, 120_000);

  it("lays a cloth higher than the bare top (by 2.5 cm), a dragged corner down to the ground, and a lying chair low", () => {
    const withCloth = TABLES.find((p) => p.cloth === 2 && p.state === 1) as TablePlan;
    const bare = TABLES.find((p) => p.cloth === 0) as TablePlan;
    expect(withCloth.rest - withCloth.top).toBeCloseTo(0.025, 9);
    expect(bare.rest).toBe(bare.top);
    // The interrupted table's cloth reaches the ground (within 6 cm of it) at its dragged corner.
    const a = near(withCloth);
    const [sa, fa] = [[-1, -1], [1, -1], [1, 1], [-1, 1]][withCloth.drag] as number[];
    const corner = tableWorld(withCloth, withCloth.s + (sa as number) * (withCloth.width / 2), withCloth.f + (fa as number) * (withCloth.length / 2));
    let low = Infinity;
    for (let i = 0; i < a.positions.length; i += 3) {
      if (Math.hypot((a.positions[i] as number) - corner[0], (a.positions[i + 2] as number) - corner[1]) < 0.15) low = Math.min(low, (a.positions[i + 1] as number) - ground(withCloth, a.positions[i] as number, a.positions[i + 2] as number));
    }
    expect(low).toBeLessThan(0.06);
    // A chair on its back stands under 45 cm.
    const over = TABLES.find((p) => p.chairs.some((c) => c.pose === 1)) as TablePlan;
    const c = over.chairs.find((q) => q.pose === 1) as TablePlan["chairs"][number];
    const cw = tableWorld(over, c.s, c.f);
    const b = near(over);
    let top = -Infinity;
    for (let i = 0; i < b.positions.length; i += 3) {
      if (Math.hypot((b.positions[i] as number) - cw[0], (b.positions[i + 2] as number) - cw[1]) < 0.3) top = Math.max(top, (b.positions[i + 1] as number) - ground(over, b.positions[i] as number, b.positions[i + 2] as number));
    }
    expect(top).toBeLessThan(0.45);
  }, 120_000);
});
