/**
 * A village, as a record: made once for (seed, valley) from the engine's road and ground, kept by `lookup.ts`. A pure function of those two, so every thread makes the same one. A village is not a second town plan: it is the valleys'
 * turnouts' way (`valleyStops/`) taken further, a row of buildings on both sides of the valley's road, which is its main street.
 *
 * The frame is the road's own, as the turnouts': `a` metres of world x from the village's centre, `b` metres out from the bed's edge (`ROAD_BED_HALF`) on a side (+1 the road's +z side, -1 its -z side), the point at world z
 * `cz(x) + side * (ROAD_BED_HALF + b) / q(x)`. The road's centre z, lean, `1 / sqrt(1 + lean^2)` and grade are tabled at every metre over `VG_HALF` either way (`NODES`), so a ground sample calls no engine function.
 *
 * - **Which valleys and where.** Valley k other than 0 has a village when a hash is under `VG_SHARE`. Its centre is the best of `VG_CANDIDATES` hashed x in `VG_FROM` to `VG_TO` past the road's start: the one whose worst deviation of
 *   the engine's ground (before the place's shape, `valleyGroundAt`) from the road's grade is least over a grid, both sides, out to 40 m (`fit`); none fits, no village.
 * - **Layout.** Lots on each side from `-VG_SPAN` to `VG_SPAN`; one store, one cafe, one bar and houses on the lots; one or two lots empty. Each building: a record of `BUILDING_STRIDE` numbers (see `B_*`).
 * - **Ground and walls.** `rects` (`RECT_STRIDE` numbers each): every building's footprint, its parking strip (store, cafe, bar) and its front path as an oriented rectangle: the ground is graded to the road's plane under them
 *   (`ground.ts`), the mask shut over them, the cars and walkers held out of the footprints (`things.ts`).
 * - **Signs and lamps.** `items` (`ITEM_STRIDE`): the two end signs and the lamps, knockable; the junction sign's place and its distance in `junction*`.
 *
 * Making one asks the engine for the road and ground (`valleyGroundAt`, before the place's shape) at up to `VG_CANDIDATES` x 31 x 6 points, stopping a candidate at its first miss; it never reads the place's shape, so what it reads is
 * the same whatever the place has laid; `villageMaking()` is true while it runs, and the hooks (the turnouts' too) answer nothing then.
 *
 * Simulation code: `+ - * /`, `floor`, `round`, `abs`, `min`, `max`, `sqrt`, `imul` only.
 */
import { inlandRoadAt, riverProfileAt, valleyGroundAt } from "@csarkosh/engine/sim/olympic";
import { ROAD_BED_HALF } from "@csarkosh/engine/sim/road";
import { beyondTown } from "../town/clearing.js";
import { readingSite } from "../town/reading.js";
import type { Bar, Steps } from "../town/steps/field.js";
import { HULL_RADIUS } from "../town/hull.js";
import { VS_CELL } from "../town/valleyStopTuning.js";
import { INLAND_FAR, roadStartX } from "../town/valleyRoad.js";
import {
  VG_BACK0, VG_BACK_D, VG_BACK_SHOP, VG_CANDIDATES, VG_FROM, VG_HALF, VG_BAR_DL, VG_BAR_DW, VG_BAR_L0, VG_BAR_W0, VG_HOUSE_DL, VG_HOUSE_DW, VG_HOUSE_L0, VG_HOUSE_W0, VG_ID_BASE, VG_JUNCTION_A,
  VG_JUNCTION_OUT, VG_K_BIAS, VG_LAMP_OUT, VG_LAMP_R, VG_LAMP_SPAN, VG_LAMPS0, VG_LOT_DEEP, VG_LOT_DW, VG_LOT_W0, VG_LOTS0, VG_MAX_CURVE, VG_MAX_SLOPE, VG_OUT0, VG_OUT1, VG_OUT2, VG_PARK, VG_PATH_W, VG_REACH,
  VG_RIVER_CLEAR, VG_DRY, VG_SALT_LAYOUT, VG_SALT_PLACE, VG_SHARE, VG_SHOP_DL, VG_SHOP_DW, VG_SHOP_L0, VG_SHOP_W0, VG_SIDE_GAP, VG_SIGN_A, VG_SIGN_HU, VG_SIGN_HV, VG_SIGN_OUT, VG_SPAN, VG_STEP, VG_TO, VG_TOL,
} from "../town/villageTuning.js";
import { villageEnter, villageLeave, villageMaking } from "./guard.js";
import { villageNameFor } from "./names.js";

