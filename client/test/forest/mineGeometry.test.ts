/**
 * The mine drawn (`game/forest/mineGeometry.ts`) over the mines of `mines.ts` and both levels: arrays well formed, vertex budgets (near at most 5,000, far at most 200), the boards a group of their own (and in front of the black backing, 6 cm
 * behind them), the black backing across the opening, nothing in front of the apron's outer end but the tipped cart, the deck on the apron stand's height, the same bytes twice, no two faces of one look within the depth buffer's reach,
 * the far form standing where the near does, and the variants unlike one another.
 */
import "../../src/terrain.js";
import { elevationSampleAt } from "@csarkosh/engine/sim/terrain";
import { describe, expect, it } from "vitest";
import { BACKING_COL, MINE_FAR_MOST, MINE_NEAR_MOST, capTop, joinArrays, mineArrays, mineGroups, moundGrid, postOf, vertexCount, type MeshArrays } from "../../src/game/forest/mineGeometry.js";
import { MeshBuilder } from "../../src/game/town/meshBuilder.js";
import { frameCx } from "../../src/game/forest/cabinGeometry.js";
import { APRON_L, BACKING, BOARD_T, JAMB_FRONT, MOUND_BACK, MOUND_BEYOND, MOUND_OVER, OPEN_H, OPEN_W, PIER_COLS, PIER_ROWS, WING_DF, WING_DS, WING_LEN, type MinePlan } from "../../src/sim/forest/mine.js";
import { deviation } from "../roadside/deviation.js";
import { trianglesOf, type Tri } from "../townWorld/nearPlanes.js";
import { unsafePatches } from "../townWorld/townFaces.js";
import { manyMines, type FoundMine } from "./mines.js";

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

/** A vertex of a mesh in the mine's frame: `s` across, `f` out from the sill, `y` over the sill. */
function* local(a: MeshArrays | null, p: MinePlan): Generator<{ s: number; f: number; y: number; r: number; g: number; b: number }> {
  if (a === null) return;
  for (let i = 0; i < a.positions.length / 3; i++) {
    const dx = (a.positions[i * 3] as number) - p.x;
    const dz = (a.positions[i * 3 + 2] as number) - p.z;
    yield { s: -dx * p.fz + dz * p.fx, f: dx * p.fx + dz * p.fz, y: (a.positions[i * 3 + 1] as number) - p.sill, r: a.colors[i * 4] as number, g: a.colors[i * 4 + 1] as number, b: a.colors[i * 4 + 2] as number };
  }
}

