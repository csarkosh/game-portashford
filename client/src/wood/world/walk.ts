import type { Point, Solid } from "../region.js";
import { cellCentre } from "./place.js";
import { plinths } from "./church.js";
import { GATE_HALF } from "./geom.js";
import { dist } from "./rand.js";
import { groundAt, groundDepth, groundPull, groundReach, makeGround } from "./ground.js";
import type { Ground } from "./ground.js";
import type { Area, World } from "./types.js";

// Which doors stand open, as two bit sets.
//  - gates: bit k is the k-th entry of the barred site's `layout.locked` (0 or 2 entries); set when that lock is open.
//  - done: bit i is the site `area.index` i; set when that site is mended, which opens its shortcut gateway.
export type Doors = { gates: number; done: number };

export { GATE_HALF };
// Radius of a telephone pole as a solid.
export const POLE_R = 0.15;
// How far every leg of a route keeps from every wall, tree and pole.
export const ROUTE_R = 0.35;

const EPS = 1e-9;
const GRID = 8;
const JOIN = 16;
// The clearance a point boxed in by trunks still keeps on its way out: the body's radius and a hair.
const BODY = 0.290001;
const DU = [0, 1, 0, -1];
const DV = [1, 0, -1, 0];

// A wall piece. kind 0 is always solid; 1 is a locked gateway (solid until its bit in doors.gates is set);
// 2 is a shortcut gateway (solid until its area's bit in doors.done is set).
type Seg = {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  nx: number;
  nz: number;
  len2: number;
  minx: number;
  maxx: number;
  minz: number;
  maxz: number;
  kind: 0 | 1 | 2;
  bit: number;
};
// A gap in an edge's wall. kind 0 entrance (always passable), 1 locked, 2 shortcut.
type Gateway = { x: number; z: number; kind: 0 | 1 | 2; bit: number };
// The two posts at the ends of a church gate's opening.
type Gap = {
  x: number;
  z: number;
  half: number;
  e1x: number;
  e1z: number;
  e2x: number;
  e2z: number;
};
type Graph = {
  nodes: Point[];
  gate: number[]; // gateway index of the node, or -1
  adj: number[][];
};
type Grid = { n: number; org: number; cells: number[][] };
// A cell edge that is open or has a gateway, as the graph needs it: the cell, its side, its neighbour (or -1), the
// gateway (or -1), the edge's midpoint and the unit vector out of the cell across it.
type CellEdge = {
  area: number;
  cell: number;
  side: number;
  nb: number;
  gw: number;
  mx: number;
  mz: number;
  ox: number;
  oz: number;
};
type Cache = {
  grid: Grid;
  maxR: number;
  segs: Seg[];
  gateways: Gateway[];
  gaps: Gap[];
  solids: Solid[];
  ground: Ground;
  edges: CellEdge[];
  graph: Graph | null;
};

// Eight fixed unit directions, from literals.
const SIDE = 0.7071067811865476;
const DIRS8: [number, number][] = [
  [1, 0],
  [SIDE, SIDE],
  [0, 1],
  [-SIDE, SIDE],
  [-1, 0],
  [-SIDE, -SIDE],
  [0, -1],
  [SIDE, -SIDE],
];

const ALL_OPEN: Doors = { gates: 7, done: 7 };
const SHUT: Doors = { gates: 0, done: 0 };
const caches = new WeakMap<World, Cache>();

const passable = (gw: Gateway, doors: Doors) =>
  gw.kind === 0 ||
  (((gw.kind === 1 ? doors.gates : doors.done) >> gw.bit) & 1) === 1;
const active = (s: Seg, doors: Doors) =>
  s.kind === 0 ||
  (((s.kind === 1 ? doors.gates : doors.done) >> s.bit) & 1) === 0;

export function inChurch(world: World, p: Point): boolean {
  return dist(p, world.tower) < world.wall;
}

function cellIndex(area: Area, u: number, v: number): number {
  const cells = area.layout.cells;
  for (let i = 0; i < cells.length; i++) {
    const c = cells[i] as (typeof cells)[number];
    if (c.u === u && c.v === v) return i;
  }
  return -1;
}

export function cellAt(
  world: World,
  p: Point,
): { area: number; cell: number } | null {
  for (let a = 0; a < 3; a++) {
    const area = world.areas[a] as Area;
    const rx = p.x - area.origin.x,
      rz = p.z - area.origin.z;
    const u = (rx * area.right.x + rz * area.right.z) / area.cell,
      v = (rx * area.ahead.x + rz * area.ahead.z) / area.cell;
    const cell = cellIndex(area, Math.floor(u + 0.5), Math.floor(v));
    if (cell >= 0) return { area: a, cell };
  }
  return null;
}

// Where segment ab meets segment cd, as a fraction along ab, or -1. Touching counts as meeting.
function segHit(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  cx: number,
  cz: number,
  dx: number,
  dz: number,
): number {
  const rx = bx - ax,
    rz = bz - az,
    sx = dx - cx,
    sz = dz - cz;
  const rr = rx * rx + rz * rz,
    ss = sx * sx + sz * sz;
  if (rr < 1e-18 || ss < 1e-18) return -1;
  const denom = rx * sz - rz * sx;
  const qx = cx - ax,
    qz = cz - az;
  if (Math.abs(denom) < 1e-12 * Math.sqrt(rr * ss)) {
    if (Math.abs(qx * rz - qz * rx) > 1e-9 * Math.sqrt(rr)) return -1;
    const t0 = (qx * rx + qz * rz) / rr,
      t1 = ((dx - ax) * rx + (dz - az) * rz) / rr;
    const lo = Math.max(0, Math.min(t0, t1)),
      hi = Math.min(1, Math.max(t0, t1));
    return lo <= hi ? lo : -1;
  }
  const t = (qx * sz - qz * sx) / denom,
    u = (qx * rz - qz * rx) / denom;
  const tu = EPS / Math.sqrt(ss);
  return t >= 0 && t <= 1 && u >= -tu && u <= 1 + tu ? t : -1;
}

function inGap(c: Cache, x: number, z: number): boolean {
  for (const g of c.gaps) {
    const dx = x - g.x,
      dz = z - g.z;
    if (dx * dx + dz * dz < g.half * g.half) return true;
  }
  return false;
}

// Where segment ab first meets the solid part of the church wall, as a fraction along ab, or -1.
function ringHit(
  world: World,
  c: Cache,
  ax: number,
  az: number,
  bx: number,
  bz: number,
): number {
  const rx = bx - ax,
    rz = bz - az;
  const fx = ax - world.tower.x,
    fz = az - world.tower.z;
  const A = rx * rx + rz * rz;
  if (A < 1e-18) return -1;
  const B = 2 * (fx * rx + fz * rz),
    C = fx * fx + fz * fz - world.wall * world.wall;
  const disc = B * B - 4 * A * C;
  if (disc < 0) return -1;
  const sq = Math.sqrt(disc);
  const t1 = (-B - sq) / (2 * A),
    t2 = (-B + sq) / (2 * A);
  for (const t of [t1, t2]) {
    if (t < 0 || t > 1) continue;
    if (!inGap(c, ax + rx * t, az + rz * t)) return t;
  }
  return -1;
}

const sq = (v: number) => v * v;
const gridAt = (g: Grid, v: number) =>
  Math.max(0, Math.min(g.n - 1, Math.floor((v - g.org) / GRID)));

