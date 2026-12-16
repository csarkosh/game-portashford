/**
 * Where the solid fittings of a mine's inside stand: the ore car on the rails, the fall of rock at each caved end and the ore chute's trough. One description from the maze and the mine's hash alone, read by the picture (`game/forest/mineInside/dress.ts`)
 * and by the walking (`sim/inside/designs/mine.ts`, which lays a block over each), so that a player is stopped by what is drawn and by nothing else.
 *
 * Everything is in the room's frame `(s, d)` in metres: the cell `(c, r)` covers `s` in `[3c, 3c + 3]` and `d` in `[3r, 3r + 3]`. A fitting is axis-aligned (a track, a passage and a wall all run along the cells).
 *
 * - **The car** stands on the track in the haulage's end chamber: first where the picture always had it (0.15 m back from the last cell's centre), else stepped back along the track by half a metre at a time while the chamber holds it. A place is taken only where
 *   its footprint is open floor, one side of it has `SIDE_CLEAR` (1.4 m: a hull's width, a little more and a step of the flood) of open floor along its whole length and half a metre behind it, no mark of the room (`marks`) is within `MARK_CLEAR` of it, and it does not
 *   reach into the first `MOUTH_REACH` (6 m) of the haulage, and it stands over a metre from where a passage enters the chamber (its corner would pinch the way in against the rock's): so a hull always passes beside it, and the car shuts no way. A mine with no such place has no car (`null`).
 * - **A heap** is one per caved end, from the caved cell's face back `depth` (1.6 to 2.2 m, under 2 m where the passage turns behind the cell) along the passage, the whole width of it; it rises toward the caved cell. Its last `HEAP_TOE` metres are under knee height
 *   (the slope runs out to the floor) and are not solid: `solid` is the depth of the rest.
 * - **The chute** is in the chamber after the first (the first when there is one): its trough lies against a wall of the chamber, `CHUTE_NEAR` to `CHUTE_FAR` out from it and `CHUTE_HALF` either side of the cell's centre, in a cell and against a side of it taken from the stream, the first that leaves
 *   `SIDE_CLEAR` of floor in front of the trough and beside it, and `MARK_CLEAR` round every mark.
 *
 * Simulation code: `+ - * /`, `floor`, `abs`, `min`, `max`, `sqrt` only. Its own stream (`STREAM`, hashed with the mine's hash) is drawn from once for each heap in the order of the cells, then once for the chute.
 */
import { PLAYER_HALF } from "@csarkosh/engine/sim/constants";
import { CAR_LEN, CAR_TOP, CAR_WIDE } from "./mine.js";
import { CAVED, CHAMBER, MAZE_CELL, MAZE_COLS, MAZE_ROWS, MOUTH_COL, isOpen, type MineMaze } from "./mineMaze.js";
import { hashSeed, next, type Rng } from "../town/rng.js";

const { abs, floor, max, min, sqrt } = Math;

/** The mine's fittings' own stream. */
const STREAM = 0x4d464954;

/** Clear floor beside a fitting that a hull passes by: a hull is `2 * PLAYER_HALF.x` (0.8 m) wide and the tests' flood steps by half a metre, so a way is kept 0.9 m plus a step (a way of 0.9 would pass a hull in the world and not in a grid). */
export const SIDE_CLEAR = 2 * PLAYER_HALF.x + 0.1 + 0.5;
/** The least distance of a fitting from any mark of the room (the mouth, the deepest place, the chambers' middles). */
export const MARK_CLEAR = 0.5;
/** No fitting reaches into this much of the haulage from the mouth (metres: the first two cells). */
export const MOUTH_REACH = 6;
/** The car's height, and its half length and half width. */
export const CAR_H = CAR_TOP;
export const CAR_HU = CAR_LEN / 2;
export const CAR_HV = CAR_WIDE / 2;
/** The last metres of a heap, under knee height: not solid. */
export const HEAP_TOE = 0.5;
/** The trough's reach from the wall (near and far edge), its half width and its height. */
export const CHUTE_NEAR = 0.1;
export const CHUTE_FAR = 1.5;
export const CHUTE_HALF = 0.4;
export const CHUTE_H = 0.9;

