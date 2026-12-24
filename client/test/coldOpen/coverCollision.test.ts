import "../../src/terrain.js";
import { afterEach, describe, expect, it } from "vitest";
import { createForest } from "@csarkosh/engine/sim/forest";
import { WALK_RULES, createWalkWorld } from "../../src/sim.js";
import { HULL_RADIUS } from "../../src/sim/town/hull.js";
import { type Cover } from "../../src/game/coldOpen/cover.js";
import { setSolids } from "../../src/game/solidBoxes.js";

// The walk's collision, as the host and a predicting client run it (`WALK_RULES.constrain`): the cover's pieces are solid only while a night has set them.
const SEED = 20261121;
// A van on the open beach south of the cove, long axis along x, 4 m by 2 m.
const VAN: Cover = { kind: "van", x: -380, z: 420, ux: 1, uz: 0, halfLong: 2, halfWide: 1, height: 2.1, low: false, ground: 0, group: 0, from: 0, to: 4 };

describe("the cover in the walk's rules", () => {
  afterEach(() => setSolids([]));
  const world = () => createWalkWorld(createForest(SEED), true);
  const constrain = (pos: { x: number; y: number; z: number }, vel: { x: number; y: number; z: number }) => WALK_RULES.constrain!(world(), pos, vel);

  it("pushes a hull out of a piece and takes the velocity that points into it", () => {
    setSolids([VAN]);
    const pos = { x: -380.5, y: 4, z: 420.6 }, vel = { x: 0, y: 0, z: -3 };
    constrain(pos, vel);
    // Out of the box by the hull's radius, on the side it was nearest (+z), and no longer walking into it.
    expect(pos.z).toBeGreaterThanOrEqual(VAN.z + VAN.halfWide + HULL_RADIUS - 1e-3);
    expect(pos.x).toBeCloseTo(-380.5, 6);
    expect(vel.z).toBeGreaterThanOrEqual(-1e-9);
  });

  it("pushes a hull whose centre is inside a piece out by the nearest side", () => {
    setSolids([VAN]);
    const pos = { x: -379, y: 4, z: 419.8 }, vel = { x: 0, y: 0, z: 0 };
    constrain(pos, vel);
    expect(pos.z).toBeLessThanOrEqual(VAN.z - VAN.halfWide - HULL_RADIUS + 1e-3);
  });

  it("leaves a hull clear of every piece where it is", () => {
    setSolids([VAN]);
    const pos = { x: -380, y: 4, z: 425 }, vel = { x: 0, y: 0, z: -2 };
    constrain(pos, vel);
    expect(pos).toEqual({ x: -380, y: 4, z: 425 });
    expect(vel).toEqual({ x: 0, y: 0, z: -2 });
  });

  it("leaves the same hull where it is with no solids set", () => {
    setSolids([]);
    const pos = { x: -380.5, y: 4, z: 420.6 }, vel = { x: 0, y: 0, z: -3 };
    constrain(pos, vel);
    expect(pos).toEqual({ x: -380.5, y: 4, z: 420.6 });
    expect(vel).toEqual({ x: 0, y: 0, z: -3 });
  });
});
