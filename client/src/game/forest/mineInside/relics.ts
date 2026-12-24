/**
 * What the miners left: the solid relics the generator seated against walls (`sim/forest/descent.ts`'s `relics`, each with an invisible block of its
 * own footprint and height) drawn to fill that block, and thin dressing (a compressed-air pipe, tools, a lantern, a coat, a painted board, a ladder,
 * spilled ore) along the plain timbered stretches of the railed way. The dressing has no collision: it hugs the wall (within a quarter metre of it,
 * or lies under 0.2 m high, or hangs over 2 m) so that no walker passes through it, and nothing crosses the rails.
 *
 * The wall of a passage stands PASSAGE_HALF from the track's middle at the floor (the rock above it is pushed back into itself by the noise, and the
 * timber sets stand their posts at PASSAGE_HALF - 0.17), so every piece of dressing is placed from that distance.
 */
import type { Relic } from "../../../sim/forest/descent.js";
import { dipDepth, inFissure } from "../../../sim/forest/descent.js";
import { GAUGE } from "../../../sim/forest/mine.js";
import { HAULAGE, MAZE_CELL } from "../../../sim/forest/mineMaze.js";
import type { Rgb, Vec3 } from "../../town/meshBuilder.js";
import type { LayerName } from "../../town/townLayers.js";
import { cellOf, cs, face, h01, kindAt, obox, pole, stone, surf, woodAlbedo, type Ctx } from "./dress.js";

const { cos, sin, floor, abs } = Math;

const IRON: Rgb = [0.17, 0.1, 0.065];
const DARK: Rgb = [0.12, 0.09, 0.07];
const TIN: Rgb = [0.3, 0.29, 0.27];
const WEAR = { wear: 0.35, wearKind: "grime" } as const;

/** The floor frame of one relic: its middle and its long direction. */
type Fr = { s: number; d: number; as: number; ad: number };

/** A point of a relic's frame: `u` along its long side, `v` across, `y` up. */
const P = (f: Fr, u: number, v: number, y: number): Vec3 => [f.s + f.as * u - f.ad * v, y, f.d + f.ad * u + f.as * v];

/** An oriented box in a relic's frame, turned by `yaw` about the vertical. */
function B(c: Ctx, f: Fr, u: number, v: number, hu: number, hv: number, y0: number, y1: number, layer: LayerName, albedo: Rgb, yaw = 0, more: { wear: number; wearKind: "grime" | "rust" | "damp" } = WEAR): void {
  const ca = cos(yaw);
  const sa = sin(yaw);
  const as = f.as * ca - f.ad * sa;
  const ad = f.as * sa + f.ad * ca;
  const w = P(f, u, v, 0);
  obox(c, w[0], w[2], as, ad, hu, hv, y0, y1, layer, albedo, more as never);
}

const tone = (a: Rgb, k: number): Rgb => [a[0] * k, a[1] * k, a[2] * k];

/** A wooden crate: body, two slats on each long face, a rusty strap round it. */
function crate(c: Ctx, f: Fr, u: number, v: number, hu: number, hv: number, y0: number, y1: number, yaw: number, id: number): void {
  const wood = woodAlbedo(c, id);
  B(c, f, u, v, hu, hv, y0, y1, "planks_weathered", wood, yaw);
  const hh = y1 - y0;
  for (const sg of [-1, 1]) {
    for (const k of [0.22, 0.72]) B(c, f, u, v + sg * hv, hu * 0.98, 0.012, y0 + hh * k, y0 + hh * k + 0.06, "planks_weathered", tone(wood, 0.8), yaw);
  }
  const su = (h01(c, id, 3) - 0.5) * 0.4 * hu;
  B(c, f, u + su, v, 0.018, hv + 0.008, y0, y1, "rust", IRON, yaw);
}

function crates(c: Ctx, f: Fr, id: number): void {
  const j = (k: number): number => h01(c, id, k);
  crate(c, f, -0.38, (j(1) - 0.5) * 0.04, 0.36, 0.4, 0, 0.52, (j(2) - 0.5) * 0.08, id + 1);
  crate(c, f, 0.38, (j(3) - 0.5) * 0.04, 0.36, 0.4, 0, 0.48 + 0.04 * j(4), (j(5) - 0.5) * 0.08, id + 2);
  const top = 1.05;
  const sU = (j(6) - 0.5) * 0.4;
  crate(c, f, sU, (j(7) - 0.5) * 0.05, 0.34, 0.38, 0.52, top, (j(8) - 0.5) * 0.2, id + 3);
}