const abs = Math.abs;
const floor = Math.floor;
const max = Math.max;
const min = Math.min;
const round = Math.round;
const sqrt = Math.sqrt;

/** The road's tables: one node a metre from `VG_HALF` before the centre to `VG_HALF` after it. */
export const NODES = 2 * VG_HALF + 1;

/** What a building is (`B_KIND`). */
export const KIND_HOUSE = 0;
export const KIND_STORE = 1;
export const KIND_CAFE = 2;
export const KIND_BAR = 3;
/** A house's roof (`B_ROOF`). */
export const ROOF_GABLE = 0;
export const ROOF_HIP = 1;
/** How many eras a house is of (`B_ERA`, 0 to `ERAS - 1`). */
export const ERAS = 4;

/** A building's numbers in `buildings`: its id, kind, centre x and z, front axis (the road's tangent there, a unit vector), the normal facing the road, half sizes along and across the axis, storeys, a 32-bit seed for the drawing, roof, era, side, lot. */
export const BUILDING_STRIDE = 16;
export const B_ID = 0;
export const B_KIND = 1;
export const B_X = 2;
export const B_Z = 3;
export const B_UX = 4;
export const B_UZ = 5;
export const B_NX = 6;
export const B_NZ = 7;
export const B_HU = 8;
export const B_HV = 9;
export const B_STOREYS = 10;
export const B_SEED = 11;
export const B_ROOF = 12;
export const B_ERA = 13;
export const B_SIDE = 14;
export const B_LOT = 15;

/** A lot's numbers in `lots`: its side, its frontage's two ends in `a`, the building on it (-1 empty) and its outline's four corners in the world (x, z each: at the bed's edge, then `VG_LOT_DEEP` out). */
export const LOT_STRIDE = 13;
/** A parking strip's numbers in `parking`: its lot, centre x and z, axis, half along and across, and its four corners in the world. */
export const PARK_STRIDE = 15;
/** A front path's numbers in `paths`: the building, the door point (x, z) and the point on the bed's edge (x, z). */
export const PATH_STRIDE = 5;
/** A graded and masked rectangle in `rects`: centre x and z, axis, half along and across, its kind (`RECT_*`) and the reach (m) of what it grades and masks. */
export const RECT_STRIDE = 8;
export const RECT_BUILDING = 0;
export const RECT_PARKING = 1;
export const RECT_PATH = 2;
/** What stands on the street, in `items`: id, code, x, z, the way its face looks (x, z), its box's axis (x, z), half along and across. Code 0 the end sign at `-VG_SIGN_A`, 1 at `+VG_SIGN_A`, 2 to 7 the lamps. */
export const ITEM_STRIDE = 10;
export const ITEM_SIGN_LOW = 0;
export const ITEM_SIGN_HIGH = 1;
export const ITEM_LAMP0 = 2;
export const JUNCTION_CODE = 8;

const ZEROS = new Float64Array(0);

/** Which frame a village is in (`Village.site`): a valley's (the road inland's, x along) or the coast highway's (z along, `u` metres inland of its centre line: `highway.ts`). */
export const SITE_VALLEY = 0;
export const SITE_HIGHWAY = 1;

