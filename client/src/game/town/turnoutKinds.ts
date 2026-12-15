/**
 * What the valleys' other kinds of stop draw beyond a turnout's lot, bench, bin and sign (`turnoutGeometry.ts`; `sim/valleyStops/record.ts` says where each is): a picnic ground's tables and its mown apron, and a river
 * trail's foot path, its marker post and its far bench.
 *
 * - **Tables** stand at the record's boxes (`tables`: x, z, long axis, half 1.2 along, 0.95 across) on the lot's plane at each foot, drawn after the park's (`parkGeometry.ts`): a top, a bench each side and, at each end, a timber trestle (two splayed leg boards forming an A seen from the table's end, each corner of a foot on the plane at its own x, and the cross board that carries the benches), in the boards' wood and colour, filling the box to 1 cm (top and benches 2.38 m long, benches' outer edges 1.88 m apart). They are walls to a car and nothing to a knock, so they stand outside `withKnock`. The far level is the top and the two
 *   benches, three boxes.
 * - **The apron** is the rectangle the simulation grades level with the lot (`apron`: four world corners), laid as the park's lawn is (the moss layer tinted green, `LAWN`) in strips of about 2 m along the road, each
 *   corner on the lot's plane at its x (the ground there is that plane) at `TURNOUT_LIFT`.
 * - **The path** is one strip of the forest's look (`forest/pathGeometry.ts`: the mud layer, a third darker) but wider, 0.6 m (half 0.26 to 0.34), as a made trail from a car park is (`pathRows`). It starts `PATH_OVERLAP` (0.3 m) inside the gravel's back edge, 1 cm over the gravel's face, so that no ground shows between; runs on the record's nodes with a cross-section every 0.5 m for the first 10 m from the back edge and every metre after, each edge vertex at the engine's ground (`elevationSampleAt`, the lot's blend included) at that vertex plus `PATH_LIFT` (4 cm); and ends at the node of the far bench (the record's nodes run on toward the water), the last 4 m narrowing (`taperAt`) to a point.
 * - **The marker** is a timber post 1.1 m over the ground (buried 0.2 m) with a painted band near its top, in the forest's survey-tape orange (`markerGeometry.ts` draws tape on a trunk, which a post has none to take). Not solid, not knockable.
 * - **The far bench** is the pull-offs' bench (`benchAt`) under `withKnock`, on the natural ground at its own place (its lowest of middle and ends, so that no leg floats).
 */
import { elevationSampleAt } from "@csarkosh/engine/sim/terrain";
import { ITEM_FAR_BENCH, ITEM_STRIDE, KIND_PICNIC, KIND_TRAIL, TABLE_STRIDE, turnoutPlaneAt, type Turnout } from "../../sim/valleyStops/record.js";
import { RANK, type Over } from "./groundSurfaces.js";
import { withMat } from "./materials.js";
import { MeshBuilder, hash01, scaled, type Rgb, type Vec3 } from "./meshBuilder.js";
import { benchAt, type PadLod } from "./padGeometry.js";
import { BOARDS, LAWN } from "./parkGeometry.js";
import type { Surface, P2 } from "./surface.js";

/** The table's half sizes: along and across its box (the simulation's 1.2 and 0.95), less a centimetre. */
export const TABLE_HALF_ALONG = 1.19;
export const TABLE_HALF_ACROSS = 0.94;
const TOP_HALF = 0.4;
const BENCH_HALF = 0.15;
const BENCH_AT = TABLE_HALF_ACROSS - BENCH_HALF;
const LEG_AT = 0.85;
/** A trestle's leg boards: feet and apex as offsets across the table (an A: the feet far out, the apexes close under the top), their width along the table, their thickness across the board (horizontal), and the top's underside over the plane. */
const LEG_FOOT = 0.8;
const LEG_APEX = 0.12;
const LEG_WIDTH = 0.05;
const LEG_THICK = 0.03;
const TOP_BASE = 0.72;
/** The cross board under the benches: from `CROSS_LOW` to `CROSS_HIGH` over the plane (the seat's underside), half 0.9 across, thin along the table (less than the legs' width, so no face is shared with them). */
const CROSS_LOW = 0.33;
const CROSS_HIGH = 0.43;
const CROSS_HALF = 0.9;
const CROSS_THICK = 0.03;

