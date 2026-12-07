/**
 * What stands inside a forest cabin: the room's plan, a pure function of the world's seed, the cell and the cabin's plan (`cabin.ts`). Each room tells one small story (`story`), and the items are placed in the cabin's own
 * plan frame, the one `cabin.ts` and `cabinSteps.ts` use: `s` across (along the side direction), `f` along (the door is at `f = depth / 2`, the back wall at `-depth / 2`), from the footprint's centre, metres in whole centimetres.
 * Quarter turns only: a `turn` is the way an item faces, 0 toward the door (`+f`), 1 toward `+s`, 2 toward the back (`-f`), 3 toward `-s`. Nothing reads it but the walls' solids (`cabinSteps.ts`) and the drawing
 * (`game/forest/cabinRoomGeometry.ts`).
 *
 * The stories: 0 "just left" (always, and only, a lit cabin: a shut door and a window not boarded, as `game/forest/lights.ts` has it), 1 "left in a hurry", 2 "long abandoned", 3 "kept count" and 4 "stores"; the last four are
 * drawn by the cell's hash, 3 : 3 : 1 : 2 over 9, for a cabin that is not lit. A room is laid out in the window's frame (`u` toward the window's wall, mirrored by `windowSide`) in whole centimetres by integer arithmetic.
 *
 * The rules every room keeps (the placing checks each item against them, so a room never breaks one): every footprint lies inside the walls with 2 cm to spare; no two things on the floor overlap; a lane 0.9 m wide runs from the
 * doorway to a standing spot of 0.9 by 0.9 m at the room's middle with nothing in it; nothing stands within 0.6 m of the doorway's inside; and nothing over 1.0 m high stands in front of the window.
 *
 * The large things (a table, a cot or a bunk, the stove, shelves and crates) are solid to a walker (`ROOM_KIND_SOLID`); the small are not. Simulation code: `+ - * /`, `floor`, `round`, `imul` only.
 */
import { cellHash } from "./cells.js";
import type { CabinPlan } from "./cabin.js";

const { floor, round } = Math;

export const ROOM_TABLE = 0;
export const ROOM_RADIO = 1;
export const ROOM_MUG = 2;
export const ROOM_CHAIR = 3;
export const ROOM_CHAIR_SIDE = 4;
export const ROOM_COT = 5;
export const ROOM_STOVE = 6;
export const ROOM_PEG = 7;
export const ROOM_LANTERN = 8;
export const ROOM_PLATE = 9;
export const ROOM_BOOTS = 10;
export const ROOM_STOOL = 11;
export const ROOM_BUNK = 12;
export const ROOM_CHAIR_BROKEN = 13;
export const ROOM_BOARD = 14;
export const ROOM_LEAVES = 15;
export const ROOM_BUCKET = 16;
export const ROOM_TALLY = 17;
export const ROOM_CUP = 18;
export const ROOM_SHELVES = 19;
export const ROOM_CRATE = 20;
export const ROOM_SACK = 21;
export const ROOM_BLANKETS = 22;
export const ROOM_BLANKET_FLOOR = 23;
export const ROOM_KINDS = 24;

/** Footprints at turn 0, centimetres: across the facing (`s`) and along it (`f`). Even numbers, so a half is whole. */
export const ROOM_KIND_W: readonly number[] = [110, 30, 8, 40, 88, 80, 44, 40, 14, 22, 30, 30, 80, 40, 100, 70, 28, 200, 8, 160, 50, 40, 50, 70];
export const ROOM_KIND_D: readonly number[] = [70, 18, 8, 40, 44, 190, 44, 12, 14, 22, 30, 30, 190, 40, 22, 70, 28, 2, 8, 36, 50, 40, 40, 60];
/** Heights, centimetres, above what each stands on (the floor, or the base in `state` for what stands on another thing). */
export const ROOM_KIND_H: readonly number[] = [75, 20, 9, 85, 40, 45, 85, 160, 24, 3, 18, 45, 60, 80, 6, 3, 30, 190, 9, 180, 45, 35, 25, 4];
/** Whether a walker is held out of it (a bar in `cabinSteps.ts`). */
export const ROOM_KIND_SOLID: readonly boolean[] = [true, false, false, false, false, true, true, false, false, false, false, false, true, false, false, false, false, false, false, true, true, false, false, false];
/** Whether it stands on a table, a crate or a shelf, at the height in its `state`. */
export const ROOM_KIND_ONTOP: readonly boolean[] = [false, true, true, false, false, false, false, false, true, true, false, false, false, false, false, false, false, false, false, false, false, false, false, false];
/** Whether it is on a wall's face (the coat peg, the tally): not counted as on the floor. */
export const ROOM_KIND_WALL: readonly boolean[] = [false, false, false, false, false, false, false, true, false, false, false, false, false, false, false, false, false, true, false, false, false, false, false, false];

