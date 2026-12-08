/**
 * A turnout, as a record: made once for (seed, valley, cell) from the engine's road and ground, kept by `lookup.ts`. A pure function of those three, so that every thread makes the same one.
 *
 * The frame is the road's own: `a` metres of world x from the lot's upstream end (x grows inland), `b` metres across from the bed's edge (`ROAD_BED_HALF`) on the lot's side, as the engine measures the
 * road's offset (`u = (z - centreZ(x)) / sqrt(1 + slope^2)`). The road's centre z, its lean, `1 / sqrt(1 + lean^2)` and its grade are tabled at every metre from 8 m before the lot to 8 m past it, so that a ground
 * sample reads them by interpolation and calls no engine function.
 *
 * Making one asks the engine for the road and the ground (`valleyGroundAt`, before the place's shape): up to 3 candidates x 2 sides x 9 footprint points. It never reads the place's shape, so the ground it reads is
 * the same whatever the place has laid; `making()` is true while it runs, and the hooks answer nothing then.
 *
 * **Kinds** (`kind`, from the cell's hash: `VS_DRAW_I`): 0 the turnout; 1 a picnic ground (the lot, and behind its back edge an apron graded to the lot's plane holding three picnic tables, `tables`, solid to a car: `things.ts`,
 * `constrainTurnout`); 2 a river trail (the lot on the river's side of the road at the x of the cell whose bank is nearest, a foot path of nodes `px`, `pz` every 2 m over the natural ground to 1.5 m short of the water, a marker post
 * at its head and a second bench at its end). A cell whose asked kind does not fit has the plain turnout, made as it was before kinds (`VALLEY_STOP_GEN` 1): same candidates, same side first, same lot.
 *
 * Simulation code: `+ - * /`, `floor`, `round`, `abs`, `min`, `max`, `sqrt`, `imul` only.
 */
import { inlandRoadAt, riverProfileAt, valleyGroundAt } from "@csarkosh/engine/sim/olympic";
import { ROAD_BED_HALF } from "@csarkosh/engine/sim/road";
import { beyondTown } from "../town/clearing.js";
import { readingSite } from "../town/reading.js";
import { KNOCK_BOX, KNOCK_RADIUS } from "../town/knockables.js";
import { VALLEY_SPACING } from "@csarkosh/engine/sim/valleys";
import { INLAND_FAR, roadStartX } from "../town/valleyRoad.js";
import {
  VS_APRON_A0, VS_APRON_A1, VS_APRON_DEEP, VS_BENCH_A, VS_BENCH_B, VS_BIN_A, VS_BIN_B, VS_BLEND, VS_CANDIDATES, VS_CELL, VS_DEPTH, VS_DRAW_I, VS_DRY, VS_ID_BASE, VS_K_BIAS, VS_LEN, VS_MARGIN, VS_MARK_A, VS_MARK_B, VS_MAX_CURVE, VS_MAX_SLOPE,
  VS_PATH_A, VS_PATH_CLIMB, VS_PATH_DROP, VS_PATH_CLUTTER_RAMP, VS_PATH_CLUTTER_SHUT, VS_PATH_I, VS_PATH_MAX, VS_PATH_MIN, VS_PATH_SCAN, VS_PATH_STEP, VS_PATH_STOP, VS_PATH_SWAY, VS_PATH_TREE_RAMP, VS_PATH_TREE_SHUT, VS_PATH_TRIES, VS_PATH_WAVE, VS_PATH_WET,
  VS_PICNIC_SHARE, VS_RIVER_CLEAR, VS_SALT_PLACE, VS_SIGN_A, VS_SIGN_B, VS_SIGN_HU, VS_SIGN_HV, VS_SKIP, VS_TABLE_A0, VS_TABLE_B, VS_TABLE_DA, VS_TABLE_HU, VS_TABLE_HV, VS_TABLE_I, VS_TABLE_JIT, VS_TABLE_TURN, VS_TABLES, VS_TAPER, VS_TOL,
  VS_TRAIL_SHARE,
} from "../town/valleyStopTuning.js";
import { NODE_PAD, NODES } from "./frame.js";
import { turnoutName } from "./names.js";
import { villageMaking } from "../villages/guard.js";
import { villageCovers } from "../villages/lookup.js";

const abs = Math.abs;
const floor = Math.floor;
const max = Math.max;
const min = Math.min;
const round = Math.round;
const sqrt = Math.sqrt;

export { NODE_PAD, NODES };

