/**
 * What a valley village's side street has at its two ends, drawn (the street itself is `streetInto` in `villageGeometry.ts`; where it lies is `sideStreet` in `sim/villages/record.ts`). Everything here is the screen's: none of it is in
 * the simulation, no version moves for it, and nothing in it is solid.
 *
 * - **The street-name sign** stands at the street's mouth, at the corner away from the mouth lamp: a post with a green blade on it, about a metre and a half long and a third of a metre tall, lettered in white capitals 21 to 22 cm tall on both faces. The blade
 *   lies along the street, so its faces look along the valley road and a driver coming from either way reads it from 40 m. The name is one of `STREET_NAMES`, chosen by the village's hash, never the village's own word. The post is outside the
 *   road's bed, the street's gravel and its flare, and clear of every building's apron, strip and path and of every lamp and end sign (`streetSignSpot` tries a few corners and takes the first that clears them all by `SIGN_CLEAR`). Not solid,
 *   not knocked, like the junction sign.
 * - **The worn edge** of the turnaround: a band of thinner gravel (bare earth) 0.6 to 1.4 m wide round the turnaround's gravel, its outer edge jittered by a hash so that it is not a line, laid 4 mm under the gravel's lift and a rank under it (so it
 *   lies behind the gravel's edge, which it runs 0.15 m under) and a tapering wedge along each side of the street leading into it. The near level only.
 * - **Three low posts** across the far end of the road, weathered timber 0.5 to 0.7 m tall, standing in the band. The near level only. Not solid (a car drives through them: the simulation's rectangles are the street's).
 */
import { elevationSampleAt } from "@csarkosh/engine/sim/terrain";
import {
  ITEM_STREET_MOUTH, ITEM_STRIDE, PARK_STRIDE, RECT_BUILDING, RECT_PARKING, RECT_PATH, RECT_STRIDE, villageHash, type Village,
} from "../../sim/villages/record.js";
import { VG_APRON, VG_STREET_FLARE, VG_STREET_TURN_HU, VG_STREET_TURN_HV, VG_STREET_W } from "../../sim/town/villageTuning.js";
import { RANK, type Over } from "./groundSurfaces.js";
import { withMat } from "./materials.js";
import { withRetro, type MeshBuilder, type Rgb } from "./meshBuilder.js";
import { CAMERA_SHEETING, PLATE_SHEETING, POST_GREY, shape, type Plane } from "./padGeometry.js";
import { SIGN_GREEN, SIGN_WHITE, TIMBER_WEATHERED } from "./palette.js";
import { GLYPH_H, textPixels, textRuns } from "./signFont.js";
import type { Surface, P2 } from "./surface.js";

/** The names a village's side street takes: plain rural ones, nine letters at most so that the blade stays about a metre. */
export const STREET_NAMES: readonly string[] = [
  "MILL RD", "CHURCH LN", "SCHOOL RD", "CEDAR LN", "QUARRY RD", "CREEK LN", "DEPOT RD", "MAPLE LN", "FERN LN", "ALDER RD", "HILL RD", "BARN RD", "RIVER LN", "LOGGER RD", "HOLLY LN", "PINE RD",
] as const;

/** The salts of the drawing's own hashes (the simulation's streams are untouched). */
export const SIGN_SALT = 0x5ec7a11d;
export const FEATHER_SALT = 0x3f1d9a6b;

