/**
 * A site's fence, as pure geometry: each wall edge of a site's cells (and each piece of wall beside a gateway) is the live game's perimeter fence, in the site's theme (survey A1, `yards.ts`'
 * `perimeter`): the old mill's weathered boards on timber rails, the stone well's iron posts with copper collars on mossy stone, the sexton's lodge's iron railing of spiked rods on mossy stone, with
 * block posts. The rules' wall is a line (the walker is held `BODY_R` off it on each side, and `BODY_R` from the end of it beside a gateway), so the fence is centred on that line and is no wider than the
 * foot rail (0.37 m) at eye height; a post that stands at the end of a run or at a corner is set back or in until a ball of `EYE_CLEAR` about each of its corners is inside the ground the walk keeps a body off, which keeps `EYE_CLEAR` (`clearance.ts`).
 * Gateways are left empty: their frames and leaves are the gates'. Nothing here touches the GPU (`siteParts.ts`).
 */
import type { MeshArrays, Vec3 } from "../town/meshBuilder.js";
import type { Point } from "../../wood/region.js";
import { GATE_HALF, segDist } from "../../wood/world/geom.js";
import { BODY_R } from "../../wood/world/step.js";
import { KIND, stream } from "../../wood/world/rand.js";
import type { Area, Theme, World } from "../../wood/world/types.js";
import { EYE_CLEAR, type Footprint } from "./clearance.js";
import { joinArrays } from "./church.js";
import { Joinery, worldMapper, type Kind } from "./joinery.js";
import { nightFor } from "./night.js";
import { edgeLine, siteFrame, sitePoint } from "./siteFrame.js";

/** The perimeter pieces every site shares (survey A1): the foot rail 0.37 across and 0.54 high at y 0.17, the two rails 0.09 high by 0.12 across at y 0.58 and 1.36, the corner and gate posts 0.35 across and 2.19 high at y 0.94 with a cap 0.46 across and 0.138 high at y 2.04. */
export const FOOT = { across: 0.37, high: 0.54, y: 0.17 } as const;
export const RAIL = { ys: [0.58, 1.36], high: 0.09, across: 0.12 } as const;
export const POST = { across: 0.35, high: 2.19, y: 0.94, cap: { across: 0.46, high: 0.138, y: 2.04 } } as const;
/** The live yards' iron and copper colours (`yards.ts:10-11`). */
export const SITE_IRON = 0x57463a;
export const SITE_COPPER = 0xa3582d;

/** What a site's uprights are, by theme (survey A1). Mill: boards `across` thick, as wide as their share of the run less `gap`, 1.45 + `spread` * rng high, rolled by up to `roll` rad. Well: iron posts r 0.07 from 0.3 to 1.44 on every 4th bar, each with a copper collar r 0.097 from 1.25 to 1.40. Lodge: iron rods r 0.026 from 0.38 to 1.55 + 0.21 * rng, each with a spike r 0.063 over 0.19. */
export const FENCE = {
  mill: { foot: "timber", rail: "timber", spacing: 0.24, board: { across: 0.073, base: 1.45, spread: 0.46, roll: 0.012, gap: 0.015 }, post: "timber", cap: "iron" },
  well: { foot: "lichen", rail: "iron", spacing: 0.32, bar: { every: 4, r: 0.07, from: 0.3, to: 1.44, collar: { r: 0.097, from: 1.25, to: 1.4 } }, post: "block", cap: "lichen" },
  lodge: { foot: "lichen", rail: "iron", spacing: 0.32, rod: { r: 0.026, from: 0.38, base: 1.55, spread: 0.21, spike: { r: 0.063, high: 0.19 } }, post: "block", cap: "lichen" },
} as const satisfies Record<Theme, unknown>;

/** The ball about a post's corner that must be inside the places the walk keeps a body out of (`BODY_R` of the wall's line, round its free ends): `EYE_CLEAR` and a hair, so that no place a walker's centre can stand is nearer than `EYE_CLEAR`. */
const BALL = EYE_CLEAR + 0.005;
const BALL_POINTS = 48;
/** The search for where a post stands: steps of this many metres, up to this far. */
const POST_STEP = 0.005;
const POST_MAX = 0.35;
const FENCE_SALT = 8601;
const EPS = 1e-6;

export type Run = { a: Point; b: Point; out: Point; ends: [boolean, boolean] };

type Piece = { u0: number; u1: number; line: number; alongU: boolean; out: Point; g0: boolean; g1: boolean };

