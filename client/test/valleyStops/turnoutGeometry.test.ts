/**
 * A turnout drawn (`game/town/turnoutGeometry.ts`): the gravel's vertices stand on the lot's plane (3 cm over it: `TURNOUT_LIFT`) and inside the record's outline, the bench, bin and sign stand where the
 * simulation's items do and face as they do, the sign's letters are the record's name, a knocked-down thing is a thing the town's vertex stage lays (its vertices carry the knock tag), and a turnout built twice is the same arrays.
 */
import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { KNOCK_ALPHA } from "../../src/game/town/paint.js";
import { SIGN } from "../../src/game/town/padGeometry.js";
import { MeshBuilder, type MeshArrays } from "../../src/game/town/meshBuilder.js";
import { GLYPH_H, textPixels, textRuns } from "../../src/game/town/signFont.js";
import { TURNOUT_SUFFIXES, TURNOUT_WORDS } from "../../src/sim/valleyStops/names.js";
import { PLATE_MARGIN, PLATE_WIDE, lotStrips, nameLines, plateSize, turnoutArrays, turnoutThings } from "../../src/game/town/turnoutGeometry.js";
import { ITEM_SIGN, LOT_ITEMS, ITEM_STRIDE, turnoutPlaneAt, type Turnout } from "../../src/sim/valleyStops/record.js";
import { SEEDS, turnoutsOf } from "./worlds.js";

