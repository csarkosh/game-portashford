/**
 * A joiner whose host is far away, and a teleport (`farKeep.ts`): a body that appears far from every other is an arrival, not a late walk.
 */
import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { AT, createFarKeeper, type FarKeeper, type FarTransport } from "../../src/farKeep.js";
import { FAR_LENGTH } from "../../src/sim/roadside/farLattice.js";
import { farCounts, resetFarCounts } from "../../src/sim/roadside/farHold.js";
import { farHeld } from "../../src/sim/roadside/farWalk.js";
import { stopsFor } from "../../src/sim/roadside/lookup.js";

const SEED = 20261121;
const silent: FarTransport = { ask: () => false, relay: () => undefined, drop: () => undefined };

function frame(keeper: FarKeeper, zs: readonly number[], ticks = true): void {
  if (ticks) {
    AT[0] = zs[0] as number;
    keeper.ensureOne(SEED);
  }
  keeper.begin();
  for (const z of zs) {
    AT[0] = z;
    keeper.add();
  }
  keeper.step(SEED);
}

describe("a body that appears far away", () => {
  it("is an arrival and not a late walk: a joiner's host in the first snapshot, a teleport of the local player", () => {
    stopsFor(SEED);
    const keeper = createFarKeeper(silent, () => 0);
    keeper.release(SEED);
    resetFarCounts();
    // The joiner's own player at the town for a while.
    for (let k = 0; k < 30; k++) frame(keeper, [0]);
    expect(keeper.stats().late).toBe(0);
    // The first snapshot puts the host 60 km away.
    frame(keeper, [0, 60000]);
    const s = keeper.stats();
    expect(s.arrived, "the windows round the host were walked as an arrival").toBeGreaterThan(0);
    expect(s.late).toBe(0);
    expect(farHeld(SEED, Math.floor(60000 / FAR_LENGTH))).toBe(true);
    // The host drives on, a continuous body: nothing more walked while its windows are held; a window not yet held is late as ever.
    const walked = farCounts().walked;
    for (let k = 0; k < 60; k++) frame(keeper, [0, 60000 + k]);
    expect(farCounts().walked).toBe(walked);
    expect(keeper.stats().late).toBe(0);
    // The local player is moved 30 km (a teleport): its tick's ensure walks, counted as an arrival.
    AT[0] = -30000;
    keeper.ensureOne(SEED);
    const after = keeper.stats();
    expect(after.late).toBe(0);
    expect(after.arrived).toBeGreaterThan(s.arrived);
    keeper.release(SEED);
  }, 120_000);
});
