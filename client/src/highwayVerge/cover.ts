import { vnoise } from "../game/town/groundNoise.js";

// Remap only the blade renderer's distance. The original altitude, slope,
// canopy, trail, feature masks and clump LOD rules still apply.
export function bladeDistance(seed: number, x: number, z: number, distance: number): number {
  if (distance <= 5.5 || distance >= 13.5) return distance;
  const fringe = 5.5 + vnoise(seed, z, 3.6) * 0.83 + vnoise(seed ^ 733, z + x, 0.9) * 0.46;
  const depth = Math.max(0, distance - fringe);
  return Math.max(distance, 7.5 + 6 * depth / (depth + 1.27));
}

// Use the same fringe for distant tufts and nearby blades. The renderer
// samples at cell centres, then checks the jittered root against the shoulder.
export function vergeDensity(distance: number, x: number, z: number, seed: number): number {
  if (distance >= 21) return 1;
  const t = Math.max(0, Math.min(1, (distance - 9) / 12));
  const patch = 0.62*vnoise(seed ^ 157,z+x*0.38,5.7)+0.38*vnoise(seed ^ 532,x-z,2.2);
  return 1 + (2.2*patch-0.57) * (1 - t*t*(3-2*t));
}
