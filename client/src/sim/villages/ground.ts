/**
 * A village's ground, mask and gravel. Under every building and a `VG_APRON` m apron round it, under each parking strip, the side street's gravel and each front path (and its pad) the ground is the road's own plane (the engine's grade line at x, level
 * across: `villagePlaneAt`) laid over the place's ground with a cubic ease to the natural ground over `VG_BLEND` m, as a turnout's lot is (`valleyStops/ground.ts`, which explains why this is exact: the engine lays the road's corridor
 * last, `w g + (1 - w) S`, so with `S = staged + k (g - staged)` the final ground is exactly `g` where `k` is 1 and the natural ground beyond the blend). The weight is taken over the euclidean distance in the world to the nearest of the
 * village's oriented rectangles (each expanded by its own pad), so the partials are the distance's unit direction and the grade's slope along x.
 *
 * Simulation code: `+ - * /`, `floor`, `abs`, `min`, `max`, `sqrt` only. Nothing is allocated per sample once the village is made (`test/villages/noAlloc.test.ts`): the place asked is written to `ASK`, the rectangle's distance is
 * left in `D`, and the helpers take the record alone. Away from a village the whole cost is `heldVillage`'s valley test and a box test.
 */
import type { FeatureMask } from "@csarkosh/engine/sim/features";
import { ROAD_BED_HALF } from "@csarkosh/engine/sim/road";
import { readingSite } from "../town/reading.js";
import {
  VG_APRON, VG_BLEND, VG_CLUTTER_RAMP, VG_CLUTTER_SHUT, VG_PARK_TREE_SHUT, VG_PATH_BAND, VG_PATH_PAD, VG_PATH_RAMP, VG_PATH_W, VG_TREE_RAMP, VG_TREE_SHUT,
  VH_FLAT,
} from "../town/villageTuning.js";
import { readingWithoutStops } from "../roadside/reading.js";
import { ASK, heldVillage } from "./lookup.js";
import { NODES, RECT_BUILDING, RECT_PARKING, RECT_PATH, RECT_STREET, RECT_STRIDE, SITE_HIGHWAY, type Village } from "./record.js";

const abs = Math.abs;
const floor = Math.floor;
const sqrt = Math.sqrt;

/** Where `villageGroundInto` leaves the ground with the village laid over it (height, then the partials in x and z). Read at once. */
export const VILLAGE_GROUND_R = new Float64Array(3);

/** The nearest graded shape so far in `villageGroundInto`: its distance (less its pad) and the unit direction away from it. Registers, not locals: a number that is a whole number at one turn of the loop and a fraction at the next is a number on the heap. */
const NEAR = new Float64Array(3);

/** What `rectDistance` leaves: the distance from the place asked to the rectangle (0 inside it) and the unit direction away from it (x, z). */
const D = new Float64Array(3);

/** Leaves in `D` the distance from (x, z) to rectangle `i` of `v` and the direction away from it. */
function rectDistance(v: Village, i: number, x: number, z: number): void {
  const o = i * RECT_STRIDE;
  const ux = v.rects[o + 2] as number;
  const uz = v.rects[o + 3] as number;
  const dx = x - (v.rects[o] as number);
  const dz = z - (v.rects[o + 1] as number);
  const lu = dx * ux + dz * uz;
  const lv = dx * uz - dz * ux;
  const hu = v.rects[o + 4] as number;
  const hv = v.rects[o + 5] as number;
  const eu = lu < -hu ? lu + hu : lu > hu ? lu - hu : 0;
  const ev = lv < -hv ? lv + hv : lv > hv ? lv - hv : 0;
  const d2 = eu * eu + ev * ev;
  if (d2 === 0) {
    D[0] = 0;
    D[1] = 0;
    D[2] = 0;
    return;
  }
  const d = sqrt(d2);
  D[0] = d;
  // The direction in the world: `eu` along (ux, uz), `ev` along (uz, -ux).
  D[1] = (eu * ux + ev * uz) / d;
  D[2] = (eu * uz - ev * ux) / d;
}

