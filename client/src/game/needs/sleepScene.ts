/**
 * Going to sleep and waking up, as the local player sees it: the timeline of the camera and the lids (pure; frame seconds, never the sim's). The screen plays the lie-down
 * before the game is told of the press (`needsSide.ts`), so the night's rules are the simulation's own and unchanged.
 *
 * `lying` (the camera goes down onto the back) → `drowsing` (the eyes blink and shut) → `black` (the press is sent; the night passes, or other players are waited for) →
 * `opening` (the eyes open, with a blink) → `rising` (sitting up and standing) → `idle`. A click or a move before the black is a `cancel` back to standing. A resumed game
 * starts at `black` and only wakes. Nothing advances while play is not engaged, and one frame is never more than `MAX_DT`.
 */

import { ARRIVAL_MS } from "../opening/openingModel.js";

/** The stages' lengths, seconds. */
export const LIE_S = 2, DROWSE_S = 3.5, BLACK_S = 1.5, OPEN_S = 2.5, RISE_S = 2, CANCEL_S = 0.6;
/** How long the black sends the press, and how long it waits for the game to answer it before waking anyway, seconds. */
export const SEND_S = 0.2, REFUSED_S = 3;
/** How long a resumed game stays black once play is engaged, seconds: past the fade of the loading picture from over the view, so the eyes open on the room. */
const WAKE_AFTER_S = ARRIVAL_MS / 1000 + 0.2;
/** The most one frame moves the scene on, seconds. */
const MAX_DT = 0.1;

export type SleepStage = "idle" | "lying" | "drowsing" | "black" | "opening" | "rising" | "cancel";

export type SleepScene = {
  stage: SleepStage;
  /** Seconds in the stage. */
  t: number;
  /** A resumed game's wake: no press is sent. */
  wake: boolean;
  /** The night's shift as the scene began: another one is a night passed. */
  shiftAt: number;
  /** Whether the game has had the player asleep. */
  slept: boolean;
  /** The camera's weight and the lids as a cancel began. */
  from: number;
  lidFrom: number;
};

/** A resumed game's wake, asked by the save's restore and taken by the needs' half of the session. */
export const WAKE_ASK: { on: boolean } = { on: false };

export function newSleepScene(): SleepScene {
  return { stage: "idle", t: 0, wake: false, shiftAt: 0, slept: false, from: 0, lidFrom: 0 };
}

function to(s: SleepScene, stage: SleepStage): void {
  s.stage = stage;
  s.t = 0;
}

/** The player presses at the bed. */
export function startSleep(s: SleepScene, shift: number): void {
  s.wake = false;
  s.slept = false;
  s.shiftAt = shift;
  to(s, "lying");
}

/** Straight to the black: a resumed game's wake, or a player the game already has asleep. */
export function startBlack(s: SleepScene, shift: number, wake: boolean): void {
  s.wake = wake;
  s.slept = !wake;
  s.shiftAt = shift;
  to(s, "black");
}

/** A click or a move before the eyes are shut. */
export function cancelSleep(s: SleepScene, reduced: boolean): void {
  if (s.stage !== "lying" && s.stage !== "drowsing") return;
  s.from = weightOf(s, false);
  s.lidFrom = lidsOf(s, reduced);
  to(s, "cancel");
}

/** One frame. `asleep` and `shift` are what the game holds of the local player and the night. */
export function stepSleep(s: SleepScene, frame: { dt: number; engaged: boolean; asleep: boolean; shift: number }): void {
  if (s.stage === "idle" || !frame.engaged) return;
  s.t += Math.max(0, Math.min(MAX_DT, frame.dt));
  // A frame's sum of tenths falls a hair short of a stage's length.
  const t = s.t + 1e-6;
  if (s.stage === "lying") {
    if (t >= LIE_S) to(s, "drowsing");
  } else if (s.stage === "drowsing") {
    if (t >= DROWSE_S) to(s, "black");
  } else if (s.stage === "black") {
    if (s.wake) {
      if (t >= WAKE_AFTER_S) to(s, "opening");
      return;
    }
    if (frame.asleep) {
      s.slept = true;
      return;
    }
    const answered = s.slept || frame.shift !== s.shiftAt;
    if (t >= (answered ? BLACK_S : REFUSED_S)) to(s, "opening");
  } else if (s.stage === "opening") {
    if (t >= OPEN_S) to(s, "rising");
  } else if (s.stage === "rising") {
    if (t >= RISE_S) to(s, "idle");
  } else if (t >= CANCEL_S) to(s, "idle");
}

/** Whether a command sent now carries the press that lays the player down. */
export function sendsPress(s: SleepScene): boolean {
  return s.stage === "black" && !s.wake && !s.slept && s.t < SEND_S;
}

/** Whether the player's own moves are held back. Asleep in the black (others awake), a move is the game's: it gets them up. */
export function holdsMoves(s: SleepScene, asleep: boolean): boolean {
  return s.stage !== "idle" && !(s.stage === "black" && asleep);
}

const ease = (k: number): number => {
  const c = Math.max(0, Math.min(1, k));
  return c * c * (3 - 2 * c);
};

/** The lids' keys as [seconds, how shut]: two slow blinks before they stay shut, and one as they open. */
const SHUTTING: readonly (readonly [number, number])[] = [[0, 0.12], [0.6, 0.75], [1.1, 0.2], [1.9, 0.9], [2.5, 0.45], [DROWSE_S, 1]];
const OPENING: readonly (readonly [number, number])[] = [[0, 1], [0.8, 0.35], [1.2, 0.9], [1.8, 0.15], [OPEN_S, 0]];

function along(keys: readonly (readonly [number, number])[], t: number): number {
  for (let i = 1; i < keys.length; i++) {
    const [at, v] = keys[i]!;
    if (t <= at) {
      const [from, was] = keys[i - 1]!;
      return was + (v - was) * ease((t - from) / (at - from));
    }
  }
  return keys[keys.length - 1]![1];
}

/** How shut the eyes are, 0 to 1. With Reduce Motion they fade out and in with no blink. */
export function lidsOf(s: SleepScene, reduced: boolean): number {
  switch (s.stage) {
    case "lying": return reduced ? ease(s.t / (LIE_S + DROWSE_S)) : 0.12 * ease(s.t / LIE_S);
    case "drowsing": return reduced ? ease((LIE_S + s.t) / (LIE_S + DROWSE_S)) : along(SHUTTING, s.t);
    case "black": return 1;
    case "opening": return reduced ? 1 - ease(s.t / OPEN_S) : along(OPENING, s.t);
    case "cancel": return s.lidFrom * (1 - ease(s.t / CANCEL_S));
    default: return 0;
  }
}

/** How far the camera is from the player's own eye (0) to lying on the back (1). Never moved with Reduce Motion. */
export function weightOf(s: SleepScene, reduced: boolean): number {
  if (reduced) return 0;
  switch (s.stage) {
    case "lying": return ease(s.t / LIE_S);
    case "drowsing":
    case "black":
    case "opening": return 1;
    case "rising": return 1 - ease(s.t / RISE_S);
    case "cancel": return s.from * (1 - ease(s.t / CANCEL_S));
    default: return 0;
  }
}
