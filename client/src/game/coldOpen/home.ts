/**
 * "Home": the building the walk heads to, washed whole in a soft white light (`coldLight.ts`), chosen from each town's plan (a town is new at
 * every Play). She wakes at the end of the pier (`dock.ts`, `Home.start`), and home is the furthest dwelling straight inland from it, since the
 * monster always catches her before she gets there.
 *
 * - **The corridor** (`pickDock`, the rules `dock` and `dockWide`, tried first). Of the open houses and flats (`FLAT_KINDS`) with a front, none
 *   of them a place every town has (the office, the lodging, the bar, the cafe, the restaurant), those whose street door lies within
 *   `DOCK_CORRIDOR` degrees (18) of the line from the dock's root inland (`withinCorridor`), at least `DOCK_HOME_LEAST` (250 m) from the
 *   dock's start in a straight line, with an honest way along the streets from there (no longer than `ROUTE_STRETCH` times that distance):
 *   home is the furthest off, ties to the one nearer the line. Where none qualifies, the same in the wide corridor, `DOCK_CORRIDOR_WIDE`
 *   degrees (30). Seen or not does not matter: the sight tests below are for the rules after these. These rules measure their straight
 *   distance from the dock's start; the rules after them, from the dock's root.
 * - **Then the rules as they were, measured from the dock's root in place of the bar's door** (the eyes are the start, the root and the street
 *   beside it; the straight distances run from the root; the ways along the streets, and the route, from the start).
 * - **A flat in sight, well away from the dock** (`pickFlat`, the rule `flat`, tried after the corridor rules: `chooseFrom`). In the estuary town the houses
 *   stand 150 m and more behind the downtown's fronts, and from the dock a house is seldom in sight; its flats are. Of the open
 *   apartment buildings, boarding houses and hotels (`FLAT_KINDS`) with a front, none of them a place every town has (the office, the
 *   lodging, the bar, the cafe, the restaurant), a flat qualifies whose building is in plain sight from the dock (its start, its root or the street beside it), whose street door is
 *   no further than `SIGHT_REACH` in a straight line, whose way along the streets is honest (no longer than `ROUTE_STRETCH` times the
 *   straight distance), and which is far enough off (its lens, `zoomLens` from the dock's start, no wider than `FLAT_LENS_MOST`: a flat next
 *   door to the dock is not home). Home is the nearest that qualifies at least `FLAT_LEAST`
 *   (150 m) from the door in a straight line, so the walk is long enough for the visits to close in; where none stands that far, the farthest
 *   that qualifies. Ties to the shorter way, then to the first in the plan.
 *   - *In plain sight* is the skyline's test (below) on the whole building: on a wall turned to an eye (the dock's start or root, or the street's
 *     middle beside it), points `SIGHT_OUT` out of it at five stations and four heights between its floor and its eave, and half of them
 *     (`PLAIN_SHARE`) or more clear from an eye they face.
 *   - *Its street door* is the one she walks to (`porch`, `light` "door"): its dwelling's front door where the plan gives one, else, of its
 *     stair's door and its units' street doors, the nearest the dock's root; a metre out of the wall and `PORCH_LIFT` up, as a porch light, and
 *     past a porch's deck as a house's (`porchLight`).
 *   - *What she looks at* (`aim`) is the building's middle at half its height, so the opening's look and its sweep frame the building whole.
 * - **Where no flat qualifies, a house**, chosen as before (`pickHome`, its rules in order, `HOUSE_RULES`), the point weighed for it where a
 *   porch light would hang (`porch`), the house's front as the eye finds it, and looked at there (`aim` is `porch`).
 *   An open house with a front. In sight is the 2.5D skyline's clear line
 *   from the door or from the middle of the street beside it, to the light or to its glow `HALO` over it; it knows the buildings only, not
 *   the trees, the ground or the fog, so it is trusted only within `SIGHT_REACH` in a straight line from the start.
 *   1. `within`: of those whose light is in sight and no further than `SIGHT_REACH` in a straight line, and whose way along the streets
 *      (`routeLengths` on the map's street graph, on foot) is no longer than `ROUTE_STRETCH` times that (an honest way: not a light
 *      seen across water or a hill with the streets going far round), the one furthest off in a straight line (ties to the shorter way,
 *      then to the first in the plan). Within that bound the way's length does not steer it: at play's pace such a home is under a
 *      minute off, and the scene goes on at the porch.
 *   2. `beyond`: where none is, the nearest in a straight line of those in sight beyond the reach with an honest way (the same ties).
 *   3. `hidden`: where none is in sight with an honest way, a hidden one `HOME_NEAR` to `HOME_FAR` metres off along the streets, then
 *      in the nearer spans (`HOME_FALLBACKS`, in order): in a span, the one whose way is most
 *      nearly straight and whose length is nearest `HOME_AIM`.
 *   A town with no flat and none of these has no home, and the walk faces up the bar's street (`coldWorld.ts`); so does one whose only lights in
 *   sight are the long way about and which has no hidden house in any span, since a house in sight is never the hidden fallback's.
 * - **The light** (`porch`) stands a metre out from the middle of the house's front wall and `PORCH_LIFT` over the floor a person stands on
 *   there (`footGround`: a step, a porch's deck, or the ground): its porch light (`porchLight`). Under a porch's roof it hangs
 *   `PORCH_CEILING_CLEAR` under the roof's boards wherever its core reaches, as `porchRoof.ts` has them for the drawing; where the porch
 *   was closed in, it stands a metre out from the porch's own front instead, not inside it nor against its side; beside an open porch's
 *   deck, under the roof's end, it stands along the wall clear of the end. Where the porch light is hidden but an upper window on that front would be in sight
 *   over the low fronts between, it stands at that window instead, `WINDOW_OUT` out from the wall and `WINDOW_BELOW_EAVE` under the eave (a
 *   warm lit window: houses of two storeys or more). The way and the straight line the choice weighs are both to the light as it stands,
 *   from the dock's root (`homeCandidates`), seen with the eye over the floor there.
 * - **The route** is the way there on foot from the dock's start, which faces the water, not along it: along the dock to its root, by
 *   the streets (`planRoute`) to the middle of the street straight out of home's front (`streetInFront`), and straight in from there to the
 *   foot of its porch's steps, up them and across the deck to the light (`wayIn`, since a porch higher than a step holds a walker off its
 *   sides and its rails, `sim/town/steps/field.ts`), or to where a hull stands below its window (`standBelow`), the last step to the light
 *   on its wall. Then every leg is taken round what stands on it (`walkable`: a bollard or gear on the dock, a car at the curb, a fence),
 *   so that a hull steered along it from the start comes to its end with nothing in its way. A home no such way comes to (its front turned
 *   to a street the town never laid, its yard fenced in behind) is passed over for the next choice (`homesPassedOver`), up to `PASSED_MOST`.
 *
 * Pure but for the town's caches: the plan, the map's data and graph, the skyline, all on the walk's ground (`walkGround`), and the steps.
 */
