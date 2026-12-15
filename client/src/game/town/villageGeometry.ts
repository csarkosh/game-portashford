/**
 * A valley village's ground and furniture drawn (`sim/villages/record.ts` is where each thing stands; `villageBuildings.ts` draws the buildings): a pure function of the world's seed, the village and a level of detail, in the
 * pull-offs' two layers (`padGeometry.ts`), as a turnout's is (`turnoutGeometry.ts`).
 *
 * - **The gravel** of each parking strip (`parking`: the gravel in front of the store, the cafe and the bar) is its rectangle in the record's four corners, laid in strips 2 m along the road, every corner on the village's plane
 *   (`villagePlaneAt`: the road's grade at x, level across: the ground the simulation grades under a strip) plus `TURNOUT_LIFT`, in the turnouts' look (their gravel, tint, dirt and wear). The drawn terrain stands up to 21.5 mm over a graded
 *   plane at the edge of the grading (measured at a turnout, `turnoutKinds.ts`), so nothing flat is laid under 3 cm.
 * - **The paths** run from each building's door to the edge of the road's bed, on the plane, at `PATH_LIFT` (4.5 cm: over the gravel's lift, in the next rank): the simulation grades a 1.2 m strip from the middle of the front
 *   wall straight out (`paths`), so the part of the path past the first metre is the sim's, 0.9 m wide; a door that is off the middle of the front (the town's builders put it where the plan's bay has it) is joined to that strip by a walk along
 *   the wall, inside the 3 m the simulation grades round a building. A shop's path ends at its parking's edge.
 * - **No lawn.** A house has no front yard laid: the ground round it is the place's grass (a laid lawn read as a hard dark rectangle against it), so the flat layer holds the gravel and the paths only.
 * - **The end signs** are the turnouts' sign made larger: a post and a plate 1.4 m across (the simulation's box is 1.2 m across and the town's vertex stage turns what stands within 15 cm more), the village's name on two lines in
 *   white capitals 16 cm tall and more, on both faces, which look along the road: all under `withKnock`, centred on the item's box, on the engine's ground at the item (the turnouts' signs are on their lot's plane; a village sign stands 2 m past
 *   the bed, where the ground is the road's embankment).
 * - **The lamps** are a pole with a shaded lamp, 5.6 m tall, round their item (a pole 12 cm thick, the shade within the 25 cm the vertex stage turns), under `withKnock`, a sodium lens under the shade lit at night by the same night
 *   code as the lamp the lamp list holds (`villageLamps.ts`).
 * - **The side street's ends** (`villageRoadside.ts`): at the mouth a street-name sign, a post with a green blade lying along the street so that its faces look along the valley road, lettered both sides in white capitals 21 to 22 cm tall, standing at the corner away from the mouth lamp,
 *   outside the road's bed and the gravel and clear of every apron, strip, lamp and sign (not solid); at the turnaround a worn band of thin gravel and bare earth 0.6 to 1.4 m wide round the gravel's edge, its outer edge jittered by a hash, laid 4 mm under the gravel and a rank
 *   under it, and three low timber posts across the far end (the band and the posts on the near level only; not solid).
 * - **The junction sign** is a guide sign beside the valley road 45 m past its start (past the bridge and the join's deck), on the driver's right, each post buried 0.3 m in the ground under it: a green plate on two posts, the village's name over its distance ("6.5 KM", or in miles for a player whose units are miles: `game/units.ts`), in white capitals 20 cm
 *   tall and more, facing the traffic that goes inland, with a plain back. Not solid, not knocked.
 */
