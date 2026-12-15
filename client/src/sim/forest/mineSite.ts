/**
 * Where a mine's entrance is set into a hillside. Mines have cells of their own, the towers' (`MINE_CELL` = `TOWER_CELL` = 1,024 m, cell `(mi, mj)` spanning x from `FOREST_ORIGIN_X + 1,024 mi` and z from `1,024 mj`, `mi >= 0`),
 * and a cell holds at most one. A cell's candidates are tried in a fixed order, the k-th a point of `cellHash(seed ^ MINE_SALT, 64 mi + k, mj)` (`MINE_MARGIN` in from every edge); the first that breaks no rule is the site.
 *
 * A candidate is a point P and a facing f, the one of `FACINGS` (a Pythagorean triple) nearest the way the ground falls at P (four samples 5 m round it). It stands a mine unless a rule rejects it, the first that holds setting the
 * reason (`MINE_*`): past `FOREST_MAX_X`; within the town's reach; inland of the highway's keep; under `SEA_MIN`; on a valley's floor; the bank behind not standing over the portal (`ground(P - 4f) - ground(P)` outside `BANK_MIN`..`BANK_MAX`, 3 m back under `BANK3_MIN`, 6 m back outside `BANK6_MIN`..`BANK6_MAX`; and then the face: 3 m back and 2.5 m to either side under `FACE_MIN`, `MINE_FACE`); the ground in front not falling away for a waste dump to stand on (`ground(P + 10f) - ground(P)` outside `FRONT_MIN`..`FRONT_MAX`: -9 to -1.5 m); the ground across the opening not near level (`ground(P +- 2.2 s)` more than
 * `ACROSS_MAX` from `ground(P)`); within `GLADE_KEEP` of the glade of the forest cell that holds it; within `TOWER_KEEP` of the tower site of its tower cell; the foot path's band within the footprint; the forest not at least
 * moderately dense (the mean `forestDensity` at eight points at `DENSITY_AT` m under `DENSITY_MIN`); or a trunk or boulder (the engine's `treeInCell` and `clutterInCell`, which are pure) within the footprint's rectangle plus a margin.
 *
 * **Why the ground is not kept clear through the feature mask.** A site costs ground reads and the engine's tree and density asks (about 150 to 400 in a cell), and its own density rule reads the mask: a mask that asked for a site would
 * ask for itself, and a terrain sample may not make ground reads. So no tree stands through a mine because none is *sited* through it: the footprint rectangle holds no trunk (`TREES`), by the engine's own tree list. Grass and the
 * like are not kept off: the apron's boards are drawn over them.
 *
 * A site is made on first ask in a pool of typed arrays per thread (`POOL` slots, the least recently asked replaced; made again after eviction it is the same to the bit). **Never call a site inside a terrain sample.** `mineNear`
 * is the held ask the walking field makes: it allocates nothing once the cell's site is held.
 *
 * Simulation code: `+ - * /`, `floor`, `abs`, `min`, `max`, `sqrt` only.
 */
import { reservedSite } from "../town/passGround.js";
import { roadCenterX } from "@csarkosh/engine/sim/olympic";
import { CLUTTER_BOULDER, CLUTTER_BOULDER_CELL, clutterInCell } from "@csarkosh/engine/sim/clutter";
import { elevationSampleAt } from "@csarkosh/engine/sim/terrain";
import { TREE_CELL, forestDensity, treeInCell } from "@csarkosh/engine/sim/vegetation";
import { cellHash, GLADE_R, gladeInto } from "./cells.js";
import { FACINGS } from "./kinds.js";
import { pathNear } from "./pathMask.js";
import { FOREST_MAX_X, ROAD_KEEP, SEA_MIN, clearOfTown, onValleyFloor } from "./record.js";
import { SITE_OK as TOWER_OK_AT, SITE_X as TOWER_X_AT, SITE_Z as TOWER_Z_AT, TOWER_CELL, towerSite } from "./towerSite.js";
import { FOREST_CELL, FOREST_ORIGIN_X } from "./tunables.js";

const { floor, abs, min, max } = Math;

