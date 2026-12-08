/**
 * A dining table set for a meal, standing alone in a forest glade, far from any cabin: what the cell's record says is a table (of the cells that would be camps, about one in four) turned into the table, its benches and what is laid
 * on it. It should make a player wonder who was about to eat here. A pure function of the world's seed and the cell, exact arithmetic only (the table's frame is the record's facing, `s` along `(-fz, fx)` across the table and `f`
 * along `(fx, fz)` down its length, as a camp's; every direction in it is a quarter turn or a Pythagorean triple of `FACINGS`, composed with the facing by `+ - * /`; every place is a whole number of centimetres over 100).
 *
 * - **The table:** 1.8, 2.4 or 3.0 m by 0.9 m, its top 0.76 m over the highest of its four legs' ground, level, each leg as long as its ground needs. Nothing about the ground rejects it: a glade is gentle already.
 * - **The benches:** along each long side stands one plain backless timber bench (a plank seat 28 cm deep at 45 cm on two or three trestles with a stretcher), as long as the table less 20 cm; by hash a table has both (four in
 *   five) or one only; none at the ends. Laid, each stands square to the table, 10 to 20 cm from its edge. By hash a single short bench or a log round (a cut section of trunk, 40 cm) stands two or three metres off, facing the trees.
 * - **The settings:** a plate, a mug and a spoon at each of 2 to 8 places along the benches' sides (by the table's length and a hash, opposite pairs first). By hash in the middle a serving pot or a bowl, a loaf on a board, a jug, a
 *   folded cloth, and a runner or a cloth over the whole top; one oil lamp near the middle (always).
 * - **The state, by hash:** 0 laid (clean, everything in place), 1 interrupted (one bench pushed back at an angle or lying on its side behind its place, one mug on its side, the cloth dragged at one corner), 2 old (leaves on the plates and
 *   the cloth, everything dull, one bench collapsed at one end: a trestle gone, the plank's end on the ground).
 *
 * Solid: the top as one bar, and so a standing bench, the loose one standing off (`tableSteps.ts`); a fallen or collapsed one and what stands on the table are not. Allocates; made once per cell and kept (`tablePlan`).
 */
import { elevationSampleAt } from "@csarkosh/engine/sim/terrain";
import { nearest, unit01 } from "./camp.js";
import { cellHash } from "./cells.js";
import { FACINGS, KIND_TABLE } from "./kinds.js";
import { PLACE_FACING, PLACE_KIND, PLACE_X, PLACE_Z, forestPlace } from "./record.js";

/** The table's width (across, along `s`), the top's height over the highest leg's ground, its thickness, and a leg's half size and its centre's inset from the edge. */
export const TABLE_WIDTH = 0.9;
export const TABLE_HEIGHT = 0.76;
export const TABLE_THICK = 0.04;
export const LEG_HALF = 0.025;
export const LEG_INSET = 0.06;
/** How far a cloth lifts what stands on it: none, a runner, a cloth over the whole top (2.5 cm: the depth buffer tells faces that look one way apart from 2 cm). */
export const CLOTH_LIFT: readonly number[] = [0, 0.025, 0.025];
/** The farthest any chair or thing lies from the table's middle in plan, metres. */
export const TABLE_REACH = 4;

/** What a thing on the table is. */
export const ITEM_PLATE = 0;
export const ITEM_MUG = 1;
export const ITEM_SPOON = 2;
export const ITEM_POT = 3;
export const ITEM_BOWL = 4;
export const ITEM_LOAF = 5;
export const ITEM_JUG = 6;
export const ITEM_CLOTH = 7;
export const ITEM_LAMP = 8;

export type TableBench = {
  /** Its middle in the table's frame. */
  readonly s: number;
  readonly f: number;
  /** The way it faces (a unit direction in the table's frame): toward the table, or turned by the triple (5, 12, 13) where it is pushed back. Its length lies along `(df, -ds)`. */
  readonly ds: number;
  readonly df: number;
  /** 0 standing square to the table, tucked in; 1 pushed back at an angle; 2 lying on its side behind its place; 3 collapsed at one end. */
  readonly pose: 0 | 1 | 2 | 3;
  /** Which long side of the table (-1 or +1 along `s`). */
  readonly side: number;
  readonly length: number;
  /** For a collapsed bench: which end (the sign along its length) has lost its trestle and lies with its plank's end on the ground; else 0. */
  readonly drop: number;
  /** The ground under its middle. */
  readonly ground: number;
};