function distPtSeg2(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number,
): number {
  const dx = bx - ax,
    dz = bz - az,
    l2 = dx * dx + dz * dz;
  let t = l2 < 1e-18 ? 0 : ((px - ax) * dx + (pz - az) * dz) / l2;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return sq(px - ax - dx * t) + sq(pz - az - dz * t);
}

function segSegDist(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  cx: number,
  cz: number,
  dx: number,
  dz: number,
): number {
  if (segHit(ax, az, bx, bz, cx, cz, dx, dz) >= 0) return 0;
  return Math.sqrt(
    Math.min(
      distPtSeg2(ax, az, cx, cz, dx, dz),
      distPtSeg2(bx, bz, cx, cz, dx, dz),
      distPtSeg2(cx, cz, ax, az, bx, bz),
      distPtSeg2(dx, dz, ax, az, bx, bz),
    ),
  );
}

// The church wall's solid part keeps `clr` from the segment ab: its gate posts exactly, its arc by sampling
// the stretch of the leg that comes within `clr` of the circle (each sample's nearest wall point must lie in a gap).
function ringLegOk(
  world: World,
  c: Cache,
  ax: number,
  az: number,
  bx: number,
  bz: number,
  clr: number,
): boolean {
  for (const g of c.gaps) {
    if (distPtSeg2(g.e1x, g.e1z, ax, az, bx, bz) < clr * clr) return false;
    if (distPtSeg2(g.e2x, g.e2z, ax, az, bx, bz) < clr * clr) return false;
  }
  const W = world.wall;
  const rx = bx - ax,
    rz = bz - az,
    fx = ax - world.tower.x,
    fz = az - world.tower.z;
  const A = rx * rx + rz * rz;
  let t0 = A < 1e-18 ? 0 : -(fx * rx + fz * rz) / A;
  t0 = t0 < 0 ? 0 : t0 > 1 ? 1 : t0;
  const fmin = Math.sqrt(sq(fx + rx * t0) + sq(fz + rz * t0));
  const fmax = Math.sqrt(
    Math.max(fx * fx + fz * fz, sq(fx + rx) + sq(fz + rz)),
  );
  if (fmin >= W + clr || fmax <= W - clr) return true;
  const len = Math.sqrt(A);
  const n = Math.floor(len / 0.05) + 1;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const px = fx + rx * t,
      pz = fz + rz * t;
    const f = Math.sqrt(px * px + pz * pz);
    if (f < 1e-12 || Math.abs(f - W) >= clr) continue;
    if (!inGap(c, world.tower.x + (px / f) * W, world.tower.z + (pz / f) * W))
      return false;
  }
  return true;
}

// Whether the segment ab keeps `clr` from every wall part (kind 0, and the gateway spans that are shut
// under `doors` when `dyn` is set) and from the church wall.
function wallsOk(
  world: World,
  c: Cache,
  doors: Doors,
  dyn: boolean,
  ax: number,
  az: number,
  bx: number,
  bz: number,
  clr: number,
): boolean {
  if (clr <= 0) return true;
  const lox = Math.min(ax, bx) - clr,
    hix = Math.max(ax, bx) + clr,
    loz = Math.min(az, bz) - clr,
    hiz = Math.max(az, bz) + clr;
  for (const s of c.segs) {
    if (s.kind !== 0 && !(dyn && active(s, doors))) continue;
    if (s.maxx < lox || s.minx > hix || s.maxz < loz || s.minz > hiz) continue;
    if (segSegDist(ax, az, bx, bz, s.ax, s.az, s.bx, s.bz) < clr) return false;
  }
  return ringLegOk(world, c, ax, az, bx, bz, clr);
}

// Whether the segment ab keeps `clr` from every tree and pole (its radius too). Offenders go to `hits`.
function solidsOk(
  c: Cache,
  ax: number,
  az: number,
  bx: number,
  bz: number,
  clr: number,
  hits: number[] | null,
): boolean {
  const g = c.grid;
  const reach = clr + c.maxR;
  const x0 = gridAt(g, Math.min(ax, bx) - reach),
    x1 = gridAt(g, Math.max(ax, bx) + reach),
    z0 = gridAt(g, Math.min(az, bz) - reach),
    z1 = gridAt(g, Math.max(az, bz) + reach);
  let ok = true;
  for (let gz = z0; gz <= z1; gz++)
    for (let gx = x0; gx <= x1; gx++) {
      const cell = g.cells[gz * g.n + gx] as number[];
      for (const i of cell) {
        const o = c.solids[i] as Solid;
        const need = o.r + clr;
        if (need <= 0 || distPtSeg2(o.x, o.z, ax, az, bx, bz) >= need * need)
          continue;
        if (!hits) return false;
        ok = false;
        hits.push(i);
      }
    }
  return ok;
}

// How far (x, z) is from the nearest wall part, the church wall, tree or pole (the radius taken off).
function pointClear(
  world: World,
  c: Cache,
  doors: Doors,
  dyn: boolean,
  x: number,
  z: number,
): number {
  let m = Infinity;
  for (const s of c.segs) {
    if (s.kind !== 0 && !(dyn && active(s, doors))) continue;
    const d2 = distPtSeg2(x, z, s.ax, s.az, s.bx, s.bz);
    if (d2 < m * m) m = Math.sqrt(d2);
  }
  const W = world.wall;
  const dx = x - world.tower.x,
    dz = z - world.tower.z;
  const d = Math.sqrt(dx * dx + dz * dz);
  if (d < 1e-12) m = Math.min(m, W);
  else if (
    !inGap(c, world.tower.x + (dx / d) * W, world.tower.z + (dz / d) * W)
  )
    m = Math.min(m, Math.abs(d - W));
  for (const g of c.gaps) {
    m = Math.min(m, dist({ x, z }, { x: g.e1x, z: g.e1z }));
    m = Math.min(m, dist({ x, z }, { x: g.e2x, z: g.e2z }));
  }
  const gr = c.grid;
  const x0 = gridAt(gr, x - 8 - c.maxR),
    x1 = gridAt(gr, x + 8 + c.maxR),
    z0 = gridAt(gr, z - 8 - c.maxR),
    z1 = gridAt(gr, z + 8 + c.maxR);
  for (let gz = z0; gz <= z1; gz++)
    for (let gx = x0; gx <= x1; gx++)
      for (const i of gr.cells[gz * gr.n + gx] as number[]) {
        const o = c.solids[i] as Solid;
        m = Math.min(m, Math.sqrt(sq(x - o.x) + sq(z - o.z)) - o.r);
      }
  return m;
}

// The two posts at the ends of a church gate's opening: where the circle of the wall meets the circle of radius
// `half` about the gate's point. The walk keeps a body off each by its radius; the drawing's pillars stand beside them.
export function gateEndPoints(world: World, g: World["gates"][number]): [Point, Point] {
  const W = world.wall,
    D = dist(g.at, world.tower);
  const ax = (g.at.x - world.tower.x) / D,
    az = (g.at.z - world.tower.z) / D;
  const a = (W * W - g.half * g.half + D * D) / (2 * D);
  const h = Math.sqrt(Math.max(0, W * W - a * a));
  const mx = world.tower.x + ax * a,
    mz = world.tower.z + az * a;
  return [
    { x: mx - az * h, z: mz + ax * h },
    { x: mx + az * h, z: mz - ax * h },
  ];
}