/** The wall pieces of an area as the rules make them solid: each wall edge whole, and each gateway's edge as two pieces of `edge / 2 - GATE_HALF` either side of the gap (the walk's own, `walk.ts`). */
function wallPieces(area: Area): { a: Point; b: Point; out: Point; gate: [boolean, boolean] }[] {
  const cells = area.layout.cells;
  const DU = [0, 1, 0, -1], DV = [1, 0, -1, 0];
  const out: { a: Point; b: Point; out: Point; gate: [boolean, boolean] }[] = [];
  cells.forEach((c, ci) => {
    for (let s = 0; s < 4; s++) {
      const nb = cells.findIndex((o) => o.u === c.u + (DU[s] as number) && o.v === c.v + (DV[s] as number));
      if (nb >= 0 && nb < ci) continue;
      const kind = c.edges[s as 0 | 1 | 2 | 3];
      if (kind === "open" && nb >= 0) continue;
      const e = edgeLine(area, ci, s as 0 | 1 | 2 | 3);
      if (kind === "wall" || kind === "open") {
        out.push({ ...e, gate: [false, false] });
        continue;
      }
      const k = (area.cell / 2 - GATE_HALF) / area.cell;
      const dx = e.b.x - e.a.x, dz = e.b.z - e.a.z;
      out.push({ a: e.a, b: { x: e.a.x + dx * k, z: e.a.z + dz * k }, out: e.out, gate: [false, true] });
      out.push({ a: { x: e.b.x - dx * k, z: e.b.z - dz * k }, b: e.b, out: e.out, gate: [true, false] });
    }
  });
  return out;
}

const RUNS = new WeakMap<Area, Run[]>();

/**
 * The fence's runs of an area: one for each stretch of wall the rules make solid, with collinear pieces that touch joined into one (a straight outline of several cells is one run). `out` is the normal out of
 * the cell that owns the stretch's first piece (the outline's outside; for an inner wall, the side of the cell with the lower number). `ends` says whether a post stands at each end: every end is a corner or the
 * end beside a gateway, so both are true.
 */
export function fenceRuns(area: Area): Run[] {
  const cached = RUNS.get(area);
  if (cached !== undefined) return cached;
  const f = siteFrame(area);
  const along = (p: Point, d: Point): number => (p.x - f.origin.x) * d.x + (p.z - f.origin.z) * d.z;
  const pieces: Piece[] = wallPieces(area).map((w) => {
    const au = along(w.a, f.right), bu = along(w.b, f.right), av = along(w.a, f.ahead), bv = along(w.b, f.ahead);
    const alongU = Math.abs(bu - au) > Math.abs(bv - av);
    const flip = alongU ? bu < au : bv < av;
    const [g0, g1] = flip ? [w.gate[1], w.gate[0]] : w.gate;
    return alongU
      ? { alongU, line: av, u0: Math.min(au, bu), u1: Math.max(au, bu), out: w.out, g0, g1 }
      : { alongU, line: au, u0: Math.min(av, bv), u1: Math.max(av, bv), out: w.out, g0, g1 };
  });
  pieces.sort((p, q) => (p.alongU === q.alongU ? (Math.abs(p.line - q.line) > EPS ? p.line - q.line : p.u0 - q.u0) : p.alongU ? -1 : 1));
  const runs: Run[] = [];
  let cur: Piece | undefined;
  const flush = (): void => {
    if (cur === undefined) return;
    const a = cur.alongU ? sitePoint(f, cur.u0, cur.line) : sitePoint(f, cur.line, cur.u0);
    const b = cur.alongU ? sitePoint(f, cur.u1, cur.line) : sitePoint(f, cur.line, cur.u1);
    runs.push({ a, b, out: cur.out, ends: [!cur.g0, !cur.g1] });
  };
  for (const p of pieces) {
    if (cur !== undefined && cur.alongU === p.alongU && Math.abs(cur.line - p.line) < EPS && p.u0 <= cur.u1 + EPS) {
      if (p.u1 > cur.u1 + EPS) cur.g1 = p.g1;
      else if (Math.abs(p.u1 - cur.u1) <= EPS) cur.g1 = cur.g1 || p.g1;
      cur.u1 = Math.max(cur.u1, p.u1);
    }
    else {
      flush();
      cur = { ...p };
    }
  }
  flush();
  RUNS.set(area, runs);
  return runs;
}

const dirOf = (r: Run): { t: Point; len: number } => {
  const len = Math.hypot(r.b.x - r.a.x, r.b.z - r.a.z);
  return { t: { x: (r.b.x - r.a.x) / len, z: (r.b.z - r.a.z) / len }, len };
};

