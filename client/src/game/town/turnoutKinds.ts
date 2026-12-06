/**
 * What the valleys' other kinds of stop draw beyond a turnout's lot, bench, bin and sign (`turnoutGeometry.ts`; `sim/valleyStops/record.ts` says where each is): a picnic ground's tables and its mown apron, and a river
 * trail's foot path, its marker post and its far bench.
 *
 * - **Tables** stand at the record's boxes (`tables`: x, z, long axis, half 1.2 along, 0.95 across) on the lot's plane at each leg, drawn after the park's (`parkGeometry.ts`): a top, a bench each side and two trestle legs,
 *   filling the box to 1 cm (top and benches 2.38 m long, benches' outer edges 1.88 m apart). They are walls to a car and nothing to a knock, so they stand outside `withKnock`. The far level is the top and the two
 *   benches, three boxes.
 * - **The apron** is the rectangle the simulation grades level with the lot (`apron`: four world corners), laid as the park's lawn is (the moss layer tinted green, `LAWN`) in strips of about 2 m along the road, each
 *   corner on the lot's plane at its x (the ground there is that plane) at the gravel's lift.
 * - **The path** is a strip of the forest's look (`forest/pathGeometry.ts`: the mud layer, a third darker, at the pads' gravel lift, the ground sampled at each edge, a ragged half width, tapering to nothing over the last 3 m) but
 *   wider, 0.6 m (half 0.26 to 0.34), as a made trail from a car park is: `pathArrays` takes a forest route piece and its width is its own, so the strip is written here. The heights are the ground's, `elevationSampleAt`, the
 *   engine's final ground (the lot's blend included) as the forest's and the town's are.
 * - **The marker** is a timber post 1.1 m over the ground (buried 0.2 m) with a painted band near its top, in the forest's survey-tape orange (`markerGeometry.ts` draws tape on a trunk, which a post has none to take). Not solid, not knockable.
 * - **The far bench** is the pull-offs' bench (`benchAt`) under `withKnock`, on the natural ground at its own place (its lowest of middle and ends, so that no leg floats).
 */
import { elevationSampleAt } from "@csarkosh/engine/sim/terrain";
import { ITEM_FAR_BENCH, ITEM_STRIDE, KIND_PICNIC, KIND_TRAIL, TABLE_STRIDE, turnoutPlaneAt, type Turnout } from "../../sim/valleyStops/record.js";
import { RANK, type Over } from "./groundSurfaces.js";
import { withMat } from "./materials.js";
import { MeshBuilder, hash01, scaled, type Rgb, type Vec3 } from "./meshBuilder.js";
import { GRAVEL_LIFT, benchAt, type PadLod } from "./padGeometry.js";
import { BOARDS, LAWN } from "./parkGeometry.js";
import type { Surface, P2 } from "./surface.js";

/** The table's half sizes: along and across its box (the simulation's 1.2 and 0.95), less a centimetre. */
export const TABLE_HALF_ALONG = 1.19;
export const TABLE_HALF_ACROSS = 0.94;
const TOP_HALF = 0.4;
const BENCH_HALF = 0.15;
const BENCH_AT = TABLE_HALF_ACROSS - BENCH_HALF;
const LEG_AT = 0.85;
const LEG_HALF = 0.86;

/** The apron's strips are about this wide along the road, metres. */
export const APRON_STRIP = 2;