function build(world: World): Cache {
  const segs: Seg[] = [];
  const gateways: Gateway[] = [];
  const addSeg = (
    ax: number,
    az: number,
    bx: number,
    bz: number,
    kind: 0 | 1 | 2,
    bit: number,
  ) => {
    const dx = bx - ax,
      dz = bz - az,
      len2 = dx * dx + dz * dz;
    const len = Math.sqrt(len2);
    segs.push({
      ax,
      az,
      bx,
      bz,
      nx: -dz / len,
      nz: dx / len,
      len2,
      minx: Math.min(ax, bx),
      maxx: Math.max(ax, bx),
      minz: Math.min(az, bz),
      maxz: Math.max(az, bz),
      kind,
      bit,
    });
  };

  const gaps: Gap[] = world.gates.map((g) => {
    const [e1, e2] = gateEndPoints(world, g);
    return {
      x: g.at.x,
      z: g.at.z,
      half: g.half,
      e1x: e1.x,
      e1z: e1.z,
      e2x: e2.x,
      e2z: e2.z,
    };
  });
  const solids: Solid[] = [];
  for (const run of world.poles)
    for (const p of run) solids.push({ x: p.x, z: p.z, r: POLE_R });
  for (const t of world.trees) solids.push(t);
  for (const s of plinths(world)) solids.push(s);

  const org = -(world.radius + 10);
  const gn = Math.floor((2 * (world.radius + 10)) / GRID) + 1;
  const grid: Grid = { n: gn, org, cells: [] };
  for (let i = 0; i < gn * gn; i++) grid.cells.push([]);
  let maxR = 0;
  solids.forEach((o, i) => {
    maxR = Math.max(maxR, o.r);
    (grid.cells[gridAt(grid, o.z) * gn + gridAt(grid, o.x)] as number[]).push(
      i,
    );
  });
  const cellEdges: CellEdge[] = [];
  for (let ai = 0; ai < 3; ai++) {
    const area = world.areas[ai] as Area;
    const dirs = [
      area.ahead,
      area.right,
      { x: -area.ahead.x, z: -area.ahead.z },
      { x: -area.right.x, z: -area.right.z },
    ];
    const cells = area.layout.cells;
    const half = area.cell / 2;
    for (let ci = 0; ci < cells.length; ci++) {
      const c = cells[ci] as (typeof cells)[number];
      const centre = cellCentre(area, ci);
      for (let s = 0; s < 4; s++) {
        const nb = cellIndex(
          area,
          c.u + (DU[s] as number),
          c.v + (DV[s] as number),
        );
        if (nb >= 0 && nb < ci) continue;
        const kind = c.edges[s as 0 | 1 | 2 | 3];
        const d = dirs[s] as Point,
          t = (s & 1) === 0 ? area.right : area.ahead;
        const mx = centre.x + d.x * half,
          mz = centre.z + d.z * half;
        const x1 = mx - t.x * half,
          z1 = mz - t.z * half,
          x2 = mx + t.x * half,
          z2 = mz + t.z * half;
        if (kind === "open" && nb >= 0) {
          cellEdges.push({
            area: ai,
            cell: ci,
            side: s,
            nb,
            gw: -1,
            mx,
            mz,
            ox: d.x,
            oz: d.z,
          });
          continue;
        }
        if (kind === "wall" || kind === "open") {
          addSeg(x1, z1, x2, z2, 0, 0);
          continue;
        }
        let gk: 0 | 1 | 2 = 0,
          bit = 0;
        if (kind === "locked") {
          gk = 1;
          const locked = area.layout.locked;
          for (let k = 0; k < locked.length; k++) {
            const l = locked[k] as (typeof locked)[number];
            if (
              (l.cell === ci && l.side === s) ||
              (nb >= 0 && l.cell === nb && l.side === (s + 2) % 4)
            )
              bit = k;
          }
        } else if (kind === "shortcut") {
          gk = 2;
          bit = area.index;
        }
        const g0x = mx - t.x * GATE_HALF,
          g0z = mz - t.z * GATE_HALF,
          g1x = mx + t.x * GATE_HALF,
          g1z = mz + t.z * GATE_HALF;
        addSeg(x1, z1, g0x, g0z, 0, 0);
        addSeg(g1x, g1z, x2, z2, 0, 0);
        if (gk !== 0) addSeg(g0x, g0z, g1x, g1z, gk, bit);
        gateways.push({ x: mx, z: mz, kind: gk, bit });
        cellEdges.push({
          area: ai,
          cell: ci,
          side: s,
          nb,
          gw: gateways.length - 1,
          mx,
          mz,
          ox: d.x,
          oz: d.z,
        });
      }
    }
  }

  return {
    grid,
    maxR,
    segs,
    gateways,
    gaps,
    solids,
    ground: makeGround(world),
    edges: cellEdges,
    graph: null,
  };
}

// How many vertices ahead along a path a node is also joined to (the legs cut the bends where the corridor allows).
const SKIP = 4;

