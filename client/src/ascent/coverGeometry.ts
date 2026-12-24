/**
 * The Ascent's cover, as plain arrays (`coverParts.ts` makes the meshes): the pieces of `walk.cover` (`game/coldOpen/cover.ts`) laid on the ground
 * with the town's own builders, so they stand in the same material, light, mist and ink as the town's props.
 *
 * - **Reused, not redrawn.** A car and a van are the town's parked vehicles' code-built bodies (`vehicleGeometry`, the stand-in the low tier
 *   draws), a dumpster is the town's (`binGeometry`), a fence panel its board fence (`fenceGeometry`). Their glass is laid in the same solid batch
 *   (the town's clear glass is a see-through layer of its own, which an episode cannot reach).
 * - **Built here, with the town's boxes and layers.** Crate stacks (a pallet and three courses of slatted crates), the bus shelter (steel frames,
 *   dark glass, a poster on its back, a roof over its pocket), hedges, planters and low walls, with `kit.ts`'s `lbox` and `withMat`.
 * - **Fitted to the data.** After a piece is laid, its height is scaled so that its top is the piece's `height` over the ground under it, and a
 *   test holds the drawn footprint to the collision footprint (within 10 cm).
 * - **One batch a ground**: every piece of a search ground is laid in one builder.
 */
import type { Cover, CoverKind } from "../game/coldOpen/cover.js";
import { withMat } from "../game/town/materials.js";
import { MeshBuilder, type MeshArrays, type Rgb, type Vec3 } from "../game/town/meshBuilder.js";
import { D, P, lbox, lcylY, mixC, placeOn, rnd, type Place } from "../game/town/props/kit.js";
import { binGeometry } from "../game/town/props/yardPropGeometry.js";
import { fenceGeometry } from "../game/town/props/fenceGeometry.js";
import { vehicleGeometry } from "../game/town/props/vehicleGeometry.js";
import type { TownGround } from "../game/town/townTypes.js";
import type { Bin, Fence, Vehicle } from "../sim/town/types.js";

/** A number of its own for a piece, from where it stands. */
const seedOf = (c: Cover): number => (Math.imul(Math.round(c.x * 16) | 0, 73856093) ^ Math.imul(Math.round(c.z * 16) | 0, 19349663)) | 0;

/** How much a kind's colours are lifted where the town's own builder draws it too dark for the night (the dumpster's greens and blues are the day's paint). */
const GAIN: Partial<Record<CoverKind, number>> = { dumpster: 5 };
/** The town's wear drawn at full contrast on a lofted body is a zebra of streaks down its side: for these kinds the wear's amounts are scaled down (and the streaks' half-step dropped). */
const CALM: Partial<Record<CoverKind, number>> = { car: 0.2, van: 0.2 };

/** The least of a fit's change that is applied, so a piece the builder already drew right is not touched. */
const FIT_FREE = 0.015;

/** The place of a piece: its centre, its long axis the heading. */
function placeOf(g: TownGround, c: Cover, length: number, width: number): Place {
  return placeOn(g, c.x - g.anchor.x, c.z - g.anchor.z, c.ux, c.uz, length, width);
}

/** A prism along the local `a` axis whose cross-section (across `c`, up `y`) is the closed `profile`, with end faces. Outward normals come from the polygon's own turn and the cross-section's centre. */
function prism(m: MeshBuilder, p: Place, profile: readonly (readonly [number, number])[], a0: number, a1: number, colour: Rgb, top: Rgb = colour): void {
  let mc = 0, my = 0;
  for (const [c, y] of profile) { mc += c; my += y; }
  mc /= profile.length;
  my /= profile.length;
  for (let i = 0; i < profile.length; i++) {
    const [c0, y0] = profile[i] as readonly [number, number];
    const [c1, y1] = profile[(i + 1) % profile.length] as readonly [number, number];
    const mid: [number, number] = [(c0 + c1) / 2 - mc, (y0 + y1) / 2 - my];
    const up = (y1 - y0 === 0 && y0 > my) || mid[1] > Math.abs(mid[0]) * 1.5;
    m.poly([P(p, a0, y0, c0), P(p, a1, y0, c0), P(p, a1, y1, c1), P(p, a0, y1, c1)], D(p, 0, mid[1], mid[0]), up ? top : colour);
  }
  const ring = (a: number): Vec3[] => profile.map(([c, y]) => P(p, a, y, c));
  m.poly(ring(a1), D(p, 1, 0, 0), colour);
  m.poly(ring(a0), D(p, -1, 0, 0), colour);
}

