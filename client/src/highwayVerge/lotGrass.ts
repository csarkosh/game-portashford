import type { FeatureMask } from "@csarkosh/engine/sim/features";
import { padPavedDistance } from "../sim/roadside/groundStop.js";
import { wayNear } from "../sim/roadside/lookup.js";
import { vnoise } from "../game/town/groundNoise.js";

// Blade rendering only. The ordinary clearance still applies to shrubs,
// trees, the beach path and the entire paved forecourt and driveway.
export function lotGrass(mask: FeatureMask, seed: number, x: number, z: number): FeatureMask {
  if (mask.clutter >= 1) return mask;
  const d = padPavedDistance(seed,x,z);
  if (d <= 0 || d > 3.2 || wayNear(seed,x,z)) return mask;
  const growth = 0.41 + vnoise(seed, z+x, 1.9)*0.49;
  const density = growth * Math.min(1,0.32+d*1.4);
  return { ...mask, clutter: Math.max(mask.clutter,density) };
}
