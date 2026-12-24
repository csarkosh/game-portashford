/**
 * The numbers the Ascent's monster reads, as constants and two tiny functions: the stages by lanterns lit, the looking rule, the stalking
 * rules, how stance is read from the eye's drop, and how far a player is heard. Pure: no clock, no random number, the same every time.
 *
 * A stage is `tierFor(lit)`: one to three lanterns lit (the count is clamped to 1 to 3). Each stage gives the sight ranges
 * (standing, crouched, prone), how fast a spotting builds (`spot`), the seconds between jumps once aggressive (`jump`) and the seconds
 * of unseen time before it is lost (`lost`). `SPOT_STANCE` scales the spotting by stance, in the same order.
 *
 * Stance is 0 standing, 1 crouched, 2 prone (`stanceOf` reads it from the eye's drop as the walk's controls set it). Hearing is a radius
 * in metres: prone 3, crouched 6, running 25, and walking by the surface underfoot (`HEARING_WALK`).
 */
import type { StepSurface } from "./sound/steps.js";

export type Stance = 0 | 1 | 2;

/** Stand, crouch or prone, by the eye's drop: above .9 is prone, above .38 crouched. */
export function stanceOf(drop: number): Stance {
  return drop > 0.9 ? 2 : drop > 0.38 ? 1 : 0;
}

export type Tier = { readonly sight: readonly [number, number, number]; readonly spot: number; readonly jump: number; readonly lost: number };

export const TIERS: readonly Tier[] = Object.freeze([
  Object.freeze({ sight: Object.freeze([18, 10, 5] as const), spot: 1, jump: 3, lost: 5 }),
  Object.freeze({ sight: Object.freeze([21, 12, 6.5] as const), spot: 0.95, jump: 2.4, lost: 6 }),
  Object.freeze({ sight: Object.freeze([24, 14, 8] as const), spot: 0.9, jump: 1.8, lost: 7 }),
]);

/** The stage for a count of lanterns lit: clamped to 1 to 3. */
export function tierFor(lit: number): Tier {
  return TIERS[Math.min(3, Math.max(1, lit)) - 1]!;
}

export const SPOT_STANCE: readonly [number, number, number] = Object.freeze([1, 1.57, 2.82] as const);

export const GAZE: { readonly range: number; readonly seconds: number; readonly near: number; readonly edge: number } = Object.freeze({
  range: 25,
  seconds: 3,
  near: 30,
  edge: 0.15,
});

export const STALK: {
  readonly keep: number;
  readonly rungs: readonly number[];
  readonly idle: number;
  readonly clue: number;
  readonly flicker: number;
  readonly fade: number;
  readonly kind: number;
  readonly kindMost: number;
  readonly far: number;
} = Object.freeze({
  keep: 6,
  rungs: Object.freeze([12, 8, 5, 3]),
  idle: 4.8,
  clue: 2.6,
  flicker: 0.92,
  fade: 0.56,
  kind: 0.12,
  kindMost: 3,
  far: 49,
});

/**
 * The statue (a ground's monster that moves only while it is not looked at): the seconds between its jumps by stage (`every`, from the start of
 * one to the start of the next), the metres of a jump (`step`), the nearest it lands to the player (`stop`; there it stands) and how far from the player, out of its ground, it ends (`end`). Never faster than a walking player (5.25 m/s): at its quickest
 * it makes 3.6 m/s, so a player who walks on is not overtaken from behind, and one who stares at it is killed by the stare, not by it.
 */
/**
 * An aggressive monster hunts on this far (m, along the route) past its ground's end, and does not give the hunt up for the next ground's calm monster.
 * 0 turns the hunt past a ground off: the monster ends at its ground's end, as it did before. (The owner has not yet said yes to this chase.)
 */
export const HUNT_BEYOND = 45;

export const STATUE: { readonly every: readonly [number, number, number]; readonly step: number; readonly stop: number; readonly end: number; readonly ahead: number } = Object.freeze({
  every: Object.freeze([1.7, 1.4, 1.1] as const), step: 4, stop: 3, end: 30, ahead: 18,
});

/**
 * The pair (two statues in one ground): the second comes in when the player is `enter` (a share) of the way into the ground, on the road `back`
 * metres from the player (the first of those that stands), behind them while the first is still ahead and ahead of them once the first is beside or
 * behind, and always more than 120 degrees from the first as the player sees them (`apart` is the cosine of the least angle); each is its own statue (jumps `STATUE.step`, on `STATUE.every`) that stops `stop` m short of a moving player (its own number, apart from
 * the single statue's `STATUE.stop`: a walker needs room to go round it), but only `STATUE.stop` short of one moving slower than `still` m/s: a player
 * who stands and looks away is reached as ever.
 */
export const PAIR: { readonly enter: number; readonly back: readonly number[]; readonly apart: number; readonly stop: number; readonly still: number } = Object.freeze({
  enter: 1 / 3, back: Object.freeze([14, 13, 15, 12, 16]), apart: -0.5, stop: 5, still: 1,
});

/**
 * The blocker (it stands in the road): the least seconds between its side-steps (`every`), the farthest one is (`across`), and the distance
 * inside which it stays put (`hold`). It is heard by a standing player who runs, or who walks on a `loud` surface, within the hearing radius of that
 * stance and surface; a crouched or prone one is never heard (the searcher's clue still comes from `hearing`).
 */
export const BLOCKER: { readonly every: number; readonly across: number; readonly hold: number; readonly loud: readonly StepSurface[] } = Object.freeze({
  every: 3, across: 3, hold: 8, loud: Object.freeze(["wood"] as readonly StepSurface[]),
});

/** Walking hearing radius by the surface underfoot, in metres. */
const HEARING_WALK: Readonly<Record<StepSurface, number>> = Object.freeze({ concrete: 13, wood: 16, grass: 9, gravel: 13 });
const HEARING_CROUCH = 6;
const HEARING_PRONE = 3;
const HEARING_RUN = 25;

/**
 * How far a player is heard, in metres. A prone or crouched player is heard within the stance's radius whatever the surface; standing,
 * a running player within `HEARING_RUN`, and a walking one by the surface.
 */
export function hearing(stance: Stance, running: boolean, floor: StepSurface): number {
  if (stance === 2) return HEARING_PRONE;
  if (stance === 1) return HEARING_CROUCH;
  return running ? HEARING_RUN : HEARING_WALK[floor];
}