/** One leg board of a trestle at (`lx`, `lz`): from its foot at `foot` across the table (on the plane at its own x, each corner) up to `apex` at height `top` over the plane's height at the table's middle. */
function legBoard(m: MeshBuilder, ground: (x: number, z: number) => number, lx: number, lz: number, ux: number, uz: number, ax: number, az: number, foot: number, apex: number, top: number, side: Rgb): void {
  const corner = (su: number, sa: number, high: boolean): Vec3 => {
    const a = (high ? apex : foot) + sa * LEG_THICK;
    const x = lx + ux * su * LEG_WIDTH + ax * a;
    const z = lz + uz * su * LEG_WIDTH + az * a;
    return [x, high ? top : ground(x, z), z];
  };
  for (const sa of [-1, 1]) {
    m.quad(corner(-1, sa, false), corner(1, sa, false), corner(1, sa, true), corner(-1, sa, true), [ax * sa, 0, az * sa], side);
  }
  for (const su of [-1, 1]) {
    m.quad(corner(su, -1, false), corner(su, 1, false), corner(su, 1, true), corner(su, -1, true), [ux * su, 0, uz * su], side);
  }
}

/**
 * The lot's gravel and the picnic lawn lie this far over the lot's plane, metres. The drawn terrain is the engine's clipmap (1 m between vertices at its finest) lifted so that the mesh never dips below the ground function
 * (`liftedHeight` in the engine's `game/clipmap.ts`), and where the level lot turns into its 6 m blend that lifted mesh stands up to 21.5 mm over the lot's plane (measured at the crest of Fern Crossing, seed 20261121, valley 0,
 * cell 1): at the pull-offs' 8 mm the terrain covered a metre of the gravel's edge. 3 cm clears it by 8 mm and more, and is still under the 4 cm that keeps the path over it.
 */
export const TURNOUT_LIFT = 0.03;

/** The apron's strips are about this wide along the road, metres. */
export const APRON_STRIP = 2;

/** One picnic table: where `t.tables` has it, at a level of detail. */
export function tableAt(m: MeshBuilder, t: Turnout, n: number, lod: PadLod): void {
  const o = n * TABLE_STRIDE;
  const x = t.tables[o] as number;
  const z = t.tables[o + 1] as number;
  const ux = t.tables[o + 2] as number;
  const uz = t.tables[o + 3] as number;
  picnicAt(m, x, z, ux, uz, (px) => turnoutPlaneAt(t, px), ((t.k + 1024) * 128 + t.c) * 8 + n, lod);
}

/** The same timber table on a turnout plane or a pass's curved grade. */
export function picnicAt(m: MeshBuilder, x: number, z: number, ux: number, uz: number, ground: (x: number, z: number) => number, key: number, lod: PadLod): void {
  const ax = -uz;
  const az = ux;
  const y0 = ground(x, z);
  const c = scaled(BOARDS, 0.85 + 0.3 * hash01(key, 7));
  const top = scaled(c, 1.1);
  withMat("wood", () => {
    m.box(x, z, y0 + 0.72, ux, uz, TABLE_HALF_ALONG, TOP_HALF, 0.05, c, top);
    for (const side of [-1, 1]) m.box(x + ax * side * BENCH_AT, z + az * side * BENCH_AT, y0 + 0.43, ux, uz, TABLE_HALF_ALONG, BENCH_HALF, 0.05, c, top);
    if (lod === 1) return;
    // A trestle at each end: two splayed leg boards forming an A seen from the table's end, and the cross board that carries the benches.
    for (const end of [-1, 1]) {
      const lx = x + ux * end * LEG_AT;
      const lz = z + uz * end * LEG_AT;
      for (const side of [-1, 1]) legBoard(m, ground, lx, lz, ux, uz, ax, az, side * LEG_FOOT, side * LEG_APEX, y0 + TOP_BASE, c);
      m.box(lx, lz, y0 + CROSS_LOW, ax, az, CROSS_HALF, CROSS_THICK, CROSS_HIGH - CROSS_LOW, c, top, false);
    }
  });
}

/** A picnic ground's tables. */
export function tables(m: MeshBuilder, t: Turnout, lod: PadLod): void {
  for (let n = 0; n < t.tableCount; n++) tableAt(m, t, n, lod);
}