/** One picnic table: where `t.tables` has it, at a level of detail. */
export function tableAt(m: MeshBuilder, t: Turnout, n: number, lod: PadLod): void {
  const o = n * TABLE_STRIDE;
  const x = t.tables[o] as number;
  const z = t.tables[o + 1] as number;
  const ux = t.tables[o + 2] as number;
  const uz = t.tables[o + 3] as number;
  const ax = -uz;
  const az = ux;
  const y0 = turnoutPlaneAt(t, x);
  const c = scaled(BOARDS, 0.85 + 0.3 * hash01(((t.k + 1024) * 128 + t.c) * 8 + n, 7));
  const top = scaled(c, 1.1);
  withMat("wood", () => {
    m.box(x, z, y0 + 0.72, ux, uz, TABLE_HALF_ALONG, TOP_HALF, 0.05, c, top);
    for (const side of [-1, 1]) m.box(x + ax * side * BENCH_AT, z + az * side * BENCH_AT, y0 + 0.43, ux, uz, TABLE_HALF_ALONG, BENCH_HALF, 0.05, c, top);
    if (lod === 1) return;
    // Two trestle legs across the table, each standing on the plane at its own x.
    for (const end of [-1, 1]) {
      const lx = x + ux * end * LEG_AT;
      const lz = z + uz * end * LEG_AT;
      const base = turnoutPlaneAt(t, lx);
      m.box(lx, lz, base, ax, az, LEG_HALF, 0.04, y0 + 0.72 - base, scaled(c, 0.8), scaled(c, 0.8));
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
  for (const strip of apronStrips(t)) surf.flat(strip, GRAVEL_LIFT, LAWN, over);
}

/** The trail's half width runs from `PATH_HALF` to `PATH_HALF + PATH_SPAN` (a made trail, 0.6 m across), tapering to nothing over the last `PATH_TAPER` m. */
export const PATH_HALF = 0.26;
export const PATH_SPAN = 0.08;
export const PATH_TAPER = 3;
const EARTH: Rgb = [0.62 * 0.67, 0.55 * 0.67, 0.42 * 0.67];

/** The trail's path laid into `b` (the flat layer): two vertices a node, at the ground's height at each edge plus the gravel's lift. */
export function pathInto(b: MeshBuilder, seed: number, t: Turnout): void {
  const n = t.pathN;
  if (n < 2) return;
  const px = t.px;
  const pz = t.pz;
  const s = new Float64Array(n);
  for (let k = 1; k < n; k++) s[k] = (s[k - 1] as number) + Math.hypot((px[k] as number) - (px[k - 1] as number), (pz[k] as number) - (pz[k - 1] as number));
  const total = s[n - 1] as number;
  const rows: Vec3[][] = [];
  const insides: Vec3[] = [];
  const half: number[] = [];
  const colours: Rgb[] = [];
  const id = ((t.k + 1024) * 128 + t.c) * 1024;
  for (let k = 0; k < n; k++) {
    const a = Math.max(0, k - 1);
    const c = Math.min(n - 1, k + 1);
    let tx = (px[c] as number) - (px[a] as number);
    let tz = (pz[c] as number) - (pz[a] as number);
    const tl = Math.hypot(tx, tz) || 1;
    tx /= tl;
    tz /= tl;
    const nx = -tz;
    const nz = tx;
    const taper = Math.min(1, ((total - (s[k] as number)) / PATH_TAPER));
    const w = (PATH_HALF + PATH_SPAN * hash01(id + k, 1)) * taper;
    const x = px[k] as number;
    const z = pz[k] as number;
    const lh = elevationSampleAt(seed, x + nx * w, z + nz * w).h + GRAVEL_LIFT;
    const rh = elevationSampleAt(seed, x - nx * w, z - nz * w).h + GRAVEL_LIFT;
    rows.push([[x + nx * w, lh, z + nz * w], [x - nx * w, rh, z - nz * w]]);
    insides.push([x, Math.min(lh, rh) - 20, z]);
    half.push(w);
    const v = 0.88 + 0.24 * hash01(id + k, 2);
    colours.push([EARTH[0] * v, EARTH[1] * v, EARTH[2] * v]);
  }
  b.grid(rows, insides, {
    colour: (i: number) => colours[i] as Rgb,
    layer: "mud",
    uv: (i: number, j: number) => [s[i] as number, j === 0 ? 0 : 2 * (half[i] as number)],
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

