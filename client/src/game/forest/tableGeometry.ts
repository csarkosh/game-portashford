/**
 * A dining table drawn (`sim/forest/table.ts` is where it stands and what is laid on it): one cell's table at two levels of detail, a pure function of its plan, in the one standing layer, in the camp's style and the cabin room's
 * own builders (the chair, the mug, the plate, the boxes and frusta of `cabinRoomGeometry.ts`, drawn in the table's frame by `frameCx`). Nothing registers it but the stream (`placeParts.ts`).
 *
 * A meal about to be eaten, or that was. Never a bottle, a glass with a stem, a knife or a fork, a bone, meat, a letter, a mark or a figure; the plates are bare, the mugs plain, the lamp an unlit object (its light is
 * `lightGeometry.ts`'s, laid over the glass at night).
 *
 * - **The top** is a plank slab 4 cm thick on four legs at its corners, each leg from 3 cm into its own ground to the slab's underside, so on any ground the top is level and nothing floats or is buried.
 * - **A cloth** is a quad over the top with skirts hanging 28 cm (a runner, a strip along the length with a skirt at each end); where a cloth is dragged off a corner (an interrupted table's) its two skirts there run to the ground and
 *   a crumpled piece lies on it. The settings lie on the cloth's own height (`plan.rest`).
 * - **A chair** stands with its lowest leg 2 cm into the ground (the higher legs go further in, out of sight); one on its back is the same boards turned over about the top of its backrest; the broken one has three legs (the
 *   leg lies by it). A table that is old is darker: its wood, its cloth, and leaves on the plates and the cloth.
 * - **The lamp:** a squat iron base and reservoir under a glass chimney 8 cm across and 16 cm tall (`LAMP_GLASS_Y0`..`Y1` over the rest), unlit here.
 *
 * Budget: at most `TABLE_NEAR_MOST` vertices near and `TABLE_FAR_MOST` far. The far level is the top as a box, the two ends under it as sheets and each chair as an upright sheet.
 */
import { sliceDue, type Slices } from "@csarkosh/engine/game/syncJobs";
import { ITEM_BOWL, ITEM_CLOTH, ITEM_JUG, ITEM_LAMP, ITEM_LOAF, ITEM_MUG, ITEM_PLATE, ITEM_POT, ITEM_SPOON, LEG_HALF, LEG_INSET, RUNNER_HALF, TABLE_THICK, restOf, tableWorld, type TableChair, type TableItem, type TablePlan } from "../../sim/forest/table.js";
import { MeshBuilder, hash01, type MeshArrays, type Rgb, type Vec3 } from "../town/meshBuilder.js";
import { frameCx, type Cx } from "./cabinGeometry.js";
import { ALL, BLANKETS, CHAIR_PARTS, DARKER, RING6, RING8, SIDES, TOP5, bx, chairOf, clothLook, cy, enamelLook, ironLook, litterLook, mugOf, plateOf, woodLook, type Fr } from "./cabinRoomGeometry.js";

export type TableLod = 0 | 1;
export type { MeshArrays };

/** The most vertices a table has near and far. */
export const TABLE_NEAR_MOST = 3500;
export const TABLE_FAR_MOST = 120;

/** The lamp's glass: its height range over what it stands on, and its radius (a hexagon's, to the corners). */
export const LAMP_GLASS_Y0 = 0.09;
export const LAMP_GLASS_Y1 = 0.25;
export const LAMP_GLASS_R = 0.04;

/** The middle of the lamp's glass, world: for what is laid round it (`lightGeometry.ts`). */
export function lampGlassAt(p: TablePlan): { readonly x: number; readonly y: number; readonly z: number } {
  const w = tableWorld(p, p.lamp.s, p.lamp.f);
  return { x: w[0], y: p.rest + (LAMP_GLASS_Y0 + LAMP_GLASS_Y1) / 2, z: w[1] };
}