// The graph a route is found over, made on first use: the church, the paths (every vertex of every centre line),
// each junction's nodes joined to each other, the glade, and each area's cells and gateways. Every leg of it keeps
// ROUTE_R from every solid wall part, the church wall, tree and pole, and stays on the ground for ROUTE_R.
function graphOf(world: World, c: Cache): Graph {
  if (c.graph) return c.graph;
  const { gateways } = c;
  const nodes: Point[] = [];
  const gate: number[] = [];
  const adj: number[][] = [];
  const addNode = (x: number, z: number, gw = -1): number => {
    nodes.push({ x, z });
    gate.push(gw);
    adj.push([]);
    return nodes.length - 1;
  };
  const graph: Graph = { nodes, gate, adj };
  const zoneOf = (x: number, z: number): number => {
    if (dist({ x, z }, world.tower) < world.wall) return -2;
    const at = cellAt(world, { x, z });
    return at ? at.area * 100 + at.cell : -1;
  };
  const freeAt0 = (x: number, z: number) =>
    pointClear(world, c, ALL_OPEN, false, x, z) >= ROUTE_R &&
    groundDepth(c.ground, world, x, z) >= ROUTE_R;
  // A node too near a tree or pole is moved aside, by a fixed offset, to the nearest spot that is clear.
  const settle = (
    x: number,
    z: number,
    ok: (zone: number) => boolean,
  ): Point => {
    if (freeAt0(x, z)) return { x, z };
    for (const rad of [0.5, 1, 1.5, 2, 3])
      for (const d of DIRS8) {
        const qx = x + (d[0] as number) * rad,
          qz = z + (d[1] as number) * rad;
        if (freeAt0(qx, qz) && ok(zoneOf(qx, qz))) return { x: qx, z: qz };
      }
    return { x, z };
  };
  const raw: Point[] = [];
  const rawNode = (
    p: Point,
    ok: ((zone: number) => boolean) | null,
  ): number => {
    for (let i = 0; i < raw.length; i++) {
      const q = raw[i] as Point;
      if (
        gate[i] === -1 &&
        Math.abs(q.x - p.x) < 1e-6 &&
        Math.abs(q.z - p.z) < 1e-6
      )
        return i;
    }
    const at = ok ? settle(p.x, p.z, ok) : p;
    const n = addNode(at.x, at.z);
    raw[n] = p;
    return n;
  };
  const addAt = (p: Point): number => {
    const n = addNode(p.x, p.z);
    raw[n] = p;
    return n;
  };
  const hitList: number[] = [];
  // The doors that open just the gateway a node stands in (none for a node that is not one).
  const opening = (n: number): Doors => {
    const g = gate[n] as number;
    if (g < 0) return SHUT;
    const gw = gateways[g] as Gateway;
    if (gw.kind === 1) return { gates: 1 << gw.bit, done: 0 };
    if (gw.kind === 2) return { gates: 0, done: 1 << gw.bit };
    return SHUT;
  };
  const link = (a: number, b: number, record = false) => {
    if (a === b) return;
    const pa = nodes[a] as Point,
      pb = nodes[b] as Point;
    if ((adj[a] as number[]).indexOf(b) >= 0) return;
    // A leg passes only through the gateways it ends at: every other span counts as a wall for it.
    const oa = opening(a),
      ob = opening(b);
    const doors: Doors = { gates: oa.gates | ob.gates, done: oa.done | ob.done };
    if (blockedBy(world, c, doors, pa, pb)) return;
    if (!wallsOk(world, c, doors, true, pa.x, pa.z, pb.x, pb.z, ROUTE_R))
      return;
    const hits: number[] = [];
    if (!solidsOk(c, pa.x, pa.z, pb.x, pb.z, ROUTE_R, record ? hits : null)) {
      for (const h of hits) if (hitList.indexOf(h) < 0) hitList.push(h);
      return;
    }
    if (groundReach(c.ground, world, pa.x, pa.z, pb.x, pb.z, ROUTE_R, null) < 1)
      return;
    (adj[a] as number[]).push(b);
    (adj[b] as number[]).push(a);
  };
  const hubs: number[] = [];
  // Nodes on open ground outside the church and the cells, which a junction joins to each other.
  const open: number[] = [];
  const isOpen: boolean[] = [];
  const noteOpen = (n: number) => {
    if (!isOpen[n]) {
      isOpen[n] = true;
      open.push(n);
    }
  };

  // The church: tower, a node a metre inside each gate, the gate, a node a metre outside, so that a leg
  // crosses the wall square to it between the posts.
  const tower = addAt(world.tower);
  world.gates.forEach((g) => {
    const D = dist(g.at, world.tower);
    const ux = (g.at.x - world.tower.x) / D,
      uz = (g.at.z - world.tower.z) / D;
    const inner = addAt({ x: g.at.x - ux, z: g.at.z - uz });
    const at = rawNode(g.at, null);
    const outer = rawNode(
      { x: g.at.x + ux, z: g.at.z + uz },
      (zn) => zn === -1,
    );
    link(tower, inner, true);
    link(inner, at);
    link(at, outer);
    hubs.push(outer);
    noteOpen(outer);
  });
  const origins = world.areas.map((a) => rawNode(a.origin, null));
  for (const n of origins) noteOpen(n);

  // The paths: every vertex of every centre line, each joined to the next few along it.
  for (const path of world.paths) {
    const ids: number[] = [];
    for (const p of path.line) {
      const zone = zoneOf(p.x, p.z);
      const n = rawNode(p, (zn) => zn === zone);
      ids.push(n);
      noteOpen(n);
    }
    for (let i = 0; i < ids.length; i++)
      for (let k = 1; k <= SKIP && i + k < ids.length; k++)
        link(ids[i] as number, ids[i + k] as number, k === 1);
  }

  // Each area's cells and gateways.
  const centres: number[][] = [];
  for (let ai = 0; ai < 3; ai++) {
    const area = world.areas[ai] as Area;
    const list: number[] = [];
    for (let ci = 0; ci < area.layout.cells.length; ci++) {
      const cc = cellCentre(area, ci);
      const zone = ai * 100 + ci;
      const at = settle(cc.x, cc.z, (zn) => zn === zone);
      const n = addNode(at.x, at.z);
      raw[n] = cc;
      list.push(n);
    }
    centres.push(list);
  }
  for (const e of c.edges) {
    const mine = (centres[e.area] as number[])[e.cell] as number;
    const other =
      e.nb >= 0 ? ((centres[e.area] as number[])[e.nb] as number) : -1;
    if (e.gw < 0) {
      const at = settle(
        e.mx,
        e.mz,
        (zn) => zn >= 0 && Math.floor(zn / 100) === e.area,
      );
      const m = addNode(at.x, at.z);
      raw[m] = { x: e.mx, z: e.mz };
      link(mine, m, true);
      link(m, other, true);
      continue;
    }
    const g = addNode(e.mx, e.mz, e.gw);
    raw[g] = { x: e.mx, z: e.mz };
    link(mine, g, true);
    if (other >= 0) link(g, other, true);
    if (e.nb < 0) {
      // The way out of the area's wall: a node a metre outside, square to the gateway. Where no corridor
      // leaves it the node is in the thicket and nothing joins it, so the gateway is a dead end.
      const q = rawNode({ x: e.mx + e.ox, z: e.mz + e.oz }, (zn) => zn === -1);
      link(g, q);
      const gw = gateways[e.gw] as Gateway;
      if (gw.kind <= 1) link(q, origins[e.area] as number);
      noteOpen(q);
    }
  }

  // Each junction is open ground: the nodes in it see each other.
  for (const j of world.junctions) {
    noteOpen(rawNode(j.at, null));
    const here: number[] = [];
    for (const n of open)
      if (dist(nodes[n] as Point, j.at) <= j.r + 1e-6) here.push(n);
    for (let a = 0; a < here.length; a++)
      for (let b = a + 1; b < here.length; b++)
        link(here[a] as number, here[b] as number);
    if (j.kind === "glade") hubs.push(rawNode(j.at, null));
  }

  // The glade: the hubs (outside each church gate and at each corridor's mouth) see each other and the
  // corridors near them; and a lattice, so that a point anywhere in it has something near to join.
  for (let i = 0; i < hubs.length; i++) {
    const a = hubs[i] as number;
    for (let j = i + 1; j < hubs.length; j++) link(a, hubs[j] as number, true);
    for (const n of open)
      if (dist(nodes[a] as Point, nodes[n] as Point) <= JOIN) link(a, n);
  }
  const STEP = 5;
  const half = Math.floor(world.glade / STEP) + 1;
  const side = 2 * half + 1;
  const latAt: number[] = [];
  for (let iz = -half; iz <= half; iz++)
    for (let ix = -half; ix <= half; ix++) {
      const x = world.tower.x + ix * STEP,
        z = world.tower.z + iz * STEP;
      let id = -1;
      if (
        sq(x - world.tower.x) + sq(z - world.tower.z) <
          sq(world.glade - ROUTE_R) &&
        zoneOf(x, z) === -1 &&
        freeAt0(x, z)
      )
        id = addAt({ x, z });
      latAt.push(id);
    }
  for (let iz = 0; iz < side; iz++)
    for (let ix = 0; ix < side; ix++) {
      const a = latAt[iz * side + ix] as number;
      if (a < 0) continue;
      for (const [dx, dz] of [
        [1, 0],
        [0, 1],
        [1, 1],
        [1, -1],
      ] as [number, number][]) {
        const jx = ix + dx,
          jz = iz + dz;
        if (jx >= side || jz < 0 || jz >= side) continue;
        const b = latAt[jz * side + jx] as number;
        if (b >= 0) link(a, b);
      }
      const p = nodes[a] as Point;
      for (const n of open) if (dist(p, nodes[n] as Point) < 9) link(a, n);
      for (const n of hubs) if (dist(p, nodes[n] as Point) < 9) link(a, n);
    }

  // A tree or pole that sat on a leg of the church, the corridors or the rooms gets a ring of nodes round it.
  for (const si of hitList) {
    const o = c.solids[si] as Solid;
    const rho = (o.r + ROUTE_R) / 0.9238795325112867 + 0.05;
    const ids: number[] = [];
    for (const d of DIRS8) {
      const x = o.x + (d[0] as number) * rho,
        z = o.z + (d[1] as number) * rho;
      ids.push(freeAt0(x, z) ? addAt({ x, z }) : -1);
    }
    for (let k = 0; k < 8; k++) {
      const a = ids[k] as number,
        b = ids[(k + 1) % 8] as number;
      if (a >= 0 && b >= 0) link(a, b);
    }
    for (const a of ids) {
      if (a < 0) continue;
      const p = nodes[a] as Point;
      for (let n = 0; n < nodes.length; n++) {
        if (ids.indexOf(n) >= 0 || dist(p, nodes[n] as Point) > 25) continue;
        link(a, n);
      }
    }
  }
  c.graph = graph;
  return graph;
}