/** The blade: letters at most 0.032 m a pixel (22.4 cm tall), at least 0.0298 (20.9 cm), to be read from the road; the blade's length at most 1.7 m; the margin of the blade round its letters; its half thickness; its bottom over the ground. */
export const SIGN_PIXEL_MAX = 0.032;
export const SIGN_LONG_MAX = 1.7;
export const BLADE_MARGIN = 0.05;
export const BLADE_SLAB = 0.03;
export const BLADE_FACE = BLADE_SLAB + 0.014;
export const BLADE_BOTTOM = 2.1;
export const POST_R = 0.04;
/** How far under the ground the post is buried. */
export const POST_BURY = 0.35;
/** The post stands this far (m) from everything it has to clear: a building's apron, a strip, a path, a lamp, an end sign. */
export const SIGN_CLEAR = 1.5;
/** The corners tried, as (s along the street from the mouth, w beyond the flare's end: the street's half width plus the flare plus this). */
const SPOTS: readonly (readonly [number, number])[] = [[2.6, 0.9], [2.6, 1.6], [3.8, 0.9], [3.8, 1.6], [2.6, 2.4], [3.8, 2.4], [5, 1.6], [5, 2.4]];
/** The nearest the post may stand to the street's gravel (the flare's edge, m). */
export const SIGN_OFF_GRAVEL = 0.8;

/** The word of the village's name: any of its words (a name's words are the hash's choices: `FAIRVIEW CROSSING`). */
function nameWords(v: Village): string[] {
  return v.name.split(" ");
}

/** The street's name: the village's hash picks from `STREET_NAMES`, taking the next while the first word of the name is a word of the village's name (or begins one: MILL and MILLS). */
export function streetSignName(v: Village): string {
  const words = nameWords(v);
  const start = villageHash(v.seed, v.k, SIGN_SALT, 0) % STREET_NAMES.length;
  for (let i = 0; i < STREET_NAMES.length; i++) {
    const name = STREET_NAMES[(start + i) % STREET_NAMES.length] as string;
    const first = name.slice(0, name.indexOf(" "));
    if (!words.some((w) => w.startsWith(first) || first.startsWith(w))) return name;
  }
  return STREET_NAMES[start] as string;
}

/** The gap from a point to an oriented rectangle (0 inside). */
function rectGap(cx: number, cz: number, ux: number, uz: number, hu: number, hv: number, x: number, z: number): number {
  const du = Math.max(0, Math.abs((x - cx) * ux + (z - cz) * uz) - hu);
  const dv = Math.max(0, Math.abs((x - cx) * uz - (z - cz) * ux) - hv);
  return Math.sqrt(du * du + dv * dv);
}

/** The room a point has: its least gap to every building's apron, strip and path, to every lamp and end sign, and to the street's gravel (the flare and the street, less `SIGN_OFF_GRAVEL` over `SIGN_CLEAR`). */
export function signRoom(v: Village, x: number, z: number): number {
  let room = Infinity;
  for (let i = 0; i < v.rectCount; i++) {
    const o = i * RECT_STRIDE;
    const kind = v.rects[o + 6] as number;
    if (kind !== RECT_BUILDING && kind !== RECT_PARKING && kind !== RECT_PATH) continue;
    const gap = rectGap(v.rects[o] as number, v.rects[o + 1] as number, v.rects[o + 2] as number, v.rects[o + 3] as number, v.rects[o + 4] as number, v.rects[o + 5] as number, x, z);
    room = Math.min(room, gap - (kind === RECT_BUILDING ? VG_APRON : kind === RECT_PATH ? 0.6 : 0));
  }
  for (let p = 0; p < v.parkingCount; p++) {
    const o = p * PARK_STRIDE;
    room = Math.min(room, rectGap(v.parking[o + 1] as number, v.parking[o + 2] as number, v.parking[o + 3] as number, v.parking[o + 4] as number, v.parking[o + 5] as number, v.parking[o + 6] as number, x, z));
  }
  for (let n = 0; n < v.itemCount; n++) {
    const o = n * ITEM_STRIDE;
    const dx = x - (v.items[o + 2] as number);
    const dz = z - (v.items[o + 3] as number);
    room = Math.min(room, Math.sqrt(dx * dx + dz * dz) - SIGN_CLEAR);
  }
  return room;
}

/** Where the street-name sign stands (`x`, `z`), the street's axis there (`ux`, `uz`: the blade lies along it) and the post's `s` and `w` in the street's frame. Null where the village has no street. */
export type SignSpot = { x: number; z: number; ux: number; uz: number; s: number; w: number };

