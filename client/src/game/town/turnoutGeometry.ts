/**
 * A valley's turnout drawn (`sim/valleyStops/` is where it is, what the car meets of it and what its ground is): one lot at a time, a pure function of the world's seed, the turnout's record and a level of detail, in
 * the pull-offs' two layers (`padGeometry.ts`): the flat one (the gravel) and the standing one (a bench, a bin and a sign post with its plate).
 *
 * - **The gravel** is the lot's trapezoid as the simulation grades it: 32 m on the road's edge (`VS_LEN`), `VS_DEPTH` out, each end cut back `VS_TAPER` over that depth. It is laid in strips 2 m wide along the road, each
 *   a convex polygon whose corners stand on the lot's plane (the road's grade at the corner's x, `turnoutPlaneAt`) plus the gravel's lift, in the pull-offs' look (the same gravel, tint, dirt and wear as `paveAll`): the lot is
 *   level across and the strip's corners meet its chord, so a strip is planar and the lot follows the grade line's curve to a millimetre. No ground is read: the engine's ground under the lot is the plane itself.
 * - **The things** stand where the simulation's items do (`items` of the record: position, and the heading toward the road), on the plane's height at their x. The bench and the bin are the pull-offs' (`benchAt`,
 *   `binAt`), under `withKnock`: the town's vertex stage lays them down with a car's blow, as it does the pull-offs', from the box the simulation holds (`turnoutTouching`, asked by `sim/car/knock.ts`). The sign is a post (a
 *   cylinder of 5 cm radius to 2.25 m, buried 30 cm) with a brown slab plate centred on it, 1.2 m wide across the road (`VS_SIGN_HV`, the knock box's half width), 12 cm thick along it: its two faces look along the road (the
 *   record's axis (ux, uz)), each with the border and the name in white capitals on two lines, each reading left to right from its own side, both sheeted as the pull-offs' plates are (`withRetro`: a third of the highway's
 *   share for the brown, all of it for the letters) so that it reads under a car's lamps. It stands outside the lot's upstream cut and more than a metre past the bed (`VS_SIGN_A`, `VS_SIGN_B`).
 * - **The plate's size.** The knock box is the plate's (1.2 m by 0.2 m about the post: the town's vertex stage turns what stands in it, grown by 15 cm), so the plate is always 1.2 m wide and the letters' pixel is the room over
 *   the longer line, to 2.6 cm at the most: 1.72 cm for the longest names (SALMONBERRY, HUCKLEBERRY: 11 letters), a letter 12.06 cm tall, and more for the rest.
 * - **The far level** (`lod` 1) is the gravel, a box for the bench, a short can and the post and a bare plate; the near level has the parts, the border and the letters.
 *
 * - **The other kinds** (`turnoutKinds.ts`): a picnic ground's three tables and mown apron, a river trail's foot path, marker post and far bench, in the same two layers.
 *
 * Faces of one kind stand 2 cm or more apart, as the pull-offs' do.
 */
import { sliceDue, type Slices } from "@csarkosh/engine/game/syncJobs";
import { VS_DEPTH, VS_LEN, VS_SIGN_HV, VS_TAPER } from "../../sim/town/valleyStopTuning.js";
import { ITEM_BENCH, ITEM_BIN, ITEM_SIGN, ITEM_STRIDE, LOT_ITEMS, turnoutPlaneAt, turnoutZ, type Turnout } from "../../sim/valleyStops/record.js";
import { withMat } from "./materials.js";
import { MeshBuilder, withKnock, withRetro, type MeshArrays } from "./meshBuilder.js";
import {
  CAMERA_SHEETING, PLATE_SHEETING, POST_GREY, SIGN, SIGN_BROWN, SIGN_WHITE, benchAt, binAt, shape,
  type PadLod, type Plane,
} from "./padGeometry.js";
import { GLYPH_H, textPixels, textRuns } from "./signFont.js";
import { Surface, type P2 } from "./surface.js";
import { GRAVEL } from "./palette.js";
import { TURNOUT_LIFT, kindFlat, kindThings } from "./turnoutKinds.js";
import { townGround } from "./townGeometry.js";
import type { TownGround } from "./townTypes.js";

export type TurnoutLod = PadLod;
export type { MeshArrays };