// The wall pieces of the areas' cells as the walk holds them (read only): a test reads the rules' own segments through this.
export function wallSegments(world: World): readonly Readonly<Seg>[] {
  return cacheOf(world).segs;
}

function cacheOf(world: World): Cache {
  let c = caches.get(world);
  if (!c) {
    c = build(world);
    caches.set(world, c);
  }
  return c;
}

function blockedBy(
  world: World,
  c: Cache,
  doors: Doors,
  a: Point,
  b: Point,
): boolean {
  if (ringHit(world, c, a.x, a.z, b.x, b.z) >= 0) return true;
  for (const s of c.segs) {
    if (!active(s, doors)) continue;
    if (segHit(a.x, a.z, b.x, b.z, s.ax, s.az, s.bx, s.bz) >= 0) return true;
  }
  return false;
}

export function blocked(
  world: World,
  doors: Doors,
  a: Point,
  b: Point,
): boolean {
  return blockedBy(world, cacheOf(world), doors, a, b);
}

// Pushes q out of everything within r of it (when push is set) and says whether anything was too close.
function clearance(
  world: World,
  c: Cache,
  doors: Doors,
  q: Point,
  prev: Point,
  r: number,
  push: boolean,
): boolean {
  let bad = false;
  const lim = r - EPS;
  const lim2 = lim * lim;
  for (const s of c.segs) {
    if (!active(s, doors)) continue;
    const dx = s.bx - s.ax,
      dz = s.bz - s.az;
    let t = ((q.x - s.ax) * dx + (q.z - s.az) * dz) / s.len2;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const px = s.ax + dx * t,
      pz = s.az + dz * t;
    const ex = q.x - px,
      ez = q.z - pz;
    const d2 = ex * ex + ez * ez;
    if (d2 >= lim2) continue;
    bad = true;
    if (!push) return true;
    const d = Math.sqrt(d2);
    let ux: number, uz: number;
    if (d > 1e-12) {
      ux = ex / d;
      uz = ez / d;
    } else {
      const side = (prev.x - s.ax) * s.nx + (prev.z - s.az) * s.nz < 0 ? -1 : 1;
      ux = s.nx * side;
      uz = s.nz * side;
    }
    q.x = px + ux * r;
    q.z = pz + uz * r;
  }
  // The church wall.
  {
    const W = world.wall;
    const dx = q.x - world.tower.x,
      dz = q.z - world.tower.z;
    const d = Math.sqrt(dx * dx + dz * dz);
    const onCircle =
      d > 1e-12 &&
      !inGap(c, world.tower.x + (dx / d) * W, world.tower.z + (dz / d) * W);
    if (onCircle) {
      if (Math.abs(d - W) < lim) {
        bad = true;
        if (!push) return true;
        const pd = dist(prev, world.tower);
        const inside = Math.abs(d - W) < 1e-12 ? pd < W : d < W;
        const target = inside ? W - r : W + r;
        q.x = world.tower.x + (dx / d) * target;
        q.z = world.tower.z + (dz / d) * target;
      }
    } else {
      for (const g of c.gaps) {
        for (let k = 0; k < 2; k++) {
          const ex = k === 0 ? g.e1x : g.e2x,
            ez = k === 0 ? g.e1z : g.e2z;
          const vx = q.x - ex,
            vz = q.z - ez;
          const v2 = vx * vx + vz * vz;
          if (v2 >= lim2) continue;
          bad = true;
          if (!push) return true;
          const v = Math.sqrt(v2);
          const ux = v > 1e-12 ? vx / v : 1,
            uz = v > 1e-12 ? vz / v : 0;
          q.x = ex + ux * r;
          q.z = ez + uz * r;
        }
      }
    }
  }
  const gr = c.grid;
  const reach = c.maxR + 2 * r + 1;
  const gx0 = gridAt(gr, q.x - reach),
    gx1 = gridAt(gr, q.x + reach),
    gz0 = gridAt(gr, q.z - reach),
    gz1 = gridAt(gr, q.z + reach);
  for (let gz = gz0; gz <= gz1; gz++)
    for (let gx = gx0; gx <= gx1; gx++)
      for (const si of gr.cells[gz * gr.n + gx] as number[]) {
        const o = c.solids[si] as Solid;
        const vx = q.x - o.x,
          vz = q.z - o.z;
        const need = o.r + r - EPS;
        const v2 = vx * vx + vz * vz;
        if (v2 >= need * need) continue;
        bad = true;
        if (!push) return true;
        const v = Math.sqrt(v2);
        let ux = 1,
          uz = 0;
        if (v > 1e-12) {
          ux = vx / v;
          uz = vz / v;
        } else {
          const pv = dist(prev, o);
          if (pv > 1e-12) {
            ux = (prev.x - o.x) / pv;
            uz = (prev.z - o.z) / pv;
          }
        }
        q.x = o.x + ux * (o.r + r);
        q.z = o.z + uz * (o.r + r);
      }
  {
    const dx = q.x - world.tower.x,
      dz = q.z - world.tower.z;
    const d = Math.sqrt(dx * dx + dz * dz);
    const max = world.radius - r;
    if (d > max + EPS) {
      bad = true;
      if (!push) return true;
      q.x = world.tower.x + (dx / d) * max;
      q.z = world.tower.z + (dz / d) * max;
    }
  }
  return bad;
}

