/**
 * The Ascent's looking count (`Gaze.level`, 0 to 1) as the picture's distortion, so the count can be read from the screen alone: the same
 * parts the cold open's visits distort the picture with (`seenParts` in `coldScore.ts`: static over the picture, red split from blue, a tear,
 * the edges darkened), sized by the level as a visit's strength is, and drawn live through the scare's player (`ScarePlayer.live`).
 * Pure: no clock, no random (the tear is drawn from a stream seeded by the frame, so two machines agree).
 */
import type { ScareState } from "../scare/score.js";
import { stream } from "./coldScore.js";

/** The level from which the picture is split (and may tear): `Gaze.level` is at most 0.22 from nearness or sight alone, and from 0.35 while looked at. */
const SPLIT_FROM = 0.25;
/** The top of the soft stage (`Gaze.level` from nearness or sight alone). */
const SOFT_TOP = 0.22;

const r4 = (x: number): number => Math.round(x * 10_000) / 10_000;

/**
 * The distortion for `level` on score frame `frame` (a thirtieth of a second): null at 0 or less with no burst. Under `calm` (reduced flashing) the edges
 * alone, darker, with no static, split or tear: nothing that flashes, a burst included. `extra.seen` (0 to 1, the monster in view) gives the soft stage a small
 * split and a light tear; `extra.burst` (0 to 1, the monster's jump) adds split, static and a tear over whatever the level gives, and never the edge.
 */
export function gazeState(level: number, frame: number, calm: boolean, extra?: { seen?: number; burst?: number }): ScareState | null {
  const burst = calm ? 0 : Math.min(1, extra?.burst ?? 0);
  if (!(level > 0) && !(burst > 0)) return null;
  const i = Math.min(1, Math.max(0, level));
  if (calm) return { edge: r4(0.7 * i) };
  const seen = Math.min(1, Math.max(0, extra?.seen ?? 0));
  let state: { edge?: number; snow: number; split?: number; tear?: boolean };
  if (!(i > 0)) state = { snow: 0 };
  else if (i < SPLIT_FROM) {
    // Nearness alone is edge and static: no split and no tear, so the scare never reads the game's picture for it; in view, a small split and a light tear.
    // No floor: every part grows from exactly 0 at level 0 (the static and the in-view parts with the square of the way to the soft stage's top).
    const q = Math.min(1, i / SOFT_TOP) ** 2, ramp = q * seen;
    state = { edge: r4(0.55 * i), snow: r4(0.6 * (0.1 + 0.2 * i) * q) };
    if (seen > 0) state = { ...state, split: r4((2 * ramp) / 960), ...(stream(frame)() < 0.08 * ramp ? { tear: true } : {}) };
  } else {
    state = {
      edge: r4(0.55 * i),
      snow: r4(0.6 * (0.1 + 0.2 * i)),
      split: r4((2 + 10 * i) / 960),
      ...(i > 0.5 && stream(frame)() < 0.15 + 0.6 * i ? { tear: true } : {}),
    };
  }
  if (burst > 0) {
    state = {
      ...state,
      snow: Math.max(state.snow, r4(0.6 * (0.1 + 0.4 * burst))),
      split: Math.max(state.split ?? 0, r4((4 + 10 * burst) / 960)),
      ...(state.tear || stream(frame)() < 0.3 + 0.7 * burst ? { tear: true } : {}),
    };
  }
  return state;
}