import { elevationSampleAt } from "@csarkosh/engine/sim/terrain";
import { sliceDue, type Slices } from "@csarkosh/engine/game/syncJobs";
import {
  B_HV, B_KIND, B_NX, B_NZ, B_UX, B_UZ, B_X, B_Z, BUILDING_STRIDE, ITEM_LAMP0, ITEM_SIGN_HIGH, ITEM_SIGN_LOW, ITEM_STRIDE, KIND_STORE, KIND_CAFE, KIND_BAR,
  PARK_STRIDE, PATH_STRIDE, SITE_HIGHWAY, villagePlaneAt, type Village,
} from "../../sim/villages/record.js";
import { VG_PARK, VG_PATH_W, VG_STREET_FLARE, VG_STREET_FLARE_L, VG_STREET_TURN_HU, VG_STREET_TURN_HV, VG_STREET_W } from "../../sim/town/villageTuning.js";
import { nightCode } from "./hours.js";
import { RANK, type Over } from "./groundSurfaces.js";
import { hoursNightCode } from "./fixtures.js";
import { withMat } from "./materials.js";
import { MeshBuilder, withKnock, withRetro, type MeshArrays, type Rgb } from "./meshBuilder.js";
import { CAMERA_SHEETING, PLATE_SHEETING, POST_GREY, SIGN_BROWN, corner, shape, villageBeachInto, wave, type Plane } from "./padGeometry.js";
import { GRAVEL, SIGN_GREEN, SIGN_WHITE } from "./palette.js";
import { LAMP_COLOUR, LENS_GLOW } from "./props/lamps.js";
import { GLYPH_H, textPixels, textRuns, type TextRun } from "./signFont.js";
import { Surface, type P2 } from "./surface.js";
import { TURNOUT_LIFT } from "./turnoutKinds.js";
import { laneInto } from "./villageHighway.js";
import { endPosts, featherInto, streetSign } from "./villageRoadside.js";
import { buildingInto, doorOffsetOf, planeGround, villageFar, type VillageLevel } from "./villageBuildings.js";

/** What a village's flat layers lie at over the plane: the gravel at the turnouts' 3 cm, a path 1.5 cm over them (a rank of its own). */
export const STRIP_LIFT = TURNOUT_LIFT;
export const PATH_LIFT = TURNOUT_LIFT + 0.015;

/** Parking strips are laid in strips this wide along the road, metres. */
export const STRIP = 2;
/** The path's width in the sim's strip stretch: less than the sim's grading (`VG_PATH_W`, 1.2 m), so the edge stands inside the grading. */
export const PATH_WIDE = 0.9;
const PATH_COLOUR: Rgb = [0.4, 0.34, 0.26];

/** The end sign's plate: 1.4 m across the road (the vertex stage turns what stands within 15 cm of the 1.2 m box's 0.6 half), the margin to the letters, the slab's half thickness and the letters' offset off its middle. */
export const SIGN_WIDE = 1.4;
export const SIGN_MARGIN = 0.04;
export const SIGN_SLAB = 0.06;
export const SIGN_FACE = SIGN_SLAB + 0.023;
export const SIGN_POST = 0.05;
/** The letters' pixel is at most this (a pixel is a seventh of a letter's height), metres. */
export const SIGN_PIXEL_MOST = 0.03;
const SIGN_LINE_GAP = 2;
/** The plate's bottom over the ground, and the post's height. */
export const SIGN_BOTTOM = 1.9;
export const SIGN_TOP = 2.65;

/** The lamp's pole: a 6 cm radius shaft 5.6 m tall, a shade (a cone 22 cm wide at its mouth) on it, the lens under the shade. */
export const LAMP_POLE = 0.06;
export const LAMP_HEIGHT = 5.6;
export const LAMP_SHADE_R = 0.22;
export const LAMP_SHADE_H = 0.22;
/** The lens' height over the ground (a lamp's lens is 1 cm under the shade's mouth): the lamp list's lamp hangs here. */
export const LAMP_LENS_Y = LAMP_HEIGHT - LAMP_SHADE_H - 0.01;
const POLE_COLOUR: Rgb = [0.3, 0.3, 0.29];
const SHADE_COLOUR: Rgb = [0.16, 0.2, 0.18];