/** A thing standing two or three metres off, facing the trees: 0 a short bench (1 m), 1 a log round (a cut section of trunk, 40 cm high). */
export type TableLoose = {
  readonly kind: 0 | 1;
  readonly s: number;
  readonly f: number;
  readonly ds: number;
  readonly df: number;
  readonly length: number;
  readonly ground: number;
};

/** A bench's plank: depth and the height of its top; a trestle's positions along its length (two, or three on the longest), the log round's radius and height. */
export const BENCH_DEPTH = 0.28;
export const BENCH_HEIGHT = 0.45;
export const LOG_RADIUS = 0.17;
export const LOG_HEIGHT = 0.4;
export function benchFeet(length: number): readonly number[] {
  const e = length / 2 - 0.25;
  return length > 2.4 ? [-e, 0, e] : [-e, e];
}

export type TableItem = {
  /** `ITEM_*`. */
  readonly kind: number;
  /** Its centre in the table's frame, and the way it faces (a quarter turn). */
  readonly s: number;
  readonly f: number;
  readonly ds: number;
  readonly df: number;
  /** A mug on its side: 1. */
  readonly state: 0 | 1;
  /** The place a setting belongs to, or -1 for what stands in the middle. */
  readonly seat: number;
};

export type TablePlan = {
  readonly seed: number;
  readonly x: number;
  readonly z: number;
  readonly fx: number;
  readonly fz: number;
  readonly hash: number;
  /** 0 laid, 1 interrupted, 2 old. */
  readonly state: 0 | 1 | 2;
  /** The top's centre in the table's frame; its length along `f` and width along `s`. */
  readonly s: number;
  readonly f: number;
  readonly length: number;
  readonly width: number;
  /** The ground under the four legs, in the order (-s, -f), (+s, -f), (+s, +f), (-s, +f). */
  readonly ground: readonly [number, number, number, number];
  /** The top's surface, world height (level): the highest leg's ground plus `TABLE_HEIGHT`. */
  readonly top: number;
  /** 0 bare, 1 a runner, 2 a cloth over the whole top; and its colour (an index of four). */
  readonly cloth: 0 | 1 | 2;
  readonly clothColour: number;
  /** The corner (0 to 3, as the legs' order) a cloth is dragged off at, or -1. */
  readonly drag: number;
  /** The height things stand at: the top's surface plus the cloth's lift. */
  readonly rest: number;
  readonly benches: readonly TableBench[];
  /** A short bench or a log round standing off, or null. */
  readonly loose: TableLoose | null;
  readonly items: readonly TableItem[];
  /** The lamp's place in the table's frame (the same as its item's). */
  readonly lamp: { readonly s: number; readonly f: number };
  /** The ground under the four legs and every chair, highest less lowest, metres. */
  readonly spread: number;
};

/** The most the ground under a table's legs and chairs may differ by, and the places its middle is tried at, in whole metres of its frame (`s`, `f`). */
export const SPREAD_MOST = 0.25;
const OFFSETS: readonly (readonly [number, number])[] = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1], [2, 0], [-2, 0], [0, 2], [0, -2], [3, 0], [-3, 0], [0, 3], [0, -3], [4, 0], [-4, 0], [0, 4], [0, -4], [3, 3], [-3, 3], [3, -3], [-3, -3]];

/** The places along a side by the table's length in centimetres, and the middle's slots (for the lamp, the pot, the loaf and the rest). */
const SIDE_SLOTS: Readonly<Record<number, readonly number[]>> = { 180: [-30, 30], 240: [-65, 0, 65], 300: [-90, -30, 30, 90] };
const MID_SLOTS: Readonly<Record<number, readonly number[]>> = { 180: [0, 34, -34], 240: [0, 40, -40, 70, -70], 300: [0, 45, -45, 85, -85] };
const LENGTHS: readonly number[] = [180, 240, 300];
/** A plate's centre from the table's middle line, centimetres. */
const PLATE_IN = 25;