/** The doorway's inside is kept clear this far in (metres), and across this far each side of the door's middle. */
export const ROOM_DOOR_CLEAR = 0.6;
export const ROOM_DOOR_ACROSS = 1.05;
/** The lane's half width and the standing spot, which is the lane's end at the room's middle. */
export const ROOM_LANE_HALF = 0.45;
/** How far from a wall's inner face, and across how much of it, the window keeps its view clear above `ROOM_SILL`. */
export const ROOM_WINDOW_DEPTH = 0.9;
export const ROOM_WINDOW_HALF = 0.55;
export const ROOM_SILL = 1.0;
/** The room's walls are this thick, and every footprint keeps this clear of them (metres). */
export const ROOM_WALL = 0.1;
export const ROOM_SPARE = 0.02;
/** The most strokes the tally wall holds. */
export const ROOM_TALLY_MOST = 260;

export type RoomItem = {
  readonly kind: number;
  /** The footprint's centre in the cabin's frame, metres. */
  readonly s: number;
  readonly f: number;
  /** 0 toward the door, 1 toward +s, 2 toward the back, 3 toward -s. */
  readonly turn: 0 | 1 | 2 | 3;
  /** For what stands on another thing: its base's height over the floor in centimetres; for the tally, its stroke count; for the rest, a small number of its own (a variant, a flag, a hash). */
  readonly state: number;
};

export type RoomPlan = { readonly story: 0 | 1 | 2 | 3 | 4; readonly items: readonly RoomItem[] };

/** The footprint of an item in the cabin's frame: from `s0` to `s1` across and `f0` to `f1` along, metres. Allocates. */
export function itemFootprint(it: RoomItem): { readonly s0: number; readonly s1: number; readonly f0: number; readonly f1: number } {
  const odd = (it.turn & 1) === 1;
  const hs = ((odd ? ROOM_KIND_D[it.kind] : ROOM_KIND_W[it.kind]) as number) / 200;
  const hf = ((odd ? ROOM_KIND_W[it.kind] : ROOM_KIND_D[it.kind]) as number) / 200;
  return { s0: it.s - hs, s1: it.s + hs, f0: it.f - hf, f1: it.f + hf };
}

/** Whether the cabin is lit at night: a shut door and a window not boarded. */
export function cabinLit(c: CabinPlan): boolean {
  return c.door === 0 && !c.boarded;
}

// ---------------------------------------------------------------------------------------------------------------- the laying out

/** An item as it is laid out, in whole centimetres in the window's frame: `u` toward the window's wall. */
type Laid = { kind: number; u: number; f: number; turn: number; state: number };

/** A number in [0, 2^32) from a hash and a salt. */
function mix(h: number, salt: number): number {
  let x = Math.imul((h | 0) ^ Math.imul(salt | 0, 0x9e3779b1), 0x85ebca6b);
  x ^= x >>> 13;
  x = Math.imul(x, 0xc2b2ae35);
  x ^= x >>> 16;
  return x >>> 0;
}