export class Village {
  seed = 0;
  /** The frame the village is in. A valley's `k` is its valley; a highway village's is `VH_K0 + window`. */
  site = SITE_VALLEY;
  k = 0;
  /** A highway village's window (of `VH_WINDOW` m of z) and the z extent of its length (`zA` < `zB`): the terrace is flat over it and eases off beyond each end (`weA`, `weB` m). 0 for a valley's. */
  window = 0;
  zA = 0;
  zB = 0;
  weA = 0;
  weB = 0;
  /** A highway village's tables, a node a metre of z from `hn0` (an integer), `hnCount` of them: the highway's centre x, its grade, and the width of the cut's back blend (held outside `zA` to `zB`). */
  hn0 = 0;
  hnCount = 0;
  hx: Float64Array = ZEROS;
  hg: Float64Array = ZEROS;
  hw: Float64Array = ZEROS;
  /** The widest back blend and the mean cut (the fit's grid), and how many of the power line's poles stand along the length (they stay). */
  wMax = 0;
  cutMean = 0;
  polesAlong = 0;
  /** World x of the centre (an integer) and the road's tables' first node. */
  cx = 0;
  nx0 = 0;
  name = "";
  /** The road's centre z, lean, `1 / sqrt(1 + lean^2)` and grade at each node. */
  cz = new Float64Array(NODES);
  lean = new Float64Array(NODES);
  q = new Float64Array(NODES);
  g = new Float64Array(NODES);
  /** The place's reach: a box of world x and z that holds every rectangle's grading and mask, the signs and the lamps. */
  xLo = 0;
  xHi = 0;
  zLo = 0;
  zHi = 0;
  /** The turnouts' cells it covers (`floor(x / VS_CELL)`, both ends), whose turnouts are not made. */
  cellLo = 0;
  cellHi = 0;
  buildingCount = 0;
  buildings: Float64Array = ZEROS;
  /** The count of each kind: house, store, cafe, bar. */
  kinds = [0, 0, 0, 0];
  lotCount = 0;
  lots: Float64Array = ZEROS;
  parkingCount = 0;
  parking: Float64Array = ZEROS;
  pathCount = 0;
  paths: Float64Array = ZEROS;
  rectCount = 0;
  rects: Float64Array = ZEROS;
  itemCount = 0;
  items: Float64Array = ZEROS;
  /** The junction sign: its place, the way its face looks, its id, and the distance to the village from it in whole kilometres and tenths (`junctionKm`, `junctionTenth`). 0 and false where the road gave no place. */
  junction = false;
  junctionX = 0;
  junctionZ = 0;
  junctionFx = 0;
  junctionFz = 0;
  junctionId = 0;
  junctionKm = 0;
  junctionTenth = 0;
  /** The walkers' walls: a bar for each building, in the walked ground's own vocabulary (`town/steps/field.ts`). */
  steps: Steps = { stands: [], bars: [] };
  /** The worst deviation of the natural ground from the plane over the fit's grid, and the most it stands over (cut) and under (fill) it. */
  worst = 0;
  cut = 0;
  fill = 0;
}

/** The id of the village's thing with this code. */
export function villageId(k: number, code: number): number {
  return VG_ID_BASE + 64 * (k + VG_K_BIAS) + code;
}

/** The hash of (seed, valley, salt, n), 32 bits, from `imul`, xor and shifts only. */
export function villageHash(seed: number, k: number, salt: number, n: number): number {
  let h = Math.imul((seed | 0) ^ salt, 0x85ebca6b);
  h ^= Math.imul(k + VG_K_BIAS, 0xcc9e2d51);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h ^= Math.imul(n + 1, 0x68e31da4);
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  return h >>> 0;
}

/** Whether valley `k` has a village at all (its draw), before the ground is read. */
export function wantsVillage(seed: number, k: number): boolean {
  return k !== 0 && villageHash(seed, k, VG_SALT_PLACE, 0) / 4294967296 < VG_SHARE;
}

/** The tables' value of `arr` at world x (linear between nodes). */
function at(v: Village, arr: Float64Array, x: number): number {
  const s = x - v.nx0;
  const i = min(NODES - 2, max(0, floor(s)));
  const f = s - i;
  return (arr[i] as number) + ((arr[i + 1] as number) - (arr[i] as number)) * f;
}

/**
 * The plane the ground is graded to, at world x: a valley village's, the road's grade at x (level across). A highway village's is the highway's grade at the point's z (level across, following the highway along), so it takes
 * the z (`z`; without one the middle of its length).
 */
export function villagePlaneAt(v: Village, x: number, z?: number): number {
  if (v.site === SITE_HIGHWAY) return highwayPlaneAt(v, z === undefined ? (v.zA + v.zB) / 2 : z);
  return at(v, v.g, x);
}