/** A mine cell's side (the towers'), and how far a candidate keeps from its edges. */
export const MINE_CELL = TOWER_CELL;
const MARGIN = 100;
/** How many candidates a cell tries. */
export const CANDIDATES = 140;
/** The salt ("MINE") of the candidates' hash. */
export const MINE_SALT = 0x4d494e45;

/** Why a candidate is rejected (`MINE_OK` where it holds a mine), in the order the rules are tried. */
export const MINE_OK = 0;
export const MINE_FAR = 1;
export const MINE_TOWN = 2;
export const MINE_ROAD = 3;
export const MINE_LOW = 4;
export const MINE_VALLEY = 5;
export const MINE_BANK = 6;
export const MINE_FRONT = 7;
export const MINE_ACROSS = 8;
export const MINE_GLADE = 9;
export const MINE_TOWER = 10;
export const MINE_DENSITY = 11;
export const MINE_PATH = 12;
export const MINE_TREES = 13;
/** The bank is not a face: the ground 3 m back and 2.5 m to either side does not rise enough (tried straight after the bank's own rules). */
export const MINE_FACE = 14;
/** The ground beyond the shortest dump's lip falls away steeper than the dump's side could stand on (a cliff: no tongue of waste rock at its angle of repose meets the land within `DUMP_REACH`). */
export const MINE_DUMP = 15;
export const REASONS = 16;
/** The shortest dump's lip (9 m out), how high its top may stand over P (1 m), the side's slope (3 in 4) and how far beyond the lip the land must come up to the side's line, metres. */
export const DUMP_MIN_LEN = 9;
export const DUMP_OVER = 1;
export const DUMP_REACH = 15;

/** The ground behind P, 4 m back along the facing, rises by `BANK_MIN` to `BANK_MAX`; in front, 5 m out, it changes by `FRONT_MIN` to `FRONT_MAX`; across, 2.2 m to either side, it is within `ACROSS_MAX` of P's. */
export const BANK_MIN = 2.6;
export const BANK_MAX = 7;
/** The bank stands over the portal: 3 m back it is at least `BANK3_MIN` over P, 6 m back `BANK6_MIN` to `BANK6_MAX`, and 3 m back and 2.5 m to either side at least `FACE_MIN` (a face, not a nose). */
export const BANK3_MIN = 2.4;
export const BANK6_MIN = 4.4;
export const BANK6_MAX = 9;
export const FACE_MIN = 1.6;
export const FACE_REACH = 2.5;
export const FRONT_AT = 10;
export const FRONT_MIN = -9;
export const FRONT_MAX = -1.5;
export const ACROSS_MAX = 0.7;
/** How near a glade's centre (the forest cell's own) and a tower's site a mine may stand, metres. */
export const GLADE_KEEP = 90;
export const TOWER_KEEP = 150;
/** The forest round it: the mean `forestDensity` at eight points `DENSITY_AT` m away is at least `DENSITY_MIN`. */
export const DENSITY_AT = 40;
export const DENSITY_MIN = 0.25;
/** How near a point must be to a mine's sill to be at the mine, metres: the apron, its steps and the tipped cart all lie within it. */
export const MINE_REACH = 30;
/** The footprint rectangle, in the mine's frame (`f` along the facing from the sill, `s` across it): trunks are kept out of `s` within `FOOT_S` and `f` from `FOOT_BACK` to `FOOT_FRONT`, each a margin larger. */
export const FOOT_S = 3.6;
export const FOOT_BACK = -3.2;
export const FOOT_FRONT = 17;
export const TRUNK_MARGIN = 1;
export const BOULDER_MARGIN = 3;
const POOL = 32;

export const MINE_SITE_OK = new Uint8Array(POOL);
export const MINE_SITE_WHY = new Uint8Array(POOL);
/** The facing's index in `FACINGS`. */
export const MINE_SITE_FACING = new Uint8Array(POOL);
export const MINE_SITE_X = new Float64Array(POOL);
export const MINE_SITE_Z = new Float64Array(POOL);
export const MINE_SITE_H = new Float64Array(POOL);