/** The junction sign's plate: 3.2 m wide, the margin to the letters, the posts' span, its bottom over the ground and the plate's thickness. */
export const JUNCTION_WIDE = 3.2;
export const JUNCTION_MARGIN = 0.18;
export const JUNCTION_BOTTOM = 2.1;
export const JUNCTION_PIXEL_MOST = 0.032;

/** The letters' pixel for the lines on a plate `wide` across with margin `margin`, at most `most`. */
export function pixelFor(lines: readonly string[], wide: number, margin: number, most: number): number {
  let longest = 1;
  for (const l of lines) longest = Math.max(longest, textPixels(l));
  return Math.min(most, (wide - 2 * margin) / longest);
}

/** The lines of a name: its two words each on a line (a name of one word has one line). */
export function nameLines(name: string): string[] {
  const at = name.indexOf(" ");
  return at < 0 ? [name] : [name.slice(0, at), name.slice(at + 1)];
}

/** The height of a plate for `n` lines at `pixel` metres a pixel. */
function plateHeight(n: number, pixel: number, margin: number): number {
  return (n * GLYPH_H + (n - 1) * SIGN_LINE_GAP) * pixel + 2 * margin;
}

/** The end sign's plate: its size and the letters' (a letter is `GLYPH_H` pixels tall). */
export function endSignSize(name: string): { pixel: number; w: number; h: number; lines: string[]; letter: number } {
  const lines = nameLines(name);
  const pixel = pixelFor(lines, SIGN_WIDE, SIGN_MARGIN, SIGN_PIXEL_MOST);
  return { pixel, w: SIGN_WIDE, h: plateHeight(lines.length, pixel, SIGN_MARGIN), lines, letter: pixel * GLYPH_H };
}

/** The unit the junction sign's distance is lettered in: kilometres for a metric player, miles for one whose roads are posted in miles. */
export type DistanceUnit = "km" | "mi";

/** The distance the junction sign reads, as text: `6.5 KM`, or in miles to a tenth (`4.0 MI`). */
export function junctionDistance(v: Village, unit: DistanceUnit): string {
  const tenthsKm = v.junctionKm * 10 + v.junctionTenth;
  if (unit === "km") return `${Math.floor(tenthsKm / 10)}.${tenthsKm % 10} KM`;
  const tenthsMi = Math.round(tenthsKm * 0.621371);
  return `${Math.floor(tenthsMi / 10)}.${tenthsMi % 10} MI`;
}

/** The junction sign's lines: the name over the distance. */
export function junctionLines(v: Village, unit: DistanceUnit): string[] {
  return [v.name, junctionDistance(v, unit)];
}

/** The dot of a distance, in letter pixels: a square a fifth of the letter's height. The font has no "." glyph, so the dot is drawn here, between the digits with a pixel clear on either side. */
const DOT = GLYPH_H / 5;

/** A line of text as the junction sign draws it: its runs and its width in letter pixels. A "." is one small square on the baseline between what is before it and after it. */
export function letterRuns(text: string): { runs: TextRun[]; width: number } {
  const at = text.indexOf(".");
  if (at < 0) return { runs: textRuns(text), width: textPixels(text) };
  const before = text.slice(0, at);
  const after = text.slice(at + 1);
  const b = textPixels(before);
  const dot = b + 1;
  const a = dot + DOT + 1;
  const runs: TextRun[] = [...textRuns(before), { c0: dot, c1: dot + DOT, r0: GLYPH_H - DOT, r1: GLYPH_H }];
  for (const r of textRuns(after)) runs.push({ ...r, c0: r.c0 + a, c1: r.c1 + a });
  return { runs, width: a + textPixels(after) };
}