import { PLAYER_HALF } from "@csarkosh/engine/sim/constants";
import { walkGround } from "../../sim/car/start.js";
import { footGround } from "../../sim/footGround.js";
import { planFor } from "../../sim/town/planFor.js";
import { siteFor } from "../../sim/town/siteFor.js";
import { houseEntry, type Porch } from "../../sim/town/steps/entries.js";
import { constrainSteps, stepGround } from "../../sim/town/steps/field.js";
import { townConstrain } from "../../sim/town/solid.js";
import { buildingLevels, roofHeights, wallsOf, type WallRef } from "../../sim/town/steps/levels.js";
import type { Building, BuildingUse } from "../../sim/town/types.js";
import { porchRoof, porchRoofUnderside } from "../town/porchRoof.js";
import { mapDataFor } from "../map/mapData.js";
import { finishRoute, graphFor, planRoute, routeLengths, snapTo, type Graph, type Route } from "../map/mapRoute.js";
import { GAME_FOV } from "@csarkosh/engine/game/gameLens";
import { dockFor, withinCorridor } from "./dock.js";
import { CORRIDOR_DEGREES, FLAT_KINDS as SHARED_FLAT_KINDS } from "./dwellings.js";
import { eaveOf, sightBlocked, townSkyline, type Skyline } from "./skyline.js";

/** How far from the start in a straight line a light the skyline finds in sight is taken to be seen, metres. */
export const SIGHT_REACH = 260;
/** How much longer than a seen light's straight distance its way along the streets may be, at most: past it, a goal in sight that cannot be walked to. */
export const ROUTE_STRETCH = 1.6;
/** The hidden fallback's span of the way home, metres along the streets, and the length most wanted in it. */
export const HOME_NEAR = 300;
export const HOME_FAR = 700;
export const HOME_AIM = 500;
/** The nearer spans the hidden fallback looks in, in order, where the span has no house. */
export const HOME_FALLBACKS: readonly (readonly [number, number])[] = Object.freeze([Object.freeze([180, 420] as const), Object.freeze([120, 600] as const)]);
/** The porch light's height over the floor under it (a step, a porch's deck, the ground), and how far out from the wall it stands, metres. */
export const PORCH_LIFT = 2.4;
export const PORCH_OUT = 1;
/** Under a porch's roof, how far under its boards the light hangs at most, metres, clear of a quarter-metre globe (`LIGHT_HALF`). */
export const PORCH_CEILING_CLEAR = 0.2;
/** An upper window's light: how far out from the wall, and how far under the eave, metres. */
export const WINDOW_OUT = 0.3;
export const WINDOW_BELOW_EAVE = 1.2;
/** How far along the route the start faces, metres. */
export const FACE_ALONG = 25;
/** The eye's height over the ground at the start. */
const EYE = 1.6;
/** How far over the lamp its glow is looked for, metres. */
export const HALO = 1.5;
/** The kinds of building a flat may be home in: the plan's apartment buildings, boarding houses and hotels (the list is `dwellings.ts`'s, shared with `dock.ts`). */
export const FLAT_KINDS: readonly Building["kind"][] = SHARED_FLAT_KINDS;
/** The narrow corridor straight inland from the dock that home is first looked for in, degrees: `dwellings.ts`'s, the one `dock.ts` uses. */
export const DOCK_CORRIDOR = CORRIDOR_DEGREES;
/** The wide corridor, tried where the narrow one holds none, degrees. */
export const DOCK_CORRIDOR_WIDE = 30;
/** How far from the dock's start in a straight line a home in a corridor is wanted, at the least, metres. */
export const DOCK_HOME_LEAST = 250;
/** How far from the dock's root in a straight line a flat is wanted, at the least, metres: the nearest that qualifies this far off is home, so the walk is long enough for the visits to close in. */
export const FLAT_LEAST = 150;
/**
 * How a flat's distance is measured for the flat rule: the lens that frames `ZOOM.frame` metres at its distance from the start, never narrower
 * than `ZOOM.lens` (the old opening's push in on home, kept as the rule's measure: a flat whose lens is wider than `FLAT_LENS_MOST` is too
 * near to be home).
 */
export const ZOOM = Object.freeze({ lens: 0.15, frame: 40 });

/** The lens that frames `ZOOM.frame` metres at `home`'s distance from `stop` (radians): never narrower than `ZOOM.lens` and never wider than the game's own. */
export function zoomLens(stop: { x: number; z: number }, home: { x: number; z: number }, normal: number = GAME_FOV): number {
  const d = Math.hypot(home.x - stop.x, home.z - stop.z);
  const framed = 2 * Math.atan(ZOOM.frame / 2 / Math.max(d, 1e-6));
  return Math.min(normal, Math.max(ZOOM.lens, framed));
}

/** The widest lens (`zoomLens`) a flat may have for it to be home (radians, vertical; the game's own is 1.4): a flat nearer than this frames is too near. */
export const FLAT_LENS_MOST = 0.7;
/** How far out of a wall the points of the whole building's sight test stand, metres: off the wall's own face, which would hide them. */
export const SIGHT_OUT = 0.3;
/** The share of a wall's points that must be clear for the building to be in plain sight. */
export const PLAIN_SHARE = 0.5;
/** A wall's points for the sight test: its stations as shares of its length, and its heights as shares of the way from its floor to its eave. */
const SIGHT_STATIONS = [0.1, 0.3, 0.5, 0.7, 0.9];
const SIGHT_HEIGHTS = [0.25, 0.5, 0.75, 0.95];

