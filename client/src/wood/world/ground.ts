import { cellCentre } from "./geom.js";
import type { World } from "./types.js";

// The ground a body can stand on, as shapes: the churchyard, the glade, a corridor round every path's centre line
// (a capsule per stretch of the line), a disc of open ground at every junction, and every cell of every area.
// Everything else is thicket. A body of radius r keeps r from the edge of the glade, of a corridor and of a
// junction; the churchyard and the cells are not shrunk (their walls are the walk's business).

const GRID = 8;
// How far past a shape's edge a point still counts as on it (rounding, not tolerance of any size).
const SLACK = 1e-9;
// How far inside a shape's edge a point is put when it is pushed back onto the ground.
const MARGIN = 1e-7;

// Corridor stretches (kind 1: a capsule from a to b) and junction discs (kind 0: a, radius rad).
type Item = { kind: 0 | 1; ax: number; az: number; bx: number; bz: number; ux: number; uz: number; len: number; rad: number };
// A cell: its centre, the unit vectors along its two axes, and its half-width.
type Rect = { x: number; z: number; rx: number; rz: number; fx: number; fz: number; half: number };

export type Ground = {
  n: number;
  org: number;
  cells: number[][];
  items: Item[];
  rects: Rect[];
  maxRad: number;
  stamp: number[];
  tick: number;
  cand: number[];
  // scratch: the span of a shape along a step, and the spans of every shape the step meets
  lo: number;
  hi: number;
  ilo: number[];
  ihi: number[];
  iid: number[];
  // scratch: the nearest point of a shape
  nx: number;
  nz: number;
};

// Shape ids in a list of shapes met: an item is its index, the churchyard -1, the glade -2, a cell -10 - its index.
const CHURCH = -1,
  GLADE = -2,
  RECT0 = -10;

const gridAt = (g: Ground, v: number): number => Math.max(0, Math.min(g.n - 1, Math.floor((v - g.org) / GRID)));

export function makeGround(world: World): Ground {
  const org = -(world.radius + 10);
  const n = Math.floor((2 * (world.radius + 10)) / GRID) + 1;
  const g: Ground = {
    n,
    org,
    cells: [],
    items: [],
    rects: [],
    maxRad: 0,
    stamp: [],
    tick: 0,
    cand: [],
    lo: 0,
    hi: 0,
    ilo: [],
    ihi: [],
    iid: [],
    nx: 0,
    nz: 0,
  };
  for (let i = 0; i < n * n; i++) g.cells.push([]);
  const add = (it: Item): void => {
    const i = g.items.length;
    g.items.push(it);
    g.stamp.push(0);
    g.maxRad = Math.max(g.maxRad, it.rad);
    const x0 = gridAt(g, Math.min(it.ax, it.bx) - it.rad),
      x1 = gridAt(g, Math.max(it.ax, it.bx) + it.rad),
      z0 = gridAt(g, Math.min(it.az, it.bz) - it.rad),
      z1 = gridAt(g, Math.max(it.az, it.bz) + it.rad);
    for (let gz = z0; gz <= z1; gz++) for (let gx = x0; gx <= x1; gx++) (g.cells[gz * n + gx] as number[]).push(i);
  };
  for (const p of world.paths)
    for (let i = 1; i < p.line.length; i++) {
      const a = p.line[i - 1] as { x: number; z: number },
        b = p.line[i] as { x: number; z: number };
      const dx = b.x - a.x,
        dz = b.z - a.z;
      const len = Math.sqrt(dx * dx + dz * dz);
      if (len < 1e-12) add({ kind: 0, ax: a.x, az: a.z, bx: a.x, bz: a.z, ux: 1, uz: 0, len: 0, rad: world.half });
      else add({ kind: 1, ax: a.x, az: a.z, bx: b.x, bz: b.z, ux: dx / len, uz: dz / len, len, rad: world.half });
    }
  for (const j of world.junctions)
    add({ kind: 0, ax: j.at.x, az: j.at.z, bx: j.at.x, bz: j.at.z, ux: 1, uz: 0, len: 0, rad: j.r });
  for (const area of world.areas)
    area.layout.cells.forEach((_, ci) => {
      const c = cellCentre(area, ci);
      g.rects.push({ x: c.x, z: c.z, rx: area.right.x, rz: area.right.z, fx: area.ahead.x, fz: area.ahead.z, half: area.cell / 2 });
    });
  return g;
}

