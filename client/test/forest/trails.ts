/** Shared by the shelter's and the trail mask's tests: the four worlds of the trailhead tests, each one's roadside table held by the thread, and every record of the home window. */
import "../../src/terrain.js";
import { heldWindows } from "../../src/sim/roadside/lookup.js";
import { installStops } from "../../src/sim/roadside/prepare.js";
import { trailheadsOfWindow, type Trailhead } from "../../src/sim/forest/trailhead.js";
import { trailheadsOpen } from "../../src/sim/forest/trailSearch.js";
import { walked } from "../roadside/worlds.js";
import { ALL_SEEDS } from "../town/estuaryZones.js";

// Trailheads are open by default (since the foothill ground, `FOREST_GEN` 9); this makes sure of it for every trail test, whatever a test that closed them left behind.
trailheadsOpen(true);

export const TRAIL_SEEDS: readonly number[] = [-140166046, ...ALL_SEEDS.slice(0, 3)];
export type TrailWorld = { seed: number; recs: Trailhead[] };

let made: TrailWorld[] | null = null;

/** The four worlds with their tables held and their records made, once per file. */
export function trailWorlds(): TrailWorld[] {
  if (made !== null) return made;
  made = TRAIL_SEEDS.map((seed) => {
    installStops(seed, walked(seed).table);
    return { seed, recs: trailheadsOfWindow(heldWindows(seed)[0]!) };
  });
  return made;
}