export type Post = { at: Point };

const POSTS = new WeakMap<Area, { posts: Post[]; left: number }>();
function placePosts(area: Area): { posts: Post[]; left: number } {
  const cached = POSTS.get(area);
  if (cached !== undefined) return cached;
  const made = postsFor(area, fenceRuns(area));
  POSTS.set(area, made);
  return made;
}

/** The posts of `runs` standing in `area`'s frame, and how many are left out (not cached: the runs are the caller's, as a test's hand-made ones are). */
export function postsFor(area: Area, runs: readonly Run[]): { posts: Post[]; left: number } {
  const f = siteFrame(area);
  const points: { p: Point; dirs: Point[]; post: boolean }[] = [];
  const at = (p: Point): { p: Point; dirs: Point[]; post: boolean } => {
    let hit = points.find((q) => Math.hypot(q.p.x - p.x, q.p.z - p.z) < 1e-4);
    if (hit === undefined) {
      hit = { p, dirs: [], post: false };
      points.push(hit);
    }
    return hit;
  };
  for (const r of runs) {
    const { t } = dirOf(r);
    const a = at(r.a), b = at(r.b);
    a.dirs.push(t);
    b.dirs.push({ x: -t.x, z: -t.z });
    if (r.ends[0]) a.post = true;
    if (r.ends[1]) b.post = true;
  }
  const half = POST.across / 2;
  // A corner of a post is clear when the ball of `BALL` about it lies in the places a walker's centre cannot stand: each point of the ball's rim (and its centre) is within `BODY_R` of the wall.
  const held = (q: Point): boolean => runs.some((r) => segDist(q, r.a, r.b) < BODY_R - 1e-9);
  const reaches = (c: Point): boolean => {
    for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
      const q = { x: c.x + f.right.x * i * half + f.ahead.x * j * half, z: c.z + f.right.z * i * half + f.ahead.z * j * half };
      if (!held(q)) return false;
      for (let k = 0; k < BALL_POINTS; k++) {
        const a = (k / BALL_POINTS) * Math.PI * 2;
        if (!held({ x: q.x + Math.cos(a) * BALL, z: q.z + Math.sin(a) * BALL })) return false;
      }
    }
    return true;
  };
  const posts: Post[] = [];
  let left = 0;
  for (const { p, dirs } of points.filter((q) => q.post)) {
    let sx = 0, sz = 0;
    for (const d of dirs) { sx += d.x; sz += d.z; }
    const l = Math.hypot(sx, sz);
    // The directions the post is moved along: the walls' sum; where they cancel (a pinch, a straight-through point), the perpendicular of the first wall's direction, both ways. Each is searched in the same steps, up to the same distance.
    const along: Point[] = l < 1e-9 ? [{ x: -(dirs[0] as Point).z, z: (dirs[0] as Point).x }, { x: (dirs[0] as Point).z, z: -(dirs[0] as Point).x }] : [{ x: sx / l, z: sz / l }];
    let at: Point | undefined = reaches(p) ? p : undefined;
    for (const d of along) {
      for (let s = POST_STEP; at === undefined && s <= POST_MAX; s += POST_STEP) {
        const c = { x: p.x + d.x * s, z: p.z + d.z * s };
        if (reaches(c)) at = c;
      }
    }
    if (at === undefined) left++;
    else posts.push({ at });
  }
  return { posts, left };
}

/**
 * Where an area's posts stand: one at each place a run ends that has a post (a corner, a free end beside an open edge, the end of a wall that meets another; not beside a gateway, where the gate's frame stands). A post that would not keep `EYE_CLEAR` from the walker (at a free
 * end, where a walker goes round the end; at the outside of a corner) is moved along the walls it ends (into the corner, or back from the end) by the least step that brings every corner of it inside.
 */
export const fencePosts = (area: Area): Post[] => placePosts(area).posts;
/** How many posts an area leaves out because no place within `POST_MAX` of the point keeps the eye clear (none, on the six seeds). */
export const fencePostsLeft = (area: Area): number => placePosts(area).left;

/** An upright: a board (mill), a rod (lodge) or an iron post (well, every 4th bar) of one run, at `at` along it. */
export type Bar = { at: Point; run: number; height: number; /** a board's width along the run */ width: number; /** a board's lean along the run (rad) */ roll: number };