// ---- the kinds built here

const WOOD_LOW: Rgb = [0.09, 0.07, 0.045], WOOD_HIGH: Rgb = [0.16, 0.115, 0.07];
const GLASS: Rgb = [0.05, 0.075, 0.1];
const FRAME: Rgb = [0.16, 0.17, 0.19];
const PANE: Rgb = [0.022, 0.032, 0.045];

/** A pallet and three courses of crates, 1.6 x 1.2 m, 1.7 m high: the courses 2 x 2, each crate slatted, the courses laid a little differently. */
function crates(m: MeshBuilder, p: Place, c: Cover): void {
  const s = seedOf(c);
  const hl = c.halfLong, hw = c.halfWide;
  const base = 0.14, course = (c.height - base) / 3;
  withMat("wood", () => {
    for (let k = 0; k < 3; k++) lbox(m, p, -hl + 0.02, hl - 0.02, 0.02, base - 0.02, -hw + 0.04 + k * (2 * hw - 0.08 - 0.16) / 2, -hw + 0.04 + 0.16 + k * (2 * hw - 0.08 - 0.16) / 2, WOOD_LOW);
    lbox(m, p, -hl, hl, base - 0.04, base, -hw, hw, WOOD_LOW, WOOD_HIGH);
  });
  for (let layer = 0; layer < 3; layer++) {
    const y0 = base + layer * course, y1 = y0 + course;
    for (const i of [0, 1]) for (const j of [0, 1]) {
      const a0 = -hl + i * hl + 0.015, a1 = a0 + hl - 0.03, c0 = -hw + j * hw + 0.015, c1 = c0 + hw - 0.03;
      const pick = rnd(s, layer * 4 + i * 2 + j);
      const body: Rgb = mixC(WOOD_LOW, WOOD_HIGH, pick);
      withMat(pick < 0.35 ? "ply" : "wood", () => {
        lbox(m, p, a0, a1, y0 + 0.005, y1 - 0.005, c0, c1, mixC(body, [0.02, 0.02, 0.02], 0.25), body);
        // The slats stand a little proud of the faces, so the ink finds an edge on each crate.
        const k = 0.012, slat = mixC(body, [0.02, 0.02, 0.02], 0.3);
        for (const y of [y0 + course * 0.25, y0 + course * 0.62]) {
          lbox(m, p, a0, a1, y, y + 0.07, c0 - k, c0, slat, body);
          lbox(m, p, a0, a1, y, y + 0.07, c1, c1 + k, slat, body);
          lbox(m, p, a0 - k, a0, y, y + 0.07, c0, c1, slat, body);
          lbox(m, p, a1, a1 + k, y, y + 0.07, c0, c1, slat, body);
        }
      });
    }
  }
}

/**
 * A hedge: overlapping leaf masses of different heights (tapering lumps along a low base), so its top and sides are irregular and the ink pass draws an uneven
 * silhouette; the tallest lump reaches 1.0 m. A dark night green, no brighter than the grass.
 */