/** A line of white letters on a plate: `pixel` metres a pixel, its first row's top at `top` over the plate's middle, centred across. */
function letters(m: MeshBuilder, c: Plane, text: string, pixel: number, top: number, off: number): void {
  const laid = letterRuns(text);
  const width = laid.width * pixel;
  for (const run of laid.runs) {
    const u0 = run.c0 * pixel - width / 2;
    const u1 = run.c1 * pixel - width / 2;
    shape(m, c, [[u0, top - run.r1 * pixel], [u1, top - run.r1 * pixel], [u1, top - run.r0 * pixel], [u0, top - run.r0 * pixel]], SIGN_WHITE, off);
  }
}

/** One face of a plate: a thin white border and each line of the text under the one before, `off` off the slab's middle. */
function lettered(m: MeshBuilder, c: Plane, w: number, h: number, pixel: number, margin: number, lines: readonly string[], off: number): void {
  withRetro(CAMERA_SHEETING, () => {
    const e = 0.012;
    const t = 0.012;
    const bar = (u0: number, v0: number, u1: number, v1: number): void => shape(m, c, [[u0, v0], [u1, v0], [u1, v1], [u0, v1]], SIGN_WHITE, off);
    const hw = w / 2 - e;
    const hh = h / 2 - e;
    bar(-hw, hh - t, hw, hh);
    bar(-hw, -hh, hw, -hh + t);
    bar(-hw, -hh + t, -hw + t, hh - t);
    bar(hw - t, -hh + t, hw, hh - t);
    let top = h / 2 - margin;
    for (const line of lines) {
      letters(m, c, line, pixel, top, off);
      top -= (GLYPH_H + SIGN_LINE_GAP) * pixel;
    }
  });
}

/** The engine's ground at a point, the height a post stands on. */
function groundAt(seed: number, x: number, z: number): number {
  return elevationSampleAt(seed, x, z).h;
}

/** One end sign: a post and a plate, its faces looking along the road. All under `withKnock`. */
export function endSign(m: MeshBuilder, seed: number, v: Village, item: number, lod: 0 | 1): void {
  const o = item * ITEM_STRIDE;
  const x = v.items[o + 2] as number;
  const z = v.items[o + 3] as number;
  const ux = v.items[o + 6] as number;
  const uz = v.items[o + 7] as number;
  const y0 = groundAt(seed, x, z);
  const { pixel, w, h, lines } = endSignSize(v.name);
  const cy = y0 + SIGN_BOTTOM + h / 2;
  withKnock(() => {
    withMat("steel", () => m.cylinder(x, z, y0 - 0.3, SIGN_POST, SIGN_TOP + 0.3, lod === 0 ? 6 : 4, POST_GREY, POST_GREY));
    withMat("painted", () => {
      withRetro(PLATE_SHEETING, () => m.box(x, z, cy - h / 2, -uz, ux, w / 2, SIGN_SLAB, h, SIGN_BROWN, SIGN_BROWN, true, SIGN_BROWN));
      // On both approaches use the same wave badge as the highway's beach
      // accesses. It shares the knockable post and introduces no new obstacle.
      if (v.access) {
        const y = y0 + SIGN_BOTTOM - 0.49;
        withRetro(PLATE_SHEETING, () => m.box(x, z, y - 0.375, -uz, ux, 0.375, SIGN_SLAB, 0.75, SIGN_BROWN, SIGN_BROWN, true, SIGN_BROWN));
        if (lod === 0) withRetro(CAMERA_SHEETING, () => {
          wave(m, { x, y, z, nx: ux, nz: uz });
          wave(m, { x, y, z, nx: -ux, nz: -uz });
        });
      }
      if (lod === 0) {
        lettered(m, { x, y: cy, z, nx: ux, nz: uz }, w, h, pixel, SIGN_MARGIN, lines, SIGN_FACE);
        lettered(m, { x, y: cy, z, nx: -ux, nz: -uz }, w, h, pixel, SIGN_MARGIN, lines, SIGN_FACE);
      }
    });
  });
}

