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

type Fork = { s: number; vi: number; j: number; sides: number[] }; // sides: which side of the main each branch leaves on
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
// `mode` says how it keeps to the glade: a main path leaves it radially for MAIN_LEAD m and then stays 10 m beyond it,
// the road keeps to its mouth, everything else stays 8 m beyond it.
type Mode = "main" | "road" | "other";
const MAIN_LEAD = 12;
function fits(st: St, line: Point[], ends: { at: Point }[], self: number, mode: Mode = "other"): boolean {
  const dense = sampleLine(line, 0.8);
  let run = 0;
  for (let k = 0; k < dense.length; k++) {
    const p = dense[k] as Point;
    if (k > 0) run += dist(dense[k - 1] as Point, p);
    if (!cellsOk(st, p, CLEAR + 0.06)) { return false; }
    const dt = dist(p, st.tower);
    if (mode === "road") {
      if (dt < st.g + 0.3 && !st.glades.some((q) => dist(p, q) <= 1.5)) return false;
    } else if (mode === "main") {
      if (run > MAIN_LEAD + 0.5 ? dt < st.g + 10.3 : dt < st.g + 0.3 && !st.glades.some((q) => dist(p, q) <= 1.5)) return false;
    } else if (dt < st.g + 8.3) { return false; }
    for (const sg of near(st, p)) {
      if (sg.acc === self) continue;
      if (clash(p, sg, ends, st.recs[sg.acc] as Rec)) { return false; }
    }
    for (const d of st.discs) {
      if (d.accs.indexOf(self) >= 0) continue;
      if (dist(p, d.at) < d.r + CLEAR + 0.1) { return false; }
    }
  }
  for (const p of sampleLine(line, 0.1))
    if (!cellsOk(st, p, CLEAR + 0.06)) return false;
  const own = sampleLine(line, 1);
  for (let i = 0; i < own.length; i++)
    for (let j = i + 26; j < own.length; j++) if (dist(own[i] as Point, own[j] as Point) < GAP + MARGIN) { return false; }
  return true;
}

