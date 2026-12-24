/**
 * The Red Hunt's moon: where it stands, and the shadows the firs throw from it onto the floor. The engine has no shadow map on any tier, so the
 * firs' shadows are worked out here and baked into the floor's vertex colour (`floor.ts` multiplies by `shadeAt`); the moon's light on the
 * meshes is a directional light the scene adds (`renderer.ts`).
 *
 * Axes: the live game (`wood/view.ts`) is three.js with its z the world's z negated, and its moon stands at (12, 26, -24) from what it lights.
 * This scene uses the world's x and z as the engine's x and z (`redWorld.ts`), so the same moon is at (12, 26, +24) here: the same side of the
 * wood, seen from the same place. The shadows fall the other way on the ground: away from the moon, along (-12, -24).
 *
 * The shadow of a fir is a real projection of its shape on to the level floor along the moon's rays. A point at height `h` casts its shadow
 * `h * SLOPE` along the ground, away from the moon, where `SLOPE` is the horizontal part of `MOON_DIR` over its vertical part. The crown is an
 * upright ellipsoid (the model's radius times the fir's width, between its lowest and highest foliage), so its shadow is an ellipse: centred
 * where the crown's middle projects, as wide as the crown, and as long, along the moon's ground direction, as the crown plus half its height
 * times `SLOPE`. The trunk's shadow is a strip as wide as the trunk from the foot to where the lowest foliage projects. Foliage is not solid:
 * light adds up multiplicatively, so each shadow passes a share of the light (`MOON_CROWN_PASS`, `MOON_TRUNK_PASS`) and a point under several is
 * as dark as their product, never below `MOON_SHADE_FLOOR`.
 */
import type { Point } from "../../wood/region.js";
import { CROWN_BOTTOM, CROWN_RADIUS, CROWN_TOP, FIR_SINK, type Fir, type Wood } from "./wood.js";

/** The unit vector pointing to the moon, in this scene's axes (about 44 degrees up). */
const RAW = [12, 26, 24] as const;
const LEN = Math.hypot(RAW[0], RAW[1], RAW[2]);
export const MOON_DIR = { x: RAW[0] / LEN, y: RAW[1] / LEN, z: RAW[2] / LEN } as const;
/** The key light's colour (the live game's `0x9babcf`). */
export const MOON_COLOUR = 0x9babcf;

/** Ground run of a shadow per metre of height, and the unit vector of the ground direction a shadow falls along (away from the moon). */
export const MOON_SLOPE = Math.hypot(MOON_DIR.x, MOON_DIR.z) / MOON_DIR.y;
const GX = -MOON_DIR.x / Math.hypot(MOON_DIR.x, MOON_DIR.z), GZ = -MOON_DIR.z / Math.hypot(MOON_DIR.x, MOON_DIR.z);

/** The share of the moon's light a crown passes at the middle of its shadow, and the width over which it feathers to 1 at the ellipse's edge, metres. */
export const MOON_CROWN_PASS = 0.55;
export const MOON_FEATHER = 0.8;
/** The share a trunk's strip passes, and its soft edge, metres. */
export const MOON_TRUNK_PASS = 0.3;
export const MOON_TRUNK_FEATHER = 0.25;
/** The least light a point under any number of shadows gets. */
export const MOON_SHADE_FLOOR = 0.35;

/** The side of a bucket of the shadow grid, metres. */
const BUCKET = 4;

const smooth = (t: number): number => {
  const c = t <= 0 ? 0 : t >= 1 ? 1 : t;
  return c * c * (3 - 2 * c);
};

/** The shadows' numbers, a fir to eight floats: foot x, z; crown centre x, z; its half-length and half-width; trunk length and radius. */
const STRIDE = 8;
type Shadows = { data: Float64Array; grid: Map<number, number[]> };
const cache = new WeakMap<Wood, Shadows>();
const key = (i: number, j: number): number => (i + 4096) * 8192 + (j + 4096);