/** The kinds of a stop (`Turnout.kind`). */
export const KIND_TURNOUT = 0;
export const KIND_PICNIC = 1;
export const KIND_TRAIL = 2;

/** What an item is: its kind code in `items`. */
export const ITEM_BENCH = 0;
export const ITEM_BIN = 1;
export const ITEM_SIGN = 2;
/**
 * The numbers an item takes in `items`: id, kind, x, z, heading (hx, hz, toward the road), the box's axis along the road (ux, uz) and its half length and half width (a round thing's both its radius). The bench and the sign are boxes
 * (the sign's plate looks along the road, along (ux, uz), and is wide across it); the bin is round.
 */
export const ITEM_STRIDE = 10;
/** The things every stop has (bench, bin, sign: the drawing's) and the most any has (a river trail's far bench is the fourth, code 3). */
export const LOT_ITEMS = 3;
export const MAX_ITEMS = 4;
/** The numbers a picnic table takes in `tables`: x, z, the long axis (ux, uz), half along it and half across. */
export const TABLE_STRIDE = 6;
/** The item code of a river trail's far bench (its id's, and its place in `items`). */
export const ITEM_FAR_BENCH = 3;

const NO_NODES = new Float64Array(0);

export class Turnout {
  seed = 0;
  k = 0;
  c = 0;
  /** +1 where the lot is on the road's +z side, -1 on its -z side. */
  side = 1;
  /** World x of the lot's upstream (lower x) end. */
  x0 = 0;
  /** The name on its sign: capitals and a space. */
  name = "";
  /** The place's reach: the lot and its blend, as a box of world x and z (z wide enough for any bend of the road across it). */
  xLo = 0;
  xHi = 0;
  zLo = 0;
  zHi = 0;
  /** World x of the tables' first node. */
  nx0 = 0;
  /** The road's centre z, its lean, `1 / sqrt(1 + lean^2)` and its grade, at each node. */
  cz = new Float64Array(NODES);
  lean = new Float64Array(NODES);
  q = new Float64Array(NODES);
  g = new Float64Array(NODES);
  /** The lot's four corners in the world (x, z each): its upstream end on the road's edge, the downstream end, the back's two ends. */
  corners = new Float64Array(8);
  /** What kind of stop: `KIND_TURNOUT`, `KIND_PICNIC` or `KIND_TRAIL`. */
  kind = 0;
  /** What stands on it: `itemCount` things of `ITEM_STRIDE` numbers (3: bench, bin, sign; a river trail's 4th is its far bench, `ITEM_FAR_BENCH`, a bench in the item kind's code `ITEM_BENCH`, its heading toward the river). */
  items = new Float64Array(MAX_ITEMS * ITEM_STRIDE);
  itemCount = LOT_ITEMS;
  /** A picnic ground's tables (`tableCount` of `TABLE_STRIDE` numbers: x, z, long axis, half along and half across: the walls a car meets) and the apron's four corners in the world (x, z each: the road's edge side first, as `corners`). 0 and untouched for the other kinds. */
  tableCount = 0;
  tables = new Float64Array(VS_TABLES * TABLE_STRIDE);
  apron = new Float64Array(8);
  /** A river trail's path: `pathN` nodes (x in `px`, z in `pz`; the heights are the ground's), a node every 2 m from the lot's back edge to 1.5 m short of the water (the last a little nearer than 2 m to the one before), its length in metres, the box the mask tests before the distance, and the marker post's place at its head. */
  pathN = 0;
  px: Float64Array = NO_NODES;
  pz: Float64Array = NO_NODES;
  pathLen = 0;
  pxLo = 0;
  pxHi = 0;
  pzLo = 0;
  pzHi = 0;
  markerX = 0;
  markerZ = 0;
  /** The most the natural ground stands over the plane (cut) and under it (fill), metres, over the footprint's nine points. */
  cut = 0;
  fill = 0;
}

/** How deep inside a making the code is: the hooks answer nothing while it is over zero. */
const DEPTH = new Float64Array(1);

/** Whether a turnout is being made right now (so any ground read in the meantime sees none laid). */
export function making(): boolean {
  return (DEPTH[0] as number) > 0 || villageMaking();
}

/** The id of a turnout's thing with this code (`VS_ID_BASE`; 8 to a turnout). */
export function turnoutId(k: number, c: number, code: number): number {
  return VS_ID_BASE + 8 * ((k + VS_K_BIAS) * 128 + c) + code;
}