const SINK = 0.03;
const SKIRT = 0.28;
const FAR_WOOD: Rgb = [0.3, 0.24, 0.17];
const GLASS: Rgb = [0.35, 0.36, 0.37];
const CRUST: Rgb = [0.5, 0.35, 0.18];
const PLATE_COL: Rgb = [0.5, 0.5, 0.46];
/** The legs' corners as signs, in the plan's order: (-s, -f), (+s, -f), (+s, +f), (-s, +f). */
const CORNERS: readonly (readonly [number, number])[] = [[-1, -1], [1, -1], [1, 1], [-1, 1]];

/** The faded version of a colour a table that is old wears: toward a dull grey-brown. */
const dull = (c: Rgb): Rgb => [c[0] * 0.5 + 0.15, c[1] * 0.5 + 0.14, c[2] * 0.5 + 0.11];

/** An item's frame in the table's: its centre, the way it faces, the height it stands on. */
function frame(c: Cx, os: number, of: number, ds: number, df: number, y: number, id: number): Fr {
  return { c, os, of, ds, df, rs: df, rf: -ds, y, id };
}

/** The point `(x, z)` of an item's frame as the table's `(s, f)`. */
const sOf = (f: Fr, x: number, z: number): number => f.os + f.rs * x + f.ds * z;
const fOf = (f: Fr, x: number, z: number): number => f.of + f.rf * x + f.df * z;

// ---------------------------------------------------------------------------------------------------------------- the table and its cloth

function top(c: Cx, p: TablePlan): void {
  const T = frame(c, p.s, p.f, 0, 1, 0, p.hash);
  const wood = woodLook(p.hash, p.state === 2 ? 0.75 : 1);
  const hw = p.width / 2;
  const hl = p.length / 2;
  bx(T, -hw, hw, -hl, hl, p.top - TABLE_THICK, p.top, wood, ALL);
  CORNERS.forEach(([a, b], k) => {
    const lx = a * (hw - LEG_INSET);
    const lz = b * (hl - LEG_INSET);
    bx(T, lx - LEG_HALF, lx + LEG_HALF, lz - LEG_HALF, lz + LEG_HALF, (p.ground[k] as number) - SINK, p.top - TABLE_THICK, wood, SIDES);
  });
}

function cloth(c: Cx, p: TablePlan): void {
  if (p.cloth === 0) return;
  const rgb = BLANKETS[p.clothColour] as Rgb;
  const look = clothLook(p.state === 2 ? dull(rgb) : rgb, p.hash + 3);
  // A cloth overhangs the top by 3 cm all round (its skirts stand clear of the table's sides by more than the depth buffer's reach); a runner's two ends hang over the table's ends the same.
  const hw = p.cloth === 2 ? p.width / 2 + 0.03 : RUNNER_HALF;
  const hl = p.length / 2 + 0.03;
  const y = p.rest;
  const s0 = p.s - hw;
  const s1 = p.s + hw;
  const f0 = p.f - hl;
  const f1 = p.f + hl;
  c.face([[s0, f0, y], [s1, f0, y], [s1, f1, y], [s0, f1, y]], [0, 0, 1], look);
  const both = { both: true } as const;
  /** A skirt from `(sa, fa)` to `(sb, fb)` hanging to the heights `ya` and `yb`, facing `(os, of)`. */
  const skirt = (sa: number, fa: number, sb: number, fb: number, ya: number, yb: number, os: number, of: number): void => {
    c.face([[sa, fa, y], [sb, fb, y], [sb, fb, yb], [sa, fa, ya]], [os, of, 0], look, both);
  };
  const drop = y - SKIRT;
  // The edges, in the order -f, +s, +f, -s, each from one corner to the next.
  const edges: readonly (readonly [number, number, number, number, number, number, number, number])[] = [
    [s0, f0, s1, f0, 0, -1, 0, 1],
    [s1, f0, s1, f1, 1, 0, 1, 2],
    [s1, f1, s0, f1, 0, 1, 2, 3],
    [s0, f1, s0, f0, -1, 0, 3, 0],
  ];
  for (const [sa, fa, sb, fb, os, of, ka, kb] of edges) {
    if (p.cloth === 1 && of === 0) continue;
    const dragA = p.drag === ka;
    const dragB = p.drag === kb;
    if (!dragA && !dragB) {
      skirt(sa, fa, sb, fb, drop, drop, os, of);
      continue;
    }
    // The dragged corner's end: the first half metre runs to the ground, the rest hangs as it did.
    const len = Math.abs(sb - sa) + Math.abs(fb - fa);
    const t = Math.min(0.5, len) / len;
    const mid: readonly [number, number] = dragA ? [sa + (sb - sa) * t, fa + (fb - fa) * t] : [sb - (sb - sa) * t, fb - (fb - fa) * t];
    const gc = dragA ? c.ground(sa, fa) + 0.03 : c.ground(sb, fb) + 0.03;
    if (dragA) {
      skirt(sa, fa, mid[0], mid[1], gc, drop, os, of);
      skirt(mid[0], mid[1], sb, fb, drop, drop, os, of);
    } else {
      skirt(sa, fa, mid[0], mid[1], drop, drop, os, of);
      skirt(mid[0], mid[1], sb, fb, drop, gc, os, of);
    }
  }
  if (p.drag >= 0) {
    // The cloth lying crumpled where it was dragged to, out from the corner on the ground.
    const [a, b] = CORNERS[p.drag] as readonly [number, number];
    const cs = a > 0 ? s1 : s0;
    const cf = b > 0 ? f1 : f0;
    const pt = (ds: number, df: number): [number, number, number] => [cs + a * ds, cf + b * df, c.ground(cs + a * ds, cf + b * df) + 0.025];
    c.face([pt(0, 0), pt(0.5, 0.12), pt(0.42, 0.5), pt(0.05, 0.42)], [0, 0, 1], look, both);
  }
}