export type Home = {
  /** The building's id in the plan. */
  readonly building: number;
  /** A flat (an apartment building, a boarding house or a hotel) or a house. */
  readonly kind: "flat" | "house";
  /** Where she walks to, in the world: a house's light, or a flat's street door (a metre out and `PORCH_LIFT` up, as a porch light). */
  readonly porch: { readonly x: number; readonly y: number; readonly z: number };
  /** What the opening looks at and its sweep holds on: a house's light; a flat's middle at half its height. */
  readonly aim: { readonly x: number; readonly y: number; readonly z: number };
  /** Where `porch` stands on the building's front: a house's porch or upper window, or a flat's street door. */
  readonly light: "porch" | "window" | "door";
  /** The way out of the building's front, a unit vector. */
  readonly front: { readonly x: number; readonly z: number };
  /** The start: the dock start (`dockFor`: the seaward end of the pier, facing the water). The route runs from here. */
  readonly start: { readonly x: number; readonly z: number; readonly yaw: number };
  readonly route: Route;
  /** Whether its light is in sight from the start, as the plan's buildings stand. */
  readonly seen: boolean;
  /** Which of `HOME_RULES` chose it. */
  readonly rule: HomeRule;
};

/** The point `along` metres along a polyline of x, z pairs (its end where it is shorter). */
export function pointAlong(pts: readonly number[], along: number): { x: number; z: number } {
  let left = along;
  for (let i = 2; i < pts.length; i += 2) {
    const ax = pts[i - 2] as number;
    const az = pts[i - 1] as number;
    const bx = pts[i] as number;
    const bz = pts[i + 1] as number;
    const l = Math.hypot(bx - ax, bz - az);
    if (l >= left && l > 0) return { x: ax + ((bx - ax) * left) / l, z: az + ((bz - az) * left) / l };
    left -= l;
  }
  return { x: pts[pts.length - 2] as number, z: pts[pts.length - 1] as number };
}

/** The rules that choose a house, in the order they are tried: in sight within `SIGHT_REACH`, in sight beyond it (both with an honest way), hidden. */
export const HOUSE_RULES = Object.freeze(["within", "beyond", "hidden"] as const);
export type HouseRule = (typeof HOUSE_RULES)[number];
/**
 * The rules that choose home, in the order they are tried: the furthest dwelling in the narrow corridor straight inland from the dock
 * (`dock`), then in the wide one (`dockWide`), then, as before but measured from the dock's root in place of the bar's door, a flat in sight
 * (`pickFlat`), then the house rules.
 */
export const HOME_RULES = Object.freeze(["dock", "dockWide", "flat", ...HOUSE_RULES] as const);
export type HomeRule = (typeof HOME_RULES)[number];

/** A house as the choice weighs it: its way's length along the streets, its light's straight distance, and whether that light is in sight from the start. */
export type HomeCandidate = { readonly length: number; readonly straight: number; readonly seen: boolean };

/** A flat as the choice weighs it: its way's length along the streets and its street door's straight distance, whether the building is in plain sight from the start, and its lens (`zoomLens`, radians). */
export type FlatCandidate = { readonly length: number; readonly straight: number; readonly seen: boolean; readonly lens: number };

/** Whether a flat may be home: in plain sight within the reach, with an honest way, and far enough off (`FLAT_LENS_MOST`). */
function qualifies(f: FlatCandidate): boolean {
  return f.seen && f.straight <= SIGHT_REACH && f.length <= ROUTE_STRETCH * f.straight && f.lens <= FLAT_LENS_MOST;
}

/**
 * Which of `flats` is home (its index), or -1 for none: of those that qualify (`qualifies`), the nearest at least `FLAT_LEAST` off; where
 * none stands that far, the farthest. Ties to the shorter way, then the first.
 */
export function pickFlat(flats: readonly FlatCandidate[]): number {
  let near = -1;
  let far = -1;
  for (let i = 0; i < flats.length; i++) {
    const f = flats[i]!;
    if (!qualifies(f)) continue;
    if (f.straight >= FLAT_LEAST) {
      const b = near < 0 ? null : flats[near]!;
      if (b === null || f.straight < b.straight || (f.straight === b.straight && f.length < b.length)) near = i;
    } else {
      const b = far < 0 ? null : flats[far]!;
      if (b === null || f.straight > b.straight || (f.straight === b.straight && f.length < b.length)) far = i;
    }
  }
  return near >= 0 ? near : far;
}

/**
 * A dwelling as the dock rules weigh it: its way along the streets from the dock's start and its street door's straight distance from the
 * start, how far the door lies off the line inland from the dock's root (metres), and whether it lies in the narrow and in the wide corridor.
 */
export type DockCandidate = { readonly length: number; readonly straight: number; readonly off: number; readonly narrow: boolean; readonly wide: boolean };

/**
 * Which of `dwellings` is home by the corridor rule (its index), or -1 for none: of those in the corridor (`wide` or `narrow`) at least
 * `DOCK_HOME_LEAST` from the start with an honest way (no longer than `ROUTE_STRETCH` times the straight distance), the furthest off. Ties
 * to the one nearer the line, then the shorter way, then the first.
 */
export function pickDock(dwellings: readonly DockCandidate[], wide: boolean): number {
  let best = -1;
  for (let i = 0; i < dwellings.length; i++) {
    const d = dwellings[i]!;
    if (!(wide ? d.wide : d.narrow) || d.straight < DOCK_HOME_LEAST || d.length > ROUTE_STRETCH * d.straight) continue;
    const b = best < 0 ? null : dwellings[best]!;
    if (b === null || d.straight > b.straight || (d.straight === b.straight && (d.off < b.off || (d.off === b.off && d.length < b.length)))) best = i;
  }
  return best;
}

/**
 * A dwelling's door `at` measured against a dock as `pickDock` weighs it: its straight distance from the dock's start, how far it lies off
 * the line inland from the dock's root (the perpendicular distance, metres), and whether it lies in the narrow and in the wide corridor
 * (`withinCorridor` on `inland`, a unit vector), with `length` the way to it along the streets.
 */
export function dockCandidate(dock: { readonly x: number; readonly z: number; readonly root: { readonly x: number; readonly z: number }; readonly inland: { readonly x: number; readonly z: number } }, at: { x: number; z: number }, length: number): DockCandidate {
  const dx = at.x - dock.root.x;
  const dz = at.z - dock.root.z;
  return {
    length,
    straight: Math.hypot(at.x - dock.x, at.z - dock.z),
    off: Math.abs(dx * dock.inland.z - dz * dock.inland.x),
    narrow: withinCorridor(dock.root, dock.inland, at, DOCK_CORRIDOR),
    wide: withinCorridor(dock.root, dock.inland, at, DOCK_CORRIDOR_WIDE),
  };
}

