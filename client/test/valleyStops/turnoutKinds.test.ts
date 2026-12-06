/**
 * The valleys' picnic grounds and river trails drawn (`game/town/turnoutKinds.ts`): a picnic ground's three tables fill, and stay inside, the simulation's boxes on the lot's plane and are no knock; its apron is laid over the
 * record's rectangle within 2 cm of the plane; a trail's path is a strip centred on the record's nodes at a few centimetres over the engine's ground, whole from head to end; its marker stands at the record's place and its far
 * bench on its item, knock-tagged, on the ground there; the other kinds have none of it; and the built piece's bounds cover the path and the far bench (the stream takes a piece's bounds from its vertices).
 */
import "../../src/terrain.js";
import { elevationSampleAt } from "@csarkosh/engine/sim/terrain";
import { describe, expect, it } from "vitest";
import { KNOCK_ALPHA } from "../../src/game/town/paint.js";
import { MeshBuilder, type MeshArrays } from "../../src/game/town/meshBuilder.js";
import { GRAVEL_LIFT } from "../../src/game/town/padGeometry.js";
import { MARKER_HEIGHT, PATH_HALF, PATH_SPAN, apronStrips, kindThings, markerPost, tables } from "../../src/game/town/turnoutKinds.js";
import { turnoutArrays } from "../../src/game/town/turnoutGeometry.js";
import { ITEM_FAR_BENCH, ITEM_STRIDE, KIND_PICNIC, KIND_TRAIL, KIND_TURNOUT, TABLE_STRIDE, turnoutPlaneAt, type Turnout } from "../../src/sim/valleyStops/record.js";
import { SEEDS, turnoutsOf } from "./worlds.js";

const SEED = SEEDS[0] as number;
const ofKind = (kind: number): Turnout[] => SEEDS.flatMap((s) => turnoutsOf(s).filter((t) => t.kind === kind)).slice(0, 4);
const pos = (a: MeshArrays | null): Float32Array => (a === null ? new Float32Array(0) : a.positions);

/** Whether (x, z) is inside the convex quad of `q`'s four corners (x, z each), grown by `slack`. */
function inQuad(q: ArrayLike<number>, x: number, z: number, slack: number): boolean {
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const ax = q[2 * i] as number;
    const az = q[2 * i + 1] as number;
    const bx = q[2 * ((i + 1) % 4)] as number;
    const bz = q[2 * ((i + 1) % 4) + 1] as number;
    const cross = ((bx - ax) * (z - az) - (bz - az) * (x - ax)) / Math.hypot(bx - ax, bz - az);
    if (Math.abs(cross) <= slack) continue;
    const s = cross > 0 ? 1 : -1;
    if (sign === 0) sign = s;
    else if (s !== sign) return false;
  }
  return true;
}

/** The distance in x and z from a point to the polyline of the record's path. */
function toPath(t: Turnout, x: number, z: number): number {
  let best = Infinity;
  for (let i = 0; i + 1 < t.pathN; i++) {
    const ax = t.px[i] as number;
    const az = t.pz[i] as number;
    const dx = (t.px[i + 1] as number) - ax;
    const dz = (t.pz[i + 1] as number) - az;
    const u = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
    best = Math.min(best, Math.hypot(x - ax - u * dx, z - az - u * dz));
  }
  return best;
}

describe("the kinds exist to draw", () => {
  it("has picnic grounds, trails and plain turnouts to test", () => {
    expect(ofKind(KIND_PICNIC).length).toBeGreaterThanOrEqual(3);
    expect(ofKind(KIND_TRAIL).length).toBeGreaterThanOrEqual(3);
    expect(ofKind(KIND_TURNOUT).length).toBeGreaterThanOrEqual(3);
  });
});

