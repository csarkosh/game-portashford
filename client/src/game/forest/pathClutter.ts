/**
 * What lies in and beside a foot path's tread, as the solid layer of its chunks (after the owner's reference photos of Little Si and Lake Serene): stones sunk in the tread, roots that run out of the trunks beside it, log check steps where it climbs,
 * and, sparse, a mossy log, a sawn pair of log ends, a rotting stump or a mossy boulder beside it. Everything is a pure function of the piece (`pathFrame.ts`) and the seed: a schedule along the piece (metres, from hashes of the piece's own
 * key and index, made once and kept) says what lies where, and a chunk builds the items whose place along the piece (or whose trunk's nearest station) falls in its stations, so that two chunks never draw one twice and a rebuild is the same bytes.
 * Roots start from the trunks the engine plants (`treeInCell`, read as `markers.ts` reads it); the ground cover's mask may thin a tree within two metres of the curve, which this does not see.
 *
 * Budget: a chunk's clutter is held to `CLUTTER_MOST` vertices (the steps first, and a steep chunk gives up its wedging stones before it gives up a step); on average a chunk is far under `CLUTTER_MEAN`.
 */
import { sliceDue, type Slices } from "@csarkosh/engine/game/syncJobs";
import { elevationSampleAt } from "@csarkosh/engine/sim/terrain";
import { COHORT_GIANT, COHORT_LOG, COHORT_SAPLING, TREE_CELL, treeInCell } from "@csarkosh/engine/sim/vegetation";
import { GIANT_TRUNK_RADIUS_PER_SCALE } from "@csarkosh/engine/game/wildlifeField";
import { hash01, type MeshBuilder, type Vec3 } from "../town/meshBuilder.js";
import { FRINGE_MIN, FRINGE_SPAN, PATH_LIFT, frameOf, hh, nearestOnRoute, spotAt, stationBefore, type Near, type PathFrame, type Spot } from "./pathFrame.js";
import type { PathPiece } from "./pathRoute.js";
import { face, lump, toneOf, tube, type Ground, type TubePt } from "./pathShapes.js";

/** A chunk's solid clutter averages under `CLUTTER_MEAN` and is never over `CLUTTER_MOST` vertices. */
export const CLUTTER_MEAN = 2500;
export const CLUTTER_MOST = 4000;
/** No item within this many metres of a piece's ends (the tread tapers there). */
export const CLUTTER_END = 4;
/** The stones' gap along the route, metres: `STONE_GAP` to `STONE_GAP + STONE_SPAN`, and the share of it where the route climbs over 0.15. */
export const STONE_GAP = 3;
export const STONE_SPAN = 4;
export const STONE_DENSE = 0.6;
/** Check steps where the route's gradient over three stations is over this; one every `STEP_RISE` to `STEP_RISE + STEP_RISE_SPAN` of rise. */
export const STEP_GRADE = 0.22;
export const STEP_RISE = 0.18;
export const STEP_RISE_SPAN = 0.04;
/** A step's log is this much over the ground uphill of it (4 to 8 cm), and never more than `STEP_OVER` over the ground under it. */
export const STEP_OVER = 0.12;
/** Beside the tread: a block of this many metres of path holds an item with this chance (about one in 12 m), and the sawn pairs keep this far apart. */
export const BLOCK = 8;
export const BLOCK_CHANCE = 2 / 3;
export const SAWN_APART = 60;
/** The least a side item stands from a trunk's middle. */
export const TRUNK_AWAY = 1.2;
/** Roots start from trunks whose middle is within this of the tread's edge, and a root of each within `ROOT_CROSS` crosses at least half of it (to the centre line and a little past). */
export const ROOT_NEAR = 3;
export const ROOT_CROSS = 2;

/** The classes of clutter, for a builder that lays only some (the tests'). */
export const CL_STEPS = 1;
export const CL_STONES = 2;
export const CL_ROOTS = 4;
export const CL_SIDE = 8;
/** The litter on the fringe (small stones and lumps, laid last). */
export const CL_FRINGE = 16;
export const CL_ALL = 31;

