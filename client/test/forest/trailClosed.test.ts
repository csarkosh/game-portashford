/**
 * Closed is a switch (`trailheadsOpen(false)`, followed by `trailheadsForget()` where records are already held), no longer the game's state (they are open by default since the foothill ground, `FOREST_GEN` 9). Closed, no stop is eligible, so no record, mask, solid or part of a trailhead exists. This file does not
 * import `./trails.js`, and it opens them again when it is done, so that nothing else in the thread is left closed.
 */
import "../../src/terrain.js";
import { afterAll, describe, expect, it } from "vitest";
import { heldWindows } from "../../src/sim/roadside/lookup.js";
import { installStops } from "../../src/sim/roadside/prepare.js";
import { trailEligible, trailheadsOpen } from "../../src/sim/forest/trailSearch.js";
import { trailEligibleCount, trailNear, trailheadsForget, trailheadsOfWindow } from "../../src/sim/forest/trailhead.js";
import { shelterStepsNear } from "../../src/sim/forest/shelterSteps.js";
import { walked } from "../roadside/worlds.js";
import { TRAIL_SEEDS } from "./trails.js";

afterAll(() => {
  trailheadsOpen(true);
  trailheadsForget();
});

describe("closed trailheads", () => {
  it("makes nothing of a trailhead while they are closed, and something when they are open", () => {
    const seed = TRAIL_SEEDS[0] as number;
    const table = walked(seed).table;
    installStops(seed, table);
    const w = heldWindows(seed)[0]!;
    trailheadsOpen(true);
    let eligible = 0;
    for (let i = 0; i < table.n; i++) if (trailEligible(table, i)) eligible++;
    expect(eligible).toBeGreaterThan(0);
    expect(trailEligibleCount(w)).toBe(eligible);
    const open = trailheadsOfWindow(w);
    expect(open.length).toBeGreaterThan(0);
    const at = open[0]!;
    expect(trailNear(seed, at.x, at.z)).not.toBeNull();
    expect(shelterStepsNear(seed, at.x, at.z)).not.toBeNull();

    // The switch is read when a window's records are first held, so the held ones are let go with it.
    trailheadsOpen(false);
    trailheadsForget();
    let pulloffs = 0;
    for (let i = 0; i < table.n; i++) {
      expect(trailEligible(table, i)).toBe(false);
      if (table.side[i] === 1) pulloffs++;
    }
    expect(pulloffs).toBeGreaterThan(5);
    expect(trailEligibleCount(w)).toBe(0);
    // Where a trailhead's shelter stood when open: nothing now.
    expect(trailNear(seed, at.x, at.z)).toBeNull();
    expect(shelterStepsNear(seed, at.x, at.z)).toBeNull();
  });
});