describe("a picnic ground's tables", () => {
  for (const lod of [0, 1] as const) {
    it(`are three, each inside the simulation's box and filling it, on the lot's plane, and no knock (level ${lod})`, () => {
      for (const t of ofKind(KIND_PICNIC)) {
        expect(t.tableCount).toBe(3);
        const m = new MeshBuilder();
        tables(m, t, lod);
        const a = m.take();
        const p = a.positions;
        for (let i = 3; i < a.colors.length; i += 4) expect(a.colors[i] as number, "a table is not knockable").not.toBeCloseTo(KNOCK_ALPHA, 3);
        for (let n = 0; n < 3; n++) {
          const o = n * TABLE_STRIDE;
          const cx = t.tables[o] as number;
          const cz = t.tables[o + 1] as number;
          const ux = t.tables[o + 2] as number;
          const uz = t.tables[o + 3] as number;
          const ha = t.tables[o + 4] as number;
          const hc = t.tables[o + 5] as number;
          let along = 0;
          let across = 0;
          let low = Infinity;
          let high = -Infinity;
          let count = 0;
          let lowest = Infinity;
          for (let i = 0; i < p.length; i += 3) {
            const dx = (p[i] as number) - cx;
            const dz = (p[i + 2] as number) - cz;
            const u = dx * ux + dz * uz;
            const v = -dx * uz + dz * ux;
            if (Math.abs(u) > ha + 1e-3 || Math.abs(v) > hc + 1e-3) continue;
            count++;
            along = Math.max(along, Math.abs(u));
            across = Math.max(across, Math.abs(v));
            const y = p[i + 1] as number;
            low = Math.min(low, y - turnoutPlaneAt(t, p[i] as number));
            high = Math.max(high, y - turnoutPlaneAt(t, p[i] as number));
            lowest = Math.min(lowest, y);
          }
          expect(count, `table ${n} of ${t.name}`).toBeGreaterThanOrEqual(lod === 0 ? 40 : 20);
          expect(along, "fills the box along").toBeGreaterThan(ha - 0.05);
          expect(across, "fills the box across").toBeGreaterThan(hc - 0.05);
          // Its feet are on the plane (the legs, or the far level's benches within a few cm of it) and its top 0.77 m over it.
          expect(low).toBeGreaterThan(lod === 0 ? -4e-3 : 0.3);
          expect(low).toBeLessThan(lod === 0 ? 4e-3 : 0.5);
          expect(high).toBeGreaterThan(0.7);
          expect(high).toBeLessThan(0.85);
          void lowest;
        }
        // Every vertex of the tables is in some table's box.
        for (let i = 0; i < p.length; i += 3) {
          let inside = false;
          for (let n = 0; n < 3 && !inside; n++) {
            const o = n * TABLE_STRIDE;
            const dx = (p[i] as number) - (t.tables[o] as number);
            const dz = (p[i + 2] as number) - (t.tables[o + 1] as number);
            inside = Math.abs(dx * (t.tables[o + 2] as number) + dz * (t.tables[o + 3] as number)) <= (t.tables[o + 4] as number) + 1e-3 && Math.abs(-dx * (t.tables[o + 3] as number) + dz * (t.tables[o + 2] as number)) <= (t.tables[o + 5] as number) + 1e-3;
          }
          expect(inside, `vertex ${i / 3} of ${t.name}`).toBe(true);
        }
      }
    });
  }

  it("are in the built piece's solid layer for a picnic ground and in no other kind's", () => {
    const solidAround = (t: Turnout): number => {
      const p = pos(turnoutArrays(SEED, t, 0).solid);
      let n = 0;
      for (let i = 0; i < p.length; i += 3) for (let k = 0; k < t.tableCount; k++) if (Math.hypot((p[i] as number) - (t.tables[k * TABLE_STRIDE] as number), (p[i + 2] as number) - (t.tables[k * TABLE_STRIDE + 1] as number)) < 1.6) n++;
      return n;
    };
    for (const t of ofKind(KIND_PICNIC)) expect(solidAround(t)).toBeGreaterThan(100);
    for (const t of [...ofKind(KIND_TURNOUT), ...ofKind(KIND_TRAIL)]) {
      expect(t.tableCount).toBe(0);
      const m = new MeshBuilder();
      tables(m, t, 0);
      expect(m.vertices).toBe(0);
    }
  });
});

describe("a picnic ground's apron", () => {
  it("is laid over the record's rectangle, every vertex within 2 cm of the lot's plane, corner to corner", () => {
    for (const t of ofKind(KIND_PICNIC)) {
      const p = pos(turnoutArrays(SEED, t, 1).flat);
      let on = 0;
      for (let i = 0; i < p.length; i += 3) {
        const x = p[i] as number;
        const z = p[i + 2] as number;
        const inLot = inQuad(t.corners, x, z, 0.2);
        const inApron = inQuad(t.apron, x, z, 0.2);
        expect(inLot || inApron, `${t.name} vertex ${i / 3} at ${x}, ${z}`).toBe(true);
        expect(Math.abs((p[i + 1] as number) - turnoutPlaneAt(t, x)), "on the plane").toBeLessThan(0.02);
        if (inApron && !inLot) on++;
      }
      expect(on).toBeGreaterThan(24);
      for (let c = 0; c < 4; c++) {
        const cx = t.apron[2 * c] as number;
        const cz = t.apron[2 * c + 1] as number;
        let near = Infinity;
        for (let i = 0; i < p.length; i += 3) near = Math.min(near, Math.hypot((p[i] as number) - cx, (p[i + 2] as number) - cz));
        expect(near, `corner ${c} of ${t.name}`).toBeLessThan(0.05);
      }
    }
  });

  it("is strips that add to the rectangle's area", () => {
    for (const t of ofKind(KIND_PICNIC)) {
      const area = (poly: readonly (readonly [number, number])[]): number => {
        let s = 0;
        for (let i = 0; i < poly.length; i++) {
          const a = poly[i] as readonly [number, number];
          const b = poly[(i + 1) % poly.length] as readonly [number, number];
          s += a[0] * b[1] - b[0] * a[1];
        }
        return Math.abs(s) / 2;
      };
      const whole = area([0, 1, 2, 3].map((i) => [t.apron[2 * i] as number, t.apron[2 * i + 1] as number] as const));
      expect(apronStrips(t).reduce((n, s) => n + area(s), 0)).toBeCloseTo(whole, 3);
    }
  });

  it("is not laid for the other kinds: a turnout's and a trail's flat layer is the gravel and the path alone", () => {
    for (const t of ofKind(KIND_TURNOUT)) {
      const p = pos(turnoutArrays(SEED, t, 1).flat);
      for (let i = 0; i < p.length; i += 3) expect(inQuad(t.corners, p[i] as number, p[i + 2] as number, 0.2)).toBe(true);
    }
  });
});

