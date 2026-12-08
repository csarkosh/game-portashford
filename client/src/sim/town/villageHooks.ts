/**
 * What the place asks of the valleys' villages (`sim/villages/`), through a door they open, as the turnouts' (`valleyStopHooks.ts`): the town's folder reads nothing of the villages' code (which reads the town), so `place.ts` asks a
 * registry, and the villages register themselves with it (`sim/villages/hooks.ts`, which `sim/roadside/hooks.ts` runs, on every thread that builds a world). A thread that did not register them has no village in its ground or mask.
 *
 * Simulation code: `+ - * /`, `floor`, `abs`, `min`, `max`, `sqrt` only.
 */
import type { FeatureMask } from "@csarkosh/engine/sim/features";

export type VillageHooks = {
  /** A village's grading laid over the staged ground (`villages/ground.ts`): answers whether it changed it, and leaves the answer in `groundR` (height, then the partials in x and z). */
  readonly ground: (seed: number, x: number, z: number, sh: number, sdx: number, sdz: number) => boolean;
  readonly groundR: Float64Array;
  /** The feature mask with a village's buildings and strips shut in it (the input itself where none is near). */
  readonly mask: (seed: number, x: number, z: number, mask: FeatureMask) => FeatureMask;
};

let hooks: VillageHooks | null = null;

/** The villages' hooks, or null where this thread did not register them. */
export function villageHooks(): VillageHooks | null {
  return hooks;
}

/** Registers the villages' hooks (once a thread, before the coast is registered). */
export function setVillageHooks(h: VillageHooks | null): void {
  hooks = h;
}
