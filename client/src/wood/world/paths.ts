// The corridors of a world: winding, themed paths through the thicket, from the glade round the church to three far
// sites, with braids, links, spurs, a shortcut at every site (the forced draws may drop one) and the road in from the
// trailhead. A shortcut is laid last, once everything else is, and joins whatever path of the network makes the way home
// from its gate shortest.
// Everything is plain arithmetic on literal direction tables; two draw streams (the paths, and the thicket's density),
// bounded retries.
import { churchGround } from "../region.js";
import type { Point } from "../region.js";
import {
  at,
  cellDist,
  copy,
  cumOf,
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
import { GCOUNT as GCOUNT_, GR as GR_, GSTEP as GSTEP_, NSQ as NSQ_, cellOf, search, sqX, sqZ } from "./route.js";

// local copies: an imported binding is looked up on every read, and these are read in the hot loops
const GCOUNT = GCOUNT_,
  GR = GR_,
  GSTEP = GSTEP_,
  NSQ = NSQ_;

// How many networks were built since the count was last cleared (read by the placement and by tests).
export const built = { count: 0 };
import type { Area, Junction, JunctionKind, Path, PathKind, PathTheme } from "./types.js";

export const HALF = 2.5;
const GAP = 2 * HALF + 3; // centre lines of different corridors keep this far apart
const CLEAR = HALF + 1; // and this far from every cell
const SPACING = 2.5;
const EXEMPT = 12; // two corridors that share a junction may come this close to it
const EX_IN = EXEMPT - 0.8; // the rule's exemption, shrunk by the spacing of the samples
const ZONE = 5.9; // within this of an entrance or shortcut junction a corridor may hug the cells (the rule says 6 m)
const MARGIN = 0.25; // and its distances, grown by it
const FORK_APART = 12;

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
  pairs: [number, number][] | null; // sample pairs of the line that lie close but far apart along it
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
  field: Field | null;
  wc: Float32Array | null;
};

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
    if (!cellsOk(st, p, CLEAR + 0.06)) return false;
    const dt = dist(p, st.tower);
    if (mode === "road") {
      if (dt < st.g + 0.3 && !st.glades.some((q) => dist(p, q) <= 1.5)) return false;
    } else if (mode === "main") {
      if (run > MAIN_LEAD + 0.5 ? dt < st.g + 10.3 : dt < st.g + 0.3 && !st.glades.some((q) => dist(p, q) <= 1.5)) return false;
    } else if (dt < st.g + 8.3) return false;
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

// Would chainOk(m) pass with a fork added at vertex vi? Only pairs of the line that lie close (under 8.6 m) yet more
// than 11 m apart along it can fail it, so they are listed once; the rest of chainOk's test cannot.
function forkAllowed(m: Rec, vi: number): boolean {
  if (!m.pairs) {
    const pts = sampleLine(m.line, 1);
    const out: [number, number][] = [];
    for (let i = 0; i < pts.length; i++)
      for (let j = i + 12; j < pts.length; j++)
        if (dist(pts[i] as Point, pts[j] as Point) < GAP + MARGIN + 0.35) out.push([i, j]);
    m.pairs = out;
  }
  if (m.pairs.length === 0) return true;
  const pts = sampleLine(m.line, 1);
  const fs = m.forks.map((f) => f.s);
  fs.push(m.cum[vi] as number);
  fs.sort((a, b) => a - b);
  const vs = m.forks.map((f) => f.vi);
  vs.push(vi);
  vs.sort((a, b) => (m.cum[a] as number) - (m.cum[b] as number));
  for (const [i, j] of m.pairs) {
    let a = 0,
      b = 0;
    for (const f of fs) {
      if (i > f) a++;
      if (j > f) b++;
    }
    if (a === b) {
      if (j - i <= 25) continue;
      return false;
    }
    if (b - a !== 1) return false;
    const f = m.line[vs[a] as number] as Point;
    if (dist(pts[i] as Point, f) > EX_IN || dist(pts[j] as Point, f) > EX_IN) return false;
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
    pairs: null,
  };
  st.recs.push(rec);
  addSegs(st, rec.id, line);
  return rec;
}

