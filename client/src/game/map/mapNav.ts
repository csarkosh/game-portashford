/**
 * Where the player means to go: the destination (one of the four places, or a waypoint the player placed on the map), the waypoints
 * (at most five are kept as flags), and the route kept up to date to the destination. The destination and the waypoints last for the
 * session; they are kept here, in the module, and no storage holds them. Pure: no canvas and no DOM.
 */
import { currentLanguage, tr, trf } from "../../i18n/tr.js";
import type { MapData } from "./mapData.js";
import { MAP_WAYPOINT } from "../words.js";
import { VILLAGE_PLACE, villageOfRoom } from "../../sim/inside/villageRooms.js";
import { advanceRoute, nearRoute, planRoute, planRouteJob, SEARCH_END, type Graph, type Profile, type Route } from "./mapRoute.js";
import type { FrameBudget } from "./mapBudget.js";
import { planWorldRoute, planWorldRouteJob, type RoadWorld } from "./mapRoads.js";
import { shopsOf } from "./mapVillageGeo.js";
import type { Waypoint } from "./mapDraw.js";

/** How many waypoints are kept as flags: the newest replaces the oldest. */
export const MAX_WAYPOINTS = 5;
/** How far the player may be from a route before it is made again, metres; and the least time between two makings, seconds. */
export const OFF_ROUTE = 15, REMAKE_EVERY = 1;
/** Within this of the destination the player has arrived, metres. */
export const ARRIVED = 8;

/**
 * What the player means to go to: a place (by its room's id: the town's, 1 to 5, or a village shop's, `VILLAGE_PLACE` and up) or a waypoint (by its id). A village shop is a `place` whose id is its room's (`villageRooms.ts`), so the save, which holds the
 * destination as it is, writes and reads the same two fields it always did (`parseSave` does not look inside it).
 */
export type Destination = { readonly kind: "place" | "waypoint"; readonly id: number };

export type Nav = {
  /** The world seed the waypoints belong to. */
  seed: number;
  waypoints: Waypoint[];
  dest: Destination | null;
  next: number;
};

export const nav: Nav = { seed: -1, waypoints: [], dest: null, next: 1 };

/**
 * The route to the destination as the map last made it: its length (null with no destination or no route yet) and its mode. Written by
 * the minimap each frame after it brings the route up to date; read by the drive in's watch over the way to the lodging.
 */
export const routeSeen: { metres: number | null; profile: Profile } = { metres: null, profile: "foot" };

/** Forgets everything, for a world of this seed (a different world's flags are no use). */
export function resetNav(seed = -1): void {
  nav.seed = seed;
  nav.waypoints = [];
  nav.dest = null;
  nav.next = 1;
  routeSeen.metres = null;
  routeSeen.profile = "foot";
}

/** Makes the nav the world `seed`'s own, clearing it if it was another's. */
export function navFor(seed: number): Nav {
  if (nav.seed !== seed) resetNav(seed);
  return nav;
}

export function chooseDestination(kind: "place" | "waypoint", id: number): void {
  nav.dest = { kind, id };
}

export function clearDestination(): void {
  nav.dest = null;
}

/** Puts a flag at a point and makes it the destination; with five already the oldest goes. */
export function placeWaypoint(x: number, z: number): Waypoint {
  const w: Waypoint = { id: nav.next++, x, z };
  nav.waypoints = [...nav.waypoints, w];
  while (nav.waypoints.length > MAX_WAYPOINTS) nav.waypoints = nav.waypoints.slice(1);
  nav.dest = { kind: "waypoint", id: w.id };
  return w;
}

/**
 * Puts a flag at a village's centre and makes it the destination, after taking away every earlier flag that lies at a village's centre
 * (`atVillage` says whether a point does): the flags a village's row put do not pile up, while a flag the player put by hand elsewhere stays.
 */
export function placeVillageFlag(x: number, z: number, atVillage: (x: number, z: number) => boolean): Waypoint {
  nav.waypoints = nav.waypoints.filter((w) => !atVillage(w.x, w.z));
  return placeWaypoint(x, z);
}

/** Takes a flag away; if it was the destination there is none. */
export function removeWaypoint(id: number): void {
  nav.waypoints = nav.waypoints.filter((w) => w.id !== id);
  if (nav.dest !== null && nav.dest.kind === "waypoint" && nav.dest.id === id) nav.dest = null;
}

/** A copy of what the nav holds, to put back (a double click undoes the flag its first click placed). */
export function saveNav(): Pick<Nav, "waypoints" | "dest"> {
  return { waypoints: nav.waypoints, dest: nav.dest };
}

export function restoreNav(saved: Pick<Nav, "waypoints" | "dest">): void {
  nav.waypoints = saved.waypoints;
  nav.dest = saved.dest;
}

/** Village shops chosen as destinations, by room id, as found: the door's point and name (kept for the seed they were found for); a village whose record cannot be made yet is asked again after `GOAL_RETRY` calls. */
const SHOP_GOALS = new Map<number, { x: number; z: number; name: string } | null>();
let shopGoalsSeed = NaN;
let shopGoalWait = 0;
export const GOAL_RETRY = 60;