// The nearest wall the step prev to q goes through, and the fix that puts q back on prev's side at distance r.
// Returns true when it moved q.
function crossFix(
  world: World,
  c: Cache,
  doors: Doors,
  q: Point,
  prev: Point,
  r: number,
): boolean {
  let best = Infinity;
  let seg: Seg | null = null;
  for (const s of c.segs) {
    if (!active(s, doors)) continue;
    const t = segHit(prev.x, prev.z, q.x, q.z, s.ax, s.az, s.bx, s.bz);
    if (t >= 0 && t < best) {
      best = t;
      seg = s;
    }
  }
  const rt = ringHit(world, c, prev.x, prev.z, q.x, q.z);
  if (rt >= 0 && rt < best) {
    const pd = dist(prev, world.tower);
    const inside = pd < world.wall;
    const dx = q.x - world.tower.x,
      dz = q.z - world.tower.z;
    const d = Math.sqrt(dx * dx + dz * dz);
    let ux: number, uz: number;
    if (d > 1e-12) {
      ux = dx / d;
      uz = dz / d;
    } else {
      ux = (prev.x - world.tower.x) / pd;
      uz = (prev.z - world.tower.z) / pd;
    }
    const target = inside ? world.wall - r : world.wall + r;
    q.x = world.tower.x + ux * target;
    q.z = world.tower.z + uz * target;
    return true;
  }
  if (!seg) return false;
  const side =
    (prev.x - seg.ax) * seg.nx + (prev.z - seg.az) * seg.nz < 0 ? -1 : 1;
  const sd = ((q.x - seg.ax) * seg.nx + (q.z - seg.az) * seg.nz) * side;
  const lift = r - sd;
  q.x += seg.nx * side * lift;
  q.z += seg.nz * side * lift;
  return true;
}

function freeAt(
  world: World,
  c: Cache,
  doors: Doors,
  q: Point,
  prev: Point,
  r: number,
): boolean {
  if (ringHit(world, c, prev.x, prev.z, q.x, q.z) >= 0) return false;
  for (const s of c.segs) {
    if (!active(s, doors)) continue;
    if (segHit(prev.x, prev.z, q.x, q.z, s.ax, s.az, s.bx, s.bz) >= 0)
      return false;
  }
  return (
    groundAt(c.ground, world, q.x, q.z, r) &&
    !clearance(world, c, doors, q, prev, r, false)
  );
}

// Whether p is on walkable ground for a body of radius r: the churchyard, the glade, a corridor, a junction or an
// area's cell, the glade, corridors and junctions shrunk by r (walls, gateways, trees and poles are not looked at).
export function onGround(world: World, p: Point, r = 0): boolean {
  return groundAt(cacheOf(world).ground, world, p.x, p.z, r);
}

// Where a body of radius r that stands at `previous` is put when it asks for p: p when that is free; else the
// nearest free point (pushed out of walls, shut gateways, trees and poles, and held on the ground), never beyond
// a stretch of the straight step that leaves the ground, and `previous` when nothing else fits. A body that is off
// the ground (in the thicket) may step onto it by at most a metre.
export function constrain(
  world: World,
  doors: Doors,
  p: Point,
  previous: Point,
  r: number,
): Point {
  const c = cacheOf(world);
  if (!Number.isFinite(p.x) || !Number.isFinite(p.z))
    return { x: previous.x, z: previous.z };
  const hit: number[] = [];
  let reach = groundReach(
    c.ground,
    world,
    previous.x,
    previous.z,
    p.x,
    p.z,
    r,
    hit,
  );
  if (reach < 0) {
    if (
      dist(p, previous) > 1 ||
      !groundAt(c.ground, world, p.x, p.z, r)
    )
      return { x: previous.x, z: previous.z };
    reach = 1;
    hit.length = 0;
    groundReach(c.ground, world, p.x, p.z, p.x, p.z, r, hit);
  }
  if (reach >= 1 && freeAt(world, c, doors, p, previous, r))
    return { x: p.x, z: p.z };
  const q = { x: p.x, z: p.z };
  for (let i = 0; i < 24; i++) {
    const pulled = groundPull(c.ground, world, q, r, hit);
    if (crossFix(world, c, doors, q, previous, r)) continue;
    const pushed = clearance(world, c, doors, q, previous, r, true);
    if (!pulled && !pushed) break;
  }
  if (
    Number.isFinite(q.x) &&
    Number.isFinite(q.z) &&
    !groundPull(c.ground, world, q, r, hit) &&
    freeAt(world, c, doors, q, previous, r)
  )
    return q;
  // The pushes did not settle: back off along the step to the furthest point that is free.
  let lo = 0,
    hi = Math.min(1, reach);
  const t = { x: 0, z: 0 };
  for (let i = 0; i < 32; i++) {
    const mid = (lo + hi) / 2;
    t.x = previous.x + (p.x - previous.x) * mid;
    t.z = previous.z + (p.z - previous.z) * mid;
    if (freeAt(world, c, doors, t, previous, r)) lo = mid;
    else hi = mid;
  }
  return {
    x: previous.x + (p.x - previous.x) * lo,
    z: previous.z + (p.z - previous.z) * lo,
  };
}

// The direction a point is pressed away from by the walls, trunks and poles near it (unit), or null.
function awayFrom(
  world: World,
  c: Cache,
  doors: Doors,
  x: number,
  z: number,
): [number, number] | null {
  let vx = 0,
    vz = 0;
  const near = ROUTE_R + 0.7;
  const add = (qx: number, qz: number, gap: number) => {
    const d = Math.sqrt(sq(x - qx) + sq(z - qz));
    if (d < 1e-9 || gap >= near) return;
    vx += ((x - qx) / d) * (near - gap);
    vz += ((z - qz) / d) * (near - gap);
  };
  for (const s of c.segs) {
    if (s.kind !== 0 && !active(s, doors)) continue;
    const dx = s.bx - s.ax,
      dz = s.bz - s.az;
    let t = ((x - s.ax) * dx + (z - s.az) * dz) / s.len2;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const qx = s.ax + dx * t,
      qz = s.az + dz * t;
    add(qx, qz, Math.sqrt(sq(x - qx) + sq(z - qz)));
  }
  const W = world.wall;
  const tx = x - world.tower.x,
    tz = z - world.tower.z;
  const td = Math.sqrt(tx * tx + tz * tz);
  if (td > 1e-9) {
    const qx = world.tower.x + (tx / td) * W,
      qz = world.tower.z + (tz / td) * W;
    if (!inGap(c, qx, qz)) add(qx, qz, Math.abs(td - W));
  }
  const gr = c.grid;
  const x0 = gridAt(gr, x - 3),
    x1 = gridAt(gr, x + 3),
    z0 = gridAt(gr, z - 3),
    z1 = gridAt(gr, z + 3);
  for (let gz = z0; gz <= z1; gz++)
    for (let gx = x0; gx <= x1; gx++)
      for (const i of gr.cells[gz * gr.n + gx] as number[]) {
        const o = c.solids[i] as Solid;
        add(o.x, o.z, Math.sqrt(sq(x - o.x) + sq(z - o.z)) - o.r);
      }
  const m = Math.sqrt(vx * vx + vz * vz);
  return m < 1e-9 ? null : [vx / m, vz / m];
}