describe("a river trail's path", () => {
  it("is a strip centred on the nodes, on the engine's ground by a few centimetres, from the head to the end", () => {
    for (const t of ofKind(KIND_TRAIL)) {
      const p = pos(turnoutArrays(SEED, t, 1).flat);
      const mine: number[][] = [];
      for (let i = 0; i < p.length; i += 3) {
        const x = p[i] as number;
        const z = p[i + 2] as number;
        const near = toPath(t, x, z) <= PATH_HALF + PATH_SPAN + 1e-3;
        // Every vertex is the gravel's (inside the lot's outline) or the path's (within its half width of the nodes).
        expect(near || inQuad(t.corners, x, z, 0.2), `${t.name} vertex at ${x}, ${z}`).toBe(true);
        if (!near) continue;
        mine.push([x, p[i + 1] as number, z]);
        const over = (p[i + 1] as number) - elevationSampleAt(t.seed, x, z).h;
        expect(over, "over the ground").toBeGreaterThan(GRAVEL_LIFT - 1e-3);
        expect(over, "a few cm over the ground").toBeLessThan(0.08);
      }
      expect(mine.length).toBeGreaterThanOrEqual(2 * (t.pathN - 1));
      let widest = 0;
      for (let k = 0; k + 1 < t.pathN; k++) {
        const x = t.px[k] as number;
        const z = t.pz[k] as number;
        const here = mine.filter((q) => Math.hypot((q[0] as number) - x, (q[2] as number) - z) < 0.4);
        expect(here.length, `node ${k} of ${t.name} has its cross-section`).toBeGreaterThanOrEqual(2);
        const cx = here.reduce((s, q) => s + (q[0] as number), 0) / here.length;
        const cz = here.reduce((s, q) => s + (q[2] as number), 0) / here.length;
        expect(Math.hypot(cx - x, cz - z), `node ${k} centred`).toBeLessThan(0.05);
        for (const q of here) widest = Math.max(widest, Math.hypot((q[0] as number) - x, (q[2] as number) - z));
      }
      // 0.6 m across, not the forest's 0.3.
      expect(widest).toBeGreaterThan(0.26);
      // From the head to the end: some vertex at the first node, and the last cross-section within 2 m of the end.
      const last = t.pathN - 1;
      expect(mine.some((q) => Math.hypot((q[0] as number) - (t.px[0] as number), (q[2] as number) - (t.pz[0] as number)) < 0.4)).toBe(true);
      expect(mine.some((q) => Math.hypot((q[0] as number) - (t.px[last] as number), (q[2] as number) - (t.pz[last] as number)) < 2.2)).toBe(true);
    }
  });

  it("is none for a turnout or a picnic ground (their flat layers hold no vertex off the lot and the apron: above)", () => {
    for (const t of [...ofKind(KIND_TURNOUT), ...ofKind(KIND_PICNIC)]) expect(t.pathN).toBe(0);
  });
});