// The items whose reach may touch the box, into g.cand.
function near(g: Ground, minx: number, maxx: number, minz: number, maxz: number): number[] {
  g.cand.length = 0;
  g.tick++;
  const x0 = gridAt(g, minx),
    x1 = gridAt(g, maxx),
    z0 = gridAt(g, minz),
    z1 = gridAt(g, maxz);
  for (let gz = z0; gz <= z1; gz++)
    for (let gx = x0; gx <= x1; gx++)
      for (const i of g.cells[gz * g.n + gx] as number[]) {
        if (g.stamp[i] === g.tick) continue;
        g.stamp[i] = g.tick;
        g.cand.push(i);
      }
  return g.cand;
}

function segDist2(px: number, pz: number, it: Item): number {
  if (it.kind === 0) return (px - it.ax) * (px - it.ax) + (pz - it.az) * (pz - it.az);
  let t = ((px - it.ax) * it.ux + (pz - it.az) * it.uz) / it.len;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const qx = it.ax + (it.bx - it.ax) * t,
    qz = it.az + (it.bz - it.az) * t;
  return (px - qx) * (px - qx) + (pz - qz) * (pz - qz);
}

const inRect = (rc: Rect, x: number, z: number): boolean => {
  const dx = x - rc.x,
    dz = z - rc.z,
    h = rc.half + SLACK;
  return Math.abs(dx * rc.rx + dz * rc.rz) <= h && Math.abs(dx * rc.fx + dz * rc.fz) <= h;
};

// Whether (x, z) is on the ground for a body of radius r.
export function groundAt(g: Ground, world: World, x: number, z: number, r: number): boolean {
  const tx = x - world.tower.x,
    tz = z - world.tower.z;
  const d2 = tx * tx + tz * tz;
  if (d2 < world.wall * world.wall) return true;
  const gl = world.glade - r + SLACK;
  if (gl >= 0 && d2 <= gl * gl) return true;
  for (const rc of g.rects) if (inRect(rc, x, z)) return true;
  const gx = gridAt(g, x),
    gz = gridAt(g, z);
  for (const i of g.cells[gz * g.n + gx] as number[]) {
    const it = g.items[i] as Item;
    const R = it.rad - r + SLACK;
    if (R >= 0 && segDist2(x, z, it) <= R * R) return true;
  }
  return false;
}

// How far inside the ground (x, z) is: infinite inside the churchyard and a cell, whose edges are walls; else the
// most any glade, corridor or junction has to spare there. Negative on the thicket.
export function groundDepth(g: Ground, world: World, x: number, z: number): number {
  const tx = x - world.tower.x,
    tz = z - world.tower.z;
  const d = Math.sqrt(tx * tx + tz * tz);
  if (d < world.wall) return Infinity;
  for (const rc of g.rects) if (inRect(rc, x, z)) return Infinity;
  let best = world.glade - d;
  const gx = gridAt(g, x),
    gz = gridAt(g, z);
  for (const i of g.cells[gz * g.n + gx] as number[]) {
    const it = g.items[i] as Item;
    best = Math.max(best, it.rad - Math.sqrt(segDist2(x, z, it)));
  }
  return best;
}

// Clips the span in g.lo, g.hi to the t for which v0 + v1 * t lies in [mn, mx]; false when it empties.
function slab(g: Ground, v0: number, v1: number, mn: number, mx: number): boolean {
  if (Math.abs(v1) < 1e-15) return v0 >= mn && v0 <= mx;
  let t0 = (mn - v0) / v1,
    t1 = (mx - v0) / v1;
  if (t0 > t1) {
    const s = t0;
    t0 = t1;
    t1 = s;
  }
  if (t0 > g.lo) g.lo = t0;
  if (t1 < g.hi) g.hi = t1;
  return g.lo <= g.hi;
}

