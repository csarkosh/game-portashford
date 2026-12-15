/**
 * Where a lookout tower stands. Towers have cells of their own (`TOWER_CELL` = 1,024 m, cell `(ti, tj)` spanning x from `FOREST_ORIGIN_X + 1,024 ti` and z from `1,024 tj`, `ti >= 0`), independent of glades: a glade's centre is a random
 * point and almost never a summit, so a cell's site is found by climbing. From a point of the cell's hash (120 m in from every edge) the climb moves, in rounds, to the highest of the eight neighbours (four on the axes at `step`, four on
 * the diagonals at `0.7071 step`, each held inside the cell's margin) while one is higher than here, first at step 32 and then at step 8, at most 40 rounds each. The summit found stands a tower unless a rule rejects it
 * (the first that holds sets `SITE_WHY`): on the margin's edge; past `FOREST_MAX_X`; within the town's reach or the highway's keep; under `SEA_MIN`; on a valley's floor; steeper than `SLOPE_MAX`, or the land 6 m out more than 2 m under it; not a top (any of 24 points on the
 * rings at 30, 60 and 120 m is more than 1.5 m over it); not high over its surroundings (the mean drop to eight points at 200 m under 10 m); wooded (the mean `forestDensity` at eight points at 60 m is 0.15 or more); or within 40 m of
 * the glade centre of the forest cell that holds it.
 *
 * A site is made on first ask (about 150 ground samples, and the density asks) in a pool of typed arrays per thread (32 slots, the least recently asked replaced), and made again after eviction it is the same to the bit. **Never call a
 * site inside a terrain sample.** `towerNear` is the held ask the walking field makes: it allocates nothing once the cell's site is held.
 *
 * Simulation code: `+ - * /`, `floor`, `abs`, `min`, `max`, `sqrt` only.
 */
import { reservedSite } from "../town/passGround.js";
import { roadCenterX } from "@csarkosh/engine/sim/olympic";
import { elevationSampleAt } from "@csarkosh/engine/sim/terrain";
import { forestDensity } from "@csarkosh/engine/sim/vegetation";
import { cellHash, GLADE_R, gladeInto } from "./cells.js";
import { FOREST_MAX_X, ROAD_KEEP, SEA_MIN, SLOPE_MAX, SLOPE_REACH, clearOfTown, onValleyFloor } from "./record.js";
import { FOREST_CELL, FOREST_ORIGIN_X } from "./tunables.js";

const { floor, abs, min, max } = Math;

/** A tower cell's side, metres, and the margin the climb keeps from its edges. */
export const TOWER_CELL = 1024;
const MARGIN = 120;
/** Why a cell holds no tower (`TOWER_OK` where it does), in the order the rules are tried. */
export const TOWER_OK = 0;
export const TOWER_EDGE = 1;
export const TOWER_FAR = 2;
export const TOWER_TOWN = 3;
export const TOWER_ROAD = 4;
export const TOWER_LOW = 5;
export const TOWER_VALLEY = 6;
export const TOWER_STEEP = 7;
export const TOWER_NOT_TOP = 8;
export const TOWER_FLAT = 9;
export const TOWER_TREES = 10;
export const TOWER_GLADE = 11;
/** How near a point must be to a tower's site to be at the tower, metres. */
export const TOWER_REACH = 10;
const TOP_SLACK = 1.5;
/** The land this far from the summit, in the eight directions, is at most `FOOT_DROP` under it. */
export const FOOT_REACH = 6;
export const FOOT_DROP = 2;
const DROP_MIN = 10;
const DENSITY_MOST = 0.15;
const GLADE_KEEP = 40;
const POOL = 32;

export const SITE_OK = new Uint8Array(POOL);
export const SITE_WHY = new Uint8Array(POOL);
export const SITE_X = new Float64Array(POOL);
export const SITE_Z = new Float64Array(POOL);
export const SITE_H = new Float64Array(POOL);

