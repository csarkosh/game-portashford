/**
 * What is seen out of the mine's mouth through its pane of glass (`dress.ts`, `roomGlass.ts`): a place and not only sky. It is laid in the room's frame, `t` metres out from the pane's plane (the room's `d` below `-MOUTH_BEHIND`) and `s` along the front, in a mesh of its own on the town's solid material, washed out to bright daylight by its own glow (`GLOW_NEAR`, `GLOW_FAR`: the day's glow, dark at night): the tunnel goes on out as
 * - **an apron of gravel**, 10 m wide and 8 m deep at the tunnel floor's level (1.5 cm under it at the pane, the sleeve's floor having sunk to meet it), a waste dump; the haulage's track runs on across it, two rails and ties of the same gauge, positions and colours as the track inside,
 *   to 0.2 m short of its end, where an ore car, a rusty box with ore heaped in it, stands on the rails;
 * - **forest floor** beyond it and to its sides, the dump's edge falling 2.6 m over 3 m and the floor beyond it rolling a little, out to 95 m (60 to 70 m is the tree wall) and 70 m to each side;
 * - **38 to 48 conifers**, 18 to 35 m tall by the mine's id, with a long bare dark trunk, a slight lean, and a dark crown of three four-sided tiers starting at half the height, from 12 m out (six to the apron's sides from 8.5 m, their crowns clear of the pane's plane), denser with distance; low dark understory mounds on the floor; and
 * - **a tree wall** at 62 to 68 m across 190 m: two ragged rows of tall dark spires over a dark band, so that no bare horizon shows at eye level.
 * Under the wash the colours are dark and muted (trunk 0.14, 0.125, 0.11; crown 0.05, 0.12, 0.07; floor 0.14, 0.17, 0.11). It is seen only blurred, so it is coarse (under 3,000 vertices: only the faces that look toward the mine are laid). Nothing of it is solid.
 */
import type { InsideRoom } from "../../../sim/inside/rooms.js";
import { GAUGE, TIE_L, TIE_PITCH } from "../../../sim/forest/mine.js";
import { MeshBuilder, hash01, type MeshArrays, type Rgb, type Vec3 } from "../../town/meshBuilder.js";
import { MOUTH_BEHIND, MOUTH_S } from "./dress.js";

const APRON_DEEP = 8;
const APRON_HALF = 5;
/** The apron's level, 1.5 cm under the tunnel's floor (the pane's foot is at it too). */
const GROUND_Y = -0.015;
/** The dump's edge: how far the ground falls and over how many metres. */
const DROP = 2.6;
const DROP_OVER = 3;
const APRON: Rgb = [0.27, 0.25, 0.22];
const FOREST_FLOOR: Rgb = [0.14, 0.17, 0.11];
const TRUNK: Rgb = [0.14, 0.125, 0.11];
const CROWN: readonly Rgb[] = [[0.05, 0.12, 0.07], [0.045, 0.11, 0.065], [0.055, 0.13, 0.075]];
const WALL: Rgb = [0.04, 0.09, 0.055];
const MOUND: Rgb = [0.06, 0.1, 0.06];
// The track as `dress.ts` lays it: iron, and boards of the two wood tones.
const IRON: Rgb = [0.2, 0.115, 0.07];
const TIE_WOOD: readonly Rgb[] = [[0.3, 0.285, 0.26], [0.33, 0.26, 0.19]];
const RUST: Rgb = [0.13, 0.105, 0.09];
const ORE: Rgb = [0.27, 0.25, 0.22];
const RAIL_Y = 0.135;
const TIE_Y = 0.1;

/**
 * The daylight's wash. Seen from the dark of a tunnel, the day outside is far brighter than anything in it, so the outside is overexposed, and by its own glow alone: every vertex glows by `GLOW_NEAR` at the pane rising to `GLOW_FAR` at `HAZE_REACH` metres out and
 * beyond (a glow with no hours on a layer is the day's, `DAY_GLOW_CODE` in `town/townMaterial.ts`: by day the surface is its colour times the glow and the scene lights none of it, at night it is its plain dark colour in the scene's light), and its colour is mixed
 * toward a neutral grey (`HAZE`) by `HAZE_NEAR` rising to `HAZE_FAR`, so the far forest is all but white by day and a dim grey at night. Foliage is laid on the gravel's layer, a grey one: a green one times such a glow is yellow.
 */
const HAZE: Rgb = [0.2, 0.21, 0.22];
const HAZE_NEAR = 0.4;
const HAZE_FAR = 0.92;
const HAZE_REACH = 40;
export const GLOW_NEAR = 3;
export const GLOW_FAR = 8;

const sm = (x: number): number => {
  const c = x < 0 ? 0 : x > 1 ? 1 : x;
  return c * c * (3 - 2 * c);
};
const mix = (a: Rgb, b: Rgb, k: number): Rgb => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];

