/**
 * The mine's inside as a maze of cells, made from the world's seed and the mine's own hash: a haulage that runs in
 * from the mouth with a few turns, drifts leaving it at right angles (some ending under fallen rock), and 3 to 5
 * chambers. Pure simulation code: one stream (constant 0x4d5a4531), exact arithmetic, a cache looked up by key.
 *
 * Row 0 is at the room's front (the mouth's wall); a cell's column runs along the front. A cell is 3 m square, the width of a passage.
 * A cell is opened only where its four sides touch no open cell but the one it grows from, and its corners touch
 * none but the ones that also touch that cell, so parallel passages keep a cell of rock between them and no 2x2
 * block of cells is open outside a chamber.
 */
import { hashSeed, int, next, type Rng } from "../town/rng";

export const MAZE_COLS = 40;
/** The columns of the standalone's mine (`descentMaze`, expanded), which is wider than the rest: its upper levels may run out over the last hall's columns, a level above it. Never more than the last hall's far end (`HALL_END`, 65), so that the mine's floors and its box hold it. */
export const WIDE_COLS = 64;
export const MAZE_ROWS = 40;
export const MAZE_CELL = 3; // metres
export const MOUTH_COL = 20;
export const ROCK = 0;
export const DRIFT = 1;
export const HAULAGE = 2;
export const CHAMBER = 3;
export const CAVED = 4;

export type MineChamber = { readonly c0: number; readonly r0: number; readonly c1: number; readonly r1: number; readonly depth: number };
export type MineMaze = {
  readonly descent?: import('./descent.js').Descent;
  /** The number of columns of the maze's cell arrays: a cell (c, r) is at index c + r * cols. */
  readonly cols: number;
  readonly kind: Uint8Array;
  readonly depth: Int16Array;
  readonly chambers: readonly MineChamber[];
  readonly deepest: { readonly c: number; readonly r: number };
  readonly haulage: readonly number[];
  readonly open: number;
  /** Legs the haulage was grown in (the first included) and drifts grown. */
  readonly legs: number;
  readonly drifts: number;
  /** Which attempt of the stream this layout came from (0 to 11). */
  readonly attempt: number;
};

const STREAM = 0x4d5a4531;
const ATTEMPTS = 12;
const EDGE = 2;
const OPEN_MIN = 75;
const OPEN_MAX = 150;
const DEPTH_MIN = 25;

/** The `attempt` value of the hand-laid layout, which tells it from a generated one (0 to ATTEMPTS - 1). */
export const FALLBACK_ATTEMPT = 99;

const MAZES = new Map<string, MineMaze>();

/** Forget every maze made (tests prove determinism with it). */
export function dropMazes(): void {
  MAZES.clear();
}

export const isOpen = (m: MineMaze, c: number, r: number): boolean => {
  if (c < 0 || r < 0 || c >= m.cols || r >= MAZE_ROWS) return false;
  const k = m.kind[r * m.cols + c]!;
  return k === DRIFT || k === HAULAGE || k === CHAMBER;
};

const openKind = (k: number): boolean => k === DRIFT || k === HAULAGE || k === CHAMBER;

/** Directions: 0 +row (in), 1 +col, 2 -row (out), 3 -col. */
const DC = [0, 1, 0, -1];
const DR = [1, 0, -1, 0];

type Work = { cols: number; kind: Uint8Array };

const at = (w: Work, c: number, r: number): number => (c < 0 || r < 0 || c >= w.cols || r >= MAZE_ROWS ? ROCK : w.kind[r * w.cols + c]!);
const openAt = (w: Work, c: number, r: number): boolean => openKind(at(w, c, r));
const inside = (w: Work, c: number, r: number): boolean => c >= EDGE && r >= EDGE && c < w.cols - EDGE && r < MAZE_ROWS - EDGE;

/** Whether (c, r) may be opened growing from (pc, pr), a 4-neighbour already open. */
function canOpen(w: Work, c: number, r: number, pc: number, pr: number): boolean {
  if (!inside(w, c, r) || at(w, c, r) !== ROCK) return false;
  for (let d = 0; d < 4; d++) {
    const nc = c + DC[d]!;
    const nr = r + DR[d]!;
    if ((nc !== pc || nr !== pr) && openAt(w, nc, nr)) return false;
  }
  for (let a = -1; a <= 1; a += 2) {
    for (let b = -1; b <= 1; b += 2) {
      const nc = c + a;
      const nr = r + b;
      if (!openAt(w, nc, nr)) continue;
      // A corner neighbour is fine only where it also touches the cell this one grows from.
      const touches = Math.abs(nc - pc) + Math.abs(nr - pr) === 1;
      if (!touches) return false;
    }
  }
  return true;
}