function shopGoal(seed: number, id: number): { x: number; z: number; name: string } | null {
  if (shopGoalsSeed !== seed) {
    SHOP_GOALS.clear();
    shopGoalsSeed = seed;
    shopGoalWait = 0;
  }
  const kept = SHOP_GOALS.get(id);
  if (kept !== undefined) return kept;
  if (shopGoalWait > 0) {
    shopGoalWait--;
    return null;
  }
  const at = villageOfRoom(seed, { id });
  if (at === null) {
    shopGoalWait = GOAL_RETRY;
    return null;
  }
  const shop = shopsOf(at.village).find((s) => s.place === id);
  const goal = shop === undefined ? null : { x: shop.x, z: shop.z, name: tr(shop.name) };
  SHOP_GOALS.set(id, goal);
  return goal;
}

/** The destination as a point and a name, or null for none. */
export function goalOf(data: MapData, villageAt?: (x: number, z: number) => string | null): { x: number; z: number; name: string } | null {
  const d = nav.dest;
  if (d === null) return null;
  if (d.kind === "place" && d.id >= VILLAGE_PLACE) return shopGoal(data.seed, d.id);
  if (d.kind === "place") {
    const p = data.places.find((q) => q.id === d.id);
    return p === undefined ? null : { x: p.x, z: p.z, name: p.name };
  }
  const w = nav.waypoints.find((q) => q.id === d.id);
  if (w === undefined) return null;
  // A flag within `VILLAGE_FLAG_NEAR` of a known village's centre (the one a village's row in the phone's list puts) is called by the village's name, worked out here from the flag's place and what the index knows: nothing more is kept or saved.
  const village = villageAt === undefined ? null : villageAt(w.x, w.z);
  return { x: w.x, z: w.z, name: village ?? tr(MAP_WAYPOINT) };
}

/** A flag this near a known village's centre is called by its name, metres. */
export const VILLAGE_FLAG_NEAR = 60;

/** A distance as the slim line says it: to 5 m under 100, to 10 m under a kilometre, then in tenths of a kilometre. */
export function formatDistance(m: number): string {
  if (m < 100) return trf("{d} m", { d: Math.max(0, Math.round(m / 5) * 5) });
  if (m < 1000) return trf("{d} m", { d: Math.round(m / 10) * 10 });
  // A decimal point or comma as the player's language writes it.
  return trf("{d} km", { d: (Math.round(m / 100) / 10).toLocaleString(currentLanguage(), { minimumFractionDigits: 1, maximumFractionDigits: 1 }) });
}

/** The route to the destination, kept as the player moves. */
export type Tracker = { route: Route | null; key: string; at: number; /** A route being planned in slices (with a frame's budget), and the key it is for. */ job: { readonly gen: Generator<number, Route, void>; readonly key: string } | null };

export function newTracker(): Tracker {
  return { route: null, key: "", at: -Infinity, job: null };
}

/**
 * Brings the route up to date for a player at (`x`, `z`) (the start of a route: a player in a room starts at their building's street door).
 * It is made again at once when the goal or the profile has changed, and when the player is more than `OFF_ROUTE` metres off it (at most once
 * in `REMAKE_EVERY` seconds); otherwise the part already travelled is dropped. `world` makes the roads the route may follow outside the town's data (`mapRoads.ts`; without it the route is the town's streets alone), and `sig` changes when what it would make does (a village's
 * record arriving at the goal). The coast's stretches are about 64 m, so "off the route" is measured against them as in the town. `now` is in seconds. Answers the route, or null with no goal.
 */
export function updateTracker(t: Tracker, g: () => Graph, now: number, x: number, z: number, profile: Profile, goal: { x: number; z: number } | null, world?: () => RoadWorld | null, sig = "", budget?: FrameBudget): Route | null {
  if (goal === null) {
    t.route = null;
    t.key = "";
    t.job = null;
    return null;
  }
  const key = `${goal.x.toFixed(2)},${goal.z.toFixed(2)}|${profile}|${sig}`;
  const remake = (): void => {
    // Outside the town's data the route follows the coast's roads (`mapRoads.ts`); inside it, the streets, as it always did.
    const w = world === undefined ? null : world();
    if (budget !== undefined) {
      // With a frame's budget every search is made in slices (`planRouteJob`, and `planWorldRouteJob` for the roads outside the town, whose legs through the town are searched the same way), a few each frame; the route in hand (if the goal is the same) stays until the new one is done.
      if (t.key !== key) t.route = null;
      t.job = { gen: w === null ? planRouteJob(g(), profile, x, z, goal.x, goal.z) : planWorldRouteJob(w, profile, x, z, goal.x, goal.z), key };
      t.at = now;
      return;
    }
    t.route = w === null ? planRoute(g(), profile, x, z, goal.x, goal.z) : planWorldRoute(w, profile, x, z, goal.x, goal.z);
    t.key = key;
    t.at = now;
  };
  if (t.job !== null && t.job.key !== key) t.job = null;
  if (t.job === null) {
    if (t.route === null || t.key !== key) remake();
    else if (nearRoute(t.route, x, z).d > OFF_ROUTE && now - t.at >= REMAKE_EVERY) remake();
    else advanceRoute(t.route, x, z);
  }
  if (t.job !== null) {
    // A route being planned: its slices until the budget is spent (the first of them in the call that began it).
    const budgeted = budget as FrameBudget;
    budgeted.searched = true;
    do {
      const r = t.job.gen.next();
      budgeted.units++;
      if (r.done === true) {
        t.route = r.value;
        t.key = key;
        t.job = null;
        break;
      }
      // A route of several searches takes the frame's slices of one of them.
      if (r.value === SEARCH_END) break;
    } while (!budgeted.exhausted());
  }
  return t.route;
}