// A main path split at its forks: two points of different pieces keep GAP apart unless both are near their shared fork.
function chainOk(m: Rec): boolean {
  const pts = sampleLine(m.line, 1);
  const fs = m.forks.slice().sort((a, b) => a.s - b.s);
  const pieceOf = (k: number): number => {
    const s = k;
    let n = 0;
    for (const f of fs) if (s > f.s) n++;
    return n;
  };
  for (let i = 0; i < pts.length; i++)
    for (let j = i + 1; j < pts.length; j++) {
      if (dist(pts[i] as Point, pts[j] as Point) >= GAP + MARGIN + 0.35) continue;
      const a = pieceOf(i),
        b = pieceOf(j);
      if (a === b) {
        if (j - i <= 25) continue;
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
  const f: Fork = { s: m.cum[vi] as number, vi, j: junc(st, "fork", p, 4), sides: [] };
  m.forks.push(f);
  m.js.push({ at: p, s: f.s });
  return f;
}
function dropForkAt(m: Rec, f: Fork): void {
  const k = m.forks.indexOf(f);
  if (k >= 0) {
    m.forks.splice(k, 1);
    for (let q = m.js.length - 1; q >= 0; q--) if ((m.js[q] as { s: number }).s === f.s) { m.js.splice(q, 1); break; }
  }
}
function dropFork(m: Rec): void {
  m.forks.pop();
  m.js.pop();
}

// ---- the stages ----

type Opts = { amp: [number, number]; roadAmp: [number, number] };
const OPTS: Opts = { amp: [11, 18], roadAmp: [8, 13] };

function mainLine(next: () => number, area: Area, mouth: Point, md: Point, o: Opts): Point[] {
  const a = at(mouth, md, MAIN_LEAD);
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
      let b = dist(w, st.tower) < st.g + 8.6 || !cellsOk(st, w, clr);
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
  if (free.length === 0) return null;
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
      if (!fits(st, line, ends, -1, "main")) continue;
      rec = accept(st, "main", area.theme, i, line, gj[i] as number, ej[i] as number, true);
    }
    if (!rec) return null;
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
    if (!fits(st, line, ends, -1, "road")) continue;
    junc(st, "trailhead", far, 4);
    road = accept(st, "road", "road", -1, line, tj, rj);
  }
  if (!road) return null;

  // braids: one on each main first, in a drawn order, then a second where more are wanted
  const wantBraids = between(next, 2, 4);
  let made = 0;
  const first = between(next, 0, 2);
  for (let r = 0; r < 6 && made < wantBraids; r++) {
    // the nearest site's main first (it has the least room), then the others from a drawn start
    const nearest = [0, 1, 2].sort((p, q) => dist((areas[p] as Area).origin, tower) - dist((areas[q] as Area).origin, tower))[0] as number;
    const rest = [0, 1, 2].filter((i) => i !== nearest);
    const m = mains[r % 3 === 0 ? nearest : (rest[(first + r) % 2] as number)] as Rec;
    if (m.braids >= (r < 3 ? 1 : 2)) continue;
    const L = m.cum[m.cum.length - 1] as number;
    for (let t = 0; t < 60; t++) {
      const span = between(next, 25, 60);
      let anchor: Fork | null = null;
      let s1 = 14 + next() * Math.max(0, L - 28 - span);
      let side = next() < 0.5 ? -1 : 1;
      let anchorAtStart = true;
      const anchors = anchorsOf(st, m, 16, 16);
      if (anchors.length > 0 && crossCount(st) < MAX_CROSS && next() < 0.6) {
        anchor = anchors[between(next, 0, anchors.length - 1)] as Fork;
        side = -(anchor.sides[0] as number);
        anchorAtStart = next() < 0.5;
        s1 = anchorAtStart ? anchor.s : anchor.s - span;
        if (s1 < 14) continue;
      }
      if (!anchor && t % 2 === 1) side = -side;
      const s2 = s1 + span;
      if (s2 > L - 14) continue;
      const i1 = anchor && anchorAtStart ? anchor.vi : vertexAt(m, s1),
        i2 = anchor && !anchorAtStart ? anchor.vi : vertexAt(m, s2);
      const a = m.cum[i1] as number,
        b = m.cum[i2] as number;
      if (b - a < 25 || b - a > 60) continue;
      if (m.forks.some((f) => f !== anchor && f.s > a - FORK_APART - 0.01 && f.s < b + FORK_APART + 0.01)) continue;
      const d = between(next, 9, 17);
      const line = braidLine(m, i1, i2, side, d);
      const mark = [st.recs.length, st.juncs.length, st.discs.length] as const;
      const f1 = anchor && anchorAtStart ? anchor : addFork(st, m, i1);
      const f2 = anchor && !anchorAtStart ? anchor : addFork(st, m, i2);
      const ends = [{ at: line[0] as Point }, { at: line[line.length - 1] as Point }];
      if (fits(st, line, ends, -1) && chainOk(m)) {
        accept(st, "braid", m.theme, m.site, line, f1.j, f2.j);
        f1.sides.push(side);
        f2.sides.push(side);
        if (anchor) makeCross(st, anchor);
        m.braids++;
        made++;
        break;
      }
      if (f1 !== anchor) dropForkAt(m, f1);
      if (f2 !== anchor) dropForkAt(m, f2);
      undoTo(st, mark[0], mark[1], mark[2]);
    }
  }
  if (made < 2 && !forced) return null;

  // links between the sites: one for each pair first, then up to three more, at different depths in the woods
  const workAtLinks = work;
  const snap = {
    recs: st.recs.length,
    juncs: st.juncs.map((j) => ({ kind: j.kind, r: j.r })),
    discs: st.discs.length,
    forks: mains.map((m) => m.forks.length),
    js: mains.map((m) => m.js.length),
    sides: mains.map((m) => m.forks.map((f) => f.sides.length)),
  };
  let links: number | null = null;
  for (let attempt = 0; attempt < 4 && links === null; attempt++) {
    if (attempt > 0) {
      dropSegs(st, snap.recs);
      st.recs.length = snap.recs;
      st.discs.length = snap.discs;
      st.juncs.length = snap.juncs.length;
      st.juncs.forEach((j, i) => {
        j.kind = (snap.juncs[i] as { kind: JunctionKind }).kind;
        j.r = (snap.juncs[i] as { r: number }).r;
      });
      mains.forEach((m, i) => {
        m.forks.length = snap.forks[i] as number;
        m.js.length = snap.js[i] as number;
        m.forks.forEach((f, q) => (f.sides.length = (snap.sides[i] as number[])[q] as number));
      });
    }
    if (attempt > 0 && work - workAtLinks > STAGE_WORK) break;
    links = linkStage(st, mains, next);
  }
  if (!links) return null;

  // spurs, some of them across a main path from a branch already there
  const wantSpurs = between(next, 0, 2);
  for (let r = 0, made2 = 0; r < 6 && made2 < wantSpurs; r++) {
    const m = mains[between(next, 0, 2)] as Rec;
    const L = m.cum[m.cum.length - 1] as number;
    const anchors = anchorsOf(st, m, 16, 16);
    for (let t = 0; t < 10; t++) {
      let anchor: Fork | null = null;
      let s = 16 + next() * (L - 32);
      let side = next() < 0.5 ? -1 : 1;
      if (anchors.length > 0 && crossCount(st) < MAX_CROSS && next() < 0.6) {
        anchor = anchors[between(next, 0, anchors.length - 1)] as Fork;
        s = anchor.s;
        side = -(anchor.sides[0] as number);
      } else if (!freeAt(m, s, 16, 16)) continue;
      const vi = anchor ? anchor.vi : vertexAt(m, s);
      const tg = TANGENT(m.line, vi);
      const len = between(next, 13, 22);
      const p = m.line[vi] as Point;
      const e = { x: p.x + -tg.z * side * len, z: p.z + tg.x * side * len };
      const line = wind(next, p, e, [8, 10], [1.5, 3], 0.9);
      const L2 = lengthOf(line);
      if (L2 < 12 || L2 > 30) continue;
      if (anchor && branchSide(m, vi, line) !== side) continue;
      const er = between(next, 4, 6);
      const mark = [st.recs.length, st.juncs.length, st.discs.length] as const;
      const fk = anchor ?? addFork(st, m, vi);
      const ej2 = junc(st, "end", line[line.length - 1] as Point, er);
      const ends = [{ at: line[0] as Point }, { at: line[line.length - 1] as Point }];
      if (fits(st, line, ends, -1) && chainOk(m)) {
        const rec = accept(st, "spur", m.theme, m.site, line, fk.j, ej2);
        if (discOk(st, line[line.length - 1] as Point, er, [rec.id])) {
          st.discs.push({ at: line[line.length - 1] as Point, r: er, accs: [rec.id] });
          fk.sides.push(side);
          if (anchor) makeCross(st, anchor);
          made2++;
          break;
        }
        undoTo(st, rec.id, st.juncs.length, st.discs.length);
      }
      if (!anchor) dropFork(m);
      undoTo(st, mark[0], mark[1], mark[2]);
    }
  }

  // a shortcut at every site, last, so that the search only runs on a network that has otherwise come out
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
            fk.sides.push(branchSide(m, vi, line.slice().reverse()));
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

  const net = assemble(st, mains, gj, rj, glade, mouths, roadMouth);
  if (loopsOf(net) < 4) return null;
  return net;
}

