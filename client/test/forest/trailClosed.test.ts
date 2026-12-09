/**
 * Trailheads are parked: in the game (where nothing opens them) no stop is eligible, so no record, mask, solid or part of a trailhead exists. This file must NOT import `./trails.js`, which opens them for the trail tests.
 */
import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { heldWindows } from "../../src/sim/roadside/lookup.js";
import { installStops } from "../../src/sim/roadside/prepare.js";
import { trailEligible } from "../../src/sim/forest/trailSearch.js";
import { trailEligibleCount, trailNear, trailheadsOfWindow } from "../../src/sim/forest/trailhead.js";
import { shelterStepsNear } from "../../src/sim/forest/shelterSteps.js";
import { walked } from "../roadside/worlds.js";

describe("parked trailheads", () => {
  it("makes nothing of a trailhead while they are closed", () => {
    const seed = -140166046;
    const table = walked(seed).table;
    installStops(seed, table);
    const w = heldWindows(seed)[0]!;
    let pulloffs = 0;
    for (let i = 0; i < table.n; i++) {
      expect(trailEligible(table, i)).toBe(false);
      if (table.side[i] === 1) pulloffs++;
    }
    expect(pulloffs).toBeGreaterThan(5);
    expect(trailEligibleCount(w)).toBe(0);
    expect(trailheadsOfWindow(w).length).toBe(0);
    // Where a trailhead's trail and shelter stood when open (stop 2 of this world): nothing now.
    expect(trailNear(seed, -228, -16872)).toBeNull();
    expect(shelterStepsNear(seed, -228, -16872)).toBeNull();
  });
});