/** How far `(s, t)` is outside the apron's rectangle, metres. */
const outsideApron = (s: number, t: number): number => Math.hypot(Math.max(0, Math.abs(s) - APRON_HALF), Math.max(0, t - APRON_DEEP));

/** The ground's height at `(s, t)`: level on the apron, falling at its edge, then rolling a little. */
function groundAt(s: number, t: number): number {
  const out = outsideApron(s, t);
  if (out <= 0) return GROUND_Y;
  const roll = 0.3 * Math.sin(s * 0.21 + 1.3) * Math.sin(t * 0.17 + 0.4) + 0.15 * Math.sin(s * 0.53 + t * 0.37);
  return GROUND_Y - DROP * sm(out / DROP_OVER) + roll * sm(out / 8);
}

export function mineOutside(room: InsideRoom): MeshArrays {
  const out = new MeshBuilder();
  // A point `t` metres out from the pane's plane, `s` along the front from the door's centre, `y` up from the floor.
  const at = (s: number, t: number, y: number): Vec3 => {
    const along = MOUTH_S + s;
    const d = -(MOUTH_BEHIND + t);
    return [room.ox + room.tx * along - room.nx * d, room.floorY + y, room.oz + room.tz * along - room.nz * d];
  };
  // A direction in the frame (`s` along the front, `t` out) as the world's.
  const dir = (s: number, t: number, y = 0): Vec3 => [room.tx * s + room.nx * t, y, room.tz * s + room.nz * t];
  const up: Vec3 = [0, 1, 0];
  const id = room.id;
  // How washed out a point is: by how far out from the pane it stands.
  const hazeOf = (p: Vec3): number => HAZE_NEAR + (HAZE_FAR - HAZE_NEAR) * sm((((p[0] - room.ox) * room.nx + (p[2] - room.oz) * room.nz) - MOUTH_BEHIND) / HAZE_REACH);
  // Every polygon of the outside: its colours washed toward the daylight's white by the distance, and the day's glow.
  const lay = (pts: readonly Vec3[], hint: Vec3, colour: Rgb | readonly Rgb[], mat: Parameters<MeshBuilder["poly"]>[3]): void => {
    const each = typeof colour[0] !== "number";
    out.poly(pts, hint, pts.map((q, i) => mix((each ? (colour as readonly Rgb[])[i] : colour) as Rgb, HAZE, hazeOf(q))), mat, { glow: GLOW_NEAR });
  };

  // The ground: a grid whose lines fall on the apron's edges and the dump's foot, two triangles a cell, a colour at each corner by how far it is from the apron.
  const SL = [-70, -40, -18, -8, -5, 0, 5, 8, 18, 40, 70];
  const TL = [0, 8, 11, 20, 40, 70, 95];
  const colourAt = (s: number, t: number): Rgb => (outsideApron(s, t) <= 0 ? APRON : mix(APRON, FOREST_FLOOR, sm(outsideApron(s, t) / DROP_OVER)));
  const corner = (s: number, t: number): { p: Vec3; c: Rgb } => ({ p: at(s, t, groundAt(s, t)), c: colourAt(s, t) });
  for (let j = 0; j < TL.length - 1; j++) {
    for (let i = 0; i < SL.length - 1; i++) {
      const s0 = SL[i] as number;
      const s1 = SL[i + 1] as number;
      const t0 = TL[j] as number;
      const t1 = TL[j + 1] as number;
      const a = corner(s0, t0);
      const b = corner(s1, t0);
      const c = corner(s1, t1);
      const d = corner(s0, t1);
      const apron = t1 <= APRON_DEEP && s0 >= -APRON_HALF && s1 <= APRON_HALF;
      const mat = apron ? "gravel" : "soil";
      if ((i + j) % 2 === 0) {
        lay([a.p, b.p, c.p], up, [a.c, b.c, c.c], mat);
        lay([a.p, c.p, d.p], up, [a.c, c.c, d.c], mat);
      } else {
        lay([a.p, b.p, d.p], up, [a.c, b.c, d.c], mat);
        lay([b.p, c.p, d.p], up, [b.c, c.c, d.c], mat);
      }
    }
  }

  // The track on across the apron: the tunnel's two rails (a rail is a bar 6.4 cm square, the top face and the two sides that face the mine's way up and aside) and ties at the inside pitch, to 0.2 m short of the apron's end.
  const END = APRON_DEEP - 0.2;
  const bar = (s: number, t0: number, t1: number, w: number, y0: number, y1: number, c: Rgb, mat: "rusty" | "wood", skip = false): void => {
    const lo = at(s - w, t0, y0);
    const l1 = at(s - w, t1, y0);
    const r0 = at(s + w, t0, y0);
    const r1 = at(s + w, t1, y0);
    const lh0 = at(s - w, t0, y1);
    const lh1 = at(s - w, t1, y1);
    const rh0 = at(s + w, t0, y1);
    const rh1 = at(s + w, t1, y1);
    lay([lh0, rh0, rh1, lh1], up, c, mat);
    lay([lo, l1, lh1, lh0], dir(-1, 0), c, mat);
    lay([r1, r0, rh0, rh1], dir(1, 0), c, mat);
    if (!skip) lay([r0, lo, lh0, rh0], dir(0, -1), c, mat);
  };
  for (const sg of [-1, 1]) {
    const k = 0.85 + 0.3 * hash01(id, 4500 + sg);
    bar(sg * (GAUGE / 2), 0, END, 0.032, 0, RAIL_Y + 0.032, [IRON[0] * k, IRON[1] * k, IRON[2] * k], "rusty", true);
  }
  const ties = Math.max(1, Math.floor(END / TIE_PITCH));
  for (let n = 0; n < ties; n++) {
    const t = (n + 0.5) * (END / ties);
    bar(0, t - 0.045, t + 0.045, TIE_L / 2 - 0.03 * hash01(id, 4520 + n), 0, TIE_Y - 0.01 * hash01(id, 4540 + n), TIE_WOOD[hash01(id, 4560 + n) < 0.5 ? 0 : 1] as Rgb, "wood", true);
  }
  // The ore car: the inside car's body, a taper from 0.8 of its size at the foot (0.27 m) to the full at the rim, a rust box on the rails with ore heaped in it, standing at the track's end.
  {
    const hu = 0.5;
    const hv = 0.4;
    const tc = END - 1.0;
    const y0 = 0.27;
    const y1 = 0.27 + 0.45;
    const q = (u: number, v: number, y: number): Vec3 => at(v, tc + u, y);
    const k = 0.8;
    lay([q(-hu * k, -hv * k, y0), q(-hu * k, hv * k, y0), q(-hu, hv, y1), q(-hu, -hv, y1)], dir(0, -1), RUST, "rusty");
    lay([q(-hu * k, -hv * k, y0), q(-hu, -hv, y1), q(hu, -hv, y1), q(hu * k, -hv * k, y0)], dir(-1, 0), RUST, "rusty");
    lay([q(hu * k, hv * k, y0), q(hu, hv, y1), q(-hu, hv, y1), q(-hu * k, hv * k, y0)], dir(1, 0), RUST, "rusty");
    lay([q(-hu + 0.06, -hv + 0.06, y1 - 0.05), q(hu - 0.06, -hv + 0.06, y1), q(hu - 0.1, 0, y1 + 0.08), q(-hu + 0.1, 0, y1 + 0.05)], up, ORE, "gravel");
    lay([q(-hu + 0.06, hv - 0.06, y1 - 0.05), q(-hu + 0.1, 0, y1 + 0.05), q(hu - 0.1, 0, y1 + 0.08), q(hu - 0.06, hv - 0.06, y1)], up, ORE, "gravel");
  }

  // A conifer from the ground at `(s, t)`: a long bare trunk (a four-sided taper), the crown of three four-sided tiers from 46% of the height, a lean of up to 4% of it. Only the faces toward the mine (the front and the side that faces the door's line) are laid.
  const tree = (s: number, t: number, h: number, lean: [number, number], seed: number): void => {
    const g = groundAt(s, t) - 0.2;
    const w0 = 0.2 + 0.012 * h;
    const w1 = 0.1 + 0.004 * h;
    const pt = (cs: number, ct: number, y: number): Vec3 => at(s + lean[0] * (y / h) + cs, t + lean[1] * (y / h) + ct, g + y);
    const side = s > 0 ? 3 : 1;
    const ring = (r: number, y: number): Vec3[] => [pt(-r, -r, y), pt(r, -r, y), pt(r, r, y), pt(-r, r, y)];
    const dirs: readonly [number, number][] = [[0, -1], [1, 0], [0, 1], [-1, 0]];
    const tint = 0.85 + 0.3 * hash01(id, seed + 1);
    const k: Rgb = [TRUNK[0] * tint, TRUNK[1] * tint, TRUNK[2] * tint];
    const top = h * 0.5;
    const lo = ring(w0, 0);
    const hi = ring(w1, top);
    for (const i of [0, side]) {
      const d = dirs[i] as [number, number];
      lay([lo[i] as Vec3, lo[(i + 1) % 4] as Vec3, hi[(i + 1) % 4] as Vec3, hi[i] as Vec3], dir(d[0], d[1]), k, "bark");
    }
    const bases = [0.46, 0.6, 0.74];
    for (let n = 0; n < 3; n++) {
      const y0 = h * (bases[n] as number);
      const y1 = y0 + h * 0.26;
      const r = h * (0.17 - 0.04 * n);
      const base = ring(r, y0);
      const apex = pt(0, 0, y1);
      const c = CROWN[n] as Rgb;
      for (const i of [0, side]) {
        const d = dirs[i] as [number, number];
        lay([base[i] as Vec3, base[(i + 1) % 4] as Vec3, apex], dir(d[0], d[1], 0.5), c, "gravel");
      }
    }
  };
  const trees = 38 + Math.floor(hash01(id, 4401) * 11);
  for (let n = 0; n < trees; n++) {
    const near = n < 6;
    // From 12 m out, denser further out (a few to the apron's sides, nearer in).
    const t = near ? 8.5 + 3.5 * hash01(id, 4410 + n * 7) : 12 + 48 * Math.sqrt(hash01(id, 4410 + n * 7));
    let s = (hash01(id, 4411 + n * 7) * 2 - 1) * (10 + 0.8 * t);
    if (near) s = (s < 0 ? -1 : 1) * (7 + 14 * hash01(id, 4412 + n * 7));
    const h = 18 + 17 * hash01(id, 4413 + n * 7);
    const lean: [number, number] = [(hash01(id, 4414 + n * 7) - 0.5) * 0.08 * h, (hash01(id, 4415 + n * 7) - 0.5) * 0.08 * h];
    tree(s, t, h, lean, 4416 + n * 7);
  }
  // Understory: low dark mounds of three visible faces, on the floor beyond the dump's foot.
  for (let n = 0; n < 24; n++) {
    const t = 11 + 40 * hash01(id, 4800 + n * 5);
    const s = (hash01(id, 4801 + n * 5) * 2 - 1) * (8 + 0.7 * t);
    const r = 0.8 + 1.4 * hash01(id, 4802 + n * 5);
    const hgt = 0.6 + 0.9 * hash01(id, 4803 + n * 5);
    const g = groundAt(s, t) - 0.1;
    const base: Vec3[] = [at(s - r, t - r, g), at(s + r, t - r, g), at(s + r, t + r, g), at(s - r, t + r, g)];
    const apex = at(s, t, g + hgt);
    const side = s > 0 ? 3 : 1;
    const dirs: readonly [number, number][] = [[0, -1], [1, 0], [0, 1], [-1, 0]];
    for (const i of [0, side]) {
      const d = dirs[i] as [number, number];
      lay([base[i] as Vec3, base[(i + 1) % 4] as Vec3, apex], dir(d[0], d[1], 0.5), MOUND, "gravel");
    }
  }
  // The tree wall at 62 to 68 m: a dark band from under the floor to 18 m, and two ragged rows of spires over it (the base 6 to 10 m wide, 24 to 40 m tall, set 4.5 to 6.5 m apart so each overlaps the next).
  for (let row = 0; row < 2; row++) {
    const t = 62 + 6 * row;
    const band: Vec3[] = [at(-110, t, -8), at(110, t, -8), at(110, t, 18), at(-110, t, 18)];
    if (row === 0) lay([band[0] as Vec3, band[3] as Vec3, band[2] as Vec3, band[1] as Vec3], dir(0, -1), WALL, "gravel");
    let s = -108;
    for (let n = 0; s < 108; n++) {
      const w = 3 + 2 * hash01(id, 4900 + row * 100 + n);
      const h = 24 + 16 * hash01(id, 4950 + row * 100 + n);
      const k = 0.8 + 0.5 * hash01(id, 4960 + row * 100 + n);
      const c: Rgb = [WALL[0] * k, WALL[1] * k, WALL[2] * k];
      lay([at(s - w, t, -8), at(s + w, t, -8), at(s + 0.4 * (hash01(id, 4970 + row * 100 + n) - 0.5), t, h)], dir(0, -1), c, "gravel");
      s += 4.5 + 2 * hash01(id, 4980 + row * 100 + n);
    }
  }
  // The sky behind it all: one sheet of the haze's grey, white by its glow, 96 m out.
  lay([at(-140, 96, -12), at(-140, 96, 90), at(140, 96, 90), at(140, 96, -12)], dir(0, -1), HAZE, "gravel");
  // The glow, vertex by vertex, by how far out it stands.
  const made = out.take();
  for (let i = 0; i < made.positions.length / 3; i++) {
    const t = ((made.positions[i * 3] as number) - room.ox) * room.nx + ((made.positions[i * 3 + 2] as number) - room.oz) * room.nz - MOUTH_BEHIND;
    made.surface[i * 12 + 3] = GLOW_NEAR + (GLOW_FAR - GLOW_NEAR) * sm(t / HAZE_REACH);
  }
  return made;
}
