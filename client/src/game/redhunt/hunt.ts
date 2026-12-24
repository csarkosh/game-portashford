/**
 * The hunt as the scene shows it, as a pure function so the rule can be tested without a GPU: the red cast a hunt of the bell's strength
 * gives. The creatures of the hunt are `creatures.ts`' and `creatureParts.ts`'.
 */
import type { Run } from "../../wood/world/run.js";
import { castOf } from "./look.js";

/**
 * The one strength of the hunt for this frame (0 to 1, the calm cap in it): 0 with no run and once the call is answered, otherwise `huntLook`'s. The side writes it to `hunt.cast` in `beforeSync`
 * (after a respawn has replaced the run), before the renderer reads it, and the cast, the moon, the floor, the mist, the backdrop, the lanterns and their cones all take this one number.
 */
export function castFor(run: Run | null, calm: boolean): number {
  return run === null || run.phase === "won" ? 0 : huntLook(run, calm).cast;
}

/** The red cast this frame: 0 while no hunt is on, following the bell's `hell` (which ramps) otherwise. */
export function huntLook(run: Run, calm: boolean): { cast: number } {
  return { cast: castOf(run.bell.hell, calm) };
}
