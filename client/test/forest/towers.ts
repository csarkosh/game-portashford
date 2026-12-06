/** The towers the tower tests share: lookouts found by scanning the project's worlds (cells i 0..23, j -12..11), the first `count` of them. */
import "../../src/terrain.js";
import { towerPlan, type TowerPlan } from "../../src/sim/forest/tower.js";
import { ALL_SEEDS } from "../town/estuaryZones.js";

export type FoundTower = { seed: number; i: number; j: number; plan: TowerPlan };

const done = (f: FoundTower[]): boolean => f.length >= 16 && [0, 1, 2, 3].every((v) => f.some((t) => t.plan.variant === v));

let cache: { found: FoundTower[]; scanned: number } | null = null;

/** The first 16 towers in the scan, then any further ones needed until all four variants are among them (the first 16 held no variant 0), and how many cells were scanned. */
export function sixteenTowers(): { found: FoundTower[]; scanned: number } {
  if (cache !== null) return cache;
  const found: FoundTower[] = [];
  let scanned = 0;
  for (const seed of ALL_SEEDS) {
    for (let i = 0; i < 24; i++) {
      for (let j = -12; j < 12; j++) {
        if (done(found)) break;
        scanned++;
        const plan = towerPlan(seed, i, j);
        // Past the sixteenth, only a tower of a variant not yet seen is kept.
        if (plan !== null && (found.length < 16 || !found.some((t) => t.plan.variant === plan.variant))) found.push({ seed, i, j, plan });
      }
    }
    if (done(found)) break;
  }
  cache = { found, scanned };
  return cache;
}