/** The ore car: its centre, the unit direction of the track there, half length along it, half width across, and height. */
export type FittingCar = { readonly s: number; readonly d: number; readonly as: number; readonly ad: number; readonly hu: number; readonly hv: number; readonly h: number };
/**
 * A fall of rock in the open cell `(c, r)` before the caved cell that lies toward `(ds, dd)`: `fs, fd` is the middle of the caved cell's face, where the fall is highest (it rises toward it); it runs back `depth` from there, `solid` of it solid,
 * the whole width of the passage (`MAZE_CELL`). `straight` tells that the passage goes on behind the open cell.
 */
export type FittingHeap = {
  readonly c: number; readonly r: number; readonly ds: number; readonly dd: number; readonly fs: number; readonly fd: number;
  readonly depth: number; readonly solid: number; readonly straight: boolean;
};
/** The ore chute: the wall cell `(c, r)` and the unit direction `(ds, dd)` from its centre to the wall the chute hangs from. The trough lies from `CHUTE_NEAR` to `CHUTE_FAR` out from the wall, `CHUTE_HALF` either side of the cell's centre. */
export type FittingChute = { readonly c: number; readonly r: number; readonly ds: number; readonly dd: number };
export type MineFittings = { readonly car: FittingCar | null; readonly heaps: readonly FittingHeap[]; readonly chute: FittingChute | null };

/** A rectangle on the floor by its sides (`s0 < s1`, `d0 < d1`). */
export type Rect = { readonly s0: number; readonly s1: number; readonly d0: number; readonly d1: number };

/** The floor the car covers. */
export function carRect(f: FittingCar): Rect {
  const hs = abs(f.as) > 0.5 ? f.hu : f.hv;
  const hd = abs(f.as) > 0.5 ? f.hv : f.hu;
  return { s0: f.s - hs, s1: f.s + hs, d0: f.d - hd, d1: f.d + hd };
}

/** The floor the solid part of a heap covers: from the caved cell's face back `solid`, the passage's width. */
export function heapRect(f: FittingHeap): Rect {
  const hw = MAZE_CELL / 2;
  const bs = f.fs - f.ds * f.solid;
  const bd = f.fd - f.dd * f.solid;
  return { s0: min(f.fs, bs) - (f.ds === 0 ? hw : 0), s1: max(f.fs, bs) + (f.ds === 0 ? hw : 0), d0: min(f.fd, bd) - (f.dd === 0 ? hw : 0), d1: max(f.fd, bd) + (f.dd === 0 ? hw : 0) };
}

/** The floor of the chute's trough. */
export function chuteRect(f: FittingChute): Rect {
  const s = f.c * MAZE_CELL + MAZE_CELL / 2;
  const d = f.r * MAZE_CELL + MAZE_CELL / 2;
  const a = MAZE_CELL / 2 - CHUTE_FAR;
  const b = MAZE_CELL / 2 - CHUTE_NEAR;
  const ps = -f.dd * CHUTE_HALF;
  const pd = f.ds * CHUTE_HALF;
  const s0 = s + f.ds * a;
  const s1 = s + f.ds * b;
  const d0 = d + f.dd * a;
  const d1 = d + f.dd * b;
  return { s0: min(s0, s1) - abs(ps), s1: max(s0, s1) + abs(ps), d0: min(d0, d1) - abs(pd), d1: max(d0, d1) + abs(pd) };
}

/** Whether every cell a rectangle touches is open floor. */
function openRect(maze: MineMaze, r: Rect): boolean {
  const eps = 1e-6;
  const c0 = floor((r.s0 + eps) / MAZE_CELL);
  const c1 = floor((r.s1 - eps) / MAZE_CELL);
  const r0 = floor((r.d0 + eps) / MAZE_CELL);
  const r1 = floor((r.d1 - eps) / MAZE_CELL);
  for (let rr = r0; rr <= r1; rr++) for (let cc = c0; cc <= c1; cc++) if (!isOpen(maze, cc, rr)) return false;
  return true;
}

/** How far a point is from a rectangle (0 inside). */
function distTo(r: Rect, s: number, d: number): number {
  const dx = max(r.s0 - s, 0, s - r.s1);
  const dz = max(r.d0 - d, 0, d - r.d1);
  return sqrt(dx * dx + dz * dz);
}