/** Out of line: the plan of cell `(i, j)`, or null where its place is not a table. */
export function makeTablePlan(seed: number, i: number, j: number): TablePlan | null {
  const slot = forestPlace(seed, i, j);
  if ((PLACE_KIND[slot] as number) !== KIND_TABLE) return null;
  const facing = FACINGS[PLACE_FACING[slot] as number] as readonly [number, number, number];
  const x = PLACE_X[slot] as number;
  const z = PLACE_Z[slot] as number;
  const fx = facing[0] / facing[2];
  const fz = facing[1] / facing[2];
  const hash = cellHash(seed ^ 0x5441424d, i, j);
  const u = (salt: number): number => unit01(hash, salt);
  const pick = (salt: number, n: number): number => Math.floor(u(salt) * n);
  /** A whole number of centimetres in [-m, m]. */
  const cm = (salt: number, m: number): number => Math.floor(u(salt) * (2 * m + 1)) - m;
  const groundAt = (s: number, f: number): number => elevationSampleAt(seed, x - fz * s + fx * f, z + fx * s + fz * f).h;

  /** The table with its middle moved `(ox, oz)` whole metres in its frame (`s`, `f`), shortened to 1.8 m with at most four places and nothing standing off where `short`. */
  const attempt = (ox: number, oz: number, short: boolean): TablePlan => {
    const tsc = cm(1, 20) + ox * 100;
    const tfc = cm(2, 20) + oz * 100;
    const lc = short ? 180 : (LENGTHS[pick(3, 3)] as number);
    const r = u(4);
    const state: 0 | 1 | 2 = r < 0.4 ? 0 : r < 0.7 ? 1 : 2;
    const hw = 45;
    const hl = lc / 2;
    const legAt = (a: number, b: number): number => groundAt((tsc + a * (hw - LEG_INSET * 100)) / 100, (tfc + b * (hl - LEG_INSET * 100)) / 100);
    const ground: [number, number, number, number] = [legAt(-1, -1), legAt(1, -1), legAt(1, 1), legAt(-1, 1)];
    const top = Math.max(ground[0], ground[1], ground[2], ground[3]) + TABLE_HEIGHT;
    const c0 = pick(5, 10);
    const cloth: 0 | 1 | 2 = state === 1 ? 2 : c0 < 4 ? 0 : c0 < 7 ? 1 : 2;
    const drag = state === 1 ? pick(6, 4) : -1;
    const rest = top + (CLOTH_LIFT[cloth] as number);

    // The benches: one along each long side (both, four tables in five) or one, as long as the table less 20 cm, no seat at the ends. Each place is a plate's centre (cm) on a side, and the way out from the table.
    const sides: number[] = u(7) < 0.8 ? [-1, 1] : [u(8) < 0.5 ? -1 : 1];
    const blc = lc - 20;
    type Seat = { readonly ps: number; readonly pf: number; readonly os: number };
    const seats: Seat[] = [];
    const slotsCm = SIDE_SLOTS[lc] as readonly number[];
    // Opposite pairs first: the slots in the hash's order, each laid on both benches (or the one) before the next.
    const slotOrder = slotsCm.map((_, k) => k).sort((a, b) => u(100 + a) - u(100 + b) || a - b);
    for (const k of slotOrder) for (const sgn of sides) seats.push({ ps: tsc + sgn * PLATE_IN, pf: tfc + (slotsCm[k] as number), os: sgn });
    const n = Math.min(2 + pick(8, 7), seats.length, short ? 4 : 8);
    const m = (v: number): number => v / 100;
    const items: TableItem[] = [];
    for (let k = 0; k < n; k++) {
      const seat = seats[k] as Seat;
      // The setting at the place: a plate, the mug at its right and the spoon at its left (the right of a diner facing the table is `(df, -ds)` in the frame, as the cabin's items').
      const fs = -seat.os;
      const rf = -fs;
      items.push({ kind: ITEM_PLATE, s: m(seat.ps), f: m(seat.pf), ds: fs, df: 0, state: 0, seat: k });
      items.push({ kind: ITEM_MUG, s: m(seat.ps), f: m(seat.pf + 19 * rf), ds: fs, df: 0, state: state === 1 && k === 0 ? 1 : 0, seat: k });
      items.push({ kind: ITEM_SPOON, s: m(seat.ps), f: m(seat.pf - 17 * rf), ds: fs, df: 0, state: 0, seat: k });
    }
    const benches: TableBench[] = [];
    for (let k = 0; k < sides.length; k++) {
      const sgn = sides[k] as (typeof sides)[number];
      // A bench's frame faces the table (`ds, df`), so its length lies along `(df, -ds)`.
      let pose: 0 | 1 | 2 | 3 = 0;
      if (k === 0 && state === 1) pose = u(9) < 0.5 ? 1 : 2;
      else if (k === 0 && state === 2) pose = 3;
      let ds = -sgn;
      let df = 0;
      let cs: number;
      if (pose === 1) {
        // Pushed back and turned by the triple (5, 12, 13) (about 23 degrees), clear of the top's edge by 10 cm at its nearest corner.
        df = u(11) < 0.5 ? 5 / 13 : -5 / 13;
        ds = (-sgn * 12) / 13;
        cs = tsc + sgn * -Math.floor(-(45 + 10 + (blc / 2) * (5 / 13) + 14 * (12 / 13)));
      } else if (pose === 2) cs = tsc + sgn * 110;
      else cs = tsc + sgn * (45 + 10 + pick(40 + k, 11) + 14);
      const cf = tfc;
      const drop = pose === 3 ? (u(12) < 0.5 ? 1 : -1) : 0;
      benches.push({ s: m(cs), f: m(cf), ds, df, pose, side: sgn, length: m(blc), drop, ground: groundAt(m(cs), m(cf)) });
    }
    // A single short bench or a log round, by hash, two or three metres off, facing the trees.
    let loose: TableLoose | null = null;
    if (!short && u(10) < 1 / 3) {
      const sg = u(13) < 0.5 ? -1 : 1;
      const cs = tsc + sg * (45 + 200 + pick(60, 101));
      const cf = tfc + cm(70, 40);
      const away = nearest(cs - tsc, cf - tfc);
      loose = { kind: u(14) < 0.5 ? 0 : 1, s: m(cs), f: m(cf), ds: away[0], df: away[1], length: 1, ground: groundAt(m(cs), m(cf)) };
    }
    /** The ground under what stands: each standing bench's trestles' feet, a fallen one's middle, the loose one's. */
    const stands: number[] = [];
    for (const b of benches) {
      if (b.pose === 2) stands.push(b.ground);
      else for (const x of benchFeet(b.length)) if (!(b.pose === 3 && (x > 0 ? 1 : x < 0 ? -1 : 0) === b.drop)) stands.push(groundAt(b.s + b.df * x, b.f - b.ds * x));
    }
    if (loose !== null) {
      if (loose.kind === 1) stands.push(loose.ground);
      else for (const x of benchFeet(loose.length)) stands.push(groundAt(loose.s + loose.df * x, loose.f - loose.ds * x));
    }

    // The middle: the lamp near the middle, then, in the order the hash gives the free slots, the pot or bowl, a loaf on a board, a jug and a folded cloth.
    const slots = (MID_SLOTS[lc] as readonly number[]).map((v, k) => ({ v, k }));
    const lampSlot = pick(80, 3);
    const free = slots.filter((q) => q.k !== lampSlot).sort((a, b) => u(110 + a.k) - u(110 + b.k) || a.k - b.k);
    const axis = (salt: number): readonly [number, number] => {
      const q = pick(salt, 4);
      return q === 0 ? [0, 1] : q === 1 ? [1, 0] : q === 2 ? [0, -1] : [-1, 0];
    };
    const mid = (kind: number, slotFor: { v: number; k: number }, ds: number, df: number, salt: number): void => {
      items.push({ kind, s: m(tsc + cm(salt, 3)), f: m(tfc + slotFor.v + cm(salt + 1, 2)), ds, df, state: 0, seat: -1 });
    };
    const lampAt = slots[lampSlot] as { v: number; k: number };
    const lampTurn = axis(85);
    mid(ITEM_LAMP, lampAt, lampTurn[0], lampTurn[1], 120);
    const want: number[] = [];
    if (u(81) < 0.7) want.push(u(82) < 0.5 ? ITEM_POT : ITEM_BOWL);
    if (u(83) < 0.5) want.push(ITEM_LOAF);
    if (u(84) < 0.5) want.push(ITEM_JUG);
    if (u(86) < 0.4 && cloth !== 2) want.push(ITEM_CLOTH);
    for (let k = 0; k < want.length && k < free.length; k++) {
      const kind = want[k] as number;
      // A loaf and a folded cloth lie along the table, the rest in any quarter turn.
      const turn = kind === ITEM_LOAF || kind === ITEM_CLOTH ? ([pick(130 + k, 2) === 0 ? 1 : -1, 0] as const) : axis(135 + k);
      mid(kind, free[k] as { v: number; k: number }, turn[0], turn[1], 140 + 2 * k);
    }
    const lampItem = items.find((q) => q.kind === ITEM_LAMP) as TableItem;
    return {
      seed,
      x,
      z,
      fx,
      fz,
      hash,
      state,
      s: m(tsc),
      f: m(tfc),
      length: lc / 100,
      width: TABLE_WIDTH,
      ground,
      top,
      cloth,
      clothColour: pick(7, 4),
      drag,
      rest,
      benches,
      loose,
      items,
      lamp: { s: lampItem.s, f: lampItem.f },
      spread: Math.max(...ground, ...stands) - Math.min(...ground, ...stands),
    };

  };
  // Level ground: the glade's middle first, then these offsets (whole metres in the frame, a fixed order, none past 5 m); the first where the legs' and every chair's ground differ by at most `SPREAD_MOST`.
  let best: TablePlan | null = null;
  for (const [ox, oz] of OFFSETS) {
    const t = attempt(ox, oz, false);
    if (t.spread <= SPREAD_MOST) return t;
    if (best === null || t.spread < best.spread) best = t;
  }
  // None: the flattest place, shortened and with at most four chairs (the flattest of the shortened).
  best = null;
  for (const [ox, oz] of OFFSETS) {
    const t = attempt(ox, oz, true);
    if (best === null || t.spread < best.spread) best = t;
    if (t.spread <= SPREAD_MOST) return t;
  }
  return best as TablePlan;
}