/** The lamp list's night code for lamp `n` of a village: on from its own step at dusk to dawn. */
export function lampNightCode(v: Village, n: number): number {
  return hoursNightCode("always", v.k * 64 + 7, n);
}

/** One lamp: a pole with a shaded lamp over the road, a lens under the shade. All under `withKnock`. */
export function lamp(m: MeshBuilder, seed: number, v: Village, item: number, lod: 0 | 1): void {
  const o = item * ITEM_STRIDE;
  const x = v.items[o + 2] as number;
  const z = v.items[o + 3] as number;
  const y0 = groundAt(seed, x, z);
  const sides = lod === 0 ? 8 : 5;
  withKnock(() => {
    withMat("painted", () => {
      m.cylinder(x, z, y0 - 0.2, LAMP_POLE, LAMP_HEIGHT + 0.2 - LAMP_SHADE_H, sides, POLE_COLOUR, POLE_COLOUR);
      // The shade: a cone wide at its mouth under, narrow at the pole.
      m.cylinder(x, z, y0 + LAMP_HEIGHT - LAMP_SHADE_H, LAMP_SHADE_R, LAMP_SHADE_H, sides, SHADE_COLOUR, SHADE_COLOUR, LAMP_POLE);
    });
    if (lod === 0) {
      const r = LAMP_SHADE_R * 0.7;
      const y = y0 + LAMP_HEIGHT - LAMP_SHADE_H - 0.01;
      const lens: [number, number, number][] = [];
      for (let k = 0; k < 8; k++) lens.push([x + r * Math.cos((k * Math.PI) / 4), y, z + r * Math.sin((k * Math.PI) / 4)]);
      withMat("painted", () => m.withHours(lampNightCode(v, item - ITEM_LAMP0), () => m.withGlow(LENS_GLOW, () => m.poly(lens, [0, -1, 0], LAMP_COLOUR.sodium))));
    }
  });
}

/** The things a village's items are: its two end signs and its lamps. */
export function itemsInto(m: MeshBuilder, seed: number, v: Village, lod: 0 | 1): void {
  for (let n = 0; n < v.itemCount; n++) {
    const code = v.items[n * ITEM_STRIDE + 1] as number;
    if (code === ITEM_SIGN_LOW || code === ITEM_SIGN_HIGH) endSign(m, seed, v, n, lod);
    else if (code >= ITEM_LAMP0) lamp(m, seed, v, n, lod);
  }
}

/** The junction sign: two posts and a green plate with the name over the distance, facing the traffic inland. Not solid. */
export function junctionSign(m: MeshBuilder, seed: number, v: Village, unit: DistanceUnit, lod: 0 | 1): void {
  if (!v.junction) return;
  const lines = junctionLines(v, unit);
  const pixel = pixelFor(lines, JUNCTION_WIDE, JUNCTION_MARGIN, JUNCTION_PIXEL_MOST);
  const h = plateHeight(lines.length, pixel, JUNCTION_MARGIN);
  const x = v.junctionX;
  const z = v.junctionZ;
  const fx = v.junctionFx;
  const fz = v.junctionFz;
  // Across the road (the plate's wide direction): the face's right, (-fz, fx).
  const rx = -fz;
  const rz = fx;
  // The ground falls away from the road's bed on its right (a shoulder, then the bank): each post is buried 0.3 m in the ground under it, and the plate hangs `JUNCTION_BOTTOM` over the higher of the two.
  const postAt = (s: number): { x: number; z: number; g: number } => {
    const px = x + rx * s * (JUNCTION_WIDE / 2 - 0.35);
    const pz = z + rz * s * (JUNCTION_WIDE / 2 - 0.35);
    return { x: px, z: pz, g: groundAt(seed, px, pz) };
  };
  const posts = [postAt(-1), postAt(1)];
  const y0 = Math.max((posts[0] as { g: number }).g, (posts[1] as { g: number }).g);
  const cy = y0 + JUNCTION_BOTTOM + h / 2;
  withMat("steel", () => {
    for (const p of posts) m.cylinder(p.x, p.z, p.g - 0.3, 0.05, y0 + JUNCTION_BOTTOM + h - (p.g - 0.3), lod === 0 ? 6 : 4, POST_GREY, POST_GREY);
  });
  withMat("painted", () => {
    withRetro(PLATE_SHEETING, () => m.box(x + fx * 0.12, z + fz * 0.12, cy - h / 2, -fz, fx, JUNCTION_WIDE / 2, 0.03, h, SIGN_GREEN, SIGN_GREEN, true, SIGN_GREEN));
    if (lod === 0) lettered(m, { x: x + fx * 0.12, y: cy, z: z + fz * 0.12, nx: fx, nz: fz }, JUNCTION_WIDE, h, pixel, JUNCTION_MARGIN, lines, 0.03 + 0.02);
  });
}

