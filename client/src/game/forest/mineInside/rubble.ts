/**
 * Broken rock banked against the foot of the mine's walls, so that the rock does not meet the floor in a clean line. Along every side of an open cell that borders rock, in stretches a metre long, lies a bank of low, angular lumps: several to the metre, each
 * a four-sided faceted stone with its top split in two, from a few centimetres to about a third of a metre high. The bank is highest against the wall and falls to nothing within half a metre of it; a stretch in five is bare floor, and the sizes, places
 * and gaps come from the hash of the cell and the position, so no two stretches match.
 *
 * It is drawn only: nothing here is solid, and nothing of the hull changes. The first two cells of the haulage (the mouth's reach), the end walls of the dead ends, the chute's wall and the fall of rock at a caved end have none, and a lump that would stand
 * on a timber post's foot, a puddle, the ore car or the ladder is left out. Every lump sits a little under the floor, so no face lies in the floor's plane.
 *
 * Laid after the rest of the dressing, in the room's frame, on the rock's own layer: the last vertices of the arrays.
 */
import { MAZE_CELL, MAZE_COLS, MAZE_ROWS, isOpen } from "../../../sim/forest/mineMaze.js";
import { MOUTH_REACH } from "../../../sim/forest/mineFittings.js";
import { POST_R } from "../../../sim/forest/mine.js";
import type { Rgb, Vec3 } from "../../town/meshBuilder.js";
import type { Surface } from "../../town/townSurface.js";
import { PASSAGE_HALF, STONE_ALBEDO, cs, deadEnds, face, h01, surf, type Ctx, type Kept } from "./dress.js";

const { cos, sin, floor, min, max, sqrt, abs } = Math;

/** The way a lump's top looks, near enough up to turn its faces up, and not so exactly up that the builder takes a small tilted triangle for a flat one and gives it the ground's normal. */
const UP: Vec3 = [0.1, 0.98, 0.07];
/** How far from the wall the bank reaches at most, metres. */
export const BANK_REACH = 0.5;
/** The most a lump stands over the floor. */
export const BANK_HIGH = 0.35;
/** How far a lump's foot is sunk under the walking plane (the floor's relief is 2 cm either way). */
const SINK = 0.018;
/** The lumps in a metre of wall at most, and the share of the wall's metres that stay bare. */
const PER_METRE = 5;
const BARE = 0.2;

/** Whether the point `(s, d)` of the floor is off every fitting and fixture that rubble keeps clear of, for a lump of reach `r`. */
function clear(c: Ctx, kept: Kept, s: number, d: number, r: number, ladder: { fs: number; fd: number; cx: number; cz: number } | null): boolean {
  for (const p of kept.posts) if ((p.s - s) * (p.s - s) + (p.d - d) * (p.d - d) < (r + POST_R + 0.06) * (r + POST_R + 0.06)) return false;
  for (const p of kept.pools) if ((p.s - s) * (p.s - s) + (p.d - d) * (p.d - d) < (r + p.r + 0.02) * (r + p.r + 0.02)) return false;
  const car = c.fittings.car;
  if (car !== null) {
    const u = (s - car.s) * car.as + (d - car.d) * car.ad;
    const v = -(s - car.s) * car.ad + (d - car.d) * car.as;
    if (abs(u) < car.hu + r + 0.1 && abs(v) < car.hv + r + 0.1) return false;
  }
  for (const f of c.fittings.heaps) {
    const along = (s - cs(f.c)) * f.ds + (d - cs(f.r)) * f.dd;
    const across = -(s - cs(f.c)) * f.dd + (d - cs(f.r)) * f.ds;
    const t = PASSAGE_HALF - along;
    if (t < (f.straight ? MAZE_CELL + 0.9 : MAZE_CELL) + 0.3 + r && abs(across) < PASSAGE_HALF + 0.5 + r) return false;
  }
  if (ladder !== null) {
    const ex = ladder.cx - ladder.fs;
    const ez = ladder.cz - ladder.fd;
    const k = max(0, min(1, ((s - ladder.fs) * ex + (d - ladder.fd) * ez) / (ex * ex + ez * ez)));
    const dx = s - (ladder.fs + ex * k);
    const dz = d - (ladder.fd + ez * k);
    if (sqrt(dx * dx + dz * dz) < r + 0.45) return false;
  }
  return true;
}

