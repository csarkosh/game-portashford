/**
 * A survey-tape marker drawn (`markers.ts` says which trees carry one): ordinary plastic flagging tape, weathered, one dull orange for the whole game. A band 4.5 cm tall round the trunk, ten sides, sagging 2 cm on the side
 * away from the knot; at the knot (on the side toward the path) a 3 cm lump and two tails hanging nearly straight down, 2.6 cm wide, 22 and 34 cm long (plus or minus 6 cm by the tree's hash), turned a little apart, each two-sided.
 * Nothing is written, drawn or patterned on it: no word, letter, number, arrow or symbol, and no other object. All of it is laid retroreflective at `MARKER_SHEETING` of a reflector's return, so that the torch finds it at night
 * and by day it is plain orange. Under 70 vertices a marker (the band 40, the tails 16, the knot 9).
 */
import { withMat } from "../town/materials.js";
import { MeshBuilder, withRetro, type Rgb, type Vec3 } from "../town/meshBuilder.js";
import type { Marker } from "./markers.js";

/** The tape's share of a reflector's return. */
export const MARKER_SHEETING = 1;
/** A tack's side, metres, and its colour by day (it lights only in a lamp). */
export const TACK = 0.07;
const TACK_COLOUR: Rgb = [0.9, 0.9, 0.86];
/** The tape's orange, before it is dulled. */
const ORANGE: Rgb = [1.25, 0.5, 0.1];
/** The dulling of cloth in `campGeometry.ts` (`CLOTH`): the picture under the paint is brighter than the paint assumes, and a tint equal to the colour lands near white. */
const DULL = 1;
const TAPE: Rgb = [ORANGE[0] * DULL, ORANGE[1] * DULL, ORANGE[2] * DULL];

export const BAND_SIDES = 10;
export const BAND_HEIGHT = 0.07;
export const BAND_SAG = 0.02;
/** The trunk at the band's height is wider than the engine's figure for it (which is measured over the root flare): seen in the game, a band at that radius was buried in the bark on most of its round. */
export const BAND_FLARE = 1.22;
/** The band stands this far off the bark (m). */
export const BAND_SKIN = 0.05;
export const TAIL_WIDTH = 0.036;
export const TAIL_SHORT = 0.22;
export const TAIL_LONG = 0.34;
export const TAIL_VARY = 0.06;
export const KNOT = 0.03;