/**
 * How far the street's drawn gravel runs back under the road's shoulder (m): the shoulder is the road's own gravel out to the bed's edge (`highwayLook.ts`, its lift 4 mm under the roadway's), and a ribbon that began exactly at the edge left the
 * terrain showing in a line between the two, so the ribbon begins this far inside the bed (the gravel's lift is over the shoulder's).
 */
export const STREET_UNDER = 0.4;
/** How much the turnaround's corners are cut (m, along each side): its four outer corners and the two where it meets the street. */
export const TURN_CHAMFER = 2.5;

/**
 * A valley village's side street (`v.streetGeo`): its gravel laid in strips 2 m along it at the parking strips' lift and look, so it follows the plane and stands over the ground the same way (nothing overlaps, so nothing fights): the
 * length from `STREET_UNDER` m inside the road's bed to where the turnaround begins, the turnaround (`VG_STREET_TURN_HU` either side of the street's end, `VG_STREET_TURN_HV` either way across, its corners cut `TURN_CHAMFER` m: a drawn shape
 * inside the simulation's rectangle) and, at the mouth, a flare, a triangle each side widening toward the road by `VG_STREET_FLARE` over `VG_STREET_FLARE_L` m, as an apron meets a road. The corners run as a strip's do, across `v` = `(uz, -ux)`
 * of the axis.
 */
export function streetInto(surf: Surface, v: Village, gravel: Over): void {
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
  // The shape as breakpoints (s, half width): the street, then the turnaround widening, full, and narrowing to the street's width at its end.
  // Float32 world positions can round the first edge out by millimetres in distant valleys.
  const start = -STREET_UNDER - 0.005;
  const marks: [number, number][] = [[start, half], [s0, half], [s0 + TURN_CHAMFER, wide], [s3 - TURN_CHAMFER, wide], [s3, half]];
  for (let m = 0; m + 1 < marks.length; m++) {
    const [a0, h0] = marks[m] as [number, number];
    const [a1, h1] = marks[m + 1] as [number, number];
    const n = Math.max(1, Math.round((a1 - a0) / STRIP));
    for (let i = 0; i < n; i++) {
      const sa = a0 + ((a1 - a0) * i) / n;
      const sb = a0 + ((a1 - a0) * (i + 1)) / n;
      const ha = h0 + ((h1 - h0) * i) / n;
      const hb = h0 + ((h1 - h0) * (i + 1)) / n;
      surf.pave([at(sa, -ha), at(sb, -hb), at(sb, hb), at(sa, ha)], STRIP_LIFT, GRAVEL, gravel);
    }
  }
  for (const side of [-1, 1]) surf.pave([at(start, side * half), at(start, side * (half + VG_STREET_FLARE)), at(VG_STREET_FLARE_L, side * half)], STRIP_LIFT, GRAVEL, gravel);
}

