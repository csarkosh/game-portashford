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
 * Simulation code: `+ - * /`, `floor`, `abs`, `min`, `max`, `sqrt`, `imul` only.
 */
import { inlandRoadAt, riverProfileAt, valleyGroundAt } from "@csarkosh/engine/sim/olympic";
import { ROAD_BED_HALF } from "@csarkosh/engine/sim/road";
import { beyondTown } from "../town/clearing.js";
import { readingSite } from "../town/reading.js";
import { KNOCK_BOX, KNOCK_RADIUS } from "../town/knockables.js";
import { INLAND_FAR, roadStartX } from "../town/valleyRoad.js";
import {
  VS_BENCH_A, VS_BENCH_B, VS_BIN_A, VS_BIN_B, VS_BLEND, VS_CANDIDATES, VS_CELL, VS_DEPTH, VS_DRY, VS_ID_BASE, VS_K_BIAS, VS_LEN, VS_MARGIN, VS_MAX_CURVE, VS_MAX_SLOPE, VS_RIVER_CLEAR, VS_SALT_PLACE, VS_SIGN_A, VS_SIGN_B, VS_SIGN_HU, VS_SIGN_HV,
  VS_SKIP, VS_TAPER, VS_TOL,
} from "../town/valleyStopTuning.js";
import { turnoutName } from "./names.js";

const abs = Math.abs;
const floor = Math.floor;
const max = Math.max;
const min = Math.min;
const sqrt = Math.sqrt;

/** Nodes before the lot's upstream end and past its downstream end: the blend's reach and a metre or two over. */
export const NODE_PAD = 8;
/** How many nodes the tables have: one a metre from `x0 - NODE_PAD` to `x0 + VS_LEN + NODE_PAD`. */
export const NODES = VS_LEN + 2 * NODE_PAD + 1;

/** What an item is: its kind code in `items`. */
export const ITEM_BENCH = 0;
export const ITEM_BIN = 1;
export const ITEM_SIGN = 2;
/**
 * The numbers an item takes in `items`: id, kind, x, z, heading (hx, hz, toward the road), the box's axis along the road (ux, uz) and its half length and half width (a round thing's both its radius). The bench and the sign are boxes
 * (the sign's plate looks along the road, along (ux, uz), and is wide across it); the bin is round.
 */
export const ITEM_STRIDE = 10;
export const ITEMS = 3;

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
  /** What stands on it: `ITEMS` things of `ITEM_STRIDE` numbers. */
  items = new Float64Array(ITEMS * ITEM_STRIDE);
  /** The most the natural ground stands over the plane (cut) and under it (fill), metres, over the footprint's nine points. */
  cut = 0;
  fill = 0;
}

/** How deep inside a making the code is: the hooks answer nothing while it is over zero. */
const DEPTH = new Float64Array(1);

/** Whether a turnout is being made right now (so any ground read in the meantime sees none laid). */
export function making(): boolean {
  return (DEPTH[0] as number) > 0;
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

/**
 * Whether the lot on `t.side` fits: the natural ground within `VS_TOL` of the road's grade at nine points, the lot and its blend out of the town's reach, and the river's bed edge at least `VS_RIVER_CLEAR` from it and
 * its water `VS_DRY` under the ground. Leaves the cut and fill in `t`.
 */
function fits(t: Turnout): boolean {
  let cutMax = 0;
  let fillMax = 0;
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 3; col++) {
      const p = footprint(row, col);
      const x = t.x0 + p.a;
      const z = zOf(t, p.a, p.b);
      const road = inlandRoadAt(t.seed, t.k, x);
      if (road === null) return false;
      const h = valleyGroundAt(t.seed, x, z).h;
      const dev = h - road.grade;
      if (abs(dev) > VS_TOL) return false;
      cutMax = max(cutMax, dev);
      fillMax = max(fillMax, -dev);
      const river = riverProfileAt(t.seed, t.k, x);
      if (river !== null) {
        if (abs(z - river.zc) < river.bedHalf + VS_RIVER_CLEAR) return false;
        if (h < river.level + VS_DRY) return false;
      }
    }
  }
  t.cut = cutMax;
  t.fill = fillMax;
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
  const reach = (ROAD_BED_HALF + VS_DEPTH + VS_BLEND + 1) / qLow;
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
}

/**
 * Valley `k`'s turnout in cell `c` of seed `seed`, or null where the cell has none; undefined where it cannot be made now (a turnout is being made already, or the town's site is being read). Reads the engine's road
 * and ground: not asked from inside one of the engine's own stages that holds its registers, and never makes one that is made already (`lookup.ts` keeps them).
 */
export function makeTurnout(seed: number, k: number, c: number): Turnout | null | undefined {
  if (making() || readingSite()) return undefined;
  if (k <= -VS_K_BIAS || k >= VS_K_BIAS || c < 0 || c >= 128) return null;
  const start = roadStartX(seed, k);
  const begin = c * VS_CELL;
  if (!(start < Infinity) || begin < start + VS_SKIP || begin >= INLAND_FAR) return null;
  DEPTH[0] = (DEPTH[0] as number) + 1;
  try {
    for (let i = 0; i < VS_CANDIDATES; i++) {
      const h = turnoutHash(seed, k, c, i);
      const span = VS_CELL - 2 * VS_MARGIN - VS_LEN + 1;
      const x0 = begin + VS_MARGIN + floor((h / 4294967296) * span);
      if (x0 + VS_LEN + NODE_PAD >= INLAND_FAR) continue;
      const t = new Turnout();
      t.seed = seed;
      t.k = k;
      t.c = c;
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
        t.name = turnoutName(turnoutHash(seed, k, c, 7));
        return t;
      }
    }
    return null;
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