const KEY_SEED = new Float64Array(POOL);
const KEY_I = new Int32Array(POOL);
const KEY_J = new Int32Array(POOL);
const FILLED = new Uint8Array(POOL);
const USED = new Float64Array(POOL);
const CLOCK = new Float64Array(2);
/** The slot and the squared distance of the last `towerNear` ask. */
export const TOWER_R = new Float64Array(2);

/** The eight directions: axes, then diagonals (0.7071). */
const DX = Float64Array.of(1, -1, 0, 0, 0.7071, -0.7071, 0.7071, -0.7071);
const DZ = Float64Array.of(0, 0, 1, -1, 0.7071, 0.7071, -0.7071, -0.7071);
const RINGS = Float64Array.of(30, 60, 120);
const STEPS = Float64Array.of(32, 8);

/** How many sites this thread has made. */
export function sitesMade(): number {
  return CLOCK[1] as number;
}

const ground = (seed: number, x: number, z: number): number => elevationSampleAt(seed, x, z).h;
const clamp = (v: number, lo: number, hi: number): number => min(hi, max(lo, v));

/** The slot holding cell `(ti, tj)`'s site, or -1. */
function heldSite(seed: number, ti: number, tj: number): number {
  for (let s = 0; s < POOL; s++) {
    if (FILLED[s] === 1 && KEY_I[s] === ti && KEY_J[s] === tj && KEY_SEED[s] === seed) {
      CLOCK[0] = (CLOCK[0] as number) + 1;
      USED[s] = CLOCK[0] as number;
      return s;
    }
  }
  return -1;
}

/** Makes the cell's site in the slot least recently asked. */
function makeSite(seed: number, ti: number, tj: number): number {
  let s = 0;
  for (let t = 1; t < POOL; t++) if ((USED[t] as number) < (USED[s] as number)) s = t;
  CLOCK[1] = (CLOCK[1] as number) + 1;
  CLOCK[0] = (CLOCK[0] as number) + 1;
  USED[s] = CLOCK[0] as number;
  KEY_SEED[s] = seed;
  KEY_I[s] = ti;
  KEY_J[s] = tj;
  FILLED[s] = 1;
  SITE_OK[s] = 0;
  const hh = cellHash(seed ^ 0x544f5752, ti, tj);
  const x0 = FOREST_ORIGIN_X + TOWER_CELL * ti;
  const z0 = TOWER_CELL * tj;
  const xl = x0 + MARGIN;
  const xh = x0 + TOWER_CELL - MARGIN;
  const zl = z0 + MARGIN;
  const zh = z0 + TOWER_CELL - MARGIN;
  let x = xl + ((hh & 1023) / 1024) * (TOWER_CELL - 2 * MARGIN);
  let z = zl + (((hh >>> 10) & 1023) / 1024) * (TOWER_CELL - 2 * MARGIN);
  let g = ground(seed, x, z);
  for (let si = 0; si < 2; si++) {
    const step = STEPS[si] as number;
    for (let k = 0; k < 40; k++) {
      let bx = x;
      let bz = z;
      let bg = g;
      for (let d = 0; d < 8; d++) {
        const nx = clamp(x + (DX[d] as number) * step, xl, xh);
        const nz = clamp(z + (DZ[d] as number) * step, zl, zh);
        const ng = ground(seed, nx, nz);
        if (ng > bg) {
          bg = ng;
          bx = nx;
          bz = nz;
        }
      }
      if (bg === g) break;
      x = bx;
      z = bz;
      g = bg;
    }
  }
  SITE_X[s] = x;
  SITE_Z[s] = z;
  SITE_H[s] = g;
  SITE_WHY[s] = siteWhy(seed, x, z, g, xl, xh, zl, zh);
  SITE_OK[s] = SITE_WHY[s] === TOWER_OK ? 1 : 0;
  return s;
}

