import type { Kind, Leg, Night } from "../../sim/ascent/types.js";
import type { RoutePoint } from "./passage.js";

/**
 * The Ascent's generated night cut into trips the walk can play: the dock, one trip per lantern (out and back), the road home.
 * Pure: no engine, no DOM, no random.
 */
export type TripId = "dock" | 0 | 1 | 2 | "home";
/** A light on a trip's route, in route order. `lantern` is its number in the night; absent for the crossroads. */
export type TripLight = { readonly x: number; readonly z: number; readonly path: number; readonly lantern?: 0 | 1 | 2 };
/** A stretch or point of the night's data carried onto the trip's route (metres along it). `part` says which leg it came from. */
export type TripGround = { readonly from: number; readonly to: number; readonly part: "out" | "back" | "home" };
export type TripSlot = { readonly path: number; readonly kinds: readonly (Kind | null)[]; readonly part: "dock" | "out" | "back" | "home" };
export type Trip = {
  readonly id: TripId; readonly route: RoutePoint[]; readonly length: number;
  /** Where the lantern stands on the route (a lantern trip), else -1. Past it, the way she came is fog when `loop`. */
  readonly turn: number; readonly loop: boolean;
  readonly lights: readonly TripLight[]; readonly grounds: readonly TripGround[]; readonly slots: readonly TripSlot[];
  /** Metres from the crossroads that this trip's route shares with a lower-numbered lantern trip's (0 if none). */
  readonly shared: number;
};

/** Route points every 4 m at most along a polyline of x,z pairs. */
export function routePoints(pts: readonly number[]): RoutePoint[] {
  const result: RoutePoint[] = [{ x: pts[0]!, z: pts[1]!, path: 0 }];
  for (let i = 2; i < pts.length; i += 2) {
    const a = result.at(-1)!;
    const dx = pts[i]! - a.x, dz = pts[i + 1]! - a.z;
    const length = Math.sqrt(dx * dx + dz * dz);
    const steps = Math.max(1, Math.ceil(length / 4));
    for (let j = 1; j <= steps; j++) {
      const t = j / steps;
      result.push({ x: a.x + t * dx, z: a.z + t * dz, path: a.path + t * length });
    }
  }
  return result;
}

const LIGHT_NEAR = 3, LIGHT_EDGE = 12, LIGHT_CLEAR = 12, SHARE_TOLERANCE = 1.5, SHARE_STEP = 0.5, SHARE_REACH = 15, SHARE_LEAST = 8;
const CHOOSE_REACH = 14, CHOOSE_SWITCH = 0.7, CHOOSE_RANGE = 8;

const polyLen = (pts: readonly number[]): number => {
  let s = 0;
  for (let i = 2; i < pts.length; i += 2) s += Math.hypot(pts[i]! - pts[i - 2]!, pts[i + 1]! - pts[i - 1]!);
  return s;
};

/** Nearest point of a polyline (x,z pairs) to p: its distance and how far along it. */
function nearest(pts: readonly number[], x: number, z: number): { d: number; at: number } {
  let best = Infinity, bestAt = 0, run = 0;
  for (let i = 2; i < pts.length; i += 2) {
    const ax = pts[i - 2]!, az = pts[i - 1]!, dx = pts[i]! - ax, dz = pts[i + 1]! - az;
    const len = Math.hypot(dx, dz);
    const t = len > 0 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (len * len))) : 0;
    const d = Math.hypot(x - (ax + t * dx), z - (az + t * dz));
    if (d < best) { best = d; bestAt = run + t * len; }
    run += len;
  }
  return { d: best, at: bestAt };
}

function at(route: readonly RoutePoint[], path: number): { x: number; z: number } {
  const last = route.length - 1;
  if (path <= 0) return route[0]!;
  if (path >= route[last]!.path) return route[last]!;
  let lo = 0, hi = last;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (route[m]!.path <= path) lo = m; else hi = m; }
  const a = route[lo]!, b = route[hi]!;
  const t = b.path > a.path ? (path - a.path) / (b.path - a.path) : 0;
  return { x: a.x + t * (b.x - a.x), z: a.z + t * (b.z - a.z) };
}