/** Grow up to `len` cells from (c, r) in direction d; returns the cells opened (their indices), possibly none. */
function grow(w: Work, c: number, r: number, d: number, len: number, k: number, out: number[]): number {
  let n = 0;
  let pc = c;
  let pr = r;
  for (let i = 0; i < len; i++) {
    const nc = pc + DC[d]!;
    const nr = pr + DR[d]!;
    if (!canOpen(w, nc, nr, pc, pr)) break;
    w.kind[nr * w.cols + nc] = k;
    out.push(nr * w.cols + nc);
    n++;
    pc = nc;
    pr = nr;
  }
  return n;
}

/** A chamber of length L along d and width W across it, its near edge entered from the open cell (c, r). */
function placeChamber(w: Work, c: number, r: number, d: number, L: number, W: number, off: number): { c0: number; r0: number; c1: number; r1: number } | null {
  const ac = DC[d]!;
  const ar = DR[d]!;
  // Lateral axis (a right turn of d).
  const lc = -ar;
  const lr = ac;
  const cells: number[] = [];
  for (let i = 1; i <= L; i++) {
    for (let j = -off; j < W - off; j++) {
      const cc = c + ac * i + lc * j;
      const rr = r + ar * i + lr * j;
      if (!inside(w, cc, rr)) return null;
      cells.push(rr * w.cols + cc);
    }
  }
  let c0 = w.cols;
  let r0 = MAZE_ROWS;
  let c1 = -1;
  let r1 = -1;
  for (const idx of cells) {
    const cc = idx % w.cols;
    const rr = Math.floor(idx / w.cols);
    c0 = Math.min(c0, cc);
    r0 = Math.min(r0, rr);
    c1 = Math.max(c1, cc);
    r1 = Math.max(r1, rr);
  }
  // The rect and its ring must be rock but for the cell it is entered from.
  for (let rr = r0 - 1; rr <= r1 + 1; rr++) {
    for (let cc = c0 - 1; cc <= c1 + 1; cc++) {
      if (cc === c && rr === r) continue;
      if (at(w, cc, rr) !== ROCK) return null;
    }
  }
  for (const idx of cells) w.kind[idx] = CHAMBER;
  return { c0, r0, c1, r1 };
}