/** The flat layer of a village: the parking gravel and the paths, on the plane. */
export function groundFlat(seed: number, v: Village, flat: MeshBuilder, lod: 0 | 1 = 0): void {
  const surf = new Surface(planeGround(seed, v), () => flat);
  const gravel: Over = { tint: [0.95, 0.9, 0.82], dirt: 0.3, wear: 0.12 };
  // A highway village's lane and shoulder are laid as ribbons along the highway (`villageHighway.ts`): its strips overlap by design, which a ribbon cannot.
  const highway = v.site === SITE_HIGHWAY;
  if (highway) laneInto(seed, v, flat);
  // The parking strips: the record's rectangle, in strips 2 m along the road.
  for (let p = 0; p < (highway ? 0 : v.parkingCount); p++) {
    const o = p * PARK_STRIDE;
    const cx = v.parking[o + 1] as number;
    const cz = v.parking[o + 2] as number;
    const ux = v.parking[o + 3] as number;
    const uz = v.parking[o + 4] as number;
    const hu = v.parking[o + 5] as number;
    const hv = v.parking[o + 6] as number;
    const n = Math.max(1, Math.round((2 * hu) / STRIP));
    // The corners of the record run (-u, -v), (u, -v), (u, v), (-u, v) with v = (uz, -ux): the strips cut the rectangle across u.
    const at = (s: number, t: number): P2 => [cx + ux * hu * s + uz * hv * t, cz + uz * hu * s - ux * hv * t];
    for (let i = 0; i < n; i++) {
      const s0 = -1 + (2 * i) / n;
      const s1 = -1 + (2 * (i + 1)) / n;
      surf.pave([at(s0, -1), at(s1, -1), at(s1, 1), at(s0, 1)], STRIP_LIFT, GRAVEL, gravel);
    }
  }
  if (!highway && v.street) {
    streetInto(surf, v, gravel);
    if (lod === 0) featherInto(surf, v, STRIP_LIFT);
  }
  // The paths.
  const pathOver: Over = { layer: "mud", tint: [1, 0.95, 0.88], wear: 0.35, dirt: 0.4, rank: RANK.mark };
  for (let p = 0; p < v.pathCount; p++) {
    const o = p * PATH_STRIDE;
    const bi = v.paths[o] as number;
    const bo = bi * BUILDING_STRIDE;
    const kind = v.buildings[bo + B_KIND] as number;
    const ux = v.buildings[bo + B_UX] as number;
    const uz = v.buildings[bo + B_UZ] as number;
    const nx = v.buildings[bo + B_NX] as number;
    const nz = v.buildings[bo + B_NZ] as number;
    const dx = v.paths[o + 1] as number;
    const dz = v.paths[o + 2] as number;
    const ex = v.paths[o + 3] as number;
    const ez = v.paths[o + 4] as number;
    const length = Math.sqrt((ex - dx) * (ex - dx) + (ez - dz) * (ez - dz));
    // (A highway village's paths run the whole way to the lane's inland edge.)
    const shop = !highway && (kind === KIND_STORE || kind === KIND_CAFE || kind === KIND_BAR);
    // A shop's path ends where its parking begins (the gravel is the walk there).
    const end = shop ? Math.max(0.5, length - VG_PARK + 0.3) : length;
    const half = PATH_WIDE / 2;
    const so = doorOffsetOf(seed, v, bi);
    const bx = v.buildings[bo + B_X] as number;
    const bz = v.buildings[bo + B_Z] as number;
    const hv = v.buildings[bo + B_HV] as number;
    // In the building's front frame: s along its axis from the front wall's middle, d out along the normal from the wall.
    const at = (s: number, d: number): P2 => [bx + ux * s + nx * (hv + d), bz + uz * s + nz * (hv + d)];
    const leg = (s0: number, s1: number, d0: number, d1: number): void => {
      const e1 = Math.min(d1, end);
      if (e1 - d0 < 0.05) return;
      surf.pave([at(s0, d0), at(s1, d0), at(s1, e1), at(s0, e1)], PATH_LIFT, PATH_COLOUR, pathOver);
    };
    if (Math.abs(so) < 0.4) leg(-half, half, 0.2, length);
    else {
      // The door is off the middle: out from the door 0.45 m, along the wall to the middle (within the 3 m the simulation grades round the building), then the simulation's strip.
      const lo = Math.min(so, 0) - half;
      const hi = Math.max(so, 0) + half;
      leg(so - half, so + half, 0.2, 0.2 + 0.45);
      leg(lo, hi, 0.65, 0.65 + PATH_WIDE);
      leg(-half, half, 0.65 + PATH_WIDE, length);
    }
  }
}