function hedge(m: MeshBuilder, p: Place, c: Cover): void {
  const hl = c.halfLong, hw = c.halfWide, h = c.height;
  const s = seedOf(c);
  withMat("plant", () => {
    // The base: a low block the lumps stand on, so no gap shows between them.
    prism(m, p, [[-hw + 0.03, 0], [-hw + 0.03, 0.4], [hw - 0.03, 0.4], [hw - 0.03, 0]], -hl + 0.04, hl - 0.04, [0.05, 0.09, 0.035], [0.06, 0.1, 0.04]);
    const n = 9, step = (2 * hl - 0.5) / (n - 1);
    for (let k = 0; k < n; k++) {
      const r = 0.3 + 0.15 * rnd(s, 10 + k);
      const x = Math.max(-hl + r, Math.min(hl - r, -hl + 0.25 + k * step + (rnd(s, k) - 0.5) * 0.1));
      const top = k === 4 ? h : h - 0.08 - 0.2 * rnd(s, 20 + k);
      const z = (rnd(s, 30 + k) - 0.5) * 2 * Math.max(0, hw - r);
      const dark: Rgb = mixC([0.04, 0.075, 0.03], [0.06, 0.105, 0.04], rnd(s, 40 + k));
      lcylY(m, p, x, z, 0.1, top, r, r * 0.55, 7, dark, mixC(dark, [0.1, 0.15, 0.06], 0.6));
      // A smaller lump on the shoulder: another edge for the ink.
      const x2 = x + (rnd(s, 50 + k) - 0.5) * 0.4, r2 = r * 0.6, t2 = top - 0.18 - 0.12 * rnd(s, 60 + k);
      const z2 = Math.max(-hw + r2, Math.min(hw - r2, z + (rnd(s, 70 + k) > 0.5 ? 1 : -1) * r * 0.55));
      lcylY(m, p, Math.max(-hl + r2, Math.min(hl - r2, x2)), z2, 0.2, t2, r2, r2 * 0.6, 6, dark, mixC(dark, [0.1, 0.15, 0.06], 0.6));
    }
  });
}

/** A planter: a concrete trough with soil and a mound of plants, 0.8 m high. */
function planter(m: MeshBuilder, p: Place, c: Cover): void {
  const hl = c.halfLong, hw = c.halfWide, h = c.height;
  const lip = 0.5;
  withMat("concrete", () => {
    lbox(m, p, -hl, hl, 0, lip, -hw, hw, [0.1, 0.1, 0.1], [0.14, 0.14, 0.14]);
    lbox(m, p, -hl - 0.0, hl, lip - 0.06, lip, -hw, hw, [0.12, 0.12, 0.12], [0.16, 0.16, 0.16]);
  });
  withMat("soil", () => lbox(m, p, -hl + 0.07, hl - 0.07, lip - 0.02, lip + 0.02, -hw + 0.07, hw - 0.07, [0.05, 0.036, 0.025]));
  const sd = seedOf(c);
  withMat("plant", () => {
    for (let k = 0; k < 4; k++) {
      const x = -hl + 0.2 + k * ((2 * hl - 0.4) / 3), z = (rnd(sd, k) - 0.5) * 0.12, r = 0.17 + 0.05 * rnd(sd, 5 + k);
      const top = k === 1 ? h : h - 0.06 - 0.12 * rnd(sd, 9 + k);
      const dark: Rgb = mixC([0.04, 0.075, 0.03], [0.06, 0.105, 0.04], rnd(sd, 13 + k));
      lcylY(m, p, x, z, lip, top, r, r * 0.5, 6, dark, mixC(dark, [0.1, 0.15, 0.06], 0.6));
    }
  });
}

/** A low wall: block with a cap stone that stands a little proud, 0.95 m high. */
function wall(m: MeshBuilder, p: Place, c: Cover): void {
  const hl = c.halfLong, hw = c.halfWide, h = c.height;
  const cap = 0.1;
  withMat("brick", () => lbox(m, p, -hl, hl, 0, h - cap, -hw + 0.03, hw - 0.03, [0.14, 0.055, 0.04], [0.14, 0.055, 0.04]));
  withMat("concrete", () => lbox(m, p, -hl, hl, h - cap, h, -hw, hw, [0.12, 0.12, 0.12], [0.18, 0.18, 0.18]));
  // The piers at both ends and the middle.
  withMat("brick", () => { for (const a of [-hl, 0, hl - 0.22]) lbox(m, p, a, a + 0.22, 0, h - cap, -hw, hw, [0.11, 0.045, 0.032], [0.11, 0.045, 0.032]); });
}

/**
 * One panel of a bus shelter: a steel frame round a dark pane, the pane to 2.22 m and the frame under the roof. `poster` (the side that faces the road) hangs a pale poster on the back's pane.
 */