/** What was built, for the tests' and the notes' counts. */
export type Tally = { steps: number; stones: number; roots: number; logs: number; sawn: number; stumps: number; boulders: number; skipped: number };
export const newTally = (): Tally => ({ steps: 0, stones: 0, roots: 0, logs: 0, sawn: 0, stumps: 0, boulders: 0, skipped: 0 });

export type StoneS = { s: number; id: number };
export type StepS = { s: number; id: number };
export type BlockS = { s: number; id: number; kind: 0 | 1 | 2 | 3 };
export type Sched = { stones: StoneS[]; steps: StepS[]; blocks: BlockS[] };

const KEPT = new WeakMap<PathPiece, Sched>();

/** A piece's schedule along it, for the tests: the metres to each stone and step, and each side item with its kind (0 log, 1 sawn pair, 2 stump, 3 boulder). */
export function clutterSchedule(piece: PathPiece): Sched {
  return scheduleOf(frameOf(piece), piece);
}

/** The metres to every stone, step and side item of a piece. Cheap (no ground is read): made once for a piece. */
function scheduleOf(f: PathFrame, piece: PathPiece): Sched {
  const hit = KEPT.get(piece);
  if (hit !== undefined) return hit;
  const sched: Sched = { stones: [], steps: [], blocks: [] };
  const lo = CLUTTER_END;
  const hi = f.total - CLUTTER_END;
  const gradAt = (s: number): number => {
    const k = stationBefore(f, s);
    return Math.max(f.grad[k] as number, f.grad[k + 1] as number);
  };
  let s = STONE_GAP + STONE_SPAN * hh(f.key, 0, 100);
  for (let n = 1; s < hi; n++) {
    if (s >= lo) sched.stones.push({ s, id: f.key + n * 17 });
    const gap = STONE_GAP + STONE_SPAN * hh(f.key, n, 101);
    s += gradAt(s) > 0.15 ? gap * STONE_DENSE : gap;
  }
  let accum = 0;
  let target = STEP_RISE + STEP_RISE_SPAN * hh(f.key, 0, 110);
  let q = 0;
  for (let k = 0; k + 1 < f.n; k++) {
    const steep = ((f.grad[k] as number) + (f.grad[k + 1] as number)) / 2 > STEP_GRADE;
    if (!steep) {
      accum = 0;
      continue;
    }
    const rise = Math.abs((piece.hs[k + 1] as number) - (piece.hs[k] as number));
    if (rise < 1e-9) continue;
    accum += rise;
    while (accum >= target) {
      const u = 1 - (accum - target) / rise;
      const at = (f.s[k] as number) + ((f.s[k + 1] as number) - (f.s[k] as number)) * Math.min(1, Math.max(0, u));
      if (at >= lo && at <= hi) sched.steps.push({ s: at, id: f.key + q * 29 + 3 });
      q++;
      accum -= target;
      target = STEP_RISE + STEP_RISE_SPAN * hh(f.key, q, 110);
    }
  }
  let lastSawn = -1e9;
  for (let bk = 0; bk * BLOCK < f.total; bk++) {
    if (hh(f.key, bk, 120) >= BLOCK_CHANCE) continue;
    const at = bk * BLOCK + BLOCK * hh(f.key, bk, 121);
    if (at < lo + 1 || at > hi - 1) continue;
    const r = hh(f.key, bk, 122);
    let kind: 0 | 1 | 2 | 3 = r < 0.14 ? 1 : r < 0.44 ? 0 : r < 0.72 ? 2 : 3;
    if (kind === 1) {
      if (at - lastSawn < SAWN_APART) kind = 0;
      else lastSawn = at;
    }
    sched.blocks.push({ s: at, id: f.key + bk * 31 + 5, kind });
  }
  KEPT.set(piece, sched);
  return sched;
}

type Tree = { x: number; z: number; r: number; rootable: boolean; hash: number };