// ---------------------------------------------------------------------------------------------------------------- the settings and the middle

/**
 * A leaf lying at `(x, z)` of the item's frame at height `y`: five points, painted flush on what it lies on (`paint.ts`: a rank of 1, a few millimetres ahead of it in depth, as the town's marks on a wall are, for a leaf has no
 * thickness to be told apart from the plate or the cloth under it by).
 */
function leaf(f: Fr, x: number, z: number, y: number, size: number, salt: number): void {
  const pts: [number, number, number][] = [];
  const a0 = hash01(f.id, salt) * 6.2831853;
  for (let i = 0; i < 5; i++) {
    const r = size * (0.6 + 0.4 * hash01(f.id, salt + 1 + i));
    const a = a0 + (i / 5) * 6.2831853;
    const px = x + Math.cos(a) * r;
    const pz = z + Math.sin(a) * r * 0.7;
    pts.push([sOf(f, px, pz), fOf(f, px, pz), f.y + y]);
  }
  f.c.face(pts, [0, 0, 1], litterLook(f.id + salt), { paint: 1 });
}

/** A mug on its side, its mouth toward the item's right. */
function mugOnSide(f: Fr): void {
  const look: Rgb = PLATE_COL;
  const w = (x: number, y: number): Vec3 => f.c.w(sOf(f, x, 0), fOf(f, x, 0), f.y + y);
  f.c.m.prism(w(-0.045, 0.042), w(0.045, 0.042), 0.04, 6, look, DARKER);
  bx(f, -0.007, 0.007, 0.04, 0.058, 0.022, 0.062, enamelLook(look, f.id), SIDES);
}

function spoonOf(f: Fr): void {
  const look = woodLook(f.id, 0.9);
  // A wooden spoon, 2.2 cm thick (a thinner one would lie within the depth buffer's reach of the top it lies on).
  bx(f, -0.01, 0.01, -0.07, 0.04, 0, 0.022, look, TOP5);
  bx(f, -0.024, 0.024, 0.04, 0.09, 0, 0.022, look, TOP5);
}

function potOf(f: Fr): void {
  const look = enamelLook([0.2, 0.28, 0.24], f.id);
  const iron = ironLook(f.id);
  cy(f, 0, 0, 0, 0.13, 0.085, 0.09, RING8, look, DARKER);
  cy(f, 0, 0, 0.13, 0.15, 0.09, 0.05, RING8, look, look);
  bx(f, -0.012, 0.012, -0.012, 0.012, 0.15, 0.17, iron, TOP5);
  for (const x of [-0.1, 0.1]) bx(f, x - 0.0125, x + 0.0125, -0.012, 0.012, 0.08, 0.095, iron, SIDES);
}

