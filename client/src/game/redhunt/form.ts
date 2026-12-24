/**
 * The live game's `Form` (`wood/figures.ts`) as pure code: ovals, boxes, rods and limbs baked into one set of plain typed arrays, vertex for vertex the way three.js builds them (SphereGeometry(1, 14, 10),
 * BoxGeometry(), CylinderGeometry(rb, ra, length, 8) with closed caps, each made non-indexed), with the live patina rule on the colour of every vertex. No `three` import: the primitives are written out
 * from three's own generators, so the same vertices come out in the same order. Colours are linear light (the way the live game's three.js read the hex). Pure.
 */
import { linearOf } from "./colour.js";

export type V = [number, number, number];

/** One rigid piece, in its own frame: what a mesh draws. `indices` is null when the vertices are already one triangle after another. */
export type Part = {
  positions: Float32Array;
  normals: Float32Array;
  colours: Float32Array;
  uvs: Float32Array | null;
  indices: Uint32Array | null;
};

type Geo = { p: number[]; n: number[] };

/** Expand an indexed mesh to one triangle after another (three's `toNonIndexed`). */
function expand(p: number[], n: number[], idx: number[]): Geo {
  const out: Geo = { p: [], n: [] };
  for (const i of idx) {
    out.p.push(p[3 * i]!, p[3 * i + 1]!, p[3 * i + 2]!);
    out.n.push(n[3 * i]!, n[3 * i + 1]!, n[3 * i + 2]!);
  }
  return out;
}

/** three's SphereGeometry(1, 14, 10), non-indexed: 252 triangles (the poles drop one each). */
function sphereGeo(): Geo {
  const w = 14,
    h = 10,
    p: number[] = [],
    n: number[] = [],
    idx: number[] = [],
    grid: number[][] = [];
  let at = 0;
  for (let iy = 0; iy <= h; iy++) {
    const row: number[] = [],
      v = iy / h;
    for (let ix = 0; ix <= w; ix++) {
      const u = ix / w;
      const x = -Math.cos(u * Math.PI * 2) * Math.sin(v * Math.PI),
        y = Math.cos(v * Math.PI),
        z = Math.sin(u * Math.PI * 2) * Math.sin(v * Math.PI);
      p.push(x, y, z);
      const l = Math.hypot(x, y, z) || 1;
      n.push(x / l, y / l, z / l);
      row.push(at++);
    }
    grid.push(row);
  }
  for (let iy = 0; iy < h; iy++)
    for (let ix = 0; ix < w; ix++) {
      const a = grid[iy]![ix + 1]!,
        b = grid[iy]![ix]!,
        c = grid[iy + 1]![ix]!,
        d = grid[iy + 1]![ix + 1]!;
      if (iy !== 0) idx.push(a, b, d);
      if (iy !== h - 1) idx.push(b, c, d);
    }
  return expand(p, n, idx);
}

/** three's BoxGeometry() (1 x 1 x 1, one segment a side), non-indexed: 12 triangles. */
function boxGeo(): Geo {
  const p: number[] = [],
    n: number[] = [],
    idx: number[] = [];
  let count = 0;
  const plane = (u: 0 | 1 | 2, v: 0 | 1 | 2, w: 0 | 1 | 2, udir: number, vdir: number, width: number, height: number, depth: number) => {
    for (let iy = 0; iy < 2; iy++)
      for (let ix = 0; ix < 2; ix++) {
        const vec = [0, 0, 0];
        vec[u] = (ix * width - width / 2) * udir;
        vec[v] = (iy * height - height / 2) * vdir;
        vec[w] = depth / 2;
        p.push(vec[0]!, vec[1]!, vec[2]!);
        const nv = [0, 0, 0];
        nv[w] = depth > 0 ? 1 : -1;
        n.push(nv[0]!, nv[1]!, nv[2]!);
      }
    const a = count,
      b = count + 2,
      c = count + 3,
      d = count + 1;
    idx.push(a, b, d, b, c, d);
    count += 4;
  };
  plane(2, 1, 0, -1, -1, 1, 1, 1);
  plane(2, 1, 0, 1, -1, 1, 1, -1);
  plane(0, 2, 1, 1, 1, 1, 1, 1);
  plane(0, 2, 1, 1, -1, 1, 1, -1);
  plane(0, 1, 2, 1, -1, 1, 1, 1);
  plane(0, 1, 2, -1, -1, 1, 1, -1);
  return expand(p, n, idx);
}