/** The trunks near the stations `from` to `to` (within `reach` of them): their places and the radius at the foot. */
function treesNear(seed: number, piece: PathPiece, from: number, to: number, reach: number): Tree[] {
  const out: Tree[] = [];
  let x0 = Infinity;
  let x1 = -Infinity;
  let z0 = Infinity;
  let z1 = -Infinity;
  for (let k = from; k <= to; k++) {
    x0 = Math.min(x0, piece.xs[k] as number);
    x1 = Math.max(x1, piece.xs[k] as number);
    z0 = Math.min(z0, piece.zs[k] as number);
    z1 = Math.max(z1, piece.zs[k] as number);
  }
  for (let cx = Math.floor((x0 - reach) / TREE_CELL); cx <= Math.floor((x1 + reach) / TREE_CELL); cx++) {
    for (let cz = Math.floor((z0 - reach) / TREE_CELL); cz <= Math.floor((z1 + reach) / TREE_CELL); cz++) {
      const t = treeInCell(seed, cx, cz);
      if (t === null) continue;
      const standing = t.cohort === COHORT_GIANT || t.cohort === COHORT_SAPLING;
      const r = t.cohort === COHORT_GIANT ? GIANT_TRUNK_RADIUS_PER_SCALE * t.scale : t.cohort === COHORT_LOG ? 0.25 : 0.1 * t.scale;
      out.push({ x: t.x, z: t.z, r, rootable: standing, hash: t.hash });
    }
  }
  return out;
}

/** The distance from `(x, z)` to the segment `a`-`b` (plan). */
function segDist(x: number, z: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax;
  const dz = bz - az;
  const l2 = dx * dx + dz * dz;
  const u = l2 < 1e-12 ? 0 : Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2));
  return Math.sqrt((x - ax - dx * u) ** 2 + (z - az - dz * u) ** 2);
}

/** What one chunk's builder reads. */
type Ctx = {
  readonly seed: number;
  readonly piece: PathPiece;
  readonly f: PathFrame;
  readonly b: MeshBuilder;
  readonly g: Ground;
  readonly trees: Tree[];
  readonly from: number;
  readonly to: number;
  readonly tally: Tally;
  readonly near: Near;
  readonly spot: Spot;
};

const room = (c: Ctx, est: number): boolean => c.b.vertices + est <= CLUTTER_MOST;

/** The height of the tread over the ground at `d` from the route's line where its half width is `half`: the trough, its shoulders, its fringe (the mean of what `pathGeometry.ts` draws). */
function treadLift(d: number, half: number): number {
  if (d <= half) return PATH_LIFT + 0.04 * Math.min(1, (d / Math.max(half, 1e-6)) / 0.62);
  if (d <= half + FRINGE_MIN + FRINGE_SPAN) return 0.012;
  return 0;
}

/** Whether every point of a line stays `r` and more clear of the tread and its fringe (plus `gap`). */
function clearOfTread(c: Ctx, pts: readonly { x: number; z: number }[], r: number, kk: number, gap: number): boolean {
  for (const p of pts) {
    nearestOnRoute(c.f, c.piece, p.x, p.z, kk - 8, kk + 9, c.near);
    if (c.near.d < c.near.half + FRINGE_MIN + FRINGE_SPAN + gap + r) return false;
  }
  return true;
}

/** Whether every point of a line is `TRUNK_AWAY` and more from every trunk's middle, plus `reach`: how far the thing built on the line stands out from it at its widest (its varied rings counted). */
function clearOfTrunks(c: Ctx, pts: readonly { x: number; z: number }[], reach: number): boolean {
  for (const t of c.trees) {
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i] as { x: number; z: number };
      const q = pts[Math.min(pts.length - 1, i + 1)] as { x: number; z: number };
      if (segDist(t.x, t.z, p.x, p.z, q.x, q.z) < TRUNK_AWAY + reach) return false;
    }
  }
  return true;
}

// ---------------------------------------------------------------------------------------------------------------- stones

/** A half-sunk stone: its middle, its two radii, the turn, and the heights of its foot, its widest ring, its crown and its top, in four rings of `n` corners. */
function stone(c: Ctx, cx: number, cz: number, rx: number, rz: number, turn: number, id: number, n: number, yFoot: number, yWide: number, yCrown: number, yTop: number): void {
  lump(c.b, {
    cx, cz, n, turn, id, vary: 0.15, kind: "stone",
    moss: () => 0.2,
    rings: [
      { rx: rx * 0.8, rz: rz * 0.8, y: () => yFoot },
      { rx, rz, y: () => yWide },
      { rx: rx * 0.6, rz: rz * 0.6, y: () => yCrown },
      { rx: 0, rz: 0, y: () => yTop },
    ],
  });
}