class Room {
  readonly items: Laid[] = [];
  constructor(readonly IW: number, readonly ID: number, readonly hash: number) {}
  /** An integer from 0 to `n - 1`, by the salt. */
  pick(salt: number, n: number): number {
    return floor((mix(this.hash, salt) / 4294967296) * n);
  }
  hs(kind: number, turn: number): number {
    return ((turn & 1) === 1 ? (ROOM_KIND_D[kind] as number) : (ROOM_KIND_W[kind] as number)) / 2;
  }
  hf(kind: number, turn: number): number {
    return ((turn & 1) === 1 ? (ROOM_KIND_W[kind] as number) : (ROOM_KIND_D[kind] as number)) / 2;
  }
  /** Whether `kind` at `(u, f)` turned `turn` may stand on the floor: in the walls, clear of the lane, the doorway and the window's view, and of everything else on the floor. */
  floorOk(kind: number, u: number, f: number, turn: number): boolean {
    const hs = this.hs(kind, turn);
    const hf = this.hf(kind, turn);
    const u0 = u - hs;
    const u1 = u + hs;
    const f0 = f - hf;
    const f1 = f + hf;
    const sp = 2;
    if (u0 < -this.IW + sp || u1 > this.IW - sp || f0 < -this.ID + sp || f1 > this.ID - sp) return false;
    // The lane from the doorway to the spot at the middle.
    if (u0 < 45 && u1 > -45 && f1 > -45) return false;
    // The doorway's inside.
    if (u0 < 105 && u1 > -105 && f1 > this.ID - 60) return false;
    // The window's view: nothing over 1.0 m high within 0.9 m of its wall across 0.55 m each way of its middle.
    if ((ROOM_KIND_H[kind] as number) > 100 && u1 > this.IW - 90 && f0 < 55 && f1 > -55) return false;
    for (const o of this.items) {
      if (ROOM_KIND_ONTOP[o.kind] === true || ROOM_KIND_WALL[o.kind] === true) continue;
      const a = this.hs(o.kind, o.turn);
      const b = this.hf(o.kind, o.turn);
      if (u0 < o.u + a && u1 > o.u - a && f0 < o.f + b && f1 > o.f - b) return false;
    }
    return true;
  }
  /** Lays a floor item where it may stand. */
  put(kind: number, u: number, f: number, turn: number, state = 0): boolean {
    if (!this.floorOk(kind, u, f, turn)) return false;
    this.items.push({ kind, u, f, turn, state });
    return true;
  }
  /** The first of the places that takes it. */
  putAny(kind: number, places: readonly (readonly [number, number, number])[], state = 0): boolean {
    for (const p of places) if (this.put(kind, p[0], p[1], p[2], state)) return true;
    return false;
  }
  /** On the floor near `(tu, tf)`: the valid place with the least of its squared distance and a jitter of at most `spread`, from a grid of 10 cm. */
  scatter(kind: number, turn: number, state: number, tu: number, tf: number, salt: number, spread = 2500): boolean {
    let best = -1;
    let bu = 0;
    let bf = 0;
    const hs = this.hs(kind, turn);
    const hf = this.hf(kind, turn);
    const uMax = this.IW - 2 - hs;
    const fMax = this.ID - 2 - hf;
    for (let u = -uMax; u <= uMax; u += 10) {
      for (let f = -fMax; f <= fMax; f += 10) {
        const d = (u - tu) * (u - tu) + (f - tf) * (f - tf) + floor((mix(this.hash, salt * 7919 + u * 131 + f * 17) / 4294967296) * spread);
        if (best >= 0 && d >= best) continue;
        if (!this.floorOk(kind, u, f, turn)) continue;
        best = d;
        bu = u;
        bf = f;
      }
    }
    if (best < 0) return false;
    this.items.push({ kind, u: bu, f: bf, turn, state });
    return true;
  }
  /** A thing on a support's top, `a` along the support's long axis and `b` across it from its centre; the support turned `turn` has its long axis along `f` where `turn` is odd. */
  onTop(kind: number, support: Laid, a: number, b: number, turn: number, base: number): void {
    const odd = (support.turn & 1) === 1;
    this.items.push({ kind, u: support.u + (odd ? b : a), f: support.f + (odd ? a : b), turn, state: base });
  }
  /** The last item laid of a kind, or null. */
  last(kind: number): Laid | null {
    for (let k = this.items.length - 1; k >= 0; k--) if ((this.items[k] as Laid).kind === kind) return this.items[k] as Laid;
    return null;
  }
  /** A wall item, flush against its wall, if it is inside. */
  wall(kind: number, u: number, f: number, turn: number, state: number): void {
    const hs = this.hs(kind, turn);
    const hf = this.hf(kind, turn);
    if (u - hs < -this.IW + 2 || u + hs > this.IW - 2 || f - hf < -this.ID + 2 || f + hf > this.ID - 2) return;
    this.items.push({ kind, u, f, turn, state });
  }
}

/** The turn that faces `+f` (0), `+u` (1), `-f` (2), `-u` (3) in the window's frame. */
const TOWARD_DOOR = 0;
const TOWARD_WINDOW = 1;
const TOWARD_BACK = 2;
const TOWARD_WALL = 3;