/** The hash of (seed, valley, cell, candidate), 32 bits, from `imul`, xor and shifts only: the stream's own. */
export function turnoutHash(seed: number, k: number, c: number, i: number): number {
  let h = Math.imul((seed | 0) ^ VS_SALT_PLACE, 0x85ebca6b);
  h ^= Math.imul(k + VS_K_BIAS, 0xcc9e2d51);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h ^= Math.imul(c, 0x1b873593);
  h = Math.imul(h ^ (h >>> 13), 0x297a2d39);
  h ^= Math.imul(i + 1, 0x68e31da4);
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  return h >>> 0;
}

/** Fills the tables of `t` from the road, or answers false where the road is missing, leans too much or bends too sharply over the lot and its blend. */
function tabulate(t: Turnout): boolean {
  for (let j = 0; j < NODES; j++) {
    const r = inlandRoadAt(t.seed, t.k, t.nx0 + j);
    if (r === null) return false;
    if (abs(r.centreDz) > VS_MAX_SLOPE || abs(r.centreDDz) > VS_MAX_CURVE) return false;
    t.cz[j] = r.centreZ;
    t.lean[j] = r.centreDz;
    t.q[j] = 1 / sqrt(1 + r.centreDz * r.centreDz);
    t.g[j] = r.grade;
  }
  return true;
}

/** The tables' value of `arr` at world x (linear between nodes). */
function at(t: Turnout, arr: Float64Array, x: number): number {
  const s = x - t.nx0;
  const i = min(NODES - 2, max(0, floor(s)));
  const f = s - i;
  return (arr[i] as number) + ((arr[i + 1] as number) - (arr[i] as number)) * f;
}

/** The world z of the point (a, b) of the lot's frame. */
function zOf(t: Turnout, a: number, b: number): number {
  const x = t.x0 + a;
  return at(t, t.cz, x) + (t.side * (ROAD_BED_HALF + b)) / at(t, t.q, x);
}

/** The footprint's nine points as (a, b): rows at the road's edge, the middle and the back, each with its two ends and its middle. */
function footprint(row: number, col: number): { a: number; b: number } {
  const b = (VS_DEPTH * row) / 2;
  const inset = (VS_TAPER * b) / VS_DEPTH;
  return { a: inset + ((VS_LEN - 2 * inset) * col) / 2, b };
}

/** The most the ground stands over the plane and under it so far over the points `pointFits` has passed (registers: a fraction is not handed through a call). */
const ACC = new Float64Array(2);

/** Whether the point (a, b) of the lot's frame fits: the natural ground within `VS_TOL` of the road's grade, the river's bed edge `VS_RIVER_CLEAR` away and its water `VS_DRY` under the ground. Folds the deviation into `ACC`. */
function pointFits(t: Turnout, a: number, b: number): boolean {
  const x = t.x0 + a;
  const z = zOf(t, a, b);
  const road = inlandRoadAt(t.seed, t.k, x);
  if (road === null) return false;
  const h = valleyGroundAt(t.seed, x, z).h;
  const dev = h - road.grade;
  if (abs(dev) > VS_TOL) return false;
  ACC[0] = max(ACC[0] as number, dev);
  ACC[1] = max(ACC[1] as number, -dev);
  const river = riverProfileAt(t.seed, t.k, x);
  if (river !== null) {
    if (abs(z - river.zc) < river.bedHalf + VS_RIVER_CLEAR) return false;
    if (h < river.level + VS_DRY) return false;
  }
  return true;
}

/**
 * Whether the lot on `t.side` fits: the natural ground within `VS_TOL` of the road's grade at nine points, the lot and its blend out of the town's reach, and the river's bed edge at least `VS_RIVER_CLEAR` from it and
 * its water `VS_DRY` under the ground. Leaves the cut and fill in `t`.
 */
function fits(t: Turnout): boolean {
  ACC[0] = 0;
  ACC[1] = 0;
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 3; col++) {
      const p = footprint(row, col);
      if (!pointFits(t, p.a, p.b)) return false;
    }
  }
  t.cut = ACC[0] as number;
  t.fill = ACC[1] as number;
  return true;
}

/** Whether the apron of a picnic ground (its rectangle, at nine points) fits as the lot does; folds its cut and fill into `t`'s. */
function apronFits(t: Turnout): boolean {
  ACC[0] = t.cut;
  ACC[1] = t.fill;
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 3; col++) {
      const a = VS_APRON_A0 + ((VS_APRON_A1 - VS_APRON_A0) * col) / 2;
      const b = VS_DEPTH + (VS_APRON_DEEP * row) / 2;
      if (!pointFits(t, a, b)) return false;
    }
  }
  t.cut = ACC[0] as number;
  t.fill = ACC[1] as number;
  return true;
}