/** The strips of gravel are this wide along the road, metres (divides `VS_TAPER` and `VS_LEN`, so that every strip's corners are the lot's corners or on its edges). */
export const STRIP = 2;
/** The plate's width, which is its knock box's (`VS_SIGN_HV`, half of it), its margin to the letters and its slab's half thickness (over the post's 5 cm radius, so the post is inside it), metres. A letter's pixel is never wider than `PIXEL_MOST`. */
export const PLATE_WIDE = 2 * VS_SIGN_HV;
export const PLATE_MARGIN = 0.04;
export const PIXEL_MOST = 0.026;
const SLAB = 0.06;
/** The letters and the border stand this far off the slab's centre plane (2.3 cm off its faces: the faces of one kind stand 2 cm or more apart). */
const FACE = SLAB + 0.023;
/** The gap between the two lines of a name, in the letters' pixels. */
const LINE_GAP = 2;

/** How far out from the road's edge the lot reaches at `a` along it: the trapezoid's depth. */
export function lotDepthAt(a: number): number {
  const d = Math.min((VS_DEPTH * a) / VS_TAPER, (VS_DEPTH * (VS_LEN - a)) / VS_TAPER);
  return d < VS_DEPTH ? (d > 0 ? d : 0) : VS_DEPTH;
}

/** The strips of a turnout's gravel in the world (x, z): convex polygons, each from `a` to `a + STRIP` along the lot, from the road's edge to the lot's back (and its cut ends). */
export function lotStrips(t: Turnout): P2[][] {
  const out: P2[][] = [];
  const at = (a: number, b: number): P2 => [t.x0 + a, turnoutZ(t, a, b)];
  for (let a0 = 0; a0 + 1e-9 < VS_LEN; a0 += STRIP) {
    const a1 = a0 + STRIP;
    const b0 = lotDepthAt(a0);
    const b1 = lotDepthAt(a1);
    const poly: P2[] = [at(a0, 0), at(a1, 0)];
    poly.push(at(a1, b1));
    if (b1 > 0) poly.push(at(a0, b0));
    // A strip against an end's cut has no depth at its outer edge: a triangle, with no corner twice.
    if (b0 <= 0 && poly.length === 4) poly.pop();
    out.push(poly);
  }
  return out;
}

/** The letters of a name as lines: a name of two words on two lines (a sign's plate is narrow), any other on one. */
export function nameLines(name: string): string[] {
  const at = name.indexOf(" ");
  return at < 0 ? [name] : [name.slice(0, at), name.slice(at + 1)];
}

/** The plate's size for a name: the letters' pixel (the room over the longest line, to `PIXEL_MOST`), the plate's width (always `PLATE_WIDE`) and its height. The letters are `GLYPH_H` pixels tall: 12 cm and more for every name in the lists. */
export function plateSize(name: string): { pixel: number; w: number; h: number; lines: string[] } {
  const lines = nameLines(name);
  let longest = 1;
  for (const l of lines) longest = Math.max(longest, textPixels(l));
  const pixel = Math.min(PIXEL_MOST, (PLATE_WIDE - 2 * PLATE_MARGIN) / longest);
  const rows = lines.length * GLYPH_H + (lines.length - 1) * LINE_GAP;
  return { pixel, w: PLATE_WIDE, h: rows * pixel + 2 * PLATE_MARGIN, lines };
}

/** A line of white letters on the plate: `pixel` metres a pixel, its first row's top at `top` over the plate's middle, centred across. */
function letters(m: MeshBuilder, c: Plane, text: string, pixel: number, top: number, off: number): void {
  const width = textPixels(text) * pixel;
  for (const run of textRuns(text)) {
    const u0 = run.c0 * pixel - width / 2;
    const u1 = run.c1 * pixel - width / 2;
    const v0 = top - run.r0 * pixel;
    const v1 = top - run.r1 * pixel;
    shape(m, c, [[u0, v1], [u1, v1], [u1, v0], [u0, v0]], SIGN_WHITE, off);
  }
}

/** One face of the plate, as a viewer on its side reads it: the border and each line of the name in white, `FACE` off the slab's middle, `c` the plane looking toward that viewer. */
function lettered(m: MeshBuilder, c: Plane, w: number, h: number, pixel: number, lines: readonly string[]): void {
  withRetro(CAMERA_SHEETING, () => {
    // A thin white border, and each line of the name under the one before.
    const e = 0.012;
    const t = 0.01;
    const bar = (u0: number, v0: number, u1: number, v1: number): void => shape(m, c, [[u0, v0], [u1, v0], [u1, v1], [u0, v1]], SIGN_WHITE, FACE);
    const hw = w / 2 - e;
    const hh = h / 2 - e;
    bar(-hw, hh - t, hw, hh);
    bar(-hw, -hh, hw, -hh + t);
    bar(-hw, -hh + t, -hw + t, hh - t);
    bar(hw - t, -hh + t, hw, hh - t);
    let top = h / 2 - PLATE_MARGIN;
    for (const line of lines) {
      letters(m, c, line, pixel, top, FACE);
      top -= (GLYPH_H + LINE_GAP) * pixel;
    }
  });
}