function timber(c: Ctx, f: Fr, id: number): void {
  const j = (k: number): number => h01(c, id, k);
  const rows: { y: number; r: number; vs: number[] }[] = [
    { y: 0.14, r: 0.14, vs: [-0.3, 0, 0.3] },
    { y: 0.4, r: 0.12, vs: [-0.15, 0.15] },
    { y: 0.6, r: 0.1, vs: [0] },
  ];
  let n = 0;
  for (const row of rows) {
    for (const v of row.vs) {
      const a = -1.4 + 0.3 * j(10 + n);
      const b = 1.4 - 0.3 * j(20 + n);
      pole(c, P(f, a, v, row.y), P(f, b, v, row.y + (j(30 + n) - 0.5) * 0.01), row.r, 7, "planks_weathered", woodAlbedo(c, id + n), WEAR);
      n++;
    }
  }
}

function bench(c: Ctx, f: Fr, id: number): void {
  const j = (k: number): number => h01(c, id, k);
  const wood = woodAlbedo(c, id);
  for (const su of [-1, 1]) for (const sv of [-1, 1]) B(c, f, su * 0.85, sv * 0.3, 0.05, 0.05, 0, 0.78, "planks_weathered", tone(wood, 0.85));
  B(c, f, 0, 0, 0.8, 0.02, 0.28, 0.32, "planks_weathered", tone(wood, 0.8));
  B(c, f, 0, -0.2, 0.95, 0.2, 0.78, 0.84, "planks_weathered", wood);
  B(c, f, 0, 0.2, 0.95, 0.2, 0.78, 0.835, "planks_weathered", tone(wood, 1.1));
  // A hammer, a tin and a drill steel on it (all inside the top's footprint, under the relic's 0.9 m).
  const hu = -0.5 + 0.2 * j(2);
  const hvv = -0.2 + 0.4 * j(3);
  pole(c, P(f, hu, hvv, 0.852), P(f, hu + 0.3, hvv + 0.03, 0.852), 0.014, 5, "planks_weathered", tone(wood, 1.15));
  B(c, f, hu + 0.3, hvv + 0.03, 0.025, 0.04, 0.84, 0.895, "metal_aged", DARK, 0.1);
  const tu = 0.35 + 0.35 * j(4);
  pole(c, P(f, tu, 0.22, 0.84), P(f, tu, 0.22, 0.895), 0.05, 8, "metal_aged", TIN, WEAR);
  pole(c, P(f, -0.8, -0.05, 0.852), P(f, 0.0 + 0.2 * j(5), 0.05, 0.852), 0.013, 5, "metal_aged", DARK);
}

function kegs(c: Ctx, f: Fr, id: number): void {
  const j = (k: number): number => h01(c, id, k);
  const keg = (u: number, v: number, r: number, h: number, n: number): void => {
    pole(c, P(f, u, v, 0.01), P(f, u, v, h), r, 10, "planks_weathered", woodAlbedo(c, id + n), WEAR);
    for (const k of [0.15, 0.4, 0.62, 0.85]) {
      const y = h * k;
      pole(c, P(f, u, v, y), P(f, u, v, y + 0.035), r + 0.012, 10, "rust", IRON, WEAR);
    }
  };
  keg(-0.31, -0.12 + 0.02 * j(1), 0.22, 0.75, 1);
  keg(0.31, 0.1 + 0.02 * j(2), 0.22, 0.6 + 0.08 * j(3), 2);
  if (j(4) > 0.4) keg(0.0, 0.24, 0.11, 0.45, 3);
}

