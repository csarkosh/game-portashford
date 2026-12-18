// The corridors of a world: winding, themed paths through the thicket, from the glade round the church to three far
// sites, with braids, links, spurs, a shortcut at every site and the road in from the trailhead.
// Everything is plain arithmetic on literal direction tables; one draw stream, bounded retries.
import { churchGround } from "../region.js";
import type { Point } from "../region.js";
import {
  at,
  cellDist,
  copy,
  cutCorners,
  D,
  apart,
  lengthOf,
  resample,
  same,
  sampleLine,
  segDist,
  shortcutAt,
} from "./geom.js";
import { between, dist } from "./rand.js";
import type { Area, Junction, JunctionKind, Path, PathKind, PathTheme } from "./types.js";

export const HALF = 2.5;
const GAP = 2 * HALF + 3; // centre lines of different corridors keep this far apart
const CLEAR = HALF + 1; // and this far from every cell
const SPACING = 2.5;
const EXEMPT = 12; // two corridors that share a junction may come this close to it
const EX_IN = EXEMPT - 0.8; // the rule's exemption, shrunk by the spacing of the samples
const ZONE = 5.9; // within this of an entrance or shortcut junction a corridor may hug the cells (the rule says 6 m)
const MARGIN = 0.25; // and its distances, grown by it
const FORK_APART = 15;

type Fork = { s: number; vi: number; j: number };
type Rec = {
  id: number;
  kind: PathKind;
  theme: PathTheme;
  site: number;
  line: Point[];
  cum: number[];
  from: number;
  to: number;
  chain: boolean; // a main path, which forks split in the end
  forks: Fork[];
  js: { at: Point; s: number }[]; // every junction on this line, for the exemptions
  braids: number;
};
type Seg = { acc: number; ax: number; az: number; bx: number; bz: number; sa: number; sb: number };
type Disc = { at: Point; r: number; accs: number[] };
type Junc = { kind: JunctionKind; at: Point; r: number };

export type Network = {
  gates: Point[];
  mouths: number[]; // the direction index of each main path's mouth
  roadMouth: number;
  start: Point;
  paths: Path[];
  junctions: Junction[];
  glade: number;
};

const GC = 16,
  GN = 50,
  GOFF = 400;
const gi = (v: number): number => Math.max(0, Math.min(GN - 1, Math.floor((v + GOFF) / GC)));

type St = {
  areas: Area[];
  g: number;
  tower: Point;
  juncs: Junc[];
  recs: Rec[];
  grid: Seg[][];
  discs: Disc[];
  glades: Point[];
  scJ: Point[];
};

function cumOf(line: Point[]): number[] {
  const out = [0];
  for (let i = 1; i < line.length; i++)
    out.push((out[i - 1] as number) + dist(line[i - 1] as Point, line[i] as Point));
  return out;
}

function join(parts: Point[][]): Point[] {
  const out: Point[] = [];
  parts.forEach((p, i) => {
    for (let k = i === 0 ? 0 : 1; k < p.length; k++) out.push(copy(p[k] as Point));
  });
  return out;
}

// A straight run cut into steps of at most SPACING.
const straight = (a: Point, b: Point): Point[] => resample([a, b], SPACING);

// The line from a to b, wound: control points every `spacing` m pushed sideways by drawn amounts whose sign flips
// with probability `flip`, the corners cut twice, the result cut into steps of 2.5 m.
function wind(
  next: () => number,
  a: Point,
  b: Point,
  spacing: [number, number],
  amp: [number, number],
  flip: number,
  minN = 2,
): Point[] {
  const len = dist(a, b);
  const dx = (b.x - a.x) / len,
    dz = (b.z - a.z) / len;
  const px = -dz,
    pz = dx;
  const n = Math.max(minN, Math.floor(len / between(next, spacing[0], spacing[1]) + 0.5));
  let sign = next() < 0.5 ? -1 : 1;
  const pts: Point[] = [copy(a)];
  for (let k = 1; k < n; k++) {
    if (next() < flip) sign = -sign;
    const off = sign * (amp[0] + next() * (amp[1] - amp[0]));
    pts.push({
      x: a.x + (dx * len * k) / n + px * off,
      z: a.z + (dz * len * k) / n + pz * off,
    });
  }
  pts.push(copy(b));
  return resample(cutCorners(cutCorners(pts)), SPACING);
}

