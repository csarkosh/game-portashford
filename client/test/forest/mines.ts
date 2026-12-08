/** The mines the mine tests share: the mines of mine cells mi 0..11, mj -6..5 of the project's worlds, in order, the first 24 and then any more needed for every variant, both closures, a car on the rails and a tipped one and a spur to be among them. */
import "../../src/terrain.js";
import { minePlan, type MinePlan } from "../../src/sim/forest/mine.js";
import { ALL_SEEDS } from "../town/estuaryZones.js";

export type FoundMine = { seed: number; i: number; j: number; plan: MinePlan };

const done = (f: FoundMine[]): boolean =>
  f.length >= 24 && [0, 1, 2, 3].every((v) => f.some((m) => m.plan.variant === v)) && f.some((m) => m.plan.closure === 0) && f.some((m) => m.plan.closure === 1) && f.some((m) => m.plan.car.mode === 2) && f.some((m) => m.plan.car.mode === 1) && f.some((m) => m.plan.spur !== 0);

let cache: FoundMine[] | null = null;

/** The first 24 mines in the scan, then any further ones needed (see above). */
export function manyMines(): FoundMine[] {
  if (cache !== null) return cache;
  const found: FoundMine[] = [];
  for (const seed of ALL_SEEDS.slice(0, 6)) {
    for (let i = 0; i < 12; i++) {
      for (let j = -6; j < 6; j++) {
        if (done(found)) break;
        const plan = minePlan(seed, i, j);
        if (plan === null) continue;
        const needed = found.length < 24 || !found.some((m) => m.plan.variant === plan.variant) || !found.some((m) => m.plan.closure === plan.closure) || !found.some((m) => m.plan.car.mode === plan.car.mode) || (plan.spur !== 0 && !found.some((m) => m.plan.spur !== 0));
        if (needed) found.push({ seed, i, j, plan });
      }
    }
    if (done(found)) break;
  }
  cache = found;
  return found;
}