/** Home by the corridor rules, in their order: the narrow corridor (`dock`), then the wide (`dockWide`); null for neither. The path `homeFor` takes. */
export function pickCorridor(dwellings: readonly DockCandidate[]): { index: number; rule: "dock" | "dockWide" } | null {
  const narrow = pickDock(dwellings, false);
  if (narrow >= 0) return { index: narrow, rule: "dock" };
  const wide = pickDock(dwellings, true);
  return wide >= 0 ? { index: wide, rule: "dockWide" } : null;
}

/** Home among a town's flats and houses: the flat `pickFlat` chooses, else the house `pickHome` chooses; null for neither. */
export function chooseFrom(flats: readonly FlatCandidate[], houses: readonly HomeCandidate[]): { kind: "flat" | "house"; index: number; rule: HomeRule } | null {
  const flat = pickFlat(flats);
  if (flat >= 0) return { kind: "flat", index: flat, rule: "flat" };
  const house = pickHome(houses);
  return house === null ? null : { kind: "house", ...house };
}

/** Which of `houses` is home (its index) and the rule that chose it, or null for none: `HOUSE_RULES` tried in order (the module's header). */
export function pickHome(houses: readonly HomeCandidate[]): { index: number; rule: HouseRule } | null {
  for (const rule of HOUSE_RULES) {
    const index = rule === "hidden" ? pickHidden(houses) : pickSeen(houses, rule);
    if (index >= 0) return { index, rule };
  }
  return null;
}

/** In sight with a way no longer than `ROUTE_STRETCH` times the straight distance: within the reach, the furthest in a straight line; beyond it, the nearest. Ties to the shorter way, then the first. */
function pickSeen(houses: readonly HomeCandidate[], rule: "within" | "beyond"): number {
  const far = rule === "within";
  let best = -1;
  for (let i = 0; i < houses.length; i++) {
    const h = houses[i]!;
    if (!h.seen || (h.straight <= SIGHT_REACH) !== far || h.length > ROUTE_STRETCH * h.straight) continue;
    if (best < 0) {
      best = i;
      continue;
    }
    const b = houses[best]!;
    const better = h.straight !== b.straight ? (h.straight > b.straight) === far : h.length < b.length;
    if (better) best = i;
  }
  return best;
}

/** A hidden one: in the span and then each nearer span in turn, the lowest score (how far its length is from `HOME_AIM` as a share of it, and how far round its way goes as a share of its length). */
function pickHidden(houses: readonly HomeCandidate[]): number {
  const spans: readonly (readonly [number, number])[] = [[HOME_NEAR, HOME_FAR], ...HOME_FALLBACKS];
  for (const [near, far] of spans) {
    let best = -1;
    let bestScore = Infinity;
    houses.forEach((h, i) => {
      if (h.seen || !(h.length >= near && h.length <= far)) return;
      const score = Math.abs(h.length - HOME_AIM) / HOME_AIM + (h.length - h.straight) / h.length;
      if (score < bestScore - 1e-9) {
        bestScore = score;
        best = i;
      }
    });
    if (best >= 0) return best;
  }
  return -1;
}

/** A house's porch as drawn and walked (`houseEntry`, as `buildingSteps` and `buildingParts.ts` make it), with its front wall and the floor and roof it is built to; null for a house with none. */
type PorchAt = { readonly front: WallRef; readonly porch: Porch; readonly floorY: number; readonly wallTop: number; readonly steps: number };

function porchAt(seed: number, b: Building): PorchAt | null {
  const g = stepGround(seed);
  const use = g.plan.uses[b.id];
  const lv = buildingLevels(g, b);
  if (lv.onPiles || lv.xf === null || use === undefined || use.door === null) return null;
  const front = wallsOf(lv)[lv.frontAt] as WallRef;
  const e = houseEntry(g, b, front, lv.xf, use.door.s, lv.frontFloorY);
  if (e.porch === null) return null;
  return { front, porch: e.porch, floorY: lv.frontFloorY, wallTop: roofHeights(b, lv).wallTop, steps: e.flight.steps.length };
}

/** The kinds whose front door has a porch or steps of a home's own (`houseEntry`, as `buildingSteps` lays them). */
const ENTRY_KINDS: readonly Building["kind"][] = ["house", "apartment", "boarding house"];

/** Half a porch lamp's globe, metres (a quarter of a metre across): what the light's point is held clear of the porch's roof by, beyond `PORCH_CEILING_CLEAR`. */
export const LIGHT_HALF = 0.125;

/**
 * Where a house's porch light stands, from the middle of its front wall (`mx`, `mz`) and the way out of it (`nx`, `nz`): `PORCH_OUT` out from
 * the wall, `PORCH_LIFT` over the floor a person stands on there (`footGround`). Under a porch's roof (`porchRoof.ts`, as it is drawn) it
 * hangs `PORCH_CEILING_CLEAR` under the boards at least, wherever its core reaches, sag and all. Where it would stand in a porch closed in
 * or against its side, it stands `PORCH_OUT` out from the porch's own front instead; where it would stand beside a porch's deck, under or
 * by the roof's end, it stands along the wall clear of the roof's end, in the open. `wayIn` is the way up to it where it stands over a porch's
 * deck: the foot of the porch's steps and the deck at their top, in order; empty where the light is come to on the ground or a step.
 */
