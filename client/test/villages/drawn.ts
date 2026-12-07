/** Shared by the villages' drawing tests: ELKHORN FORD (seed 20261121, valley 1) and one village of each other test seed. */
import "../../src/terrain.js";
import { villageOf } from "../../src/sim/villages/lookup.js";
import type { Village } from "../../src/sim/villages/record.js";
import { SEEDS, villagesOf } from "./census.js";

export const SEED = SEEDS[0] as number;

/** ELKHORN FORD: the 15-building village of seed 20261121's valley 1. */
export function elkhorn(): Village {
  const v = villageOf(SEED, 1);
  if (v === null) throw new Error("ELKHORN FORD");
  return v;
}

/** The villages the drawing tests build: ELKHORN FORD and the first of each other seed. */
export function drawnVillages(): { seed: number; v: Village }[] {
  const out = [{ seed: SEED, v: elkhorn() }];
  for (const seed of SEEDS.slice(1)) {
    const v = villagesOf(seed)[0];
    if (v === undefined) throw new Error(`a village of seed ${seed}`);
    out.push({ seed, v });
  }
  return out;
}