const SEED = SEEDS[0] as number;
const some = (): Turnout[] => {
  // The plain turnouts: a picnic ground's flat layer holds its apron and a trail's its path as well (`turnoutKinds.test.ts`).
  const all = turnoutsOf(SEED).filter((t) => t.kind === 0);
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
  it("has every vertex 3 cm over the lot's plane and inside the record's outline", () => {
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
        const over = y - turnoutPlaneAt(t, x);
        expect(over, `${t.name} vertex ${i / 3}`).toBeLessThan(0.031);
        expect(over, `${t.name} vertex ${i / 3}`).toBeGreaterThan(0.029);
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
      for (let n = 0; n < LOT_ITEMS; n++) {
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
      const post = centre(2, -0.3, 2.25, 0.06);
      expect(post.count).toBeGreaterThanOrEqual(12);
      expect(Math.abs(post.x - (t.items[2 * ITEM_STRIDE + 2] as number))).toBeLessThan(0.01);
      expect(Math.abs(post.z - (t.items[2 * ITEM_STRIDE + 3] as number))).toBeLessThan(0.01);
    }
  });

  it("turns the sign's plate to look along the road, inside its knock box, lettered white on both faces", () => {
    for (const t of some()) {
      const o = 2 * ITEM_STRIDE;
      expect(t.items[o + 1]).toBe(ITEM_SIGN);
      const x = t.items[o + 2] as number;
      const z = t.items[o + 3] as number;
      const ux = t.items[o + 6] as number;
      const uz = t.items[o + 7] as number;
      const hu = t.items[o + 8] as number;
      const hv = t.items[o + 9] as number;
      // The axis is the road's tangent, across the heading (which points at the road).
      expect(Math.abs(ux * (t.items[o + 4] as number) + uz * (t.items[o + 5] as number))).toBeLessThan(1e-3);
      const m = new MeshBuilder();
      turnoutThings(m, t, 0);
      const a = m.take();
      const y0 = turnoutPlaneAt(t, x);
      const white: [number, number, number, number][][] = [[], []];
      let plate = 0;
      for (let i = 0; i < a.positions.length / 3; i++) {
        const px = a.positions[3 * i] as number;
        const py = a.positions[3 * i + 1] as number;
        const pz = a.positions[3 * i + 2] as number;
        if (Math.abs(px - x) > 0.9 || Math.abs(pz - z) > 0.9 || py - y0 < 1.2) continue;
        plate++;
        const along = (px - x) * ux + (pz - z) * uz;
        const across = (px - x) * -uz + (pz - z) * ux;
        // What the town's vertex stage turns: the knock box grown by 15 cm.
        expect(Math.abs(along), "plate within the box's reach along the road").toBeLessThan(hu + 0.15);
        expect(Math.abs(across), "plate within the box's reach across the road").toBeLessThan(hv + 0.15);
        // Letters and border: pale, standing off the slab on one of its two faces.
        if (Math.abs(along) > 0.07 && (a.colors[4 * i] as number) > 0.5) (white[along > 0 ? 0 : 1] as [number, number, number, number][]).push([across, py - y0, along, i]);
      }
      expect(plate).toBeGreaterThan(20);
      for (const face of [0, 1]) expect((white[face] as unknown[]).length, `${t.name}: pale letters and border on face ${face}`).toBeGreaterThan(20);
      // The plate fills its box across the road (1.2 m wide) and is thin along it.
      let wide = 0;
      for (const [across] of [...(white[0] as number[][]), ...(white[1] as number[][])]) wide = Math.max(wide, Math.abs(across as number));
      expect(wide).toBeGreaterThan(hv - 0.05);
      expect(SIGN.top).toBe(2.25);
    }
  });

  it("letters each face to read left to right from its own side: the same quads, mirrored across the plate's middle", () => {
    for (const t of some()) {
      const o = 2 * ITEM_STRIDE;
      const x = t.items[o + 2] as number;
      const z = t.items[o + 3] as number;
      const ux = t.items[o + 6] as number;
      const uz = t.items[o + 7] as number;
      const m = new MeshBuilder();
      turnoutThings(m, t, 0);
      const a = m.take();
      const y0 = turnoutPlaneAt(t, x);
      const lines = nameLines(t.name);
      const size = plateSize(t.name);
      for (const s of [1, -1]) {
        // The face looks along its normal n = s * (ux, uz), toward its reader; the town's signs have it that the reader's right is (-n.z, n.x) (`signGeometry.ts`).
        const rx = -s * uz;
        const rz = s * ux;
        const pale: number[] = [];
        for (let i = 0; i < a.positions.length / 3; i++) {
          const px = a.positions[3 * i] as number;
          const py = a.positions[3 * i + 1] as number;
          const pz = a.positions[3 * i + 2] as number;
          if (Math.abs(px - x) > 0.9 || Math.abs(pz - z) > 0.9 || py - y0 < 1.2) continue;
          if (((px - x) * ux + (pz - z) * uz) * s <= 0.07 || (a.colors[4 * i] as number) <= 0.5) continue;
          pale.push(i);
        }
        // Each lit run is one quad of four vertices laid in order; the border's four bars come first.
        expect(pale.length % 4).toBe(0);
        const centres: [number, number][] = [];
        for (let q = 0; q < pale.length; q += 4) {
          let cu = 0;
          let cv = 0;
          for (let k = 0; k < 4; k++) {
            const i = pale[q + k] as number;
            cu += ((a.positions[3 * i] as number) - x) * rx + ((a.positions[3 * i + 2] as number) - z) * rz;
            cv += (a.positions[3 * i + 1] as number) - y0 - SIGN.centre;
          }
          centres.push([cu / 4, cv / 4]);
        }
        // The runs of the lines, as the font gives them, in the reader's own frame: u from the left, v up.
        const expected: [number, number][] = [];
        let top = size.h / 2 - PLATE_MARGIN;
        for (const line of lines) {
          const width = textPixels(line) * size.pixel;
          for (const run of textRuns(line)) {
            expected.push([((run.c0 + run.c1) / 2) * size.pixel - width / 2, top - ((run.r0 + run.r1) / 2) * size.pixel]);
          }
          top -= (GLYPH_H + 2) * size.pixel;
        }
        const letters = centres.slice(4);
        expect(letters.length, `${t.name} face ${s}`).toBe(expected.length);
        for (let i = 0; i < expected.length; i++) {
          expect(Math.abs((letters[i] as [number, number])[0] - (expected[i] as [number, number])[0]), `${t.name} face ${s} run ${i} across`).toBeLessThan(2e-3);
          expect(Math.abs((letters[i] as [number, number])[1] - (expected[i] as [number, number])[1]), `${t.name} face ${s} run ${i} up`).toBeLessThan(2e-3);
        }
      }
    }
  });

  it("sets the name in two lines of the sign font whose lit pixels are the name's, on a plate 1.2 m wide, every letter 12 cm tall or more", () => {
    for (const t of some()) {
      const lines = nameLines(t.name);
      expect(lines.join(" ")).toBe(t.name);
      const size = plateSize(t.name);
      expect(size.w).toBeCloseTo(PLATE_WIDE, 9);
      expect(size.lines).toEqual(lines);
      // The drawn letters: quads of the plate's pixel; the near sign's white quads (a run each, merged by the font) number the runs of the lines plus the border's four, on each of the two faces.
      const runs = lines.reduce((n, l) => n + textRuns(l).length, 0);
      const m = new MeshBuilder();
      turnoutThings(m, t, 0);
      const far = new MeshBuilder();
      turnoutThings(far, t, 1);
      // Each run is one quad (4 vertices) on a plate's face; the border adds four bars.
      const extra = m.vertices - far.vertices;
      expect(extra).toBeGreaterThanOrEqual(2 * (runs + 4) * 4);
      expect(size.h).toBeLessThanOrEqual((lines.length * GLYPH_H + 2) * size.pixel + 0.13);
    }
    // Every name the lists can make: the plate is 1.2 m and the letters 12 cm tall or more (the longest words, 11 letters, come to 12.06 cm).
    let least = Infinity;
    for (const word of TURNOUT_WORDS) {
      for (const suffix of TURNOUT_SUFFIXES) {
        const size = plateSize(`${word} ${suffix}`);
        expect(size.w).toBeCloseTo(1.2, 9);
        const tall = size.pixel * GLYPH_H;
        least = Math.min(least, tall);
        expect(tall, `${word} ${suffix}`).toBeGreaterThanOrEqual(0.12);
        // The letters and the margins fit across the plate.
        expect(Math.max(...nameLines(`${word} ${suffix}`).map((l) => textPixels(l))) * size.pixel + 2 * PLATE_MARGIN).toBeLessThanOrEqual(1.2 + 1e-9);
      }
    }
    expect(least).toBeGreaterThanOrEqual(0.12);
  });
});