/** The ladder's foot and the raise's middle, as `dress.ts` leans it (the first open side of the raise, 1.5 m off), or null. */
function ladderOf(c: Ctx, raiseAt: { i: number; j: number } | null): { fs: number; fd: number; cx: number; cz: number } | null {
  if (raiseAt === null) return null;
  const cx = (raiseAt.i + 0.5) * (MAZE_CELL / 4);
  const cz = (raiseAt.j + 0.5) * (MAZE_CELL / 4);
  for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
    const fs = cx + a * 1.5;
    const fd = cz + b * 1.5;
    if (isOpen(c.maze, floor(fs / MAZE_CELL), floor(fd / MAZE_CELL))) return { fs, fd, cx, cz };
  }
  return null;
}

/** One face of a lump about to be laid: its corners (room frame), the way it looks, its surface and its shade. */
type Piece = { readonly pts: readonly Vec3[]; readonly hint: Vec3; readonly sf: Surface; readonly k: number };
/** A triangle of a lump (or about to be laid): the unit normal of its polygon, its middle in plan and its three corners, for the check that no two lumps' faces lie in one plane. */
type Laid = { readonly n: Vec3; readonly s: number; readonly d: number; readonly v: readonly [Vec3, Vec3, Vec3] };

/** The unit normal of a polygon (the builder stores one for the whole of it, not one for each triangle), turned toward `hint`; null when it has no area. */
function normalOf(pts: readonly Vec3[], hint: Vec3): Vec3 | null {
  let nx = 0;
  let ny = 0;
  let nz = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i] as Vec3;
    const b = pts[(i + 1) % pts.length] as Vec3;
    nx += (a[1] - b[1]) * (a[2] + b[2]);
    ny += (a[2] - b[2]) * (a[0] + b[0]);
    nz += (a[0] - b[0]) * (a[1] + b[1]);
  }
  const l = sqrt(nx * nx + ny * ny + nz * nz);
  if (l < 1e-9) return null;
  const sg = nx * hint[0] + ny * hint[1] + nz * hint[2] < 0 ? -1 : 1;
  return [(sg * nx) / l, (sg * ny) / l, (sg * nz) / l];
}

/** The middle of the triangle of the polygon's corners `a`, `b`, `c`, with the polygon's `n`. */
const laidOf = (n: Vec3, a: Vec3, b: Vec3, c: Vec3): Laid => ({ n, s: (a[0] + b[0] + c[0]) / 3, d: (a[2] + b[2] + c[2]) / 3, v: [a, b, c] });

/** How near one plane another may lie, along their common normal, when they face almost the same way: the depth buffer's limit (3 mm) with a margin. */
const PLANE_GAP = 0.012;
/** Two faces count as looking the same way when their normals' dot product is above this (the depth test's own is 0.9998: this leaves a margin, since a face is judged by its middle). */
const PARALLEL = 0.999;

/** The lumps laid so far, by metre of floor, so that a new lump's faces are held off the planes of the faces round it. */
type Grid = Map<number, Laid[]>;
const gridKey = (s: number, d: number): number => floor(s) * 4096 + floor(d);

/** How far the corners of triangle `t` stand from the plane of triangle `o` (along its normal): the nearest, and whether they straddle it. */
function against(o: Laid, t: Laid): boolean {
  const base = o.v[0];
  let lo = Infinity;
  let hi = -Infinity;
  for (const q of t.v) {
    const dist = o.n[0] * (q[0] - base[0]) + o.n[1] * (q[1] - base[1]) + o.n[2] * (q[2] - base[2]);
    lo = min(lo, dist);
    hi = max(hi, dist);
  }
  return lo < PLANE_GAP && hi > -PLANE_GAP;
}

/** Whether a face lies in the plane of one already laid close by: looking the same way, with its corners within `PLANE_GAP` of the other's plane or on both sides of it (so that the two planes cross within the face), either way round. */
function inPlane(grid: Grid, l: Laid): boolean {
  for (let a = -1; a <= 1; a++) {
    for (let b = -1; b <= 1; b++) {
      for (const o of grid.get(gridKey(l.s + a, l.d + b)) ?? []) {
        if (o.n[0] * l.n[0] + o.n[1] * l.n[1] + o.n[2] * l.n[2] < PARALLEL) continue;
        const ds = o.s - l.s;
        const dd = o.d - l.d;
        if (ds * ds + dd * dd > 0.7 * 0.7) continue;
        if (against(o, l) && against(l, o)) return true;
      }
    }
  }
  return false;
}