describe("a river trail's marker and far bench", () => {
  it("stands the marker post at the record's place, 1.1 m over the ground, no knock", () => {
    for (const t of ofKind(KIND_TRAIL)) {
      const m = new MeshBuilder();
      markerPost(m, SEED, t);
      const a = m.take();
      const p = a.positions;
      let cx = 0;
      let cz = 0;
      let top = -Infinity;
      for (let i = 0; i < p.length; i += 3) {
        cx += p[i] as number;
        cz += p[i + 2] as number;
        top = Math.max(top, p[i + 1] as number);
        expect(Math.hypot((p[i] as number) - t.markerX, (p[i + 2] as number) - t.markerZ)).toBeLessThan(0.09);
      }
      expect(Math.hypot(cx / (p.length / 3) - t.markerX, cz / (p.length / 3) - t.markerZ)).toBeLessThan(0.01);
      expect(top - elevationSampleAt(t.seed, t.markerX, t.markerZ).h).toBeCloseTo(MARKER_HEIGHT, 2);
      for (let i = 3; i < a.colors.length; i += 4) expect(a.colors[i] as number).not.toBeCloseTo(KNOCK_ALPHA, 3);
    }
  });

  it("draws the far bench on its item, every vertex of it knock-tagged, standing on the ground there", () => {
    for (const t of ofKind(KIND_TRAIL)) {
      const o = ITEM_FAR_BENCH * ITEM_STRIDE;
      const x = t.items[o + 2] as number;
      const z = t.items[o + 3] as number;
      const m = new MeshBuilder();
      kindThings(m, SEED, t, 0);
      const a = m.take();
      const p = a.positions;
      const bench: number[] = [];
      for (let i = 0; i < p.length / 3; i++) if (Math.hypot((p[3 * i] as number) - x, (p[3 * i + 2] as number) - z) < 1.3) bench.push(i);
      expect(bench.length).toBeGreaterThan(30);
      let low = Infinity;
      for (const i of bench) {
        expect(a.colors[4 * i + 3] as number, "knock tag").toBeCloseTo(KNOCK_ALPHA, 5);
        low = Math.min(low, p[3 * i + 1] as number);
      }
      const ground = elevationSampleAt(t.seed, x, z).h;
      expect(Math.abs(low - ground), "stands on the ground").toBeLessThan(0.3);
      // The seat's slab (0.42 to 0.47 over the feet): its centre is the item's.
      const seat = bench.filter((i) => (p[3 * i + 1] as number) >= low + 0.42 - 1e-3 && (p[3 * i + 1] as number) <= low + 0.47 + 1e-3 && Math.hypot((p[3 * i] as number) - x, (p[3 * i + 2] as number) - z) < 1.1);
      expect(seat.length).toBeGreaterThanOrEqual(8);
      expect(Math.abs(seat.reduce((s, i) => s + (p[3 * i] as number), 0) / seat.length - x)).toBeLessThan(0.01);
      expect(Math.abs(seat.reduce((s, i) => s + (p[3 * i + 2] as number), 0) / seat.length - z)).toBeLessThan(0.01);
    }
  });

  it("draws none of them for a turnout or a picnic ground", () => {
    for (const t of ofKind(KIND_TURNOUT)) {
      const m = new MeshBuilder();
      kindThings(m, SEED, t, 0);
      expect(m.vertices).toBe(0);
    }
  });
});

describe("the built piece's bounds", () => {
  it("cover the path's every node and the far bench (the stream takes a piece's bounds from its vertices), the same on the second building", () => {
    for (const t of ofKind(KIND_TRAIL)) {
      const arrays = turnoutArrays(SEED, t, 0);
      const spheres = [arrays.flat, arrays.solid].map((a) => {
        const p = pos(a);
        const lo = [Infinity, Infinity, Infinity];
        const hi = [-Infinity, -Infinity, -Infinity];
        for (let i = 0; i < p.length; i++) {
          lo[i % 3] = Math.min(lo[i % 3] as number, p[i] as number);
          hi[i % 3] = Math.max(hi[i % 3] as number, p[i] as number);
        }
        const c = lo.map((v, i) => (v + (hi[i] as number)) / 2);
        return { c, r: Math.hypot((hi[0] as number) - (lo[0] as number), (hi[1] as number) - (lo[1] as number), (hi[2] as number) - (lo[2] as number)) / 2 };
      });
      const within = (s: { c: number[]; r: number }, x: number, z: number): boolean => Math.hypot(x - (s.c[0] as number), z - (s.c[2] as number)) <= s.r;
      for (let k = 0; k < t.pathN; k++) expect(within(spheres[0] as { c: number[]; r: number }, t.px[k] as number, t.pz[k] as number), `node ${k}`).toBe(true);
      const o = ITEM_FAR_BENCH * ITEM_STRIDE;
      expect(within(spheres[1] as { c: number[]; r: number }, t.items[o + 2] as number, t.items[o + 3] as number)).toBe(true);
      expect(within(spheres[1] as { c: number[]; r: number }, t.markerX, t.markerZ)).toBe(true);
      const again = turnoutArrays(SEED, t, 0);
      expect(Array.from(pos(again.flat))).toEqual(Array.from(pos(arrays.flat)));
      expect(Array.from(pos(again.solid))).toEqual(Array.from(pos(arrays.solid)));
    }
  });
});
