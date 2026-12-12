/**
 * Shared by the roadside tests: the 41 worlds the project's determinism tests use (`estuaryZones.ts`'s `ALL_SEEDS`: the played seed, the 40 test seeds and the map sheet's one more) and
 * each one's walk made once for the file that asks, with its table at the default cut and the town's reach the walk kept clear of.
 */
import { beforeAll } from "vitest";
import "../../src/terrain.js";
import { COVE_Z } from "@csarkosh/engine/sim/olympic";
import { townReachOf } from "../../src/sim/town/clearing.js";
import { planFor } from "../../src/sim/town/planFor.js";
import { buildStops, type Candidates, type StopStats, type StopTable } from "../../src/sim/roadside/stops.js";
import { walkWorld, type Drafts } from "../../src/sim/roadside/walk.js";
import { ALL_SEEDS } from "../town/estuaryZones.js";

export const WORLDS: readonly number[] = ALL_SEEDS;

export type Walked = { seed: number; drafts: Drafts; table: StopTable; stats: StopStats; candidates: Candidates; reachZ: readonly [number, number] };

const CACHE = new Map<number, Walked>();

/** A world's walk, its table at the default cut, made once. */
export function walked(seed: number): Walked {
  let w = CACHE.get(seed);
  if (w === undefined) {
    const drafts = walkWorld(seed);
    const { table, stats, candidates } = buildStops(drafts);
    const reach = townReachOf(planFor(seed));
    w = { seed, drafts, table, stats, candidates, reachZ: [COVE_Z + reach.z0, COVE_Z + reach.z1] };
    CACHE.set(seed, w);
  }
  return w;
}

/** The walks of all 41 worlds may take this long before a file's first test: about 3 minutes on a good runner, twice that on a slow one. */
const WALKS_LIMIT = 900_000;

/**
 * Walks every world before the file's first test, under a limit of its own, so that no test's limit pays for the walks: the first test of a
 * file that looped `WORLDS` ran 3 to 5 minutes of walking inside its own 300 s on a slow runner. Call once, at the top of a file that loops `WORLDS`.
 */
export function walkAllFirst(): void {
  beforeAll(() => {
    for (const seed of WORLDS) walked(seed);
  }, WALKS_LIMIT);
}