/**
 * The place's ground with a village laid over it: `sh`, `sdx`, `sdz` are the ground the stages before this one leave (height and slopes) at (x, z). Leaves the result in `VILLAGE_GROUND_R` and answers true; answers false, writing
 * nothing, where the staged ground stands: no village's reach holds the point, or it is farther than the blend from every rectangle, or the ground is being read for the town's site or the stops' walk.
 */
export function villageGroundInto(seed: number, x: number, z: number, sh: number, sdx: number, sdz: number): boolean {
  if (readingWithoutStops() || readingSite()) return false;
  ASK[0] = x;
  ASK[1] = z;
  const v = heldVillage(seed);
  if (v === null) return false;
  if (x < v.xLo || x > v.xHi || z < v.zLo || z > v.zHi) return false;
  if (v.site === SITE_HIGHWAY) return highwayGroundInto(v, x, z, sh, sdx, sdz);
  NEAR[0] = VG_BLEND;
  NEAR[1] = 0;
  NEAR[2] = 0;
  for (let i = 0; i < v.rectCount; i++) {
    const o = i * RECT_STRIDE;
    const r = v.rects[o + 7] as number;
    const px = x - (v.rects[o] as number);
    const pz = z - (v.rects[o + 1] as number);
    if (px * px + pz * pz > r * r) continue;
    rectDistance(v, i, x, z);
    const kind = v.rects[o + 6] as number;
    const pad = kind === RECT_BUILDING ? VG_APRON : kind === RECT_PATH ? VG_PATH_PAD : 0;
    const d = (D[0] as number) > pad ? (D[0] as number) - pad : 0;
    if (d < (NEAR[0] as number)) {
      NEAR[0] = d;
      NEAR[1] = D[1] as number;
      NEAR[2] = D[2] as number;
    }
  }
  const best = NEAR[0] as number;
  if (best >= VG_BLEND) return false;
  const gx = NEAR[1] as number;
  const gz = NEAR[2] as number;
  const u = best / VG_BLEND;
  const k = 1 - u * u * (3 - 2 * u);
  const dk = (-6 * u * (1 - u)) / VG_BLEND;
  // The plane: the grade line at x, linear between the road's nodes, level across.
  const s = x - v.nx0;
  const j = floor(s);
  const n = j < 0 ? 0 : j > NODES - 2 ? NODES - 2 : j;
  const g0 = v.g[n] as number;
  const slope = (v.g[n + 1] as number) - g0;
  const g = g0 + slope * (s - n);
  const gap = g - sh;
  VILLAGE_GROUND_R[0] = sh + k * gap;
  VILLAGE_GROUND_R[1] = sdx + dk * gx * gap + k * (slope - sdx);
  VILLAGE_GROUND_R[2] = sdz + dk * gz * gap - k * sdz;
  return true;
}

/** Where `highwayBlend` leaves the blend's share (1 on the terrace, down to 0 at its edge) and its partials in x and z, and `u`, the offset from the highway's centre line, then the distance outside the flat (m) and the back width. */
const BLEND = new Float64Array(8);

/**
 * A highway village's ground: the highway's grade plane (level across, the grade at z) from the bed's edge to `VH_FLAT` m inland over the length, easing to the staged ground over the table's width behind it and `weA`, `weB` at the ends, a
 * cubic ease of the elliptic distance `t = sqrt((du / W)^2 + (dz / We)^2)` outside the flat, `k = 1 - t^2 (3 - 2 t)`, partials exact (`dk = -6 (1 - t) (a da + b db)`). The bed itself (`u` at most the bed's half width) is never touched.
 * The engine lays the highway's corridor last, `w g + (1 - w) S`: with `S = g` over the terrace the final ground is the grade itself. The frame is the village's own table (a metre of z a node): the engine is asked nothing.
 */
