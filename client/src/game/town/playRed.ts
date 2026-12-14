/**
 * The red windows of play: the films' red carried into the town the player walks through. A share of every window in the town (`PLAY_RED.share`,
 * 70 %: the lit homes' windows, the never-lit ones over shops and offices, the ground floors' as the upper floors') is lit a strong red as the
 * night comes on, each window whole and each at its own moment of dusk, and stays red until the day. The rest keep their own light.
 *
 * A window is chosen by its red key (`redKeyOf` in `windowNight.ts`): a never-lit window's is its night code's rank (`neverCode`), a lit
 * window's its on-step's group after those; it is red when its place in its kind (`redPlace`) is under the share. Its backing, curtain or blind
 * reads the key off the night code (`shaders/townRedBacking.wgsl`); its pane carries the same key in its seed (`RANKED_SEED`, `buildingKit.ts`,
 * `pane`), so the glass is lit in the same red in place of the sky it would reflect (`shaders/townRedPane.wgsl`): the sky's reflection laid
 * over the red is what turned it pink. The glass does the same in a film and in the cold open, by their own choice of red windows.
 *
 * Each red window of play breathes (`shaders/townRedDefs.wgsl`, `townRedBreath`): a slow, uneven heartbeat of two beats, then a sink almost to
 * dark while the ink at the edge of its frame creeps in, each window at its own rate and moment; the finish's own outlines run along that ink.
 * Chosen by the user over two other looks (figures standing in the windows, and a sputter) on rig clips, 2026-12-13. A film's and the cold
 * open's red windows stay steady: their scenes are scripted against them.
 */

/** The red, linear: the films' (`TITLE_WINDOWS.colour`). */
export const RED_COLOUR: readonly [number, number, number] = [1, 0.015, 0.01];
/** The whole part of a red-ranked pane's seed: a plain pane's is 0 to 1, a haze sheet's 2, so 1 and a few steps is free. */
export const RANKED_SEED = 1;
/** A red window's glass in a film or the cold open, lit at this share of the film's gain (`shaders/townRedPane.wgsl`): a strong red, never a pale one. */
export const RED_FILM_PANE = 0.6;
/** How much of what is behind a red window's glass the glass covers once it is lit. */
export const RED_PANE_COVER = 0.94;
/** A red window's backing, curtain or blind, lit at this share of the gain: it shows only where the glass lets it. */
export const RED_BACK_SHARE = 0.5;
/**
 * The red of play: the share of windows, and its gain. At 1 the tone map leaves the red pure, (246, 0, 0) on the rig; at 1.6 it ran to
 * red-orange (246, 58, 10) (rig stills, 2026-12-13).
 */
export type PlayRed = { readonly share: number; readonly gain: number };

export const PLAY_RED: PlayRed = { share: 0.7, gain: 1 };

/** The uniform's four floats: the share and the gain of play's red (both 0, off, for none), a spare 0, and 1: a film's red glass is lit red (0 is the town before it was). */
export function playRedUniform(r: PlayRed | null): [number, number, number, number] {
  return r === null ? [0, 0, 0, 1] : [r.share, r.gain, 0, 1];
}