/**
 * The uprights of an area at a tier. The heights come from the area's own stream and are drawn for every upright of both tiers (the Low tier draws every second board or rod, from the first, so it shows the same
 * heights); a Low board is as wide as its pair so that the silhouette holds. The well's posts (every 4th bar) are all drawn on both tiers.
 */
export function fenceBars(world: World, area: Area, tier: string): Bar[] {
  const low = tier === "low";
  const theme = area.theme;
  const spec = FENCE[theme];
  const rng = stream(world.seed, KIND.glade, FENCE_SALT + area.index);
  const out: Bar[] = [];
  fenceRuns(area).forEach((r, run) => {
    const { t, len } = dirOf(r);
    const n = Math.max(1, Math.ceil(len / spec.spacing));
    const place = (a: number): Point => ({ x: r.a.x + t.x * len * a, z: r.a.z + t.z * len * a });
    for (let j = 0; j < n; j++) {
      if (theme === "mill") {
        const height = FENCE.mill.board.base + FENCE.mill.board.spread * rng();
        const roll = (rng() * 2 - 1) * FENCE.mill.board.roll;
        if (low && j % 2 === 1) continue;
        const pair = low && j + 1 < n;
        out.push({ at: place((j + (pair ? 1 : 0.5)) / n), run, height, width: (pair ? 2 : 1) * (len / n) - FENCE.mill.board.gap, roll });
      } else if (theme === "lodge") {
        const height = FENCE.lodge.rod.base + FENCE.lodge.rod.spread * rng();
        if (low && j % 2 === 1) continue;
        out.push({ at: place((j + 0.5) / n), run, height, width: 0, roll: 0 });
      } else if (j % FENCE.well.bar.every === 0) out.push({ at: place((j + 0.5) / n), run, height: FENCE.well.bar.to, width: 0, roll: 0 });
    }
  });
  return out;
}

/** What of the fence stands at eye height by walkable ground: each run's foot rail (everything else on the run is inside its width) and each post's shaft. */
export function fenceFootprints(_world: World, area: Area): Footprint[] {
  const out: Footprint[] = [];
  for (const r of fenceRuns(area)) {
    const { t, len } = dirOf(r);
    out.push({ kind: "box", centre: { x: (r.a.x + r.b.x) / 2, z: (r.a.z + r.b.z) / 2 }, along: t, halfAlong: len / 2, halfAcross: FOOT.across / 2 });
  }
  const f = siteFrame(area);
  for (const p of fencePosts(area)) out.push({ kind: "box", centre: p.at, along: f.right, halfAlong: POST.across / 2, halfAcross: POST.across / 2 });
  return out;
}

const UP: Vec3 = [0, 1, 0];

/** How far (m) a run's foot rail and rails are set down where another run crosses it, so that the two runs' coplanar faces in the crossing's square do not flicker. */
const CROSS_DROP = 0.001;

/** One horizontal box of a fence: a run's foot rail or one of its two rails, its middle `at`, the run's unit direction `t`, its length `body`, its height `y` (the centre's) and its `high` and `across`. */
export type RailBox = { run: number; name: "foot" | "rail"; at: Point; t: Point; body: number; y: number; high: number; across: number };

/** Whether runs `a` and `b` cross each other in the interior of both (a pinch's or a crossing's point, not a corner nor a T). */
function crosses(a: Run, b: Run): boolean {
  const { t: ta, len: la } = dirOf(a), { t: tb, len: lb } = dirOf(b);
  const det = ta.x * tb.z - ta.z * tb.x;
  if (Math.abs(det) < 1e-9) return false;
  const dx = b.a.x - a.a.x, dz = b.a.z - a.a.z;
  const u = (dx * tb.z - dz * tb.x) / det, v = (dx * ta.z - dz * ta.x) / det;
  return u > EPS && u < la - EPS && v > EPS && v < lb - EPS;
}

/**
 * The foot rail and the two rails of every run, as `fenceGeometry` draws them: each stops `TUCK` short of an end beside a gateway. A run that crosses an earlier one is set down `CROSS_DROP` (only there), so no
 * two boxes share a horizontal face where they overlap.
 */
