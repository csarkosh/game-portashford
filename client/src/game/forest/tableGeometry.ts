/**
 * A dining table drawn (`sim/forest/table.ts` is where it stands and what is laid on it): one cell's table at two levels of detail, a pure function of its plan, in the one standing layer, in the camp's style and the cabin room's
 * own builders (the mug, the plate, the boxes and frusta of `cabinRoomGeometry.ts`, drawn in the table's frame by `frameCx`). Nothing registers it but the stream (`placeParts.ts`).
 *
 * A meal about to be eaten, or that was. Never a bottle, a glass with a stem, a knife or a fork, a bone, meat, a letter, a mark or a figure; the plates are bare, the mugs plain, the lamp an unlit object (its light is
 * `lightGeometry.ts`'s, laid over the glass at night).
 *
 * - **The top** is a plank slab 4 cm thick on four legs at its corners, each leg from 3 cm into its own ground to the slab's underside, so on any ground the top is level and nothing floats or is buried.
 * - **A cloth** is a quad over the top with skirts hanging 28 cm (a runner, a strip along the length with a skirt at each end); where a cloth is dragged off a corner (an interrupted table's) its two skirts there run to the ground and
 *   a crumpled piece lies on it. The settings lie on the cloth's own height (`plan.rest`).
 * - **A bench** is a plank seat 28 cm deep at 45 cm on trestle boards, each from 3 cm into its own ground, and a stretcher; one on its side is the same boards turned about the plank's edge; one collapsed at an end has its plank as a
 *   real slope from the trestle still standing to the ground, the other trestle and the stretcher lying by it. A short bench or a log round may stand off. A table that is old is darker: its wood, its cloth, and leaves on the plates and the cloth.
 * - **The lamp:** a squat iron base and reservoir under a glass chimney 12 cm across and 22 cm tall (`LAMP_GLASS_Y0`..`Y1` over the rest), unlit here.
 *
 * Budget: at most `TABLE_NEAR_MOST` vertices near and `TABLE_FAR_MOST` far. The far level is the top as a box, the two ends under it as sheets and each bench as a box.
 */
import { sliceDue, type Slices } from "@csarkosh/engine/game/syncJobs";
import { BENCH_DEPTH, BENCH_HEIGHT, ITEM_BOWL, ITEM_CLOTH, ITEM_JUG, ITEM_LAMP, ITEM_LOAF, ITEM_MUG, ITEM_PLATE, ITEM_POT, ITEM_SPOON, LEG_HALF, LEG_INSET, LOG_HEIGHT, LOG_RADIUS, RUNNER_HALF, TABLE_THICK, benchFeet, restOf, tableWorld, type TableBench, type TableItem, type TablePlan } from "../../sim/forest/table.js";
import { MeshBuilder, hash01, type MeshArrays, type Rgb, type Vec3 } from "../town/meshBuilder.js";
import { frameCx, type Cx } from "./cabinGeometry.js";
import { ALL, BLANKETS, DARKER, RING6, RING8, SIDES, TOP5, bx, clothLook, cy, enamelLook, fc, ironLook, litterLook, mugOf, plateOf, woodLook, type Fr } from "./cabinRoomGeometry.js";

export type TableLod = 0 | 1;
export type { MeshArrays };

/** The most vertices a table has near and far. */
export const TABLE_NEAR_MOST = 3500;
export const TABLE_FAR_MOST = 120;

/** The lamp's glass: its height range over what it stands on, and its radius (a hexagon's, to the corners). */
export const LAMP_GLASS_Y0 = 0.09;
export const LAMP_GLASS_Y1 = 0.31;
export const LAMP_GLASS_R = 0.06;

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
  cy(f, 0, 0, 0, 0.03, 0.08, 0.07, RING6, iron, iron);
  cy(f, 0, 0, 0.03, 0.08, 0.065, 0.065, RING6, iron, iron);
  cy(f, 0, 0, 0.08, LAMP_GLASS_Y0, 0.05, 0.05, RING6, iron, iron);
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

// ---------------------------------------------------------------------------------------------------------------- the benches

/** A bench's frame faces the table, so its length lies along its `x`; this gives the ground under the point `x` along it. */
const groundAlong = (c: Cx, f: Fr, x: number, z = 0): number => c.ground(sOf(f, x, z), fOf(f, x, z));