function barrow(c: Ctx, f: Fr, id: number): void {
  const j = (k: number): number => h01(c, id, k);
  const wood = woodAlbedo(c, id);
  // Wheel at the front, axle across; the tray; two handles that end on legs at the back.
  pole(c, P(f, 0.58, -0.07, 0.2), P(f, 0.58, 0.07, 0.2), 0.2, 10, "metal_aged", DARK, WEAR);
  B(c, f, 0.12, 0, 0.45, 0.29, 0.3, 0.42, "planks_weathered", wood);
  B(c, f, 0.12, 0, 0.42, 0.26, 0.42, 0.5, "planks_weathered", tone(wood, 0.7));
  if (j(1) > 0.5) B(c, f, 0.1 + 0.1 * j(2), 0, 0.3, 0.2, 0.5, 0.55, "gravel", [0.22, 0.2, 0.18]);
  for (const sv of [-1, 1]) {
    pole(c, P(f, 0.58, sv * 0.1, 0.2), P(f, -0.65, sv * 0.24, 0.6), 0.022, 5, "planks_weathered", tone(wood, 1.1));
    pole(c, P(f, -0.65, sv * 0.24, 0.6), P(f, -0.75, sv * 0.24, 0.62), 0.03, 6, "planks_weathered", tone(wood, 1.1));
    pole(c, P(f, -0.55, sv * 0.24, 0.55), P(f, -0.55, sv * 0.24, 0.0), 0.022, 5, "planks_weathered", tone(wood, 0.9));
  }
}

function car(c: Ctx, f: Fr, id: number): void {
  const j = (k: number): number => h01(c, id, k);
  const hu = 0.93;
  const hv = 0.46;
  // The stub: two short rails and three ties under them.
  for (const sv of [-1, 1]) {
    const a = P(f, -0.95, sv * (GAUGE / 2), 0.135);
    const b = P(f, 0.95, sv * (GAUGE / 2), 0.135);
    c.footing?.rail(a, b);
    pole(c, a, b, 0.032, 5, "metal_aged", IRON, WEAR);
  }
  for (const u of [-0.62, 0, 0.62]) B(c, f, u + (j(1) - 0.5) * 0.06, 0, 0.44, 0.045, 0, 0.09, "planks_weathered", woodAlbedo(c, id + u * 10), Math.PI / 2 + (j(2) - 0.5) * 0.08);
  // Body: a tapering tub, open at the top.
  const y0 = 0.32;
  const y1 = 0.98;
  const tb = 0.78;
  const q = (u: number, v: number, y: number): Vec3 => P(f, u, v, y);
  const rust: Rgb = [0.17, 0.095, 0.06];
  const sf = (n: Vec3): ReturnType<typeof surf> => surf(c, "metal_aged", rust, n, [0, 1, 0], WEAR);
  const hint = (u: number, v: number): Vec3 => [f.as * u - f.ad * v, 0, f.ad * u + f.as * v];
  face(c, [q(hu * tb, -hv * tb, y0), q(hu * tb, hv * tb, y0), q(hu, hv, y1), q(hu, -hv, y1)], hint(1, 0), sf([f.as, 0, f.ad]));
  face(c, [q(-hu * tb, hv * tb, y0), q(-hu * tb, -hv * tb, y0), q(-hu, -hv, y1), q(-hu, hv, y1)], hint(-1, 0), sf([f.as, 0, f.ad]));
  face(c, [q(-hu * tb, hv * tb, y0), q(hu * tb, hv * tb, y0), q(hu, hv, y1), q(-hu, hv, y1)], hint(0, 1), sf([f.as, 0, f.ad]));
  face(c, [q(hu * tb, -hv * tb, y0), q(-hu * tb, -hv * tb, y0), q(-hu, -hv, y1), q(hu, -hv, y1)], hint(0, -1), sf([f.as, 0, f.ad]));
  // A rim band and the ore heaped in it (two facets and some lumps), the top of it at 1.12 m.
  B(c, f, 0, 0, hu + 0.01, hv + 0.01, y1 - 0.06, y1, "rust", IRON);
  const ore = surf(c, "gravel", [0.27, 0.25, 0.22], [1, 0, 0], [0, 0, 1], WEAR);
  const top = y1 - 0.06;
  face(c, [q(-hu + 0.08, -hv + 0.08, top), q(hu - 0.08, -hv + 0.08, top + 0.05), q(hu - 0.2, 0, top + 0.14), q(-hu + 0.2, 0, top + 0.1)], [0, 1, 0], ore);
  face(c, [q(-hu + 0.08, hv - 0.08, top), q(-hu + 0.2, 0, top + 0.1), q(hu - 0.2, 0, top + 0.14), q(hu - 0.08, hv - 0.08, top + 0.05)], [0, 1, 0], ore);
  for (let k = 0; k < 3; k++) {
    const w = q((j(10 + k) - 0.5) * 1.2, (j(20 + k) - 0.5) * 0.4, 0);
    stone(c, w[0], top + 0.12, w[2], 0.08 + 0.04 * j(30 + k), 0.04, 0.07, id * 7 + k + 9000, 0.9);
  }
  // Wheels on the rails and two axles.
  for (const su of [-1, 1]) {
    pole(c, q(su * 0.5, -hv * 0.62, 0.26), q(su * 0.5, hv * 0.62, 0.26), 0.022, 5, "metal_aged", DARK);
    for (const sv of [-1, 1]) pole(c, q(su * 0.5, sv * (GAUGE / 2 + 0.03), 0.27), q(su * 0.5, sv * (GAUGE / 2 - 0.05), 0.27), 0.1, 8, "metal_aged", DARK, WEAR);
  }
}