/**
 * The first of `SPOTS` (the corner of the mouth away from the mouth lamp, nearer first) whose room is at least 0.3 m (apron, strip, path and lamp clearances as `signRoom`), the best of them when none is. The post is outside the road's bed (s at least
 * 2.6), and past the flare's end by at least `SIGN_OFF_GRAVEL` (the street's half width plus the flare plus 0.9 m across).
 */
export function streetSignSpot(v: Village): SignSpot | null {
  if (!v.street) return null;
  const g = v.streetGeo;
  const mx = g[1] as number;
  const mz = g[2] as number;
  const ux = g[3] as number;
  const uz = g[4] as number;
  const tx = g[5] as number;
  const tz = g[6] as number;
  // The mouth lamp stands on the +t side of the street; the sign takes the other.
  let side = -1;
  for (let n = 0; n < v.itemCount; n++) {
    if (v.items[n * ITEM_STRIDE + 1] !== ITEM_STREET_MOUTH) continue;
    const w = ((v.items[n * ITEM_STRIDE + 2] as number) - mx) * tx + ((v.items[n * ITEM_STRIDE + 3] as number) - mz) * tz;
    side = w > 0 ? -1 : 1;
  }
  let best: SignSpot | null = null;
  let bestRoom = -Infinity;
  for (const [s, off] of SPOTS) {
    const w = side * (VG_STREET_W / 2 + VG_STREET_FLARE + off);
    const x = mx + ux * s + tx * w;
    const z = mz + uz * s + tz * w;
    const room = signRoom(v, x, z);
    if (room > bestRoom) {
      bestRoom = room;
      best = { x, z, ux, uz, s, w };
    }
    if (room >= 0.3) return { x, z, ux, uz, s, w };
  }
  return best;
}

/** The letters of a line on a blade face: `pixel` metres a pixel, centred across the plane, rows from `top` down. */
function bladeLetters(m: MeshBuilder, c: Plane, text: string, pixel: number, off: number): void {
  const width = textPixels(text) * pixel;
  const top = (GLYPH_H * pixel) / 2;
  for (const run of textRuns(text)) {
    const u0 = run.c0 * pixel - width / 2;
    const u1 = run.c1 * pixel - width / 2;
    shape(m, c, [[u0, top - run.r1 * pixel], [u1, top - run.r1 * pixel], [u1, top - run.r0 * pixel], [u0, top - run.r0 * pixel]], SIGN_WHITE, off);
  }
}

/** The blade's size for a name: its letters' pixel, its length and its height. */
export function bladeSizeOf(name: string): { pixel: number; length: number; height: number } {
  const pixels = textPixels(name);
  const pixel = Math.min(SIGN_PIXEL_MAX, (SIGN_LONG_MAX - 2 * BLADE_MARGIN) / pixels);
  return { pixel, length: pixels * pixel + 2 * BLADE_MARGIN, height: GLYPH_H * pixel + 2 * BLADE_MARGIN };
}

/** The ground the post stands on. */
function groundAt(seed: number, x: number, z: number): number {
  return elevationSampleAt(seed, x, z).h;
}

/** The street-name sign: a post and a blade lying along the street, its two faces looking along the valley road, lettered on the near level. Not solid. */
export function streetSign(m: MeshBuilder, seed: number, v: Village, lod: 0 | 1): void {
  const spot = streetSignSpot(v);
  if (spot === null) return;
  const name = streetSignName(v);
  const { pixel, length, height } = bladeSizeOf(name);
  const y0 = groundAt(seed, spot.x, spot.z);
  const bottom = y0 + BLADE_BOTTOM;
  const cy = bottom + height / 2;
  // The faces look across the street's axis: along the valley road. The reader's right of a face is (-nz, nx).
  const fx = -spot.uz;
  const fz = spot.ux;
  withMat("steel", () => m.cylinder(spot.x, spot.z, y0 - POST_BURY, POST_R, bottom + 0.012 - (y0 - POST_BURY), lod === 0 ? 6 : 4, POST_GREY, POST_GREY));
  withMat("painted", () => {
    withRetro(PLATE_SHEETING, () => m.box(spot.x, spot.z, bottom, spot.ux, spot.uz, length / 2, BLADE_SLAB, height, SIGN_GREEN, SIGN_GREEN, true, SIGN_GREEN));
    if (lod === 0) {
      withRetro(CAMERA_SHEETING, () => {
        bladeLetters(m, { x: spot.x, y: cy, z: spot.z, nx: fx, nz: fz }, name, pixel, BLADE_FACE);
        bladeLetters(m, { x: spot.x, y: cy, z: spot.z, nx: -fx, nz: -fz }, name, pixel, BLADE_FACE);
      });
    }
  });
}