function panel(m: MeshBuilder, p: Place, c: Cover, face: 1 | -1 | 0): void {
  const hl = c.halfLong, hw = c.halfWide, top = c.height - 0.08;
  withMat("painted", () => {
    for (const a of [-hl, hl - 0.07]) lbox(m, p, a, a + 0.07, 0, top, -hw, hw, FRAME);
    lbox(m, p, -hl, hl, 0, 0.1, -hw, hw, FRAME);
    lbox(m, p, -hl, hl, top - 0.07, top, -hw, hw, FRAME);
  });
  withMat("painted", () => lbox(m, p, -hl + 0.07, hl - 0.07, 0.1, top - 0.07, -hw + 0.015, hw - 0.015, GLASS, [0.03, 0.045, 0.06]));
  // The panes are divided: a mullion in the middle and a rail at hip height, so each pane has its own edge.
  withMat("painted", () => {
    lbox(m, p, -0.035, 0.035, 0.1, top - 0.07, -hw - 0.008, hw + 0.008, FRAME);
    lbox(m, p, -hl + 0.07, hl - 0.07, 0.95, 1.01, -hw - 0.008, hw + 0.008, FRAME);
  });
  if (face !== 0) {
    // The poster: pale, on the road side of the back, between 0.55 and 1.75 m, over the middle third.
    const z = face * (hw + 0.004);
    withMat("painted", () => {
      m.poly([P(p, -hl * 0.5, 0.55, z), P(p, hl * 0.5, 0.55, z), P(p, hl * 0.5, 1.75, z), P(p, -hl * 0.5, 1.75, z)], D(p, 0, 0, face), [0.5, 0.46, 0.38]);
      m.poly([P(p, -hl * 0.5 + 0.06, 0.63, z + face * 0.002), P(p, hl * 0.5 - 0.06, 0.63, z + face * 0.002), P(p, hl * 0.5 - 0.06, 1.67, z + face * 0.002), P(p, -hl * 0.5 + 0.06, 1.67, z + face * 0.002)], D(p, 0, 0, face), [0.12, 0.16, 0.2]);
    });
  }
}

/** The roof over a shelter's three parts: `parts` are its pieces (the back is the longest). */
function shelterRoof(g: TownGround, m: MeshBuilder, parts: readonly Cover[]): void {
  const back = parts.reduce((a, b) => (b.halfLong > a.halfLong ? b : a));
  // In the back's frame (a along its long axis, c across, toward the open side), the union of the three footprints.
  const lx = -back.uz, lz = back.ux;
  let a0 = Infinity, a1 = -Infinity, c0 = Infinity, c1 = -Infinity;
  for (const q of parts) {
    for (const [sa, sb] of [[-1, -1], [-1, 1], [1, -1], [1, 1]] as const) {
      const wx = q.x + q.ux * q.halfLong * sa + -q.uz * q.halfWide * sb - back.x;
      const wz = q.z + q.uz * q.halfLong * sa + q.ux * q.halfWide * sb - back.z;
      const a = wx * back.ux + wz * back.uz, c = wx * lx + wz * lz;
      a0 = Math.min(a0, a); a1 = Math.max(a1, a); c0 = Math.min(c0, c); c1 = Math.max(c1, c);
    }
  }
  const mid = { a: (a0 + a1) / 2, c: (c0 + c1) / 2 };
  const p = placeOn(g, back.x + back.ux * mid.a + lx * mid.c - g.anchor.x, back.z + back.uz * mid.a + lz * mid.c - g.anchor.z, back.ux, back.uz, a1 - a0, c1 - c0);
  const top = back.height;
  withMat("painted", () => {
    lbox(m, p, -(a1 - a0) / 2, (a1 - a0) / 2, top - 0.1, top, -(c1 - c0) / 2, (c1 - c0) / 2, FRAME, [0.22, 0.23, 0.25]);
  });
}

// ---- the town's own

const CAR_PAINT = [2, 3, 4, 0, 1, 5, 7, 8];