type Entry = { readonly seed: number; readonly i: number; readonly j: number; readonly plan: TablePlan | null };
/** The plans made, by cell (a module cache, looked up by key and never walked), at most `PLANS_MOST`, the oldest dropped. */
const PLANS = new Map<number, Entry>();
const RING: number[] = [];
let head = 0;
export const PLANS_MOST = 64;

/** The table of cell `(i, j)`, or null where its place is not a table: made on the first ask and kept (the same object after). Allocates on a miss; never per frame or step. */
export function tablePlan(seed: number, i: number, j: number): TablePlan | null {
  const key = i * 8192 + (j + 4096);
  const kept = PLANS.get(key);
  if (kept !== undefined && kept.seed === seed && kept.i === i && kept.j === j) return kept.plan;
  const plan = makeTablePlan(seed, i, j);
  if (kept === undefined) {
    if (RING.length < PLANS_MOST) RING.push(key);
    else {
      PLANS.delete(RING[head] as number);
      RING[head] = key;
      head = (head + 1) % PLANS_MOST;
    }
  }
  PLANS.set(key, { seed, i, j, plan });
  return plan;
}

/** How many plans are held, for a test. */
export function tablePlansHeld(): number {
  return PLANS.size;
}

/** Half the width of a runner. */
export const RUNNER_HALF = 0.14;

/** The height a thing stands at: the cloth's surface where the thing is on the cloth (all of a full cloth, the middle strip of a runner), else the bare top. */
export function restOf(p: TablePlan, it: TableItem): number {
  return p.cloth === 2 || (p.cloth === 1 && Math.abs(it.s - p.s) <= 0.09) ? p.rest : p.top;
}

/** The world point of the table's point `(s, f)`. */
export function tableWorld(p: TablePlan, s: number, f: number): readonly [number, number] {
  return [p.x - p.fz * s + p.fx * f, p.z + p.fx * s + p.fz * f];
}
