/**
 * The hunt's red as the engine's colour cast: pure, with no engine import, so the rule can be tested without a GPU. The side writes
 * `hunt.cast` each frame (from `castOf(bell.hell, calm)`) and the renderer copies it to the frame's `look.cast`.
 */

import type { LookCast } from "@csarkosh/engine/game/castShape";
import { CAST, hellCastFor } from "./night.js";

/** The cast the renderer draws this frame, 0 to 1. */
export const hunt: { cast: number } = { cast: 0 };

/** The most a player who plays without flashing sees of the cast. */
export const CALM_CAST = 0.6;

/**
 * The hunt's strength for a hell of `hell` (0 to 1, as `bell.hell` gives it, which already ramps): the engine cast's strength (`look.cast`, which raises `HELL_CAST`) and what `hell.ts` mixes the moon, the floor and the mist by.
 * Stateless: it follows `hell` and cannot limit a rate, so it adds no pulse of its own. Under `calm` the same ramp is scaled to stay below full red.
 */
export function castOf(hell: number, calm: boolean): number {
  const h = hell < 0 ? 0 : hell > 1 ? 1 : hell;
  const cast = calm ? h * CALM_CAST : h;
  return CAST.night + (CAST.red - CAST.night) * cast;
}

/** The hunt's strength: `castOf`'s rule, under the name the colours use. */
export const hellOf = castOf;

/** What the renderer writes to the frame's look each frame: the tier's one cast shape (never a copy) and its strength. */
export function writeHellLook(look: { cast: number; castShape: LookCast | null }, tier: string, strength: number): void {
  look.castShape = hellCastFor(tier);
  look.cast = strength;
}