function car(g: TownGround, m: MeshBuilder, c: Cover): void {
  const s = seedOf(c);
  const van = c.kind === "van";
  const flip = rnd(s, 1) < 0.5 ? -1 : 1;
  // The body is lofted narrower than the footprint by its mirrors' reach.
  const v: Vehicle = {
    id: 1, kind: van ? "van" : rnd(s, 2) < 0.3 ? "suv" : "sedan", x: c.x - g.anchor.x, z: c.z - g.anchor.z, hx: c.ux * flip, hz: c.uz * flip,
    colour: CAR_PAINT[Math.floor(rnd(s, 3) * CAR_PAINT.length)] as number, age: 0.1, state: "daily", load: "none", spot: "curb", lot: 0, idle: 0.05, seed: Math.abs(s) % 100000,
    length: c.halfLong * 2, width: c.halfWide * 2 - 0.2, model: "",
  };
  // The town draws glass as a see-through layer of its own, which an episode cannot reach: laid in the solid batch it prints noise, so the panes are left out and the dark cabin the town lofts behind them shows.
  const glass = new MeshBuilder();
  vehicleGeometry(g, { solid: () => m, glass: () => glass }, v, "full");
  // ...and the panes are laid back as plain dark paint, a flat wash with the frame's ink round it.
  const gl = glass.finish();
  withMat("painted", () => {
    for (let t = 0; t < gl.indices.length; t += 3) {
      const tri = [0, 1, 2].map((k): Vec3 => { const i = (gl.indices[t + k] as number) * 3; return [gl.positions[i] as number, gl.positions[i + 1] as number, gl.positions[i + 2] as number]; });
      const i0 = (gl.indices[t] as number) * 3;
      m.poly(tri, [gl.normals[i0] as number, gl.normals[i0 + 1] as number, gl.normals[i0 + 2] as number], PANE);
    }
  });
}

function dumpster(g: TownGround, m: MeshBuilder, c: Cover): void {
  const s = seedOf(c);
  const b: Bin = { id: 1, kind: "dumpster", x: c.x - g.anchor.x, z: c.z - g.anchor.z, hx: c.ux, hz: c.uz, colour: Math.floor(rnd(s, 1) * 4), lot: 0, seed: Math.abs(s) % 100000 };
  binGeometry(g, () => m, b, "full");
}

function fence(g: TownGround, m: MeshBuilder, c: Cover): void {
  const s = seedOf(c);
  const ax = c.x - g.anchor.x - c.ux * c.halfLong, az = c.z - g.anchor.z - c.uz * c.halfLong;
  const f: Fence = { id: 1, lot: 0, kind: "board", ax, az, bx: ax + c.ux * c.halfLong * 2, bz: az + c.uz * c.halfLong * 2, wear: 0.25, paint: Math.floor(rnd(s, 1) * 4), seed: Math.abs(s) % 100000, gate: null };
  fenceGeometry(g, { solid: () => m, glass: () => new MeshBuilder() }, f, "full", new Map());
}

/** Lays one group's pieces (a shelter's three, or a piece alone) into `m`, and returns the vertex range it made. */
function lay(g: TownGround, m: MeshBuilder, group: readonly Cover[]): void {
  const first = group[0] as Cover;
  if (first.kind === "shelter") {
    const back = group.reduce((a, b) => (b.halfLong > a.halfLong ? b : a));
    // The road side: where the other parts' centres lie from the back's, across its long axis.
    let side = 0;
    for (const q of group) if (q !== back) side += (q.x - back.x) * -back.uz + (q.z - back.z) * back.ux;
    for (const q of group) panel(m, placeOf(g, q, q.halfLong * 2, q.halfWide * 2), q, q === back ? (side >= 0 ? 1 : -1) : 0);
    shelterRoof(g, m, group);
    return;
  }
  const kind: CoverKind = first.kind;
  if (kind === "car" || kind === "van") return car(g, m, first);
  if (kind === "dumpster") return dumpster(g, m, first);
  if (kind === "fence") return fence(g, m, first);
  const p = placeOf(g, first, first.halfLong * 2, first.halfWide * 2);
  if (kind === "crates") crates(m, p, first);
  else if (kind === "hedge") hedge(m, p, first);
  else if (kind === "planter") planter(m, p, first);
  else wall(m, p, first);
}