function attempt(rng: Rng, attemptNo: number): MineMaze | null {
  const cols = MAZE_COLS;
  const kind = new Uint8Array(cols * MAZE_ROWS);
  const w: Work = { cols, kind };
  const haul: number[] = [];
  const mouth0 = MOUTH_COL;
  // The mouth: rows 0 and 1 of its column are open whatever the edge says.
  kind[mouth0] = HAULAGE;
  kind[cols + mouth0] = HAULAGE;
  haul.push(mouth0, cols + mouth0);
  // The first leg, in from the mouth.
  const first = int(rng, 4, 7);
  let c = MOUTH_COL;
  let r = 1;
  let d = 0;
  let legs = 1;
  {
    const cells: number[] = [];
    grow(w, c, r, d, first - 2, HAULAGE, cells);
    for (const i of cells) haul.push(i);
    if (cells.length > 0) {
      const l = cells[cells.length - 1]!;
      c = l % cols;
      r = Math.floor(l / cols);
    }
  }
  const more = int(rng, 3, 5);
  let back = 0;
  let endDir = d;
  for (let leg = 0; leg < more; leg++) {
    const turn = next(rng) < 0.5 ? 1 : 3;
    let nd = (d + turn) % 4;
    // Back toward row 0 at most once: the other turn is a column direction then.
    if (nd === 2 && back >= 1) nd = (d + (turn === 1 ? 3 : 1)) % 4;
    if (nd === 2 && back >= 1) break;
    const len = int(rng, 4, 9);
    const cells: number[] = [];
    let got = grow(w, c, r, nd, len, HAULAGE, cells);
    if (got === 0) {
      // The other turn, once.
      const alt = (d + (turn === 1 ? 3 : 1)) % 4;
      if (alt !== nd && !(alt === 2 && back >= 1)) {
        nd = alt;
        got = grow(w, c, r, nd, len, HAULAGE, cells);
      }
    }
    if (got === 0) break;
    if (nd === 2) back++;
    for (const i of cells) haul.push(i);
    legs++;
    const l = cells[cells.length - 1]!;
    c = l % cols;
    r = Math.floor(l / cols);
    d = nd;
    endDir = nd;
  }
  const want = int(rng, 3, 5);
  const chambers: { c0: number; r0: number; c1: number; r1: number }[] = [];
  // A chamber entered from the open cell (ec, er): straight on first, then to either side.
  const fitChamber = (ec: number, er: number, dir: number): { c0: number; r0: number; c1: number; r1: number; dir: number } | null => {
    const sideFirst = next(rng) < 0.5 ? 1 : 3;
    for (let o = 0; o < 3; o++) {
      const dd = o === 0 ? dir : o === 1 ? (dir + sideFirst) % 4 : (dir + 4 - sideFirst) % 4;
      for (let tryNo = 0; tryNo < 5; tryNo++) {
        const L = int(rng, 2, 4);
        const W = int(rng, 2, 3);
        const off = int(rng, 0, W - 1);
        const rect = placeChamber(w, ec, er, dd, L, W, off);
        if (rect) return { c0: rect.c0, r0: rect.r0, c1: rect.c1, r1: rect.r1, dir: dd };
      }
    }
    return null;
  };
  // The direction of travel from cell index a to its 4-neighbour b.
  const dirOf = (a: number, b: number): number => {
    const dc = (b % cols) - (a % cols);
    const dr = Math.floor(b / cols) - Math.floor(a / cols);
    return dr === 1 ? 0 : dc === 1 ? 1 : dr === -1 ? 2 : 3;
  };
  // A chamber at the end of a run of cells, shortening the run by up to 4 cells to make room.
  const chamberAtEnd = (cells: number[], keep: number, dirIn: number): { c0: number; r0: number; c1: number; r1: number; dir: number } | null => {
    for (let cut = 0; cut <= 4; cut++) {
      const e = cells[cells.length - 1]!;
      const dir = cells.length >= 2 ? dirOf(cells[cells.length - 2]!, e) : dirIn;
      const rect = fitChamber(e % cols, Math.floor(e / cols), dir);
      if (rect) return rect;
      if (cells.length <= keep) return null;
      kind[e] = ROCK;
      cells.pop();
    }
    return null;
  };
  // The haulage's chamber is laid first, before the drifts crowd its end.
  const endRect = chamberAtEnd(haul, 6, endDir);
  if (!endRect) return null;
  const haulEnd = haul.length - 1;
  {
    chambers.push(endRect);
    const e = haul[haul.length - 1]!;
    let hc = e % cols;
    let hr = Math.floor(e / cols);
    for (;;) {
      hc += DC[endRect.dir]!;
      hr += DR[endRect.dir]!;
      if (hc < endRect.c0 || hc > endRect.c1 || hr < endRect.r0 || hr > endRect.r1) break;
      haul.push(hr * cols + hc);
    }
  }
  // Drifts.
  const nDrifts = int(rng, 5, 8);
  type Drift = { cells: number[]; dir: number; caved: boolean };
  const drifts: Drift[] = [];
  const starts: number[] = [];
  for (let k = 0; k < nDrifts; k++) {
    // A start on the haulage, 3 cells or more from every other start, short of its end.
    let s = -1;
    for (let tryNo = 0; tryNo < 12 && s < 0; tryNo++) {
      const hi = int(rng, 2, haulEnd - 1);
      const idx = haul[hi]!;
      const sc = idx % cols;
      const sr = Math.floor(idx / cols);
      let far = true;
      for (const o of starts) {
        if (Math.abs((o % cols) - sc) + Math.abs(Math.floor(o / cols) - sr) < 3) far = false;
      }
      if (far) s = hi;
    }
    if (s < 0) continue;
    const hidx = haul[s]!;
    const sc = hidx % cols;
    const sr = Math.floor(hidx / cols);
    // Local direction of the haulage: from the previous cell to this one.
    const pi = haul[s - 1]!;
    const dirLocal = sc === pi % cols ? 0 : 1;
    const side = next(rng) < 0.5 ? 1 : 3;
    const total = int(rng, 5, 13);
    let pd = dirLocal === 0 ? (side === 1 ? 1 : 3) : side === 1 ? 0 : 2;
    let dd = 0;
    let ok = false;
    const cells: number[] = [];
    for (let attemptSide = 0; attemptSide < 2 && !ok; attemptSide++) {
      const got = grow(w, sc, sr, pd, total, DRIFT, cells);
      if (got > 0) {
        ok = true;
        dd = pd;
      } else pd = (pd + 2) % 4;
    }
    if (!ok) continue;
    // At most one turn, taken partway.
    if (cells.length >= 3 && cells.length < total && next(rng) < 0.6) {
      const l = cells[cells.length - 1]!;
      const nd = (dd + (next(rng) < 0.5 ? 1 : 3)) % 4;
      const got = grow(w, l % cols, Math.floor(l / cols), nd, total - cells.length, DRIFT, cells);
      if (got > 0) dd = nd;
    }
    starts.push(hidx);
    drifts.push({ cells, dir: dd, caved: false });
  }
  if (drifts.length === 0) return null;
  // One caved end is held back (the last drift of 3 cells or more) so chambers take the others first; a
  // second is caved afterwards from a drift no chamber used.
  const wantCaved = int(rng, 1, 2);
  let reserve = -1;
  for (let k = drifts.length - 1; k >= 0 && reserve < 0; k--) if (drifts[k]!.cells.length >= 3) reserve = k;
  if (reserve < 0) return null;
  const used: boolean[] = [];
  for (let k = 0; k < drifts.length && chambers.length < want; k++) {
    if (k === reserve) continue;
    const rect = chamberAtEnd(drifts[k]!.cells, 2, drifts[k]!.dir);
    if (rect) {
      chambers.push(rect);
      used[k] = true;
    }
  }
  let caved = 0;
  for (let k = drifts.length - 1; k >= 0 && caved < wantCaved; k--) {
    const dr = drifts[k]!;
    if (used[k] || dr.cells.length < 3) continue;
    kind[dr.cells[dr.cells.length - 1]!] = CAVED;
    dr.caved = true;
    caved++;
  }
  if (chambers.length < 3) return null;
  // Depth by a breadth-first walk from the mouth.
  const depth = new Int16Array(cols * MAZE_ROWS).fill(-1);
  const queue = new Int32Array(cols * MAZE_ROWS);
  let qh = 0;
  let qt = 0;
  depth[mouth0] = 0;
  queue[qt++] = mouth0;
  while (qh < qt) {
    const idx = queue[qh++]!;
    const cc = idx % cols;
    const rr = Math.floor(idx / cols);
    for (let dd = 0; dd < 4; dd++) {
      const nc = cc + DC[dd]!;
      const nr = rr + DR[dd]!;
      if (nc < 0 || nr < 0 || nc >= cols || nr >= MAZE_ROWS) continue;
      const ni = nr * cols + nc;
      if (depth[ni]! >= 0 || !openKind(kind[ni]!)) continue;
      depth[ni] = depth[idx]! + 1;
      queue[qt++] = ni;
    }
  }
  let open = 0;
  for (let i = 0; i < kind.length; i++) if (openKind(kind[i]!)) open++;
  if (open !== qt || open < OPEN_MIN || open > OPEN_MAX) return null;
  const list: MineChamber[] = [];
  let best = -1;
  for (const ch of chambers) {
    let dmin = 32767;
    for (let rr = ch.r0; rr <= ch.r1; rr++) for (let cc = ch.c0; cc <= ch.c1; cc++) dmin = Math.min(dmin, depth[rr * cols + cc]!);
    list.push({ c0: ch.c0, r0: ch.r0, c1: ch.c1, r1: ch.r1, depth: dmin });
    if (best < 0 || dmin > list[best]!.depth) best = list.length - 1;
  }
  const bc = list[best]!;
  if (bc.depth < DEPTH_MIN) return null;
  return {
    cols,
    kind,
    depth,
    chambers: list,
    deepest: { c: Math.floor((bc.c0 + bc.c1) / 2), r: Math.floor((bc.r0 + bc.r1) / 2) },
    haulage: haul,
    open,
    legs,
    drifts: drifts.length,
    attempt: attemptNo,
  };
}