/** The apron's strips in the world: convex quads from the road's edge side to the back, `APRON_STRIP` wide along the road, by bilinear steps of the record's four corners. */
export function apronStrips(t: Turnout): P2[][] {
  const q = t.apron;
  const len = Math.hypot((q[2] as number) - (q[0] as number), (q[3] as number) - (q[1] as number));
  const n = Math.max(1, Math.round(len / APRON_STRIP));
  const at = (s: number, v: number): P2 => {
    const fx = (q[0] as number) + ((q[2] as number) - (q[0] as number)) * s;
    const fz = (q[1] as number) + ((q[3] as number) - (q[1] as number)) * s;
    const bx = (q[6] as number) + ((q[4] as number) - (q[6] as number)) * s;
    const bz = (q[7] as number) + ((q[5] as number) - (q[7] as number)) * s;
    return [fx + (bx - fx) * v, fz + (bz - fz) * v];
  };
  const out: P2[][] = [];
  for (let i = 0; i < n; i++) out.push([at(i / n, 0), at((i + 1) / n, 0), at((i + 1) / n, 1), at(i / n, 1)]);
  return out;
}

/** The mown lawn over the apron, as the park's lawn is laid. `surf`'s ground must be the lot's plane. */
export function lawn(surf: Surface, t: Turnout): void {
  const over: Over = { layer: "moss", tint: [0.55, 0.78, 0.4], wear: 0.04, rank: RANK.base };
  for (const strip of apronStrips(t)) surf.flat(strip, TURNOUT_LIFT, LAWN, over);
}

/** The trail's half width runs from `PATH_HALF` to `PATH_HALF + PATH_SPAN` (a made trail, 0.6 m across), narrowing over the last `PATH_TAPER` m to a point. */
export const PATH_HALF = 0.26;
export const PATH_SPAN = 0.08;
export const PATH_TAPER = 4;
/** How far the strip reaches back over the gravel's back edge, so that no ground shows between them (m). Its head lies 1 cm over the gravel there (`TURNOUT_LIFT` + 0.01). */
export const PATH_OVERLAP = 0.3;
/**
 * Beyond the lot every edge vertex lies this far over the engine's ground function at that vertex (m): 4 cm, over the lot's own lift. The cross-sections are close enough that the strip's straight chords between them stay under the
 * drawn terrain's own sag: `PATH_NEAR` apart for the first `PATH_NEAR_LENGTH` m from the lot's back edge (where the ground is convex and the lifted mesh stands over the function) and `PATH_FAR` apart after.
 */
export const PATH_LIFT = 0.04;
export const PATH_NEAR = 0.5;
export const PATH_NEAR_LENGTH = 10;
export const PATH_FAR = 1;
/** The width left, as a share, at each distance from the end (m): 4 m out the whole, then to a third at about 1 m, then to a point. */
const TAPER_AT: readonly (readonly [number, number])[] = [[PATH_TAPER, 1], [3, 0.75], [2, 0.5], [1, 0.34], [0.4, 0.2], [0, 0]];
const EARTH: Rgb = [0.62 * 0.67, 0.55 * 0.67, 0.42 * 0.67];

/** The share of its width the path keeps `d` m from its end. */
export function taperAt(d: number): number {
  if (d >= PATH_TAPER) return 1;
  for (let i = 1; i < TAPER_AT.length; i++) {
    const [d1, w1] = TAPER_AT[i - 1] as readonly [number, number];
    const [d0, w0] = TAPER_AT[i] as readonly [number, number];
    if (d >= d0) return w0 + ((w1 - w0) * (d - d0)) / (d1 - d0);
  }
  return 0;
}

/** The node the path ends at: the one nearest the far bench, which stands on the path's last steps (the record's nodes run on past it toward the water). */
export function pathEnd(t: Turnout): number {
  const o = ITEM_FAR_BENCH * ITEM_STRIDE;
  const bx = t.items[o + 2] as number;
  const bz = t.items[o + 3] as number;
  let best = t.pathN - 1;
  let bestD = Infinity;
  for (let k = 0; k < t.pathN; k++) {
    const d = Math.hypot((t.px[k] as number) - bx, (t.pz[k] as number) - bz);
    if (d < bestD) {
      bestD = d;
      best = k;
    }
  }
  return best;
}