function undoTo(st: St, recs: number, juncs: number, discs: number): void {
  if (st.field && (recs < st.field.recs || discs < st.field.discs)) st.field.dirty = true;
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
    umin = Math.min(umin, c.u * area.cell - area.cell / 2);
    umax = Math.max(umax, c.u * area.cell + area.cell / 2);
    vmax = Math.max(vmax, c.v * area.cell + area.cell);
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
  dense: () => number = () => 0.5,
  fine = false, // on a fixed placement, the shortcut's last grid (0.75 m) is tried too
  relaxed = false, // the very last resort (implies `forced`): a world may have fewer than 4 loops and fewer links
): Network | null {
  built.count++;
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
    field: null,
    wc: null,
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
    for (let t = 0; t < 24 && !rec; t++) {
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

  st.wc = costField(dense);

  const wantBraids = between(next, 2, 4);
  let made = 0;
  // braids: one on each main first, longest first, then a second where more are wanted. Every place a braid could leave
  // and rejoin a main is listed and one is drawn; the offset copy of the main, then a search for the way, lay it.
  const layBraids = (target: number): void => {
    for (let r = 0; r < 9 && made < target; r++) {
      const len = (q: number): number => (mains[q] as Rec).cum[(mains[q] as Rec).cum.length - 1] as number;
      const order = [0, 1, 2].sort((p, q) => len(q) - len(p) || p - q);
      const m = mains[order[r % 3] as number] as Rec;
      if (m.braids >= (r < 3 ? 1 : 2)) continue;
      const { free, anch } = braidSpots(st, m);
      // a few offset copies, then the search for the way, only between ports that are open
      const F0 = syncField(st);
      const mask0 = openMask(F0, BRAID_M, -1, -1);
      for (let t = 0; t < 40; t++) {
        const useA = anch.length > 0 && (free.length === 0 || next() < 0.8);
        const pool = useA ? anch : free;
        if (pool.length === 0) break;
        const c = pool.splice(between(next, 0, pool.length - 1), 1)[0] as BraidSpot;
        const copyTry = t < 2;
        if (!copyTry && (portSquares(mask0, m, c.i1, c.side, BRAID_OUT).length === 0 || portSquares(mask0, m, c.i2, c.side, BRAID_OUT).length === 0)) {
          t--;
          continue;
        }
        const d = between(next, 9, 17);
        const line = copyTry ? braidLine(m, c.i1, c.i2, c.side, d) : braidVia(st, m, c.i1, c.i2, c.side);
        if (!line) continue;
        const mark = [st.recs.length, st.juncs.length, st.discs.length] as const;
        const f1 = c.a1 ?? addFork(st, m, c.i1);
        const f2 = c.a2 ?? addFork(st, m, c.i2);
        const ends = [{ at: line[0] as Point }, { at: line[line.length - 1] as Point }];
        if (fits(st, line, ends, -1) && chainOk(m)) {
          accept(st, "braid", m.theme, m.site, line, f1.j, f2.j);
          f1.sides.push(c.side);
          f2.sides.push(c.side);
          if (c.a1) makeCross(st, c.a1);
          if (c.a2) makeCross(st, c.a2);
          m.braids++;
          made++;
          break;
        }
        if (!c.a1) dropForkAt(m, f1);
        if (!c.a2) dropForkAt(m, f2);
        undoTo(st, mark[0], mark[1], mark[2]);
      }
    }
  };

  // a shortcut at every site, laid last so that the search only runs on a network that has otherwise come out: it ends
  // on whatever path makes the way home through it shortest, the site's own main or a braid or link
  const layShortcuts = (): boolean => {
    for (let i = 0; i < 3; i++) {
      const m = mains[i] as Rec;
      const J = st.scJ[i] as Point;
      const cands: number[] = [];
      for (let vi = 0; vi < m.line.length; vi++)
        if (freeAt(m, m.cum[vi] as number, 15, 3.5)) cands.push(vi);
      // the ports of the fallback searches, shortest way home first: the straight run to a port and the main from it home
      const homeBy = (vi: number): number => dist(m.line[vi] as Point, J) + (m.cum[vi] as number);
      cands.sort((x, y) => homeBy(x) - homeBy(y) || x - y);
      let done = false;
      // first one search from the gateway to the port, on any path a shortcut may join, that makes the way home shortest
      {
        const bans: Ban[] = [];
        let margin = SHORT_M;
        for (let attempt = 0; attempt < 3 && !done; attempt++) {
          const via = shortcutVia(st, i, margin, bans);
          if (!via) break;
          const host = via.rec;
          const mark = [st.recs.length, st.juncs.length, st.discs.length] as const;
          const fk = addFork(st, host, via.vi);
          const ends = [{ at: via.line[0] as Point }, { at: via.line[via.line.length - 1] as Point }];
          if (fits(st, via.line, ends, -1) && chainOk(host)) {
            accept(st, "shortcut", m.theme, i, via.line, sj[i] as number, fk.j);
            fk.sides.push(branchSide(host, via.vi, via.line.slice().reverse()));
            done = true;
          } else {
            dropForkAt(host, fk);
            undoTo(st, mark[0], mark[1], mark[2]);
            bans.push({ site: host.id, vi: via.vi });
            margin = WIDE_M;
          }
        }
      }
      const triedT: Point[] = [];
      for (let pass = 0; pass < (forced ? 5 : fine ? 4 : 3) && !done; pass++) {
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
              accept(st, "shortcut", m.theme, i, line, sj[i] as number, fk.j);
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
        if (!forced) return false;
        continue;
      }
    }
    return true;
  };

  // links between the sites: one search for each, the two close pairs first, then up to three more at other depths
  const links = linkStage(st, mains, next, () => layBraids(2), relaxed);
  if (links === null) return null;

  layBraids(wantBraids);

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

  if (!layShortcuts()) return null;

  const net = assemble(st, glade, mouths, roadMouth);
  if (!relaxed && loopsOf(net) < 4) return null;
  return net;
}

const MAX_CROSS = 3;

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


// ---- the clearance field, and the search that lays a branch ----

// Per 3 m square: `still` (ruled out whatever the paths: the glade, the cells), `near` (the squared distance to the nearest
// accepted centre line) and `dnear` (the distance to the nearest clearing or end disc's edge). Stamped path by path.
type Field = {
  still: Uint8Array;
  near: Float32Array;
  dnear: Float32Array;
  recs: number;
  discs: number;
  dirty: boolean;
};
const REACH = 13;
const FAR2 = 99 * 99; // `near` of a square no line is near
const LINK_M = 2.5; // the margin that carries a smoothed line over open squares through `fits`
const BRAID_OUT = 22; // a braid's port may lie this far from its fork
const BRAID_M = 1.0; // a braid has no other path to keep from but the one it hangs from
const SHORT_M = 0.5; // a shortcut keeps no more than this beyond the rule from the paths it must not touch
const WIDE_M = 3.7; // and the wider one tried when it does not
// The deepest a link is drawn is where the two mains' vertices lie 2 * REACH_CHORD m apart at most, and a link's two
// vertices never lie more than MAX_CHORD m apart.
const REACH_CHORD = 60;
const MAX_CHORD = 140;
// A link leaves a main path this much nearer to its start per metre of arc, which leaves the far stretches to the braids.
const HEAD = 3;
const DEEP = 40; // a clearing deeper than this beyond the glade is a deep one
const CLEAR_SPAN = 0.25; // a link's clearing for a role lies within this share of its length from the middle
const BIAS = 30; // the extra cost of a port that would not make a cross, when a cross is wanted

let STILL_AREAS: Area[] | null = null,
  STILL_G = 0,
  STILL: Uint8Array | null = null;
// How far each square lies from the tower.
let TDIST: Float32Array | null = null;
function towerDist(): Float32Array {
  if (TDIST) return TDIST;
  const t = new Float32Array(NSQ);
  for (let k = 0; k < NSQ; k++) {
    const x = sqX(k),
      z = sqZ(k);
    t[k] = Math.sqrt(x * x + z * z);
  }
  TDIST = t;
  return t;
}
// Ruled out whatever the paths are: depends on the areas and the glade only, so it is made once per placement.
function stillFor(st: St): Uint8Array {
  if (STILL && STILL_AREAS === st.areas && STILL_G === st.g) return STILL;
  const a = new Uint8Array(NSQ);
  for (let k = 0; k < NSQ; k++) {
    const w = { x: sqX(k), z: sqZ(k) };
    let bad = dist(w, st.tower) < st.g + 8.8 || !cellsOk(st, w, CLEAR + 0.8);
    if (!bad) for (const ar of st.areas) if (cellDist(ar, w) < 1) bad = true;
    a[k] = bad ? 1 : 0;
  }
  STILL = a;
  STILL_AREAS = st.areas;
  STILL_G = st.g;
  return a;
}

// The squared distance from each square to the nearest point of a line (its points lie at most 3 m apart), kept to the
// squares within REACH of it.
function stampLine(near: Float32Array, line: Point[]): void {
  for (const p of line) {
    const i0 = Math.max(0, Math.floor((p.x - REACH + GR) / GSTEP)),
      i1 = Math.min(GCOUNT - 1, Math.floor((p.x + REACH + GR) / GSTEP) + 1),
      j0 = Math.max(0, Math.floor((p.z - REACH + GR) / GSTEP)),
      j1 = Math.min(GCOUNT - 1, Math.floor((p.z + REACH + GR) / GSTEP) + 1);
    for (let i = i0; i <= i1; i++) {
      const ex = -GR + i * GSTEP - p.x;
      const ex2 = ex * ex;
      for (let j = j0; j <= j1; j++) {
        const ez = -GR + j * GSTEP - p.z;
        const d2 = ex2 + ez * ez;
        const k = i * GCOUNT + j;
        if (d2 < (near[k] as number)) near[k] = d2;
      }
    }
  }
}
function stampDisc(dn: Float32Array, c: Point, r: number): void {
  const R = r + REACH;
  const i0 = Math.max(0, Math.floor((c.x - R + GR) / GSTEP)),
    i1 = Math.min(GCOUNT - 1, Math.floor((c.x + R + GR) / GSTEP) + 1),
    j0 = Math.max(0, Math.floor((c.z - R + GR) / GSTEP)),
    j1 = Math.min(GCOUNT - 1, Math.floor((c.z + R + GR) / GSTEP) + 1);
  for (let i = i0; i <= i1; i++)
    for (let j = j0; j <= j1; j++) {
      const ex = -GR + i * GSTEP - c.x,
        ez = -GR + j * GSTEP - c.z;
      const d = Math.sqrt(ex * ex + ez * ez) - r;
      const k = i * GCOUNT + j;
      if (d < (dn[k] as number)) dn[k] = d;
    }
}

// The field, brought up to date with the paths accepted since it was last looked at; after an undo it is refilled.
function syncField(st: St): Field {
  let F = st.field;
  if (!F) {
    F = {
      still: stillFor(st),
      near: new Float32Array(NSQ).fill(FAR2),
      dnear: new Float32Array(NSQ).fill(99),
      recs: 0,
      discs: 0,
      dirty: false,
    };
    st.field = F;
  }
  if (F.dirty) {
    F.near.fill(FAR2);
    F.dnear.fill(99);
    F.recs = 0;
    F.discs = 0;
    F.dirty = false;
  }
  for (; F.recs < st.recs.length; F.recs++) {
    stampLine(F.near, (st.recs[F.recs] as Rec).line);
  }
  for (; F.discs < st.discs.length; F.discs++) {
    const d = st.discs[F.discs] as Disc;
    stampDisc(F.dnear, d.at, d.r);
  }
  return F;
}

// How dense the thicket is: values on a 15 m lattice, read bilinearly; a step costs its length times 1 + 3 * dense.
const LATT = 15,
  LN = Math.floor((2 * GR) / LATT) + 2;
const LEAN = new Float32Array(NSQ);
// The cost field for a link that is to lie deep (role 1) or shallow (role -1): ground nearer the tower than the glade
// and DEEP_SPAN metres more costs more for a deep link, ground farther out for a shallow one, so that its route
// bends outward or keeps in.
function leaning(wc: Float32Array, glade: number, role: number): Float32Array {
  const td = towerDist();
  for (let k = 0; k < NSQ; k++) {
    const d = (td[k] as number) - glade;
    const pull = role > 0 ? (LEAN_DEEP - d) / LEAN_SPAN : (d - LEAN_SHALLOW) / LEAN_SPAN;
    LEAN[k] = (wc[k] as number) * (1 + LEAN_COST * Math.max(0, Math.min(1, pull)));
  }
  return LEAN;
}
const LEAN_DEEP = 60,
  LEAN_SHALLOW = 25,
  LEAN_SPAN = 30,
  LEAN_COST = 1.5;

function costField(dense: () => number): Float32Array {
  const lat = new Float32Array(LN * LN);
  for (let n = 0; n < LN * LN; n++) lat[n] = dense();
  const wc = new Float32Array(NSQ);
  for (let i = 0; i < GCOUNT; i++) {
    const fx = (i * GSTEP) / LATT,
      i0 = Math.floor(fx),
      tx = fx - i0;
    for (let j = 0; j < GCOUNT; j++) {
      const fz = (j * GSTEP) / LATT,
        j0 = Math.floor(fz),
        tz = fz - j0;
      const v00 = lat[i0 * LN + j0] as number,
        v10 = lat[(i0 + 1) * LN + j0] as number,
        v01 = lat[i0 * LN + j0 + 1] as number,
        v11 = lat[(i0 + 1) * LN + j0 + 1] as number;
      const v = (v00 * (1 - tx) + v10 * tx) * (1 - tz) + (v01 * (1 - tx) + v11 * tx) * tz;
      wc[i * GCOUNT + j] = 1 + 3 * v;
    }
  }
  return wc;
}

const MASK = new Uint8Array(NSQ);
// The squares a branch may use: not ruled out, `GAP + m` from every path and a little more from every disc, and (when
// a window is given) between its two distances from the tower.
function openMask(F: Field, m: number, lo: number, hi: number): Uint8Array {
  const td = towerDist();
  const tl = (GAP + m) * (GAP + m),
    tdisc = CLEAR + 0.1 + m * 0.5;
  for (let k = 0; k < NSQ; k++) {
    let ok = F.still[k] === 0 && (F.near[k] as number) >= tl && (F.dnear[k] as number) >= tdisc;
    if (ok && hi > 0) ok = (td[k] as number) >= lo && (td[k] as number) <= hi;
    MASK[k] = ok ? 1 : 0;
  }
  return MASK;
}

// A square a branch may start from, with the extra cost of being further out.
type Spot = { k: number; off: number };
// Does the straight way from a vertex of a main path to a square near it keep clear of the rest of that main path (all
// but the stretch within the junction's exemption)? Where the main bends round the square it does not.
function reachable(m: Rec, sv: number, p: Point, ex: number, ez: number): boolean {
  const need = (GAP + MARGIN + 0.3) * (GAP + MARGIN + 0.3);
  for (let f = 1; f <= 3; f++) {
    const x = p.x + (ex * f) / 4,
      z = p.z + (ez * f) / 4;
    for (let i = 0; i < m.line.length; i++) {
      if (Math.abs((m.cum[i] as number) - sv) <= EX_IN) continue;
      const q = m.line[i] as Point;
      const dx = q.x - x,
        dz = q.z - z;
      if (dx * dx + dz * dz < need) return false;
    }
  }
  return true;
}

// The squares a branch leaving a path at vertex vi on side `side` may start from: the open ones 9.5 to 14 m from the
// vertex, within 37 degrees of straight out from it (the stub there lies inside the junction's 12 m exemption, and the
// square is far enough from every path).
function portSquares(mask: Uint8Array, m: Rec, vi: number, side: number, outer = 14): Spot[] {
  const sv = m.cum[vi] as number;
  const p = m.line[vi] as Point,
    t = TANGENT(m.line, vi);
  const nx = -t.z * side,
    nz = t.x * side;
  const i0 = Math.floor((p.x - outer + GR) / GSTEP),
    i1 = Math.floor((p.x + outer + GR) / GSTEP) + 1,
    j0 = Math.floor((p.z - outer + GR) / GSTEP),
    j1 = Math.floor((p.z + outer + GR) / GSTEP) + 1;
  const out: Spot[] = [];
  for (let i = Math.max(0, i0); i <= Math.min(GCOUNT - 1, i1); i++)
    for (let j = Math.max(0, j0); j <= Math.min(GCOUNT - 1, j1); j++) {
      const k = i * GCOUNT + j;
      if (!mask[k]) continue;
      const ex = -GR + i * GSTEP - p.x,
        ez = -GR + j * GSTEP - p.z;
      const d = Math.sqrt(ex * ex + ez * ez);
      if (d < 9.5 || d > outer) continue;
      if (ex * nx + ez * nz < 0.8 * d) continue;
      if (!reachable(m, sv, p, ex, ez)) continue;
      out.push({ k, off: d - 9.5 });
    }
  return out;
}

const smooth = (raw: Point[]): Point[] => resample(cutCorners(cutCorners(raw)), SPACING);
const cellsLine = (cells: number[]): Point[] => cells.map((k) => ({ x: sqX(k), z: sqZ(k) }));

type Port = { site: number; vi: number; side: number; f: Fork | null; s: number; sqs: Spot[] };
type Ban = { site: number; vi: number };
const isBanned = (bans: Ban[], site: number, vi: number): boolean => bans.some((b) => b.site === site && Math.abs(b.vi - vi) <= 3);

type LinkRec = { a: number; b: number; sa: number; sb: number; t: number; c: number }; // c: the clearing's distance from the tower

// On the relaxed draw the two required links and the count of three are not required: a world may have fewer.
function linkStage(st: St, mains: Rec[], next: () => number, braid: () => void, relaxed: boolean): number | null {
  const done: LinkRec[] = [];
  // the two pairs of sites at most 5 sixteenths apart (the cosine between their directions above -0.55) must be linked;
  // the third pair is linked when a route is found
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
  const want = between(next, 4, 6);
  // The depth a link is drawn at: the distance from the tower of the spots it leaves the mains from. It lies between
  // just clear of the glade and as deep as a link of 120 m between the two mains can reach (and short of the sites'
  // own distance). The first link of a pair is drawn in the shallow part, its second in the deep part.
  // the deepest a main has a place for a fork
  const reachOf = (site: number): number => {
    const m = mains[site] as Rec;
    const L = m.cum[m.cum.length - 1] as number;
    let d = 0;
    for (let vi = 0; vi < m.line.length; vi++) if ((m.cum[vi] as number) >= 14 && (m.cum[vi] as number) <= L - 18) d = Math.max(d, dist(m.line[vi] as Point, st.tower));
    return d;
  };
  // A link's clearing lies about midway between its ends, so nearer the tower than they are by the cosine of half the
  // angle between the sites: the depth asked for is the clearing's, and the ends are drawn that much deeper.
  const cosHalf = (a: number, b: number): number => Math.sqrt((1 + cosOf([a, b])) / 2);
  const lowOf = (a: number, b: number): number => (st.g + 16) / Math.max(0.3, cosHalf(a, b));
  const highOf = (a: number, b: number): number => {
    const sinHalf = Math.sqrt((1 - cosOf([a, b])) / 2);
    const reach = sinHalf > 0.05 ? REACH_CHORD / sinHalf : 400;
    return Math.max(lowOf(a, b), Math.min(Math.min(reachOf(a), reachOf(b)) - 4, reach));
  };
  // What a link is for in the set so far: the first, between the two nearest sites, goes as deep as its mains allow;
  // the next is as shallow as it can be, so that the clearings lie at different depths.
  const roleNow = (): number => {
    if (done.length === 0 || !done.some((l) => l.c > st.g + DEEP)) return 1;
    const top = Math.max(...done.map((l) => l.c));
    return done.some((l) => l.c < top - 25) ? 0 : -1;
  };
  const pickDepth = (a: number, b: number, role: number): number => {
    const low = lowOf(a, b),
      high = highOf(a, b);
    const mine = done.filter((l) => (l.a === a && l.b === b) || (l.a === b && l.b === a));
    const jitter = between(next, 0, 8);
    if (mine.length === 0) return role > 0 ? Math.max(low, high - jitter) : Math.min(high, low + jitter);
    const p = (mine[mine.length - 1] as LinkRec).t;
    return p + 22 <= high ? Math.max(p + 22, high - jitter) : Math.max(low, p - 22);
  };
  const portsOf = (mask: Uint8Array, margin: number, site: number, other: number, band: [number, number] | null, bans: Ban[], anchors: boolean): Port[] => {
    const m = mains[site] as Rec;
    const L = m.cum[m.cum.length - 1] as number;
    const spaced = (s: number): boolean =>
      done.every((l) => !((l.a === site && l.b === other) || (l.a === other && l.b === site)) || Math.abs((l.a === site ? l.sa : l.sb) - s) >= 30);
    const inBand = (p: Point): boolean => {
      if (!band) return true;
      const d = dist(p, st.tower);
      return d >= band[0] && d <= band[1];
    };
    const out: Port[] = [];
    for (let vi = 0; vi < m.line.length; vi += 2) {
      const s = m.cum[vi] as number;
      if (s < 14 || s > L - 18 || !freeAt(m, s, 14, 18) || !spaced(s) || !inBand(m.line[vi] as Point) || isBanned(bans, site, vi) || !forkAllowed(m, vi)) continue;
      for (const side of [-1, 1]) {
        const sqs = portSquares(mask, m, vi, side);
        if (sqs.length > 0) out.push({ site, vi, side, f: null, s, sqs });
      }
    }
    if (anchors)
      for (const f of anchorsOf(st, m, 18, 18)) {
        if (!spaced(f.s) || !inBand(m.line[f.vi] as Point) || isBanned(bans, site, f.vi)) continue;
        const side = -(f.sides[0] as number);
        const sqs = portSquares(mask, m, f.vi, side);
        if (sqs.length > 0) out.push({ site, vi: f.vi, side, f, s: f.s, sqs });
      }
    return out;
  };

  // One link of the pair (a, b): searches from every usable port of a at once to the first usable port of b.
  const one = (a: number, b: number, pref: boolean): boolean => {
    const ma = mains[a] as Rec,
      mb = mains[b] as Rec;
    const role = roleNow();
    const depth = pickDepth(a, b, role);
    const rr = between(next, 6, 8);
    const phases: ([number, number] | null)[] = [[depth - 12, depth + 12], null];
    for (const band of phases) {
      const bans: Ban[] = [];
      let margin = LINK_M;
      let leanRole = role; // a route that leans and does not come out is tried again without
      let maskMargin = -1;
      let mask: Uint8Array = MASK;
      for (let attempt = 0; attempt < 5; attempt++) {
        if (maskMargin !== margin) {
          mask = openMask(syncField(st), margin, band ? band[0] - 15 : -1, band ? band[1] + 30 : -1);
          maskMargin = margin;
        }
        const crosses = crossCount(st);
        const pa = portsOf(mask, margin, a, b, band, bans, crosses < MAX_CROSS);
        const pb = portsOf(mask, margin, b, a, band, bans, crosses < MAX_CROSS);
        if (pa.length === 0 || pb.length === 0) break;
        const seeds = (ps: Port[]): { k: number; off: number; id: number }[] =>
          ps.flatMap((p, i) => p.sqs.map((q) => ({ k: q.k, off: q.off + (pref && !p.f ? BIAS : 0) + HEAD * p.s, id: i })));
        const starts = seeds(pa);
        const goals = seeds(pb);
        const res = search(mask, leanRole === 0 ? (st.wc as Float32Array) : leaning(st.wc as Float32Array, st.g, leanRole), starts, goals, (x, y) => {
          const p = pa[x] as Port,
            q = pb[y] as Port;
          const d = dist(ma.line[p.vi] as Point, mb.line[q.vi] as Point);
          if (d < 40 || d > MAX_CHORD) return false;
          return crosses + (p.f ? 1 : 0) + (q.f ? 1 : 0) <= MAX_CROSS;
        });
        if (!res) break;
        const pA = pa[res.from] as Port,
          pB = pb[res.to] as Port;
        const vA = ma.line[pA.vi] as Point,
          vB = mb.line[pB.vi] as Point;
        const line = smooth([copy(vA), ...cellsLine(res.cells), copy(vB)]);
        const why = place(a, b, pA, pB, line, rr, role);
        if (why === "") return true;
        bans.push({ site: a, vi: pA.vi }, { site: b, vi: pB.vi });
        if (why === "long") leanRole = 0;
        if (why === "fits" && margin < WIDE_M) margin = WIDE_M;
      }
    }
    return false;
  };

  // Lays a found line as a link: the clearing at the vertex nearest the middle where its disc fits, the two halves.
  // Returns "" when it stands, or the reason it did not.
  const place = (a: number, b: number, pA: Port, pB: Port, line: Point[], rr: number, role: number): string => {
    const ma = mains[a] as Rec,
      mb = mains[b] as Rec;
    const cum = cumOf(line);
    const total = cum[cum.length - 1] as number;
    if (total > 180) return "long";
    // the clearing lies in the middle of the link's length: its middle third when the link is to be shallow or deep,
    // where the line is nearest or farthest from the tower, and at its middle otherwise
    let ci = -1,
      bestScore = Infinity;
    const wide = role !== 0 ? CLEAR_SPAN : 0.5;
    for (let i = 1; i < line.length - 1; i++) {
      const c = line[i] as Point;
      const at = cum[i] as number;
      if (at < 14 || at > total - 14 || Math.abs(at - total / 2) > wide * total) continue;
      const dt = dist(c, st.tower);
      if (dt < st.g + rr + 6) continue;
      const score = role === 0 ? Math.abs(at - total / 2) : role * -dt;
      if (score >= bestScore) continue;
      if (discOk(st, c, rr, [])) {
        ci = i;
        bestScore = score;
      }
    }
    if (ci < 0) return "clearing";
    const cc = line[ci] as Point;
    const la = line.slice(0, ci + 1),
      lb = line.slice(ci);
    const sa = branchSide(ma, pA.vi, la),
      sb = branchSide(mb, pB.vi, lb.slice().reverse());
    if (pA.f && sa !== -(pA.f.sides[0] as number)) return "side";
    if (pB.f && sb !== -(pB.f.sides[0] as number)) return "side";
    const mark = [st.recs.length, st.juncs.length, st.discs.length] as const;
    const fa = pA.f ?? addFork(st, ma, pA.vi);
    const fb = pB.f ?? addFork(st, mb, pB.vi);
    const cj = junc(st, "clearing", cc, rr);
    let why = "chain";
    if (chainOk(ma) && chainOk(mb)) {
      why = "fits";
      if (fits(st, la, [{ at: la[0] as Point }, { at: cc }], -1)) {
        const ra = accept(st, "link", ma.theme, a, la, fa.j, cj);
        if (fits(st, lb, [{ at: cc }, { at: lb[lb.length - 1] as Point }], -1)) {
          const rb = accept(st, "link", mb.theme, b, lb, cj, fb.j);
          st.discs.push({ at: cc, r: rr, accs: [ra.id, rb.id] });
          fa.sides.push(sa);
          fb.sides.push(sb);
          if (pA.f) makeCross(st, fa);
          if (pB.f) makeCross(st, fb);
          done.push({ a, b, sa: fa.s, sb: fb.s, t: (dist(ma.line[pA.vi] as Point, st.tower) + dist(mb.line[pB.vi] as Point, st.tower)) / 2, c: dist(cc, st.tower) });
          return "";
        }
      }
    }
    if (!pB.f) dropFork(mb);
    if (!pA.f) dropFork(ma);
    undoTo(st, mark[0], mark[1], mark[2]);
    return why;
  };

  // the pair whose mains reach deepest first, for the deep link
  required.sort((p, q) => highOf(q[0], q[1]) * cosHalf(q[0], q[1]) - highOf(p[0], p[1]) * cosHalf(p[0], p[1]) || p[0] - q[0] || p[1] - q[1]);
  for (const [a, b] of required) if (!one(a, b, next() < 0.75) && !relaxed) return null;
  const [fa0, fb0] = pairs[2] as [number, number];
  // the far pair, when it is not across the tower from itself (a link round the glade could not keep to 180 m)
  const third = cosOf([fa0, fb0]) > -0.8 && one(fa0, fb0, next() < 0.75);
  // the first two braids are laid when the extras have come within `braidAt` of the wanted count, or when they end, so
  // that the extras do not take every place a braid could leave from
  let braided = false;
  const braidAt = between(next, 2, 4);
  const braidOnce = (): void => {
    if (!braided) braid();
    braided = true;
  };
  // the extras: a second link of a close pair, at another depth, until the wanted count or until one finds nothing
  const rota: [number, number][] = third ? [...required, [fa0, fb0]] : required.slice();
  for (let r = 0; done.length < want && r < 10 && rota.length > 0; r++) {
    if (done.length >= want - braidAt) braidOnce();
    const k = (start + r) % rota.length;
    const [a, b] = rota[k] as [number, number];
    if (!one(a, b, next() < 0.7)) {
      rota.splice(k, 1);
    }
  }
  braidOnce();
  return relaxed || done.length >= 3 ? done.length : null;
}

// A shortcut costs more to run near its own site's cells, so that it leaves the wall rather than keeping to it: the cost
// of a metre of ground is raised by WALL_COST at the wall, falling off evenly to nothing at WALL_REACH m from the cells.
const WALL_REACH = 14;
const WALL_COST = 1;
const WALLED = new Float32Array(NSQ);
const FLAT = new Float32Array(NSQ).fill(1);
function awayFromWall(wc: Float32Array, area: Area): Float32Array {
  WALLED.set(wc);
  const half = area.cell * 10 + WALL_REACH;
  const i0 = Math.max(0, cellOf(area.origin.x - half)),
    i1 = Math.min(GCOUNT - 1, cellOf(area.origin.x + half)),
    j0 = Math.max(0, cellOf(area.origin.z - half)),
    j1 = Math.min(GCOUNT - 1, cellOf(area.origin.z + half));
  for (let i = i0; i <= i1; i++)
    for (let j = j0; j <= j1; j++) {
      const k = i * GCOUNT + j;
      const d = cellDist(area, { x: sqX(k), z: sqZ(k) });
      if (d < WALL_REACH) WALLED[k] = (wc[k] as number) * (1 + (WALL_COST * (WALL_REACH - d)) / WALL_REACH);
    }
  return WALLED;
}

// The paths a shortcut may join: the mains, braids and links (not the road, the spurs or another shortcut).
const joinable = (r: Rec): boolean => r.kind === "main" || r.kind === "braid" || r.kind === "link";

// The shortest way home, in metres from the glade's edge, from every vertex of the joinable paths: over the network as it
// stands, the paths meeting where they share a point.
function homeDist(st: St): number[][] {
  const ids = new Map<string, number>();
  const adj: [number, number][][] = [];
  const key = (p: Point): string => `${Math.round(p.x * 1000)},${Math.round(p.z * 1000)}`;
  const nodeOf = (p: Point): number => {
    const k = key(p);
    let n = ids.get(k);
    if (n === undefined) {
      n = adj.length;
      ids.set(k, n);
      adj.push([]);
    }
    return n;
  };
  const at: number[][] = st.recs.map(() => []);
  for (const r of st.recs) {
    if (!joinable(r)) continue;
    let prev = -1;
    for (let k = 0; k < r.line.length; k++) {
      const n = nodeOf(r.line[k] as Point);
      (at[r.id] as number[]).push(n);
      if (k > 0) {
        const d = dist(r.line[k - 1] as Point, r.line[k] as Point);
        (adj[prev] as [number, number][]).push([n, d]);
        (adj[n] as [number, number][]).push([prev, d]);
      }
      prev = n;
    }
  }
  const D = new Float64Array(adj.length).fill(Infinity);
  // a binary heap of [distance, node]
  const hk: number[] = [],
    hv: number[] = [];
  const push = (key2: number, v: number): void => {
    let i = hk.length;
    hk.push(key2);
    hv.push(v);
    while (i > 0) {
      const q = (i - 1) >> 1;
      if ((hk[q] as number) <= key2) break;
      hk[i] = hk[q] as number;
      hv[i] = hv[q] as number;
      i = q;
    }
    hk[i] = key2;
    hv[i] = v;
  };
  const pop = (): [number, number] => {
    const top: [number, number] = [hk[0] as number, hv[0] as number];
    const lk = hk.pop() as number,
      lv = hv.pop() as number;
    if (hk.length > 0) {
      let i = 0;
      for (;;) {
        let c = 2 * i + 1;
        if (c >= hk.length) break;
        if (c + 1 < hk.length && (hk[c + 1] as number) < (hk[c] as number)) c++;
        if (lk <= (hk[c] as number)) break;
        hk[i] = hk[c] as number;
        hv[i] = hv[c] as number;
        i = c;
      }
      hk[i] = lk;
      hv[i] = lv;
    }
    return top;
  };
  for (const r of st.recs)
    if (r.chain) {
      const n = (at[r.id] as number[])[0] as number;
      D[n] = 0;
      push(0, n);
    }
  while (hk.length > 0) {
    const [d, n] = pop();
    if (d > (D[n] as number)) continue;
    for (const [m, w] of adj[n] as [number, number][]) {
      if (d + w < (D[m] as number)) {
        D[m] = d + w;
        push(d + w, m);
      }
    }
  }
  return at.map((ns) => ns.map((n) => D[n] as number));
}

// The way from a site's shortcut gateway to a path of the network: from the open squares round the gateway to the port
// with the shortest way home (the way's own length and the network's from the port to the glade), or null. The glade's
// edge itself is not a port: no corridor may come within 8.3 m of the glade but a main's own mouth.
function shortcutVia(st: St, i: number, margin: number, bans: Ban[]): { line: Point[]; vi: number; rec: Rec } | null {
  const F = syncField(st);
  const mask = openMask(F, margin, -1, -1);
  const J = st.scJ[i] as Point;
  const starts: { k: number; off: number; id: number }[] = [];
  const ci = cellOf(J.x),
    cj = cellOf(J.z);
  for (let di = -2; di <= 2; di++)
    for (let dj = -2; dj <= 2; dj++) {
      const a = ci + di,
        b = cj + dj;
      if (a < 0 || b < 0 || a >= GCOUNT || b >= GCOUNT) continue;
      const k = a * GCOUNT + b;
      const d = dist({ x: sqX(k), z: sqZ(k) }, J);
      if (d <= 4.6 && mask[k]) starts.push({ k, off: d, id: 0 });
    }
  const home = homeDist(st);
  const ports: (Port & { rec: Rec; home: number })[] = [];
  for (const rec of st.recs) {
    if (!joinable(rec)) continue;
    const h = home[rec.id] as number[];
    for (let vi = 0; vi < rec.line.length; vi += 2) {
      const s = rec.cum[vi] as number;
      if (!(rec.chain ? freeAt(rec, s, 15, 3.5) : freeAt(rec, s, 12, 12)) || isBanned(bans, rec.id, vi) || !isFinite(h[vi] as number)) continue;
      for (const side of [-1, 1]) {
        const sqs = portSquares(mask, rec, vi, side);
        if (sqs.length > 0) ports.push({ site: rec.site, vi, side, f: null, s, sqs, rec, home: h[vi] as number });
      }
    }
  }
  if (starts.length === 0 || ports.length === 0) return null;
  // the way home is the shortcut's own length plus the network's from the port, over plain ground
  const res = search(mask, awayFromWall(FLAT, st.areas[i] as Area), starts, ports.flatMap((p, id) => p.sqs.map((q) => ({ k: q.k, off: q.off + p.home, id }))), () => true);
  if (!res) return null;
  const p = ports[res.to] as Port & { rec: Rec };
  return { line: smooth([copy(J), ...cellsLine(res.cells), copy(p.rec.line[p.vi] as Point)]), vi: p.vi, rec: p.rec };
}

// Every place a braid could leave a main at vertex i1 and rejoin it at i2, 25 to 60 m further on, with no other fork
// within 15 m of the stretch: `free` for two new forks (on either side), `anch` for one end at a fork with a single
// branch (the braid then leaves the other side, and the two make a cross).
type BraidSpot = { i1: number; i2: number; side: number; a1: Fork | null; a2: Fork | null };
function braidSpots(st: St, m: Rec): { free: BraidSpot[]; anch: BraidSpot[] } {
  const L = m.cum[m.cum.length - 1] as number;
  const free: BraidSpot[] = [],
    anch: BraidSpot[] = [];
  const anchors = crossCount(st) < MAX_CROSS ? anchorsOf(st, m, 16, 16) : [];
  const clear = (s1: number, s2: number, a1: Fork | null, a2: Fork | null): boolean =>
    !m.forks.some((f) => f !== a1 && f !== a2 && f.s > s1 - FORK_APART - 0.01 && f.s < s2 + FORK_APART + 0.01);
  for (let i1 = 0; i1 < m.line.length; i1 += 2) {
    const s1 = m.cum[i1] as number;
    if (s1 < 14) continue;
    for (let i2 = i1 + 2; i2 < m.line.length; i2 += 2) {
      const s2 = m.cum[i2] as number;
      if (s2 - s1 < 25) continue;
      if (s2 - s1 > 60 || s2 > L - 14) break;
      if (!clear(s1, s2, null, null)) continue;
      free.push({ i1, i2, side: -1, a1: null, a2: null }, { i1, i2, side: 1, a1: null, a2: null });
    }
  }
  for (const f of anchors) {
    const side = -(f.sides[0] as number);
    for (let i2 = f.vi + 2; i2 < m.line.length; i2++) {
      const s2 = m.cum[i2] as number;
      if (s2 - f.s < 25) continue;
      if (s2 - f.s > 60 || s2 > L - 14) break;
      if (clear(f.s, s2, f, null)) anch.push({ i1: f.vi, i2, side, a1: f, a2: null });
    }
    for (let i1 = f.vi - 2; i1 >= 0; i1--) {
      const s1 = m.cum[i1] as number;
      if (f.s - s1 < 25) continue;
      if (f.s - s1 > 60 || s1 < 14) break;
      if (clear(s1, f.s, null, f)) anch.push({ i1, i2: f.vi, side, a1: null, a2: f });
    }
  }
  return { free, anch };
}

// A braid by search: from the port at vertex i1 on one side of a main to the port at i2 on the same side.
function braidVia(st: St, m: Rec, i1: number, i2: number, side: number): Point[] | null {
  const F = syncField(st);
  const mask = openMask(F, BRAID_M, -1, -1);
  const s1 = portSquares(mask, m, i1, side, BRAID_OUT),
    s2 = portSquares(mask, m, i2, side, BRAID_OUT);
  if (s1.length === 0 || s2.length === 0) return null;
  const res = search(mask, st.wc as Float32Array, s1.map((q) => ({ k: q.k, off: q.off, id: 0 })), s2.map((q) => ({ k: q.k, off: q.off, id: 0 })), () => true);
  if (!res) return null;
  const line = smooth([copy(m.line[i1] as Point), ...cellsLine(res.cells), copy(m.line[i2] as Point)]);
  return lengthOf(line) > 130 ? null : line;
}

export function loopsOf(net: { paths: Path[]; junctions: Junction[] }): number {
  let gl = 0;
  for (const j of net.junctions) if (j.kind === "glade") gl++;
  return net.paths.length - (net.junctions.length - Math.max(0, gl - 1)) + 1;
}

function assemble(
  st: St,
  glade: number,
  mouths: number[],
  roadMouth: number,
): Network {
  const paths: Path[] = [];
  const push = (kind: PathKind, theme: PathTheme, site: number, line: Point[], from: number, to: number): void => {
    paths.push({ id: paths.length, kind, theme, site, line, from, to, length: lengthOf(line) });
  };
  // every path is split at the forks of the paths that others leave it at
  for (const r of st.recs) {
    const fk = r.forks.slice().sort((a, b) => a.s - b.s);
    let from = r.from,
      vi0 = 0;
    for (const f of fk) {
      push(r.kind, r.theme, r.site, r.line.slice(vi0, f.vi + 1).map(copy), from, f.j);
      from = f.j;
      vi0 = f.vi;
    }
    push(r.kind, r.theme, r.site, r.line.slice(vi0).map(copy), from, r.to);
  }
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