function newGrid(): Seg[][] {
  const g: Seg[][] = [];
  for (let i = 0; i < GN * GN; i++) g.push([]);
  return g;
}

function addSegs(st: St, acc: number, line: Point[]): void {
  const cum = cumOf(line);
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1] as Point,
      b = line[i] as Point;
    const sg: Seg = { acc, ax: a.x, az: a.z, bx: b.x, bz: b.z, sa: cum[i - 1] as number, sb: cum[i] as number };
    const x0 = gi(Math.min(a.x, b.x) - 12),
      x1 = gi(Math.max(a.x, b.x) + 12),
      z0 = gi(Math.min(a.z, b.z) - 12),
      z1 = gi(Math.max(a.z, b.z) + 12);
    for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) (st.grid[x * GN + z] as Seg[]).push(sg);
  }
}

function dropSegs(st: St, from: number): void {
  for (const cell of st.grid) while (cell.length > 0 && (cell[cell.length - 1] as Seg).acc >= from) cell.pop();
}

function near(st: St, p: Point): Seg[] {
  return st.grid[gi(p.x) * GN + gi(p.z)] as Seg[];
}

// Is this point clear of the cells? (within 6 m of an entrance or shortcut junction of an area it need not be)
function cellsOk(st: St, p: Point, clear: number): boolean {
  for (let i = 0; i < st.areas.length; i++) {
    const a = st.areas[i] as Area;
    const d = cellDist(a, p);
    if (d < 0.3 && dist(p, a.origin) > 0.5) return false;
    if (d >= clear) continue;
    if (dist(p, a.origin) <= ZONE || dist(p, st.scJ[i] as Point) <= ZONE) continue;
    return false;
  }
  return true;
}

function clash(p: Point, sg: Seg, ends: { at: Point }[], acc: Rec): boolean {
  const dx = sg.bx - sg.ax,
    dz = sg.bz - sg.az,
    len2 = dx * dx + dz * dz;
  let t = len2 === 0 ? 0 : ((p.x - sg.ax) * dx + (p.z - sg.az) * dz) / len2;
  t = Math.max(0, Math.min(1, t));
  const qx = sg.ax + dx * t,
    qz = sg.az + dz * t;
  const ex = p.x - qx,
    ez = p.z - qz;
  if (ex * ex + ez * ez >= (GAP + MARGIN) * (GAP + MARGIN)) return false;
  for (const e of ends) {
    let jn: { at: Point; s: number } | null = null;
    for (const j of acc.js) if (same(j.at, e.at)) jn = j;
    if (!jn || dist(p, e.at) > EX_IN) continue;
    const wx = sg.ax - p.x,
      wz = sg.az - p.z;
    const B = 2 * (wx * dx + wz * dz),
      Cc = wx * wx + wz * wz - (GAP + MARGIN) * (GAP + MARGIN);
    const disc = B * B - 4 * len2 * Cc;
    if (disc <= 0 || len2 === 0) continue;
    const r = Math.sqrt(disc);
    const t0 = Math.max(0, (-B - r) / (2 * len2)),
      t1 = Math.min(1, (-B + r) / (2 * len2));
    const q0 = { x: sg.ax + dx * t0, z: sg.az + dz * t0 },
      q1 = { x: sg.ax + dx * t1, z: sg.az + dz * t1 };
    if (dist(q0, e.at) > EX_IN || dist(q1, e.at) > EX_IN) continue;
    if (acc.chain) {
      const sl = sg.sb - sg.sa;
      const s0 = sg.sa + sl * t0,
        s1 = sg.sa + sl * t1;
      if (Math.abs(s0 - jn.s) > 14 || Math.abs(s1 - jn.s) > 14) continue;
    }
    return false;
  }
  return true;
}

