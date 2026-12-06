/** Shared by the turnouts' tests: the turnouts of valleys -2 to 2 over the first 20 km of x, of a seed, made once for the file. */
import "../../src/terrain.js";
import { turnoutAt } from "../../src/sim/valleyStops/lookup.js";
import type { Turnout } from "../../src/sim/valleyStops/record.js";

export const SEEDS: readonly number[] = [20261121, 1, 7];
export const VALLEYS: readonly number[] = [-2, -1, 0, 1, 2];
export const CELLS = 10;

const CACHE = new Map<number, (Turnout | null)[][]>();

/** `[k][c]` for k = -2..2 (index k + 2) and the 10 cells from 0 to 20,480 m: the turnout of the cell or null. */
export function census(seed: number): (Turnout | null)[][] {
  let made = CACHE.get(seed);
  if (made === undefined) {
    made = VALLEYS.map((k) => Array.from({ length: CELLS }, (_, c) => turnoutAt(seed, k, c)));
    CACHE.set(seed, made);
  }
  return made;
}

/** Every turnout of the census, in valley then cell order. */
export function turnoutsOf(seed: number): Turnout[] {
  return census(seed).flatMap((row) => row.filter((t): t is Turnout => t !== null));
}