function highwayGroundInto(v: Village, x: number, z: number, sh: number, sdx: number, sdz: number): boolean {
  const s = z - v.hn0;
  let j = floor(s);
  if (j < 0) j = 0;
  else if (j > v.hnCount - 2) j = v.hnCount - 2;
  const f = s - j;
  const c0 = v.hx[j] as number;
  const cxD = (v.hx[j + 1] as number) - c0;
  const u = x - (c0 + cxD * f);
  if (u <= ROAD_BED_HALF) return false;
  const du = u > VH_FLAT ? u - VH_FLAT : 0;
  const dzz = z < v.zA ? v.zA - z : z > v.zB ? z - v.zB : 0;
  const w0 = v.hw[j] as number;
  const wD = (v.hw[j + 1] as number) - w0;
  const width = w0 + wD * f;
  const we = z < v.zA ? v.weA : v.weB;
  const a = du / width;
  const b = dzz / we;
  const t2 = a * a + b * b;
  if (t2 >= 1) return false;
  const t = sqrt(t2);
  const k = 1 - t2 * (3 - 2 * t);
  const g0 = v.hg[j] as number;
  const gD = (v.hg[j + 1] as number) - g0;
  const gap = g0 + gD * f - sh;
  const e = -6 * (1 - t);
  const ax = du > 0 ? 1 / width : 0;
  const az = du > 0 ? -cxD / width - (a * wD) / width : 0;
  const bz = dzz > 0 ? (z < v.zA ? -1 : 1) / we : 0;
  VILLAGE_GROUND_R[0] = sh + k * gap;
  VILLAGE_GROUND_R[1] = sdx * (1 - k) + e * a * ax * gap;
  VILLAGE_GROUND_R[2] = sdz + e * (a * az + b * bz) * gap + k * (gD - sdz);
  return true;
}

/** Leaves in `BLEND[0]` the trees' and `BLEND[1]` the ground cover's share at (x, z) of a highway village's cut face and ends (0 inside the blend, opening beyond it), 1 on and beyond. */
function highwayBlendShares(v: Village, x: number, z: number): void {
  BLEND[0] = 1;
  BLEND[1] = 1;
  const s = z - v.hn0;
  let j = floor(s);
  if (j < 0) j = 0;
  else if (j > v.hnCount - 2) j = v.hnCount - 2;
  const f = s - j;
  const c0 = v.hx[j] as number;
  const u = x - (c0 + ((v.hx[j + 1] as number) - c0) * f);
  if (u <= ROAD_BED_HALF) return;
  const du = u > VH_FLAT ? u - VH_FLAT : 0;
  const dzz = z < v.zA ? v.zA - z : z > v.zB ? z - v.zB : 0;
  if (du === 0 && dzz === 0) return;
  const d = sqrt(du * du + dzz * dzz);
  const w0 = v.hw[j] as number;
  const width = w0 + ((v.hw[j + 1] as number) - w0) * f;
  // The ease written out (a call that is handed a fraction made at the call makes a number on the heap).
  const et = (d - width) / VG_TREE_RAMP;
  const ec = (d - width) / VG_CLUTTER_RAMP;
  BLEND[0] = et <= 0 ? 0 : et >= 1 ? 1 : et * et * et * (et * (et * 6 - 15) + 10);
  BLEND[1] = ec <= 0 ? 0 : ec >= 1 ? 1 : ec * ec * ec * (ec * (ec * 6 - 15) + 10);
}

/** The smooth ease of a band: 0 inside `shut`, 1 from `shut + ramp` out, a smootherstep between. */
function ease(d: number, shut: number, ramp: number): number {
  const e = (d - shut) / ramp;
  return e <= 0 ? 0 : e >= 1 ? 1 : e * e * e * (e * (e * 6 - 15) + 10);
}

/**
 * The feature mask `mask` with a village's buildings and strips shut in it: ground cover and loose rock keep off a building's footprint by `VG_CLUTTER_SHUT` m and a strip's and a path's band, the trees stand back from a
 * building `VG_TREE_SHUT` m (opening over `VG_TREE_RAMP`) and from a strip `VG_PARK_TREE_SHUT`. `mask` itself where nothing is near.
 */
