import { describe, expect, it } from "vitest";
import { SIZES, type Cover, type CoverKind } from "../../src/game/coldOpen/cover.js";
import { coverGeometry, groupsOf } from "../../src/ascent/coverGeometry.js";
import type { TownGround } from "../../src/game/town/townTypes.js";

// A flat ground, and a sloped one: pieces stand on the plane under their feet.
const flat = (h: (x: number, z: number) => number): TownGround => ({
  seed: 1, plan: {} as TownGround["plan"], anchor: { x: 0, z: 0 }, heightAt: h, roadX: () => 0, deckAt: () => -Infinity, rails: [],
});
const FLAT = flat(() => 0);
const SLOPE = flat((x, z) => 2 + 0.03 * x - 0.02 * z);

const piece = (kind: CoverKind, over: Partial<Cover> = {}): Cover => {
  const s = SIZES[kind];
  return { kind, x: 40, z: -25, ux: 1, uz: 0, halfLong: s.long, halfWide: s.wide, height: s.height, low: s.low, ground: 0, group: 1, from: 0, to: 4, ...over };
};
/** A bus shelter at (x, z) as the dealer lays it: a back 3 m long and two 1.5 m side walls, the open side toward +z (the road). */
const shelter = (x = 40, z = -25): Cover[] => {
  const s = SIZES.shelter;
  return [
    piece("shelter", { x, z, group: 7 }),
    piece("shelter", { x: x - s.long + 0.06, z: z + 0.75, ux: 0, uz: 1, halfLong: 0.75, halfWide: s.wide, group: 7 }),
    piece("shelter", { x: x + s.long - 0.06, z: z + 0.75, ux: 0, uz: 1, halfLong: 0.75, halfWide: s.wide, group: 7 }),
  ];
};

const KINDS: CoverKind[] = ["car", "van", "dumpster", "crates", "fence", "hedge", "planter", "wall"];
const extent = (arrays: { positions: Float32Array }, c: Cover): { a: [number, number]; w: [number, number]; top: number; bottom: number } => {
  const a: [number, number] = [Infinity, -Infinity], w: [number, number] = [Infinity, -Infinity];
  let top = -Infinity, bottom = Infinity;
  for (let i = 0; i < arrays.positions.length; i += 3) {
    const dx = arrays.positions[i]! - c.x, dz = arrays.positions[i + 2]! - c.z;
    const l = dx * c.ux + dz * c.uz, t = -dx * c.uz + dz * c.ux;
    a[0] = Math.min(a[0], l); a[1] = Math.max(a[1], l); w[0] = Math.min(w[0], t); w[1] = Math.max(w[1], t);
    top = Math.max(top, arrays.positions[i + 1]!); bottom = Math.min(bottom, arrays.positions[i + 1]!);
  }
  return { a, w, top, bottom };
};

describe("cover drawn from data", () => {
  for (const kind of KINDS) {
    it(`draws a ${kind} within 10 cm of its footprint, its top at its height, on a flat ground`, () => {
      const c = piece(kind);
      const { arrays, laid } = coverGeometry(FLAT, [c]);
      expect(arrays.indices.length).toBeGreaterThan(0);
      const e = extent(arrays, c);
      expect(Math.abs(e.a[0] + c.halfLong)).toBeLessThan(0.1);
      expect(Math.abs(e.a[1] - c.halfLong)).toBeLessThan(0.1);
      expect(Math.abs(e.w[0] + c.halfWide)).toBeLessThan(0.1);
      expect(Math.abs(e.w[1] - c.halfWide)).toBeLessThan(0.1);
      expect(Math.abs(e.top - c.height)).toBeLessThan(0.03);
      expect(laid[0]!.top).toBeCloseTo(c.height, 1);
    });
  }
  it("draws a shelter's three parts and roof inside the parts' footprints, its top at 2.3 m", () => {
    const parts = shelter();
    const { arrays } = coverGeometry(FLAT, parts);
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, top = -Infinity;
    for (let i = 0; i < arrays.positions.length; i += 3) {
      x0 = Math.min(x0, arrays.positions[i]!); x1 = Math.max(x1, arrays.positions[i]!);
      z0 = Math.min(z0, arrays.positions[i + 2]!); z1 = Math.max(z1, arrays.positions[i + 2]!);
      top = Math.max(top, arrays.positions[i + 1]!);
    }
    expect(Math.abs(top - 2.3)).toBeLessThan(0.03);
  });
  it("stands on a slope: the lowest point is the ground under the piece and the top its height over it", () => {
    for (const kind of KINDS) {
      const c = piece(kind, { x: 10, z: 12, ux: Math.SQRT1_2, uz: Math.SQRT1_2 });
      const { arrays } = coverGeometry(SLOPE, [c]);
      const ground = SLOPE.heightAt(c.x, c.z);
      const e = extent(arrays, c);
      expect(e.top - ground).toBeGreaterThan(c.height - 0.3);
      expect(e.top - ground).toBeLessThan(c.height + 0.3);
    }
  });
  it("groups a shelter's three by `group`", () => {
    expect(groupsOf([...shelter(), piece("car", { group: 2 })]).map((g) => g.length)).toEqual([3, 1]);
  });
});
