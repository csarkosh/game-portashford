/**
 * A fire lookout tower's plan: what the tower cell's site (`towerSite.ts`) says stands there, turned into a timber tower with a stair that wraps once round its outside up to a railed deck and a small cab, the land under its legs and posts, and
 * the unease left about (a door standing open, a shutter hanging, a chair on the catwalk facing out). A pure function of the world's seed and the cell, exact arithmetic only (the front is turned by the record's facing, a
 * Pythagorean triple from `FACINGS`; the other three sides are quarter turns of it, `(x, z) -> (-z, x)`). Allocates; made once per cell by its callers.
 *
 * **The frame.** A point is `(a, b)`: `a` metres along the front's outward direction `n0 = (fx, fz)`, `b` along `n1 = (-fz, fx)`, from the centre. Side k's outward normal is `n_k`: `n0 = (fx, fz)`, `n1 = (-fz, fx)`,
 * `n2 = (-fx, -fz)`, `n3 = (fz, -fx)`.
 *
 * **The ring.** The walker starts in the open corner square at `(a, b) = (+4.. +2.8, -4.. -2.8)` (the front's end at `-n1`, which is the LEFT end of the front for someone outside facing the tower in the engine's left handed
 * world), climbs flight 1 along the front in the `+n1` direction to the corner landing at `(+n0, +n1)` (2.4 m), then flight 2 along side 1 in the `-n0` direction to the corner `(+n1, +n2)` (4.8 m), flight 3 along side 2 in the
 * `-n1` direction to the corner `(+n2, +n3)` (7.2 m), and flight 4 along side 3 in the `+n0` direction: it rises over its first 4.4 m and is level (the top landing) for its last 1.2 m, which opens onto the deck, ending beside
 * the start corner (never over it). The sense of the turn from one side to the next is the quarter turn `(x, z) -> (-z, x)`: seen from above with +x east and +z south, clockwise.
 */
import { elevationSampleAt } from "@csarkosh/engine/sim/terrain";
import { cellHash } from "./cells.js";
import { FACINGS } from "./kinds.js";
import { SITE_OK, SITE_X, SITE_Z, towerSite } from "./towerSite.js";

/** The deck is a square of this half side. */
export const DECK_HALF = 2.8;
/** The stair ring lies from `DECK_HALF` to `DECK_HALF + STAIR_W` out. */
export const STAIR_W = 1.2;
/** The deck's top over `base`. */
export const TOWER_HEIGHT = 9.6;
/** The cab's outer half side, centred on the deck; its wall height over the deck. */
export const CAB_HALF = 1.5;
export const CAB_WALL_H = 2.2;
/** The level end of the last flight, at deck height. */
export const TOP_LANDING = 1.2;
/** The corner landings' heights over `base`, the start corner's and the three after it. */
export const LANDING_H: readonly number[] = [2.4, 4.8, 7.2];

/**
 * The 12 outer posts of the stair ring, as `[a, b]`, in order from the start corner's outer corner along flight 1 and round: `(4, -4)`, `(4, -2.8)`, `(4, 2.8)`, `(4, 4)`, `(2.8, 4)`, `(-2.8, 4)`, `(-4, 4)`, `(-4, 2.8)`,
 * `(-4, -2.8)`, `(-4, -4)`, `(-2.8, -4)`, `(2.8, -4)`.
 */
export const OUTER_POSTS: readonly (readonly [number, number])[] = [
  [4, -4], [4, -2.8], [4, 2.8], [4, 4], [2.8, 4], [-2.8, 4], [-4, 4], [-4, 2.8], [-4, -2.8], [-4, -4], [-2.8, -4], [2.8, -4],
];
/** The deck's legs, as `[a, b]`: the deck's corners inset 0.2, in the order `(-,-)`, `(+,-)`, `(+,+)`, `(-,+)`. */
export const LEG_INSET = 0.2;
export const LEGS: readonly (readonly [number, number])[] = [
  [-(DECK_HALF - LEG_INSET), -(DECK_HALF - LEG_INSET)], [DECK_HALF - LEG_INSET, -(DECK_HALF - LEG_INSET)], [DECK_HALF - LEG_INSET, DECK_HALF - LEG_INSET], [-(DECK_HALF - LEG_INSET), DECK_HALF - LEG_INSET],
];
/** The start corner square's centre. */
export const START_CENTRE: readonly [number, number] = [DECK_HALF + STAIR_W / 2, -(DECK_HALF + STAIR_W / 2)];

