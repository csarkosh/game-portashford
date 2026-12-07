/** The villages of seeds 20261121, 1 and 7, valleys -6 to 6: `npx vitest run test/villages/census.test.ts` prints it. Shared by the tests. */
import "../../src/terrain.js";
import { villageOf } from "../../src/sim/villages/lookup.js";
import type { Village } from "../../src/sim/villages/record.js";

export const SEEDS: readonly number[] = [20261121, 1, 7];
export const KS: readonly number[] = [-6, -5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 6];

const CACHE = new Map<number, (Village | null)[]>();

/** The village (or null) of each valley of KS. */
export function census(seed: number): (Village | null)[] {
  let made = CACHE.get(seed);
  if (made === undefined) {
    made = KS.map((k) => villageOf(seed, k));
    CACHE.set(seed, made);
  }
  return made;
}

export function villagesOf(seed: number): Village[] {
  return census(seed).filter((v): v is Village => v !== null);
}