/** Which side of the road the river is on at the lot's middle: +1 at higher z, -1 at lower, 0 where there is none. */
function riverSide(t: Turnout): number {
  const x = t.x0 + VS_LEN / 2;
  const river = riverProfileAt(t.seed, t.k, x);
  if (river === null) return 0;
  return river.zc > at(t, t.cz, x) ? 1 : -1;
}

/** Whether any point of the lot's box and its blend lies in the town's reach. */
function inTown(t: Turnout): boolean {
  for (const x of [t.xLo, (t.xLo + t.xHi) / 2, t.xHi]) {
    for (const z of [t.zLo, (t.zLo + t.zHi) / 2, t.zHi]) if (!beyondTown(t.seed, x, z)) return true;
  }
  return false;
}

/** Lays the lot's corners, its box and its things in `t`, whose tables and side are made. */
function lay(t: Turnout): void {
  const corners = [[0, 0], [VS_LEN, 0], [VS_LEN - VS_TAPER, VS_DEPTH], [VS_TAPER, VS_DEPTH]] as const;
  for (let i = 0; i < 4; i++) {
    const a = (corners[i] as readonly [number, number])[0];
    const b = (corners[i] as readonly [number, number])[1];
    t.corners[2 * i] = t.x0 + a;
    t.corners[2 * i + 1] = zOf(t, a, b);
  }
  t.xLo = t.x0 - VS_BLEND;
  t.xHi = t.x0 + VS_LEN + VS_BLEND;
  let lo = Infinity;
  let hi = -Infinity;
  let qLow = 1;
  for (let j = 0; j < NODES; j++) {
    lo = min(lo, t.cz[j] as number);
    hi = max(hi, t.cz[j] as number);
    qLow = min(qLow, t.q[j] as number);
  }
  const reach = (ROAD_BED_HALF + VS_DEPTH + (t.kind === KIND_PICNIC ? VS_APRON_DEEP : 0) + VS_BLEND + 1) / qLow;
  t.zLo = lo - reach;
  t.zHi = hi + reach;
  const spot = (n: number, kind: number, a: number, b: number): void => {
    const x = t.x0 + a;
    const lean = at(t, t.lean, x);
    const len = sqrt(1 + lean * lean);
    // The road's tangent (1, lean) / len, and the way out across it on the lot's side, (-lean, 1) / len times the side: the heading is toward the road.
    const o = n * ITEM_STRIDE;
    t.items[o] = turnoutId(t.k, t.c, kind);
    t.items[o + 1] = kind;
    t.items[o + 2] = x;
    t.items[o + 3] = zOf(t, a, b);
    t.items[o + 4] = (lean * t.side) / len;
    t.items[o + 5] = -t.side / len;
    t.items[o + 6] = 1 / len;
    t.items[o + 7] = lean / len;
    if (kind === ITEM_BENCH) {
      t.items[o + 8] = (KNOCK_BOX.bench[0] as number) / 2;
      t.items[o + 9] = (KNOCK_BOX.bench[1] as number) / 2;
    } else if (kind === ITEM_SIGN) {
      // The plate's faces look along the road: the box is thin along it and as wide as the plate across it.
      t.items[o + 8] = VS_SIGN_HU;
      t.items[o + 9] = VS_SIGN_HV;
    } else {
      const r = KNOCK_RADIUS["trash can"];
      t.items[o + 6] = 1;
      t.items[o + 7] = 0;
      t.items[o + 8] = r;
      t.items[o + 9] = r;
    }
  };
  spot(0, ITEM_BENCH, VS_BENCH_A, VS_BENCH_B);
  spot(1, ITEM_BIN, VS_BIN_A, VS_BIN_B);
  spot(2, ITEM_SIGN, VS_SIGN_A, VS_SIGN_B);
  t.itemCount = LOT_ITEMS;
  t.tableCount = 0;
  if (t.kind === KIND_PICNIC) layApron(t);
}

/** The hash of (a stream's hash, n) as a fraction of 1, from `imul` and shifts. */
function mix01(h: number, n: number): number {
  let m = Math.imul(h ^ Math.imul(n + 1, 0x9e3779b1), 0x85ebca6b);
  m ^= m >>> 15;
  m = Math.imul(m, 0xc2b2ae35);
  m ^= m >>> 13;
  return (m >>> 0) / 4294967296;
}