// A route is the shortest way over a graph of the paths (every vertex of every centre line, joined along it and
// across each junction), the church gates, the glade (a lattice, and straight legs between its hubs) and each area's
// cells and gateways, and it is something a body can walk.
//
// What it returns: the waypoints leave out `from` and end at `to`, or are [].
//  - []: a sealed site under the given doors (no way through the shut gateways), or an end point off the ground at
//    radius 0 (so also from == to in the thicket).
//  - [to]: a direct leg, including from == to on the ground and any `to` within 0.01 m of `from`.
//  - Never begins where the body stands.
// What every leg keeps: shut gateway spans are walls for every leg, and a leg crosses an open gateway only through the
// gateway's own node. Every leg keeps ROUTE_R from walls, shut spans, the church wall's solid part, and every tree, post
// and pole (their radii added), measured from the leg as a segment, and stays on the ground shrunk by the shallower of
// its two ends' depth, at most ROUTE_R. So a walker of radius 0.29 that heads for each waypoint in turn in straight
// steps reaches the end.
// A pressing end point (one whose clearance is below ROUTE_R, less 1e-6) relaxes its leg: the whole leg keeps the
// smaller of the two ends' own clearances, and everything farther than TAIL (1.5 m) from a pressing end keeps ROUTE_R.
// An end point closer than that to a wall or a trunk, or that sees no node at that clearance, first steps off: straight
// away from what presses on it, by the least that gives ROUTE_R (at most 1 m), and that point is the route's first
// waypoint (or the last before `to`), from where it joins the graph at full clearance.
// A stretch led out of a trunk pocket by `escape` keeps BODY (0.290001 m) from everything and ignores the ground.
// Between any two free points (on the ground, and those `constrain` returns unchanged) that walls, shut gateways and
// the thicket do not separate, a route exists.
// An end point inside a solid (a pole on a cell centre) is not a free point: the route still ends at `to`, and the
// last leg is the caller's problem.
// The route is pulled taut at both ends (a leading waypoint a body can walk past is dropped), so a body at a church
// gate is never sent out through it only to come back in. Opening a door is not guaranteed to shorten a route.
// `blocked` is weaker: a zero-width segment against walls, shut gateways and the church wall, with trees and poles
// ignored.
export function route(
  world: World,
  doors: Doors,
  from: Point,
  to: Point,
): Point[] {
  const c = cacheOf(world);
  const { nodes, gate, adj } = graphOf(world, c);
  const n = nodes.length;
  const on = (i: number) => {
    const g = gate[i] as number;
    return g < 0 || passable(c.gateways[g] as Gateway, doors);
  };
  const own = (p: Point) =>
    Math.min(ROUTE_R, pointClear(world, c, doors, true, p.x, p.z) - 1e-6);
  const cf = own(from),
    ct = own(to);
  // How far in from the edge of the ground a point stands, up to ROUTE_R (less 1e-6). A leg stays on the ground shrunk
  // by the shallower of its two ends' depth.
  const deep = (p: Point) =>
    Math.min(ROUTE_R, groundDepth(c.ground, world, p.x, p.z) - 1e-6);
  const leg = (
    a: Point,
    b: Point,
    clr: number,
    gr = Math.max(0, Math.min(deep(a), deep(b))),
  ) =>
    !blockedBy(world, c, doors, a, b) &&
    wallsOk(world, c, doors, true, a.x, a.z, b.x, b.z, clr) &&
    solidsOk(c, a.x, a.z, b.x, b.z, clr, null) &&
    groundReach(c.ground, world, a.x, a.z, b.x, b.z, gr, null) >= 1;
  // A leg between two points whose own clearances are ca and cb. The whole leg is first tested at the smaller of the two;
  // then, where an end point presses on a wall or sits in a solid, everything farther than TAIL metres from that end is
  // tested again at ROUTE_R.
  const TAIL = 1.5;
  const leg2 = (a: Point, b: Point, ca: number, cb: number): boolean => {
    if (!leg(a, b, Math.min(ca, cb))) return false;
    if (ca >= ROUTE_R && cb >= ROUTE_R) return true;
    const len = dist(a, b);
    if (len < 1e-9) return true;
    const ta = ca < ROUTE_R ? Math.min(TAIL, len) / len : 0,
      tb = cb < ROUTE_R ? Math.min(TAIL, len) / len : 0;
    if (ta + tb >= 1) return true;
    const m1 = { x: a.x + (b.x - a.x) * ta, z: a.z + (b.z - a.z) * ta },
      m2 = { x: b.x + (a.x - b.x) * tb, z: b.z + (a.z - b.z) * tb };
    return leg(m1, m2, ROUTE_R);
  };
  if (leg2(from, to, cf, ct)) return [{ x: to.x, z: to.z }];
  // Every node within reach that a point can walk to, so that a door that opens adds ways (a route is not guaranteed shorter once pulled taut).
  const joinsOf = (e: Point, clr: number): number[] => {
    const out: number[] = [];
    for (let i = 0; i < n; i++) {
      const p = nodes[i] as Point;
      if (Math.abs(p.x - e.x) > JOIN || Math.abs(p.z - e.z) > JOIN || !on(i))
        continue;
      if (dist(p, e) <= JOIN && leg2(e, p, clr, ROUTE_R)) out.push(i);
    }
    return out;
  };
  // A point that sees no node, and presses on a wall or a trunk or sits in a pocket, steps off: away from
  // what presses on it (then in eight fixed directions), by the least that gives ROUTE_R, up to 1 m.
  const stepOff = (e: Point, clr: number) => {
    const away = awayFrom(world, c, doors, e.x, e.z);
    const dirs: [number, number][] = away ? [away] : [];
    for (const d of DIRS8) dirs.push(d);
    for (const d of dirs)
      for (let k = 1; k <= 8; k++) {
        const q = { x: e.x + d[0] * k * 0.125, z: e.z + d[1] * k * 0.125 };
        if (
          pointClear(world, c, doors, true, q.x, q.z) < ROUTE_R ||
          groundDepth(c.ground, world, q.x, q.z) < ROUTE_R
        )
          continue;
        if (!leg(e, q, clr)) continue;
        const js = joinsOf(q, ROUTE_R);
        if (js.length > 0) return { chain: [q], js };
      }
    return null;
  };
  // A point boxed in by trunks, with no room for ROUTE_R, finds its own way out: a search over a 0.1 m grid
  // of the ground a body of 0.29 m can stand on (up to 6 m round: both ends of a step have BODY clear of
  // every wall, so no step crosses one), until a spot joins the graph at ROUTE_R.
  // The way out keeps BODY from everything (a little less than ROUTE_R) and is pulled straight where it can be.
  const escape = (e: Point) => {
    const H = 0.1,
      M = 60,
      side = 2 * M + 1;
    const parent: number[] = [],
      clear: number[] = [];
    for (let i = 0; i < side * side; i++) {
      parent.push(-2);
      clear.push(NaN);
    }
    const at = (i: number): Point => ({
      x: e.x + ((i % side) - M) * H,
      z: e.z + (Math.floor(i / side) - M) * H,
    });
    const room = (i: number) => {
      if (Number.isNaN(clear[i] as number)) {
        const p = at(i);
        clear[i] = Math.min(
          pointClear(world, c, doors, true, p.x, p.z),
          groundDepth(c.ground, world, p.x, p.z),
        );
      }
      return clear[i] as number;
    };
    const start = M * side + M;
    parent[start] = -1;
    const queue = [start];
    let tests = 0;
    for (let qi = 0; qi < queue.length; qi++) {
      const i = queue[qi] as number;
      const pi = at(i);
      if (
        i !== start &&
        (i % side) % 5 === 0 &&
        Math.floor(i / side) % 5 === 0 &&
        room(i) >= ROUTE_R &&
        tests < 150
      ) {
        tests++;
        const js = joinsOf(pi, ROUTE_R);
        if (js.length > 0) {
          const pts: Point[] = [];
          for (let v = i; v >= 0; v = parent[v] as number) pts.push(at(v));
          pts.reverse();
          const chain: Point[] = [];
          let a = 0;
          while (a < pts.length - 1) {
            let b = pts.length - 1;
            while (
              b > a + 1 &&
              !leg(pts[a] as Point, pts[b] as Point, BODY, BODY)
            )
              b--;
            chain.push(pts[b] as Point);
            a = b;
          }
          return { chain, js };
        }
      }
      const ix = i % side,
        iz = Math.floor(i / side);
      for (const d of DIRS8) {
        const jx = ix + Math.round(d[0] * 1.4142135623730951),
          jz = iz + Math.round(d[1] * 1.4142135623730951);
        if (jx < 0 || jz < 0 || jx >= side || jz >= side) continue;
        const j = jz * side + jx;
        if ((parent[j] as number) !== -2 || room(j) < BODY) continue;
        parent[j] = i;
        queue.push(j);
      }
    }
    return null;
  };
  const ends = [from, to];
  const clrs = [cf, ct];
  // A route drawn over the graph joins it only by nodes within JOIN of an end point, so one that has to go by a
  // gate hub can leave a church and come straight back in, or walk out to a node and double back on it. Pull it
  // taut: a leading waypoint is dropped when `from` sees a later one directly (walkably, by the same test as any
  // leg), and a trailing one likewise from `to`. Only waypoints within PULL are looked at, which spans the church
  // from gate to gate.
  const PULL = 28;
  const taut = (way: Point[]): Point[] => {
    let r = way;
    // A start that stands on a node joins it at no distance: that waypoint is where the body already is.
    while (r.length > 1 && dist(from, r[0] as Point) < 0.01) r = r.slice(1);
    for (let k = r.length - 1; k >= 1; k--) {
      const p = r[k] as Point;
      if (dist(from, p) > PULL) continue;
      if (leg2(from, p, cf, k === r.length - 1 ? ct : ROUTE_R)) {
        r = r.slice(k);
        break;
      }
    }
    for (let k = 0; k < r.length - 1; k++) {
      const p = r[k] as Point;
      if (dist(p, to) > PULL) continue;
      if (leg2(p, to, ROUTE_R, ct)) {
        r = r.slice(0, k + 1).concat([{ x: to.x, z: to.z }]);
        break;
      }
    }
    return r;
  };
  // One try at the route from the start (n) to the end (n + 1) with the given end points, the stretches
  // walked first to reach them, and the nodes each joins; null when the graph does not connect them.
  const solve = (
    pts: Point[],
    chains: Point[][],
    joins: number[][],
  ): Point[] | null => {
    // Virtual nodes n (the start) and n + 1 (the end) join the graph by those nodes.
    const mid = (k: number) =>
      (chains[k] as Point[]).length > 0 ? ROUTE_R : (clrs[k] as number);
    const waypoints = (inner: Point[]): Point[] => {
      const out: Point[] = [];
      for (const p of chains[0] as Point[]) out.push({ x: p.x, z: p.z });
      for (const p of inner) out.push({ x: p.x, z: p.z });
      const tail = chains[1] as Point[];
      for (let i = tail.length - 1; i >= 0; i--)
        out.push({ x: (tail[i] as Point).x, z: (tail[i] as Point).z });
      out.push({ x: to.x, z: to.z });
      return out;
    };
    if (
      ((chains[0] as Point[]).length > 0 ||
        (chains[1] as Point[]).length > 0) &&
      leg2(pts[0] as Point, pts[1] as Point, mid(0), mid(1))
    )
      return waypoints([]);
    const total = n + 2;
    const best: number[] = [];
    const prev: number[] = [];
    const done: number[] = [];
    for (let i = 0; i < total; i++) {
      best.push(Infinity);
      prev.push(-1);
      done.push(0);
    }
    const at = (i: number): Point =>
      i === n
        ? (pts[0] as Point)
        : i === n + 1
          ? (pts[1] as Point)
          : (nodes[i] as Point);
    // A binary heap of (distance, node) pairs, with stale entries skipped.
    const hd: number[] = [0];
    const hn: number[] = [n];
    best[n] = 0;
    const push = (d: number, v: number) => {
      let i = hd.length;
      hd.push(d);
      hn.push(v);
      while (i > 0) {
        const p = (i - 1) >> 1;
        if ((hd[p] as number) <= d) break;
        hd[i] = hd[p] as number;
        hn[i] = hn[p] as number;
        i = p;
      }
      hd[i] = d;
      hn[i] = v;
    };
    const pop = () => {
      const d0 = hd[0] as number,
        v0 = hn[0] as number;
      const d = hd.pop() as number,
        v = hn.pop() as number;
      const len = hd.length;
      if (len > 0) {
        let i = 0;
        for (;;) {
          let ch = 2 * i + 1;
          if (ch >= len) break;
          if (ch + 1 < len && (hd[ch + 1] as number) < (hd[ch] as number)) ch++;
          if ((hd[ch] as number) >= d) break;
          hd[i] = hd[ch] as number;
          hn[i] = hn[ch] as number;
          i = ch;
        }
        hd[i] = d;
        hn[i] = v;
      }
      return [d0, v0] as [number, number];
    };
    const toJoins = joins[1] as number[];
    while (hd.length > 0) {
      const [d, u] = pop();
      if (done[u]) continue;
      done[u] = 1;
      if (u === n + 1) break;
      const relax = (v: number) => {
        if (done[v]) return;
        const nd = d + dist(at(u), at(v));
        if (nd < (best[v] as number)) {
          best[v] = nd;
          prev[v] = u;
          push(nd, v);
        }
      };
      if (u === n) for (const v of joins[0] as number[]) relax(v);
      else {
        for (const v of adj[u] as number[]) if (on(v)) relax(v);
        if (toJoins.indexOf(u) >= 0) relax(n + 1);
      }
    }
    if (!Number.isFinite(best[n + 1] as number)) return null;
    const inner: Point[] = [];
    for (
      let v = prev[n + 1] as number;
      v >= 0 && v !== n;
      v = prev[v] as number
    )
      inner.push(nodes[v] as Point);
    inner.reverse();
    return waypoints(inner);
  };
  const plain = solve(
    [from, to],
    [[], []],
    [joinsOf(from, cf), joinsOf(to, ct)],
  );
  if (plain) return taut(plain);
  // No way from the end points as they stand: one that presses on a wall or a trunk, or sits in a pocket, steps
  // or is led off, and joins from there at full clearance.
  for (const level of [0, 1]) {
    const fix = ends.map((e, k) =>
      pointClear(world, c, doors, true, e.x, e.z) > 0
        ? level === 0
          ? stepOff(e, clrs[k] as number)
          : escape(e)
        : null,
    );
    for (const [a, b] of [
      [1, 0],
      [0, 1],
      [1, 1],
    ] as [number, number][]) {
      const use = [a ? fix[0] : null, b ? fix[1] : null];
      if ((a && !fix[0]) || (b && !fix[1])) continue;
      const got = solve(
        [
          use[0] ? (use[0].chain[use[0].chain.length - 1] as Point) : from,
          use[1] ? (use[1].chain[use[1].chain.length - 1] as Point) : to,
        ],
        [use[0] ? use[0].chain : [], use[1] ? use[1].chain : []],
        [
          use[0] ? use[0].js : joinsOf(from, cf),
          use[1] ? use[1].js : joinsOf(to, ct),
        ],
      );
      if (got) return taut(got);
    }
  }
  return [];
}