export function porchLight(seed: number, b: Building, mx: number, mz: number, nx: number, nz: number): { x: number; y: number; z: number; wayIn: { x: number; z: number }[] } {
  let x = mx + nx * PORCH_OUT;
  let z = mz + nz * PORCH_OUT;
  const at = ENTRY_KINDS.includes(b.kind) ? porchAt(seed, b) : null;
  const floor = (): number => footGround(seed).heightAt(x, z);
  if (at === null) return { x, y: floor() + PORCH_LIFT, z, wayIn: [] };
  const { front: w, porch: p } = at;
  const roof = porchRoof(b, p, at.wallTop, at.floorY);
  const sOf = (): number => (x - w.ax) * w.tx + (z - w.az) * w.tz;
  const oOf = (): number => (x - w.ax) * w.nx + (z - w.az) * w.nz;
  const move = (ds: number, dout: number): void => {
    x += w.tx * ds + w.nx * dout;
    z += w.tz * ds + w.nz * dout;
  };
  const onDeck = (): boolean => sOf() >= p.s0 && sOf() <= p.s1 && oOf() < p.depth;
  // Near the roof: under it, or within the core's half of its footprint.
  const nearRoof = (): boolean => sOf() >= roof.s0 - LIGHT_HALF && sOf() <= roof.s1 + LIGHT_HALF && oOf() <= roof.out + LIGHT_HALF;
  // In a porch closed in, or against its side: out in front of the porch's own front, where it is seen and come to.
  if (p.closed && nearRoof() && sOf() >= p.s0 - LIGHT_HALF && sOf() <= p.s1 + LIGHT_HALF) {
    // A globe can overlap the corner while its centre still misses the
    // porch. Keep the whole globe aligned with the face it moves out from.
    const s = sOf();
    const inset = Math.min(LIGHT_HALF, (p.s1 - p.s0) / 2);
    move(Math.max(p.s0 + inset, Math.min(s, p.s1 - inset)) - s, p.depth + PORCH_OUT - oOf());
  }
  // Beside a porch's deck, under or by its roof's end (where no one stands under it and its end board would cut it): along the wall, clear of the end.
  else if (nearRoof() && !onDeck()) {
    const past = 2 * LIGHT_HALF;
    move(sOf() > p.s1 ? roof.s1 + past - sOf() : roof.s0 - past - sOf(), 0);
  }
  let y = floor() + PORCH_LIFT;
  if (nearRoof()) {
    // The lowest of the boards over the core's reach, held to the roof's footprint.
    let low = Infinity;
    for (const ds of [-LIGHT_HALF, 0, LIGHT_HALF]) {
      for (const dout of [-LIGHT_HALF, 0, LIGHT_HALF]) {
        const cs = Math.max(roof.s0, Math.min(roof.s1, sOf() + ds));
        const co = Math.max(0, Math.min(roof.out, oOf() + dout));
        low = Math.min(low, porchRoofUnderside(roof, cs, co));
      }
    }
    y = Math.min(y, low - PORCH_CEILING_CLEAR);
  }
  const wayIn: { x: number; z: number }[] = [];
  if (!p.closed && onDeck()) {
    const put = (o2: number): { x: number; z: number } => ({ x: w.ax + w.tx * p.gapAt + w.nx * o2, z: w.az + w.tz * p.gapAt + w.nz * o2 });
    wayIn.push(put(p.depth + 0.3 * at.steps + 0.6), put(p.depth - 0.4));
  }
  return { x, y, z, wayIn };
}

/** Whether a hull standing at (x, z) is pushed by nothing a walker is held by: the steps' sides, the props (a parked car), the walls. */
export function standsClear(seed: number, x: number, z: number): boolean {
  const foot = footGround(seed);
  const pos = { x, y: foot.heightAt(x, z) + PLAYER_HALF.y, z };
  const vel = { x: 0, y: 0, z: 0 };
  constrainSteps(seed, foot, pos, vel);
  townConstrain({ forest: { seed } }, pos, vel);
  return Math.hypot(pos.x - x, pos.z - z) < 1e-3;
}

/** Whether a hull walks from (ax, az) to (bx, bz) in a straight line with nothing in its way, tested every `CLEAR_STEP` metres. */
export function legClear(seed: number, ax: number, az: number, bx: number, bz: number): boolean {
  const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / CLEAR_STEP));
  for (let k = 0; k <= n; k++) if (!standsClear(seed, ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n)) return false;
  return true;
}
const CLEAR_STEP = 0.1;
/** How far beside a leg a walk looks for a way round what stands on it, metres, and in what steps; how far before and after it the way round leaves and rejoins the leg. */
const ROUND_REACH = 15;
const ROUND_STEP = 0.5;
const ROUND_MARGIN = 0.5;
/** How many things one leg is taken round at most. */
const ROUND_TRIES = 8;
/** How far out of a building's front its route looks for the street it faces, metres, in what steps; how near a street's middle counts as on it. */
const FRONT_REACH = 60;
const FRONT_STEP = 0.5;
const ON_STREET = 1;
/** Where no street lies before a building's front, how far out of it the way comes round to before going in, metres. */
const FRONT_OUT = 3;

/**
 * Where a hull first stands on the leg from (ax, az) to (bx, bz) with something in its way, and where that stops (metres along it, at
 * `CLEAR_STEP`), or null where the leg is clear.
 */
function blockedSpan(seed: number, ax: number, az: number, bx: number, bz: number): { s0: number; s1: number } | null {
  const len = Math.hypot(bx - ax, bz - az);
  const n = Math.max(1, Math.ceil(len / CLEAR_STEP));
  let first = -1;
  for (let k = 0; k <= n; k++) {
    const clear = standsClear(seed, ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n);
    if (!clear && first < 0) first = k;
    else if (clear && first >= 0) return { s0: (first * len) / n, s1: ((k - 1) * len) / n };
  }
  return first < 0 ? null : { s0: (first * len) / n, s1: len };
}

/**
 * The way from the last point of `pts` to (bx, bz) added to it: straight where nothing stands on it; else round each thing that does, in
 * turn (up to `ROUND_TRIES`): off the leg `ROUND_MARGIN` before it, along beside it at the nearest distance either side within
 * `ROUND_REACH` that clears it, and back onto the leg `ROUND_MARGIN` after it, every leg of that clear. Straight on where no way round is
 * found; whether the leg came out clear.
 */
function goRound(seed: number, pts: number[], names: string[], bx: number, bz: number, name: string): boolean {
  let clear = false;
  for (let tries = 0; tries < ROUND_TRIES; tries++) {
    const ax = pts[pts.length - 2] as number;
    const az = pts[pts.length - 1] as number;
    const span = blockedSpan(seed, ax, az, bx, bz);
    if (span === null) {
      clear = true;
      break;
    }
    const len = Math.hypot(bx - ax, bz - az);
    const ux = (bx - ax) / len;
    const uz = (bz - az) / len;
    // Off and back onto the leg where a hull stands clear: `ROUND_MARGIN` before and after, or further out where something stands there too.
    let s0 = Math.max(0, span.s0 - ROUND_MARGIN);
    while (s0 > 0 && !standsClear(seed, ax + ux * s0, az + uz * s0)) s0 = Math.max(0, s0 - CLEAR_STEP);
    let s1 = Math.min(len, span.s1 + ROUND_MARGIN);
    while (s1 < len && !standsClear(seed, ax + ux * s1, az + uz * s1)) s1 = Math.min(len, s1 + CLEAR_STEP);
    const px = ax + ux * s0;
    const pz = az + uz * s0;
    const qx = ax + ux * s1;
    const qz = az + uz * s1;
    let round: number[] | null = null;
    for (let d = ROUND_STEP; d <= ROUND_REACH && round === null; d += ROUND_STEP) {
      for (const way of [1, -1]) {
        const ox = -uz * d * way;
        const oz = ux * d * way;
        if (legClear(seed, px, pz, px + ox, pz + oz) && legClear(seed, px + ox, pz + oz, qx + ox, qz + oz) && legClear(seed, qx + ox, qz + oz, qx, qz)) {
          round = [px, pz, px + ox, pz + oz, qx + ox, qz + oz, qx, qz];
          break;
        }
      }
    }
    if (round === null) break;
    for (let i = 0; i < round.length; i += 2) {
      pts.push(round[i] as number, round[i + 1] as number);
      names.push(name);
    }
  }
  pts.push(bx, bz);
  names.push(name);
  return clear;
}