/** The standing layer of a village at its ground level: its end signs and lamps, and a side street's name sign and (near) the posts at its end. */
export function groundSolid(seed: number, v: Village, solid: MeshBuilder, lod: 0 | 1): void {
  itemsInto(solid, seed, v, lod);
  if (v.street && v.site !== SITE_HIGHWAY) {
    streetSign(solid, seed, v, lod);
    if (lod === 0) endPosts(solid, seed, v);
  }
}

/** One village's ground at a level (0 near, 1 far), in slices: the flat layer and the standing one. */
export function* villageGroundSlices(seed: number, v: Village, lod: 0 | 1): Slices<{ flat: MeshArrays | null; solid: MeshArrays | null }> {
  const flat = new MeshBuilder();
  groundFlat(seed, v, flat, lod);
  if (sliceDue()) yield;
  const solid = new MeshBuilder();
  groundSolid(seed, v, solid, lod);
  if (sliceDue()) yield;
  if (v.access) {
    villageBeachInto(v.access, flat, solid, lod);
    if (sliceDue()) yield;
  }
  return { flat: flat.vertices > 0 ? flat.take() : null, solid: solid.vertices > 0 ? solid.take() : null };
}

/** The junction sign of a village, in slices. */
export function* villageJunctionSlices(seed: number, v: Village, unit: DistanceUnit, lod: 0 | 1): Slices<{ flat: MeshArrays | null; solid: MeshArrays | null }> {
  const solid = new MeshBuilder();
  junctionSign(solid, seed, v, unit, lod);
  if (sliceDue()) yield;
  return { flat: null, solid: solid.vertices > 0 ? solid.take() : null };
}

/** One building of a village at a level, in slices: the standing layer. */
export function* villageBuildingSlices(seed: number, v: Village, index: number, level: VillageLevel): Slices<{ flat: MeshArrays | null; solid: MeshArrays | null }> {
  const solid = new MeshBuilder();
  if (level === "far") villageFar(solid, v, index);
  else buildingInto(solid, seed, v, index, level);
  if (sliceDue()) yield;
  return { flat: null, solid: solid.vertices > 0 ? solid.take() : null };
}

/** The arrays of a whole village at a level, built at once (a test's and a tool's): the buildings at `level`, the ground and the junction sign at the near or the far level. */
export function villageArrays(seed: number, v: Village, level: VillageLevel, unit: DistanceUnit = "km"): { flat: MeshArrays | null; solid: MeshArrays | null }[] {
  const drain = (it: Slices<{ flat: MeshArrays | null; solid: MeshArrays | null }>): { flat: MeshArrays | null; solid: MeshArrays | null } => {
    for (;;) {
      const r = it.next();
      if (r.done === true) return r.value;
    }
  };
  const out: { flat: MeshArrays | null; solid: MeshArrays | null }[] = [];
  for (let i = 0; i < v.buildingCount; i++) out.push(drain(villageBuildingSlices(seed, v, i, level)));
  if (level !== "far") {
    out.push(drain(villageGroundSlices(seed, v, level === "full" ? 0 : 1)));
    out.push(drain(villageJunctionSlices(seed, v, unit, level === "full" ? 0 : 1)));
  }
  return out;
}

void nightCode;
void corner;
void villagePlaneAt;
void VG_PATH_W;
