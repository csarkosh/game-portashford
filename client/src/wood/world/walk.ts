import type { Point, Solid } from "../region.js";
import { cellCentre } from "./place.js";
import { dist } from "./rand.js";
import type { Area, World } from "./types.js";

export type Doors = { gates: number; done: number };

// Half the width of the gateway in an entrance, locked or shortcut edge.
export const GATE_HALF = 1.2;
// Radius of a telephone pole as a solid.
export const POLE_R = 0.15;

const EPS = 1e-9;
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
type Cache = {
  segs: Seg[];
  gateways: Gateway[];
  gaps: Gap[];
  solids: Solid[];
  graph: Graph;
};

const ALL_OPEN: Doors = { gates: 7, done: 7 };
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
    segs.push({ ax, az, bx, bz, nx: -dz / len, nz: dx / len, len2, kind, bit });
  };

  const nodes: Point[] = [];
  const gate: number[] = [];
  const adj: number[][] = [];
  const addNode = (x: number, z: number, gw = -1): number => {
    nodes.push({ x, z });
    gate.push(gw);
    adj.push([]);
    return nodes.length - 1;
  };
  const nodeAt = (p: Point): number => {
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i] as Point;
      if (
        gate[i] === -1 &&
        Math.abs(n.x - p.x) < 1e-6 &&
        Math.abs(n.z - p.z) < 1e-6
      )
        return i;
    }
    return addNode(p.x, p.z);
  };
  const link = (a: number, b: number) => {
    if (a === b) return;
    const pa = nodes[a] as Point,
      pb = nodes[b] as Point;
    if (blockedBy(world, cache, ALL_OPEN, pa, pb)) return;
    (adj[a] as number[]).push(b);
    (adj[b] as number[]).push(a);
  };

  const gaps: Gap[] = world.gates.map((g) => {
    const W = world.wall,
      D = dist(g.at, world.tower);
    const ax = (g.at.x - world.tower.x) / D,
      az = (g.at.z - world.tower.z) / D;
    const a = (W * W - g.half * g.half + D * D) / (2 * D);
    const h = Math.sqrt(Math.max(0, W * W - a * a));
    const mx = world.tower.x + ax * a,
      mz = world.tower.z + az * a;
    return {
      x: g.at.x,
      z: g.at.z,
      half: g.half,
      e1x: mx - az * h,
      e1z: mz + ax * h,
      e2x: mx + az * h,
      e2z: mz - ax * h,
    };
  });
  const solids: Solid[] = [];
  for (const run of world.poles)
    for (const p of run) solids.push({ x: p.x, z: p.z, r: POLE_R });
  for (const t of world.trees) solids.push(t);

  const graph: Graph = { nodes, gate, adj };
  const cache: Cache = { segs, gateways, gaps, solids, graph };

  // Walls are all built before any link is tested against them.
  const cellEdges: {
    area: number;
    cell: number;
    side: number;
    nb: number;
    gw: number;
    mx: number;
    mz: number;
    ox: number;
    oz: number;
  }[] = [];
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

  // The graph.
  const tower = nodeAt(world.tower);
  const churchGates = world.gates.map((g) => nodeAt(g.at));
  for (const g of churchGates) link(tower, g);
  const origins = world.areas.map((a) => nodeAt(a.origin));
  const trailNodes: number[] = [];
  for (const tr of world.trails) {
    let last = -1;
    for (const p of tr) {
      const n = nodeAt(p);
      if (trailNodes.indexOf(n) < 0) trailNodes.push(n);
      if (last >= 0) link(last, n);
      last = n;
    }
  }
  const outs: number[] = [];
  const centres: number[][] = [];
  for (let ai = 0; ai < 3; ai++) {
    const area = world.areas[ai] as Area;
    const list: number[] = [];
    for (let ci = 0; ci < area.layout.cells.length; ci++) {
      const c = cellCentre(area, ci);
      list.push(addNode(c.x, c.z));
    }
    centres.push(list);
  }
  for (const e of cellEdges) {
    const mine = (centres[e.area] as number[])[e.cell] as number;
    const other =
      e.nb >= 0 ? ((centres[e.area] as number[])[e.nb] as number) : -1;
    if (e.gw < 0) {
      const m = addNode(e.mx, e.mz);
      link(mine, m);
      link(m, other);
      continue;
    }
    const g = addNode(e.mx, e.mz, e.gw);
    link(mine, g);
    if (other >= 0) link(g, other);
    const gw = gateways[e.gw] as Gateway;
    if (gw.kind === 0) link(g, origins[e.area] as number);
    if (gw.kind === 1 && e.nb < 0) link(g, origins[e.area] as number);
    if (gw.kind === 2) {
      // The outer side of a shortcut joins the trail graph by the nearest trail nodes it can see.
      const out = addNode(e.mx + e.ox * 1.5, e.mz + e.oz * 1.5);
      link(g, out);
      const op = nodes[out] as Point;
      const order = trailNodes
        .slice()
        .sort(
          (a, b) => dist(op, nodes[a] as Point) - dist(op, nodes[b] as Point),
        );
      for (const n of order) {
        if (blockedBy(world, cache, ALL_OPEN, op, nodes[n] as Point)) continue;
        link(out, n);
      }
      outs.push(out);
    }
  }
  // Round the outside of each area: a node just off each of its convex corners, so that a way round the
  // walls is as short as it can be and a shortcut with no trail in sight still joins the area's origin.
  const ring: number[] = [];
  for (let ai = 0; ai < 3; ai++) {
    const area = world.areas[ai] as Area;
    const cells = area.layout.cells;
    const seenAt: Point[] = [];
    for (const c of cells)
      for (const su of [-1, 1])
        for (const sv of [-1, 1]) {
          const filled =
            1 +
            (cellIndex(area, c.u + su, c.v) >= 0 ? 1 : 0) +
            (cellIndex(area, c.u, c.v + sv) >= 0 ? 1 : 0) +
            (cellIndex(area, c.u + su, c.v + sv) >= 0 ? 1 : 0);
          if (filled !== 1) continue;
          const along = (c.v + 0.5 + sv * 0.5) * area.cell + sv * 0.6,
            across = (c.u + su * 0.5) * area.cell + su * 0.6;
          const x =
            area.origin.x + area.right.x * across + area.ahead.x * along;
          const z =
            area.origin.z + area.right.z * across + area.ahead.z * along;
          let dup = false;
          for (const q of seenAt)
            if (Math.abs(q.x - x) < 1e-6 && Math.abs(q.z - z) < 1e-6)
              dup = true;
          if (dup) continue;
          seenAt.push({ x, z });
          ring.push(addNode(x, z));
        }
  }
  const reach = trailNodes.concat(outs);
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i] as number;
    for (let j = i + 1; j < ring.length; j++) link(a, ring[j] as number);
    for (const n of reach) link(a, n);
  }
  return cache;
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
  for (const o of c.solids) {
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
  return !clearance(world, c, doors, q, prev, r, false);
}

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
  if (freeAt(world, c, doors, p, previous, r)) return { x: p.x, z: p.z };
  const q = { x: p.x, z: p.z };
  for (let i = 0; i < 24; i++) {
    if (crossFix(world, c, doors, q, previous, r)) continue;
    if (!clearance(world, c, doors, q, previous, r, true)) break;
  }
  if (
    Number.isFinite(q.x) &&
    Number.isFinite(q.z) &&
    freeAt(world, c, doors, q, previous, r)
  )
    return q;
  // The pushes did not settle: back off along the step to the furthest point that is free.
  let lo = 0,
    hi = 1;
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