/** A highway village's plane at z: the highway's grade over its table (linear between the metres). */
export function highwayPlaneAt(v: Village, z: number): number {
  const s = z - v.hn0;
  const i = min(v.hnCount - 2, max(0, floor(s)));
  return (v.hg[i] as number) + ((v.hg[i + 1] as number) - (v.hg[i] as number)) * (s - i);
}

/** A highway village's highway centre x at z over its table. */
export function highwayCentreAt(v: Village, z: number): number {
  const s = z - v.hn0;
  const i = min(v.hnCount - 2, max(0, floor(s)));
  return (v.hx[i] as number) + ((v.hx[i + 1] as number) - (v.hx[i] as number)) * (s - i);
}

/** The road's centre z at world x over a village's tables. */
export function villageCentreAt(v: Village, x: number): number {
  return at(v, v.cz, x);
}

/** The world z of the point (x, b) of the frame on a side. */
export function villageZ(v: Village, x: number, side: number, b: number): number {
  return at(v, v.cz, x) + (side * (ROAD_BED_HALF + b)) / at(v, v.q, x);
}

/** The fit's tallies: the most the ground stands over the plane and under it, and the worst deviation. */
const ACC = new Float64Array(3);

/** Whether a village centred at world x `cx` of valley `k` fits (see the file's head). Leaves the cut, fill and worst in `ACC`. */
function fits(seed: number, k: number, cx: number): boolean {
  ACC[0] = 0;
  ACC[1] = 0;
  ACC[2] = 0;
  for (let a = -VG_REACH; a <= VG_REACH; a += VG_STEP) {
    const x = cx + a;
    const road = inlandRoadAt(seed, k, x);
    if (road === null) return false;
    if (abs(road.centreDz) > VG_MAX_SLOPE || abs(road.centreDDz) > VG_MAX_CURVE) return false;
    const len = sqrt(1 + road.centreDz * road.centreDz);
    // The river's numbers at once: the engine's register is the next ground read's to clobber.
    const river = riverProfileAt(seed, k, x);
    const rz = river === null ? 0 : river.zc;
    const rBed = river === null ? 0 : river.bedHalf;
    const rLevel = river === null ? 0 : river.level;
    const wet = river !== null;
    for (let s = 0; s < 2; s++) {
      const side = s === 0 ? 1 : -1;
      for (let o = 0; o < 3; o++) {
        const out = o === 0 ? VG_OUT0 : o === 1 ? VG_OUT1 : VG_OUT2;
        const z = road.centreZ + side * (ROAD_BED_HALF + out) * len;
        const h = valleyGroundAt(seed, x, z).h;
        const dev = h - road.grade;
        if (abs(dev) > VG_TOL) return false;
        if (wet) {
          if (abs(z - rz) < rBed + VG_RIVER_CLEAR) return false;
          if (h < rLevel + VG_DRY) return false;
        }
        if (o === 2 && !beyondTown(seed, x, z)) return false;
        ACC[0] = max(ACC[0] as number, dev);
        ACC[1] = max(ACC[1] as number, -dev);
        ACC[2] = max(ACC[2] as number, abs(dev));
      }
    }
  }
  return true;
}

/** Fills the road's tables of `v` from its centre, or answers false where the road is missing. */
function tabulate(v: Village): boolean {
  for (let j = 0; j < NODES; j++) {
    const r = inlandRoadAt(v.seed, v.k, v.nx0 + j);
    if (r === null) return false;
    v.cz[j] = r.centreZ;
    v.lean[j] = r.centreDz;
    v.q[j] = 1 / sqrt(1 + r.centreDz * r.centreDz);
    v.g[j] = r.grade;
  }
  return true;
}

/** One lot while the layout is made. */
type Lot = { side: number; a0: number; a1: number; ac: number; w: number; building: number; kind: number };

/** The layout's stream: one counter, each draw a fraction of 1. */
function stream(seed: number, k: number): () => number {
  let n = 0;
  return () => villageHash(seed, k, VG_SALT_LAYOUT, n++) / 4294967296;
}