function bowlOf(f: Fr): void {
  cy(f, 0, 0, 0, 0.07, 0.05, 0.105, RING8, enamelLook([0.55, 0.5, 0.4], f.id), DARKER);
}

function loafOf(f: Fr): void {
  const wood = woodLook(f.id, 0.9);
  bx(f, -0.16, 0.16, -0.07, 0.07, 0, 0.02, wood, TOP5);
  bx(f, -0.11, 0.11, -0.045, 0.045, 0.02, 0.065, CRUST, TOP5);
  bx(f, -0.09, 0.09, -0.035, 0.035, 0.065, 0.085, CRUST, TOP5);
}

function jugOf(f: Fr): void {
  const look = enamelLook([0.3, 0.4, 0.45], f.id);
  cy(f, 0, 0, 0, 0.19, 0.055, 0.06, RING6, look, null);
  cy(f, 0, 0, 0.19, 0.25, 0.04, 0.04, RING6, look, DARKER);
  bx(f, 0.058, 0.085, -0.008, 0.008, 0.08, 0.2, look, SIDES);
}

function foldedOf(f: Fr, p: TablePlan, rgb: Rgb): void {
  const look = clothLook(p.state === 2 ? dull(rgb) : rgb, f.id);
  bx(f, -0.11, 0.11, -0.08, 0.08, 0, 0.025, look, TOP5);
  bx(f, -0.1, 0.1, -0.07, 0.07, 0.025, 0.045, look, TOP5);
}

function lampOf(f: Fr): void {
  const iron = ironLook(f.id);
  cy(f, 0, 0, 0, 0.03, 0.065, 0.06, RING6, iron, iron);
  cy(f, 0, 0, 0.03, 0.08, 0.055, 0.055, RING6, iron, iron);
  cy(f, 0, 0, 0.08, LAMP_GLASS_Y0, 0.04, 0.04, RING6, iron, iron);
  cy(f, 0, 0, LAMP_GLASS_Y0, LAMP_GLASS_Y1, LAMP_GLASS_R, LAMP_GLASS_R, RING6, GLASS, null);
}

function items(c: Cx, p: TablePlan): void {
  const rgb = BLANKETS[(p.clothColour + 1) % 4] as Rgb;
  p.items.forEach((it: TableItem, k) => {
    const f = frame(c, it.s, it.f, it.ds, it.df, restOf(p, it), p.hash + 131 * (k + 1));
    if (it.kind === ITEM_PLATE) {
      plateOf(f);
      if (p.state === 2) {
        leaf(f, 0.01, -0.01, 0.034, 0.05, 11);
        if (hash01(f.id, 19) < 0.5) leaf(f, -0.03, 0.03, 0.037, 0.035, 21);
      }
    } else if (it.kind === ITEM_MUG) {
      if (it.state === 1) mugOnSide(f);
      else mugOf(f);
    } else if (it.kind === ITEM_SPOON) spoonOf(f);
    else if (it.kind === ITEM_POT) potOf(f);
    else if (it.kind === ITEM_BOWL) bowlOf(f);
    else if (it.kind === ITEM_LOAF) loafOf(f);
    else if (it.kind === ITEM_JUG) jugOf(f);
    else if (it.kind === ITEM_CLOTH) foldedOf(f, p, rgb);
    else if (it.kind === ITEM_LAMP) lampOf(f);
  });
  if (p.state === 2) {
    // Leaves drifted on to the top (or the cloth) beside the places.
    const T = frame(c, p.s, p.f, 0, 1, p.cloth === 2 ? p.rest : p.top, p.hash + 977);
    for (let k = 0; k < 4; k++) {
      // Across the top; on a runner's table, to one side of the runner.
      const across = p.cloth === 1 ? (k % 2 === 0 ? -1 : 1) * (0.2 + 0.15 * hash01(p.hash, 300 + k)) : (hash01(p.hash, 300 + k) - 0.5) * 0.7;
      leaf(T, across, (hash01(p.hash, 310 + k) - 0.5) * (p.length - 0.3), 0.004, 0.06, 40 + 7 * k);
    }
  }
}

// ---------------------------------------------------------------------------------------------------------------- the chairs