// Does a candidate line keep to the thicket rules against everything accepted so far (and against itself)?
function fits(st: St, line: Point[], ends: { at: Point }[], self: number): boolean {
  const dense = sampleLine(line, 0.8);
  for (const p of dense) {
    if (!cellsOk(st, p, CLEAR + 0.06)) return false;
    if (dist(p, st.tower) < st.g + 0.3 && !st.glades.some((q) => dist(p, q) <= 1.5)) return false;
    for (const sg of near(st, p)) {
      if (sg.acc === self) continue;
      if (clash(p, sg, ends, st.recs[sg.acc] as Rec)) return false;
    }
    for (const d of st.discs) {
      if (d.accs.indexOf(self) >= 0) continue;
      if (dist(p, d.at) < d.r + CLEAR + 0.1) return false;
    }
  }
  for (const p of sampleLine(line, 0.1))
    if (!cellsOk(st, p, CLEAR + 0.06)) return false;
  const own = sampleLine(line, 1);
  for (let i = 0; i < own.length; i++)
    for (let j = i + 26; j < own.length; j++) if (dist(own[i] as Point, own[j] as Point) < GAP + MARGIN) return false;
  return true;
}

// A main path split at its forks: two points of different pieces keep GAP apart unless both are near their shared fork.
function chainOk(m: Rec): boolean {
  const pts = sampleLine(m.line, 0.5);
  const fs = m.forks.slice().sort((a, b) => a.s - b.s);
  const pieceOf = (k: number): number => {
    const s = k * 0.5;
    let n = 0;
    for (const f of fs) if (s > f.s) n++;
    return n;
  };
  for (let i = 0; i < pts.length; i++)
    for (let j = i + 1; j < pts.length; j++) {
      if (dist(pts[i] as Point, pts[j] as Point) >= GAP + MARGIN) continue;
      const a = pieceOf(i),
        b = pieceOf(j);
      if (a === b) {
        if (j - i <= 50) continue;
        return false;
      }
      if (b - a !== 1) return false;
      const f = fs[a] as Fork;
      const at0 = (m.line[f.vi] as Point);
      if (dist(pts[i] as Point, at0) > EX_IN || dist(pts[j] as Point, at0) > EX_IN) return false;
    }
  return true;
}

function discOk(st: St, c: Point, r: number, own: number[]): boolean {
  for (const a of st.areas) if (cellDist(a, c) < r + CLEAR + 0.1) return false;
  if (dist(c, st.tower) < st.g + r) return false;
  for (const sg of near(st, c))
    if (own.indexOf(sg.acc) < 0 && segDist(c, { x: sg.ax, z: sg.az }, { x: sg.bx, z: sg.bz }) < r + CLEAR + 0.1) return false;
  for (const d of st.discs) if (dist(c, d.at) < d.r + r + CLEAR) return false;
  return true;
}

function junc(st: St, kind: JunctionKind, p: Point, r: number): number {
  st.juncs.push({ kind, at: copy(p), r });
  return st.juncs.length - 1;
}

function accept(
  st: St,
  kind: PathKind,
  theme: PathTheme,
  site: number,
  line: Point[],
  from: number,
  to: number,
  chain = false,
): Rec {
  const cum = cumOf(line);
  const rec: Rec = {
    id: st.recs.length,
    kind,
    theme,
    site,
    line,
    cum,
    from,
    to,
    chain,
    forks: [],
    js: [
      { at: line[0] as Point, s: 0 },
      { at: line[line.length - 1] as Point, s: cum[cum.length - 1] as number },
    ],
    braids: 0,
  };
  st.recs.push(rec);
  addSegs(st, rec.id, line);
  return rec;
}

function undoTo(st: St, recs: number, juncs: number, discs: number): void {
  dropSegs(st, recs);
  st.recs.length = recs;
  st.juncs.length = juncs;
  st.discs.length = discs;
}

function sideChanges(line: Point[], a: Point, b: Point): number {
  const dx = b.x - a.x,
    dz = b.z - a.z,
    len = dist(a, b);
  let last = 0,
    n = 0;
  for (const p of line) {
    const s = ((p.x - a.x) * -dz + (p.z - a.z) * dx) / len;
    if (Math.abs(s) < 1.5) continue;
    const k = s > 0 ? 1 : -1;
    if (last !== 0 && k !== last) n++;
    last = k;
  }
  return n;
}

function stray(line: Point[], a: Point, b: Point): number {
  let m = 0;
  for (const p of line) m = Math.max(m, segDist(p, a, b));
  return m;
}