/** The index of the lot among `lots` (not taken) nearest `ac`, on `side` when `side` is not 0, or -1. */
function nearestLot(lots: Lot[], ac: number, side: number, near: number): number {
  let best = -1;
  let bestD = near;
  for (let i = 0; i < lots.length; i++) {
    const l = lots[i] as Lot;
    if (l.kind !== -1 || (side !== 0 && l.side !== side)) continue;
    const d = abs(l.ac - ac);
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  return best;
}

/** Lays the lots, the buildings, the strips and the paths in `v`. */
function layout(v: Village): void {
  const rnd = stream(v.seed, v.k);
  const lots: Lot[] = [];
  for (let s = 0; s < 2; s++) {
    const side = s === 0 ? 1 : -1;
    const n = VG_LOTS0 + floor(rnd() * 3);
    const w: number[] = [];
    let sum = 0;
    for (let i = 0; i < n; i++) {
      const wi = VG_LOT_W0 + rnd() * VG_LOT_DW;
      w.push(wi);
      sum += wi;
    }
    const free = 2 * VG_SPAN - sum;
    const wt: number[] = [];
    let wtSum = 0;
    for (let i = 0; i <= n; i++) {
      const x = 0.2 + rnd();
      wt.push(x);
      wtSum += x;
    }
    let a = -VG_SPAN;
    for (let i = 0; i < n; i++) {
      a += (free * (wt[i] as number)) / wtSum;
      const wi = w[i] as number;
      lots.push({ side, a0: a, a1: a + wi, ac: a + wi / 2, w: wi, building: -1, kind: -1 });
      a += wi;
    }
  }
  const empty = 1 + floor(rnd() * 2);
  // The store on the lot nearest the centre (the + side first on a tie); the cafe on the opposite side within 45 m, else the nearest other lot; the bar on a hashed one of the rest; then the empties.
  const store = nearestLot(lots, 0, 0, Infinity);
  (lots[store] as Lot).kind = KIND_STORE;
  let cafe = nearestLot(lots, (lots[store] as Lot).ac, -(lots[store] as Lot).side, 45);
  if (cafe < 0) cafe = nearestLot(lots, (lots[store] as Lot).ac, 0, Infinity);
  (lots[cafe] as Lot).kind = KIND_CAFE;
  const rest: number[] = [];
  for (let i = 0; i < lots.length; i++) if ((lots[i] as Lot).kind === -1) rest.push(i);
  const bar = rest.splice(floor(rnd() * rest.length), 1)[0] as number;
  (lots[bar] as Lot).kind = KIND_BAR;
  const empties: number[] = [];
  for (let e = 0; e < empty; e++) empties.push(rest.splice(floor(rnd() * rest.length), 1)[0] as number);
  for (const i of empties) (lots[i] as Lot).kind = -2;
  for (const l of lots) if (l.kind === -1) l.kind = KIND_HOUSE;
  const built = lots.filter((l) => l.kind >= 0).length;
  v.lotCount = lots.length;
  v.buildingCount = built;
  v.buildings = new Float64Array(built * BUILDING_STRIDE);
  v.lots = new Float64Array(lots.length * LOT_STRIDE);
  const shops = lots.filter((l) => l.kind === KIND_STORE || l.kind === KIND_CAFE || l.kind === KIND_BAR).length;
  v.parking = new Float64Array(shops * PARK_STRIDE);
  v.paths = new Float64Array(built * PATH_STRIDE);
  v.rects = new Float64Array((built * 2 + shops) * RECT_STRIDE);
  v.rectCount = 0;
  v.parkingCount = 0;
  v.pathCount = 0;
  const bars: Bar[] = [];
  let bi = 0;
  const pushRect = (cx: number, cz: number, ux: number, uz: number, hu: number, hv: number, kind: number): void => {
    const o = v.rectCount * RECT_STRIDE;
    v.rects[o] = cx;
    v.rects[o + 1] = cz;
    v.rects[o + 2] = ux;
    v.rects[o + 3] = uz;
    v.rects[o + 4] = hu;
    v.rects[o + 5] = hv;
    v.rects[o + 6] = kind;
    v.rects[o + 7] = sqrt(hu * hu + hv * hv) + 12.5;
    v.rectCount++;
  };
  for (let li = 0; li < lots.length; li++) {
    const l = lots[li] as Lot;
    const lo = li * LOT_STRIDE;
    v.lots[lo] = l.side;
    v.lots[lo + 1] = l.a0;
    v.lots[lo + 2] = l.a1;
    v.lots[lo + 3] = l.kind >= 0 ? bi : -1;
    const corner = (n: number, a: number, b: number): void => {
      const x = v.cx + a;
      v.lots[lo + 4 + 2 * n] = x;
      v.lots[lo + 5 + 2 * n] = villageZ(v, x, l.side, b);
    };
    corner(0, l.a0, 0);
    corner(1, l.a1, 0);
    corner(2, l.a1, VG_LOT_DEEP);
    corner(3, l.a0, VG_LOT_DEEP);
    if (l.kind < 0) continue;
    const shop = l.kind !== KIND_HOUSE;
    let len: number;
    let dep: number;
    if (l.kind === KIND_HOUSE) {
      len = VG_HOUSE_L0 + rnd() * VG_HOUSE_DL;
      dep = VG_HOUSE_W0 + rnd() * VG_HOUSE_DW;
    } else if (l.kind === KIND_BAR) {
      len = VG_BAR_L0 + rnd() * VG_BAR_DL;
      dep = VG_BAR_W0 + rnd() * VG_BAR_DW;
    } else {
      len = VG_SHOP_L0 + rnd() * VG_SHOP_DL;
      dep = VG_SHOP_W0 + rnd() * VG_SHOP_DW;
    }
    len = min(len, l.w - 2 * VG_SIDE_GAP);
    const back0 = shop ? VG_BACK_SHOP : VG_BACK0;
    const setback = back0 + rnd() * (VG_BACK0 + VG_BACK_D - back0);
    const room = max(0, (l.w - len) / 2 - VG_SIDE_GAP);
    const a = l.ac + (2 * rnd() - 1) * room;
    const x = v.cx + a;
    const lean = at(v, v.lean, x);
    const tl = sqrt(1 + lean * lean);
    const ux = 1 / tl;
    const uz = lean / tl;
    // The way out across the road on the lot's side is (-lean, 1) / tl times the side; the building's normal looks the other way, at the road.
    const nx = (lean * l.side) / tl;
    const nz = -l.side / tl;
    const z = villageZ(v, x, l.side, setback + dep / 2);
    const storeys = l.kind === KIND_HOUSE ? 1 + floor(rnd() * 2) : l.kind === KIND_BAR ? 1 + floor(rnd() * 2) : 1;
    const roof = rnd() < 0.5 ? ROOF_GABLE : ROOF_HIP;
    const era = floor(rnd() * ERAS);
    const seed32 = villageHash(v.seed, v.k, VG_SALT_LAYOUT, 4096 + bi);
    const o = bi * BUILDING_STRIDE;
    v.buildings[o + B_ID] = (v.k + VG_K_BIAS) * 32 + bi;
    v.buildings[o + B_KIND] = l.kind;
    v.buildings[o + B_X] = x;
    v.buildings[o + B_Z] = z;
    v.buildings[o + B_UX] = ux;
    v.buildings[o + B_UZ] = uz;
    v.buildings[o + B_NX] = nx;
    v.buildings[o + B_NZ] = nz;
    v.buildings[o + B_HU] = len / 2;
    v.buildings[o + B_HV] = dep / 2;
    v.buildings[o + B_STOREYS] = storeys;
    v.buildings[o + B_SEED] = seed32;
    v.buildings[o + B_ROOF] = roof;
    v.buildings[o + B_ERA] = era;
    v.buildings[o + B_SIDE] = l.side;
    v.buildings[o + B_LOT] = li;
    l.building = bi;
    v.kinds[l.kind] = (v.kinds[l.kind] as number) + 1;
    bars.push({ cx: x, cz: z, ux, uz, hu: len / 2, hv: dep / 2, radius: HULL_RADIUS });
    pushRect(x, z, ux, uz, len / 2, dep / 2, RECT_BUILDING);
    // The front path: from the door point straight to the bed's edge, `setback` m along the normal.
    const dx = x + nx * (dep / 2);
    const dz = z + nz * (dep / 2);
    const po = v.pathCount * PATH_STRIDE;
    v.paths[po] = bi;
    v.paths[po + 1] = dx;
    v.paths[po + 2] = dz;
    v.paths[po + 3] = dx + nx * setback;
    v.paths[po + 4] = dz + nz * setback;
    v.pathCount++;
    pushRect(dx + nx * (setback / 2), dz + nz * (setback / 2), ux, uz, VG_PATH_W / 2, setback / 2, RECT_PATH);
    if (shop) {
      // The gravel strip along the lot's whole frontage, `VG_PARK` deep from the bed's edge, on the tangent at the lot's middle.
      const px = v.cx + l.ac;
      const pl = at(v, v.lean, px);
      const pt = sqrt(1 + pl * pl);
      const pux = 1 / pt;
      const puz = pl / pt;
      const pz = villageZ(v, px, l.side, VG_PARK / 2);
      const hu = l.w / 2;
      const hv = VG_PARK / 2;
      const ko = v.parkingCount * PARK_STRIDE;
      v.parking[ko] = li;
      v.parking[ko + 1] = px;
      v.parking[ko + 2] = pz;
      v.parking[ko + 3] = pux;
      v.parking[ko + 4] = puz;
      v.parking[ko + 5] = hu;
      v.parking[ko + 6] = hv;
      for (let c = 0; c < 4; c++) {
        const su = c === 0 || c === 3 ? -1 : 1;
        const sv = c < 2 ? -1 : 1;
        v.parking[ko + 7 + 2 * c] = px + su * hu * pux + sv * hv * puz;
        v.parking[ko + 8 + 2 * c] = pz + su * hu * puz - sv * hv * pux;
      }
      v.parkingCount++;
      pushRect(px, pz, pux, puz, hu, hv, RECT_PARKING);
    }
    bi++;
  }
  v.steps = { stands: [], bars };
}

/** Lays the signs, the lamps and the junction sign, and the reach box. */
function furnish(v: Village): void {
  const rnd = stream(v.seed, v.k + 4096);
  const lamps = VG_LAMPS0 + floor(rnd() * 3);
  v.itemCount = 2 + lamps;
  v.items = new Float64Array(v.itemCount * ITEM_STRIDE);
  const spot = (n: number, code: number, a: number, side: number, out: number, face: number, hu: number, hv: number): void => {
    const x = v.cx + a;
    const lean = at(v, v.lean, x);
    const tl = sqrt(1 + lean * lean);
    const o = n * ITEM_STRIDE;
    v.items[o] = villageId(v.k, code);
    v.items[o + 1] = code;
    v.items[o + 2] = x;
    v.items[o + 3] = villageZ(v, x, side, out);
    v.items[o + 4] = face / tl;
    v.items[o + 5] = (face * lean) / tl;
    v.items[o + 6] = 1 / tl;
    v.items[o + 7] = lean / tl;
    v.items[o + 8] = hu;
    v.items[o + 9] = hv;
  };
  // Entering from the highway (x rising) the right hand is the road's -z side and the sign's face looks back down the road (-x); entering from the far end, the +z side and its face looks +x.
  spot(0, ITEM_SIGN_LOW, -VG_SIGN_A, -1, VG_SIGN_OUT, -1, VG_SIGN_HU, VG_SIGN_HV);
  spot(1, ITEM_SIGN_HIGH, VG_SIGN_A, 1, VG_SIGN_OUT, 1, VG_SIGN_HU, VG_SIGN_HV);
  const first = rnd() < 0.5 ? 1 : -1;
  for (let i = 0; i < lamps; i++) {
    const side = i % 2 === 0 ? first : -first;
    let a = -VG_LAMP_SPAN + (2 * VG_LAMP_SPAN * i) / (lamps - 1) + (rnd() - 0.5) * 8;
    // Off any front path of its side (a door's a, within 2.5 m).
    for (let b = 0; b < v.buildingCount; b++) {
      const o = b * BUILDING_STRIDE;
      if ((v.buildings[o + B_SIDE] as number) === side && abs((v.buildings[o + B_X] as number) - v.cx - a) < 2.5) a += 3.5;
    }
    spot(2 + i, ITEM_LAMP0 + i, a, side, VG_LAMP_OUT, 1, VG_LAMP_R, VG_LAMP_R);
  }
  // The junction sign, VG_JUNCTION_A m past the road's start (past the join's deck and clear of the bridge), beside the road on the driver's right, always: leaving the highway inland (x rising) the right hand is the road's -z side. The ground
  // there falls away from the bed (about 0.2 m at 3 m out, 1.2 m at 6 m): the drawing buries each post in the ground under it.
  const start = roadStartX(v.seed, v.k);
  const jx = start + VG_JUNCTION_A;
  const road = inlandRoadAt(v.seed, v.k, jx);
  if (road !== null) {
    const len = sqrt(1 + road.centreDz * road.centreDz);
    const side = -1;
    v.junction = true;
    v.junctionX = jx;
    v.junctionZ = road.centreZ + side * (ROAD_BED_HALF + VG_JUNCTION_OUT) * len;
    v.junctionFx = -1 / len;
    v.junctionFz = -road.centreDz / len;
    v.junctionId = villageId(v.k, JUNCTION_CODE);
    const tenths = round((v.cx - jx) / 100);
    v.junctionKm = floor(tenths / 10);
    v.junctionTenth = tenths - v.junctionKm * 10;
  }
  // The reach: every rectangle's grading and mask, the items.
  let xLo = v.cx - VG_HALF;
  let xHi = v.cx + VG_HALF;
  let zLo = Infinity;
  let zHi = -Infinity;
  for (let i = 0; i < v.rectCount; i++) {
    const o = i * RECT_STRIDE;
    const r = v.rects[o + 7] as number;
    xLo = min(xLo, (v.rects[o] as number) - r);
    xHi = max(xHi, (v.rects[o] as number) + r);
    zLo = min(zLo, (v.rects[o + 1] as number) - r);
    zHi = max(zHi, (v.rects[o + 1] as number) + r);
  }
  for (let i = 0; i < v.itemCount; i++) {
    zLo = min(zLo, (v.items[i * ITEM_STRIDE + 3] as number) - 3);
    zHi = max(zHi, (v.items[i * ITEM_STRIDE + 3] as number) + 3);
  }
  v.xLo = xLo;
  v.xHi = xHi;
  v.zLo = zLo;
  v.zHi = zHi;
}

/**
 * Valley `k`'s village of seed `seed`, or null where it has none; undefined where it cannot be made now (a village is being made, or the town's site is being read). Reads the engine's road and ground: not asked from inside one of
 * the engine's own stages that holds its registers, and never makes one that is made already (`lookup.ts` keeps them).
 */
export function makeVillage(seed: number, k: number): Village | null | undefined {
  if (villageMaking() || readingSite()) return undefined;
  if (k <= -VG_K_BIAS || k >= VG_K_BIAS || !wantsVillage(seed, k)) return null;
  const start = roadStartX(seed, k);
  if (!(start < Infinity)) return null;
  villageEnter();
  try {
    let best = -1;
    let bestWorst = Infinity;
    let bestCut = 0;
    let bestFill = 0;
    const span = VG_TO - VG_FROM + 1;
    for (let i = 0; i < VG_CANDIDATES; i++) {
      const cx = start + VG_FROM + floor((villageHash(seed, k, VG_SALT_PLACE, 1 + i) / 4294967296) * span);
      if (cx + VG_HALF + 8 >= INLAND_FAR) continue;
      if (!fits(seed, k, cx)) continue;
      if ((ACC[2] as number) < bestWorst) {
        bestWorst = ACC[2] as number;
        bestCut = ACC[0] as number;
        bestFill = ACC[1] as number;
        best = cx;
      }
    }
    if (best < 0) return null;
    const v = new Village();
    v.seed = seed;
    v.k = k;
    v.cx = best;
    v.nx0 = best - VG_HALF;
    v.worst = bestWorst;
    v.cut = bestCut;
    v.fill = bestFill;
    if (!tabulate(v)) return null;
    v.name = villageNameFor(seed, k);
    v.cellLo = floor((best - VG_HALF) / VS_CELL);
    v.cellHi = floor((best + VG_HALF) / VS_CELL);
    layout(v);
    furnish(v);
    return v;
  } finally {
    villageLeave();
  }
}