/** A bench's parts in its own frame standing on a floor at 0: `[x0, x1, z0, z1, y0, y1]` (the plank, a board a trestle, the stretcher). */
function benchParts(length: number): readonly (readonly [number, number, number, number, number, number])[] {
  const parts: [number, number, number, number, number, number][] = [[-length / 2, length / 2, -BENCH_DEPTH / 2, BENCH_DEPTH / 2, BENCH_HEIGHT - 0.04, BENCH_HEIGHT]];
  for (const x of benchFeet(length)) parts.push([x - 0.02, x + 0.02, -0.12, 0.12, 0, BENCH_HEIGHT - 0.04]);
  parts.push([-length / 2 + 0.2, length / 2 - 0.2, -0.02, 0.02, 0.18, 0.22]);
  return parts;
}

/** A bench standing: its plank level at 45 cm over the highest of its trestles' feet, each trestle a board from 3 cm into its own ground to the plank, a stretcher between them. */
function benchStanding(c: Cx, f: Fr, length: number, look: ReturnType<typeof woodLook>): void {
  const feet = benchFeet(length);
  let high = -Infinity;
  for (const x of feet) high = Math.max(high, groundAlong(c, f, x));
  const top = high + BENCH_HEIGHT;
  bx(f, -length / 2, length / 2, -BENCH_DEPTH / 2, BENCH_DEPTH / 2, top - 0.04, top, look, ALL);
  for (const x of feet) bx(f, x - 0.02, x + 0.02, -0.12, 0.12, groundAlong(c, f, x) - SINK, top - 0.04, look, SIDES);
  bx(f, -length / 2 + 0.2, length / 2 - 0.2, -0.02, 0.02, top - 0.27, top - 0.23, look, ALL);
}

/** A bench on its side: the same boards turned about its plank's near edge, the plank on edge and the trestles lying toward the table, all on the ground. */
function benchLying(c: Cx, f: Fr, length: number, look: ReturnType<typeof woodLook>): void {
  const g = Math.min(groundAlong(c, f, 0), groundAlong(c, f, -length / 2), groundAlong(c, f, length / 2)) - 0.01;
  for (const q of benchParts(length)) bx(f, q[0], q[1], BENCH_HEIGHT - q[5], BENCH_HEIGHT - q[4], g + 0.14 - q[3], g + 0.14 - q[2], look, ALL);
}

/** A bench collapsed at one end (`drop`: the sign of the end along its length that has lost its trestle): the plank a real slope from the trestle still standing, over its top, down to the ground at the other end; the fallen trestle and the stretcher lie by it. */
function benchCollapsed(c: Cx, f: Fr, length: number, drop: number, look: ReturnType<typeof woodLook>): void {
  const feet = benchFeet(length);
  const e = length / 2 - 0.25;
  const xs = -drop * e;
  const topS = groundAlong(c, f, xs) + BENCH_HEIGHT;
  const reach = length - 0.25;
  let xLo = xs + drop * reach * 0.9;
  let run = reach * 0.9;
  for (let k = 0; k < 3; k++) {
    const dy = Math.max(0.05, Math.min(reach - 0.01, topS - (groundAlong(c, f, xLo) + 0.04)));
    run = Math.sqrt(reach * reach - dy * dy);
    xLo = xs + drop * run;
  }
  const yLo = groundAlong(c, f, xLo) + 0.04;
  const yAt = (x: number): number => topS + ((yLo - topS) * (x - xs)) / (xLo - xs);
  const xHi = xs - (drop * 0.25 * run) / reach;
  const yHi = yAt(xHi);
  const h = BENCH_DEPTH / 2;
  const thick = 0.04;
  // The plank: a slab of two sloping faces 4 cm apart, its sides and its two ends.
  const p = (x: number, z: number, y: number): [number, number, number] => [x, z, y];
  fc(f, [p(xHi, -h, yHi), p(xLo, -h, yLo), p(xLo, h, yLo), p(xHi, h, yHi)], [0, 0, 1], look);
  fc(f, [p(xHi, -h, yHi - thick), p(xHi, h, yHi - thick), p(xLo, h, yLo - thick), p(xLo, -h, yLo - thick)], [0, 0, -1], look);
  fc(f, [p(xHi, -h, yHi), p(xHi, -h, yHi - thick), p(xLo, -h, yLo - thick), p(xLo, -h, yLo)], [0, -1, 0], look);
  fc(f, [p(xHi, h, yHi), p(xLo, h, yLo), p(xLo, h, yLo - thick), p(xHi, h, yHi - thick)], [0, 1, 0], look);
  fc(f, [p(xLo, -h, yLo), p(xLo, h, yLo), p(xLo, h, yLo - thick), p(xLo, -h, yLo - thick)], [drop, 0, 0], look);
  fc(f, [p(xHi, -h, yHi), p(xHi, -h, yHi - thick), p(xHi, h, yHi - thick), p(xHi, h, yHi)], [-drop, 0, 0], look);
  // The trestle still standing, the other trestles lying beside the plank, and the stretcher on the other side.
  bx(f, xs - 0.02, xs + 0.02, -0.12, 0.12, groundAlong(c, f, xs) - SINK, topS - thick, look, SIDES);
  let side = 1;
  for (const x of feet) {
    if (Math.abs(x - xs) < 1e-9) continue;
    const xc = x + drop * 0.1;
    const z0 = side * 0.3 - 0.12;
    const z1 = side * 0.3 + 0.12;
    const g = groundAlong(c, f, xc, side * 0.3) - 0.01;
    bx(f, xc - 0.205, xc + 0.205, Math.min(z0, z1), Math.max(z0, z1), g, g + 0.04, look, ALL);
    side = -side;
  }
  const gs = groundAlong(c, f, 0, -side * 0.34) - 0.01;
  bx(f, -length / 2 + 0.2, length / 2 - 0.2, -side * 0.34 - 0.02, -side * 0.34 + 0.02, gs, gs + 0.04, look, ALL);
}