const MAX_CROSS = 3;

// Does a three-point chord cross a path laid, more than 14 m from its two ends? (Then no route is likely.)
function chordCrosses(st: St, poly: Point[], skip: number[]): boolean {
  const pa = poly[0] as Point,
    pb = poly[2] as Point;
  const side = (a: Point, b: Point, c: Point): number => (b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x);
  for (let h = 1; h < 3; h++) {
    const a = poly[h - 1] as Point,
      b = poly[h] as Point;
    for (const r of st.recs) {
      if (skip.indexOf(r.id) >= 0) continue;
      for (let k = 1; k < r.line.length; k++) {
        const c = r.line[k - 1] as Point,
          d = r.line[k] as Point;
        if (Math.max(c.x, d.x) < Math.min(a.x, b.x) || Math.min(c.x, d.x) > Math.max(a.x, b.x)) continue;
        if (Math.max(c.z, d.z) < Math.min(a.z, b.z) || Math.min(c.z, d.z) > Math.max(a.z, b.z)) continue;
        if (side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0 && dist(c, pa) > 14 && dist(c, pb) > 14) return true;
      }
    }
  }
  return false;
}

const crossCount = (st: St): number => st.juncs.filter((j) => j.kind === "cross").length;

// Which side of a main path (by the sign of the cross product with its direction at the fork) a branch lies on over its
// first 12 m, or 0 when it is not plainly on one side.
function branchSide(m: Rec, vi: number, br: Point[]): number {
  const t = TANGENT(m.line, vi);
  const p0 = m.line[vi] as Point;
  let sign = 0,
    run = 0;
  for (let k = 1; k < br.length && run <= 12; k++) {
    run += dist(br[k - 1] as Point, br[k] as Point);
    const q = br[k] as Point;
    const off = (q.x - p0.x) * -t.z + (q.z - p0.z) * t.x;
    if (Math.abs(off) < 0.4) return 0;
    const sg = off > 0 ? 1 : -1;
    if (sign !== 0 && sg !== sign) return 0;
    sign = sg;
  }
  return sign;
}

