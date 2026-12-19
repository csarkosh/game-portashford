import type { Point } from "../region.js";
import { dist } from "./rand.js";
import type { Area, AreaLayout } from "./types.js";

// Sixteen directions a sixteenth of a turn apart; index 0 points along +z, then clockwise.
const C = 0.9238795325112867,
  S = 0.3826834323650898,
  H = 0.7071067811865476;
const DIRS: Point[] = [
  { x: 0, z: 1 },
  { x: S, z: C },
  { x: H, z: H },
  { x: C, z: S },
  { x: 1, z: 0 },
  { x: C, z: -S },
  { x: H, z: -H },
  { x: S, z: -C },
  { x: 0, z: -1 },
  { x: -S, z: -C },
  { x: -H, z: -H },
  { x: -C, z: -S },
  { x: -1, z: 0 },
  { x: -C, z: S },
  { x: -H, z: H },
  { x: -S, z: C },
];
// Half the width of the gateway in an entrance, locked or shortcut edge of a cell (the walk and the sheet both use it).
export const GATE_HALF = 1.2;
export const D = (i: number): Point => DIRS[((i % 16) + 16) % 16] as Point;
export const apart = (a: number, b: number): number => {
  const k = Math.abs((((a - b) % 16) + 16) % 16);
  return Math.min(k, 16 - k);
};
export const at = (o: Point, dir: Point, f: number): Point => ({
  x: o.x + dir.x * f,
  z: o.z + dir.z * f,
});
export const same = (a: Point, b: Point): boolean => a.x === b.x && a.z === b.z;
export const copy = (p: Point): Point => ({ x: p.x, z: p.z });

export function cellCentre(area: Area, cell: number): Point {
  const c = area.layout.cells[cell] as AreaLayout["cells"][number];
  const along = (c.v + 0.5) * area.cell,
    across = c.u * area.cell;
  return {
    x: area.origin.x + area.right.x * across + area.ahead.x * along,
    z: area.origin.z + area.right.z * across + area.ahead.z * along,
  };
}

// The distance from a point to the nearest cell of an area (zero inside one).
export function cellDist(area: Area, p: Point): number {
  const rx = p.x - area.origin.x,
    rz = p.z - area.origin.z;
  const u = rx * area.right.x + rz * area.right.z,
    v = rx * area.ahead.x + rz * area.ahead.z;
  const h = area.cell / 2;
  let best = Infinity;
  for (const c of area.layout.cells) {
    const du = Math.max(Math.abs(u - c.u * area.cell) - h, 0);
    const lo = c.v * area.cell,
      dv = Math.max(lo - v, v - (lo + area.cell), 0);
    best = Math.min(best, Math.sqrt(du * du + dv * dv));
  }
  return best;
}

// The point 1.5 m outside an area's shortcut gateway.
export function shortcutAt(area: Area): Point {
  const sc = area.layout.shortcut;
  const dir = [
    area.ahead,
    area.right,
    { x: -area.ahead.x, z: -area.ahead.z },
    { x: -area.right.x, z: -area.right.z },
  ][sc.side] as Point;
  return at(cellCentre(area, sc.cell), dir, area.cell / 2 + 1.5);
}

// The distance along a line at each of its points (0 at the first).
export function cumOf(l: Point[]): number[] {
  const out = [0];
  for (let i = 1; i < l.length; i++) out.push((out[i - 1] as number) + dist(l[i - 1] as Point, l[i] as Point));
  return out;
}

export function lengthOf(line: Point[]): number {
  let t = 0;
  for (let i = 1; i < line.length; i++)
    t += dist(line[i - 1] as Point, line[i] as Point);
  return t;
}

// Points along a line at arclength 0, step, 2 * step, ... and its end.
export function sampleLine(line: Point[], step: number): Point[] {
  const out: Point[] = [copy(line[0] as Point)];
  let carry = 0;
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1] as Point,
      b = line[i] as Point;
    const len = dist(a, b);
    let t = step - carry;
    while (t <= len) {
      out.push({ x: a.x + ((b.x - a.x) * t) / len, z: a.z + ((b.z - a.z) * t) / len });
      t += step;
    }
    carry = len - (t - step);
  }
  const last = line[line.length - 1] as Point;
  if (dist(out[out.length - 1] as Point, last) > 1e-9) out.push(copy(last));
  return out;
}

// A polyline cut into equal steps of at most `step`, its ends kept.
export function resample(poly: Point[], step: number): Point[] {
  const out: Point[] = [copy(poly[0] as Point)];
  for (let i = 1; i < poly.length; i++) {
    const a = poly[i - 1] as Point,
      b = poly[i] as Point;
    const len = dist(a, b);
    if (len < 1e-9) continue;
    const n = Math.max(1, -Math.floor(-len / step));
    for (let k = 1; k <= n; k++)
      out.push(
        k === n
          ? copy(b)
          : { x: a.x + ((b.x - a.x) * k) / n, z: a.z + ((b.z - a.z) * k) / n },
      );
  }
  return out;
}

// One round of corner cutting: each pair of neighbours gives the points a quarter and three quarters along; ends kept.
export function cutCorners(poly: Point[]): Point[] {
  if (poly.length < 3) return poly.map(copy);
  const out: Point[] = [copy(poly[0] as Point)];
  for (let i = 1; i < poly.length; i++) {
    const a = poly[i - 1] as Point,
      b = poly[i] as Point;
    if (i > 1)
      out.push({ x: a.x * 0.75 + b.x * 0.25, z: a.z * 0.75 + b.z * 0.25 });
    if (i < poly.length - 1)
      out.push({ x: a.x * 0.25 + b.x * 0.75, z: a.z * 0.25 + b.z * 0.75 });
  }
  out.push(copy(poly[poly.length - 1] as Point));
  return out;
}

export function segDist(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x,
    dz = b.z - a.z,
    len = dx * dx + dz * dz;
  let f = len === 0 ? 0 : ((p.x - a.x) * dx + (p.z - a.z) * dz) / len;
  f = Math.max(0, Math.min(1, f));
  return dist(p, { x: a.x + dx * f, z: a.z + dz * f });
}
