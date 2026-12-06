/**
 * What the place asks of the valleys' turnouts (`sim/valleyStops/`), through a door they open, as the highway's stops' (`roadsideHooks.ts`): the town's folder reads nothing of the turnouts' code (which reads the town), so `place.ts` asks a
 * registry, and the turnouts register themselves with it (`sim/valleyStops/hooks.ts`, which `sim/roadside/hooks.ts` runs, on every thread that builds a world, before the coast is registered). A thread that did not register them has no turnout in its ground or mask.
 *
 * Simulation code: `+ - * /`, `floor`, `abs`, `min`, `max`, `sqrt` only.
 */
import type { FeatureMask } from "@csarkosh/engine/sim/features";

export type ValleyStopHooks = {
  /** A turnout's lot laid over the staged ground (`valleyStops/ground.ts`): answers whether it changed it, and leaves the answer in `groundR` (height, then the partials in x and z). */
  readonly ground: (seed: number, x: number, z: number, sh: number, sdx: number, sdz: number) => boolean;
  readonly groundR: Float64Array;
  /** The feature mask with a lot shut in it (the input itself where none is near). */
  readonly mask: (seed: number, x: number, z: number, mask: FeatureMask) => FeatureMask;
};

let hooks: ValleyStopHooks | null = null;

/** The turnouts' hooks, or null where this thread did not register them. */
export function valleyStopHooks(): ValleyStopHooks | null {
  return hooks;
}

/** Registers the turnouts' hooks (once a thread, before the coast is registered). */
export function setValleyStopHooks(h: ValleyStopHooks | null): void {
  hooks = h;
}