/** The places of the room a fitting keeps its distance from: the arrival, the deepest place and every chamber's middle, as the room's design marks them (`designs/mine.ts`). */
function marksOf(maze: MineMaze): { s: number; d: number }[] {
  const out: { s: number; d: number }[] = [{ s: MOUTH_COL * MAZE_CELL + MAZE_CELL / 2, d: 1.1 }, { s: maze.deepest.c * MAZE_CELL + MAZE_CELL / 2, d: maze.deepest.r * MAZE_CELL + MAZE_CELL / 2 }];
  for (const ch of maze.chambers) out.push({ s: floor((ch.c0 + ch.c1) / 2) * MAZE_CELL + MAZE_CELL / 2, d: floor((ch.r0 + ch.r1) / 2) * MAZE_CELL + MAZE_CELL / 2 });
  return out;
}

/** Whether a rectangle is clear of every mark, and of the first `MOUTH_REACH` of the haulage. */
function placeable(maze: MineMaze, marks: readonly { s: number; d: number }[], r: Rect): boolean {
  for (const m of marks) if (distTo(r, m.s, m.d) < MARK_CLEAR) return false;
  // Not within a metre of where a passage enters a chamber (open floor that is not the chamber's own): a corner of the fitting would pinch the way in against the rock's corner.
  const eps0 = 1e-6;
  const c0 = floor((r.s0 - 1 + eps0) / MAZE_CELL);
  const c1 = floor((r.s1 + 1 - eps0) / MAZE_CELL);
  const r0 = floor((r.d0 - 1 + eps0) / MAZE_CELL);
  const r1 = floor((r.d1 + 1 - eps0) / MAZE_CELL);
  for (let rr = r0; rr <= r1; rr++) for (let cc = c0; cc <= c1; cc++) if (isOpen(maze, cc, rr) && maze.kind[rr * MAZE_COLS + cc] !== CHAMBER) return false;
  const eps = 1e-6;
  const n = min(maze.haulage.length, floor(MOUTH_REACH / MAZE_CELL));
  for (let k = 0; k < n; k++) {
    const idx = maze.haulage[k] as number;
    const cc = idx % MAZE_COLS;
    const rr = floor(idx / MAZE_COLS);
    if (r.s0 < (cc + 1) * MAZE_CELL - eps && r.s1 > cc * MAZE_CELL + eps && r.d0 < (rr + 1) * MAZE_CELL - eps && r.d1 > rr * MAZE_CELL + eps) return false;
  }
  return true;
}

function placeCar(maze: MineMaze, marks: readonly { s: number; d: number }[]): FittingCar | null {
  const hl = maze.haulage;
  const n = hl.length;
  if (n < 2) return null;
  const e = hl[n - 1] as number;
  const p = hl[n - 2] as number;
  const es = (e % MAZE_COLS) * MAZE_CELL + MAZE_CELL / 2;
  const ed = floor(e / MAZE_COLS) * MAZE_CELL + MAZE_CELL / 2;
  const a = (e % MAZE_COLS) - (p % MAZE_COLS);
  const b = floor(e / MAZE_COLS) - floor(p / MAZE_COLS);
  if (abs(a) + abs(b) !== 1) return null;
  for (let k = 0; k < 6; k++) {
    const back = 0.15 + 0.5 * k;
    const car: FittingCar = { s: es - a * back, d: ed - b * back, as: a, ad: b, hu: CAR_HU, hv: CAR_HV, h: CAR_H };
    const r = carRect(car);
    if (!openRect(maze, r) || !placeable(maze, marks, r)) continue;
    // One side with a hull's width of open floor along the car and a little behind it.
    for (let sg = -1; sg <= 1; sg += 2) {
      const lat0 = CAR_HV;
      const lat1 = CAR_HV + SIDE_CLEAR;
      const u0 = -CAR_HU - 0.5;
      const u1 = CAR_HU;
      // The strip in the car's own axes (u along the track, v across it, the side by `sg`), as a floor rectangle.
      const sa = a * u0;
      const sb = a * u1;
      const da = b * u0;
      const db = b * u1;
      const vs0 = -b * lat0 * sg;
      const vs1 = -b * lat1 * sg;
      const vd0 = a * lat0 * sg;
      const vd1 = a * lat1 * sg;
      const strip: Rect = {
        s0: car.s + min(sa, sb) + min(vs0, vs1),
        s1: car.s + max(sa, sb) + max(vs0, vs1),
        d0: car.d + min(da, db) + min(vd0, vd1),
        d1: car.d + max(da, db) + max(vd0, vd1),
      };
      if (openRect(maze, strip)) return car;
    }
  }
  return null;
}

const SIDES: readonly (readonly [number, number])[] = [[1, 0], [-1, 0], [0, 1], [0, -1]];