/** The group's pieces, as the walk lists them: a shelter's three share `group`, every other piece is its own. */
export function groupsOf(pieces: readonly Cover[]): Cover[][] {
  const by = new Map<number, Cover[]>();
  for (const c of pieces) {
    const list = by.get(c.group);
    if (list === undefined) by.set(c.group, [c]);
    else list.push(c);
  }
  return [...by.values()];
}

/** The height of the top of what was laid over the plane of the ground under a group's first piece, and its extent in the first piece's frame. */
export type Laid = { readonly top: number; readonly a0: number; readonly a1: number; readonly c0: number; readonly c1: number };

/**
 * Lays every piece of `pieces` into one builder, each fitted to its `height`, and returns the arrays and what each group measures (for the tests and the report).
 * `g` is the town's ground (`townGround(seed)`), or a stand-in with a height function.
 */
export function coverGeometry(g: TownGround, pieces: readonly Cover[]): { arrays: MeshArrays; laid: Laid[]; groups: Cover[][] } {
  const m = new MeshBuilder();
  const groups = groupsOf(pieces);
  const ranges: [number, number][] = [];
  for (const group of groups) {
    const v0 = m.vertices;
    lay(g, m, group);
    ranges.push([v0, m.vertices]);
  }
  const arrays = m.finish();
  const laid: Laid[] = [];
  groups.forEach((group, i) => {
    const [v0, v1] = ranges[i] as [number, number];
    const first = group[0] as Cover;
    const back = group.reduce((a, b) => (b.halfLong > a.halfLong ? b : a));
    const p = placeOn(g, first.x - g.anchor.x, first.z - g.anchor.z, first.ux, first.uz, first.halfLong * 2, first.halfWide * 2);
    const plane = (x: number, z: number): number => p.y0 + p.pitch * ((x - p.ox) * p.fx + (z - p.oz) * p.fz) + p.roll * ((x - p.ox) * p.lx + (z - p.oz) * p.lz);
    let top = -Infinity;
    for (let v = v0; v < v1; v++) top = Math.max(top, (arrays.positions[v * 3 + 1] as number) - plane(arrays.positions[v * 3] as number, arrays.positions[v * 3 + 2] as number));
    // Fit the height: the group's tallest part is its piece's `height`.
    const want = group.reduce((a, q) => Math.max(a, q.height), 0);
    if (v1 > v0 && top > 0 && Math.abs(top - want) > FIT_FREE) {
      const k = want / top;
      for (let v = v0; v < v1; v++) {
        const x = arrays.positions[v * 3] as number, z = arrays.positions[v * 3 + 2] as number;
        const pl = plane(x, z);
        arrays.positions[v * 3 + 1] = pl + ((arrays.positions[v * 3 + 1] as number) - pl) * k;
      }
      top = want;
    }
    let a0 = Infinity, a1 = -Infinity, c0 = Infinity, c1 = -Infinity;
    const lx = -back.uz, lz = back.ux;
    for (let v = v0; v < v1; v++) {
      const dx = (arrays.positions[v * 3] as number) - back.x, dz = (arrays.positions[v * 3 + 2] as number) - back.z;
      const a = dx * back.ux + dz * back.uz, c = dx * lx + dz * lz;
      a0 = Math.min(a0, a); a1 = Math.max(a1, a); c0 = Math.min(c0, c); c1 = Math.max(c1, c);
    }
    const calm = CALM[first.kind];
    if (calm !== undefined) {
      for (let v = v0; v < v1; v++) {
        arrays.surface[v * 12 + 1] = (arrays.surface[v * 12 + 1] as number) * calm;
        arrays.surface[v * 12 + 7] = (arrays.surface[v * 12 + 7] as number) * calm;
      }
    }
    const gain = GAIN[first.kind];
    if (gain !== undefined) {
      for (let i = v0 * 4; i < v1 * 4; i++) if (i % 4 < 3) arrays.colors[i] = Math.min(1, (arrays.colors[i] as number) * gain);
      for (let v = v0; v < v1; v++) for (let k = 4; k < 7; k++) arrays.surface[v * 12 + k] = Math.min(1, (arrays.surface[v * 12 + k] as number) * gain);
    }
    laid.push({ top, a0, a1, c0, c1 });
  });
  return { arrays, laid, groups };
}