/**
 * The sign: a post and a slab plate on it, its faces looking along the road (along (ux, uz), the record's axis): the plate is wide across the road and thin along it, so a driver of either direction reads a face (each lettered to
 * read left to right from its own side), both sheeted. All under `withKnock`.
 */
export function turnoutSign(m: MeshBuilder, x: number, z: number, y0: number, ux: number, uz: number, name: string, lod: TurnoutLod): void {
  const { pixel, w, h, lines } = plateSize(name);
  const cy = y0 + SIGN.centre;
  withKnock(() => {
    withMat("steel", () => m.cylinder(x, z, y0 - 0.3, SIGN.post, SIGN.top + 0.3, lod === 0 ? 6 : 4, POST_GREY, POST_GREY));
    withMat("painted", () => {
      // The slab: its long axis across the road ((-uz, ux)), half its width, half `SLAB` thick, `h` tall about the plate's middle; brown on every face, with a bottom.
      withRetro(PLATE_SHEETING, () => m.box(x, z, cy - h / 2, -uz, ux, w / 2, SLAB, h, SIGN_BROWN, SIGN_BROWN, true, SIGN_BROWN));
      if (lod === 0) {
        lettered(m, { x, y: cy, z, nx: ux, nz: uz }, w, h, pixel, lines);
        lettered(m, { x, y: cy, z, nx: -ux, nz: -uz }, w, h, pixel, lines);
      }
    });
  });
}

/** What stands on a turnout: its bench, bin and sign, where the record's items are, on the lot's plane. */
export function turnoutThings(m: MeshBuilder, t: Turnout, lod: TurnoutLod): void {
  for (let n = 0; n < LOT_ITEMS; n++) {
    const o = n * ITEM_STRIDE;
    const kind = t.items[o + 1] as number;
    const x = t.items[o + 2] as number;
    const z = t.items[o + 3] as number;
    const hx = t.items[o + 4] as number;
    const hz = t.items[o + 5] as number;
    const y0 = turnoutPlaneAt(t, x);
    if (kind === ITEM_BENCH) {
      const ux = t.items[o + 6] as number;
      const uz = t.items[o + 7] as number;
      // The pull-offs' bench: half a length less 5 cm, its back 20 cm away from the road (against the heading), its legs 15 cm in from the ends.
      const hu = (t.items[o + 8] as number) - 0.05;
      benchAt(m, x, z, y0, ux, uz, hu, -hx * 0.2, -hz * 0.2, (hu - 0.15) * ux, (hu - 0.15) * uz, lod);
    } else if (kind === ITEM_BIN) {
      binAt(m, x, z, y0, lod);
    } else if (kind === ITEM_SIGN) {
      turnoutSign(m, x, z, y0, t.items[o + 6] as number, t.items[o + 7] as number, t.name, lod);
    }
  }
}

/** One turnout's gravel and standing things at a level of detail, in slices. */
export function* turnoutSlices(seed: number, t: Turnout, lod: TurnoutLod): Slices<{ flat: MeshArrays | null; solid: MeshArrays | null }> {
  // The gravel, on the lot's plane: the town's ground with its height the plane's (the lot is level across and the engine's ground there is that plane), laid in the pull-offs' look.
  const flat = new MeshBuilder();
  const g: TownGround = { ...townGround(seed), heightAt: (x: number): number => turnoutPlaneAt(t, x) };
  const surf = new Surface(g, () => flat);
  // The pull-offs' look (`paveAll`'s gravel, tint, dirt and wear), at `TURNOUT_LIFT` over the plane: the drawn terrain stands up to 21.5 mm over it at the lot's edge.
  for (const poly of lotStrips(t)) surf.pave(poly, TURNOUT_LIFT, GRAVEL, { tint: [0.95, 0.9, 0.82], dirt: 0.3, wear: 0.12 });
  kindFlat(surf, flat, seed, t);
  if (sliceDue()) yield;
  const solid = new MeshBuilder();
  turnoutThings(solid, t, lod);
  kindThings(solid, seed, t, lod);
  if (sliceDue()) yield;
  return { flat: flat.vertices > 0 ? flat.take() : null, solid: solid.vertices > 0 ? solid.take() : null };
}

/** One turnout's arrays, built at once. */
export function turnoutArrays(seed: number, t: Turnout, lod: TurnoutLod): { flat: MeshArrays | null; solid: MeshArrays | null } {
  const it = turnoutSlices(seed, t, lod);
  for (;;) {
    const r = it.next();
    if (r.done === true) return r.value;
  }
}