/**
 * One lump: a low faceted stone of four sides and a split top, its foot a little under the floor. `pt` puts a point `(a, t, y)` (along the wall, in from its face, up) into the room's frame; the lump is centred `(a, t)`, its radius about `rr`, its top at most `high`; `id` its hash.
 * Laid only if none of its faces lies in the plane of one beside it (`grid`): false when it was left out.
 */
function lump(c: Ctx, grid: Grid, pt: (a: number, t: number, y: number) => Vec3, a: number, t: number, rr: number, high: number, id: number): boolean {
  const turn = h01(c, id, 1) * 6.2832;
  const tops: Vec3[] = [];
  const feet: Vec3[] = [];
  for (let k = 0; k < 4; k++) {
    const ang = turn + k * 1.5708 + (h01(c, id, 2 + k) - 0.5) * 0.6;
    const rad = rr * (0.8 + 0.4 * h01(c, id, 6 + k));
    const ca = a + cos(ang) * rad;
    const ct = t + sin(ang) * rad;
    feet.push(pt(ca, ct, -SINK));
    const inset = 0.3 + 0.3 * h01(c, id, 10 + k);
    tops.push(pt(a + (ca - a) * inset, t + (ct - t) * inset, high * (0.72 + 0.28 * h01(c, id, 14 + k))));
  }
  const tone = 0.8 + 0.35 * h01(c, id, 18);
  const g = 0.85 + 0.3 * h01(c, id, 19);
  const albedo: Rgb = [STONE_ALBEDO[0] * tone * g, STONE_ALBEDO[1] * tone * g, STONE_ALBEDO[2] * tone * g];
  const side = surf(c, c.rock, albedo, [1, 0, 0], [0, 1, 0], { wear: 0.3, wearKind: "grime" });
  const top = surf(c, c.rock, albedo, [1, 0, 0], [0, 0, 1], { wear: 0.3, wearKind: "grime" });
  const pieces: Piece[] = [];
  const mid = pt(a, t, 0);
  for (let k = 0; k < 4; k++) {
    const k1 = (k + 1) % 4;
    const f0 = feet[k] as Vec3;
    const f1 = feet[k1] as Vec3;
    pieces.push({ pts: [f0, f1, tops[k1] as Vec3, tops[k] as Vec3], hint: [(f0[0] + f1[0]) / 2 - mid[0], 0.35, (f0[2] + f1[2]) / 2 - mid[2]], sf: side, k: 0.94 + 0.12 * h01(c, id, 20 + k) });
  }
  const t0 = tops[0] as Vec3;
  const t1 = tops[1] as Vec3;
  const t2 = tops[2] as Vec3;
  const t3 = tops[3] as Vec3;
  const shade = 0.95 + 0.1 * h01(c, id, 25);
  if (h01(c, id, 24) < 0.5) pieces.push({ pts: [t0, t1, t2], hint: UP, sf: top, k: 1 }, { pts: [t0, t2, t3], hint: UP, sf: top, k: shade });
  else pieces.push({ pts: [t0, t1, t3], hint: UP, sf: top, k: 1 }, { pts: [t1, t2, t3], hint: UP, sf: top, k: shade });
  const laid: Laid[] = [];
  for (const p of pieces) {
    const n = normalOf(p.pts, p.hint);
    if (n === null) return false;
    const [v0, v1, v2, v3] = p.pts as [Vec3, Vec3, Vec3, Vec3 | undefined];
    laid.push(laidOf(n, v0, v1, v2));
    if (v3 !== undefined) laid.push(laidOf(n, v0, v2, v3));
  }
  for (const l of laid) if (inPlane(grid, l)) return false;
  for (const p of pieces) face(c, p.pts, p.hint, p.sf, p.k);
  for (const l of laid) {
    const key = gridKey(l.s, l.d);
    const list = grid.get(key);
    if (list === undefined) grid.set(key, [l]);
    else list.push(l);
  }
  return true;
}