/** Story 0, "just left": a table against the wall opposite the window with the radio, a mug and a lantern; a chair pushed back and turned away; a made cot along the back wall; the stove in the back corner; a coat on its peg. */
function justLeft(r: Room): void {
  const { IW, ID } = r;
  const tu = -IW + 2 + 35;
  const tf = r.pick(1, 3) * 50 - 50;
  r.put(ROOM_TABLE, tu, tf, TOWARD_WINDOW);
  const table = r.last(ROOM_TABLE) as Laid;
  r.onTop(ROOM_RADIO, table, -30, 0, TOWARD_WINDOW, 75);
  if (r.pick(2, 4) !== 0) r.onTop(ROOM_MUG, table, 35, 12, r.pick(3, 4), 75);
  if (r.pick(4, 4) !== 0) r.onTop(ROOM_LANTERN, table, 5, -15, 0, 75);
  r.scatter(ROOM_CHAIR, r.pick(5, 2) === 0 ? TOWARD_DOOR : TOWARD_BACK, 0, tu + 70, tf + 30, 5);
  const c = r.pick(6, 2) === 0 ? 1 : -1;
  const cotTurn = c > 0 ? TOWARD_WINDOW : TOWARD_WALL;
  const cotF = -ID + 42;
  if (!r.put(ROOM_COT, c * (IW - 97), cotF, cotTurn, r.pick(7, 2))) r.put(ROOM_COT, -c * (IW - 97), cotF, cotTurn, r.pick(7, 2));
  const cotU = (r.last(ROOM_COT) as Laid | null)?.u ?? 0;
  const side = cotU >= 0 ? -1 : 1;
  r.putAny(ROOM_STOVE, [[side * (IW - 24), -ID + 24, 0], [side * (IW - 24), -ID + 50, 0]], 0);
  r.wall(ROOM_PEG, (r.pick(8, 2) === 0 ? 1 : -1) * (IW - 40), ID - 8, TOWARD_BACK, 0);
}

/** Story 1, "left in a hurry": a table with a plate and a mug, a chair on its side, the cot with its blanket half on the floor, boots by the door, the coat peg empty, a stool. */
function hurry(r: Room): void {
  const { IW, ID } = r;
  const back = r.pick(1, 2) === 0;
  let table: Laid | null = null;
  if (back) {
    if (r.put(ROOM_TABLE, r.pick(2, 3) * 40 - 40, -ID + 37, TOWARD_DOOR)) table = r.last(ROOM_TABLE);
    if (table !== null) {
      r.onTop(ROOM_PLATE, table, -25, 0, 0, 75);
      r.onTop(ROOM_MUG, table, 25, 10, r.pick(3, 4), 75);
    }
    r.putAny(ROOM_COT, [[-IW + 42, -ID + 97, TOWARD_DOOR], [-IW + 42, 0, TOWARD_DOOR], [-IW + 42, 50, TOWARD_BACK]], r.pick(9, 2));
  } else {
    if (r.put(ROOM_TABLE, -IW + 37, r.pick(2, 3) * 40 - 40, TOWARD_WINDOW)) table = r.last(ROOM_TABLE);
    if (table !== null) {
      r.onTop(ROOM_PLATE, table, -25, 0, 0, 75);
      r.onTop(ROOM_MUG, table, 25, 10, r.pick(3, 4), 75);
    }
    const c = r.pick(10, 2) === 0 ? 1 : -1;
    r.putAny(ROOM_COT, [[c * (IW - 97), -ID + 42, c > 0 ? TOWARD_WINDOW : TOWARD_WALL], [-c * (IW - 97), -ID + 42, c > 0 ? TOWARD_WALL : TOWARD_WINDOW]], r.pick(9, 2));
  }
  const near = table !== null ? table : ({ u: 0, f: 0 } as Laid);
  r.scatter(ROOM_CHAIR_SIDE, r.pick(4, 4), 0, near.u + (near.u < 0 ? 90 : -90), near.f + 20, 11);
  const cot = r.last(ROOM_COT);
  if (cot !== null) r.scatter(ROOM_BLANKET_FLOOR, r.pick(5, 4), 0, cot.u * 0.5, cot.f + (cot.f < 0 ? 75 : -75), 12);
  const b = r.pick(6, 2) === 0 ? 1 : -1;
  r.scatter(ROOM_BOOTS, r.pick(7, 4), 0, b * 125, ID - 25, 13, 400);
  r.wall(ROOM_PEG, -b * (IW - 40), ID - 8, TOWARD_BACK, 1);
  if (r.pick(8, 3) !== 0) r.scatter(ROOM_STOOL, 0, 0, near.u * 0.5, near.f + 60, 14);
}