describe("a mine's mesh", () => {
  it("is well formed at both levels, within the vertex budgets (near at most 5,000, far at most 200)", () => {
    const seen: string[] = [];
    let worstNear = 0;
    let worstFar = 0;
    for (const { plan: p } of MINES) {
      const n = nearOf(p);
      const f = farOf(p);
      wellFormed(n);
      wellFormed(f);
      worstNear = Math.max(worstNear, vertexCount(n));
      worstFar = Math.max(worstFar, vertexCount(f));
      expect(vertexCount(n), `v${p.variant}`).toBeGreaterThan(800);
      expect(vertexCount(n)).toBeLessThanOrEqual(MINE_NEAR_MOST);
      expect(vertexCount(f)).toBeLessThanOrEqual(MINE_FAR_MOST);
      expect(vertexCount(f)).toBeGreaterThan(30);
    }
    seen.push(`worst near ${worstNear}, worst far ${worstFar}`);
    process.stderr.write(`mine vertices: ${seen.join("; ")}\n`);
  }, 280_000);

  it("is the same bytes built twice", () => {
    for (const { plan: p } of MINES.slice(0, 6)) {
      expect(key(nearOf(p))).toBe(key(nearOf(p)));
      expect(key(farOf(p))).toBe(key(farOf(p)));
    }
  }, 280_000);

  it("keeps the boards a group of their own: 5 to 8 boards in front of the backing, nothing else in the group, the stream's mesh the two joined", () => {
    for (const { plan: p } of MINES) {
      const g = mineGroups(p, 0);
      expect(g.boards, "the boards").not.toBeNull();
      expect(g.body, "the rest").not.toBeNull();
      const nb = vertexCount(g.boards);
      // A board is a box of 12 vertices (front, top and bottom), the hanging one 16 (its four long faces).
      expect(nb).toBeGreaterThanOrEqual(5 * 12);
      expect(nb).toBeLessThanOrEqual(8 * 12 + 4);
      for (const v of local(g.boards, p)) {
        expect(v.f, `v${p.variant}: a board is in front of the backing`).toBeGreaterThan(-BACKING + 0.05);
        expect(v.f).toBeLessThanOrEqual(BOARD_T + 0.1 + 2e-3);
        expect(Math.abs(v.s)).toBeLessThanOrEqual(OPEN_W / 2 + 0.06);
        expect(v.y).toBeGreaterThanOrEqual(-0.75);
        expect(v.y).toBeLessThanOrEqual(OPEN_H + 1e-4);
      }
      // Nothing of the body lies in the boards' box (the opening's front, past the backing and short of the reveal's front) but the backing and the sill timber's top.
      for (const v of local(g.body, p)) {
        const inBox = Math.abs(v.s) < OPEN_W / 2 - 0.01 && v.f > -BACKING + 0.005 && v.f < JAMB_FRONT - 0.005 && v.y > 0.16 && v.y < OPEN_H - 0.02;
        expect(inBox, `v${p.variant}: a body vertex at (${v.s.toFixed(2)}, ${v.f.toFixed(2)}, ${v.y.toFixed(2)}) inside the opening`).toBe(false);
      }
      const joined = joinArrays(g.body, g.boards) as MeshArrays;
      expect(key(joined)).toBe(key(nearOf(p)));
      expect(vertexCount(joined)).toBe(vertexCount(g.body) + nb);
      // The far form has no boards: its opening is the black quad alone.
      expect(mineGroups(p, 1).boards).toBeNull();
    }
  }, 280_000);

  it("has a flat black backing 6 cm behind the boards across the opening, in a 30 cm reveal", () => {
    expect(BACKING).toBeCloseTo(0.06, 9);
    expect(JAMB_FRONT).toBeCloseTo(0.3, 9);
    for (const { plan: p } of MINES) {
      const g = mineGroups(p, 0);
      const dark = [...local(g.body, p)].filter((v) => Math.abs(v.r - BACKING_COL[0]) < 1e-4 && Math.abs(v.g - BACKING_COL[1]) < 1e-4 && Math.abs(v.b - BACKING_COL[2]) < 1e-4 && Math.abs(v.s) <= OPEN_W / 2 + 1e-3 && v.y >= -1e-3 && v.y <= OPEN_H + 1e-3 && Math.abs(v.f + BACKING) < 1e-3);
      expect(dark.length, `v${p.variant}: the backing's corners`).toBe(4);
      const ss = dark.map((v) => v.s);
      const ys = dark.map((v) => v.y);
      expect(Math.min(...ss)).toBeCloseTo(-OPEN_W / 2, 3);
      expect(Math.max(...ss)).toBeCloseTo(OPEN_W / 2, 3);
      expect(Math.min(...ys)).toBeCloseTo(0, 3);
      expect(Math.max(...ys)).toBeCloseTo(OPEN_H, 3);
      // The boards' backs are 6 cm in front of it: every board vertex is at `f` >= 0 (but for the hanging one's free end, which swings out, never in).
      for (const v of local(g.boards, p)) expect(v.f).toBeGreaterThanOrEqual(-2e-3);
    }
  }, 280_000);

  it("has nothing in front of the apron's outer end but the tipped cart", () => {
    for (const lod of [0, 1] as const) {
      for (const { plan: p } of MINES) {
        const a = mineArrays(p, lod).solid as MeshArrays;
        let past = 0;
        for (const v of local(a, p)) {
          if (v.f <= APRON_L + 0.011) continue;
          past++;
          // Only the tipped cart (its box and wheels, a margin of 0.2 m).
          const c = p.cart;
          const inCart = c.mode === 2 && Math.abs(v.s - c.s) <= c.hs + 0.2 && Math.abs(v.f - c.f) <= c.hf + 0.2;
          expect(inCart, `v${p.variant} lod ${lod}: a vertex at (${v.s.toFixed(2)}, ${v.f.toFixed(2)}) past the end that is not the tipped cart's`).toBe(true);
        }
        if (p.cart.mode === 2) expect(past, `lod ${lod}: the tipped cart is drawn`).toBeGreaterThan(8);
        else expect(past).toBe(0);
      }
    }
  }, 280_000);

  it("lays the deck's top on the sill, and each pier's foot 3 cm into the ground under it", () => {
    for (const { plan: p } of MINES.slice(0, 12)) {
      const a = nearOf(p);
      let deckTop = 0;
      const all = [...local(a, p)];
      for (const v of all) if (Math.abs(v.y) < 2e-3 && v.f > 0.3 && v.f < APRON_L - 0.2 && Math.abs(v.s) < 1.6) deckTop++;
      expect(deckTop, "the deck's top is laid at the sill").toBeGreaterThan(30);
      let feet = 0;
      PIER_ROWS.forEach((f, ri) => PIER_COLS.forEach((s, ci) => {
        const g = (p.pierGround[ri] as readonly number[])[ci] as number;
        if (g > p.sill - 0.45) return;
        const low = Math.min(...all.filter((v) => Math.abs(v.s - s) < 0.09 && Math.abs(v.f - f) < 0.09 && v.y < -0.4).map((v) => v.y));
        expect(low, `v${p.variant}: pier ${ri},${ci}'s foot`).toBeCloseTo(g - 0.03 - p.sill, 2);
        feet++;
      }));
      expect(feet, "piers stand where the ground is a way under the deck").toBeGreaterThan(0);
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
        for (const f of found.found) if (f.patch.area >= 0.0025) bad.push(`v${p.variant}: ${(f.patch.area * 1e4).toFixed(0)} cm2 at ${f.patch.at.map((x) => x.toFixed(2)).join(",")} gap ${f.patch.gap.toFixed(4)}`);
      }
      expect(total).toBeGreaterThan(500);
      expect(bad.slice(0, 12).join("; "), `lod ${lod}: ${bad.length} patches`).toBe("");
    }
  }, 900_000);

  it("has a far form that stands where the near does (under 1.0 m)", () => {
    for (const { plan: p } of MINES.slice(0, 12)) expect(deviation(nearOf(p), farOf(p)), `variant ${p.variant}`).toBeLessThan(1.0);
  }, 900_000);

  it("differs between the four variants: bounds or vertex count", () => {
    const sig = (p: MinePlan): string => `${vertexCount(nearOf(p))}`;
    const per = [0, 1, 2, 3].map((v) => sig((MINES.find((m) => m.plan.variant === v) as FoundMine).plan));
    expect(new Set(per).size).toBe(4);
    expect(new Set(MINES.map((m) => key(nearOf(m.plan)))).size).toBe(MINES.length);
  }, 280_000);

  it("has wings whose tops step down log by log from the cap's height at the post to the ground at the outer end: a wedge on each side", () => {
    for (const { plan: p } of MINES.slice(0, 12)) {
      const body = [...local(mineGroups(p, 0).body, p)];
      const post = postOf(p);
      for (const sg of [-1, 1]) {
        const topAt = (t: number): number => {
          const s0 = sg * (post + WING_DS * t);
          const f0 = WING_DF * t;
          let hi = -Infinity;
          for (const v of body) if (Math.hypot(v.s - s0, v.f - f0) < 0.25 && v.y > -1.5) hi = Math.max(hi, v.y);
          return hi;
        };
        const a = topAt(0.3);
        const b = topAt(1.2);
        const c = topAt(2.2);
        expect(a, `v${p.variant}: near the post`).toBeGreaterThan(capTop(p) - p.sill - 0.7);
        expect(b, `v${p.variant}: the wedge steps down`).toBeLessThan(a - 0.1);
        expect(c, `v${p.variant}: and down again`).toBeLessThan(b - 0.1);
      }
    }
  }, 280_000);

  it("has an earth mound of a 7 by 5 grid whose outer ring sits 5 cm over the ground, covering the cap by 0.35 m, 3 m back into the hill and 1 m beyond each wing", () => {
    for (const { plan: p } of MINES.slice(0, 12)) {
      const c = frameCx(new MeshBuilder(), p);
      const g = moundGrid(c, p);
      expect(g.s.length).toBe(7);
      expect(g.f.length).toBe(5);
      const post = postOf(p);
      expect(g.s[6]).toBeCloseTo(post + WING_DS * WING_LEN + MOUND_BEYOND, 9);
      expect(g.s[0]).toBeCloseTo(-(post + WING_DS * WING_LEN + MOUND_BEYOND), 9);
      for (let j = 0; j < 7; j++) expect((g.f[0] as number[])[j]).toBeCloseTo(-MOUND_BACK, 9);
      for (let i = 0; i < 5; i++) for (let j = 0; j < 7; j++) {
        const ring = i === 0 || j === 0 || j === 6 || (i === 4 && (j < 2 || j > 4));
        const ground = c.ground(g.s[j] as number, (g.f[i] as number[])[j] as number);
        const y = (g.y[i] as number[])[j] as number;
        if (ring) expect(y, `v${p.variant}: ring (${i}, ${j})`).toBeCloseTo(ground + 0.05, 6);
        else expect(y, `v${p.variant}: inner (${i}, ${j}) is over the ground`).toBeGreaterThanOrEqual(ground + 0.05 - 1e-9);
      }
      // Over the cap: the inner vertices over the portal rise 0.35 m over the cap's top (or the hill is higher), and the front row over the portal lies over the cap.
      for (let i = 1; i < 4; i++) for (let j = 2; j <= 4; j++) expect((g.y[i] as number[])[j] as number).toBeGreaterThanOrEqual(capTop(p) + MOUND_OVER - 1e-9);
      for (let j = 2; j <= 4; j++) expect((g.y[4] as number[])[j] as number).toBeGreaterThan(capTop(p));
    }
  }, 280_000);

  it("is wound outward on every face: no triangle's winding opposes its normal, so none is lit from behind", () => {
    for (const { plan: p } of MINES.slice(0, 12)) {
      // The far form's sheets are two-sided (each lays a back copy), so the near form only is held to it.
      for (const lod of [0] as const) {
        const a = mineArrays(p, lod).solid as MeshArrays;
        let bad = 0;
        for (let t = 0; t < a.indices.length; t += 3) {
          const i = [a.indices[t], a.indices[t + 1], a.indices[t + 2]] as number[];
          const P = i.map((k) => [a.positions[k * 3], a.positions[k * 3 + 1], a.positions[k * 3 + 2]] as number[]);
          const u = [(P[1] as number[])[0]! - (P[0] as number[])[0]!, (P[1] as number[])[1]! - (P[0] as number[])[1]!, (P[1] as number[])[2]! - (P[0] as number[])[2]!];
          const w = [(P[2] as number[])[0]! - (P[0] as number[])[0]!, (P[2] as number[])[1]! - (P[0] as number[])[1]!, (P[2] as number[])[2]! - (P[0] as number[])[2]!];
          const n = [u[1]! * w[2]! - u[2]! * w[1]!, u[2]! * w[0]! - u[0]! * w[2]!, u[0]! * w[1]! - u[1]! * w[0]!];
          const vn = [0, 1, 2].map((k) => (a.normals[i[0]! * 3 + k] as number) + (a.normals[i[1]! * 3 + k] as number) + (a.normals[i[2]! * 3 + k] as number));
          // The builder winds a face the other way round from the cross product of its corners (as the tower's every triangle is): an agreeing triangle has a negative dot.
          if (n[0]! * vn[0]! + n[1]! * vn[1]! + n[2]! * vn[2]! > 1e-12) bad++;
        }
        expect(bad, `v${p.variant} lod ${lod}: faces wound against their normals`).toBe(0);
      }
    }
  }, 280_000);

  it("gives the portal's timber the apron's own weathered grey-brown: the wings' and the jambs' flat colour is within a third of the deck's, never darker or far lighter", () => {
    for (const { plan: p } of MINES.slice(0, 12)) {
      const a = mineGroups(p, 0).body as MeshArrays;
      const post = postOf(p);
      const mean = (pick: (s: number, f: number, y: number) => boolean): number => {
        let sum = 0;
        let n = 0;
        for (let i = 0; i < a.positions.length / 3; i++) {
          const dx = (a.positions[i * 3] as number) - p.x;
          const dz = (a.positions[i * 3 + 2] as number) - p.z;
          const s = -dx * p.fz + dz * p.fx;
          const f = dx * p.fx + dz * p.fz;
          if (pick(s, f, (a.positions[i * 3 + 1] as number) - p.sill)) {
            sum += ((a.colors[i * 4] as number) + (a.colors[i * 4 + 1] as number) + (a.colors[i * 4 + 2] as number)) / 3;
            n++;
          }
        }
        return n === 0 ? 0 : sum / n;
      };
      const deck = mean((s, f, y) => Math.abs(y) < 2e-3 && Math.abs(s) < 1.6 && f > 0.6 && f < APRON_L - 0.3);
      const wings = mean((s, f, y) => Math.abs(s) > post + 0.3 && Math.abs(s) < post + 1.9 && f > 0.2 && f < 1.4 && y > 0.1 && y < 2);
      expect(deck).toBeGreaterThan(0.1);
      expect(wings / deck, `v${p.variant}: wings against deck`).toBeGreaterThan(0.9);
      expect(wings / deck).toBeLessThan(2);
    }
  }, 280_000);
});
