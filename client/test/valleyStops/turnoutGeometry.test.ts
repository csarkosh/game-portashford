/**
 * A turnout drawn (`game/town/turnoutGeometry.ts`): the gravel's vertices stand on the lot's plane (to 2 cm, the gravel's lift included) and inside the record's outline, the bench, bin and sign stand where the
 * simulation's items do and face as they do, the sign's letters are the record's name, a knocked-down thing is a thing the town's vertex stage lays (its vertices carry the knock tag), and a turnout built twice is the same arrays.
 */
import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { KNOCK_ALPHA } from "../../src/game/town/paint.js";
import { SIGN } from "../../src/game/town/padGeometry.js";
import { MeshBuilder, type MeshArrays } from "../../src/game/town/meshBuilder.js";
import { GLYPH_H, textRuns } from "../../src/game/town/signFont.js";
import { PLATE_WIDE, lotStrips, nameLines, plateSize, turnoutArrays, turnoutThings } from "../../src/game/town/turnoutGeometry.js";
import { ITEM_SIGN, ITEMS, ITEM_STRIDE, turnoutPlaneAt, type Turnout } from "../../src/sim/valleyStops/record.js";
import { SEEDS, turnoutsOf } from "./worlds.js";

const SEED = SEEDS[0] as number;
const some = (): Turnout[] => {
  const all = turnoutsOf(SEED);
  return [...all.filter((t) => t.k === 1).slice(0, 2), ...all.filter((t) => t.k === -1).slice(0, 2)];
};
const verts = (a: MeshArrays | null): number => (a === null ? 0 : a.positions.length / 3);

/** Whether (x, z) is inside the convex quad of the lot's corners, grown by `slack` metres. */
function inside(t: Turnout, x: number, z: number, slack: number): boolean {
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const ax = t.corners[2 * i] as number;
    const az = t.corners[2 * i + 1] as number;
    const bx = t.corners[2 * ((i + 1) % 4)] as number;
    const bz = t.corners[2 * ((i + 1) % 4) + 1] as number;
    const len = Math.hypot(bx - ax, bz - az);
    const cross = ((bx - ax) * (z - az) - (bz - az) * (x - ax)) / len;
    if (Math.abs(cross) <= slack) continue;
    const s = cross > 0 ? 1 : -1;
    if (sign === 0) sign = s;
    else if (s !== sign) return false;
  }
  return true;
}

describe("a turnout's gravel", () => {
  it("has every vertex on the lot's plane to 2 cm and inside the record's outline", () => {
    expect(some().length).toBeGreaterThanOrEqual(3);
    for (const t of some()) {
      const { flat } = turnoutArrays(SEED, t, 1);
      expect(flat).not.toBeNull();
      const p = (flat as MeshArrays).positions;
      expect(p.length / 3).toBeGreaterThanOrEqual(16 * 3);
      for (let i = 0; i < p.length; i += 3) {
        const x = p[i] as number;
        const y = p[i + 1] as number;
        const z = p[i + 2] as number;
        expect(Math.abs(y - turnoutPlaneAt(t, x)), `${t.name} vertex ${i / 3}`).toBeLessThan(0.02);
        expect(inside(t, x, z, 0.05), `${t.name} vertex ${i / 3} at ${x}, ${z}`).toBe(true);
      }
    }
  });

  it("covers the lot's whole trapezoid: the strips' areas add to the record's quad", () => {
    for (const t of some()) {
      const area = (poly: readonly (readonly [number, number])[]): number => {
        let s = 0;
        for (let i = 0; i < poly.length; i++) {
          const a = poly[i] as readonly [number, number];
          const b = poly[(i + 1) % poly.length] as readonly [number, number];
          s += a[0] * b[1] - b[0] * a[1];
        }
        return Math.abs(s) / 2;
      };
      const quad = [0, 1, 2, 3].map((i) => [t.corners[2 * i] as number, t.corners[2 * i + 1] as number] as const);
      const strips = lotStrips(t).reduce((n, s) => n + area(s), 0);
      // (32 + 16) / 2 * 13 = 312 m2 in the road's frame.
      expect(Math.abs(strips - area(quad))).toBeLessThan(0.02 * area(quad));
    }
  });

  it("is the same arrays when built twice, and the near level has more than the far", () => {
    const t = some()[0] as Turnout;
    const a = turnoutArrays(SEED, t, 0);
    const b = turnoutArrays(SEED, t, 0);
    expect(Array.from((a.solid as MeshArrays).positions)).toEqual(Array.from((b.solid as MeshArrays).positions));
    expect(Array.from((a.flat as MeshArrays).positions)).toEqual(Array.from((b.flat as MeshArrays).positions));
    expect(verts(a.solid)).toBeGreaterThan(verts(turnoutArrays(SEED, t, 1).solid));
  });
});