type Raw = { id: TripId; route: RoutePoint[]; length: number; turn: number; loop: boolean; lights: TripLight[]; grounds: TripGround[]; slots: TripSlot[]; shared: number };

function carry(leg: Leg, walked: number, offset: number, part: "dock" | "out" | "back" | "home", into: Raw): void {
  const k = leg.way.length > 0 ? walked / leg.way.length : 1;
  if (leg.ground && part !== "dock") into.grounds.push({ from: leg.ground.from * k + offset, to: leg.ground.to * k + offset, part });
  for (const s of leg.slots) into.slots.push({ path: s.path * k + offset, kinds: s.kinds, part });
}

export function tripsFor(night: Night, walk: (pts: readonly number[]) => readonly number[]): Trip[] {
  const leg = (id: string): Leg => night.legs.find((l) => l.id === id)!;
  const cross = { x: night.cross.x, z: night.cross.z };
  const raws: Raw[] = [];

  const dock = leg("dock"), dockPts = walk(dock.way.pts);
  const dockRoute = routePoints(dockPts);
  const dr: Raw = { id: "dock", route: dockRoute, length: dockRoute.at(-1)!.path, turn: -1, loop: false, lights: [], grounds: [], slots: [], shared: 0 };
  dr.lights.push({ ...cross, path: dr.length });
  carry(dock, polyLen(dockPts), 0, "dock", dr);
  raws.push(dr);

  for (const K of [0, 1, 2] as const) {
    const out = leg(`out${K}`), back = leg(`back${K}`);
    const outPts = walk(out.way.pts), backPts = walk(back.way.pts);
    const outLen = polyLen(outPts), backLen = polyLen(backPts);
    // The back way starts where the out way ends: if `walk` left a gap, the back way is carried over by it (its length is kept), never bridged.
    const gx = outPts.at(-2)! - backPts[0]!, gz = outPts.at(-1)! - backPts[1]!;
    const back2 = backPts.map((v, i) => v + (i % 2 === 0 ? gx : gz));
    const all = [...outPts, ...back2.slice(2)];
    const route = routePoints(all);
    const length = route.at(-1)!.path;
    const r: Raw = { id: K, route, length, turn: outLen, loop: night.lanterns[K].loop, lights: [], grounds: [], slots: [], shared: 0 };
    const lit: TripLight[] = [{ x: night.lanterns[K].x, z: night.lanterns[K].z, path: outLen, lantern: K }];
    for (const j of [0, 1, 2] as const) {
      if (j === K) continue;
      let found: TripLight | null = null, bestD = Infinity;
      for (const [pts, len, off] of [[outPts, outLen, 0], [back2, backLen, outLen]] as const) {
        const n = nearest(pts, night.lanterns[j].x, night.lanterns[j].z);
        if (n.d <= LIGHT_NEAR && n.at > LIGHT_EDGE && n.at < len - LIGHT_EDGE && n.d < bestD) {
          bestD = n.d;
          found = { x: night.lanterns[j].x, z: night.lanterns[j].z, path: off + n.at, lantern: j };
        }
      }
      if (found) lit.push(found);
    }
    lit.push({ ...cross, path: length });
    r.lights = lit.sort((a, b) => a.path - b.path);
    carry(out, outLen, 0, "out", r);
    carry(back, backLen, outLen, "back", r);
    raws.push(r);
  }

  const home = leg("home"), homePts = walk(home.way.pts);
  const hr0 = routePoints(homePts);
  const hr: Raw = { id: "home", route: hr0, length: hr0.at(-1)!.path, turn: -1, loop: false, lights: [], grounds: [], slots: [], shared: 0 };
  carry(home, polyLen(homePts), 0, "home", hr);
  raws.push(hr);

  // Shared starts, and the grounds that straddle one (dropped from both).
  const lanterns = [raws[1]!, raws[2]!, raws[3]!];
  const refs: (Raw | null)[] = [null, null, null];
  for (let b = 1; b < 3; b++) {
    const B = lanterns[b]!;
    for (let a = 0; a < b; a++) {
      const A = lanterns[a]!;
      const limit = Math.min(A.length, B.length);
      let s = 0;
      for (let p = SHARE_STEP; p <= limit; p += SHARE_STEP) {
        const u = at(A.route, p), v = at(B.route, p);
        if (Math.hypot(u.x - v.x, u.z - v.z) > SHARE_TOLERANCE) break;
        s = p;
      }
      if (s < SHARE_LEAST) s = 0;
      if (s > B.shared) { B.shared = s; refs[b] = A; }
      if (s > 0) {
        for (const T of [A, B]) T.grounds = T.grounds.filter((g) => !(g.from < s && g.to > s));
      }
    }
  }
  // B takes A's slots and grounds over the stretch they share.
  for (let b = 1; b < 3; b++) {
    const B = lanterns[b]!, A = refs[b];
    if (!A) continue;
    const upto = B.shared + SHARE_REACH;
    // Straddlers of the lower-numbered trip are already gone from A; B's own that start in the stretch are replaced.
    const copied = A.grounds.filter((g) => g.from < upto);
    B.grounds = [...copied, ...B.grounds.filter((g) => g.from >= upto && !copied.some((c) => g.from < c.to && g.to > c.from))];
    B.slots = [...A.slots.filter((s) => s.path < upto), ...B.slots.filter((s) => s.path >= upto)];
  }

  return raws.map((r): Trip => {
    const slots = r.slots.filter((s) =>
      !r.grounds.some((g) => s.path >= g.from && s.path <= g.to) && !r.lights.some((l) => Math.abs(l.path - s.path) < LIGHT_CLEAR));
    return { id: r.id, route: r.route, length: r.length, turn: r.turn, loop: r.loop, lights: r.lights, grounds: r.grounds, slots, shared: r.shared };
  });
}