const KEY_SEED = new Float64Array(POOL);
const KEY_I = new Int32Array(POOL);
const KEY_J = new Int32Array(POOL);
const FILLED = new Uint8Array(POOL);
const USED = new Float64Array(POOL);
const CLOCK = new Float64Array(2);
/** The slot and the squared distance of the last `mineNear` ask. */
export const MINE_R = new Float64Array(2);
/** Of every candidate tried on this thread, how many were rejected for each reason (`MINE_OK`'s entry counts the sites made). A test reads it; nothing else does. */
export const MINE_TALLY = new Float64Array(REASONS);

/** The candidate's facing and place, as a register for the rules (a number handed to a function is boxed). */
const CAND = new Float64Array(8);
const DX = Float64Array.of(1, -1, 0, 0, 0.7071, -0.7071, 0.7071, -0.7071);
const DZ = Float64Array.of(0, 0, 1, -1, 0.7071, 0.7071, -0.7071, -0.7071);

/** How many sites this thread has made. */
export function minesMade(): number {
  return CLOCK[1] as number;
}

const ground = (seed: number, x: number, z: number): number => elevationSampleAt(seed, x, z).h;

/** The slot holding cell `(mi, mj)`'s site, or -1. */
function heldSite(seed: number, mi: number, mj: number): number {
  for (let s = 0; s < POOL; s++) {
    if (FILLED[s] === 1 && KEY_I[s] === mi && KEY_J[s] === mj && KEY_SEED[s] === seed) {
      CLOCK[0] = (CLOCK[0] as number) + 1;
      USED[s] = CLOCK[0] as number;
      return s;
    }
  }
  return -1;
}

/** Whether the point `(x, z)` of the mine at `(px, pz)` facing `(fx, fz)` lies inside the footprint rectangle grown by `margin`. */
function inFootprint(px: number, pz: number, fx: number, fz: number, x: number, z: number, margin: number): boolean {
  const f = (x - px) * fx + (z - pz) * fz;
  const s = -(x - px) * fz + (z - pz) * fx;
  return abs(s) <= FOOT_S + margin && f >= FOOT_BACK - margin && f <= FOOT_FRONT + margin;
}

/** Whether a trunk or a boulder stands in the footprint of the candidate at `(px, pz)` facing `(fx, fz)`. */
function treesIn(seed: number, px: number, pz: number, fx: number, fz: number): boolean {
  // The footprint's bounding box in the world.
  let x0 = Infinity;
  let x1 = -Infinity;
  let z0 = Infinity;
  let z1 = -Infinity;
  const m = BOULDER_MARGIN;
  for (let a = 0; a < 4; a++) {
    const s = (a & 1) === 0 ? -(FOOT_S + m) : FOOT_S + m;
    const f = a < 2 ? FOOT_BACK - m : FOOT_FRONT + m;
    const x = px - fz * s + fx * f;
    const z = pz + fx * s + fz * f;
    x0 = min(x0, x);
    x1 = max(x1, x);
    z0 = min(z0, z);
    z1 = max(z1, z);
  }
  for (let cx = floor(x0 / TREE_CELL); cx <= floor(x1 / TREE_CELL); cx++) {
    for (let cz = floor(z0 / TREE_CELL); cz <= floor(z1 / TREE_CELL); cz++) {
      const t = treeInCell(seed, cx, cz);
      if (t !== null && inFootprint(px, pz, fx, fz, t.x, t.z, TRUNK_MARGIN)) return true;
    }
  }
  for (let cx = floor(x0 / CLUTTER_BOULDER_CELL); cx <= floor(x1 / CLUTTER_BOULDER_CELL); cx++) {
    for (let cz = floor(z0 / CLUTTER_BOULDER_CELL); cz <= floor(z1 / CLUTTER_BOULDER_CELL); cz++) {
      const b = clutterInCell(seed, CLUTTER_BOULDER, cx, cz);
      if (b !== null && inFootprint(px, pz, fx, fz, b.x, b.z, BOULDER_MARGIN)) return true;
    }
  }
  return false;
}

/** Whether a foot path's band lies within the footprint: the hash-only `pathNear` asked on a 2 m grid over it, and a margin. */
function pathIn(seed: number, px: number, pz: number, fx: number, fz: number): boolean {
  for (let s = -FOOT_S - 1; s <= FOOT_S + 1.01; s += 2) {
    for (let f = FOOT_BACK - 1; f <= FOOT_FRONT + 1.01; f += 2) {
      if (pathNear(seed, px - fz * s + fx * f, pz + fx * s + fz * f)) return true;
    }
  }
  return false;
}

