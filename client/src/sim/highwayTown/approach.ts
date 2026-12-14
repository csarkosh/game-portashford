import { highwayHeld, highwayVillageOf } from "../villages/lookup.js";
import { VH_WINDOW } from "../town/villageTuning.js";
import type { Box } from "./plan.js";
import { survey, type AccessResult } from "./survey.js";
export type { Access, AccessResult } from "./survey.js";

/** Pending is retryable. No calls to stop-table construction, no ownership
 * of held data. A missing obstacle survey is different from an empty one. */
export function prepareAccess(seed:number,w:number,boxes:readonly Box[]|undefined):AccessResult {
  // The village cache reserves a signed 16-bit window per seed.
  if(!Number.isInteger(w)||w < -32768||w > 32767||!Number.isSafeInteger(seed*65536+w+32768)||!Number.isInteger(seed))return {state:"empty",reason:"invalid key"};
  if(boxes===undefined || !highwayHeld(seed,w)) return {state:"pending"};
  const v=highwayVillageOf(seed,w);
  if(!v)return {state:"empty",reason:"no village"};
  if(v.window!==w || v.zA<w*VH_WINDOW || v.zB>(w+1)*VH_WINDOW ||
     boxes.some(b=>![b.x,b.z,b.width,b.depth].every(Number.isFinite)||b.width<0||b.depth<0))
    return {state:"empty",reason:"invalid survey"};
  return survey(seed,v,boxes);
}