const TANGENT = (line: Point[], i: number): Point => {
  const a = line[Math.max(0, i - 1)] as Point,
    b = line[Math.min(line.length - 1, i + 1)] as Point;
  const l = dist(a, b) || 1;
  return { x: (b.x - a.x) / l, z: (b.z - a.z) / l };
};

// Which fork positions (arclength) on a main path are still free.
const freeAt = (m: Rec, s: number, lo: number, hi: number, apartBy = FORK_APART): boolean => {
  const L = m.cum[m.cum.length - 1] as number;
  if (s < lo || s > L - hi) return false;
  for (const f of m.forks) if (Math.abs(f.s - s) < apartBy) return false;
  return true;
};

function vertexAt(m: Rec, s: number): number {
  let best = 0;
  for (let i = 0; i < m.cum.length; i++)
    if (Math.abs((m.cum[i] as number) - s) < Math.abs((m.cum[best] as number) - s)) best = i;
  return best;
}

function addFork(st: St, m: Rec, vi: number): Fork {
  const p = m.line[vi] as Point;
  const f: Fork = { s: m.cum[vi] as number, vi, j: junc(st, "fork", p, 4) };
  m.forks.push(f);
  m.js.push({ at: p, s: f.s });
  return f;
}
function dropFork(m: Rec): void {
  m.forks.pop();
  m.js.pop();
}

// ---- the stages ----

type Opts = { amp: [number, number]; roadAmp: [number, number] };
const OPTS: Opts = { amp: [18, 28], roadAmp: [8, 13] };

function mainLine(next: () => number, area: Area, mouth: Point, md: Point, o: Opts): Point[] {
  const a = at(mouth, md, 5);
  const p = at(area.origin, area.ahead, -6);
  return join([straight(mouth, a), wind(next, a, p, [12, 16], o.amp, 0.85, 4), straight(p, area.origin)]);
}

function shortcutPrep(st: St, ai: number, clr: number, step: number, smooth: boolean): (T: Point) => Point[] | null {
  const area = st.areas[ai] as Area;
  const J = st.scJ[ai] as Point;
  const cells = area.layout.cells;
  let umin = 0,
    umax = 0,
    vmax = 0;
  for (const c of cells) {
    umin = Math.min(umin, c.u * 6 - 3);
    umax = Math.max(umax, c.u * 6 + 3);
    vmax = Math.max(vmax, c.v * 6 + 6);
  }
  umin -= 42;
  umax += 42;
  const vlo = -66,
    vhi = vmax + 42;
  const nu = Math.floor((umax - umin) / step) + 1,
    nv = Math.floor((vhi - vlo) / step) + 1;
  const toW = (i: number, j: number): Point => {
    const u = umin + i * step,
      v = vlo + j * step;
    return {
      x: area.origin.x + area.right.x * u + area.ahead.x * v,
      z: area.origin.z + area.right.z * u + area.ahead.z * v,
    };
  };
  const blocked: boolean[] = [],
    dmin: number[] = [];
  for (let i = 0; i < nu; i++)
    for (let j = 0; j < nv; j++) {
      const w = toW(i, j);
      let b = dist(w, st.tower) < st.g + 1.5 || !cellsOk(st, w, clr);
      if (!b) for (const a of st.areas) if (cellDist(a, w) < 1) b = true;
      let d = 99;
      if (!b)
        for (const sg of near(st, w))
          d = Math.min(d, segDist(w, { x: sg.ax, z: sg.az }, { x: sg.bx, z: sg.bz }));
      blocked.push(b);
      dmin.push(d);
    }
  const idx = (i: number, j: number): number => i * nv + j;
  return (T: Point): Point[] | null => {
  const free = (i: number, j: number): boolean => {
    if (i < 0 || j < 0 || i >= nu || j >= nv || blocked[idx(i, j)]) return false;
    return (dmin[idx(i, j)] as number) >= GAP + 2 || dist(toW(i, j), T) <= EXEMPT - 1;
  };
  const par: number[] = new Array(nu * nv).fill(-2);
  const queue: number[] = [];
  for (let i = 0; i < nu; i++)
    for (let j = 0; j < nv; j++)
      if (free(i, j) && dist(toW(i, j), J) <= 2 * step) {
        par[idx(i, j)] = -1;
        queue.push(idx(i, j));
      }
  const nb: [number, number][] = [
    [1, 0],
    [0, 1],
    [-1, 0],
    [0, -1],
    [1, 1],
    [-1, 1],
    [-1, -1],
    [1, -1],
  ];
  let goal = -1;
  for (let h = 0; h < queue.length && goal < 0; h++) {
    const k = queue[h] as number;
    const i = Math.floor(k / nv),
      j = k - i * nv;
    if (dist(toW(i, j), T) <= 2 * step + 0.5) {
      goal = k;
      break;
    }
    for (const [di, dj] of nb) {
      if (!free(i + di, j + dj)) continue;
      if (di !== 0 && dj !== 0 && (!free(i + di, j) || !free(i, j + dj))) continue;
      const m = idx(i + di, j + dj);
      if (par[m] !== -2) continue;
      par[m] = k;
      queue.push(m);
    }
  }
  if (goal < 0) return null;
  const nodes: Point[] = [];
  for (let k = goal; k >= 0; k = par[k] as number) {
    const i = Math.floor(k / nv);
    nodes.push(toW(i, k - i * nv));
  }
  nodes.reverse();
  const raw = [copy(J), ...nodes, copy(T)];
  return resample(smooth ? cutCorners(cutCorners(raw)) : raw, SPACING);
  };
}