/** Story 2, "long abandoned": a collapsed bunk, a broken chair, a stove with its door hanging, a fallen shelf board, leaves drifted in two corners, a bucket. */
function abandoned(r: Room): void {
  const { IW, ID } = r;
  if (r.pick(1, 2) === 0) r.putAny(ROOM_BUNK, [[-IW + 42, 0, r.pick(2, 2) * 2], [-IW + 42, -ID + 97, r.pick(2, 2) * 2], [-IW + 42, 40, r.pick(2, 2) * 2]]);
  else {
    const c = r.pick(3, 2) === 0 ? 1 : -1;
    r.putAny(ROOM_BUNK, [[c * (IW - 97), -ID + 42, c > 0 ? TOWARD_WINDOW : TOWARD_WALL], [-c * (IW - 97), -ID + 42, c > 0 ? TOWARD_WALL : TOWARD_WINDOW]]);
  }
  const bunk = r.last(ROOM_BUNK);
  const side = bunk !== null && bunk.u > 0 ? -1 : 1;
  const sc = r.pick(4, 2) === 0 ? side : -side;
  r.putAny(ROOM_STOVE, [[sc * (IW - 24), -ID + 24, 0], [-sc * (IW - 24), -ID + 24, 0], [sc * (IW - 24), ID - 90, 0]], 1);
  r.scatter(ROOM_CHAIR_BROKEN, r.pick(5, 4), 0, r.pick(6, 2) === 0 ? 75 : -75, -10, 21);
  r.scatter(ROOM_BOARD, r.pick(7, 4), 0, 0, -ID + 70, 22);
  const a = r.pick(8, 4);
  const b = (a + 1 + r.pick(9, 3)) % 4;
  for (const k of [a, b]) r.scatter(ROOM_LEAVES, r.pick(10 + k, 4), 0, (k & 1) === 0 ? -IW : IW, k < 2 ? -ID : ID, 30 + k, 600);
  if (r.pick(11, 4) !== 0) r.scatter(ROOM_BUCKET, 0, 0, side * IW, ID - 70, 23);
}

/** Story 3, "kept count": nearly bare: a cot, one chair standing in the middle facing the wall opposite the window, that wall covered with tally strokes, a tin cup on the floor by the chair. */
function keptCount(r: Room): void {
  const { IW, ID } = r;
  const c = r.pick(1, 2) === 0 ? 1 : -1;
  r.putAny(ROOM_COT, [[c * (IW - 97), -ID + 42, c > 0 ? TOWARD_WINDOW : TOWARD_WALL], [-c * (IW - 97), -ID + 42, c > 0 ? TOWARD_WALL : TOWARD_WINDOW]], r.pick(2, 2));
  const cu = -(IW > 180 ? 90 : 85) + r.pick(3, 3) * 5 - 5;
  const cf = r.pick(4, 3) * 20 - 20;
  r.put(ROOM_CHAIR, cu, cf, TOWARD_WALL);
  if (r.pick(5, 5) !== 0) r.scatter(ROOM_CUP, 0, 0, cu, cf + 35, 41, 300);
  r.wall(ROOM_TALLY, -IW + 2 + 1, r.pick(6, 3) * 10 - 10, TOWARD_WINDOW, ROOM_TALLY_MOST - 80 + r.pick(7, 81));
}