/** Lays a picnic ground's apron's corners and its tables, each at its place (a from `VS_TABLE_A0` every `VS_TABLE_DA`, b about `VS_TABLE_B`, hashed) with the long axis along the road turned by a hashed tangent of up to `VS_TABLE_TURN`. */
function layApron(t: Turnout): void {
  const rect = [[VS_APRON_A0, VS_DEPTH], [VS_APRON_A1, VS_DEPTH], [VS_APRON_A1, VS_DEPTH + VS_APRON_DEEP], [VS_APRON_A0, VS_DEPTH + VS_APRON_DEEP]] as const;
  for (let i = 0; i < 4; i++) {
    const p = rect[i] as readonly [number, number];
    t.apron[2 * i] = t.x0 + p[0];
    t.apron[2 * i + 1] = zOf(t, p[0], p[1]);
  }
  const h = turnoutHash(t.seed, t.k, t.c, VS_TABLE_I);
  for (let i = 0; i < VS_TABLES; i++) {
    const a = VS_TABLE_A0 + VS_TABLE_DA * i;
    const b = VS_TABLE_B + (2 * mix01(h, 2 * i) - 1) * VS_TABLE_JIT;
    const turn = (2 * mix01(h, 2 * i + 1) - 1) * VS_TABLE_TURN;
    const x = t.x0 + a;
    const lean = at(t, t.lean, x);
    const len = sqrt(1 + lean * lean);
    // The road's tangent (1, lean) / len, its across (-lean, 1) / len, and the long axis their sum with the turn, as a unit vector.
    const m = 1 / (len * sqrt(1 + turn * turn));
    const o = i * TABLE_STRIDE;
    t.tables[o] = x;
    t.tables[o + 1] = zOf(t, a, b);
    t.tables[o + 2] = (1 - turn * lean) * m;
    t.tables[o + 3] = (lean + turn) * m;
    t.tables[o + 4] = VS_TABLE_HU;
    t.tables[o + 5] = VS_TABLE_HV;
  }
  t.tableCount = VS_TABLES;
}

/** Why a cell asked for a kind it did not get (`FALL`, by the cause's code): counted for tests and tools, one for each cell that fell through to the plain turnout. */
export const FALL_NO_RIVER = 1;
export const FALL_NO_FIT = 2;
export const FALL_TOWN = 3;
export const FALL_SHORT = 4;
export const FALL_LONG = 5;
export const FALL_STEEP = 6;
export const FALL_STRIP = 7;
export const FALL_BENCH = 8;
export const FALL_APRON = 9;
/** Counters of the cells that fell through, by cause (the furthest a cell's tries got), and of the draws of each kind: filled as cells are made, for tests and tools only. */
export const FALL = new Float64Array(12);
export const DRAWN = new Float64Array(3);

/** The cell's draw, a fraction of 1. */
function drawOf(seed: number, k: number, c: number): number {
  return turnoutHash(seed, k, c, VS_DRAW_I) / 4294967296;
}

/** The kind the cell's draw asks for. */
export function askedKind(seed: number, k: number, c: number): number {
  const d = drawOf(seed, k, c);
  return d < VS_TRAIL_SHARE ? KIND_TRAIL : d < VS_TRAIL_SHARE + VS_PICNIC_SHARE ? KIND_PICNIC : KIND_TURNOUT;
}

/** The lot of a plain turnout or a picnic ground (`kind`) in the cell that begins at `begin`: the first of up to three candidates and two sides, the side away from the river first, that fits (and, for a picnic ground, whose apron fits), or null. */
function place(seed: number, k: number, c: number, begin: number, kind: number): Turnout | null {
  for (let i = 0; i < VS_CANDIDATES; i++) {
    const h = turnoutHash(seed, k, c, i);
    const span = VS_CELL - 2 * VS_MARGIN - VS_LEN + 1;
    const x0 = begin + VS_MARGIN + floor((h / 4294967296) * span);
    if (x0 + VS_LEN + NODE_PAD >= INLAND_FAR) continue;
    const t = new Turnout();
    t.seed = seed;
    t.k = k;
    t.c = c;
    t.kind = kind;
    t.x0 = x0;
    t.nx0 = x0 - NODE_PAD;
    if (!tabulate(t)) continue;
    t.side = 1;
    lay(t);
    if (inTown(t)) continue;
    // The side away from the river first; with no river, the +z side.
    const first = riverSide(t) > 0 ? -1 : 1;
    for (let s = 0; s < 2; s++) {
      t.side = s === 0 ? first : -first;
      lay(t);
      if (!fits(t)) continue;
      if (kind === KIND_PICNIC && !apronFits(t)) continue;
      t.name = turnoutName(turnoutHash(seed, k, c, 7));
      return t;
    }
  }
  return null;
}