function build(wood: Wood): Shadows {
  const firs: Fir[] = [];
  for (const c of wood.cells) for (const f of c.firs) firs.push(f);
  const data = new Float64Array(firs.length * STRIDE);
  const grid = new Map<number, number[]>();
  firs.forEach((f, n) => {
    // Heights above the floor of the crown's lowest and highest foliage (the fir stands sunk in the ground).
    const lo = Math.max(0, CROWN_BOTTOM * f.height - FIR_SINK), hi = CROWN_TOP * f.height - FIR_SINK;
    const mid = (lo + hi) / 2, half = (hi - lo) / 2;
    const R = CROWN_RADIUS * f.width, A = R + half * MOON_SLOPE;
    const cx = f.x + GX * mid * MOON_SLOPE, cz = f.z + GZ * mid * MOON_SLOPE;
    data.set([f.x, f.z, cx, cz, A, R, lo * MOON_SLOPE, f.r], n * STRIDE);
    // The ellipse's box, and the trunk's foot, in buckets.
    const ex = Math.hypot(A * GX, R * GZ), ez = Math.hypot(A * GZ, R * GX);
    const x0 = Math.min(cx - ex, f.x - f.r - MOON_TRUNK_FEATHER), x1 = Math.max(cx + ex, f.x + f.r);
    const z0 = Math.min(cz - ez, f.z - f.r - MOON_TRUNK_FEATHER), z1 = Math.max(cz + ez, f.z + f.r);
    for (let i = Math.floor(x0 / BUCKET); i <= Math.floor(x1 / BUCKET); i++) {
      for (let j = Math.floor(z0 / BUCKET); j <= Math.floor(z1 / BUCKET); j++) {
        const k = key(i, j), at = grid.get(k);
        if (at === undefined) grid.set(k, [n]);
        else at.push(n);
      }
    }
  });
  return { data, grid };
}

/** The moon's light reaching the floor at `p`, 0.35 to 1: 1 in the open, the product of what each crown and trunk shadow over it passes. */
export function shadeAt(wood: Wood, p: Point): number {
  let s = cache.get(wood);
  if (s === undefined) {
    s = build(wood);
    cache.set(wood, s);
  }
  const at = s.grid.get(key(Math.floor(p.x / BUCKET), Math.floor(p.z / BUCKET)));
  if (at === undefined) return 1;
  const d = s.data;
  let light = 1;
  for (const n of at) {
    const o = n * STRIDE;
    // The crown: the point's place along and across the shadow's ellipse; `1 - q` is how far in it is, from 0 at the edge to 1 at the middle.
    const px = p.x - (d[o + 2] as number), pz = p.z - (d[o + 3] as number);
    const A = d[o + 4] as number, R = d[o + 5] as number;
    const u = (px * GX + pz * GZ) / A, v = (-px * GZ + pz * GX) / R;
    const q = Math.hypot(u, v);
    if (q < 1) {
      // The feather is a distance in metres to the ellipse's edge: the point is `q` of the way out along its own direction, so the edge is the ellipse's radius that way (the
      // point's distance over `q`) less the point's distance. At the middle there is no direction, and the edge is at least `R` off.
      const rho = Math.hypot(px, pz), edge = q < 1e-9 ? R : rho / q - rho;
      light *= 1 - (1 - MOON_CROWN_PASS) * smooth(edge / MOON_FEATHER);
    }
    // The trunk: the strip from the foot along the ground to where the lowest foliage projects.
    const fx = p.x - (d[o] as number), fz = p.z - (d[o + 1] as number);
    const len = d[o + 6] as number, r = d[o + 7] as number;
    const along = Math.max(0, Math.min(len, fx * GX + fz * GZ));
    const off = Math.hypot(fx - GX * along, fz - GZ * along);
    if (off < r) light *= 1 - (1 - MOON_TRUNK_PASS) * smooth((r - off) / MOON_TRUNK_FEATHER);
  }
  return light < MOON_SHADE_FLOOR ? MOON_SHADE_FLOOR : light;
}
