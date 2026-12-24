/**
 * What a trip of the Ascent's night holds, made from the night's data and the real town: its eyes (the trials, each on a red pane), its search grounds
 * (their manners) and the night's one cover set. Pure but for the town's `stands` and the panes it is given; no clock, no `Math.random`.
 */
import { hashSeed } from "../../sim/town/rng.js";
import type { Kind } from "../../sim/ascent/types.js";
import type { Watch } from "../town/watchLights.js";
import { LAMP_RADIUS } from "../town/watchLights.js";
import { along, fitPane, type Crossing, type RoutePoint, type Trial } from "./passage.js";
import { fitted } from "./trialFit.js";
import { coverFor, rectDistance, type Cover } from "./cover.js";
import type { Spot } from "./memories.js";
import { spots, withManner, type Ground, type Manner } from "./searchGround.js";
import type { Trip, TripGround, TripId } from "./trips.js";

/** A trial's pane must face the street and be this near its point (metres). */
export const PANE_REACH = 14;
/** How far from a slot's point the row may slide to find its pane (metres of path). */
const PANE_SLIDE = 6;
/** Cover stays this far from every trip's route line (metres), and an eye's row keeps this far from a ground (as `crossings` does). */
const ROUTE_CLEAR = 1.5, GROUND_CLEAR = 6;

const tripNumber = (id: TripId): number => (id === "dock" ? 0 : id === "home" ? 4 : id + 1);
/** The leg a trip's rows and grounds belong to (what `DECKS` and the period of a row read): the dock 0, a lantern trip the lanterns lit (at most 2), the road home 3. */
const legOf = (id: TripId, lit: number): number => (id === "dock" ? 0 : id === "home" ? 3 : Math.min(2, lit));
const PART = { out: 1, back: 2, home: 3 } as const;

const unit = (h: number): number => (h >>> 0) / 4294967296;

/**
 * The grounds of `trip` for a walk that left the crossroads with `lit` lanterns lit: an "out" ground only when lit >= 1 (ruling 5); index unique across the
 * night (trip number * 4 + its place among the trip's grounds, at most four).
 */
export function tripGrounds(trip: Trip, lit: number, layout: number, stands: (x: number, z: number) => boolean): Ground[] {
  const made: Ground[] = [];
  const base = tripNumber(trip.id) * 4;
  trip.grounds.slice(0, 4).forEach((g: TripGround, place) => {
    if (g.part === "out" && lit < 1) return;
    const ground: Ground = { index: base + place, leg: legOf(trip.id, lit), from: g.from, to: g.to, spots: spots(trip.route, g.from, g.to, stands) };
    made.push(withManner(ground, mannerFor(layout, trip.id, g.part, lit), trip.route, stands));
  });
  return made;
}

/**
 * The manner of a ground: the two grounds of one trip differ; "pair" only with lit >= 2 or on the home trip; the home trip's is "pair" or "blocker"; the first
 * ground a run can meet (a way back, lit 0) is "searcher" or "statue". Drawn from `hashSeed(layout, ...)` of the trip and part.
 */
export function mannerFor(layout: number, trip: TripId, part: TripGround["part"], lit: number): Manner {
  const draw = (p: TripGround["part"], pool: readonly Manner[]): Manner =>
    pool[Math.floor(unit(hashSeed(layout, 0x6d6e0000 + tripNumber(trip) * 16 + PART[p])) * pool.length)]!;
  if (part === "home" || trip === "home") return draw("home", ["pair", "blocker"]);
  const wide: readonly Manner[] = lit >= 2 ? ["searcher", "statue", "blocker", "pair"] : ["searcher", "statue", "blocker"];
  const out = draw("out", wide);
  if (part === "out") return out;
  if (lit < 1) return draw("back", ["searcher", "statue"]);
  return draw("back", wide.filter((m) => m !== out));
}

/** What a slot holds when the walk left the crossroads with `lit` lanterns lit: a lantern trip's slot has one kind per lit count; the dock's and the road home's one. */
function kindFor(kinds: readonly (Kind | null)[], lit: number): Kind | null {
  return (kinds.length === 1 ? kinds[0] : kinds[lit]) ?? null;
}

/**
 * The trials of `trip` for `lit`: each slot whose kind for `lit` is not null, fitted to the best red pane as `crossings` fits one, dropped when no pane faces the
 * street within `PANE_REACH` (14) m of the slot's point; then `fitted`. A row is never inside a ground (6 m clear).
 */
export function tripRows(seed: number, trip: Trip, glass: Watch[], lit: number, grounds: readonly Ground[]): Crossing[] {
  const rows: Crossing[] = [];
  if (!glass.length) return rows;
  const leg = legOf(trip.id, lit), tag = hashSeed(seed, 0x74726970 + tripNumber(trip.id));
  trip.slots.forEach((slot, i) => {
    const kind = kindFor(slot.kinds, lit);
    if (kind === null) return;
    const fit = fitPane(trip.route, glass, slot.path, PANE_SLIDE, PANE_REACH);
    if (!fit) return;
    const at = fit.at;
    const a = along(trip.route, at.path - 7), b = along(trip.route, at.path + 7);
    const d = Math.hypot(b.x - a.x, b.z - a.z);
    if (d < 0.1) return;
    if (grounds.some((g) => at.path >= g.from - GROUND_CLEAR && at.path <= g.to + GROUND_CLEAR)) return;
    rows.push({ ...at, kind: kind satisfies Trial, dx: (b.x - a.x) / d, dz: (b.z - a.z) / d, window: fit.window, leg, offset: i * 4.7 + unit(hashSeed(tag, i)) * 3 });
  });
  return fitted(seed, rows, undefined, grounds);
}