/** The worn band: its width's range (m), how far it runs under the gravel's edge (m), its lift under the gravel's and the length of the wedge along each side of the street (m). */
export const FEATHER_MIN = 0.6;
export const FEATHER_MAX = 1.4;
export const FEATHER_UNDER = 0.15;
export const FEATHER_LOWER = 0.004;
export const FEATHER_WEDGE = 3;
/** The turnaround's corners are cut this much (the same as `TURN_CHAMFER` in `villageGeometry.ts`, which draws the gravel's outline). */
const CHAMFER = 2.5;

/** The look of the band: bare earth with thin gravel, a rank under the gravel. */
const FEATHER_COLOUR: Rgb = [0.3, 0.27, 0.22];
const FEATHER_OVER: Over = { layer: "mud", tint: [1, 0.95, 0.88], wear: 0.3, dirt: 0.5, rank: RANK.under };

/**
 * The worn band round a village's turnaround (`v.streetGeo`): the gravel's outline in (s along the street, w across), each of its edges cut in two, and at each point a width of 0.6 to 1.4 m from a hash, outward along the average of the
 * edges' normals (along the street's side where the outline meets it). Laid at `STRIP_LIFT` less 4 mm in the gravel's own look in bare earth, a rank under it, from 0.15 m inside the gravel's edge. `lift` is the gravel's.
 */