function bench(c: Cx, b: TableBench, k: number, p: TablePlan): void {
  const f = frame(c, b.s, b.f, b.ds, b.df, 0, p.hash + 53 * (k + 1));
  const look = woodLook(f.id, p.state === 2 ? 0.75 : 1);
  if (b.pose === 2) benchLying(c, f, b.length, look);
  else if (b.pose === 3) benchCollapsed(c, f, b.length, b.drop, look);
  else benchStanding(c, f, b.length, look);
}

/** What stands off: a short bench facing the trees, or a log round (a frustum 40 cm high from 3 cm into the lowest ground to the highest ground round it). */
function loose(c: Cx, p: TablePlan): void {
  const l = p.loose;
  if (l === null) return;
  const f = frame(c, l.s, l.f, l.ds, l.df, 0, p.hash + 811);
  if (l.kind === 0) {
    benchStanding(c, f, l.length, woodLook(f.id, p.state === 2 ? 0.75 : 1));
    return;
  }
  let low = Infinity;
  let high = -Infinity;
  for (const [x, z] of [[0, 0], [LOG_RADIUS, 0], [-LOG_RADIUS, 0], [0, LOG_RADIUS], [0, -LOG_RADIUS]] as const) {
    const g = groundAlong(c, f, x, z);
    low = Math.min(low, g);
    high = Math.max(high, g);
  }
  const bark = woodLook(f.id, 0.7);
  cy(f, 0, 0, low - SINK, high + LOG_HEIGHT, LOG_RADIUS + 0.01, LOG_RADIUS, RING8, bark, [0.5, 0.42, 0.3]);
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
  // Each bench and what stands off, a box from its feet to its seat (a fallen or collapsed bench, a low one).
  const solid = (f: Fr, length: number, half: number, low: boolean): void => {
    let lo = Infinity;
    let hi = -Infinity;
    for (const x of low ? [0] : benchFeet(length)) {
      const g = c.ground(sOf(f, x, 0), fOf(f, x, 0));
      lo = Math.min(lo, g);
      hi = Math.max(hi, g);
    }
    bx(f, -length / 2, length / 2, -half, half, lo - SINK, low ? lo + 0.3 : hi + BENCH_HEIGHT, FAR_WOOD, TOP5);
  };
  p.benches.forEach((b, k) => solid(frame(c, b.s, b.f, b.ds, b.df, 0, p.hash + 53 * (k + 1)), b.length, BENCH_DEPTH / 2, b.pose >= 2));
  const l = p.loose;
  if (l !== null) solid(frame(c, l.s, l.f, l.ds, l.df, 0, p.hash + 811), l.kind === 0 ? l.length : 2 * LOG_RADIUS, l.kind === 0 ? BENCH_DEPTH / 2 : LOG_RADIUS, l.kind === 1);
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
  plan.benches.forEach((b, k) => bench(c, b, k, plan));
  loose(c, plan);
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