/**
 * The reason candidate `(x, z)` of cell `(mi, mj)` is rejected, or `MINE_OK`; on `MINE_OK` the facing's index is left in `CAND[0]` and the ground's height in `CAND[1]`. The first rule that holds sets the reason.
 */
function candidateWhy(seed: number, mi: number, mj: number, x: number, z: number): number {
  if (x > FOREST_MAX_X) return MINE_FAR;
  if (!clearOfTown(seed, x, z)) return MINE_TOWN;
  if (x < roadCenterX(seed, z) + ROAD_KEEP || reservedSite(seed, x, z)) return MINE_ROAD;
  const g = ground(seed, x, z);
  if (g < SEA_MIN) return MINE_LOW;
  if (onValleyFloor(seed, x, z, g)) return MINE_VALLEY;
  // The way the ground falls: four samples 5 m round; the facing is the one of the sixteen nearest it.
  const gx = ground(seed, x + 5, z) - ground(seed, x - 5, z);
  const gz = ground(seed, x, z + 5) - ground(seed, x, z - 5);
  let best = -Infinity;
  let at = 0;
  for (let k = 0; k < 16; k++) {
    const fc = FACINGS[k] as readonly [number, number, number];
    const dot = -(gx * fc[0] + gz * fc[1]) / fc[2];
    if (dot > best) {
      best = dot;
      at = k;
    }
  }
  const fc = FACINGS[at] as readonly [number, number, number];
  const fx = fc[0] / fc[2];
  const fz = fc[1] / fc[2];
  const bank = ground(seed, x - 4 * fx, z - 4 * fz) - g;
  if (bank < BANK_MIN || bank > BANK_MAX) return MINE_BANK;
  const bank3 = ground(seed, x - 3 * fx, z - 3 * fz) - g;
  if (bank3 < BANK3_MIN) return MINE_BANK;
  const bank6 = ground(seed, x - 6 * fx, z - 6 * fz) - g;
  if (bank6 < BANK6_MIN || bank6 > BANK6_MAX) return MINE_BANK;
  const bx = x - 3 * fx;
  const bz = z - 3 * fz;
  if (ground(seed, bx - FACE_REACH * fz, bz + FACE_REACH * fx) - g < FACE_MIN || ground(seed, bx + FACE_REACH * fz, bz - FACE_REACH * fx) - g < FACE_MIN) return MINE_FACE;
  const front = ground(seed, x + FRONT_AT * fx, z + FRONT_AT * fz) - g;
  if (front < FRONT_MIN || front > FRONT_MAX) return MINE_FRONT;
  if (abs(ground(seed, x - 2.2 * fz, z + 2.2 * fx) - g) > ACROSS_MAX || abs(ground(seed, x + 2.2 * fz, z - 2.2 * fx) - g) > ACROSS_MAX) return MINE_ACROSS;
  // A dump of the least length must have land to rest on: beyond its lip the ground comes up to the side's line (3 down for 4 out from a top at most `DUMP_OVER` over P) within `DUMP_REACH`.
  let rests = false;
  for (let t = 0.5; t <= DUMP_REACH + 1e-9 && !rests; t += 0.5) if (ground(seed, x + (DUMP_MIN_LEN + t) * fx, z + (DUMP_MIN_LEN + t) * fz) >= g + DUMP_OVER - 0.75 * t) rests = true;
  if (!rests) return MINE_DUMP;
  // The glade of the forest cell that holds it (a glade's centre is 110 m in from its cell's edges, so no other cell's can be within `GLADE_KEEP`).
  if (gladeInto(seed, floor((x - FOREST_ORIGIN_X) / FOREST_CELL), floor(z / FOREST_CELL))) {
    const dx = x - (GLADE_R[0] as number);
    const dz = z - (GLADE_R[1] as number);
    if (dx * dx + dz * dz < GLADE_KEEP * GLADE_KEEP) return MINE_GLADE;
  }
  // The tower of the same cell (a tower stands 120 m in from its cell's edges and a candidate 100, so no other cell's can be within `TOWER_KEEP`).
  const ts = towerSite(seed, mi, mj);
  if (TOWER_OK_AT[ts] === 1) {
    const dx = x - (TOWER_X_AT[ts] as number);
    const dz = z - (TOWER_Z_AT[ts] as number);
    if (dx * dx + dz * dz < TOWER_KEEP * TOWER_KEEP) return MINE_TOWER;
  }
  let dens = 0;
  for (let d = 0; d < 8; d++) dens += forestDensity(seed, x + (DX[d] as number) * DENSITY_AT, z + (DZ[d] as number) * DENSITY_AT) / 8;
  if (dens < DENSITY_MIN) return MINE_DENSITY;
  if (pathIn(seed, x, z, fx, fz)) return MINE_PATH;
  if (treesIn(seed, x, z, fx, fz)) return MINE_TREES;
  CAND[0] = at;
  CAND[1] = g;
  return MINE_OK;
}