function treadStones(c: Ctx, sched: Sched, steps: readonly StepS[]): void {
  const s0 = c.f.s[c.from] as number;
  const s1 = c.f.s[c.to] as number;
  const last = c.to === c.f.n - 1;
  for (const st of sched.stones) {
    if (st.s < s0 || st.s > s1 || (st.s === s1 && !last)) continue;
    if (steps.some((p) => Math.abs(p.s - st.s) < 0.6)) continue;
    if (!room(c, 30)) {
      c.tally.skipped++;
      continue;
    }
    const sp = spotAt(c.f, c.piece, st.s, c.spot);
    const lat = (hash01(st.id, 1) * 2 - 1) * 0.8 * sp.half;
    const x = sp.x - sp.tz * lat;
    const z = sp.z + sp.tx * lat;
    const d = 0.12 + 0.23 * hash01(st.id, 2);
    const asp = 0.7 + 0.3 * hash01(st.id, 3);
    const h = d * (0.6 + 0.2 * hash01(st.id, 4));
    const sunk = 0.3333 + 0.1667 * hash01(st.id, 5);
    const surf = c.g(x, z) + PATH_LIFT;
    const e = (1 - sunk) * h;
    stone(c, x, z, d / 2, (d / 2) * asp, hash01(st.id, 6) * 3.14, st.id, 7, surf - sunk * h, surf + 0.35 * e, surf + 0.85 * e, surf + e);
    c.tally.stones++;
  }
}

// ---------------------------------------------------------------------------------------------------------------- steps

function stepsOf(c: Ctx, list: readonly StepS[]): void {
  const per = list.length * 85 <= 2800 ? 2 : list.length * 61 <= 2800 ? 1 : 0;
  for (const st of list) {
    if (!room(c, 85)) {
      c.tally.skipped++;
      continue;
    }
    const sp = spotAt(c.f, c.piece, st.s, c.spot);
    const dir = sp.slope >= 0 ? 1 : -1;
    const ux = sp.tx * dir;
    const uz = sp.tz * dir;
    // The log lies across the tread, turned up to 6 degrees from square.
    const skew = ((hash01(st.id, 1) * 2 - 1) * 6 * Math.PI) / 180;
    const nx = -sp.tz;
    const nz = sp.tx;
    const ax = nx * Math.cos(skew) + sp.tx * Math.sin(skew);
    const az = nz * Math.cos(skew) + sp.tz * Math.sin(skew);
    const hl = (2 * sp.half + 0.1 + 0.15 * hash01(st.id, 2)) / 2;
    const r = (0.14 + 0.08 * hash01(st.id, 3)) / 2;
    const px = sp.x;
    const pz = sp.z;
    const topAt = (t: number, salt: number): { x: number; z: number; top: number } => {
      const x = px + ax * hl * t;
      const z = pz + az * hl * t;
      const under = c.g(x, z);
      const up = c.g(x + ux * 0.1, z + uz * 0.1);
      const over = 0.04 + 0.04 * hash01(st.id, salt);
      return { x, z, top: Math.max(under + 0.03, Math.min(up + over, under + STEP_OVER)) };
    };
    const ends = [topAt(1, 4), topAt(0, 5), topAt(-1, 6)];
    const pts: TubePt[] = ends.map((p) => ({ x: p.x, y: p.top - r, z: p.z, r }));
    tube(c.b, pts, { n: 6, id: st.id, kind: "bark", moss: 0.3, skipBottom: true, capA: "cut", capB: "cut" });
    // The earth behind it, level with its top (4 cm under it) for 30 cm.
    const inset = 0.1 / (2 * hl);
    const tAt = (t: number): number => (t >= 0 ? (ends[1] as { top: number }).top + ((ends[0] as { top: number }).top - (ends[1] as { top: number }).top) * t : (ends[1] as { top: number }).top + ((ends[2] as { top: number }).top - (ends[1] as { top: number }).top) * -t);
    // 4 cm under the log's top line (the log's top facet is 1 cm under that line): faces that look the same way are 2 cm or more apart.
    const ya = tAt(1 - 2 * inset) - 0.02;
    const yb = tAt(-(1 - 2 * inset)) - 0.02;
    const ia = hl - 0.1;
    // It starts 0.8 of the log's radius uphill of its middle (so its edge stops short of the log's top line) and runs 30 cm on.
    const o0 = 0.8 * r;
    const A: Vec3 = [px + ax * ia + ux * o0, ya, pz + az * ia + uz * o0];
    const B: Vec3 = [px - ax * ia + ux * o0, yb, pz - az * ia + uz * o0];
    face(c.b, [A, [A[0] + ux * 0.3, ya, A[2] + uz * 0.3], [B[0] + ux * 0.3, yb, B[2] + uz * 0.3], B], [0, 1, 0], toneOf("tread", st.id), 0.1, 0.3);
    // A stone at one end or both, wedging it.
    const want = Math.min(per, hash01(st.id, 7) < 0.4 ? 1 : 2);
    const first = hash01(st.id, 8) < 0.5 ? 0 : 1;
    for (let q = 0; q < want; q++) {
      const idx = (first + q) % 2;
      const e = ends[idx === 0 ? 0 : 2] as { x: number; z: number; top: number };
      const sg = idx === 0 ? 1 : -1;
      const R = 0.08 + 0.05 * hash01(st.id, 9 + q);
      const cx = e.x + ax * sg * 0.1;
      const cz = e.z + az * sg * 0.1;
      const g0 = c.g(cx, cz);
      const top = e.top - r + 0.02;
      if (top < g0 + 0.03) continue;
      stone(c, cx, cz, R, R * 0.85, hash01(st.id, 11 + q) * 3.14, st.id + 700 + q, 6, g0 - 0.06, g0 + (top - g0) * 0.45, g0 + (top - g0) * 0.85, top);
    }
    c.tally.steps++;
  }
}

