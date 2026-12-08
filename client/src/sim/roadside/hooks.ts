/**
 * Hands the place the stops' hooks (`sim/town/roadsideHooks.ts`): the pull-off's ground stage, mask and paved ground and the table's prepare, install and isPrepared. Run by `coast.ts` on every thread that builds a world,
 * so that the main thread and each world worker lay the same ground.
 */
import { registerValleyStopHooks } from "../valleyStops/hooks.js";
import { setRoadsideHooks } from "../town/roadsideHooks.js";
import { PAD_GROUND_R, padFeatureMask, padGroundInto, padPavedDistance, stopKeepD } from "./groundStop.js";
import { installStops, prepareHeld, stopsPrepared } from "./prepare.js";
import { stopStepsNear } from "./wayStops.js";
import { registerVillageHooks } from "../villages/hooks.js";
import { villageKeepD } from "../villages/keep.js";
import { villageStepsNear } from "../villages/things.js";

export function registerRoadsideHooks(): void {
  // The valleys' turnouts go through a door of their own (`sim/town/valleyStopHooks.ts`), registered here, where every thread that builds a world already comes.
  registerValleyStopHooks();
  // And the valleys' villages' (`sim/town/villageHooks.ts`).
  registerVillageHooks();
  setRoadsideHooks({
    ground: padGroundInto,
    groundR: PAD_GROUND_R,
    // The gas stations' keep, and a highway village's cut face's (`villages/keep.ts`), through the same door.
    keep: (seed, u, uDz, z) => stopKeepD(seed, u, uDz, z) ?? villageKeepD(seed, u, uDz, z),
    mask: padFeatureMask,
    paved: padPavedDistance,
    prepare: prepareHeld,
    install: installStops,
    isPrepared: stopsPrepared,
    // The villages' buildings are walls to a walker through the stops' door: where no stop's steps are, the village's (`villages/things.ts`).
    stepsNear: (seed, x, z) => stopStepsNear(seed, x, z) ?? villageStepsNear(seed, x, z),
  });
}