/** A hash of the path's own, smooth along it: a value in [0, 1) for `id`'s path at `sv` m, blended between knots 2 m apart (rows 0.5 m apart must not jitter as rows 2 m apart did). */
function smoothAlong(id: number, sv: number, salt: number): number {
  const u = (sv + PATH_OVERLAP) / 2;
  const j = Math.floor(u);
  const f = u - j;
  const e = f * f * (3 - 2 * f);
  return hash01(id + j, salt) * (1 - e) + hash01(id + j + 1, salt) * e;
}

/** What the strip is laid from: a cross-section a sample, each `[left edge, right edge]` in the world with its height, the distance of each along the path (0 at the first node; the head is -`PATH_OVERLAP`), and its half width. */
export type PathRows = { rows: Vec3[][]; s: number[]; half: number[]; end: number };

/** The path's cross-sections: from `PATH_OVERLAP` before the first node (on the gravel) to the bench, the last 4 m narrowing to a point. `null` for a turnout with no path. */
export function pathRows(seed: number, t: Turnout): PathRows | null {
  const last = pathEnd(t);
  if (t.pathN < 2 || last < 1) return null;
  const px = t.px;
  const pz = t.pz;
  const cum = new Float64Array(last + 1);
  for (let k = 1; k <= last; k++) cum[k] = (cum[k - 1] as number) + Math.hypot((px[k] as number) - (px[k - 1] as number), (pz[k] as number) - (pz[k - 1] as number));
  const total = cum[last] as number;
  /** The point `d` m along the polyline (past either end it goes on in the end segment's direction). */
  const at = (d: number): [number, number] => {
    let k = 1;
    while (k < last && (cum[k] as number) < d) k++;
    const u = (d - (cum[k - 1] as number)) / Math.max(1e-9, (cum[k] as number) - (cum[k - 1] as number));
    return [(px[k - 1] as number) + ((px[k] as number) - (px[k - 1] as number)) * u, (pz[k - 1] as number) + ((pz[k] as number) - (pz[k - 1] as number)) * u];
  };
  // Samples: the head, then every `PATH_NEAR` m to `PATH_NEAR_LENGTH` and every `PATH_FAR` m after (also at each node, so the strip is centred on them), to where the taper begins, then the taper's own points.
  const ss: number[] = [-PATH_OVERLAP, 0];
  let nextNode = 1;
  for (let s = 0; ; ) {
    while (nextNode <= last && (cum[nextNode] as number) < s + 0.05) nextNode++;
    let next = s + (s < PATH_NEAR_LENGTH - 0.05 ? Math.min(PATH_NEAR, PATH_NEAR_LENGTH - s) : PATH_FAR);
    if (nextNode <= last && (cum[nextNode] as number) < next) next = cum[nextNode] as number;
    if (next >= total - PATH_TAPER) break;
    ss.push(next);
    s = next;
  }
  for (const [d] of TAPER_AT) if (total - d > (ss[ss.length - 1] as number) + 0.05) ss.push(total - d);
  const n = ss.length;
  const xs = ss.map((v) => at(v)[0]);
  const zs = ss.map((v) => at(v)[1]);
  const ground = (x: number, z: number): number => elevationSampleAt(seed, x, z).h;
  const rows: Vec3[][] = [];
  const half: number[] = [];
  const id = ((t.k + 1024) * 128 + t.c) * 1024;
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 1);
    const c = Math.min(n - 1, i + 1);
    let tx = (xs[c] as number) - (xs[a] as number);
    let tz = (zs[c] as number) - (zs[a] as number);
    const tl = Math.hypot(tx, tz) || 1;
    tx /= tl;
    tz /= tl;
    const nx = -tz;
    const nz = tx;
    const sv = ss[i] as number;
    const w = (PATH_HALF + PATH_SPAN * smoothAlong(id, sv, 1)) * taperAt(total - sv);
    const x = xs[i] as number;
    const z = zs[i] as number;
    half.push(w);
    const lx = x + nx * w;
    const lz = z + nz * w;
    const rx = x - nx * w;
    const rz = z - nz * w;
    if (sv < 0) {
      // On the gravel: over its lift by a centimetre.
      rows.push([[lx, turnoutPlaneAt(t, lx) + TURNOUT_LIFT + 0.01, lz], [rx, turnoutPlaneAt(t, rx) + TURNOUT_LIFT + 0.01, rz]]);
      continue;
    }
    rows.push([[lx, ground(lx, lz) + PATH_LIFT, lz], [rx, ground(rx, rz) + PATH_LIFT, rz]]);
  }
  return { rows, s: ss, half, end: n - 1 };
}