// The span of t for which a + t * d lies in the disc of radius R about a point f from a (f = a - centre).
function discSpan(g: Ground, fx: number, fz: number, dx: number, dz: number, A: number, R: number): boolean {
  if (R < 0) return false;
  const C = fx * fx + fz * fz - R * R;
  if (A < 1e-18) {
    if (C > 0) return false;
    g.lo = -Infinity;
    g.hi = Infinity;
    return true;
  }
  const B = fx * dx + fz * dz;
  const q = B * B - A * C;
  if (q < 0) return false;
  const s = Math.sqrt(q);
  g.lo = (-B - s) / A;
  g.hi = (-B + s) / A;
  return true;
}

function itemSpan(g: Ground, it: Item, r: number, ax: number, az: number, dx: number, dz: number, A: number): boolean {
  const R = it.rad - r + SLACK;
  if (R < 0) return false;
  if (it.kind === 0) return discSpan(g, ax - it.ax, az - it.az, dx, dz, A, R);
  let lo = Infinity,
    hi = -Infinity;
  if (discSpan(g, ax - it.ax, az - it.az, dx, dz, A, R)) {
    lo = Math.min(lo, g.lo);
    hi = Math.max(hi, g.hi);
  }
  if (discSpan(g, ax - it.bx, az - it.bz, dx, dz, A, R)) {
    lo = Math.min(lo, g.lo);
    hi = Math.max(hi, g.hi);
  }
  const sx = ax - it.ax,
    sz = az - it.az;
  g.lo = -Infinity;
  g.hi = Infinity;
  if (slab(g, sx * it.ux + sz * it.uz, dx * it.ux + dz * it.uz, 0, it.len) && slab(g, -sx * it.uz + sz * it.ux, -dx * it.uz + dz * it.ux, -R, R)) {
    lo = Math.min(lo, g.lo);
    hi = Math.max(hi, g.hi);
  }
  g.lo = lo;
  g.hi = hi;
  return lo <= hi;
}

function rectSpan(g: Ground, rc: Rect, ax: number, az: number, dx: number, dz: number): boolean {
  const rx = ax - rc.x,
    rz = az - rc.z,
    h = rc.half + SLACK;
  g.lo = -Infinity;
  g.hi = Infinity;
  return slab(g, rx * rc.rx + rz * rc.rz, dx * rc.rx + dz * rc.rz, -h, h) && slab(g, rx * rc.fx + rz * rc.fz, dx * rc.fx + dz * rc.fz, -h, h);
}

// How far along the step a to b a body of radius r stays on the ground without a break: 1 when all of it does, and
// -1 when a itself is not on the ground. The shapes the step passes through before it breaks (or all of it) go to
// `hit`, for `groundPull`.
export function groundReach(g: Ground, world: World, ax: number, az: number, bx: number, bz: number, r: number, hit: number[] | null): number {
  const dx = bx - ax,
    dz = bz - az;
  const A = dx * dx + dz * dz;
  g.ilo.length = 0;
  g.ihi.length = 0;
  g.iid.length = 0;
  const push = (id: number): void => {
    g.ilo.push(g.lo);
    g.ihi.push(g.hi);
    g.iid.push(id);
  };
  if (discSpan(g, ax - world.tower.x, az - world.tower.z, dx, dz, A, world.wall + SLACK)) push(CHURCH);
  if (discSpan(g, ax - world.tower.x, az - world.tower.z, dx, dz, A, world.glade - r + SLACK)) push(GLADE);
  for (let k = 0; k < g.rects.length; k++) if (rectSpan(g, g.rects[k] as Rect, ax, az, dx, dz)) push(RECT0 - k);
  const reach = g.maxRad;
  for (const i of near(g, Math.min(ax, bx) - reach, Math.max(ax, bx) + reach, Math.min(az, bz) - reach, Math.max(az, bz) + reach))
    if (itemSpan(g, g.items[i] as Item, r, ax, az, dx, dz, A)) push(i);
  let cur = -Infinity;
  for (let k = 0; k < g.ilo.length; k++)
    if ((g.ilo[k] as number) <= SLACK && (g.ihi[k] as number) >= -SLACK && (g.ihi[k] as number) > cur) cur = g.ihi[k] as number;
  if (cur === -Infinity) return -1;
  for (let changed = true; changed && cur < 1; ) {
    changed = false;
    for (let k = 0; k < g.ilo.length; k++)
      if ((g.ilo[k] as number) <= cur + SLACK && (g.ihi[k] as number) > cur) {
        cur = g.ihi[k] as number;
        changed = true;
      }
  }
  const t = Math.min(cur, 1);
  if (hit) for (let k = 0; k < g.ilo.length; k++) if ((g.ilo[k] as number) <= t + SLACK && (g.ihi[k] as number) >= -SLACK) hit.push(g.iid[k] as number);
  return t;
}