function braidLine(m: Rec, i1: number, i2: number, side: number, d: number): Point[] {
  const S = (m.cum[i2] as number) - (m.cum[i1] as number);
  const R = d / 1.7;
  const pts: Point[] = [copy(m.line[i1] as Point)];
  for (let k = i1 + 1; k < i2; k++) {
    const s = (m.cum[k] as number) - (m.cum[i1] as number);
    const ramp = Math.min(1, s / R, (S - s) / R);
    const t = TANGENT(m.line, k);
    const v = m.line[k] as Point;
    pts.push({ x: v.x + -t.z * side * d * ramp, z: v.z + t.x * side * d * ramp });
  }
  pts.push(copy(m.line[i2] as Point));
  return resample(cutCorners(pts), SPACING);
}

function mainOk(line: Point[], a: Point, b: Point): boolean {
  const L = lengthOf(line),
    straightLen = dist(a, b);
  return (
    L >= 1.45 * straightLen &&
    L >= 60 &&
    L <= 220 &&
    stray(line, a, b) >= 8 &&
    sideChanges(line, a, b) >= 2
  );
}

// One attempt at a world's corridors, or null when the draws do not fit.
export function buildNetwork(
  areas: Area[],
  bearings: number[],
  glade: number,
  next: () => number,
  forced = false,
): Network | null {
  const tower: Point = { x: 0, z: 0 };
  const st: St = {
    areas,
    g: glade,
    tower,
    juncs: [],
    recs: [],
    grid: newGrid(),
    discs: [],
    glades: [],
    scJ: areas.map((a) => shortcutAt(a)),
  };
  const o = OPTS;
  // mouths: each a sixteenth of a turn either side of its site's bearing at most
  const mouths = bearings.map((b) => (b + between(next, -1, 1) + 16) % 16);
  const free: number[] = [];
  for (let k = 0; k < 16; k++) if (mouths.every((m) => apart(k, m) >= 2)) free.push(k);
  if (free.length === 0)return null;
  const roadMouth = free[between(next, 0, free.length - 1)] as number;
  const mouthAt = mouths.map((m) => at(tower, D(m), glade));
  const roadAt = at(tower, D(roadMouth), glade);
  st.glades = [...mouthAt, roadAt];
  const gj = mouthAt.map((p) => junc(st, "glade", p, HALF));
  const rj = junc(st, "glade", roadAt, HALF);
  const ej = areas.map((a) => junc(st, "entrance", a.origin, HALF));
  const sj = areas.map((_, i) => junc(st, "shortcut", st.scJ[i] as Point, HALF));
  const mains: Rec[] = [];

  // main paths
  for (let i = 0; i < 3; i++) {
    const area = areas[i] as Area;
    let rec: Rec | null = null;
    for (let t = 0; t < 8 && !rec; t++) {
      const line = mainLine(next, area, mouthAt[i] as Point, D(mouths[i] as number), o);
      if (!mainOk(line, mouthAt[i] as Point, area.origin)) continue;
      const ends = [{ at: line[0] as Point }, { at: line[line.length - 1] as Point }];
      if (!fits(st, line, ends, -1)) continue;
      rec = accept(st, "main", area.theme, i, line, gj[i] as number, ej[i] as number, true);
    }
    if (!rec)return null;
    mains.push(rec);
  }
  const lens = mains.map((m) => m.cum[m.cum.length - 1] as number);
  if (!forced && Math.max(...lens) < 1.4 * Math.min(...lens)) return null;

  // the road
  const rd = D(roadMouth);
  let road: Rec | null = null;
  for (let t = 0; t < 10 && !road; t++) {
    const c = between(next, 36, 48);
    const far = at(roadAt, rd, c);
    const a = at(roadAt, rd, 5);
    const body = wind(next, a, far, [10, 14], o.roadAmp, 0.85, 3);
    const fwd = join([straight(roadAt, a), body]);
    const L = lengthOf(fwd);
    if (L < 40 || L > 70 || L < 1.15 * c) continue;
    let ok = true;
    for (const a2 of areas) for (let k = 0; k < a2.layout.cells.length; k++) {
      const cc = at(a2.origin, a2.right, a2.layout.cells[k]!.u * a2.cell);
      const q = at(cc, a2.ahead, (a2.layout.cells[k]!.v + 0.5) * a2.cell);
      if (dist(far, q) < 15) ok = false;
    }
    if (!ok) continue;
    const line = fwd.slice().reverse();
    const tj = st.juncs.length;
    const ends = [{ at: line[0] as Point }, { at: line[line.length - 1] as Point }];
    if (!fits(st, line, ends, -1)) continue;
    junc(st, "trailhead", far, 4);
    road = accept(st, "road", "road", -1, line, tj, rj);
  }
  if (!road)return null;

  // a shortcut at every site
  const shorts: Rec[] = [];
  for (let i = 0; i < 3; i++) {
    const m = mains[i] as Rec;
    const J = st.scJ[i] as Point;
    const cands: number[] = [];
    for (let vi = 0; vi < m.line.length; vi++)
      if (freeAt(m, m.cum[vi] as number, 15, 3.5)) cands.push(vi);
    cands.sort((x, y) => dist(m.line[x] as Point, J) - dist(m.line[y] as Point, J) || x - y);
    let done = false;
    const triedT: Point[] = [];
    for (let pass = 0; pass < (forced ? 5 : 4) && !done; pass++) {
    const route = shortcutPrep(st, i, [5.5, 4.2, 3.9, 3.7, 3.6][pass] as number, [3, 3, 1.5, 0.75, 0.5][pass] as number, pass < 4);
    triedT.length = 0;
    for (let c = 0; c < cands.length && triedT.length < 20 && !done; c++) {
      const vi = cands[c] as number;
      if (triedT.some((q) => dist(q, m.line[vi] as Point) < 5)) continue;
      triedT.push(m.line[vi] as Point);
      const mark = [st.recs.length, st.juncs.length, st.discs.length] as const;
      const fk = addFork(st, m, vi);
      const line = route(m.line[vi] as Point);
      if (line) {
        const ends = [{ at: line[0] as Point }, { at: line[line.length - 1] as Point }];
        if (fits(st, line, ends, -1) && chainOk(m)) {
          shorts.push(accept(st, "shortcut", m.theme, i, line, sj[i] as number, fk.j));
          done = true;
          continue;
        }
      }
      dropFork(m);
      undoTo(st, mark[0], mark[1], mark[2]);
    }
    }
    if (!done) {
      if (!forced) return null;
      continue;
    }
  }

  // braids
  const wantBraids = between(next, 2, 4);
  let made = 0;
  const first = between(next, 0, 2);
  for (let r = 0; r < 6 && made < wantBraids; r++) {
    const m = mains[(first + r) % 3] as Rec;
    if (m.braids >= 2) continue;
    const L = m.cum[m.cum.length - 1] as number;
    for (let t = 0; t < 14; t++) {
      const span = between(next, 25, 60);
      const s1 = 16 + next() * Math.max(0, L - 32 - span);
      const s2 = s1 + span;
      if (s2 > L - 16) continue;
      const i1 = vertexAt(m, s1),
        i2 = vertexAt(m, s2);
      const a = m.cum[i1] as number,
        b = m.cum[i2] as number;
      if (b - a < 25 || b - a > 60) continue;
      if (m.forks.some((f) => f.s > a - FORK_APART - 0.01 && f.s < b + FORK_APART + 0.01)) continue;
      const side = next() < 0.5 ? -1 : 1;
      const d = between(next, 10, 14);
      const line = braidLine(m, i1, i2, side, d);
      const mark = [st.recs.length, st.juncs.length, st.discs.length] as const;
      const f1 = addFork(st, m, i1);
      const f2 = addFork(st, m, i2);
      const ends = [{ at: line[0] as Point }, { at: line[line.length - 1] as Point }];
      if (fits(st, line, ends, -1) && chainOk(m)) {
        accept(st, "braid", m.theme, m.site, line, f1.j, f2.j);
        m.braids++;
        made++;
        break;
      }
      dropFork(m);
      dropFork(m);
      undoTo(st, mark[0], mark[1], mark[2]);
    }
  }
  if (made < 2 && !forced) return null;

  // links between neighbouring sites
  const pairs: [number, number][] = [
    [0, 1],
    [1, 2],
    [0, 2],
  ];
  const start = between(next, 0, 2);
  const wantLinks = between(next, 1, 3);
  let links = 0;
  for (let r = 0; r < 3 && links < wantLinks; r++) {
    const [a, b] = pairs[(start + r) % 3] as [number, number];
    const ma = mains[a] as Rec,
      mb = mains[b] as Rec;
    const ca: number[] = [],
      cb: number[] = [];
    for (let vi = 0; vi < ma.line.length; vi += 3) if (freeAt(ma, ma.cum[vi] as number, 18, 18)) ca.push(vi);
    for (let vi = 0; vi < mb.line.length; vi += 3) if (freeAt(mb, mb.cum[vi] as number, 18, 18)) cb.push(vi);
    const cand: { x: number; y: number; d: number }[] = [];
    for (const x of ca)
      for (const y of cb) {
        const d = dist(ma.line[x] as Point, mb.line[y] as Point);
        if (d >= 50 && d <= 170) cand.push({ x, y, d });
      }
    cand.sort((p, q) => p.d - q.d || p.x - q.x || p.y - q.y);
    const tried: { x: number; y: number }[] = [];
    let ok = false;
    for (let c = 0; c < cand.length && tried.length < 14 && !ok; c++) {
      const k = cand[c] as { x: number; y: number; d: number };
      if (tried.some((q) => dist(ma.line[q.x] as Point, ma.line[k.x] as Point) < 12 && dist(mb.line[q.y] as Point, mb.line[k.y] as Point) < 12)) continue;
      tried.push(k);
      const pa = ma.line[k.x] as Point,
        pb = mb.line[k.y] as Point;
      const len = k.d;
      const nx = -(pb.z - pa.z) / len,
        nz = (pb.x - pa.x) / len;
      const bend = (next() * 2 - 1) * Math.min(14, len * 0.2);
      const cc: Point = { x: (pa.x + pb.x) / 2 + nx * bend, z: (pa.z + pb.z) / 2 + nz * bend };
      const rr = between(next, 6, 8);
      const mark = [st.recs.length, st.juncs.length, st.discs.length] as const;
      const fa = addFork(st, ma, k.x);
      const fb = addFork(st, mb, k.y);
      const cj = junc(st, "clearing", cc, rr);
      const la = wind(next, pa, cc, [12, 16], [5, 9], 0.8);
      const lb = wind(next, cc, pb, [12, 16], [5, 9], 0.8);
      const endsA = [{ at: la[0] as Point }, { at: cc }];
      if (fits(st, la, endsA, -1) && chainOk(ma) && chainOk(mb)) {
        const ra = accept(st, "link", ma.theme, a, la, fa.j, cj);
        const endsB = [{ at: cc }, { at: lb[lb.length - 1] as Point }];
        if (fits(st, lb, endsB, -1) && discOk(st, cc, rr, [ra.id, ra.id + 1])) {
          const rb = accept(st, "link", mb.theme, b, lb, cj, fb.j);
          st.discs.push({ at: cc, r: rr, accs: [ra.id, rb.id] });
          links++;
          ok = true;
          continue;
        }
      }
      dropFork(ma);
      dropFork(mb);
      undoTo(st, mark[0], mark[1], mark[2]);
    }
  }
  if (links < 1 && !forced) return null;

  // spurs
  const wantSpurs = between(next, 0, 2);
  for (let r = 0, made2 = 0; r < 6 && made2 < wantSpurs; r++) {
    const m = mains[between(next, 0, 2)] as Rec;
    const L = m.cum[m.cum.length - 1] as number;
    for (let t = 0; t < 10; t++) {
      const s = 16 + next() * (L - 32);
      if (!freeAt(m, s, 16, 16)) continue;
      const vi = vertexAt(m, s);
      const tg = TANGENT(m.line, vi);
      const side = next() < 0.5 ? -1 : 1;
      const len = between(next, 13, 22);
      const p = m.line[vi] as Point;
      const e = { x: p.x + -tg.z * side * len, z: p.z + tg.x * side * len };
      const line = wind(next, p, e, [8, 10], [1.5, 3], 0.9);
      const L2 = lengthOf(line);
      if (L2 < 12 || L2 > 30) continue;
      const er = between(next, 4, 6);
      const mark = [st.recs.length, st.juncs.length, st.discs.length] as const;
      const fk = addFork(st, m, vi);
      const ej2 = junc(st, "end", line[line.length - 1] as Point, er);
      const ends = [{ at: line[0] as Point }, { at: line[line.length - 1] as Point }];
      if (fits(st, line, ends, -1) && chainOk(m)) {
        const rec = accept(st, "spur", m.theme, m.site, line, fk.j, ej2);
        if (discOk(st, line[line.length - 1] as Point, er, [rec.id])) {
          st.discs.push({ at: line[line.length - 1] as Point, r: er, accs: [rec.id] });
          made2++;
          break;
        }
        undoTo(st, rec.id, st.juncs.length, st.discs.length);
      }
      dropFork(m);
      undoTo(st, mark[0], mark[1], mark[2]);
    }
  }

  const net = assemble(st, mains, gj, rj, glade, mouths, roadMouth);
  if (!forced && loopsOf(net) < 2)return null;
  return net;
}