/** The first rule the summit `(x, z)` at height `g` breaks, or `TOWER_OK`. */
function siteWhy(seed: number, x: number, z: number, g: number, xl: number, xh: number, zl: number, zh: number): number {
  if (x <= xl || x >= xh || z <= zl || z >= zh) return TOWER_EDGE;
  if (x > FOREST_MAX_X) return TOWER_FAR;
  if (!clearOfTown(seed, x, z)) return TOWER_TOWN;
  if (x < roadCenterX(seed, z) + ROAD_KEEP || reservedSite(seed, x, z)) return TOWER_ROAD;
  if (g < SEA_MIN) return TOWER_LOW;
  if (onValleyFloor(seed, x, z, g)) return TOWER_VALLEY;
  let slope = 0;
  for (let d = 0; d < 4; d++) slope = max(slope, abs(ground(seed, x + (DX[d] as number) * SLOPE_REACH, z + (DZ[d] as number) * SLOPE_REACH) - g) / SLOPE_REACH);
  if (slope > SLOPE_MAX) return TOWER_STEEP;
  // The footprint: the land 6 m out, all round, within `FOOT_DROP` of the summit, so that the stair's foot is never a ladder.
  for (let d = 0; d < 8; d++) if (g - ground(seed, x + (DX[d] as number) * FOOT_REACH, z + (DZ[d] as number) * FOOT_REACH) > FOOT_DROP) return TOWER_STEEP;
  for (let r = 0; r < 3; r++) {
    const ring = RINGS[r] as number;
    for (let d = 0; d < 8; d++) if (ground(seed, x + (DX[d] as number) * ring, z + (DZ[d] as number) * ring) - g > TOP_SLACK) return TOWER_NOT_TOP;
  }
  let drop = 0;
  for (let d = 0; d < 8; d++) drop += (g - ground(seed, x + (DX[d] as number) * 200, z + (DZ[d] as number) * 200)) / 8;
  if (drop < DROP_MIN) return TOWER_FLAT;
  let dens = 0;
  for (let d = 0; d < 8; d++) dens += forestDensity(seed, x + (DX[d] as number) * 60, z + (DZ[d] as number) * 60) / 8;
  if (dens >= DENSITY_MOST) return TOWER_TREES;
  const fi = floor((x - FOREST_ORIGIN_X) / FOREST_CELL);
  const fj = floor(z / FOREST_CELL);
  if (gladeInto(seed, fi, fj)) {
    const dx = x - (GLADE_R[0] as number);
    const dz = z - (GLADE_R[1] as number);
    if (dx * dx + dz * dz < GLADE_KEEP * GLADE_KEEP) return TOWER_GLADE;
  }
  return TOWER_OK;
}

/** The pool slot holding cell `(ti, tj)`'s site, made on first ask. Never call inside a terrain sample. */
export function towerSite(seed: number, ti: number, tj: number): number {
  const s = heldSite(seed, ti, tj);
  if (s >= 0) return s;
  return makeSite(seed, ti, tj);
}

/**
 * Whether a tower stands within `TOWER_REACH` of `(x, z)`: the point's tower cell's site (made on its first ask, which may be slow) and the distance to it, the slot and the squared distance left in `TOWER_R`.
 * Allocates nothing once the cell's site is held.
 */
export function towerNear(seed: number, x: number, z: number): boolean {
  const ti = floor((x - FOREST_ORIGIN_X) / TOWER_CELL);
  if (ti < 0) return false;
  const tj = floor(z / TOWER_CELL);
  const s = towerSite(seed, ti, tj);
  if (SITE_OK[s] !== 1) return false;
  const dx = x - (SITE_X[s] as number);
  const dz = z - (SITE_Z[s] as number);
  TOWER_R[0] = s;
  TOWER_R[1] = dx * dx + dz * dz;
  return dx * dx + dz * dz <= TOWER_REACH * TOWER_REACH;
}