/** The trail's path laid into `b` (the flat layer): one strip from the gravel's back edge to the far bench. */
export function pathInto(b: MeshBuilder, seed: number, t: Turnout): void {
  const p = pathRows(seed, t);
  if (p === null) return;
  const id = ((t.k + 1024) * 128 + t.c) * 1024;
  const colours: Rgb[] = p.rows.map((_, i) => {
    const v = 0.88 + 0.24 * smoothAlong(id, p.s[i] as number, 2);
    return [EARTH[0] * v, EARTH[1] * v, EARTH[2] * v];
  });
  const insides: Vec3[] = p.rows.map((r) => [((r[0] as Vec3)[0] + (r[1] as Vec3)[0]) / 2, Math.min((r[0] as Vec3)[1], (r[1] as Vec3)[1]) - 20, ((r[0] as Vec3)[2] + (r[1] as Vec3)[2]) / 2]);
  b.grid(p.rows, insides, {
    colour: (i: number) => colours[i] as Rgb,
    layer: "mud",
    uv: (i: number, j: number) => [(p.s[i] as number) + PATH_OVERLAP, j === 0 ? 0 : 2 * (p.half[i] as number)],
  });
}

const POST: Rgb = [0.2, 0.15, 0.1];
const BAND: Rgb = [1.25, 0.5, 0.1];
export const MARKER_HEIGHT = 1.1;
export const MARKER_BURY = 0.2;
export const MARKER_HALF = 0.05;

/** The trail's marker post at its head: timber, with an orange band near its top. */
export function markerPost(m: MeshBuilder, seed: number, t: Turnout): void {
  const x = t.markerX;
  const z = t.markerZ;
  const y0 = elevationSampleAt(seed, x, z).h;
  withMat("wood", () => m.box(x, z, y0 - MARKER_BURY, 1, 0, MARKER_HALF, MARKER_HALF, MARKER_HEIGHT + MARKER_BURY, POST, scaled(POST, 1.2)));
  withMat("painted", () => m.box(x, z, y0 + MARKER_HEIGHT - 0.22, 1, 0, MARKER_HALF + 0.008, MARKER_HALF + 0.008, 0.12, BAND, BAND));
}

/** The trail's far bench, as the lot's: item `ITEM_FAR_BENCH`. */
export function farBench(m: MeshBuilder, seed: number, t: Turnout, lod: PadLod): void {
  const o = ITEM_FAR_BENCH * ITEM_STRIDE;
  const x = t.items[o + 2] as number;
  const z = t.items[o + 3] as number;
  const hx = t.items[o + 4] as number;
  const hz = t.items[o + 5] as number;
  const ux = t.items[o + 6] as number;
  const uz = t.items[o + 7] as number;
  const hu = (t.items[o + 8] as number) - 0.05;
  const e = hu - 0.15;
  const y0 = Math.min(elevationSampleAt(seed, x, z).h, elevationSampleAt(seed, x + ux * e, z + uz * e).h, elevationSampleAt(seed, x - ux * e, z - uz * e).h);
  benchAt(m, x, z, y0, ux, uz, hu, -hx * 0.2, -hz * 0.2, e * ux, e * uz, lod);
}

/** A kind's standing parts: a picnic ground's tables, a trail's marker and far bench. */
export function kindThings(m: MeshBuilder, seed: number, t: Turnout, lod: PadLod): void {
  if (t.kind === KIND_PICNIC) tables(m, t, lod);
  else if (t.kind === KIND_TRAIL) {
    markerPost(m, seed, t);
    farBench(m, seed, t, lod);
  }
}

/** Its flat parts into a surface (on the lot's plane) and the builder behind it: the picnic lawn, or the trail's path. */
export function kindFlat(surf: Surface, flat: MeshBuilder, seed: number, t: Turnout): void {
  if (t.kind === KIND_PICNIC) lawn(surf, t);
  else if (t.kind === KIND_TRAIL) pathInto(flat, seed, t);
}