// Forks of a main path with exactly one branch (so a branch from the other side makes four ways meet).
function anchorsOf(st: St, m: Rec, lo: number, hi: number): Fork[] {
  const L = m.cum[m.cum.length - 1] as number;
  return m.forks.filter(
    (f) => f.sides.length === 1 && f.sides[0] !== 0 && (st.juncs[f.j] as Junc).kind === "fork" && f.s >= lo && f.s <= L - hi,
  );
}

function makeCross(st: St, f: Fork): void {
  const j = st.juncs[f.j] as Junc;
  j.kind = "cross";
  j.r = 5;
}


// ---- routing a link through the free ground ----
const GSTEP = 3,
  GR = 200;
const GCOUNT = Math.floor((2 * GR) / GSTEP) + 1;
type Free = { st: St; base: Int8Array; dmin: Float32Array };

// A lazily filled grid over the woods: is a square ruled out whatever the paths (the glade, the cells), and how far is
// the nearest path.
function freeGrid(st: St): Free {
  return { st, base: new Int8Array(GCOUNT * GCOUNT).fill(-1), dmin: new Float32Array(GCOUNT * GCOUNT).fill(-1) };
}
function fill(g: Free, i: number, j: number): void {
  const k = i * GCOUNT + j;
  if ((g.base[k] as number) >= 0) return;
  const st = g.st;
  const w = { x: -GR + i * GSTEP, z: -GR + j * GSTEP };
  work += 1 / 16;
  g.dmin[k] = 99;
  g.base[k] = 1;
  if (dist(w, st.tower) < st.g + 8.8 || !cellsOk(st, w, CLEAR + 0.8)) return;
  for (const a of st.areas) if (cellDist(a, w) < 1) return;
  g.base[k] = 0;
  let d = 99;
  for (const sg of near(st, w)) d = Math.min(d, segDist(w, { x: sg.ax, z: sg.az }, { x: sg.bx, z: sg.bz }));
  g.dmin[k] = d;
}
const baseAt = (g: Free, i: number, j: number): number => {
  fill(g, i, j);
  return g.base[i * GCOUNT + j] as number;
};
const dminAt = (g: Free, i: number, j: number): number => {
  fill(g, i, j);
  return g.dmin[i * GCOUNT + j] as number;
};

const cellOf = (v: number): number => Math.max(0, Math.min(GCOUNT - 1, Math.floor((v + GR) / GSTEP + 0.5)));

// The shortest free way from a to b over the grid (squares near the `exempt` points need not keep clear of paths).
const LEGPAR = new Int32Array(GCOUNT * GCOUNT),
  LEGSEEN = new Int32Array(GCOUNT * GCOUNT);
// Counted work of the link stage (legs routed, cells expanded and filled): the budgets below are in these units, never in time.
let work = 0;
export const resetWork = (): void => {
  work = 0;
};
export const workSpent = (): number => work;
// Past this much work in all, a world stops looking for optional links (its required ones are still looked for), and
// the placement stops drawing new layouts.
export const WORLD_WORK = 250000;
const STAGE_WORK = 20000;
// The most cells one leg may expand.
const LEG_CELLS = 6000;
let legStamp = 0;
const LEGQ = new Int32Array(GCOUNT * GCOUNT);
const NBI = [1, 0, -1, 0, 1, -1, -1, 1],
  NBJ = [0, 1, 0, -1, 1, 1, -1, -1];
const OKSEEN = new Int32Array(GCOUNT * GCOUNT),
  OKVAL = new Uint8Array(GCOUNT * GCOUNT);