// ---------------------------------------------------------------------------------------------------------------- roots

function roots(c: Ctx): void {
  const lastChunk = c.to === c.f.n - 1;
  for (const t of c.trees) {
    if (!t.rootable) continue;
    nearestOnRoute(c.f, c.piece, t.x, t.z, c.from - 4, c.to + 4, c.near);
    const seg = c.near.seg;
    if (seg < c.from || seg >= c.to || (seg === c.to && !lastChunk)) continue;
    const edge = c.near.d - c.near.half;
    if (edge > ROOT_NEAR || c.near.along < CLUTTER_END || c.near.along > c.f.total - CLUTTER_END) continue;
    // The route's point nearest the trunk, for the heading.
    const d0 = c.near.d;
    const ps = spotAt(c.f, c.piece, c.near.along, c.spot);
    const base = Math.atan2(ps.z - t.z, ps.x - t.x);
    const tid = Math.round(t.x * 64) + Math.imul(Math.round(t.z * 64), 7919);
    const count = 2 + (Math.floor(3 * hash01(tid, 1)) % 3);
    for (let q = 0; q < count; q++) {
      if (!room(c, 50)) {
        c.tally.skipped++;
        continue;
      }
      const id = tid + q * 13;
      const cross = edge <= ROOT_CROSS && q < 2;
      let heading = base + (cross ? 0.1 * (hash01(id, 2) * 2 - 1) : (q - (count - 1) / 2) * 0.7 + 0.5 * (hash01(id, 3) * 2 - 1));
      const len = cross ? Math.min(3.2, Math.max(0.9, d0 - 0.8 * t.r + 0.35)) : 0.6 + 1.6 * hash01(id, 4);
      const m = 4 + (Math.floor(3 * hash01(id, 5)) % 3);
      // 6 to 12 cm thick, its crest 2 to 5 cm over the ground (or the tread) at every point.
      const r0 = 0.035 + 0.035 * hash01(id, 6);
      const proud = 0.03 + 0.04 * hash01(id, 7);
      const bend = cross ? 0.12 : 0.5;
      let x = t.x + Math.cos(heading) * t.r * 0.8;
      let z = t.z + Math.sin(heading) * t.r * 0.8;
      const pts: TubePt[] = [];
      for (let i = 0; i <= m; i++) {
        nearestOnRoute(c.f, c.piece, x, z, seg - 6, seg + 7, c.near);
        const surf = c.g(x, z) + treadLift(c.near.d, c.near.half);
        const r = Math.max(0.02, r0 * (1 - 0.5 * (i / m))) * (i === m ? 0.8 : 1);
        pts.push({ x, y: surf + proud - r, z, r });
        heading += bend * (hash01(id, 30 + i) * 2 - 1);
        x += (Math.cos(heading) * len) / m;
        z += (Math.sin(heading) * len) / m;
      }
      tube(c.b, pts, { n: 5, id, kind: "bark", moss: 0.25, skipBottom: true, capA: null, capB: "bark" });
      c.tally.roots++;
    }
  }
}