/** The mine's maze, from the world's seed and the mine's hash. */
export function mineMaze(seed: number, hash: number): MineMaze {
  const key = seed + ":" + hash;
  const hit = MAZES.get(key);
  if (hit) return hit;
  // Each attempt has a stream of its own, mixed from the seed, the hash and the attempt number, so a failed
  // attempt's draws never shift the next (mulberry32's state is a counter, and streams shifted along one
  // counter share their numbers).
  const base = hashSeed(hashSeed(seed, hash), STREAM);
  let made: MineMaze | null = null;
  let last: MineMaze | null = null;
  for (let a = 0; a < ATTEMPTS && !made; a++) {
    const m = attempt({ state: hashSeed(base, 0x61747400 + a) }, a);
    if (m) {
      made = m;
      last = m;
    }
  }
  if (!made) last = fallbackMaze();
  MAZES.set(key, last!);
  return last!;
}

/**
 * A hand-laid maze for the rare mine whose every attempt fails: a haulage in from the mouth, down col 20 to row 10, east
 * to col 30 and down to a chamber, with five drifts (one under fallen rock) and two more chambers. It meets every rule a
 * generated maze meets.
 */
export function fallbackMaze(): MineMaze {
  const cols = MAZE_COLS;
  const kind = new Uint8Array(cols * MAZE_ROWS);
  const at2 = (c: number, r: number): number => r * cols + c;
  const run = (c: number, r: number, dc: number, dr: number, n: number, k: number, out?: number[]): void => {
    for (let i = 0; i < n; i++) {
      kind[at2(c + dc * i, r + dr * i)] = k;
      out?.push(at2(c + dc * i, r + dr * i));
    }
  };
  const haulage: number[] = [];
  run(20, 0, 0, 1, 11, HAULAGE, haulage);
  run(21, 10, 1, 0, 10, HAULAGE, haulage);
  run(30, 11, 0, 1, 8, HAULAGE, haulage);
  run(30, 19, 0, 1, 4, CHAMBER, haulage);
  run(31, 19, 0, 1, 4, CHAMBER);
  run(19, 5, -1, 0, 8, DRIFT);
  run(9, 5, 1, 0, 3, CHAMBER);
  run(9, 6, 1, 0, 3, CHAMBER);
  run(21, 8, 1, 0, 6, DRIFT);
  run(26, 7, 0, -1, 4, DRIFT);
  run(26, 2, 1, 0, 2, CHAMBER);
  run(26, 3, 1, 0, 2, CHAMBER);
  run(25, 11, 0, 1, 3, DRIFT);
  run(25, 14, 0, 1, 1, CAVED);
  run(31, 14, 1, 0, 7, DRIFT);
  run(21, 3, 1, 0, 3, DRIFT);
  const depth = new Int16Array(cols * MAZE_ROWS).fill(-1);
  const queue = [at2(MOUTH_COL, 0)];
  depth[queue[0]!] = 0;
  for (let h = 0; h < queue.length; h++) {
    const idx = queue[h]!;
    const cc = idx % cols;
    const rr = Math.floor(idx / cols);
    for (let d = 0; d < 4; d++) {
      const nc = cc + DC[d]!;
      const nr = rr + DR[d]!;
      if (nc < 0 || nr < 0 || nc >= cols || nr >= MAZE_ROWS) continue;
      const ni = at2(nc, nr);
      if (depth[ni]! >= 0 || !openKind(kind[ni]!)) continue;
      depth[ni] = depth[idx]! + 1;
      queue.push(ni);
    }
  }
  const rects = [
    { c0: 30, r0: 19, c1: 31, r1: 22 },
    { c0: 9, r0: 5, c1: 11, r1: 6 },
    { c0: 26, r0: 2, c1: 27, r1: 3 },
  ];
  const chambers: MineChamber[] = rects.map((q) => {
    let dmin = 32767;
    for (let r = q.r0; r <= q.r1; r++) for (let c = q.c0; c <= q.c1; c++) dmin = Math.min(dmin, depth[at2(c, r)]!);
    return { ...q, depth: dmin };
  });
  return {
    cols,
    kind,
    depth,
    chambers,
    deepest: { c: 30, r: 20 },
    haulage,
    open: queue.length,
    legs: 3,
    drifts: 5,
    attempt: FALLBACK_ATTEMPT,
  };
}
