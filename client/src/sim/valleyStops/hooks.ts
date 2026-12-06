/**
 * Hands the place the turnouts' hooks (`sim/town/valleyStopHooks.ts`): the lot's ground stage and its mask. Run with the highway's stops' (`sim/roadside/hooks.ts`) on every thread that builds a world,
 * so that the main thread and each world worker lay the same ground.
 */
import { setValleyStopHooks } from "../town/valleyStopHooks.js";
import { VALLEY_GROUND_R, valleyStopFeatureMask, valleyStopGroundInto } from "./ground.js";

export function registerValleyStopHooks(): void {
  setValleyStopHooks({ ground: valleyStopGroundInto, groundR: VALLEY_GROUND_R, mask: valleyStopFeatureMask });
}
