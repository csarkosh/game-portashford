import "../../src/terrain.js";
import { beforeAll, describe, expect, it } from "vitest";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import type { DirectorTown } from "../../src/game/coldOpen/director.js";
import { directorTown } from "../../src/game/coldOpen/coldTown.js";
import { walkGround } from "../../src/sim/car/start.js";
import { HUNT_BEYOND } from "../../src/game/coldOpen/tiers.js";
import { SEED, hunted } from "./huntRig.js";

let town: DirectorTown;
beforeAll(() => { town = directorTown(SEED, walkGround(SEED)); }, timeLimit(240_000));

describe("an aggressive monster hunting past its ground", () => {
  it("keeps the hunt when the player steps into the next ground, and the next ground begins when the hunt is 45 m past", () => {
    expect(HUNT_BEYOND).toBe(45);
    const r = hunted(town);
    // Into the next ground (its start is 22 m past the first's end): the hunted ground is held, the next one's calm monster is not put in.
    r.go(r.g2.from + 2);
    r.run(0.2);
    expect(r.g2.from - r.g1.to).toBeLessThan(HUNT_BEYOND);
    expect(r.walk.ground).toBe(r.g1);
    expect(r.walk.stalk).toBe(r.st);
    expect(r.st.mode).toBe("aggressive");
    expect(r.st.how).not.toBe("statue");
    // Past the reach of the hunt, inside the next ground: the hunt ends and the next ground enters as normal.
    r.go(r.g1.to + HUNT_BEYOND + 2);
    r.run(0.2);
    expect(r.g1.to + HUNT_BEYOND + 2).toBeLessThan(r.g2.to);
    expect(r.walk.ground).toBe(r.g2);
    expect(r.st.how).toBe("statue");
    expect(r.st.mode).toBe("calm");
  }, timeLimit(120_000));

  it("ends in a lantern's light, and the next ground begins after it", () => {
    const r = hunted(town);
    r.go(r.g2.from + 2);
    r.run(0.2);
    expect(r.walk.ground).toBe(r.g1);
    r.go(r.lamp(2));
    r.run(0.3);
    expect(r.walk.ground).toBeNull();
    expect(r.st.mode).toBe("absent");
  }, timeLimit(120_000));
});

describe("a ground the hunt carries the player clean through", () => {
  it("is recorded as passed, with no slipped-past line and no sneak, and its monster never plays", () => {
    const r = hunted(town);
    const sneaks = r.walk.sneaks, slipped = r.walk.slipped, grounds = r.walk.grounds as unknown as { from: number; to: number; index: number }[];
    // Grounds start 4 m after the last: a short one right behind the hunted ground's end, and the real third out of reach of the hunt.
    const skipped = { ...r.g2, from: r.g1.to + 4, to: r.g1.to + 30 };
    grounds[r.g2.index] = skipped;
    const passed = (): Set<number> => (r.walk as unknown as { passed: Set<number> }).passed;
    r.go(r.g1.to + 10);
    r.run(0.2);
    expect(r.walk.ground).toBe(r.g1);
    expect(passed().has(skipped.index)).toBe(false);
    // Past the short ground's end, 36 m on: the hunt is still held (under 45 m) and the short ground is done with.
    r.go(r.g1.to + 36);
    r.run(0.2);
    expect(r.walk.ground).toBe(r.g1);
    expect(passed().has(skipped.index)).toBe(true);
    expect(r.walk.slipped).toBeLessThanOrEqual(slipped);
    expect(r.walk.sneaks).toBe(sneaks);
    // Out of the hunt's reach: no ground enters, the short one never plays.
    r.go(r.g1.to + 50);
    r.run(0.3);
    expect(r.walk.ground).toBeNull();
    expect(r.walk.slipped).toBeLessThanOrEqual(slipped);
    expect(r.walk.sneaks).toBe(sneaks);
    expect(passed().has(skipped.index)).toBe(true);
    // Never counted as a ground the player got through unseen, and the hunted ground itself is not recorded as slipped past either.
    expect(passed().has(r.g1.index)).toBe(false);
  }, timeLimit(120_000));

  it("leaves a ground the hunt ends inside to enter as normal, from where the player is", () => {
    const r = hunted(town);
    const passed = (): Set<number> => (r.walk as unknown as { passed: Set<number> }).passed;
    // (An earlier ground's "slipped past" may still be showing as the rig sets up: it only runs down.)
    const slipped = r.walk.slipped;
    r.go(r.g2.from + 2);
    r.run(0.2);
    expect(r.walk.ground).toBe(r.g1);
    expect(passed().has(r.g2.index)).toBe(false);
    r.go(r.g1.to + HUNT_BEYOND + 2);
    r.run(0.2);
    expect(r.walk.ground).toBe(r.g2);
    expect(passed().has(r.g2.index)).toBe(false);
    expect(r.st.how).toBe("statue");
    expect(r.walk.slipped).toBeLessThanOrEqual(slipped);
  }, timeLimit(120_000));
});