/** The smooth sway of the path across x, at `s` m along it: a hashed lattice every `VS_PATH_WAVE` m, a cubic ease between, eased in over the first 8 m from the lot's edge. */
function swayAt(h: number, s: number): number {
  const u = s / VS_PATH_WAVE;
  const i = floor(u);
  const f = u - i;
  const w = f * f * (3 - 2 * f);
  const v0 = 2 * mix01(h, i) - 1;
  const v1 = 2 * mix01(h, i + 1) - 1;
  return VS_PATH_SWAY * min(1, s / 8) * (v0 + (v1 - v0) * w);
}

/** The longest a path has nodes: its limit's steps and the ends. */
const PATH_NODES = floor(VS_PATH_MAX / VS_PATH_STEP) + 3;

/**
 * Walks the river trail's path of `t` (its lot made, on the river's side): from the lot's back edge across z toward the river, a node every `VS_PATH_STEP` m with the sway in x, over the natural ground (`valleyGroundAt`; the limits are the natural ground's, the lot's own blend to its plane is not counted), to the first node on ground at or under the water's level + `VS_PATH_WET`, then ends `VS_PATH_STOP` m short of where the ground crosses that. Fills the path, its box, the marker and the far bench and answers 0, or the cause (`FALL_*`)
 * it is not taken: no river, too short, too long (no water within the limit), a step that rises more than `VS_PATH_CLIMB` or falls more than `VS_PATH_DROP`, in the road's bed or out of the valley's strip, no dry place for the bench.
 */
