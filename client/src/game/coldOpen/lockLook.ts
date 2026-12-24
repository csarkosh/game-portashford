/* The Ascent's lock as the scare layers draw it: the build-up whose finish is the eye's death (`eyeScare.ts`), made of the same layers and the same
   footage. A pure rule from the lock's stress, its beat (`lockPulse.ts` keeps the beat) and the fade: no clock, no randomness.

   Held for the whole lock: the picture turned red and its edges darkened, the edge rising with stress (the view narrows as death nears). On each lub a
   glimpse of the eye screened over the picture, a cut in and a cut out, larger, nearer and surer as the stress rises; never on the dub, and never
   more than three in a second (a beat is at most 170 a minute, 2.83 a second, and only the lub glimpses). Reduced flashing gets the red and the edge
   alone, steady, changing only with the stress. Where the footage is not whole, the red and the edge alone, as the full variant has them. */
import { DUB_AT, beatRate } from "./lockPulse.js";
import { eyeIndex } from "./eyeFrames.js";
import { lookOf, type ScareLook, type ScareState } from "../scare/score.js";

/** The held red, and the edge's darkness at the lock's start and at death. */
export const LOCK_TINT = "#b0101c";
export const EDGE_LOW = .2;
export const EDGE_HIGH = .9;
/** The picture's own light raised on a held frame at stress 0 and at 1. The hue blend already keeps the night's luminance, so the lift is small: measured, 1.04 puts the middle of the frame about 12 percent over the unlocked night, and each 0.1 more is about a third again. */
export const HELD_BRIGHT = [1.04, 1.1] as const;
/** The glimpse at stress 0 and at 1: the eye's opacity, its scale, the snow over the picture. */
export const GLIMPSE_OPACITY = [.15, .6] as const;
export const GLIMPSE_SCALE = [1, 1.6] as const;
export const GLIMPSE_SNOW = [.1, .35] as const;
/** The footage's light at stress 0 and at 1: the clip is bright, and screened whole it would hide the game under it; the first beats are faint. */
export const GLIMPSE_BRIGHT = [.45, .7] as const;
/** The stress past which a glimpse frame is torn. */
export const TEAR_FROM = .7;
/** How many score frames (thirtieths of a second) a glimpse lasts at stress 0 and at stress 1, before the dub's room cuts it short. */
export const GLIMPSE_FRAMES = [1, 4] as const;
/** The glimpse ends this much of a period before the dub. */
export const DUB_ROOM = .03;
/** The eye's positions in its list that stare at the viewer, stepped through a lub at a time (the last is the death's calm still). */
export const GLIMPSE_AT = [12, 28, 40, 52] as const;

const clamp01 = (x: number): number => Math.max(0, Math.min(1, x));
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/** What the look is made from: the lock's stress 0..1, the beat's phase (in beats) and fade level (`LockBeat`'s), whether the footage is whole, reduced flashing, and the seconds this frame took (so a glimpse is never shorter than a frame). */
export type LockLookIn = { stress: number; phase: number; level: number; whole: boolean; calm: boolean; dt?: number };

/** The edge's darkness at a stress, before the fade. */
export const lockEdge = (stress: number): number => EDGE_LOW + (EDGE_HIGH - EDGE_LOW) * clamp01(stress);

/** How far into a beat (a share of its period) a glimpse lasts at this stress. */
export function glimpseWidth(stress: number, dt = 1 / 30): number {
  const s = clamp01(stress);
  const frames = Math.round(lerp(GLIMPSE_FRAMES[0], GLIMPSE_FRAMES[1], s));
  const room = DUB_AT - DUB_ROOM;
  const perFrame = beatRate(s) / 60;
  return Math.min(room, Math.max(frames / 30, dt) * perFrame);
}

/** Whether a glimpse is on at this phase: the lub's first part, and never the dub. */
export function glimpseOn(stress: number, phase: number, dt = 1 / 30): boolean {
  return phase - Math.floor(phase) < glimpseWidth(stress, dt);
}

/** The look to draw this frame, or null for nothing. */
export function lockLook(i: LockLookIn): ScareLook | null {
  if (!(i.level > 0)) return null;
  const s = clamp01(i.stress);
  const state: { -readonly [K in keyof ScareState]: ScareState[K] } = { tint: LOCK_TINT, edge: Math.round(lockEdge(s) * clamp01(i.level) * 100) / 100 };
  const lub = Math.floor(i.phase);
  // No glimpse while the frame comes up or goes, nor with the lock gone (stress 0).
  if (!i.calm && i.whole && s > 0 && i.level >= 1 && glimpseOn(s, i.phase, i.dt)) {
    state.clip = eyeIndex(GLIMPSE_AT[((lub % GLIMPSE_AT.length) + GLIMPSE_AT.length) % GLIMPSE_AT.length] as number);
    state.opacity = lerp(GLIMPSE_OPACITY[0], GLIMPSE_OPACITY[1], s);
    state.bright = lerp(GLIMPSE_BRIGHT[0], GLIMPSE_BRIGHT[1], s);
    state.scale = lerp(GLIMPSE_SCALE[0], GLIMPSE_SCALE[1], s);
    state.snow = lerp(GLIMPSE_SNOW[0], GLIMPSE_SNOW[1], s);
    if (s > TEAR_FROM) state.tear = true;
  } else state.bright = Math.round(lerp(HELD_BRIGHT[0], HELD_BRIGHT[1], s) * 100) / 100;
  return lookOf(state, lub * 64 + Math.floor((i.phase - lub) * 64));
}