export function railBoxes(area: Area): RailBox[] {
  const runs = fenceRuns(area);
  const out: RailBox[] = [];
  runs.forEach((r, i) => {
    const { t, len } = dirOf(r);
    const tuck = (r.ends[0] ? 0 : TUCK) + (r.ends[1] ? 0 : TUCK);
    const shift = ((r.ends[0] ? 0 : TUCK) - (r.ends[1] ? 0 : TUCK)) / 2;
    const at = { x: (r.a.x + r.b.x) / 2 + t.x * shift, z: (r.a.z + r.b.z) / 2 + t.z * shift };
    const body = len - tuck;
    const down = runs.slice(0, i).some((q) => crosses(q, r)) ? CROSS_DROP : 0;
    out.push({ run: i, name: "foot", at, t, body, y: FOOT.y - down, high: FOOT.high, across: FOOT.across });
    for (const y of RAIL.ys) out.push({ run: i, name: "rail", at, t, body, y: y - down, high: RAIL.high, across: RAIL.across });
  });
  return out;
}

/** The gain of each surface at a site on a tier: the site's own over the church's (the live tint is the church's, the look values are `night.ts`'s `site`). Shared with the gates. */
export function siteGains(tier: string): Record<Kind, number> {
  const night = nightFor(tier);
  const church = night.church, site = night.site;
  return { timber: site.timber / church.timber, block: site.stone / church.stone, lichen: site.stone / church.stone, roof: 1, iron: site.iron / church.iron };
}

/** How far a run's rails and foot rail stop short of the end beside a gateway, so that their end faces lie inside the frame's post and not on its face (two coplanar faces flicker). */
const TUCK = 0.01;

/** One site's fence as one mesh's arrays: the foot rail, rails, uprights and posts of every run, on the church's four layers. */
export function fenceGeometry(world: World, area: Area, tier: string): MeshArrays {
  const low = tier === "low";
  const night = nightFor(tier);
  const church = night.church, site = night.site;
  const gains = siteGains(tier);
  const copper = gains.iron * site.copper;
  const j = new Joinery(worldMapper, tier, church.lichenWear);
  const spec = FENCE[area.theme];
  const f = siteFrame(area);
  const v3 = (p: Point, y: number): Vec3 => [p.x, y, p.z];
  const sides = low ? 6 : 10;
  const fine = low ? 4 : 6;
  const runs = fenceRuns(area);
  for (const b of railBoxes(area)) {
    const A: [Vec3, Vec3, Vec3] = [[b.t.x, 0, b.t.z], UP, [-b.t.z, 0, b.t.x]];
    if (b.name === "foot") j.box(spec.foot, v3(b.at, b.y), A, [b.body, b.high, b.across], { bottom: false, gain: gains[spec.foot] });
    else j.box(spec.rail, v3(b.at, b.y), A, [b.body, b.high, b.across], { gain: gains[spec.rail], colour: SITE_IRON });
  }
  for (const b of fenceBars(world, area, tier)) {
    const r = runs[b.run] as Run;
    const { t } = dirOf(r);
    if (area.theme === "mill") {
      const cr = Math.cos(b.roll), sr = Math.sin(b.roll);
      const A: [Vec3, Vec3, Vec3] = [[t.x * cr, sr, t.z * cr], [-t.x * sr, cr, -t.z * sr], [-t.z, 0, t.x]];
      j.box("timber", v3(b.at, b.height / 2), A, [b.width, b.height, FENCE.mill.board.across], { bottom: false, gain: gains.timber });
    } else if (area.theme === "lodge") {
      const s = FENCE.lodge.rod;
      j.rod("iron", v3(b.at, s.from), v3(b.at, b.height), s.r, s.r, fine, { gain: gains.iron, colour: SITE_IRON });
      j.rod("iron", v3(b.at, b.height), v3(b.at, b.height + s.spike.high), s.spike.r, 0, fine, { gain: gains.iron, colour: SITE_IRON });
    } else {
      const s = FENCE.well.bar;
      j.rod("iron", v3(b.at, s.from), v3(b.at, s.to), s.r, s.r, sides, { gain: gains.iron, colour: SITE_IRON });
      j.rod("iron", v3(b.at, s.collar.from), v3(b.at, s.collar.to), s.collar.r, s.collar.r, sides, { gain: copper, colour: SITE_COPPER });
    }
  }
  const PA: [Vec3, Vec3, Vec3] = [[f.right.x, 0, f.right.z], UP, [f.ahead.x, 0, f.ahead.z]];
  for (const p of fencePosts(area)) {
    j.box(spec.post, v3(p.at, POST.y), PA, [POST.across, POST.high, POST.across], { bottom: false, gain: gains[spec.post] });
    j.box(spec.cap, v3(p.at, POST.cap.y), PA, [POST.cap.across, POST.cap.high, POST.cap.across], { gain: gains[spec.cap], wear: 0, colour: SITE_IRON });
  }
  return joinArrays([j.mb.finish()]);
}