export function villageFeatureMask(seed: number, x: number, z: number, mask: FeatureMask): FeatureMask {
  ASK[0] = x;
  ASK[1] = z;
  const v = heldVillage(seed);
  if (v === null) return mask;
  if (x < v.xLo || x > v.xHi || z < v.zLo || z > v.zHi) return mask;
  let tree = 1;
  let clutter = 1;
  for (let i = 0; i < v.rectCount; i++) {
    const o = i * RECT_STRIDE;
    const r = v.rects[o + 7] as number;
    const px = x - (v.rects[o] as number);
    const pz = z - (v.rects[o + 1] as number);
    if (px * px + pz * pz > r * r) continue;
    rectDistance(v, i, x, z);
    const d = D[0] as number;
    const kind = v.rects[o + 6] as number;
    if (kind === RECT_BUILDING) {
      if (d < VG_TREE_SHUT + VG_TREE_RAMP) tree *= ease(d, VG_TREE_SHUT, VG_TREE_RAMP);
      if (d < VG_CLUTTER_SHUT + VG_CLUTTER_RAMP) clutter *= ease(d, VG_CLUTTER_SHUT, VG_CLUTTER_RAMP);
    } else if (kind === RECT_PARKING || kind === RECT_STREET) {
      if (d < VG_PARK_TREE_SHUT + VG_TREE_RAMP) tree *= ease(d, VG_PARK_TREE_SHUT, VG_TREE_RAMP);
      if (d < VG_CLUTTER_RAMP) clutter *= ease(d, 0, VG_CLUTTER_RAMP);
    } else if (d < (VG_PATH_BAND - VG_PATH_W) / 2 + VG_PATH_RAMP) clutter *= ease(d, (VG_PATH_BAND - VG_PATH_W) / 2, VG_PATH_RAMP);
  }
  if (v.site === SITE_HIGHWAY) {
    const way = v.access?.way;
    if (way) {
      const dx = x - way.hx, dz = z - way.hz;
      const along = Math.max(0, Math.min(way.length, dx * way.ux + dz * way.uz));
      const ax = dx - along * way.ux, az = dz - along * way.uz;
      const distance2 = ax * ax + az * az;
      // Outside the six-metre band, avoid both the square root and
      // passing a fractional distance to the easing function.
      if (distance2 < 36) {
        const d = sqrt(distance2);
        tree *= ease(d, 3, 3);
        if (d < 2.6) clutter *= ease(d, 1.6, 1);
      }
    }
    highwayBlendShares(v, x, z);
    tree *= BLEND[0] as number;
    clutter *= BLEND[1] as number;
  }
  if (tree === 1 && clutter === 1) return mask;
  return { tree: mask.tree * tree, clutter: mask.clutter * clutter, meadow: mask.meadow * clutter, bare: mask.bare, loose: (mask.loose ?? 1) * tree };
}

/** Whether (x, z) is on a village's gravel: inside a parking strip or the side street's gravel. Makes nothing once the village is made. */
export function villageSurfaceAt(seed: number, x: number, z: number): boolean {
  ASK[0] = x;
  ASK[1] = z;
  const v = heldVillage(seed);
  if (v === null) return false;
  if (x < v.xLo || x > v.xHi || z < v.zLo || z > v.zHi) return false;
  for (let i = 0; i < v.rectCount; i++) {
    const o = i * RECT_STRIDE;
    const kind = v.rects[o + 6] as number;
    if (kind !== RECT_PARKING && kind !== RECT_STREET) continue;
    const dx = x - (v.rects[o] as number);
    const dz = z - (v.rects[o + 1] as number);
    const ux = v.rects[o + 2] as number;
    const uz = v.rects[o + 3] as number;
    if (abs(dx * ux + dz * uz) <= (v.rects[o + 4] as number) && abs(dx * uz - dz * ux) <= (v.rects[o + 5] as number)) return true;
  }
  return false;
}