/**
 * A route made walkable: each leg taken round what stands on it (`goRound`), so that a hull steered along it from its first point comes to
 * its last with nothing in its way; with whether every leg came out clear. Where `wallEnd`, the last leg is left as it is: the last step
 * to a window's light on its wall.
 */
function walkable(seed: number, route: Route, wallEnd: boolean): { route: Route; clear: boolean } {
  const src = route.pts;
  const pts: number[] = [src[0] as number, src[1] as number];
  const names: string[] = [];
  const legs = src.length / 2 - 1;
  let clear = true;
  for (let i = 1; i <= legs; i++) {
    const bx = src[2 * i] as number;
    const bz = src[2 * i + 1] as number;
    const name = route.names[i - 1] ?? "";
    if (wallEnd && i === legs) {
      pts.push(bx, bz);
      names.push(name);
    } else if (!goRound(seed, pts, names, bx, bz, name)) clear = false;
  }
  return { route: finishRoute(pts, names, route.profile, route.offStreet, route.straight), clear };
}

/** `walkable` for a bare polyline of x, z pairs (the Ascent's night legs): the points taken round what stands on them, and whether every leg came out clear. */
export function walkableWay(seed: number, pts: readonly number[]): { pts: number[]; clear: boolean } {
  if (pts.length < 4) return { pts: [...pts], clear: true };
  const names: string[] = [];
  for (let i = 2; i < pts.length; i += 2) names.push("");
  const made = walkable(seed, finishRoute([...pts], names, "foot", false, false), false);
  return { pts: made.route.pts, clear: made.clear };
}

/** The middle of the street straight out of a building's front from `from` (along the front's normal), or null where none of the walk's streets lies that way within `FRONT_REACH`. */
function streetInFront(g: Graph, from: { x: number; z: number }, nx: number, nz: number): { x: number; z: number } | null {
  for (let k = FRONT_STEP; k <= FRONT_REACH; k += FRONT_STEP) {
    const at = snapTo(g, "foot", from.x + nx * k, from.z + nz * k);
    if (at !== null && at.dist <= ON_STREET) return { x: at.x, z: at.z };
  }
  return null;
}

/** Where a hull stands nearest a window's light on its wall: out from it along the front's normal, at `CLEAR_STEP`; the light itself where nowhere within `FRONT_REACH` is clear. */
function standBelow(seed: number, light: { x: number; z: number }, nx: number, nz: number): { x: number; z: number } {
  for (let k = CLEAR_STEP; k <= FRONT_REACH; k += CLEAR_STEP) if (standsClear(seed, light.x + nx * k, light.z + nz * k)) return { x: light.x + nx * k, z: light.z + nz * k };
  return { x: light.x, z: light.z };
}

/**
 * The way home a measuring walker walks (the measuring hook's `route()`; never the scene's start, facing or director, which read `homeFor`):
 * home's own route, which starts at the dock's start and is walkable from there to its end (`walkable`).
 */
export function measuringRoute(seed: number): readonly number[] | null {
  return homeFor(seed)?.route.pts ?? null;
}

const HOMES = new Map<number, Home | null>();

/** A world seed's home, chosen once on the walk's ground; null where the town has no dwelling that qualifies. */
export function homeFor(seed: number): Home | null {
  if (HOMES.has(seed)) return HOMES.get(seed) ?? null;
  const home = chooseHome(seed);
  HOMES.set(seed, home);
  return home;
}

type Light = { x: number; y: number; z: number };
type House = { building: number; porch: Light; wayIn: { x: number; z: number }[]; window: Light | null; nx: number; nz: number };

/** A house as weighed, with its light as it would stand (`at` its porch or an upper window) and its way and straight line to that light. */
export type HouseWeighed = HomeCandidate & { readonly building: number; readonly light: Light; readonly at: "porch" | "window"; readonly wayIn: readonly { x: number; z: number }[]; readonly nx: number; readonly nz: number };

/**
 * A flat as weighed: its street door's point (`door`, where she would walk to) and the way up to it past a porch (`wayIn`), its middle at
 * half its height (`aim`), the way out of its front, the share of its best wall's points in sight from the start (`share`) and how far
 * that wall is turned to the eye that sees it most (`facing`, the cosine), and its way, straight line, sight and lens as `pickFlat`
 * weighs them.
 */
export type FlatWeighed = FlatCandidate & {
  readonly building: number;
  readonly kind: Building["kind"];
  readonly door: Light;
  readonly wayIn: readonly { x: number; z: number }[];
  readonly aim: Light;
  readonly nx: number;
  readonly nz: number;
  readonly share: number;
  readonly facing: number;
};

/** A dwelling the dock rules weigh: which of the houses or the flats it is, and how it is measured. */
type DockWeighed = DockCandidate & { readonly kind: "flat" | "house"; readonly index: number };

type Weighed = { door: { x: number; z: number; yaw: number }; g: ReturnType<typeof graphFor>; houses: HouseWeighed[]; flats: FlatWeighed[]; dock: DockWeighed[] };
const WEIGHED = new Map<number, Weighed | null>();

/** The houses a world seed's home is chosen from where no flat qualifies, in the plan's order, each measured to its light from the dock's root (the way from its start); null where the town has no house. */
export function homeCandidates(seed: number): readonly HouseWeighed[] | null {
  const w = weigh(seed);
  return w === null || w.houses.length === 0 ? null : w.houses;
}

/** The flats a world seed's home is chosen from after the corridor rules, in the plan's order, each measured to its street door from the dock's root (the way from its start); null where the town has neither house nor flat. */
export function flatCandidates(seed: number): readonly FlatWeighed[] | null {
  return weigh(seed)?.flats ?? null;
}

