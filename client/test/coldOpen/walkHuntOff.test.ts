import "../../src/terrain.js";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import type { DirectorTown } from "../../src/game/coldOpen/director.js";
import { directorTown } from "../../src/game/coldOpen/coldTown.js";
import { walkGround } from "../../src/sim/car/start.js";
import { HUNT_BEYOND } from "../../src/game/coldOpen/tiers.js";
import { SEED, hunted } from "./huntRig.js";

// The owner has not yet said yes to the hunt past a ground: 0 must give the old ending back.
vi.mock("../../src/game/coldOpen/tiers.js", async (orig) => ({ ...(await orig<typeof import("../../src/game/coldOpen/tiers.js")>()), HUNT_BEYOND: 0 }));

let town: DirectorTown;
beforeAll(() => { town = directorTown(SEED, walkGround(SEED)); }, timeLimit(240_000));

describe("with the hunt past a ground turned off (HUNT_BEYOND 0)", () => {
  it("ends the monster at its ground's end, as it did before", () => {
    expect(HUNT_BEYOND).toBe(0);
    const r = hunted(town);
    r.go(r.g1.to + 3);
    r.run(0.2);
    expect(r.walk.ground).toBeNull();
    expect(r.st.mode).toBe("absent");
  }, timeLimit(120_000));

  it("puts the next ground's monster in at once when the player steps into it", () => {
    const r = hunted(town);
    r.go(r.g2.from + 2);
    r.run(0.2);
    expect(r.walk.ground).toBe(r.g2);
    expect(r.st.how).toBe("statue");
    expect(r.st.mode).toBe("calm");
  }, timeLimit(120_000));
});