describe("what stands on a turnout", () => {
  it("is drawn where the simulation's three items are: each item's own spot has a vertex of its thing under it, and the knock tag is on every vertex", () => {
    for (const t of some()) {
      const m = new MeshBuilder();
      turnoutThings(m, t, 0);
      const a = m.take();
      const p = a.positions;
      const c = a.colors;
      for (let i = 3; i < c.length; i += 4) expect(c[i] as number, "every thing is knockable").toBeCloseTo(KNOCK_ALPHA, 5);
      for (let n = 0; n < ITEMS; n++) {
        const o = n * ITEM_STRIDE;
        const x = t.items[o + 2] as number;
        const z = t.items[o + 3] as number;
        const r = (t.items[o + 8] as number) + 0.3;
        // Every vertex of the thing nearest this item is within the knock box's reach of it, and some stand over it (a post's or can's cylinder, a bench's seat).
        let near = 0;
        let lowest = Infinity;
        for (let i = 0; i < p.length; i += 3) {
          if (Math.hypot((p[i] as number) - x, (p[i + 2] as number) - z) <= (n === 0 ? 1.1 : r)) {
            near++;
            lowest = Math.min(lowest, p[i + 1] as number);
          }
        }
        expect(near, `item ${n} of ${t.name}`).toBeGreaterThan(8);
        expect(lowest).toBeLessThanOrEqual(turnoutPlaneAt(t, x) + 1e-3);
      }
    }
  });

  it("centres the bench's seat and the bin's can and the sign's post on the item's own x and z, to a centimetre, and the seat's long side along the item's axis", () => {
    for (const t of some()) {
      const m = new MeshBuilder();
      turnoutThings(m, t, 0);
      const p = m.take().positions;
      const centre = (n: number, lo: number, hi: number, r: number): { x: number; z: number; count: number; pts: number[][] } => {
        const o = n * ITEM_STRIDE;
        const x = t.items[o + 2] as number;
        const z = t.items[o + 3] as number;
        const y0 = turnoutPlaneAt(t, x);
        const pts: number[][] = [];
        for (let i = 0; i < p.length; i += 3) {
          const dy = (p[i + 1] as number) - y0;
          if (dy >= lo - 1e-4 && dy <= hi + 1e-4 && Math.hypot((p[i] as number) - x, (p[i + 2] as number) - z) <= r) pts.push([p[i] as number, p[i + 2] as number]);
        }
        let cx = 0;
        let cz = 0;
        for (const q of pts) { cx += q[0] as number; cz += q[1] as number; }
        return { x: cx / pts.length, z: cz / pts.length, count: pts.length, pts };
      };
      // The seat: its slab from 0.42 to 0.47 over the plane, 1.6 m long, 0.44 wide: within 1 m of the item's middle it has its 8 corners.
      const seat = centre(0, 0.42, 0.47, 1.1);
      expect(seat.count).toBeGreaterThanOrEqual(8);
      expect(Math.abs(seat.x - (t.items[2] as number))).toBeLessThan(0.01);
      expect(Math.abs(seat.z - (t.items[3] as number))).toBeLessThan(0.01);
      // Its length runs along the item's axis (ux, uz).
      const ux = t.items[6] as number;
      const uz = t.items[7] as number;
      const along = seat.pts.map((q) => ((q[0] as number) - (t.items[2] as number)) * ux + ((q[1] as number) - (t.items[3] as number)) * uz);
      expect(Math.max(...along)).toBeGreaterThan(0.75);
      const can = centre(1, 0, 0.85, 0.4);
      expect(Math.abs(can.x - (t.items[ITEM_STRIDE + 2] as number))).toBeLessThan(0.01);
      expect(Math.abs(can.z - (t.items[ITEM_STRIDE + 3] as number))).toBeLessThan(0.01);
      const post = centre(2, -0.1, 2.25, 0.06);
      expect(post.count).toBeGreaterThanOrEqual(12);
      expect(Math.abs(post.x - (t.items[2 * ITEM_STRIDE + 2] as number))).toBeLessThan(0.01);
      expect(Math.abs(post.z - (t.items[2 * ITEM_STRIDE + 3] as number))).toBeLessThan(0.01);
    }
  });

  it("puts the sign's plate in front of its post along the item's heading, inside the knock box's reach, with the name's letters in white", () => {
    for (const t of some()) {
      const o = 2 * ITEM_STRIDE;
      expect(t.items[o + 1]).toBe(ITEM_SIGN);
      const x = t.items[o + 2] as number;
      const z = t.items[o + 3] as number;
      const hx = t.items[o + 4] as number;
      const hz = t.items[o + 5] as number;
      const m = new MeshBuilder();
      turnoutThings(m, t, 0);
      const a = m.take();
      // The sign's vertices: those within 0.6 m of the post's axis in x and z and over 1.2 m up.
      let plate = 0;
      let white = 0;
      for (let i = 0; i < a.positions.length / 3; i++) {
        const px = a.positions[3 * i] as number;
        const py = a.positions[3 * i + 1] as number;
        const pz = a.positions[3 * i + 2] as number;
        if (Math.abs(px - x) > 0.6 || Math.abs(pz - z) > 0.6 || py - turnoutPlaneAt(t, x) < 1.2) continue;
        plate++;
        // In the town's vertex stage the vertices are turned in a square of 0.5 m about the post.
        expect(Math.abs(px - x), "plate within the knock reach in x").toBeLessThan(0.5);
        expect(Math.abs(pz - z), "plate within the knock reach in z").toBeLessThan(0.5);
        // In front of the post: along the heading, 6 cm and more.
        const along = (px - x) * hx + (pz - z) * hz;
        if (along > 0.07) {
          const r = a.colors[4 * i] as number;
          if (r > 0.5) white++;
        }
      }
      expect(plate).toBeGreaterThan(20);
      expect(white, `${t.name}: letters and border are pale`).toBeGreaterThan(20);
      expect(SIGN.top).toBe(2.25);
    }
  });

  it("sets the name in two lines of the sign font whose lit pixels are the name's, in a plate no wider than the reach allows", () => {
    for (const t of some()) {
      const lines = nameLines(t.name);
      expect(lines.join(" ")).toBe(t.name);
      const size = plateSize(t.name);
      expect(size.w).toBeLessThanOrEqual(PLATE_WIDE + 1e-9);
      expect(size.lines).toEqual(lines);
      // The drawn letters: quads of the plate's pixel; the near sign's white quads (a run each, merged by the font) number the runs of the lines plus the border's four.
      const runs = lines.reduce((n, l) => n + textRuns(l).length, 0);
      const m = new MeshBuilder();
      turnoutThings(m, t, 0);
      const far = new MeshBuilder();
      turnoutThings(far, t, 1);
      // Each run is one quad (4 vertices) on the plate's face; the border adds four bars.
      const extra = m.vertices - far.vertices;
      expect(extra).toBeGreaterThanOrEqual((runs + 4) * 4);
      expect(size.h).toBeLessThanOrEqual((lines.length * GLYPH_H + 2) * size.pixel + 0.13);
    }
    // The longest words in the lists fit.
    expect(plateSize("SALMONBERRY CROSSING").w).toBeLessThanOrEqual(PLATE_WIDE + 1e-9);
  });
});