/** The dwellings the corridor rules choose among (every open house and flat with a front, none of the places every town has), in the plan's order, the houses first; null where the town has none. */
export function dockCandidates(seed: number): readonly (DockCandidate & { readonly building: number; readonly kind: "flat" | "house"; readonly door: Light })[] | null {
  const w = weigh(seed);
  if (w === null) return null;
  return w.dock.map((d) => ({ ...d, building: d.kind === "flat" ? w.flats[d.index]!.building : w.houses[d.index]!.building, door: d.kind === "flat" ? w.flats[d.index]!.door : w.houses[d.index]!.light }));
}

function weigh(seed: number): Weighed | null {
  if (WEIGHED.has(seed)) return WEIGHED.get(seed) ?? null;
  const w = weighTown(seed);
  WEIGHED.set(seed, w);
  return w;
}

/** Whether a building is in plain sight from `eyes` (the module's header): half or more of a wall's points clear from an eye it is turned to; with the best wall's share and how far it is turned to the eye. */
function plainSight(seed: number, b: Building, sky: Skyline, eyes: readonly Light[], eave: number): { seen: boolean; share: number; facing: number } {
  const lv = buildingLevels(stepGround(seed), b);
  let share = 0;
  let facing = 0;
  for (const w of wallsOf(lv)) {
    const mx = w.ax + w.tx * (w.length / 2);
    const mz = w.az + w.tz * (w.length / 2);
    const turned = eyes.filter((e) => (e.x - mx) * w.nx + (e.z - mz) * w.nz > 0);
    if (turned.length === 0) continue;
    let clear = 0;
    for (const s of SIGHT_STATIONS) {
      for (const h of SIGHT_HEIGHTS) {
        const x = w.ax + w.tx * w.length * s + w.nx * SIGHT_OUT;
        const z = w.az + w.tz * w.length * s + w.nz * SIGHT_OUT;
        const y = lv.floorY + (eave - lv.floorY) * h;
        if (turned.some((e) => !sightBlocked(sky, e.x, e.y, e.z, x, y, z))) clear++;
      }
    }
    const s = clear / (SIGHT_STATIONS.length * SIGHT_HEIGHTS.length);
    if (s > share) {
      share = s;
      facing = Math.max(...turned.map((e) => ((e.x - mx) * w.nx + (e.z - mz) * w.nz) / Math.hypot(e.x - mx, e.z - mz)));
    }
  }
  return { seen: share >= PLAIN_SHARE, share, facing };
}

/**
 * A flat's street door, as a station of its front (`BuildingUse.frame`): its dwelling's front door where the plan gives one; else, of its
 * stair's door and its units' street doors, the nearest the dock's root (`from`) in a straight line (the first of equals); else its middle.
 */
function streetDoorS(use: BuildingUse, ox: number, oz: number, from: { x: number; z: number }): number {
  const f = use.frame!;
  if (use.door !== null) return use.door.s;
  const doors = [...(use.stair === null ? [] : [use.stair.s]), ...use.units.map((u) => u.door.s)];
  let best = f.width / 2;
  let bestD = Infinity;
  for (const s of doors) {
    const d = Math.hypot(ox + f.t.x * s - from.x, oz + f.t.z * s - from.z);
    if (d < bestD) {
      bestD = d;
      best = s;
    }
  }
  return best;
}

function weighTown(seed: number): Weighed | null {
  const dock = dockFor(seed);
  const ground = walkGround(seed);
  const foot = footGround(seed);
  // The way is measured from the dock's start; the straight distances of the sight rules from its root, where the pier meets the town.
  const door = { x: dock.x, z: dock.z };
  const root = dock.root;
  const plan = planFor(seed);
  const { anchor } = siteFor(seed);
  const g = graphFor(mapDataFor(seed));
  const sky = townSkyline(seed, ground);
  const mid = snapTo(g, "foot", root.x, root.z);
  // The eye over what the player stands on there: the dock's start and its root, and the street's middle beside the root.
  const eyes = [door, root, ...(mid === null ? [] : [mid])].map((e) => ({ x: e.x, y: foot.heightAt(e.x, e.z) + EYE, z: e.z }));
  const inSight = (l: Light): boolean => eyes.some((e) => [0, HALO].some((up) => !sightBlocked(sky, e.x, e.y, e.z, l.x, l.y + up, l.z)));

  const houses: House[] = [];
  for (const b of plan.buildings) {
    if (b.kind !== "house" || b.state !== "open" || b.front === null) continue;
    const f = plan.uses[b.id]?.frame ?? null;
    if (f === null) continue;
    const mx = anchor.x + f.origin.x + f.t.x * (f.width / 2);
    const mz = anchor.z + f.origin.z + f.t.z * (f.width / 2);
    const { wayIn, ...porch } = porchLight(seed, b, mx, mz, f.n.x, f.n.z);
    let window: Light | null = null;
    if (b.storeys >= 2) {
      const wy = eaveOf(b, anchor, ground) - WINDOW_BELOW_EAVE;
      if (wy > porch.y + 1) window = { x: mx + f.n.x * WINDOW_OUT, y: wy, z: mz + f.n.z * WINDOW_OUT };
    }
    houses.push({ building: b.id, porch, wayIn, window, nx: f.n.x, nz: f.n.z });
  }
  // Each house's light as it would stand: the porch where it is in sight, else a window in sight, else the porch, hidden.
  const lights = houses.map((h): { light: Light; at: "porch" | "window"; seen: boolean } => {
    if (inSight(h.porch)) return { light: h.porch, at: "porch", seen: true };
    if (h.window !== null && inSight(h.window)) return { light: h.window, at: "window", seen: true };
    return { light: h.porch, at: "porch", seen: false };
  });
  // The way along the streets is measured to the light itself: a porch's steps add a few metres at most.
  // The way and the straight line, both to that light.
  const lengths = routeLengths(g, "foot", door.x, door.z, lights.map((l) => l.light));

  // The flats: not a place every town has.
  const p = plan.places;
  const places = [p.office.building, p.lodging.building, p.bar.building, p.cafe.building, p.restaurant.building];
  type Flat = Omit<FlatWeighed, "length">;
  const flats: Flat[] = [];
  for (const b of plan.buildings) {
    if (!FLAT_KINDS.includes(b.kind) || b.state !== "open" || b.front === null || places.includes(b.id)) continue;
    const use = plan.uses[b.id];
    const f = use?.frame ?? null;
    if (use === undefined || f === null) continue;
    const lv = buildingLevels(stepGround(seed), b);
    if (lv.onPiles || lv.xf === null) continue;
    const ox = anchor.x + f.origin.x;
    const oz = anchor.z + f.origin.z;
    const s = streetDoorS(use, ox, oz, root);
    const { wayIn, ...at } = porchLight(seed, b, ox + f.t.x * s, oz + f.t.z * s, f.n.x, f.n.z);
    const eave = eaveOf(b, anchor, ground);
    const aim = { x: lv.f.cx, y: (lv.floorY + eave) / 2, z: lv.f.cz };
    const sight = plainSight(seed, b, sky, eyes, eave);
    flats.push({
      building: b.id,
      kind: b.kind,
      door: at,
      wayIn,
      aim,
      nx: f.n.x,
      nz: f.n.z,
      ...sight,
      straight: Math.hypot(at.x - root.x, at.z - root.z),
      lens: zoomLens(door, aim),
    });
  }
  const flatLengths = routeLengths(g, "foot", door.x, door.z, flats.map((f) => f.door));
  if (houses.length === 0 && flats.length === 0) return null;
  return {
    door: { x: door.x, z: door.z, yaw: dock.yaw },
    g,
    houses: houses.map((h, k) => {
      const l = lights[k]!;
      return { building: h.building, light: l.light, at: l.at, wayIn: l.at === "porch" ? h.wayIn : [], nx: h.nx, nz: h.nz, seen: l.seen, length: lengths[k] as number, straight: Math.hypot(l.light.x - root.x, l.light.z - root.z) };
    }),
    flats: flats.map((f, k) => ({ ...f, length: flatLengths[k] as number })),
    dock: [
      ...houses.map((h, k) => ({ kind: "house" as const, index: k, at: lights[k]!.light, length: lengths[k] as number })),
      ...flats.map((f, k) => ({ kind: "flat" as const, index: k, at: f.door, length: flatLengths[k] as number })),
    ].map((d) => ({ kind: d.kind, index: d.index, ...dockCandidate(dock, d.at, d.length) })),
  };
}

