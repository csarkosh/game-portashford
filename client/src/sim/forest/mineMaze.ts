/**
 * The mine's inside as a maze of cells, made from the world's seed and the mine's own hash: a haulage that runs in
 * from the mouth with a few turns, drifts leaving it at right angles (some ending under fallen rock), and 3 to 5
 * chambers. Pure simulation code: one stream (constant 0x4d5a4531), exact arithmetic, a cache looked up by key.
 *
 * Row 0 is at the room's front (the mouth's wall); a cell's column runs along the front. A cell is 2 m square.
 * A cell is opened only where its four sides touch no open cell but the one it grows from, and its corners touch
 * none but the ones that also touch that cell, so parallel passages keep a cell of rock between them and no 2x2
 * block of cells is open outside a chamber.
 */
import { hashSeed, int, next, type Rng } from "../town/rng";

export const MAZE_COLS = 40;
export const MAZE_ROWS = 40;
export const MAZE_CELL = 2; // metres
export const MOUTH_COL = 20;
export const ROCK = 0;
export const DRIFT = 1;
export const HAULAGE = 2;
export const CHAMBER = 3;
export const CAVED = 4;

export type MineChamber = { readonly c0: number; readonly r0: number; readonly c1: number; readonly r1: number; readonly depth: number };
export type MineMaze = {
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

const MAZES = new Map<string, MineMaze>();

/** Forget every maze made (tests prove determinism with it). */
export function dropMazes(): void {
  MAZES.clear();
}

export const isOpen = (m: MineMaze, c: number, r: number): boolean => {
  if (c < 0 || r < 0 || c >= MAZE_COLS || r >= MAZE_ROWS) return false;
  const k = m.kind[r * MAZE_COLS + c]!;
  return k === DRIFT || k === HAULAGE || k === CHAMBER;
};

const openKind = (k: number): boolean => k === DRIFT || k === HAULAGE || k === CHAMBER;

/** Directions: 0 +row (in), 1 +col, 2 -row (out), 3 -col. */
const DC = [0, 1, 0, -1];
const DR = [1, 0, -1, 0];

type Work = { kind: Uint8Array };

const at = (w: Work, c: number, r: number): number => (c < 0 || r < 0 || c >= MAZE_COLS || r >= MAZE_ROWS ? ROCK : w.kind[r * MAZE_COLS + c]!);
const openAt = (w: Work, c: number, r: number): boolean => openKind(at(w, c, r));
const inside = (c: number, r: number): boolean => c >= EDGE && r >= EDGE && c < MAZE_COLS - EDGE && r < MAZE_ROWS - EDGE;

/** Whether (c, r) may be opened growing from (pc, pr), a 4-neighbour already open. */
function canOpen(w: Work, c: number, r: number, pc: number, pr: number): boolean {
  if (!inside(c, r) || at(w, c, r) !== ROCK) return false;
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
    w.kind[nr * MAZE_COLS + nc] = k;
    out.push(nr * MAZE_COLS + nc);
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
      if (!inside(cc, rr)) return null;
      cells.push(rr * MAZE_COLS + cc);
    }
  }
  let c0 = MAZE_COLS;
  let r0 = MAZE_ROWS;
  let c1 = -1;
  let r1 = -1;
  for (const idx of cells) {
    const cc = idx % MAZE_COLS;
    const rr = Math.floor(idx / MAZE_COLS);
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
  const kind = new Uint8Array(MAZE_COLS * MAZE_ROWS);
  const w: Work = { kind };
  const haul: number[] = [];
  const mouth0 = MOUTH_COL;
  // The mouth: rows 0 and 1 of its column are open whatever the edge says.
  kind[mouth0] = HAULAGE;
  kind[MAZE_COLS + mouth0] = HAULAGE;
  haul.push(mouth0, MAZE_COLS + mouth0);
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
      c = l % MAZE_COLS;
      r = Math.floor(l / MAZE_COLS);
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
    c = l % MAZE_COLS;
    r = Math.floor(l / MAZE_COLS);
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
    const dc = (b % MAZE_COLS) - (a % MAZE_COLS);
    const dr = Math.floor(b / MAZE_COLS) - Math.floor(a / MAZE_COLS);
    return dr === 1 ? 0 : dc === 1 ? 1 : dr === -1 ? 2 : 3;
  };
  // A chamber at the end of a run of cells, shortening the run by up to 4 cells to make room.
  const chamberAtEnd = (cells: number[], keep: number, dirIn: number): { c0: number; r0: number; c1: number; r1: number; dir: number } | null => {
    for (let cut = 0; cut <= 4; cut++) {
      const e = cells[cells.length - 1]!;
      const dir = cells.length >= 2 ? dirOf(cells[cells.length - 2]!, e) : dirIn;
      const rect = fitChamber(e % MAZE_COLS, Math.floor(e / MAZE_COLS), dir);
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
    let hc = e % MAZE_COLS;
    let hr = Math.floor(e / MAZE_COLS);
    for (;;) {
      hc += DC[endRect.dir]!;
      hr += DR[endRect.dir]!;
      if (hc < endRect.c0 || hc > endRect.c1 || hr < endRect.r0 || hr > endRect.r1) break;
      haul.push(hr * MAZE_COLS + hc);
    }
  }
  // Drifts.
  const nDrifts = int(rng, 4, 7);
  type Drift = { cells: number[]; dir: number; caved: boolean };
  const drifts: Drift[] = [];
  const starts: number[] = [];
  for (let k = 0; k < nDrifts; k++) {
    // A start on the haulage, 3 cells or more from every other start, short of its end.
    let s = -1;
    for (let tryNo = 0; tryNo < 12 && s < 0; tryNo++) {
      const hi = int(rng, 2, haulEnd - 1);
      const idx = haul[hi]!;
      const sc = idx % MAZE_COLS;
      const sr = Math.floor(idx / MAZE_COLS);
      let far = true;
      for (const o of starts) {
        if (Math.abs((o % MAZE_COLS) - sc) + Math.abs(Math.floor(o / MAZE_COLS) - sr) < 3) far = false;
      }
      if (far) s = hi;
    }
    if (s < 0) continue;
    const hidx = haul[s]!;
    const sc = hidx % MAZE_COLS;
    const sr = Math.floor(hidx / MAZE_COLS);
    // Local direction of the haulage: from the previous cell to this one.
    const pi = haul[s - 1]!;
    const dirLocal = sc === pi % MAZE_COLS ? 0 : 1;
    const side = next(rng) < 0.5 ? 1 : 3;
    const total = int(rng, 4, 12);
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
      const got = grow(w, l % MAZE_COLS, Math.floor(l / MAZE_COLS), nd, total - cells.length, DRIFT, cells);
      if (got > 0) dd = nd;
    }
    starts.push(hidx);
    drifts.push({ cells, dir: dd, caved: false });
  }
  if (drifts.length === 0) return null;
  // One or two caved ends: the last cell of a drift of 3 cells or more becomes solid.
  const wantCaved = int(rng, 1, 2);
  let caved = 0;
  for (let k = 0; k < drifts.length && caved < wantCaved; k++) {
    const dr = drifts[k]!;
    if (dr.cells.length < 3) continue;
    kind[dr.cells[dr.cells.length - 1]!] = CAVED;
    dr.caved = true;
    caved++;
  }
  if (caved === 0) return null;
  // The other chambers, at drifts' ends (a drift is shortened by up to 4 cells to make room).
  for (let k = 0; k < drifts.length && chambers.length < want; k++) {
    const dr = drifts[k]!;
    if (dr.caved) continue;
    const rect = chamberAtEnd(dr.cells, 2, dr.dir);
    if (rect) chambers.push(rect);
  }
  if (chambers.length < 3) return null;
  // Depth by a breadth-first walk from the mouth.
  const depth = new Int16Array(MAZE_COLS * MAZE_ROWS).fill(-1);
  const queue = new Int32Array(MAZE_COLS * MAZE_ROWS);
  let qh = 0;
  let qt = 0;
  depth[mouth0] = 0;
  queue[qt++] = mouth0;
  while (qh < qt) {
    const idx = queue[qh++]!;
    const cc = idx % MAZE_COLS;
    const rr = Math.floor(idx / MAZE_COLS);
    for (let dd = 0; dd < 4; dd++) {
      const nc = cc + DC[dd]!;
      const nr = rr + DR[dd]!;
      if (nc < 0 || nr < 0 || nc >= MAZE_COLS || nr >= MAZE_ROWS) continue;
      const ni = nr * MAZE_COLS + nc;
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
    for (let rr = ch.r0; rr <= ch.r1; rr++) for (let cc = ch.c0; cc <= ch.c1; cc++) dmin = Math.min(dmin, depth[rr * MAZE_COLS + cc]!);
    list.push({ c0: ch.c0, r0: ch.r0, c1: ch.c1, r1: ch.r1, depth: dmin });
    if (best < 0 || dmin > list[best]!.depth) best = list.length - 1;
  }
  const bc = list[best]!;
  if (bc.depth < DEPTH_MIN) return null;
  return {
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
  const rng: Rng = { state: hashSeed(hashSeed(seed, hash), STREAM) };
  let made: MineMaze | null = null;
  let last: MineMaze | null = null;
  for (let a = 0; a < ATTEMPTS && !made; a++) {
    const m = attempt(rng, a);
    if (m) {
      made = m;
      last = m;
    }
  }
  if (!made) {
    // Cannot happen over any seed tried (a test proves it); keep a bare mouth rather than nothing.
    const kind = new Uint8Array(MAZE_COLS * MAZE_ROWS);
    kind[MOUTH_COL] = HAULAGE;
    const depth = new Int16Array(MAZE_COLS * MAZE_ROWS).fill(-1);
    depth[MOUTH_COL] = 0;
    last = { kind, depth, chambers: [], deepest: { c: MOUTH_COL, r: 0 }, haulage: [MOUTH_COL], open: 1, legs: 0, drifts: 0, attempt: ATTEMPTS };
  }
  MAZES.set(key, last!);
  return last!;
}