type Box = Pick<Cover, "x" | "z" | "ux" | "uz" | "halfLong" | "halfWide">;
function overlap(a: Box, b: Box): boolean {
  const axes = [[a.ux, a.uz], [-a.uz, a.ux], [b.ux, b.uz], [-b.uz, b.ux]] as const;
  const dx = b.x - a.x, dz = b.z - a.z;
  for (const [ax, az] of axes) {
    const ra = a.halfLong * Math.abs(a.ux * ax + a.uz * az) + a.halfWide * Math.abs(-a.uz * ax + a.ux * az);
    const rb = b.halfLong * Math.abs(b.ux * ax + b.uz * az) + b.halfWide * Math.abs(-b.uz * ax + b.ux * az);
    if (Math.abs(dx * ax + dz * az) > ra + rb) return false;
  }
  return true;
}

/** Points every 0.5 m or less along a route. */
function samples(route: readonly RoutePoint[]): { x: number; z: number }[] {
  const out: { x: number; z: number }[] = [];
  for (let i = 1; i < route.length; i++) {
    const a = route[i - 1]!, b = route[i]!, n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.5));
    for (let j = 0; j < n; j++) out.push({ x: a.x + ((b.x - a.x) * j) / n, z: a.z + ((b.z - a.z) * j) / n });
  }
  if (route.length) out.push({ x: route.at(-1)!.x, z: route.at(-1)!.z });
  return out;
}

/**
 * One cover set for the whole night: `coverFor` per trip and lit count that gives it the most grounds (a lantern trip at lit 1, the road home at lit 3, the dock none),
 * then every piece within 1.5 m of any trip's route line, or overlapping an earlier kept piece, is dropped (a shelter's three go together). The cover is made for a
 * ground that may turn out a blocker: its centre is a spot the pieces keep clear of, whatever manner the walk deals.
 */
export function nightCover(seed: number, layout: number, trips: readonly Trip[], stands: (x: number, z: number) => boolean, memories: readonly (Spot | null)[]): Cover[] {
  const lamps = trips.flatMap((t) => t.lights.map((l) => ({ x: l.x, z: l.z })));
  const near = new Map<string, { x: number; z: number; trip: number }[]>();
  const cell = (v: number): number => Math.floor(v / 8);
  trips.forEach((t, n) => {
    for (const p of samples(t.route)) {
      const k = `${cell(p.x)},${cell(p.z)}`, list = near.get(k);
      if (list) list.push({ ...p, trip: n }); else near.set(k, [{ ...p, trip: n }]);
    }
  });
  /** Whether a route (other than trip `except`'s own) passes within `reach` of (x, z). */
  const routeNear = (x: number, z: number, reach: number, except = -1): boolean => {
    for (let i = cell(x - reach); i <= cell(x + reach); i++) for (let j = cell(z - reach); j <= cell(z + reach); j++)
      for (const p of near.get(`${i},${j}`) ?? []) if (p.trip !== except && Math.hypot(p.x - x, p.z - z) < reach) return true;
    return false;
  };
  const made: Cover[] = [];
  trips.forEach((trip, n) => {
    if (trip.id === "dock") return;
    const lit = trip.id === "home" ? 3 : 1;
    const grounds = tripGrounds(trip, lit, layout, stands).map((g) => withManner(g, "blocker", trip.route, stands));
    if (!grounds.length) return;
    // The other trips' routes are no place for a piece's corners: the cover is made to fit round them, and the drop below is only the guard.
    made.push(...coverFor(hashSeed(seed, layout), trip.route, grounds, (x, z) => stands(x, z) && !routeNear(x, z, ROUTE_CLEAR + 0.3, n), lamps, LAMP_RADIUS, memories));
  });
  const onRoute = (c: Cover): boolean => {
    const r = c.halfLong + c.halfWide + ROUTE_CLEAR;
    for (let i = cell(c.x - r); i <= cell(c.x + r); i++) for (let j = cell(c.z - r); j <= cell(c.z + r); j++)
      for (const p of near.get(`${i},${j}`) ?? []) if (rectDistance(c, p.x, p.z) < ROUTE_CLEAR) return true;
    return false;
  };
  // Pieces of one group stand or fall together. Each trip's pieces come as a run of the list with groups numbered from 0, so a group is a run of equal group and ground.
  const kept: Cover[] = [];
  let at = 0;
  while (at < made.length) {
    let end = at + 1;
    while (end < made.length && made[end]!.group === made[at]!.group && made[end]!.ground === made[at]!.ground) end++;
    const group = made.slice(at, end);
    at = end;
    if (group.some(onRoute) || group.some((p) => kept.some((o) => overlap(p, o)))) continue;
    kept.push(...group);
  }
  return kept;
}