function walkPath(t: Turnout): number {
  const dir = t.side;
  const seed = t.seed;
  const hs = turnoutHash(seed, t.k, t.c, VS_PATH_I);
  const xs = new Float64Array(PATH_NODES);
  const zs = new Float64Array(PATH_NODES);
  const x0 = t.x0 + VS_PATH_A;
  xs[0] = x0;
  zs[0] = zOf(t, VS_PATH_A, VS_DEPTH);
  let n = 1;
  let prevH = 0;
  let prevMargin = 0;
  let edge = -1;
  for (let i = 0; i < PATH_NODES; i++) {
    let x: number;
    let z: number;
    if (i === 0) {
      x = xs[0] as number;
      z = zs[0] as number;
    } else {
      x = x0 + swayAt(hs, i * VS_PATH_STEP);
      const dx = x - (xs[i - 1] as number);
      z = (zs[i - 1] as number) + dir * sqrt(max(VS_PATH_STEP * VS_PATH_STEP - dx * dx, 0));
      xs[i] = x;
      zs[i] = z;
      n = i + 1;
    }
    const river = riverProfileAt(seed, t.k, x);
    if (river === null) return FALL_NO_RIVER;
    const level = river.level + VS_PATH_WET;
    const h = valleyGroundAt(seed, x, z).h;
    if (round(z / VALLEY_SPACING) + 0 !== t.k) return FALL_STRIP;
    if (dir * (z - at(t, t.cz, x)) * at(t, t.q, x) < ROAD_BED_HALF + 1) return FALL_STRIP;
    if (h <= level) {
      if (i === 0) return FALL_NO_FIT;
      // The ground crosses the level between the last node and this one: the edge, along the path.
      const frac = prevMargin / (prevMargin - (h - level));
      edge = (i - 1 + frac) * VS_PATH_STEP;
      break;
    }
    if (i > 0 && (h - prevH > VS_PATH_CLIMB || prevH - h > VS_PATH_DROP)) return FALL_STEEP;
    prevH = h;
    prevMargin = h - level;
  }
  if (edge < 0) return FALL_LONG;
  const end = edge - VS_PATH_STOP;
  if (end < VS_PATH_MIN) return FALL_SHORT;
  // The nodes to the last whole step, and one at the end where it falls between.
  const whole = floor(end / VS_PATH_STEP);
  let count = whole + 1;
  const rem = end - whole * VS_PATH_STEP;
  if (rem > 0.05) {
    const x = x0 + swayAt(hs, end);
    const dx = x - (xs[whole] as number);
    xs[count] = x;
    zs[count] = (zs[whole] as number) + dir * sqrt(max(rem * rem - dx * dx, 0));
    count++;
    const river = riverProfileAt(seed, t.k, x);
    if (river === null) return FALL_NO_RIVER;
    if (valleyGroundAt(seed, x, zs[count - 1] as number).h <= river.level + VS_PATH_WET) return FALL_STEEP;
  }
  if (n < count) return FALL_LONG;
  let length = 0;
  for (let i = 1; i < count; i++) {
    const ex = (xs[i] as number) - (xs[i - 1] as number);
    const ez = (zs[i] as number) - (zs[i - 1] as number);
    length += sqrt(ex * ex + ez * ez);
  }
  if (length < VS_PATH_MIN) return FALL_SHORT;
  if (length > VS_PATH_MAX) return FALL_LONG;
  // The far bench: at the end, or a node or two back, where both its ends stand over the water's level; facing along the path's last step, toward the river.
  const bench = KNOCK_BOX.bench;
  let placed = false;
  for (let back = 0; back < 3 && !placed; back++) {
    const j = count - 1 - back;
    if (j < 1) break;
    const dx = (xs[j] as number) - (xs[j - 1] as number);
    const dz = (zs[j] as number) - (zs[j - 1] as number);
    const len = sqrt(dx * dx + dz * dz);
    const hx = dx / len;
    const hz = dz / len;
    const hu = (bench[0] as number) / 2;
    const river = riverProfileAt(seed, t.k, xs[j] as number);
    if (river === null) return FALL_NO_RIVER;
    const lvl = river.level + VS_PATH_WET;
    const ex = -hz * hu;
    const ez = hx * hu;
    if (valleyGroundAt(seed, (xs[j] as number) + ex, (zs[j] as number) + ez).h <= lvl) continue;
    if (valleyGroundAt(seed, (xs[j] as number) - ex, (zs[j] as number) - ez).h <= lvl) continue;
    if (valleyGroundAt(seed, xs[j] as number, zs[j] as number).h <= lvl) continue;
    const o = ITEM_FAR_BENCH * ITEM_STRIDE;
    t.items[o] = turnoutId(t.k, t.c, ITEM_FAR_BENCH);
    t.items[o + 1] = ITEM_BENCH;
    t.items[o + 2] = xs[j] as number;
    t.items[o + 3] = zs[j] as number;
    t.items[o + 4] = hx;
    t.items[o + 5] = hz;
    t.items[o + 6] = -hz;
    t.items[o + 7] = hx;
    t.items[o + 8] = hu;
    t.items[o + 9] = (bench[1] as number) / 2;
    placed = true;
  }
  if (!placed) return FALL_BENCH;
  t.px = xs.slice(0, count);
  t.pz = zs.slice(0, count);
  t.pathN = count;
  t.pathLen = length;
  let xLo = Infinity;
  let xHi = -Infinity;
  for (let i = 0; i < count; i++) {
    xLo = min(xLo, xs[i] as number);
    xHi = max(xHi, xs[i] as number);
  }
  const reach = max(VS_PATH_TREE_SHUT + VS_PATH_TREE_RAMP, VS_PATH_CLUTTER_SHUT + VS_PATH_CLUTTER_RAMP) + 0.5;
  t.pxLo = xLo - reach;
  t.pxHi = xHi + reach;
  t.pzLo = min(zs[0] as number, zs[count - 1] as number) - reach;
  t.pzHi = max(zs[0] as number, zs[count - 1] as number) + reach;
  t.markerX = t.x0 + VS_MARK_A;
  t.markerZ = zOf(t, VS_MARK_A, VS_MARK_B);
  t.itemCount = MAX_ITEMS;
  return 0;
}

