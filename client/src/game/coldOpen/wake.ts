/**
 * The cold open's first seconds, as a script with no engine: she wakes at the end of the dock facing the sea, turns to the town and her
 * look lands on a red window; then the sweep (`sweep.ts`) carries the camera to home and back. The session's side plays it.
 *
 * - **The sea**: from 0 to `TURN_AT` (3.0 s) she looks where the dock faces (`dock.yaw`), level.
 * - **The turn**: over `TURN_OVER` (1.6 s), a smoothstep the shorter way round, to the town look (`town`, the red window her look lands
 *   on, chosen in `coldWorld.ts`), reached at `TOWN_AT` (4.6 s) and held to the sweep's start at `SWEEP_AT` (5.0 s).
 * - **Under the calm choice**: no sweep and no town look; she looks to sea until `SWEEP_AT`, then turns to home over `CALM_TURN` (3 s),
 *   ending at `CALM_END` (8.0 s), where line 2 and the hand-over fall.
 *
 * Pure: the keys are looks only (she does not walk), so there is nothing to move her back.
 */
import { PLAYER_EYE_OFFSET, PLAYER_HALF } from "@csarkosh/engine/sim/constants";
import { deckTopAt } from "../../sim/town/decks.js";
import { footGround } from "../../sim/footGround.js";
import type { DockStart } from "./dock.js";
import type { Home } from "./home.js";
import { aimAt, type LookTarget } from "./lookSteer.js";

/** One moment of the script: from when (seconds of the scene played) and where she looks. */
export type WakeKey = { at: number; look: LookTarget };

/** When her first line begins, seconds. */
export const LINE1_AT = 1;
/** When she begins to turn from the sea to the town, seconds. */
export const TURN_AT = 3;
/** How long the turn takes, seconds. */
export const TURN_OVER = 1.6;
/** When the turn ends and she looks at the town, seconds. */
export const TOWN_AT = TURN_AT + TURN_OVER;
/** When the sweep to home begins (calm: when her turn to home begins), seconds. */
export const SWEEP_AT = 5;
/** Under calm, how long her turn to home takes, and when it ends (line 2 and the hand-over there), seconds. */
export const CALM_TURN = 3;
export const CALM_END = SWEEP_AT + CALM_TURN;

/** Her eye's height in the world where she wakes: what she stands on (the pier's deck, else the ground), the player's middle over it, and the eye over that. */
export function dockEyeY(seed: number, dock: Pick<DockStart, "x" | "z">): number {
  const stands = deckTopAt(seed, dock.x, dock.z) ?? footGround(seed).heightAt(dock.x, dock.z);
  return stands + PLAYER_HALF.y + PLAYER_EYE_OFFSET;
}

/**
 * The waking script: the sea at 0 and until `TURN_AT`, the town look at `TOWN_AT`. Under calm: the sea until `SWEEP_AT`, then home's aim at
 * `CALM_END` (the town look where there is no home). `eye` is her eye's height in the world (the level look where not given: `town.y`).
 */
export function wakeScript(dock: DockStart, town: { x: number; y: number; z: number }, home: Home | null, calm: boolean, eye: number = town.y): WakeKey[] {
  const from = { x: dock.x, y: eye, z: dock.z };
  const sea: LookTarget = { yaw: dock.yaw, pitch: 0 };
  if (calm) return [{ at: 0, look: sea }, { at: SWEEP_AT, look: sea }, { at: CALM_END, look: aimAt(from, home === null ? town : home.aim) }];
  return [{ at: 0, look: sea }, { at: TURN_AT, look: sea }, { at: TOWN_AT, look: aimAt(from, town) }];
}

/** The signed difference of two yaws, the shorter way round. */
function shortWay(a: number, b: number): number {
  return Math.atan2(Math.sin(b - a), Math.cos(b - a));
}

/** Her look at `t` seconds: between two keys a smoothstep in the shorter way round, held before the first and after the last. */
export function wakeLookAt(keys: readonly WakeKey[], t: number): LookTarget {
  const first = keys[0] as WakeKey;
  if (t <= first.at) return { ...first.look };
  for (let i = 1; i < keys.length; i++) {
    const a = keys[i - 1] as WakeKey;
    const b = keys[i] as WakeKey;
    if (t > b.at) continue;
    const u = (t - a.at) / (b.at - a.at);
    const s = u * u * (3 - 2 * u);
    return { yaw: a.look.yaw + shortWay(a.look.yaw, b.look.yaw) * s, pitch: a.look.pitch + (b.look.pitch - a.look.pitch) * s };
  }
  return { ...(keys[keys.length - 1] as WakeKey).look };
}