export function featherInto(surf: Surface, v: Village, lift: number): void {
  if (!v.street) return;
  const g = v.streetGeo;
  const ux = g[3] as number;
  const uz = g[4] as number;
  const vx = uz;
  const vz = -ux;
  const len = g[7] as number;
  const at = (s: number, t: number): P2 => [(g[1] as number) + ux * s + vx * t, (g[2] as number) + uz * s + vz * t];
  const half = VG_STREET_W / 2;
  const wide = VG_STREET_TURN_HV;
  const s0 = len - VG_STREET_TURN_HU;
  const s3 = len + VG_STREET_TURN_HU;
  // The outline's corners, counterclockwise in (s, w): the street's side at -w, the far end, the street's side at +w.
  const corners: [number, number][] = [[s0, -half], [s0 + CHAMFER, -wide], [s3 - CHAMFER, -wide], [s3, -half], [s3, half], [s3 - CHAMFER, wide], [s0 + CHAMFER, wide], [s0, half]];
  // Cut each edge in two; the points and the outward normal of each (the edge's, unit: (dw, -ds)).
  const pts: [number, number][] = [];
  const nrm: [number, number][] = [];
  const edgeNormal = (a: [number, number], b: [number, number]): [number, number] => {
    const ds = b[0] - a[0];
    const dw = b[1] - a[1];
    const l = Math.sqrt(ds * ds + dw * dw);
    return [dw / l, -ds / l];
  };
  const last = corners.length - 1;
  for (let i = 0; i < last; i++) {
    const a = corners[i] as [number, number];
    const b = corners[i + 1] as [number, number];
    pts.push(a, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]);
  }
  pts.push(corners[last] as [number, number]);
  // Normals: a point on a corner takes the sum of its two edges' normals, the street's sides' ends the way across.
  const edgeAt = (i: number): [number, number] => edgeNormal(corners[i] as [number, number], corners[i + 1] as [number, number]);
  for (let p = 0; p < pts.length; p++) {
    if (p === 0) nrm.push([0, -1]);
    else if (p === pts.length - 1) nrm.push([0, 1]);
    else if (p % 2 === 1) nrm.push(edgeAt((p - 1) / 2));
    else {
      const a = edgeAt(p / 2 - 1);
      const b = edgeAt(p / 2);
      const sx = a[0] + b[0];
      const sw = a[1] + b[1];
      const l = Math.sqrt(sx * sx + sw * sw);
      nrm.push([sx / l, sw / l]);
    }
  }
  const lifted = lift - FEATHER_LOWER;
  const r = (n: number): number => villageHash(v.seed, v.k, FEATHER_SALT, n) / 4294967296;
  // The width at a point; the ends, where the band meets the street's side, take the narrowest.
  const width = (p: number): number => (p === 0 || p === pts.length - 1 ? FEATHER_MIN : FEATHER_MIN + (FEATHER_MAX - FEATHER_MIN) * r(p));
  const inner = (p: number): P2 => at((pts[p] as [number, number])[0] - (nrm[p] as [number, number])[0] * FEATHER_UNDER, (pts[p] as [number, number])[1] - (nrm[p] as [number, number])[1] * FEATHER_UNDER);
  const outer = (p: number): P2 => at((pts[p] as [number, number])[0] + (nrm[p] as [number, number])[0] * width(p), (pts[p] as [number, number])[1] + (nrm[p] as [number, number])[1] * width(p));
  for (let p = 0; p + 1 < pts.length; p++) surf.pave([inner(p), inner(p + 1), outer(p + 1), outer(p)], lifted, FEATHER_COLOUR, FEATHER_OVER);
  // A wedge along each side of the street, from nothing to the band's width where the turnaround begins.
  surf.pave([at(s0 - FEATHER_WEDGE, -half + FEATHER_UNDER), at(s0, -half + FEATHER_UNDER), outer(0)], lifted, FEATHER_COLOUR, FEATHER_OVER);
  surf.pave([at(s0, half - FEATHER_UNDER), at(s0 - FEATHER_WEDGE, half - FEATHER_UNDER), outer(pts.length - 1)], lifted, FEATHER_COLOUR, FEATHER_OVER);
}

/** The posts across the far end: how many, how far past the gravel's end, how far apart across, their radius, height range and how deep they are buried. */
export const END_POSTS = 3;
export const END_POST_PAST = 0.4;
export const END_POST_GAP = 2.4;
export const END_POST_R = 0.1;
export const END_POST_H = 0.5;
export const END_POST_HD = 0.2;
export const END_POST_BURY = 0.25;

/** Where each post across the road's far end stands (x, z). */
export function endPostSpots(v: Village): [number, number][] {
  if (!v.street) return [];
  const g = v.streetGeo;
  const ux = g[3] as number;
  const uz = g[4] as number;
  const s = (g[7] as number) + VG_STREET_TURN_HU + END_POST_PAST;
  const out: [number, number][] = [];
  for (let i = 0; i < END_POSTS; i++) {
    const t = (i - (END_POSTS - 1) / 2) * END_POST_GAP;
    out.push([(g[1] as number) + ux * s + uz * t, (g[2] as number) + uz * s - ux * t]);
  }
  return out;
}

/** The three low posts across the far end of the street, near level only. Not solid. */
export function endPosts(m: MeshBuilder, seed: number, v: Village): void {
  endPostSpots(v).forEach(([x, z], i) => {
    const h = END_POST_H + END_POST_HD * (villageHash(v.seed, v.k, FEATHER_SALT, 100 + i) / 4294967296);
    const y0 = groundAt(seed, x, z);
    withMat("painted", () => m.cylinder(x, z, y0 - END_POST_BURY, END_POST_R, h + END_POST_BURY, 6, TIMBER_WEATHERED, TIMBER_WEATHERED));
  });
}