type Exempt = { at: Point; rec: number; s: number }; // a fork or clearing the route starts or ends at, and where along its main
function leg(st: St, g: Free, a: Point, b: Point, exempt: Exempt[]): Point[] | null {
  const lo_i = Math.min(cellOf(a.x), cellOf(b.x)) - 16,
    hi_i = Math.max(cellOf(a.x), cellOf(b.x)) + 16,
    lo_j = Math.min(cellOf(a.z), cellOf(b.z)) - 16,
    hi_j = Math.max(cellOf(a.z), cellOf(b.z)) + 16;
  const okRaw = (i: number, j: number): boolean => {
    if (i < lo_i || j < lo_j || i > hi_i || j > hi_j || i < 0 || j < 0 || i >= GCOUNT || j >= GCOUNT) return false;
    if (baseAt(g, i, j)) return false;
    if (dminAt(g, i, j) >= GAP + 0.5) return true;
    const w = { x: -GR + i * GSTEP, z: -GR + j * GSTEP };
    for (const e of exempt) {
      if (dist(w, e.at) > EXEMPT - 1) continue;
      // near its own fork a route keeps clear of the other stretches of the main and of every other path there
      let d = 99;
      for (const sg of near(st, w)) {
        const r = st.recs[sg.acc] as Rec;
        if (e.rec >= 0 && sg.acc === e.rec && Math.abs(sg.sa - e.s) <= 13 && Math.abs(sg.sb - e.s) <= 13) continue;
        if (sg.acc !== e.rec && (same(r.line[0] as Point, e.at) || same(r.line[r.line.length - 1] as Point, e.at))) continue;
        d = Math.min(d, segDist(w, { x: sg.ax, z: sg.az }, { x: sg.bx, z: sg.bz }));
      }
      if (d >= GAP + 0.2) return true;
    }
    return false;
  };
  work += 1;
  legStamp++;
  const ok = (i: number, j: number): boolean => {
    if (i < 0 || j < 0 || i >= GCOUNT || j >= GCOUNT) return false;
    const k = i * GCOUNT + j;
    if ((OKSEEN[k] as number) === legStamp) return OKVAL[k] === 1;
    const v = okRaw(i, j);
    OKSEEN[k] = legStamp;
    OKVAL[k] = v ? 1 : 0;
    return v;
  };
  const ai = cellOf(a.x),
    aj = cellOf(a.z),
    bi = cellOf(b.x),
    bj = cellOf(b.z);
  const queue = LEGQ;
  let qn = 0;
  // start from the free squares touching a
  for (let di = -1; di <= 1; di++)
    for (let dj = -1; dj <= 1; dj++)
      if (ok(ai + di, aj + dj)) {
        const k = (ai + di) * GCOUNT + aj + dj;
        LEGSEEN[k] = legStamp;
        LEGPAR[k] = -1;
        queue[qn++] = k;
      }
  let goal = -1;
  for (let h = 0; h < qn && h < LEG_CELLS; h++) {
    const k = queue[h] as number;
    const i = Math.floor(k / GCOUNT),
      j = k - i * GCOUNT;
    if (Math.abs(i - bi) <= 1 && Math.abs(j - bj) <= 1) {
      goal = k;
      break;
    }
    for (let d = 0; d < 8; d++) {
      const di = NBI[d] as number,
        dj = NBJ[d] as number;
      const ni = i + di,
        nj = j + dj;
      const m = ni * GCOUNT + nj;
      if ((LEGSEEN[m] as number) === legStamp && ni >= 0 && nj >= 0 && ni < GCOUNT && nj < GCOUNT) continue;
      if (!ok(ni, nj)) continue;
      if (di !== 0 && dj !== 0 && (!ok(i + di, j) || !ok(i, j + dj))) continue;
      LEGSEEN[m] = legStamp;
      LEGPAR[m] = k;
      queue[qn++] = m;
    }
  }
  work += qn / 32;
  if (goal < 0) return null;
  const cells: Point[] = [];
  for (let k = goal; k >= 0; k = LEGPAR[k] as number) {
    const i = Math.floor(k / GCOUNT);
    cells.push({ x: -GR + i * GSTEP, z: -GR + (k - i * GCOUNT) * GSTEP });
  }
  cells.reverse();
  return [copy(a), ...cells, copy(b)];
}