export function loopsOf(net: { paths: Path[]; junctions: Junction[] }): number {
  let gl = 0;
  for (const j of net.junctions) if (j.kind === "glade") gl++;
  return net.paths.length - (net.junctions.length - Math.max(0, gl - 1)) + 1;
}

function assemble(
  st: St,
  mains: Rec[],
  _gj: number[],
  _rj: number,
  glade: number,
  mouths: number[],
  roadMouth: number,
): Network {
  const paths: Path[] = [];
  const push = (kind: PathKind, theme: PathTheme, site: number, line: Point[], from: number, to: number): void => {
    paths.push({ id: paths.length, kind, theme, site, line, from, to, length: lengthOf(line) });
  };
  for (const m of mains) {
    const fk = m.forks.slice().sort((a, b) => a.s - b.s);
    let from = m.from,
      vi0 = 0;
    for (const f of fk) {
      push("main", m.theme, m.site, m.line.slice(vi0, f.vi + 1).map(copy), from, f.j);
      from = f.j;
      vi0 = f.vi;
    }
    push("main", m.theme, m.site, m.line.slice(vi0).map(copy), from, m.to);
  }
  for (const r of st.recs) if (!r.chain) push(r.kind, r.theme, r.site, r.line.map(copy), r.from, r.to);
  const junctions: Junction[] = st.juncs.map((j, id) => ({ id, kind: j.kind, at: copy(j.at), r: j.r }));
  const tj = junctions.find((j) => j.kind === "trailhead") as Junction;
  return {
    gates: mouths.map((m) => at({ x: 0, z: 0 }, D(m), churchGround)),
    mouths,
    roadMouth,
    start: copy(tj.at),
    paths,
    junctions,
    glade,
  };
}