// The squared distance from (qx, qz) to the nearest point of a shape for radius r, which goes to g.nx, g.nz;
// Infinity when the shape is gone at that radius.
function nearest(g: Ground, world: World, id: number, r: number, qx: number, qz: number): number {
  let cx: number, cz: number, R: number;
  if (id >= 0) {
    const it = g.items[id] as Item;
    R = it.rad - r;
    if (R < 0) return Infinity;
    if (it.kind === 0 || it.len === 0) {
      cx = it.ax;
      cz = it.az;
    } else {
      let t = ((qx - it.ax) * it.ux + (qz - it.az) * it.uz) / it.len;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      cx = it.ax + (it.bx - it.ax) * t;
      cz = it.az + (it.bz - it.az) * t;
    }
  } else if (id === CHURCH || id === GLADE) {
    cx = world.tower.x;
    cz = world.tower.z;
    R = id === CHURCH ? world.wall : world.glade - r;
    if (R < 0) return Infinity;
  } else {
    const rc = g.rects[RECT0 - id] as Rect;
    const dx = qx - rc.x,
      dz = qz - rc.z;
    const u = dx * rc.rx + dz * rc.rz,
      v = dx * rc.fx + dz * rc.fz;
    if (Math.abs(u) <= rc.half + SLACK && Math.abs(v) <= rc.half + SLACK) {
      g.nx = qx;
      g.nz = qz;
      return 0;
    }
    const cu = Math.max(-rc.half, Math.min(rc.half, u)),
      cv = Math.max(-rc.half, Math.min(rc.half, v));
    g.nx = rc.x + rc.rx * cu + rc.fx * cv;
    g.nz = rc.z + rc.rz * cu + rc.fz * cv;
    return (g.nx - qx) * (g.nx - qx) + (g.nz - qz) * (g.nz - qz);
  }
  const ex = qx - cx,
    ez = qz - cz;
  const d = Math.sqrt(ex * ex + ez * ez);
  if (d <= R + SLACK) {
    g.nx = qx;
    g.nz = qz;
    return 0;
  }
  const to = Math.max(0, R - MARGIN);
  g.nx = cx + (ex / d) * to;
  g.nz = cz + (ez / d) * to;
  return (g.nx - qx) * (g.nx - qx) + (g.nz - qz) * (g.nz - qz);
}

// Moves q to the nearest point of the shapes in `hit` when it is in none of them; says whether it moved q.
export function groundPull(g: Ground, world: World, q: { x: number; z: number }, r: number, hit: number[]): boolean {
  let best = Infinity,
    bx = q.x,
    bz = q.z;
  for (const id of hit) {
    const d2 = nearest(g, world, id, r, q.x, q.z);
    if (d2 === 0) return false;
    if (d2 < best) {
      best = d2;
      bx = g.nx;
      bz = g.nz;
    }
  }
  if (best === Infinity) return false;
  q.x = bx;
  q.z = bz;
  return true;
}
