/**
 * The phone's handset in the player's hand: how far off its hook it is, 0 to 1, as the live game's (`wood/church.ts`, `handle`). It comes up as the use is held, stays up for as long as the player listens, and goes
 * back. The side writes `handset.lift` each frame and the renderer reads it (`phoneParts.ts`). Pure.
 */
export const handset: { lift: number; ring: number } = { lift: 0, ring: 0 };

/** Where the whole lift takes the handset from its rest, in the church's axes (m): to the left, up and toward the player. */
export const LIFT_TO = { x: -0.64, y: 0.18, z: 0.53 } as const;

/** The phone's parts as the rules number them (`progress.ts`): lifting it, listening to it, answering it. */
const LISTEN = 1, ANSWER = 2;
/** Seconds it stays off the hook: through the lines said at the first lift (the live `pickupTurnAt`), a moment for a dead line heard again, and for good once Mum is on it. */
const FIRST_SECONDS = 5.4, LISTEN_SECONDS = 2.6;
/** Seconds it takes to go back. */
const BACK = 0.75;
/** How far from the phone the player may be with it (m): a cord is short. */
export const CORD = 2.6;
/** The seconds of holding over which it comes up (the use takes 0.83 s). */
const RISE_FROM = 0.16, RISE_TO = 0.83;

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(Math.max((x - a) / (b - a), 0), 1);
  return t * t * (3 - 2 * t);
};

export type Handset = {
  /** The phone's part `part` has been used: the handset is up, and stays so for its time. */
  took(part: number): void;
  /** The lift this frame: `using` is whether the phone is being used now, `away` the player's distance from it. */
  step(dt: number, using: boolean, away: number): number;
  reset(): void;
};

export function createHandset(): Handset {
  let held = 0;
  let left = 0;
  return {
    took(part) {
      held = 0;
      left = part === ANSWER ? Infinity : part === LISTEN ? LISTEN_SECONDS : FIRST_SECONDS;
    },
    step(dt, using, away) {
      left = Math.max(0, left - dt);
      if (away > CORD) left = Math.min(left, BACK);
      held = using && left <= 0 ? held + dt : 0;
      return Math.max(smooth(0, BACK, left), smooth(RISE_FROM, RISE_TO, held));
    },
    reset() {
      held = left = 0;
    },
  };
}
