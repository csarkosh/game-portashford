/**
 * A generated night checked against the town's real ground. `ok` means: every leg walks clear of what `standsClear` knows (and not by long detours),
 * every lantern has a place to stand (under its real lamp where it has one), no lantern is near the dock or home leg, no two lights run together,
 * and the game's cover maker can cover each ground. It does NOT prove the ground's cover against the monster's real spots, nor anything about the
 * eyes' windows: those are the walk's own checks when the night is played. Plain strings, one per fault, naming the leg or lantern.
 */
import type { Night } from "../sim/ascent/types";
import { standsClear, walkableWay } from "../game/coldOpen/home.js";
import { coverFor, reachOf, SHARE } from "../game/coldOpen/cover.js";
import { netFor, nightFor } from "./nightNet";
import { LAMP_RADIUS } from "../game/town/watchLights.js";
import type { RoutePoint } from "../game/coldOpen/passage.js";
import type { Ground } from "../game/coldOpen/searchGround.js";

export type Proof = { readonly ok: boolean; readonly faults: readonly string[]; readonly arms: number; readonly length: number; readonly loops: number };

/** Route points every 4 m or less along a polyline, as the walk makes its own (`walkHome.ts`). */
function routePoints(pts: readonly number[]): RoutePoint[] {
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

/** The faults of a night's own shape and spacing, which need no town: a zero-length leg, equal consecutive points, a lantern within 15 m of the dock or home leg. */
export function shapeFaults(night: Night): string[] {
  const faults: string[] = [];
  for (const leg of night.legs) {
    const p = leg.way.pts;
    if (leg.way.length <= 0 || p.length < 4) faults.push(leg.id + ": the leg has no length");
    for (let i = 2; i + 1 < p.length; i += 2) {
      if (p[i] === p[i - 2] && p[i + 1] === p[i - 1]) { faults.push(leg.id + ": two equal consecutive points at " + i / 2); break; }
    }
  }
  for (const id of ["dock", "home"] as const) {
    const leg = night.legs.find(l => l.id === id);
    if (!leg) continue;
    const p = leg.way.pts;
    night.lanterns.forEach((l, k) => {
      let near = false;
      for (let i = 0; i + 3 < p.length && !near; i += 2) {
        const dx = p[i + 2]! - p[i]!, dz = p[i + 3]! - p[i + 1]!;
        const n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 2));
        for (let j = 0; j <= n && !near; j++) near = Math.hypot(p[i]! + (dx * j) / n - l.x, p[i + 1]! + (dz * j) / n - l.z) < LANTERN_OFF;
      }
      if (near) faults.push("lantern " + k + " stands within " + LANTERN_OFF + " m of the " + id + " leg");
    });
  }
  return faults;
}

/** How far a lantern keeps from the dock leg and the road home (metres). */
const LANTERN_OFF = 15;
/** The most a leg's walkable way may exceed its night length before its ground, slots and dread move too far. */
const DETOUR_MOST = 1.25;