/** The trips she may take from the crossroads with these lanterns lit: lantern trips of unlit lanterns, or only "home" when all three are lit. */
export function candidates(trips: readonly Trip[], lit: readonly boolean[]): Trip[] {
  if (lit.length >= 3 && lit[0] && lit[1] && lit[2]) return trips.filter((t) => t.id === "home");
  return trips.filter((t) => typeof t.id === "number" && !lit[t.id]);
}

/** Distance from p to the route's polyline over the segments that start before `reach` metres. */
function routeDistance(route: readonly RoutePoint[], p: { x: number; z: number }, reach: number): number {
  let best = Infinity;
  for (let i = 1; i < route.length; i++) {
    const a = route[i - 1]!, b = route[i]!;
    if (a.path >= reach) break;
    const dx = b.x - a.x, dz = b.z - a.z, len2 = dx * dx + dz * dz;
    const t = len2 > 0 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / len2)) : 0;
    best = Math.min(best, Math.hypot(p.x - (a.x + t * dx), p.z - (a.z + t * dz)));
  }
  return best;
}

/**
 * Which candidate she is on: the one whose route is nearest `p`, keeping `held` unless another is nearer by more than 0.7 m. Every candidate other
 * than `held` is measured over the same stretch of its route: up to the largest `shared` among the candidates + 14 m; `held` over its whole route, so it is kept
 * while she walks on. Null inside `radius` of the crossroads when none is held, and when no candidate is within 8 m.
 */
export function choose(cands: readonly Trip[], p: { x: number; z: number }, held: Trip | null, radius: number): Trip | null {
  if (cands.length === 0) return null;
  const start = cands[0]!.route[0]!;
  if (!held && Math.hypot(p.x - start.x, p.z - start.z) < radius) return null;
  const reach = Math.max(...cands.map((t) => t.shared)) + CHOOSE_REACH;
  let best: Trip | null = null, bestD = Infinity, heldD = Infinity;
  for (const t of cands) {
    const d = routeDistance(t.route, p, t === held ? Infinity : reach);
    if (t === held) heldD = d;
    if (d < bestD) { bestD = d; best = t; }
  }
  if (bestD > CHOOSE_RANGE) return null;
  if (held && heldD <= bestD + CHOOSE_SWITCH && heldD <= CHOOSE_RANGE) return held;
  return best;
}