/** How many homes are passed over at most because no way comes to their light (`walkable`), before the last is kept as it is. */
const PASSED_MOST = 4;

function chooseHome(seed: number): Home | null {
  const w = weigh(seed);
  if (w === null) return null;
  // A home no way comes to (its front turned to a street the town never laid, its yard fenced in behind) is passed over for the next choice.
  const passed = new Set<number>();
  const order: number[] = [];
  PASSED.set(seed, order);
  for (;;) {
    const made = homeOf(seed, w, passed);
    if (made === null) return null;
    if (made.clear || passed.size >= PASSED_MOST) return made.home;
    passed.add(made.home.building);
    order.push(made.home.building);
  }
}

const PASSED = new Map<number, number[]>();

/** The buildings a world seed's home choice passed over because no way came to their light, in the order passed (`chooseHome`): for a test. */
export function homesPassedOver(seed: number): readonly number[] {
  homeFor(seed);
  return PASSED.get(seed) ?? [];
}

/** Home among `w`'s candidates but those in `passed`, and its route; with whether every leg of the route is clear. */
function homeOf(seed: number, w: Weighed, passed: ReadonlySet<number>): { home: Home; clear: boolean } | null {
  const { door, g } = w;
  const houses = w.houses.filter((h) => !passed.has(h.building));
  const flats = w.flats.filter((f) => !passed.has(f.building));
  const dock = w.dock.filter((d) => !passed.has(d.kind === "flat" ? w.flats[d.index]!.building : w.houses[d.index]!.building));
  const corridor = pickCorridor(dock);
  const chosen = corridor === null ? chooseFrom(flats, houses) : null;
  const pick: { kind: "flat" | "house"; rule: HomeRule } | null = corridor === null ? chosen : { kind: dock[corridor.index]!.kind, rule: corridor.rule };
  if (pick === null) return null;
  const flat = corridor === null ? (chosen!.kind === "flat" ? flats[chosen!.index]! : null) : dock[corridor.index]!.kind === "flat" ? w.flats[dock[corridor.index]!.index]! : null;
  const house = corridor === null ? (chosen!.kind === "house" ? houses[chosen!.index]! : null) : dock[corridor.index]!.kind === "house" ? w.houses[dock[corridor.index]!.index]! : null;
  const h = flat !== null ? { ...flat, light: flat.door, at: "door" as const } : { ...house!, aim: house!.light };
  // The way: along the dock to its root, by the streets to the middle of the one before home's front, straight in to the foot of its steps
  // (or below its window), up them to the light; then each leg taken round what stands on it (`walkable`).
  const root = dockFor(seed).root;
  const window = h.at === "window";
  const end = h.wayIn[0] ?? (window ? standBelow(seed, h.light, h.nx, h.nz) : { x: h.light.x, z: h.light.z });
  // Where no street lies before the front (a house turned to a street the town never laid), the way comes round to `FRONT_OUT` before it.
  const front = streetInFront(g, end, h.nx, h.nz);
  const out = { x: end.x + h.nx * FRONT_OUT, z: end.z + h.nz * FRONT_OUT };
  const before = front ?? (standsClear(seed, out.x, out.z) ? out : null);
  const streets = planRoute(g, "foot", root.x, root.z, front?.x ?? end.x, front?.z ?? end.z);
  const pts = [door.x, door.z, ...(front === null ? streets.pts.slice(0, -2) : streets.pts)];
  const names = ["", ...(front === null ? streets.names.slice(0, -1) : streets.names)];
  if (before !== null) {
    pts.push(before.x, before.z);
    names.push("");
  }
  pts.push(end.x, end.z);
  names.push("");
  for (const q of h.wayIn.slice(1)) {
    pts.push(q.x, q.z);
    names.push("");
  }
  pts.push(h.light.x, h.light.z);
  names.push("");
  const { route, clear } = walkable(seed, finishRoute(pts, names, streets.profile, streets.offStreet, streets.straight), window);
  const home: Home = {
    building: h.building,
    kind: pick.kind,
    porch: { x: h.light.x, y: h.light.y, z: h.light.z },
    aim: { x: h.aim.x, y: h.aim.y, z: h.aim.z },
    light: h.at,
    front: { x: h.nx, z: h.nz },
    start: { x: door.x, z: door.z, yaw: door.yaw },
    route,
    seen: h.seen,
    rule: pick.rule,
  };
  return { home, clear };
}
