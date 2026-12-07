/**
 * Hands the place the villages' hooks (`sim/town/villageHooks.ts`): the grading's ground stage and the mask. Run with the turnouts' (`sim/roadside/hooks.ts`) on every thread that builds a world, so that the main thread and each
 * world worker lay the same ground.
 */
import { setVillageHooks } from "../town/villageHooks.js";
import { VILLAGE_GROUND_R, villageFeatureMask, villageGroundInto } from "./ground.js";

export function registerVillageHooks(): void {
  setVillageHooks({ ground: villageGroundInto, groundR: VILLAGE_GROUND_R, mask: villageFeatureMask });
}
