/** The towers the tower tests share: the towers of tower cells ti 0..11, tj -6..5 of the project's worlds, in order, the first 16 and then any more needed for every variant to be among them. */
import "../../src/terrain.js";
import { towerPlan, type TowerPlan } from "../../src/sim/forest/tower.js";
import { ALL_SEEDS } from "../town/estuaryZones.js";

export type FoundTower = { seed: number; i: number; j: number; plan: TowerPlan };

const done = (f: FoundTower[]): boolean => f.length >= 16 && [0, 1, 2, 3].every((v) => f.some((t) => t.plan.variant === v));

let cache: { found: FoundTower[]; scanned: number } | null = null;

/** The first 16 towers in the scan, then any further ones needed until all four variants are among them, and how many cells were scanned. */
export function sixteenTowers(): { found: FoundTower[]; scanned: number } {
  if (cache !== null) return cache;
  const found: FoundTower[] = [];
  let scanned = 0;
  for (const seed of ALL_SEEDS) {
    for (let i = 0; i < 12; i++) {
      for (let j = -6; j < 6; j++) {
        if (done(found)) break;
        scanned++;
        const plan = towerPlan(seed, i, j);
        if (plan !== null && (found.length < 16 || !found.some((t) => t.plan.variant === plan.variant))) found.push({ seed, i, j, plan });
      }
    }
    if (done(found)) break;
  }
  cache = { found, scanned };
  return cache;
}