/** On the fringe, every 2 m or so each side: a fist-sized stone or a dark lump (a cone, a short stick's end), laid last on what the chunk has room for. */
const FRINGE_GAP = 2;
function fringeBits(c: Ctx): void {
  const s0 = c.f.s[c.from] as number;
  const s1 = c.f.s[c.to] as number;
  const last = c.to === c.f.n - 1;
  for (let n = Math.ceil(s0 / FRINGE_GAP); n * FRINGE_GAP <= s1; n++) {
    const along = n * FRINGE_GAP + 0.8 * (hash01(c.f.key + n, 61) - 0.5);
    if (along < s0 || along >= s1 + (last ? 1e-9 : 0) || along < CLUTTER_END || along > c.f.total - CLUTTER_END) continue;
    for (const side of [-1, 1]) {
      if (c.b.vertices + 25 > CLUTTER_MOST - 300) return;
      const id = c.f.key + n * 2 + (side > 0 ? 1 : 0);
      if (hash01(id, 62) < 0.25) continue;
      const sp = spotAt(c.f, c.piece, along, c.spot);
      const lat = sp.half + 0.08 + 0.45 * hash01(id, 63);
      const x = sp.x - sp.tz * lat * side;
      const z = sp.z + sp.tx * lat * side;
      const g0 = c.g(x, z);
      const rr = 0.035 + 0.04 * hash01(id, 64);
      if (hash01(id, 65) < 0.5) stone(c, x, z, rr, rr * 0.8, hash01(id, 66) * 3.14, id, 5, g0 - 0.03, g0 + 0.015, g0 + 0.04, g0 + 0.05);
      else lump(c.b, { cx: x, cz: z, n: 5, turn: hash01(id, 67) * 3.14, id, vary: 0.2, kind: "bark", moss: () => 0.2, rings: [{ rx: rr * 1.6, rz: rr * 0.8, y: () => g0 - 0.03 }, { rx: rr * 1.6, rz: rr * 0.8, y: () => g0 + 0.015 }, { rx: rr, rz: rr * 0.5, y: () => g0 + 0.035 }, { rx: 0, rz: 0, y: () => g0 + 0.04 }] });
      
    }
  }
}

// ---------------------------------------------------------------------------------------------------------------- beside the tread

/** A line's rows, level with the ground it lies on: each row's height is the highest ground under its width, plus `lift` of `r`. */
function lie(c: Ctx, ax: number, az: number, bx: number, bz: number, r: number, rows: number, lift: number, taper = 1): TubePt[] {
  const dx = bx - ax;
  const dz = bz - az;
  const l = Math.sqrt(dx * dx + dz * dz) || 1;
  const sx = -dz / l;
  const sz = dx / l;
  const out: TubePt[] = [];
  for (let i = 0; i < rows; i++) {
    const u = rows === 1 ? 0 : i / (rows - 1);
    const x = ax + dx * u;
    const z = az + dz * u;
    const gy = Math.max(c.g(x, z), c.g(x + sx * r * 0.8, z + sz * r * 0.8), c.g(x - sx * r * 0.8, z - sz * r * 0.8));
    out.push({ x, y: gy + r * lift, z, r: r * (1 - (1 - taper) * u) });
  }
  return out;
}