function placeChute(maze: MineMaze, marks: readonly { s: number; d: number }[], car: FittingCar | null, rng: Rng): FittingChute | null {
  const ch = maze.chambers[maze.chambers.length > 1 ? 1 : 0];
  if (ch === undefined) return null;
  const cells: number[] = [];
  for (let r = ch.r0; r <= ch.r1; r++) for (let c = ch.c0; c <= ch.c1; c++) if (maze.kind[r * MAZE_COLS + c] === CHAMBER) cells.push(r * MAZE_COLS + c);
  if (cells.length === 0) return null;
  const start = floor(next(rng) * cells.length);
  const carBox = car === null ? null : carRect(car);
  for (let k = 0; k < cells.length; k++) {
    const idx = cells[(start + k) % cells.length] as number;
    const c = idx % MAZE_COLS;
    const r = floor(idx / MAZE_COLS);
    for (const [ds, dd] of SIDES) {
      if (isOpen(maze, c + ds, r + dd) || (c + ds === MOUTH_COL && r + dd < 0)) continue;
      const f: FittingChute = { c, r, ds, dd };
      const rect = chuteRect(f);
      if (!openRect(maze, rect) || !placeable(maze, marks, rect)) continue;
      if (carBox !== null && (rect.s0 < carBox.s1 + SIDE_CLEAR && rect.s1 > carBox.s0 - SIDE_CLEAR && rect.d0 < carBox.d1 + SIDE_CLEAR && rect.d1 > carBox.d0 - SIDE_CLEAR)) continue;
      // In front of the trough (away from the wall) and beside it on one side: a hull's width of floor.
      const front: Rect = {
        s0: ds === 0 ? rect.s0 : ds > 0 ? rect.s0 - SIDE_CLEAR : rect.s1,
        s1: ds === 0 ? rect.s1 : ds > 0 ? rect.s0 : rect.s1 + SIDE_CLEAR,
        d0: dd === 0 ? rect.d0 : dd > 0 ? rect.d0 - SIDE_CLEAR : rect.d1,
        d1: dd === 0 ? rect.d1 : dd > 0 ? rect.d0 : rect.d1 + SIDE_CLEAR,
      };
      if (!openRect(maze, front)) continue;
      const sideA: Rect = { s0: dd === 0 ? rect.s0 : rect.s0 - SIDE_CLEAR, s1: dd === 0 ? rect.s1 : rect.s0, d0: ds === 0 ? rect.d0 : rect.d0 - SIDE_CLEAR, d1: ds === 0 ? rect.d1 : rect.d0 };
      const sideB: Rect = { s0: dd === 0 ? rect.s0 : rect.s1, s1: dd === 0 ? rect.s1 : rect.s1 + SIDE_CLEAR, d0: ds === 0 ? rect.d0 : rect.d1, d1: ds === 0 ? rect.d1 : rect.d1 + SIDE_CLEAR };
      if (openRect(maze, sideA) || openRect(maze, sideB)) return f;
    }
  }
  return null;
}

/** The mine's fittings, from its maze and its plan's hash. Made once for a mine (the room's design builds on it); allocation does not matter here. */
export function mineFittings(maze: MineMaze, hash: number): MineFittings {
  const rng: Rng = { state: hashSeed(hash, STREAM) };
  const heaps: FittingHeap[] = [];
  for (let r = 0; r < MAZE_ROWS; r++) {
    for (let c = 0; c < MAZE_COLS; c++) {
      if (maze.kind[r * MAZE_COLS + c] !== CAVED) continue;
      for (const [a, b] of SIDES) {
        if (!isOpen(maze, c - a, r - b)) continue;
        const oc = c - a;
        const orow = r - b;
        const straight = isOpen(maze, oc - a, orow - b);
        const u = next(rng);
        const depth = straight ? 1.6 + 0.6 * u : 1.6 + 0.35 * u;
        heaps.push({
          c: oc, r: orow, ds: a, dd: b,
          fs: oc * MAZE_CELL + MAZE_CELL / 2 + a * (MAZE_CELL / 2), fd: orow * MAZE_CELL + MAZE_CELL / 2 + b * (MAZE_CELL / 2),
          depth, solid: depth - HEAP_TOE, straight,
        });
      }
    }
  }
  if (maze.descent) return { car: null, heaps, chute: null };
  const marks = marksOf(maze);
  const car = placeCar(maze, marks);
  const chute = placeChute(maze, marks, car, rng);
  return { car, heaps, chute };
}