/** The cell's river trail, or the cause it has none (a code of `FALL_*`, the furthest the tries got): the lot on the river's side at the x of the cell whose bank is nearest (tried nearest first, up to `VS_PATH_TRIES`), with its path. */
function trail(seed: number, k: number, c: number, begin: number): Turnout | number {
  // Where the river is, along the cell's span: the lot's middle's distance from the bed edge, to the road's edge side, every `VS_PATH_SCAN` m.
  const xsList: number[] = [];
  const dList: number[] = [];
  const span = VS_CELL - 2 * VS_MARGIN - VS_LEN;
  for (let off = 0; off <= span; off += VS_PATH_SCAN) {
    const x = begin + VS_MARGIN + off;
    const xm = x + VS_LEN / 2;
    const road = inlandRoadAt(seed, k, xm);
    if (road === null) continue;
    const cz = road.centreZ;
    const q = 1 / sqrt(1 + road.centreDz * road.centreDz);
    const river = riverProfileAt(seed, k, xm);
    if (river === null) continue;
    const d = abs(river.zc - cz) * q - river.bedHalf - ROAD_BED_HALF - VS_DEPTH;
    // Sorted in, nearest first (ties to the lower x).
    let at2 = xsList.length;
    while (at2 > 0 && (dList[at2 - 1] as number) > d) at2--;
    xsList.splice(at2, 0, x);
    dList.splice(at2, 0, d);
  }
  if (xsList.length === 0) return FALL_NO_RIVER;
  let worst = FALL_NO_RIVER;
  for (let i = 0; i < xsList.length && i < VS_PATH_TRIES; i++) {
    const x0 = xsList[i] as number;
    if (x0 + VS_LEN + NODE_PAD >= INLAND_FAR) continue;
    const t = new Turnout();
    t.seed = seed;
    t.k = k;
    t.c = c;
    t.kind = KIND_TRAIL;
    t.x0 = x0;
    t.nx0 = x0 - NODE_PAD;
    if (!tabulate(t)) continue;
    t.side = 1;
    lay(t);
    if (inTown(t)) {
      worst = max(worst, FALL_TOWN);
      continue;
    }
    const side = riverSide(t);
    if (side === 0) continue;
    t.side = side;
    lay(t);
    if (!fits(t)) {
      worst = max(worst, FALL_NO_FIT);
      continue;
    }
    const why = walkPath(t);
    if (why !== 0) {
      worst = max(worst, why);
      continue;
    }
    // The path's end is out of the town's reach too.
    if (!beyondTown(seed, t.px[t.pathN - 1] as number, t.pz[t.pathN - 1] as number)) {
      worst = max(worst, FALL_TOWN);
      continue;
    }
    t.name = turnoutName(turnoutHash(seed, k, c, 7));
    return t;
  }
  return worst;
}

/**
 * Valley `k`'s stop in cell `c` of seed `seed`, or null where the cell has none; undefined where it cannot be made now (a stop is being made already, or the town's site is being read). Reads the engine's road
 * and ground: not asked from inside one of the engine's own stages that holds its registers, and never makes one that is made already (`lookup.ts` keeps them). The kind is the cell's draw's (`askedKind`); where it does not fit
 * the cell has the plain turnout (`FALL` counts the causes).
 */
export function makeTurnout(seed: number, k: number, c: number): Turnout | null | undefined {
  return makeCell(seed, k, c, true);
}

/** `makeTurnout` as it was before villages (`VALLEY_STOP_GEN` 2): a cell a village covers has its turnout all the same. For the census and the tests that hold every other cell bit for bit. */
export function makeTurnoutIgnoringVillages(seed: number, k: number, c: number): Turnout | null | undefined {
  return makeCell(seed, k, c, false);
}

function makeCell(seed: number, k: number, c: number, byVillages: boolean): Turnout | null | undefined {
  if (making() || readingSite()) return undefined;
  if (k <= -VS_K_BIAS || k >= VS_K_BIAS || c < 0 || c >= 128) return null;
  const start = roadStartX(seed, k);
  const begin = c * VS_CELL;
  if (!(start < Infinity) || begin < start + VS_SKIP || begin >= INLAND_FAR) return null;
  // A cell a village covers has no turnout (`VALLEY_STOP_GEN` 3): the village is the stop there.
  if (byVillages && villageCovers(seed, k, c)) return null;
  DEPTH[0] = (DEPTH[0] as number) + 1;
  try {
    const asked = askedKind(seed, k, c);
    DRAWN[asked] = (DRAWN[asked] as number) + 1;
    if (asked === KIND_TRAIL) {
      const made = trail(seed, k, c, begin);
      if (typeof made !== "number") return made;
      FALL[made] = (FALL[made] as number) + 1;
    } else if (asked === KIND_PICNIC) {
      const made = place(seed, k, c, begin, KIND_PICNIC);
      if (made !== null) return made;
      FALL[FALL_APRON] = (FALL[FALL_APRON] as number) + 1;
    }
    return place(seed, k, c, begin, KIND_TURNOUT);
  } finally {
    DEPTH[0] = (DEPTH[0] as number) - 1;
  }
}

/** The road's grade at world x over a turnout's tables, which is the lot's plane there. */
export function turnoutPlaneAt(t: Turnout, x: number): number {
  return at(t, t.g, x);
}

/** The road's centre z at world x over a turnout's tables. */
export function turnoutCentreAt(t: Turnout, x: number): number {
  return at(t, t.cz, x);
}

/** The world z of the point (a, b) of a turnout's frame (a from its upstream end, b from the bed's edge). */
export function turnoutZ(t: Turnout, a: number, b: number): number {
  return zOf(t, a, b);
}