function rails(c: Ctx, f: Fr, id: number): void {
  const j = (k: number): number => h01(c, id, k);
  for (const u of [-0.95, 0.45]) B(c, f, u + (j(1) - 0.5) * 0.1, 0, 0.27, 0.05, 0, 0.07, "planks_weathered", woodAlbedo(c, id + u * 10), Math.PI / 2);
  const rows: { y: number; vs: number[] }[] = [
    { y: 0.105, vs: [-0.13, 0, 0.13] },
    { y: 0.175, vs: [-0.065, 0.065] },
    { y: 0.245, vs: [0] },
  ];
  let n = 0;
  for (const row of rows) {
    for (const v of row.vs) {
      const a = -1.6 + 0.3 * j(10 + n);
      const b = 1.6 - 0.3 * j(20 + n);
      pole(c, P(f, a, v, row.y), P(f, b, v, row.y), 0.034, 5, "metal_aged", tone(IRON, 0.9 + 0.2 * j(30 + n)), WEAR);
      n++;
    }
  }
}

// ---------------------------------------------------------------------------------------------------------------- thin dressing

/** The frame of a plain passage cell: its middle, the unit direction along it, and the wall on side `sg` (+1 or -1) of it. */
type Cell = { s: number; d: number; us: number; ud: number; sg: number };

/** A point `u` along the cell, `q` toward the wall, `y` up. */
const W = (k: Cell, u: number, q: number, y: number): Vec3 => [k.s + k.us * u - k.ud * k.sg * q, y, k.d + k.ud * u + k.us * k.sg * q];

/** A box in the cell's frame: `au`, `aq` the box's long axis in (along, toward the wall) terms. */
function wbox(c: Ctx, k: Cell, u: number, q: number, au: number, aq: number, hu: number, hv: number, y0: number, y1: number, layer: LayerName, albedo: Rgb): void {
  const w = W(k, u, q, 0);
  const ax = k.us * au - k.ud * k.sg * aq;
  const ad = k.ud * au + k.us * k.sg * aq;
  obox(c, w[0], w[2], ax, ad, hu, hv, y0, y1, layer, albedo, WEAR as never);
}

// Half a cell is the passage's half width (`PASSAGE_HALF` in dress.ts, which imports this file: its constants are not ready when this one loads).
const WALL = MAZE_CELL / 2 - 0.05;

function tool(c: Ctx, k: Cell, id: number): void {
  const j = (n: number): number => h01(c, id, n);
  const u = (j(40) < 0.5 ? -1 : 1) * (0.5 + 0.7 * j(41));
  const wood = woodAlbedo(c, id);
  const kind = floor(j(42) * 4);
  const lean = (top: number): [Vec3, Vec3] => [W(k, u, WALL - 0.17, 0.02), W(k, u, WALL, top)];
  if (kind === 0) {
    const [a, b] = lean(1.15);
    pole(c, a, b, 0.017, 5, "planks_weathered", wood);
    pole(c, W(k, u - 0.17, WALL, 1.15), W(k, u + 0.17, WALL, 1.17), 0.022, 5, "metal_aged", IRON, WEAR);
  } else if (kind === 1) {
    const [a, b] = lean(1.2);
    pole(c, W(k, u, WALL - 0.14, 0.3), b, 0.017, 5, "planks_weathered", wood);
    wbox(c, k, u, WALL - 0.17, 1, 0, 0.09, 0.008, 0.02, 0.32, "metal_aged", IRON);
    void a;
  } else if (kind === 2) {
    for (const s2 of [-1, 1]) pole(c, W(k, u + s2 * 0.05, WALL - 0.17, 0.02), W(k, u + s2 * 0.06, WALL, 1.1 + 0.2 * j(43 + s2)), 0.013, 5, "metal_aged", DARK);
  } else {
    const [a, b] = lean(1.05);
    pole(c, W(k, u, WALL - 0.17, 0.1), b, 0.017, 5, "planks_weathered", wood);
    wbox(c, k, u, WALL - 0.17, 1, 0, 0.09, 0.05, 0.0, 0.1, "metal_aged", DARK);
    void a;
  }
}