/** Story 4, "stores": shelves of tins and jars along a wall, two crates (a lantern on one), three sacks, a stool and a folded blanket stack. */
function stores(r: Room): void {
  const { IW, ID } = r;
  const shelfState = r.pick(1, 65536);
  if (r.pick(2, 2) === 0) r.putAny(ROOM_SHELVES, [[r.pick(3, 3) * 30 - 30, -ID + 2 + 18, TOWARD_DOOR], [0, -ID + 2 + 18, TOWARD_DOOR]], shelfState);
  else r.putAny(ROOM_SHELVES, [[-IW + 2 + 18, r.pick(3, 3) * 30 - 30, TOWARD_WINDOW], [-IW + 2 + 18, 0, TOWARD_WINDOW]], shelfState);
  const shelves = r.last(ROOM_SHELVES);
  const back = shelves !== null && shelves.turn === TOWARD_DOOR;
  const cu = r.pick(4, 2) === 0 ? 1 : -1;
  // Crates and sacks gather in the corners the shelves leave.
  const cornerU = back ? cu * (IW - 40) : IW - 40;
  const cornerF = -ID + 40;
  r.scatter(ROOM_CRATE, r.pick(5, 4), r.pick(6, 3), cornerU, cornerF, 51, 800);
  r.scatter(ROOM_CRATE, r.pick(7, 4), r.pick(8, 3), cornerU - cu * 55, cornerF, 52, 800);
  const crate = r.last(ROOM_CRATE);
  if (crate !== null && r.pick(9, 4) !== 0) r.onTop(ROOM_LANTERN, crate, 0, 0, 0, 45);
  for (let k = 0; k < 3; k++) r.scatter(ROOM_SACK, r.pick(10 + k, 4), 0, -cornerU, ID - 60 - k * 5, 53 + k, 1500);
  if (r.pick(14, 3) !== 0) r.scatter(ROOM_STOOL, 0, 0, cu * 130, 0, 56);
  r.scatter(ROOM_BLANKETS, r.pick(15, 4), 0, -cu * 130, -ID + 60, 57, 1500);
}

/** The story a cabin's room tells: 0 where it is lit, else 1 to 4 by the hash, 3 : 3 : 1 : 2. */
export function storyOf(c: CabinPlan, hash: number): 0 | 1 | 2 | 3 | 4 {
  if (cabinLit(c)) return 0;
  const k = floor((mix(hash, 99) / 4294967296) * 9);
  return k < 3 ? 1 : k < 6 ? 2 : k < 7 ? 3 : 4;
}

type RoomEntry = { readonly seed: number; readonly i: number; readonly j: number; readonly plan: RoomPlan };
const ROOMS = new Map<number, RoomEntry>();
/** How many rooms are held before the cache starts again: a room is a few hundred bytes. */
const ROOMS_MOST = 256;
const ROOM_COUNT = new Int32Array(1);

/** Out of line: the room of cell `(i, j)`, made. Allocates; once per cell. */
function roomMiss(seed: number, i: number, j: number, cabin: CabinPlan, key: number): RoomPlan {
  const hash = cellHash(seed ^ 0x524f4f4d, i, j);
  const story = storyOf(cabin, hash);
  const IW = round(cabin.width * 50) - 10;
  const ID = round(cabin.depth * 50) - 10;
  const r = new Room(IW, ID, hash);
  if (story === 0) justLeft(r);
  else if (story === 1) hurry(r);
  else if (story === 2) abandoned(r);
  else if (story === 3) keptCount(r);
  else stores(r);
  // Into the cabin's frame: `u` is toward the window's wall, so `s = u * windowSide`, and a quarter turn toward `+s` is a quarter toward `-s` when mirrored.
  const m = cabin.windowSide;
  const items: RoomItem[] = r.items.map((o): RoomItem => ({
    kind: o.kind,
    s: (o.u * m + 0) / 100,
    f: (o.f + 0) / 100,
    turn: ((m > 0 ? o.turn : (4 - o.turn) & 3) & 3) as 0 | 1 | 2 | 3,
    state: o.state,
  }));
  const plan: RoomPlan = { story, items };
  if (ROOM_COUNT[0] === ROOMS_MOST) {
    ROOMS.clear();
    ROOM_COUNT[0] = 0;
  }
  if (!ROOMS.has(key)) ROOM_COUNT[0] = (ROOM_COUNT[0] as number) + 1;
  ROOMS.set(key, { seed, i, j, plan });
  return plan;
}

/** The room of the cabin of cell `(i, j)` (`cabin` is `cabinPlan(seed, i, j)`), made once and kept: a hit allocates nothing. */
export function roomPlan(seed: number, i: number, j: number, cabin: CabinPlan): RoomPlan {
  // A key a small integer: a column is never negative, and two rows 2,048 apart share one, which the entry's own cell tells apart.
  const key = i * 2048 + (j + 1024);
  const e = ROOMS.get(key);
  if (e !== undefined && e.seed === seed && e.i === i && e.j === j) return e.plan;
  return roomMiss(seed, i, j, cabin, key);
}