// One half of a link: from the fork on a main, square off it for 12 m, then through waypoints that swing from side to
// side of the way to the clearing, each leg routed over the free ground, the corners cut.
function routeHalf(
  st: St,
  g: Free,
  next: () => number,
  fork: Point,
  forkAt: { rec: number; s: number },
  cc: Point,
  amp: [number, number],
  spacing: [number, number],
): Point[] | null {
  const wd = dist(fork, cc) || 1;
  const ux = (cc.x - fork.x) / wd,
    uz = (cc.z - fork.z) / wd;
  const n = Math.max(1, Math.floor(wd / between(next, spacing[0], spacing[1]) + 0.5));
  const pts: Point[] = [copy(fork)];
  let sign = next() < 0.5 ? -1 : 1;
  for (let k = 1; k < n; k++) {
    if (next() < 0.85) sign = -sign;
    let off = sign * (amp[0] + next() * (amp[1] - amp[0]));
    for (let tries = 0; tries < 3; tries++) {
      const w = { x: fork.x + ux * wd * (k / n) + -uz * off, z: fork.z + uz * wd * (k / n) + ux * off };
      const i = cellOf(w.x),
        j = cellOf(w.z);
      if (!baseAt(g, i, j) && dminAt(g, i, j) >= GAP + 3) {
        pts.push(w);
        break;
      }
      off *= 0.5;
    }
  }
  pts.push(copy(cc));
  const raw: Point[] = [copy(fork)];
  let prev = fork;
  for (let k = 1; k < pts.length; k++) {
    const l = leg(st, g, prev, pts[k] as Point, [{ at: fork, rec: forkAt.rec, s: forkAt.s }, { at: cc, rec: -1, s: 0 }]);
    if (!l) {
      if (k === pts.length - 1) return null;
      continue; // a waypoint on the wrong side of a corridor: leave it out
    }
    for (let q = 1; q < l.length; q++) raw.push(l[q] as Point);
    prev = pts[k] as Point;
  }
  return resample(cutCorners(cutCorners(raw)), SPACING);
}

type LinkRec = { a: number; b: number; sa: number; sb: number };
type End = { vi: number; f: Fork | null; s: number };