function lantern(c: Ctx, k: Cell, id: number): void {
  const j = (n: number): number => h01(c, id, n);
  const u = (j(40) < 0.5 ? -1 : 1) * (0.5 + 0.6 * j(41));
  const q = WALL - 0.06;
  pole(c, W(k, u, WALL, 1.66), W(k, u, WALL - 0.07, 1.64), 0.009, 4, "metal_aged", DARK);
  if (j(42) < 0.6) {
    pole(c, W(k, u, q, 1.64), W(k, u, q, 1.55), 0.005, 4, "metal_aged", DARK);
    wbox(c, k, u, q, 1, 0, 0.055, 0.055, 1.33, 1.53, "metal_aged", tone(DARK, 1.1));
    wbox(c, k, u, q, 1, 0, 0.065, 0.065, 1.53, 1.56, "metal_aged", IRON);
    wbox(c, k, u, q, 1, 0, 0.065, 0.065, 1.3, 1.33, "metal_aged", IRON);
  } else {
    pole(c, W(k, u, q, 1.64), W(k, u, q, 1.5), 0.005, 4, "metal_aged", DARK);
    pole(c, W(k, u, q, 1.38), W(k, u, q, 1.5), 0.045, 8, "metal_aged", TIN, WEAR);
    pole(c, W(k, u, q, 1.5), W(k, u, q, 1.58), 0.01, 4, "planks_peeling", [0.35, 0.33, 0.28]);
  }
}

function coat(c: Ctx, k: Cell, id: number): void {
  const j = (n: number): number => h01(c, id, n);
  const u = (j(40) < 0.5 ? -1 : 1) * (0.5 + 0.5 * j(41));
  const cloth: Rgb[] = [[0.11, 0.1, 0.085], [0.08, 0.09, 0.11], [0.15, 0.12, 0.08]];
  const col = cloth[floor(j(42) * 3)] as Rgb;
  const q = WALL - 0.04;
  pole(c, W(k, u, WALL, 1.78), W(k, u, WALL - 0.08, 1.76), 0.01, 4, "metal_aged", DARK);
  wbox(c, k, u, q, 1, 0, 0.2, 0.04, 0.95, 1.7, "planks_peeling", col);
  for (const s2 of [-1, 1]) wbox(c, k, u + s2 * 0.26, q, 1, 0, 0.065, 0.04, 0.82, 1.62, "planks_peeling", tone(col, 0.9));
  wbox(c, k, u, q, 1, 0, 0.11, 0.05, 1.6, 1.74, "planks_peeling", tone(col, 1.1));
}

function pail(c: Ctx, k: Cell, id: number): void {
  const j = (n: number): number => h01(c, id, n);
  const u = (j(40) < 0.5 ? -1 : 1) * (0.5 + 0.8 * j(41));
  const q = WALL - 0.1;
  pole(c, W(k, u, q, 0.0), W(k, u, q, 0.17), 0.095, 9, "metal_aged", TIN, WEAR);
  pole(c, W(k, u, q, 0.17), W(k, u, q, 0.2), 0.1, 9, "metal_aged", tone(TIN, 0.85), WEAR);
  pole(c, W(k, u - 0.09, q, 0.19), W(k, u + 0.09, q, 0.3), 0.007, 4, "metal_aged", DARK);
}