function sideItem(c: Ctx, b: BlockS): void {
  const sp = spotAt(c.f, c.piece, b.s, c.spot);
  const kk = sp.k;
  const sg = hash01(b.id, 1) < 0.5 ? 1 : -1;
  const nx = -sp.tz * sg;
  const nz = sp.tx * sg;
  const half = sp.half;
  const px = sp.x;
  const pz = sp.z;
  for (let attempt = 0; attempt < 4; attempt++) {
    const more = 0.5 * attempt;
    if (b.kind === 0) {
      const len = 2 + 3 * hash01(b.id, 2);
      const r = 0.09 + 0.085 * hash01(b.id, 3);
      const turn = ((hash01(b.id, 4) * 2 - 1) * 20 * Math.PI) / 180;
      const dx = sp.tx * Math.cos(turn) + sp.tz * Math.sin(turn) * sg;
      const dz = sp.tz * Math.cos(turn) - sp.tx * Math.sin(turn) * sg;
      const off = half + 0.4 + r + 0.3 + 1.5 * hash01(b.id, 5) + more;
      const cx = px + nx * off;
      const cz = pz + nz * off;
      const rows = Math.ceil(len) + 1;
      const pts = lie(c, cx - dx * len / 2, cz - dz * len / 2, cx + dx * len / 2, cz + dz * len / 2, r, rows, 0.55, 0.92);
      if (!clearOfTread(c, pts, r, kk, 0.05) || !clearOfTrunks(c, pts, r * 1.25)) continue;
      if (!room(c, 120)) break;
      tube(c.b, pts, { n: 7, id: b.id, kind: "bark", moss: 0.7, skipBottom: true, capA: "bark", capB: "cut" });
      c.tally.logs++;
      return;
    }
    if (b.kind === 1) {
      const R = 0.2 + 0.1 * hash01(b.id, 2);
      const turn = ((hash01(b.id, 3) * 2 - 1) * 8 * Math.PI) / 180;
      const ox = Math.cos(turn) * -sp.tz + Math.sin(turn) * sp.tx;
      const oz = Math.cos(turn) * sp.tx + Math.sin(turn) * sp.tz;
      const built: TubePt[][] = [];
      let ok = true;
      for (const side of [1, -1]) {
        const len = 2 + 2 * hash01(b.id, 4 + side);
        const inner = half + 0.5 + 0.1 * attempt;
        const ax = px + ox * side * inner;
        const az = pz + oz * side * inner;
        const bx = ax + ox * side * len;
        const bz = az + oz * side * len;
        const pts = lie(c, ax, az, bx, bz, R, Math.ceil(len / 1.2) + 1, 0.5, 0.95);
        // The cut end stands 0.4 m back from the edge; the rest lies farther out still.
        if (!clearOfTread(c, pts, 0.03, kk, 0.0) || !clearOfTrunks(c, pts, R * 1.25)) ok = false;
        built.push(pts);
      }
      if (!ok) continue;
      if (!room(c, 200)) break;
      for (const pts of built) tube(c.b, pts, { n: 8, id: b.id + (pts === built[0] ? 0 : 3), kind: "bark", moss: 0.6, skipBottom: true, capA: "cut", capB: "bark" });
      c.tally.sawn++;
      return;
    }
    const R = b.kind === 2 ? 0.2 + 0.15 * hash01(b.id, 2) : 0.2 + 0.25 * hash01(b.id, 2);
    const off = half + 0.4 + R + 0.3 + 1.5 * hash01(b.id, 5) + more;
    const cx = px + nx * off;
    const cz = pz + nz * off;
    // A stump's foot ring is 1.15 of `R` and varies by 0.18; a boulder's widest ring is 1.05 of half its own size `S` (hash 3, as below) and varies by 0.14. Neither is under the 1.25 of `R` the check always asked.
    const reach = Math.max(R * 1.25, b.kind === 2 ? R * 1.15 * 1.18 : (0.4 + 0.5 * hash01(b.id, 3)) * 0.5 * 1.05 * 1.14);
    if (!clearOfTread(c, [{ x: cx, z: cz }], R, kk, 0.05) || !clearOfTrunks(c, [{ x: cx, z: cz }], reach)) continue;
    if (!room(c, 60)) break;
    const gc = c.g(cx, cz);
    const turn = hash01(b.id, 6) * 3.14;
    if (b.kind === 2) {
      const H = 0.4 + 0.3 * hash01(b.id, 3);
      let gmax = gc;
      for (let q = 0; q < 8; q++) gmax = Math.max(gmax, c.g(cx + Math.cos(q * 0.785) * R, cz + Math.sin(q * 0.785) * R));
      const psi = hash01(b.id, 7) * 6.28;
      const rim = (x: number, z: number): number => gmax + H * (0.92 + 0.14 * hash01(Math.round(x * 100), Math.round(z * 100)));
      const o = {
        cx, cz, n: 8, turn, id: b.id, vary: 0.18, kind: "bark" as const,
        moss: (_i: number, _j: number, a: number) => 0.05 + 0.45 * Math.max(0, Math.cos(a - psi)),
        rings: [
          { rx: R * 1.15, rz: R * 1.15, y: (x: number, z: number) => c.g(x, z) - 0.1 },
          { rx: R * 1.02, rz: R * 1.02, y: () => gmax + 0.4 * H },
          { rx: R * 0.92, rz: R * 0.92, y: rim },
        ],
      };
      lump(c.b, o);
      // The top: red-brown and crumbled, dished a little.
      const top: Vec3[] = [];
      for (let q = 0; q < 8; q++) {
        const a = turn + (q / 8) * Math.PI * 2;
        const vary = 1 + 0.12 * (hash01(b.id, 100 + q) * 2 - 1);
        const x = cx + Math.cos(a) * R * 0.92 * vary;
        const z = cz + Math.sin(a) * R * 0.92 * vary;
        top.push([x, rim(x, z), z]);
      }
      face(c.b, top, [0, 1, 0], toneOf("top", b.id), 0.15, 0.4);
      c.tally.stumps++;
    } else {
      const S = 0.4 + 0.5 * hash01(b.id, 3);
      const R2 = S / 2;
      lump(c.b, {
        cx, cz, n: 8, turn, id: b.id, vary: 0.14, kind: "stone",
        moss: (i) => (i >= 2 ? 0.35 + 0.25 * hash01(b.id, 8) : 0.15),
        rings: [
          { rx: R2 * 0.9, rz: R2 * 0.9 * (0.75 + 0.25 * hash01(b.id, 4)), y: (x: number, z: number) => c.g(x, z) - 0.12 },
          { rx: R2 * 1.05, rz: R2 * 1.05 * (0.75 + 0.25 * hash01(b.id, 4)), y: () => gc + 0.22 * S },
          { rx: R2 * 0.62, rz: R2 * 0.62 * (0.75 + 0.25 * hash01(b.id, 4)), y: () => gc + 0.42 * S },
          { rx: 0, rz: 0, y: () => gc + 0.5 * S },
        ],
      });
      c.tally.boulders++;
    }
    return;
  }
  c.tally.skipped++;
}