export function proveNight(seed: number, night: Night): Proof {
  const faults: string[] = [];
  const stands = (x: number, z: number): boolean => standsClear(seed, x, z);
  const streetLamps = netFor(seed)?.lamps ?? [];
  // Where each lantern's light is: its street lamp's lens, else the point on the street.
  night.lanterns.forEach((l, k) => { if (l.lamp >= 0 && !streetLamps[l.lamp]) faults.push("lantern " + k + " stands under lamp " + l.lamp + ", which this town's net does not have"); });
  const lamps = night.lanterns.map(l => (l.lamp >= 0 && streetLamps[l.lamp] ? streetLamps[l.lamp]! : { x: l.x, z: l.z }));
  faults.push(...shapeFaults(night));
  const lit = [night.cross, ...lamps];
  const ways = new Map<string, { pts: number[]; route: RoutePoint[] }>();

  for (const leg of night.legs) {
    const made = walkableWay(seed, leg.way.pts);
    if (!made.clear) faults.push(leg.id + ": the leg does not walk clear of what stands on it");
    const route = routePoints(made.pts);
    if (leg.way.length > 0 && route.at(-1)!.path > DETOUR_MOST * leg.way.length) {
      faults.push(leg.id + ": the walkable way is " + (route.at(-1)!.path / leg.way.length).toFixed(2) + " times the leg's length (over " + DETOUR_MOST + ")");
    }
    ways.set(leg.id, { pts: made.pts, route });
  }

  // The crossroads: a place to stand within 3 m of its point.
  const ring: [number, number][] = [[0, 0]];
  for (const r of [1.5, 3]) for (const [ux, uz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [0.7071, 0.7071], [-0.7071, 0.7071], [0.7071, -0.7071], [-0.7071, -0.7071]] as const) ring.push([ux * r, uz * r]);
  if (!ring.some(([dx, dz]) => stands(night.cross.x + dx, night.cross.z + dz))) faults.push("the crossroads has no clear place to stand within 3 m");

  night.lanterns.forEach((lantern, k) => {
    const mine = ways.get("out" + k)!.route;
    // A place to stand: the lantern's point on the street, or a point within 3 m of it along its leg, standing clear; under a lamp, the lamp stays within the light.
    let found = false;
    const lampAt = lantern.lamp >= 0 ? lamps[k] : undefined;
    const end = mine.at(-1)!.path;
    for (let q = end; q >= Math.max(0, end - 3) && !found; q -= 0.5) {
      const p = at(mine, q);
      if (!stands(p.x, p.z)) continue;
      if (lampAt && Math.hypot(p.x - lampAt.x, p.z - lampAt.z) >= LAMP_RADIUS) continue;
      found = true;
    }
    if (!found) faults.push("out" + k + ": lantern " + k + " has no clear place to stand" + (lampAt ? " within " + LAMP_RADIUS + " m of its lamp" : ""));
  });

  for (const leg of night.legs) {
    if (!leg.ground) continue;
    const { route } = ways.get(leg.id)!;
    // The ground sits on the night's own leg, so its range is scaled onto the walkable way (which is a little longer where it goes round something).
    const total = route.at(-1)!.path;
    const scale = total / leg.way.length;
    const ground: Ground = { index: 0, leg: 1, from: leg.ground.from * scale, to: leg.ground.to * scale, spots: [] };
    const pieces = coverFor(night.seed, route, [ground], stands, lamps, LAMP_RADIUS, []);
    const { share } = reachOf(pieces, ground);
    if (share < SHARE) faults.push(leg.id + ": cover reaches " + (share * 100).toFixed(1) + "% of its ground, the game needs " + SHARE * 100 + "%");
  }

  const apart = 2 * LAMP_RADIUS;
  for (let i = 0; i < lit.length; i++) {
    for (let j = i + 1; j < lit.length; j++) {
      if (Math.hypot(lit[i]!.x - lit[j]!.x, lit[i]!.z - lit[j]!.z) < apart) {
        faults.push((i ? "lantern " + (i - 1) : "the crossroads") + " and " + (j ? "lantern " + (j - 1) : "the crossroads") + " stand inside each other's light (under " + apart + " m)");
      }
    }
  }

  let loops = 0;
  for (const l of night.lanterns) if (l.loop) loops++;
  return { ok: faults.length === 0, faults, arms: night.arms, length: night.length, loops };
}

function at(route: RoutePoint[], path: number): { x: number; z: number } {
  const i = route.findIndex(p => p.path >= path);
  if (i < 0) return route.at(-1)!;
  if (i === 0) return route[0]!;
  const a = route[i - 1]!, b = route[i]!;
  const t = (path - a.path) / (b.path - a.path || 1);
  return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t };
}

/** The longest night a run plays (metres): a town is screened against the same bound. */
export const NIGHT_LONGEST = 1600;
/** How many run numbers a run tries, from its own, before it gives up on the town. */
export const NIGHT_TRIES = 8;

/** The night a run plays: the first of run numbers `layout`, `layout + 1`, … (`NIGHT_TRIES` of them, as unsigned 32-bit) whose night exists, proves ok and is no longer than `NIGHT_LONGEST`; null if none. */
export function playableNight(seed: number, layout: number): { night: Night; layout: number; proof: Proof } | null {
  for (let i = 0; i < NIGHT_TRIES; i++) {
    const run = (layout + i) >>> 0;
    const night = nightFor(seed, run);
    if (!night) continue;
    const proof = proveNight(seed, night);
    if (proof.ok && night.length <= NIGHT_LONGEST) return { night, layout: run, proof };
  }
  return null;
}