function board(c: Ctx, k: Cell, id: number): void {
  const j = (n: number): number => h01(c, id, n);
  const u = (j(40) < 0.5 ? -1 : 1) * (0.5 + 0.45 * j(41));
  const wood = woodAlbedo(c, id);
  const q = WALL - 0.03;
  wbox(c, k, u, q, 1, 0, 0.42, 0.02, 1.0, 1.22, "planks_weathered", wood);
  wbox(c, k, u, q, 1, 0, 0.42, 0.02, 1.22, 1.46, "planks_weathered", tone(wood, 0.92));
  // The paint: a band and an arrow on the face toward the track.
  const paint: Rgb = j(42) < 0.5 ? [0.2, 0.05, 0.04] : [0.22, 0.17, 0.05];
  const dir = j(43) < 0.5 ? -1 : 1;
  const qf = q - 0.022;
  const surface = surf(c, "planks_peeling", paint, [k.us, 0, k.ud], [0, 1, 0], WEAR);
  const hint: Vec3 = [k.ud * k.sg, 0, -k.us * k.sg];
  face(c, [W(k, u - 0.36 * dir, qf, 1.17), W(k, u + 0.1 * dir, qf, 1.17), W(k, u + 0.1 * dir, qf, 1.29), W(k, u - 0.36 * dir, qf, 1.29)], hint, surface);
  face(c, [W(k, u + 0.08 * dir, qf, 1.08), W(k, u + 0.38 * dir, qf, 1.23), W(k, u + 0.08 * dir, qf, 1.38)], hint, surface);
}

function ladder(c: Ctx, k: Cell, id: number): void {
  const j = (n: number): number => h01(c, id, n);
  const u = (j(40) - 0.5) * 0.5;
  const wood = woodAlbedo(c, id);
  const q1 = WALL - 0.04;
  const q2 = WALL - 0.34;
  for (const q of [q1, q2]) wbox(c, k, u, q, 1, 0, 0.9, 0.022, 0, 0.05, "planks_peeling", wood);
  for (let r = 0; r < 6; r++) {
    if (r === 3 && j(41) < 0.4) continue;
    wbox(c, k, u - 0.75 + r * 0.3, (q1 + q2) / 2, 0, 1, 0.15, 0.016, 0.0, 0.035, "planks_peeling", tone(wood, 0.9));
  }
}

function spill(c: Ctx, k: Cell, id: number): void {
  const j = (n: number): number => h01(c, id, n);
  const u0 = (j(40) - 0.5) * 0.8;
  for (let n = 0; n < 6; n++) {
    const out = j(50 + n);
    const q = WALL - 0.1 - 0.45 * out;
    const u = u0 + (j(60 + n) - 0.5) * (0.4 + 1.1 * out);
    const sz = 0.05 + 0.06 * (1 - out) * j(70 + n);
    const w = W(k, u, q, 0);
    stone(c, w[0], sz * 0.6, w[2], sz, sz * 0.6, sz * 0.9, id * 11 + n + 9500, 0.85 + 0.2 * j(80 + n));
  }
}

/** A flanged joint and a hand valve on the pipe. */
function pipe(c: Ctx, k: Cell, id: number): void {
  const y = 1.62;
  const q = WALL - 0.075;
  const paint: Rgb = [0.15, 0.13, 0.1];
  pole(c, W(k, -1.5, q, y), W(k, 1.5, q, y), 0.045, 8, "metal_aged", paint, WEAR);
  for (const u of [-0.9, 0.85]) wbox(c, k, u, q + 0.035, 1, 0, 0.03, 0.04, y - 0.05, y + 0.05, "metal_aged", DARK);
  pole(c, W(k, 1.02, q, y), W(k, 1.08, q, y), 0.07, 8, "rust", IRON, WEAR);
  if (h01(c, id, 312) < 0.14) {
    pole(c, W(k, -0.45, q, y), W(k, -0.45, q, y + 0.26), 0.02, 5, "rust", IRON, WEAR);
    pole(c, W(k, -0.45, q, y + 0.26), W(k, -0.45, q, y + 0.285), 0.075, 8, "rust", IRON, WEAR);
    pole(c, W(k, -0.51, q, y), W(k, -0.39, q, y), 0.065, 8, "metal_aged", DARK, WEAR);
  }
}

/** Metres from `(s, d)` to the nearest of the solid or special places the dressing keeps clear of. */
function nearAny(c: Ctx, s: number, d: number): boolean {
  const w = c.maze.descent;
  if (!w) return false;
  const near = (x: number, z: number, r: number): boolean => (s - x) * (s - x) + (d - z) * (d - z) < r * r;
  for (const b of w.crawls ?? []) if (near(b.s, b.d, 4)) return true;
  for (const b of w.gates) if (near(b.s, b.d, 4)) return true;
  for (const b of w.landings) if (near(b.s, b.d, 4)) return true;
  for (const b of w.beams) if (near(b.s, b.d, 3)) return true;
  for (const b of w.stacks) if (near(b.s, b.d, 3)) return true;
  for (const b of w.machines) if (near(b.s, b.d, 3)) return true;
  for (const b of w.relics ?? []) if (near(b.s, b.d, 2.5)) return true;
  for (const b of w.vaults) if (near(b.s, b.d, 5)) return true;
  return false;
}