/** A chair fallen on its back: the chair's boards turned about the top of its backrest, so that its back lies on the ground and its legs point the way it faced (to 67 cm). */
function chairOnBack(f: Fr): void {
  const look = woodLook(f.id);
  for (const q of CHAIR_PARTS) bx(f, q[0], q[1], 0.67 - q[5], 0.67 - q[4], Math.max(0, q[2] + 0.19), q[3] + 0.19, look, ALL);
}

function chair(c: Cx, ch: TableChair, k: number, p: TablePlan): void {
  const f0 = frame(c, ch.s, ch.f, ch.ds, ch.df, 0, p.hash + 37 * (k + 1));
  const at = (x: number, z: number): number => c.ground(sOf(f0, x, z), fOf(f0, x, z));
  const low = ch.pose === 1 ? Math.min(at(-0.2, -0.2), at(0.2, -0.2), at(-0.2, 0.67), at(0.2, 0.67)) : Math.min(at(-0.17, -0.17), at(0.17, -0.17), at(-0.17, 0.17), at(0.17, 0.17));
  const f = { ...f0, y: low - 0.02 };
  if (ch.pose === 1) chairOnBack(f);
  else chairOf(f, false, ch.broken);
}

// ---------------------------------------------------------------------------------------------------------------- the far form

function far(c: Cx, p: TablePlan): void {
  const T = frame(c, p.s, p.f, 0, 1, 0, p.hash);
  const hw = p.width / 2;
  const hl = p.length / 2;
  const col: Rgb = p.cloth === 2 ? (BLANKETS[p.clothColour] as Rgb) : FAR_WOOD;
  bx(T, -hw, hw, -hl, hl, p.top - 0.05, p.top, col, TOP5);
  // The two ends under the top: a sheet each between its two legs, its foot following theirs (the legs' ground may differ by half a metre).
  for (const sgn of [-1, 1]) {
    const ga = (p.ground[sgn < 0 ? 0 : 3] as number) - SINK;
    const gb = (p.ground[sgn < 0 ? 1 : 2] as number) - SINK;
    const fz = p.f + sgn * (hl - LEG_INSET);
    const half = hw - LEG_INSET;
    c.face([[p.s - half, fz, ga], [p.s + half, fz, gb], [p.s + half, fz, p.top - 0.05], [p.s - half, fz, p.top - 0.05]], [0, sgn, 0], FAR_WOOD, { both: true });
  }
  p.chairs.forEach((ch) => {
    const rs = ch.df;
    const rf = -ch.ds;
    const g = c.ground(ch.s, ch.f) - 0.02;
    const h = ch.pose === 1 ? 0.25 : 0.85;
    c.face([[ch.s - rs * 0.2, ch.f - rf * 0.2, g], [ch.s + rs * 0.2, ch.f + rf * 0.2, g], [ch.s + rs * 0.2, ch.f + rf * 0.2, g + h], [ch.s - rs * 0.2, ch.f - rf * 0.2, g + h]], [ch.ds, ch.df, 0], FAR_WOOD, { both: true });
  });
}

// ---------------------------------------------------------------------------------------------------------------- entry points

/** One table's arrays at a level of detail, in slices (the scheduler's discipline: a slice of the work, then a yield). */
export function* tableSlices(plan: TablePlan, lod: TableLod): Slices<{ solid: MeshArrays | null; flat: MeshArrays | null }> {
  const m = new MeshBuilder();
  const c = frameCx(m, plan);
  if (lod === 1) {
    far(c, plan);
    return { solid: m.vertices > 0 ? m.take() : null, flat: null };
  }
  top(c, plan);
  cloth(c, plan);
  if (sliceDue()) yield;
  items(c, plan);
  if (sliceDue()) yield;
  plan.chairs.forEach((ch, k) => chair(c, ch, k, plan));
  return { solid: m.vertices > 0 ? m.take() : null, flat: null };
}

/** One table's arrays, built at once. */
export function tableArrays(plan: TablePlan, lod: TableLod): { solid: MeshArrays | null; flat: MeshArrays | null } {
  const it = tableSlices(plan, lod);
  for (;;) {
    const r = it.next();
    if (r.done === true) return r.value;
  }
}