export type TowerPlan = {
  readonly seed: number;
  readonly variant: number;
  readonly x: number;
  readonly z: number;
  /** The front's outward direction, a FACINGS triple. Side k's outward normal is the front's turned k quarter turns: (fx, fz), (-fz, fx), (-fx, -fz), (fz, -fx). */
  readonly fx: number;
  readonly fz: number;
  readonly hash: number;
  /** The highest land under the footprint: sampled at the 5 x 5 grid over the square of half side `DECK_HALF + STAIR_W`, spaced 2 m (a from -4 to 4, b from -4 to 4). */
  readonly base: number;
  /** Land under the four deck legs (`LEGS`), then under the 12 outer posts (`OUTER_POSTS`), then under the start corner square's centre: 17 numbers. */
  readonly ground: readonly number[];
  /** 0 shut, 1 standing open (leaf drawn open 100 degrees by a triple), 2 no door leaf. Solid when 0. */
  readonly door: 0 | 1 | 2;
  /** Which of the cab's four sides has the door: always side 1 (the walker arrives on side 3 and walks half round). */
  readonly doorSide: 1;
  /** Shutters over the windows of each cab side: 0 propped open, 1 closed, 2 one hanging by a hinge. Four entries. */
  readonly shutters: readonly [number, number, number, number];
  /** A chair on the catwalk: its side (0..3), offset along the side (in that side's direction of travel, `n_{k+1}`), and whether tipped, or null. It faces outward. */
  readonly chair: { readonly side: number; readonly along: number; readonly tipped: boolean } | null;
  /** A chair inside the cab, tipped or not, or null. */
  readonly inside: { readonly tipped: boolean } | null;
  /** A plain mast with a lightning rod on the roof's peak. */
  readonly mast: boolean;
};

export type TowerDetails = Pick<TowerPlan, "door" | "shutters" | "chair" | "inside" | "mast">;

/** The door's side. */
const DOOR_SIDE = 1;

/** What a variant leaves about, from the hash: a pure function, exported so that the variant rules can be tested whatever the world holds. */
export function towerDetails(variant: number, hash: number): TowerDetails {
  const side = hash & 3;
  const alongOf = (s: number): number => {
    const a = (((hash >>> 6) & 7) / 7) * 2.4 - 1.2;
    // Side 3's catwalk is open at the top landing (`a` from 1.6): the chair keeps clear of it.
    return s === 3 ? Math.min(a, 0.4) : a;
  };
  if (variant === 0) return { door: 0, shutters: [0, 0, 0, 0], chair: { side, along: alongOf(side), tipped: false }, inside: null, mast: true };
  if (variant === 1) {
    const hanging = (hash >>> 3) & 3;
    const sh: [number, number, number, number] = [0, 0, 0, 0];
    sh[hanging] = 2;
    return { door: 1, shutters: sh, chair: null, inside: { tipped: true }, mast: ((hash >>> 9) & 1) === 1 };
  }
  if (variant === 2) {
    // Open on one side, never the door's.
    const open = ([0, 2, 3] as const)[((hash >>> 3) & 3) % 3] as number;
    const sh: [number, number, number, number] = [1, 1, 1, 1];
    sh[open] = 0;
    return { door: 1, shutters: sh, chair: null, inside: { tipped: false }, mast: true };
  }
  return { door: 2, shutters: [1, 1, 1, 1], chair: { side, along: alongOf(side), tipped: true }, inside: null, mast: false };
}

/** The tower of tower cell `(ti, tj)` (`towerSite.ts`), or null where no tower stands in it. Allocates; made once per cell by its callers, never per frame or step. */
export function towerPlan(seed: number, ti: number, tj: number): TowerPlan | null {
  const slot = towerSite(seed, ti, tj);
  if ((SITE_OK[slot] as number) !== 1) return null;
  // The site's pool is read now, before anything else can replace the slot.
  const x = SITE_X[slot] as number;
  const z = SITE_Z[slot] as number;
  const hh = cellHash(seed ^ 0x544f5752, ti, tj);
  const variant = (hh >>> 20) & 3;
  const facing = FACINGS[(hh >>> 22) & 15] as readonly [number, number, number];
  // The facing is the hash's, turned by whole quarter turns to the one whose start corner (where the stair begins) stands on the highest land: on a summit that falls away on some sides, the stair starts on the high side.
  let fx = facing[0] / facing[2];
  let fz = facing[1] / facing[2];
  let best = -Infinity;
  let bx = fx;
  let bz = fz;
  for (let q = 0; q < 4; q++) {
    const g = elevationSampleAt(seed, x + fx * START_CENTRE[0] - fz * START_CENTRE[1], z + fz * START_CENTRE[0] + fx * START_CENTRE[1]).h;
    if (g > best) {
      best = g;
      bx = fx;
      bz = fz;
    }
    const t = fx;
    fx = -fz;
    fz = t;
  }
  fx = bx;
  fz = bz;
  const hash = cellHash(seed ^ 0x54574452, ti, tj);
  const land = (a: number, b: number): number => elevationSampleAt(seed, x + fx * a - fz * b, z + fz * a + fx * b).h;
  let base = -Infinity;
  for (let p = -2; p <= 2; p++) for (let q = -2; q <= 2; q++) base = Math.max(base, land(p * 2, q * 2));
  const ground: number[] = [];
  for (const [a, b] of LEGS) ground.push(land(a, b));
  for (const [a, b] of OUTER_POSTS) ground.push(land(a, b));
  ground.push(land(START_CENTRE[0], START_CENTRE[1]));
  const d = towerDetails(variant, hash);
  return { seed, variant, x, z, fx, fz, hash, base, ground, door: d.door, doorSide: DOOR_SIDE, shutters: d.shutters, chair: d.chair, inside: d.inside, mast: d.mast };
}