function dressPassages(c: Ctx): void {
  const m = c.maze;
  const hl = m.haulage;
  const w = m.descent;
  const cells: (Cell | null)[] = hl.map(() => null);
  for (let k = 3; k < hl.length - 1; k++) {
    const a = cellOf(m.cols, hl[k - 1] as number);
    const b = cellOf(m.cols, hl[k] as number);
    const e = cellOf(m.cols, hl[k + 1] as number);
    if (kindAt(m, b.c, b.r) !== HAULAGE) continue;
    const alongS = b.r === a.r && b.r === e.r && a.c !== b.c && e.c !== b.c;
    const alongD = b.c === a.c && b.c === e.c && a.r !== b.r && e.r !== b.r;
    if (!alongS && !alongD) continue;
    // Both cells beside it (across the track) are solid rock.
    if (alongS ? kindAt(m, b.c, b.r - 1) !== 0 || kindAt(m, b.c, b.r + 1) !== 0 : kindAt(m, b.c - 1, b.r) !== 0 || kindAt(m, b.c + 1, b.r) !== 0) continue;
    const s = cs(b.c);
    const d = cs(b.r);
    if (w && (inFissure(w, s, d) || dipDepth(w, s, d) > 0 || nearAny(c, s, d))) continue;
    // No dip or fissure in the cell's reach either.
    if (w && [-1.4, 1.4].some((o) => (alongS ? inFissure(w, s + o, d) || dipDepth(w, s + o, d) > 0 : inFissure(w, s, d + o) || dipDepth(w, s, d + o) > 0))) continue;
    const dir = alongS ? Math.sign(b.c - a.c) : Math.sign(b.r - a.r);
    cells[k] = { s, d, us: alongS ? dir : 0, ud: alongS ? 0 : dir, sg: 1 };
  }
  // Pipe runs: unbroken stretches of plain cells in one direction; a run starts a pipe by chance and keeps it to its end.
  let on = false;
  let pipeSg = 1;
  for (let k = 0; k < hl.length; k++) {
    const cell = cells[k];
    const prev = cells[k - 1];
    if (!cell) {
      on = false;
      continue;
    }
    if (!prev || prev.us !== cell.us || prev.ud !== cell.ud) {
      on = h01(c, k, 311) < 0.55;
      pipeSg = h01(c, k, 310) < 0.5 ? -1 : 1;
    }
    const id = 20000 + k;
    if (on) pipe(c, { ...cell, sg: pipeSg }, id);
    if (h01(c, k, 300) >= 0.3) continue;
    const kind = floor(h01(c, k, 302) * 7);
    const high = kind === 1 || kind === 2 || kind === 4;
    const sg = on && high ? -pipeSg : h01(c, k, 301) < 0.5 ? -1 : 1;
    const cl: Cell = { ...cell, sg };
    if (kind === 0) tool(c, cl, id);
    else if (kind === 1) lantern(c, cl, id);
    else if (kind === 2) coat(c, cl, id);
    else if (kind === 3) pail(c, cl, id);
    else if (kind === 4) board(c, cl, id);
    else if (kind === 5) ladder(c, cl, id);
    else spill(c, cl, id);
  }
}

/** Draws the relics and the thin dressing. */
export function relics(c: Ctx): void {
  const list: readonly Relic[] | undefined = c.maze.descent?.relics;
  if (list) {
    list.forEach((r, n) => {
      const f: Fr = { s: r.s, d: r.d, as: r.ax, ad: r.ad };
      const id = 30000 + n * 17 + floor(abs(r.s + r.d) * 3);
      switch (r.kind) {
        case "crates": crates(c, f, id); break;
        case "timber": timber(c, f, id); break;
        case "bench": bench(c, f, id); break;
        case "kegs": kegs(c, f, id); break;
        case "barrow": barrow(c, f, id); break;
        case "car": car(c, f, id); break;
        case "rails": rails(c, f, id); break;
      }
    });
  }
  if (c.maze.descent) dressPassages(c);
}