/** three's CylinderGeometry(rt, rb, height, 8) with one height segment and closed caps, non-indexed: 16 side triangles and 8 a cap (a cap of radius 0 is left out). */
function cylinderGeo(rt: number, rb: number, height: number): Geo {
  const seg = 8,
    half = height / 2,
    p: number[] = [],
    n: number[] = [],
    idx: number[] = [],
    rows: number[][] = [];
  let at = 0;
  const slope = (rb - rt) / height;
  for (let y = 0; y <= 1; y++) {
    const row: number[] = [],
      r = y * (rb - rt) + rt;
    for (let x = 0; x <= seg; x++) {
      const t = (x / seg) * Math.PI * 2,
        s = Math.sin(t),
        c = Math.cos(t);
      p.push(r * s, -y * height + half, r * c);
      const l = Math.hypot(s, slope, c);
      n.push(s / l, slope / l, c / l);
      row.push(at++);
    }
    rows.push(row);
  }
  for (let x = 0; x < seg; x++) {
    const a = rows[0]![x]!,
      b = rows[1]![x]!,
      c = rows[1]![x + 1]!,
      d = rows[0]![x + 1]!;
    if (rt > 0) idx.push(a, b, d);
    if (rb > 0) idx.push(b, c, d);
  }
  const cap = (top: boolean) => {
    const sign = top ? 1 : -1,
      r = top ? rt : rb,
      centre = at;
    for (let x = 0; x < seg; x++) {
      p.push(0, half * sign, 0);
      n.push(0, sign, 0);
      at++;
    }
    const ring = at;
    for (let x = 0; x <= seg; x++) {
      const t = (x / seg) * Math.PI * 2;
      p.push(r * Math.sin(t), half * sign, r * Math.cos(t));
      n.push(0, sign, 0);
      at++;
    }
    for (let x = 0; x < seg; x++) {
      const c = centre + x,
        i = ring + x;
      if (top) idx.push(i, i + 1, c);
      else idx.push(i + 1, i, c);
    }
  };
  if (rt > 0) cap(true);
  if (rb > 0) cap(false);
  return expand(p, n, idx);
}

const SPHERE = sphereGeo(),
  CUBE = boxGeo();

/** Scale as three's `scale` does it: positions by the factors, normals by their inverse, renormalised. */
function scale(g: Geo, s: V): Geo {
  const p = g.p.slice(),
    n = g.n.slice();
  for (let i = 0; i < p.length; i += 3) {
    p[i]! *= s[0];
    p[i + 1]! *= s[1];
    p[i + 2]! *= s[2];
    const x = n[i]! / s[0],
      y = n[i + 1]! / s[1],
      z = n[i + 2]! / s[2],
      l = Math.hypot(x, y, z) || 1;
    n[i] = x / l;
    n[i + 1] = y / l;
    n[i + 2] = z / l;
  }
  return { p, n };
}

/** Rotate positions and normals about one axis, as three's `rotateX` and `rotateZ` do. */
function turn(g: Geo, axis: "x" | "z", angle: number): Geo {
  if (angle === 0) return g;
  const c = Math.cos(angle),
    s = Math.sin(angle),
    spin = (a: number[]) => {
      for (let i = 0; i < a.length; i += 3) {
        const x = a[i]!,
          y = a[i + 1]!,
          z = a[i + 2]!;
        if (axis === "x") {
          a[i + 1] = c * y - s * z;
          a[i + 2] = s * y + c * z;
        } else {
          a[i] = c * x - s * y;
          a[i + 1] = s * x + c * y;
        }
      }
    };
  const p = g.p.slice(),
    n = g.n.slice();
  spin(p);
  spin(n);
  return { p, n };
}