/** Lays one marker into `b`. */
export function markerInto(b: MeshBuilder, m: Marker): void {
  const R = m.r * BAND_FLARE + BAND_SKIN;
  const half = BAND_HEIGHT / 2;
  const ring: { x: number; z: number; y: number; cx: number; cz: number }[] = [];
  for (let i = 0; i < BAND_SIDES; i++) {
    const a = (i / BAND_SIDES) * 2 * Math.PI;
    const c = Math.cos(a);
    const s = Math.sin(a);
    // How far this corner stands on the side away from the knot: 1 straight away, 0 abreast or toward.
    const away = Math.max(0, -(c * m.nx + s * m.nz));
    ring.push({ x: m.x + c * R, z: m.z + s * R, y: m.y - BAND_SAG * away, cx: c, cz: s });
  }
  withMat("painted", () => {
    for (let i = 0; i < BAND_SIDES; i++) {
      const p = ring[i] as (typeof ring)[number];
      const q = ring[(i + 1) % BAND_SIDES] as (typeof ring)[number];
      const hint: Vec3 = [p.cx + q.cx, 0, p.cz + q.cz];
      b.poly([[p.x, p.y - half, p.z], [q.x, q.y - half, q.z], [q.x, q.y + half, q.z], [p.x, p.y + half, p.z]], hint, TAPE);
    }
    // The knot: a small three-sided lump on the band, toward the path.
    const bx = m.x + m.nx * R;
    const bz = m.z + m.nz * R;
    const tx = -m.nz;
    const tz = m.nx;
    const apex: Vec3 = [bx + m.nx * KNOT, m.y, bz + m.nz * KNOT];
    const k0: Vec3 = [bx + tx * KNOT * 0.5, m.y + half, bz + tz * KNOT * 0.5];
    const k1: Vec3 = [bx - tx * KNOT * 0.5, m.y + half, bz - tz * KNOT * 0.5];
    const k2: Vec3 = [bx, m.y - half, bz];
    b.poly([k0, k1, apex], [m.nx, 1, m.nz], TAPE);
    b.poly([k1, k2, apex], [-tx, -0.5, -tz], TAPE);
    b.poly([k2, k0, apex], [tx, -0.5, tz], TAPE);
    // Two tails from the knot, turned a little apart.
    const lengths = [TAIL_SHORT + (2 * ((m.hash * 13.7) % 1) - 1) * TAIL_VARY, TAIL_LONG + (2 * ((m.hash * 29.3) % 1) - 1) * TAIL_VARY];
    for (let t = 0; t < 2; t++) {
      const turn = t === 0 ? -0.3 : 0.35;
      const wx = Math.cos(turn) * tx + Math.sin(turn) * m.nx;
      const wz = Math.cos(turn) * tz + Math.sin(turn) * m.nz;
      const side = t === 0 ? -1 : 1;
      const top = m.y - half;
      const L = lengths[t] as number;
      const ox = bx + m.nx * 0.012 + tx * side * 0.012;
      const oz = bz + m.nz * 0.012 + tz * side * 0.012;
      const hw = TAIL_WIDTH / 2;
      // Hangs nearly straight down, a hand's breadth out toward the path at the foot.
      const fx = ox + m.nx * 0.015 * (t + 1);
      const fz = oz + m.nz * 0.015 * (t + 1);
      const a: Vec3 = [ox - wx * hw, top, oz - wz * hw];
      const c: Vec3 = [ox + wx * hw, top, oz + wz * hw];
      const d: Vec3 = [fx + wx * hw, top - L, fz + wz * hw];
      const e: Vec3 = [fx - wx * hw, top - L, fz - wz * hw];
      b.poly([a, c, d, e], [m.nx, 0, m.nz], TAPE);
      b.poly([e, d, c, a], [-m.nx, 0, -m.nz], TAPE);
    }
  });
  // Three reflective tacks over the band (as trail tacks are pinned to a trunk): one toward the path and one to each side along it, so that a walker's torch finds one from either way. Only these are retroreflective: a
  // retroreflective face takes no light but the lamp's (`withRetro`), and a whole tape laid so was black in the forest's shade by day.
  withMat("painted", () => withRetro(MARKER_SHEETING, () => {
    const tx = -m.nz;
    const tz = m.nx;
    const T = TACK / 2;
    const dirs: readonly (readonly [number, number])[] = [[m.nx, m.nz], [(m.nx + tx) * Math.SQRT1_2, (m.nz + tz) * Math.SQRT1_2], [(m.nx - tx) * Math.SQRT1_2, (m.nz - tz) * Math.SQRT1_2]];
    for (const [dx, dz] of dirs) {
      const cx = m.x + dx * (R + 0.012);
      const cz = m.z + dz * (R + 0.012);
      const y = m.y + half + 0.05 + T;
      const sx = -dz;
      const sz = dx;
      b.poly([[cx - sx * T, y - T, cz - sz * T], [cx + sx * T, y - T, cz + sz * T], [cx + sx * T, y + T, cz + sz * T], [cx - sx * T, y + T, cz - sz * T]], [dx, 0, dz], TACK_COLOUR);
    }
  }));
}

/** A fresh builder holding the markers (a caller's own loop lays many into one). */
export function markerMesh(markers: readonly Marker[]): MeshBuilder {
  const b = new MeshBuilder();
  for (const m of markers) markerInto(b, m);
  return b;
}