/** The clutter of the stations `from` to `to` of a piece, laid into `b` in slices of the scheduler. */
export function* clutterSlices(seed: number, piece: PathPiece, from: number, to: number, b: MeshBuilder, tally: Tally = newTally(), only = CL_ALL): Slices {
  const f = frameOf(piece);
  if (f.n < 2 || to <= from) return;
  const sched = scheduleOf(f, piece);
  const s0 = f.s[from] as number;
  const s1 = f.s[to] as number;
  const last = to === f.n - 1;
  const inChunk = (s: number): boolean => s >= s0 && (s < s1 || (last && s <= s1));
  const steps = sched.steps.filter((p) => inChunk(p.s));
  const blocks = sched.blocks.filter((p) => inChunk(p.s));
  if (sched.stones.length === 0 && steps.length === 0 && blocks.length === 0) return;
  const c: Ctx = {
    seed, piece, f, b, g: (x, z) => elevationSampleAt(seed, x, z).h,
    trees: treesNear(seed, piece, Math.max(0, from - 4), Math.min(f.n - 1, to + 4), 9),
    from, to, tally, near: { d: 0, half: 0, along: 0, seg: 0 }, spot: { x: 0, z: 0, tx: 0, tz: 0, half: 0, slope: 0, k: 0 },
  };
  yield;
  if ((only & CL_STEPS) !== 0) stepsOf(c, steps);
  if (sliceDue()) yield;
  if ((only & CL_STONES) !== 0) treadStones(c, sched, sched.steps);
  if (sliceDue()) yield;
  if ((only & CL_ROOTS) !== 0) roots(c);
  if (sliceDue()) yield;
  for (const blk of (only & CL_SIDE) !== 0 ? blocks : []) {
    sideItem(c, blk);
    if (sliceDue()) yield;
  }
  if ((only & CL_FRINGE) !== 0) fringeBits(c);
}