function shift(g: Geo, by: V): Geo {
  const p = g.p.slice();
  for (let i = 0; i < p.length; i += 3) {
    p[i]! += by[0];
    p[i + 1]! += by[1];
    p[i + 2]! += by[2];
  }
  return { p, n: g.n };
}

/** `Quaternion.setFromUnitVectors((0,1,0), dir)` applied to a geometry (dir is unit). */
function aim(g: Geo, dx: number, dy: number, dz: number): Geo {
  let qx = dz,
    qy = 0,
    qz = -dx,
    qw = dy + 1;
  if (qw < 1e-8) {
    qx = 0;
    qy = 0;
    qz = 1;
    qw = 0;
  }
  const l = Math.hypot(qx, qy, qz, qw) || 1;
  qx /= l;
  qy /= l;
  qz /= l;
  qw /= l;
  const spin = (a: number[]) => {
    for (let i = 0; i < a.length; i += 3) {
      const x = a[i]!,
        y = a[i + 1]!,
        z = a[i + 2]!;
      const ix = qw * x + qy * z - qz * y,
        iy = qw * y + qz * x - qx * z,
        iz = qw * z + qx * y - qy * x,
        iw = -qx * x - qy * y - qz * z;
      a[i] = ix * qw + iw * -qx + iy * -qz - iz * -qy;
      a[i + 1] = iy * qw + iw * -qy + iz * -qx - ix * -qz;
      a[i + 2] = iz * qw + iw * -qz + ix * -qy - iy * -qx;
    }
  };
  const p = g.p.slice(),
    n = g.n.slice();
  spin(p);
  spin(n);
  return { p, n };
}

/** Pieces of one rigid part, baked together. Every vertex is the live recipe's, in the live order. */
export class Form {
  private p: number[] = [];
  private n: number[] = [];
  private c: number[] = [];

  /** Append a geometry with the patina rule on its colour: the base colour times 0.85 + 0.15 sin(89y + 7z + 17x) of the vertex. */
  add(g: Geo, hex: number): void {
    const [r, gr, b] = linearOf(hex);
    for (let i = 0; i < g.p.length; i += 3) {
      const x = Math.fround(g.p[i]!),
        y = Math.fround(g.p[i + 1]!),
        z = Math.fround(g.p[i + 2]!);
      const patina = 0.85 + 0.15 * Math.sin(89 * y + 7 * z + 17 * x);
      this.c.push(r * patina, gr * patina, b * patina);
    }
    for (const v of g.p) this.p.push(v);
    for (const v of g.n) this.n.push(v);
  }

  oval(hex: number, pos: V, s: V, roll = 0, pitch = 0): void {
    this.add(shift(turn(turn(scale(SPHERE, s), "x", pitch), "z", roll), pos), hex);
  }

  box(hex: number, pos: V, s: V, roll = 0): void {
    this.add(shift(turn(scale(CUBE, s), "z", roll), pos), hex);
  }

  /** A tapered 8-sided rod from a (radius ra) to b (radius rb), 0.003 longer than the span. */
  rod(hex: number, a: V, b: V, ra: number, rb = ra): void {
    const dx = b[0] - a[0],
      dy = b[1] - a[1],
      dz = b[2] - a[2],
      len = Math.hypot(dx, dy, dz),
      k = len || 1;
    const g = aim(cylinderGeo(rb, ra, len + 0.003), dx / k, dy / k, dz / k);
    this.add(shift(g, [a[0] + dx * 0.5, a[1] + dy * 0.5, a[2] + dz * 0.5]), hex);
  }

  limb(hex: number, points: V[], radii: number[]): void {
    points.slice(1).forEach((b, i) => this.rod(hex, points[i]!, b, radii[i]!, radii[i + 1]!));
  }

  /** The baked part (one triangle after another), ready for the next one. */
  finish(): Part {
    const out: Part = {
      positions: new Float32Array(this.p),
      normals: new Float32Array(this.n),
      colours: new Float32Array(this.c),
      uvs: null,
      indices: null,
    };
    this.p = [];
    this.n = [];
    this.c = [];
    return out;
  }
}