/** Makes the cell's site in the slot least recently asked. */
function makeSite(seed: number, mi: number, mj: number): number {
  let s = 0;
  for (let t = 1; t < POOL; t++) if ((USED[t] as number) < (USED[s] as number)) s = t;
  CLOCK[1] = (CLOCK[1] as number) + 1;
  CLOCK[0] = (CLOCK[0] as number) + 1;
  USED[s] = CLOCK[0] as number;
  KEY_SEED[s] = seed;
  KEY_I[s] = mi;
  KEY_J[s] = mj;
  FILLED[s] = 1;
  MINE_SITE_OK[s] = 0;
  MINE_SITE_WHY[s] = MINE_FAR;
  const x0 = FOREST_ORIGIN_X + MINE_CELL * mi;
  const z0 = MINE_CELL * mj;
  const span = MINE_CELL - 2 * MARGIN;
  for (let k = 0; k < CANDIDATES; k++) {
    const hh = cellHash(seed ^ MINE_SALT, mi * 64 + k, mj);
    const x = x0 + MARGIN + ((hh & 1023) / 1024) * span;
    const z = z0 + MARGIN + (((hh >>> 10) & 1023) / 1024) * span;
    const why = candidateWhy(seed, mi, mj, x, z);
    MINE_TALLY[why] = (MINE_TALLY[why] as number) + 1;
    MINE_SITE_WHY[s] = why;
    if (why === MINE_OK) {
      MINE_SITE_OK[s] = 1;
      MINE_SITE_FACING[s] = CAND[0] as number;
      MINE_SITE_X[s] = x;
      MINE_SITE_Z[s] = z;
      MINE_SITE_H[s] = CAND[1] as number;
      return s;
    }
  }
  MINE_SITE_X[s] = 0;
  MINE_SITE_Z[s] = 0;
  MINE_SITE_H[s] = 0;
  MINE_SITE_FACING[s] = 0;
  return s;
}

/** The pool slot holding cell `(mi, mj)`'s site, made on first ask. Never call inside a terrain sample. */
export function mineSite(seed: number, mi: number, mj: number): number {
  const s = heldSite(seed, mi, mj);
  if (s >= 0) return s;
  return makeSite(seed, mi, mj);
}

/**
 * Whether a mine's entrance stands within `MINE_REACH` of `(x, z)`: the point's mine cell's site (made on its first ask, which may be slow) and the distance to its sill, the slot and the squared distance left in `MINE_R`.
 * Allocates nothing once the cell's site is held.
 */
export function mineNear(seed: number, x: number, z: number): boolean {
  const mi = floor((x - FOREST_ORIGIN_X) / MINE_CELL);
  if (mi < 0) return false;
  const mj = floor(z / MINE_CELL);
  const s = mineSite(seed, mi, mj);
  if (MINE_SITE_OK[s] !== 1) return false;
  const dx = x - (MINE_SITE_X[s] as number);
  const dz = z - (MINE_SITE_Z[s] as number);
  MINE_R[0] = s;
  MINE_R[1] = dx * dx + dz * dz;
  return dx * dx + dz * dz <= MINE_REACH * MINE_REACH;
}