function linkStage(st: St, mains: Rec[], next: () => number): number | null {
  const stageStart = work;
  const done: LinkRec[] = [];
  // the two pairs of sites at most 5 sixteenths apart (the cosine between their directions above -0.55) must be linked;
  // the third pair is linked when a route fits
  const cosOf = (p: [number, number]): number => {
    const u = (st.areas[p[0]] as Area).origin,
      v = (st.areas[p[1]] as Area).origin;
    return (u.x * v.x + u.z * v.z) / (dist(u, st.tower) * dist(v, st.tower));
  };
  const pairs: [number, number][] = ([
    [0, 1],
    [1, 2],
    [0, 2],
  ] as [number, number][]).sort((p, q) => cosOf(q) - cosOf(p));
  const required = pairs.slice(0, 2);
  const start = between(next, 0, 1);
  const want = between(next, 3, 6);
  const targets: number[] = [];
  const pickTarget = (): number => {
    const n = targets.length;
    const t =
      n === 0
        ? between(next, st.g + 45, st.g + 85)
        : n === 1
          ? between(next, st.g + 12, st.g + 28)
          : n === 2
            ? between(next, st.g + 29, st.g + 44)
            : between(next, st.g + 12, st.g + 90);
    targets.push(t);
    return t;
  };
  // the end spots on a main for a link of the pair (a, b)
  const forkOk = new Map<number, boolean>();
  const okFork = (site: number, vi: number): boolean => {
    const key = site * 1000 + vi;
    const hit = forkOk.get(key);
    if (hit !== undefined) return hit;
    const m = mains[site] as Rec;
    const f = addFork(st, m, vi);
    const good = chainOk(m);
    dropFork(m);
    st.juncs.length -= 1;
    void f;
    forkOk.set(key, good);
    return good;
  };
  const endsOf = (site: number, other: number): End[] => {
    const m = mains[site] as Rec;
    const L = m.cum[m.cum.length - 1] as number;
    const spaced = (s: number): boolean =>
      done.every((l) => !((l.a === site && l.b === other) || (l.a === other && l.b === site)) || Math.abs((l.a === site ? l.sa : l.sb) - s) >= 30);
    const out: End[] = [];
    for (let vi = 0; vi < m.line.length; vi += 2) {
      const s = m.cum[vi] as number;
      if (s < 14 || s > L - 18 || !freeAt(m, s, 14, 18) || !spaced(s)) continue;
      out.push({ vi, f: null, s });
    }
    if (crossCount(st) < MAX_CROSS)
      for (const f of anchorsOf(st, m, 18, 18)) if (spaced(f.s)) out.push({ vi: f.vi, f, s: f.s });
    return out;
  };
  let grid = freeGrid(st);
  // optional links stop when the world's or the stage's work is spent; required ones get six times the stage's
  const spent = (optional: boolean): boolean =>
    optional ? work > WORLD_WORK || work - stageStart > STAGE_WORK : work - stageStart > 6 * STAGE_WORK;
  const one = (a: number, b: number, preferAnchor: boolean, optional: boolean): boolean => {
    if (spent(optional)) return false;
    const ma = mains[a] as Rec,
      mb = mains[b] as Rec;
    const ea = endsOf(a, b),
      eb = endsOf(b, a);
    const target = pickTarget();
    type Cand = { x: End; y: End; d: number; score: number; c0: Point; sideA: number; sideB: number };
    const cand: Cand[] = [];
    for (const x of ea)
      for (const y of eb) {
        const pa = ma.line[x.vi] as Point,
          pb = mb.line[y.vi] as Point;
        const d = dist(pa, pb);
        if (d < 40 || d > 140) { continue; }
        const mid = { x: (pa.x + pb.x) / 2, z: (pa.z + pb.z) / 2 };
        const nx = -(pb.z - pa.z) / d,
          nz = (pb.x - pa.x) / d;
        const out = nx * mid.x + nz * mid.z >= 0 ? 1 : -1;
        // the clearing: outward of the chord's middle by as much as brings it to the target depth (2 m to 0.4 of the chord)
        let bb = 2;
        for (let b = 2; b <= d * 0.7; b += 2)
          if (Math.abs(dist({ x: mid.x + nx * out * b, z: mid.z + nz * out * b }, st.tower) - target) < Math.abs(dist({ x: mid.x + nx * out * bb, z: mid.z + nz * out * bb }, st.tower) - target)) bb = b;
        const c0 = { x: mid.x + nx * out * bb, z: mid.z + nz * out * bb };
        if (segDist({ x: 0, z: 0 }, pa, c0) < st.g + 10 || segDist({ x: 0, z: 0 }, c0, pb) < st.g + 10) { continue; }
        // it leaves each main square on, to the side the chord lies on, and keeps clear of the other paths
        const ta = TANGENT(ma.line, x.vi),
          tb = TANGENT(mb.line, y.vi);
        const sideA = ta.x * (c0.z - pa.z) - ta.z * (c0.x - pa.x) > 0 ? 1 : -1;
        const sideB = tb.x * (c0.z - pb.z) - tb.z * (c0.x - pb.x) > 0 ? 1 : -1;
        if (x.f && sideA !== -(x.f.sides[0] as number)) continue;
        if (y.f && sideB !== -(y.f.sides[0] as number)) continue;
        let score = Math.abs(dist(c0, st.tower) - target);
        if (preferAnchor && !x.f && !y.f) score += 1000;
        cand.push({ x, y, d, score, c0, sideA, sideB });
      }
    
    cand.sort((p, q) => p.score - q.score || p.x.vi - q.x.vi || p.y.vi - q.y.vi);
    const tried: Cand[] = [];
    let looked = 0;
    for (let c = 0; c < cand.length && tried.length < 14 && !spent(optional); c++) {
      const k = cand[c] as Cand;
      if (tried.some((q) => dist(ma.line[q.x.vi] as Point, ma.line[k.x.vi] as Point) < 10 && dist(mb.line[q.y.vi] as Point, mb.line[k.y.vi] as Point) < 10)) continue;
      if (++looked > 700) break;
      const ptA = ma.line[k.x.vi] as Point,
        ptB = mb.line[k.y.vi] as Point;
      if (chordCrosses(st, [ptA, k.c0, ptB], [ma.id, mb.id])) { continue; }
      if (!okFork(a, k.x.vi) || !okFork(b, k.y.vi)) { continue; }
      tried.push(k);
      const needed = (k.x.f ? 1 : 0) + (k.y.f ? 1 : 0);
      if (crossCount(st) + needed > MAX_CROSS) continue;
      const pa = ma.line[k.x.vi] as Point,
        pb = mb.line[k.y.vi] as Point;
      const len = k.d;
      let firstCc: Point | null = null;
      for (let draw = 0; draw < 2; draw++) {
        const rr = between(next, 6, 8);
        // the clearing sits on the free ground nearest the chosen spot (the second draw: the nearest 8 m or more from the first)
        let cc: Point | null = null;
        {
          let bd = 1e9;
          const ci = cellOf(k.c0.x),
            cj0 = cellOf(k.c0.z);
          for (let di = -6; di <= 6; di++)
            for (let dj = -6; dj <= 6; dj++) {
              const gi2 = ci + di,
                gj2 = cj0 + dj;
              if (gi2 < 0 || gj2 < 0 || gi2 >= GCOUNT || gj2 >= GCOUNT || baseAt(grid, gi2, gj2) || dminAt(grid, gi2, gj2) < rr + CLEAR + 0.9) continue;
              const q = { x: -GR + gi2 * GSTEP, z: -GR + gj2 * GSTEP };
              if (dist(q, st.tower) < st.g + rr + 6) continue;
              if (draw === 1 && firstCc && dist(q, firstCc) < 8) continue;
              const dd = dist(q, k.c0);
              if (dd < bd) {
                bd = dd;
                cc = q;
              }
            }
        }
        if (!cc) continue;
        if (draw === 0) firstCc = cc;
        let la: Point[] | null = null,
          lb: Point[] | null = null,
          total = 0;
        const AMPS: [number, number][] = [[5, 8], [2.5, 4.5], [8, 11], [0.5, 1.5]];
        for (let w = 0; w < AMPS.length; w++) {
          la = routeHalf(st, grid, next, pa, { rec: ma.id, s: k.x.s }, cc, AMPS[w] as [number, number], [14, 18]);
          if (!la) break;
          const lbr = routeHalf(st, grid, next, pb, { rec: mb.id, s: k.y.s }, cc, AMPS[w] as [number, number], [14, 18]);
          lb = lbr ? lbr.slice().reverse() : null;
          if (!lb) break;
          total = la && lb ? lengthOf(la) + lengthOf(lb) : 0;
          if (total >= 1.2 * len && total <= 180) break;
        }
        if (!la || !lb || total < 1.2 * len || total > 180) continue;
        const sa = branchSide(ma, k.x.vi, la),
          sb = branchSide(mb, k.y.vi, lb.slice().reverse());
        if (k.x.f && sa !== -(k.x.f.sides[0] as number)) { continue; }
        if (k.y.f && sb !== -(k.y.f.sides[0] as number)) { continue; }
        const mark = [st.recs.length, st.juncs.length, st.discs.length] as const;
        const fa = k.x.f ?? addFork(st, ma, k.x.vi);
        const fb = k.y.f ?? addFork(st, mb, k.y.vi);
        const cj = junc(st, "clearing", cc, rr);
        const endsA = [{ at: la[0] as Point }, { at: cc }];
        const fa1 = fits(st, la, endsA, -1);
        if (fa1 && chainOk(ma) && chainOk(mb)) {
          const ra = accept(st, "link", ma.theme, a, la, fa.j, cj);
          const endsB = [{ at: cc }, { at: lb[lb.length - 1] as Point }];
          const fb1 = fits(st, lb, endsB, -1);
          if (fb1 && discOk(st, cc, rr, [ra.id, ra.id + 1])) {
            const rb = accept(st, "link", mb.theme, b, lb, cj, fb.j);
            st.discs.push({ at: cc, r: rr, accs: [ra.id, rb.id] });
            fa.sides.push(sa);
            fb.sides.push(sb);
            if (k.x.f) makeCross(st, fa);
            if (k.y.f) makeCross(st, fb);
            done.push({ a, b, sa: fa.s, sb: fb.s });
            grid = freeGrid(st);
            return true;
          }
        }
        if (!k.y.f) dropFork(mb);
        if (!k.x.f) dropFork(ma);
        undoTo(st, mark[0], mark[1], mark[2]);
      }
    }
    
    targets.pop();
    return false;
  };
  for (const [a, b] of required) if (!one(a, b, next() < 0.75, false)) return null;
  const [fa0, fb0] = pairs[2] as [number, number];
  one(fa0, fb0, next() < 0.75, true);
  for (let r = 0; done.length < want && r < 10; r++) {
    // a link short of the third, from any pair; later ones second and third links of the close pairs
    const [a, b] = (done.length < 3 ? pairs[(start + r) % 3] : required[(start + r) % 2]) as [number, number];
    one(a, b, next() < 0.7, done.length >= 3);
  }
  return done.length >= 3 ? done.length : null;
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