/** Lay the bank along every wall side of the open cells (see the file's note). `kept` is what the rest of the dressing stands on the floor, `raiseAt` the roof square the ladder leans up to. */
export function rubble(c: Ctx, kept: Kept, raiseAt: { i: number; j: number } | null): void {
  const m = c.maze;
  const near = min(m.haulage.length, floor(MOUTH_REACH / MAZE_CELL));
  const mouthCells = new Uint8Array(MAZE_COLS * MAZE_ROWS);
  for (let k = 0; k < near; k++) mouthCells[m.haulage[k] as number] = 1;
  const ends = deadEnds(m);
  const chute = c.fittings.chute;
  const ladder = ladderOf(c, raiseAt);
  const grid: Grid = new Map();
  for (let r = 0; r < MAZE_ROWS; r++) {
    for (let col = 0; col < MAZE_COLS; col++) {
      if (!isOpen(m, col, r) || mouthCells[r * MAZE_COLS + col] === 1) continue;
      let sideNo = 0;
      for (const [ns, nd] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const sideId = (r * MAZE_COLS + col) * 4 + sideNo++;
        if (isOpen(m, col + ns, r + nd)) continue;
        if (ends.some((e) => e.c === col && e.r === r && e.ds === ns && e.dd === nd)) continue;
        if (chute !== null && chute.c === col && chute.r === r && chute.ds === ns && chute.dd === nd) continue;
        // Along the wall, `a` from -1.5 to 1.5: where the wall ends against an opening (the next cell along is open and its wall is not, or it is in the mouth's reach) a lump keeps inside this cell, so none stands in the opening's mouth.
        const ts = -nd;
        const td = ns;
        const endsOpen = (sg: number): boolean => isOpen(m, col + ts * sg, r + td * sg) && (!isOpen(m, col + ts * sg + ns, r + td * sg + nd) || mouthCells[(r + td * sg) * MAZE_COLS + col + ts * sg] === 1);
        const endLo = endsOpen(-1);
        const endHi = endsOpen(1);
        const cs0 = cs(col);
        const cd0 = cs(r);
        const pt = (a: number, t: number, y: number): Vec3 => [cs0 + ns * (PASSAGE_HALF - t) + ts * a, y, cd0 + nd * (PASSAGE_HALF - t) + td * a];
        for (let st = 0; st < 3; st++) {
          if (h01(c, sideId * 3 + st, 201) < BARE) continue;
          const lumps = PER_METRE - floor(2 * h01(c, sideId * 3 + st, 202));
          for (let k = 0; k < lumps; k++) {
            const id = ((sideId * 3 + st) * 8 + k) * 2 + 9000001;
            const t = -0.05 + 0.4 * h01(c, id, 211) * h01(c, id, 212);
            const rr = min(0.06 + 0.14 * h01(c, id, 213), (BANK_REACH - t) / 1.25);
            const reach = 1.2 * rr;
            const lo = endLo ? -PASSAGE_HALF + reach : -PASSAGE_HALF;
            const hi = endHi ? PASSAGE_HALF - reach : PASSAGE_HALF;
            const a = min(hi, max(lo, st - 1.5 + h01(c, id, 214)));
            const fall = 1 - max(t, 0) / BANK_REACH;
            const high = min(0.05 + (BANK_HIGH - 0.05) * fall * (0.3 + 0.7 * h01(c, id, 215)), 2 * rr + 0.05);
            const mid = pt(a, t, 0);
            if (!clear(c, kept, mid[0], mid[2], reach, ladder)) continue;
            // Nowhere in the mouth's reach, whatever cell it began in.
            let inMouth = false;
            for (const [ea, et] of [[-1, -1], [-1, 1], [1, -1], [1, 1]] as const) {
              const q = pt(a + ea * reach, t + et * reach, 0);
              if (mouthCells[floor(q[2] / MAZE_CELL) * MAZE_COLS + floor(q[0] / MAZE_CELL)] === 1) inMouth = true;
            }
            if (inMouth) continue;
            if (lump(c, grid, pt, a, t, rr, high, id)) c.footing?.rock(mid[0], mid[2], rr);
          }
        }
      }
    }
  }
}