// Shortest way between two walkable points as waypoints (not including `from`) ending at `to`; [] when none.
export function route(
  world: World,
  doors: Doors,
  from: Point,
  to: Point,
): Point[] {
  const c = cacheOf(world);
  if (!blockedBy(world, c, doors, from, to)) return [{ x: to.x, z: to.z }];
  const { nodes, gate, adj } = c.graph;
  const n = nodes.length;
  const enabled: boolean[] = [];
  for (let i = 0; i < n; i++) {
    const g = gate[i] as number;
    enabled.push(g < 0 || passable(c.gateways[g] as Gateway, doors));
  }
  // Virtual nodes n (from) and n + 1 (to) join the graph by every node they can see, so that opening a
  // door can only ever shorten a route.
  const joins: number[][] = [[], []];
  const ends = [from, to];
  for (let k = 0; k < 2; k++) {
    const e = ends[k] as Point;
    for (let i = 0; i < n; i++)
      if (enabled[i] && !blockedBy(world, c, doors, e, nodes[i] as Point))
        (joins[k] as number[]).push(i);
  }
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
    i === n ? from : i === n + 1 ? to : (nodes[i] as Point);
  best[n] = 0;
  for (;;) {
    let u = -1,
      bu = Infinity;
    for (let i = 0; i < total; i++) {
      if (done[i] || (best[i] as number) >= bu) continue;
      bu = best[i] as number;
      u = i;
    }
    if (u < 0 || u === n + 1) break;
    done[u] = 1;
    const relax = (v: number) => {
      if (done[v]) return;
      const nd = bu + dist(at(u), at(v));
      if (nd < (best[v] as number)) {
        best[v] = nd;
        prev[v] = u;
      }
    };
    if (u === n) for (const v of joins[0] as number[]) relax(v);
    else {
      if (enabled[u])
        for (const v of adj[u] as number[]) if (enabled[v]) relax(v);
      if ((joins[1] as number[]).indexOf(u) >= 0) relax(n + 1);
    }
  }
  if (!Number.isFinite(best[n + 1] as number)) return [];
  const out: Point[] = [{ x: to.x, z: to.z }];
  for (
    let v = prev[n + 1] as number;
    v >= 0 && v !== n;
    v = prev[v] as number
  ) {
    const p = nodes[v] as Point;
    out.push({ x: p.x, z: p.z });
  }
  out.reverse();
  return out;
}
