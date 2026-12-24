import { describe, expect, it } from "vitest";
import { castOf, hellOf, hunt, writeHellLook } from "../../../client/src/game/redhunt/look.ts";
import { HELL_CAST } from "../../../client/src/game/redhunt/night.ts";

const STEPS = Array.from({ length: 101 }, (_, i) => i / 100);

describe("the hunt's red cast", () => {
  it("castOf is 0 with no hunt and 1 at full hell", () => {
    expect(castOf(0, false)).toBe(0);
    expect(castOf(0, true)).toBe(0);
    expect(castOf(1, false)).toBe(1);
  });
  it("castOf under calm never exceeds the non-calm value at the same hell, and is capped below 1", () => {
    for (const h of STEPS) {
      expect(castOf(h, true)).toBeLessThanOrEqual(castOf(h, false));
      expect(castOf(h, true)).toBeLessThan(1);
    }
  });
  it("castOf is monotone in hell", () => {
    for (const calm of [false, true]) {
      for (let i = 1; i < STEPS.length; i++) expect(castOf(STEPS[i], calm)).toBeGreaterThanOrEqual(castOf(STEPS[i - 1], calm));
    }
  });
  it("castOf clamps hell outside 0 to 1 and pins the calm cap", () => {
    expect(castOf(-1, false)).toBe(0);
    expect(castOf(2, false)).toBe(1);
    expect(castOf(1, true)).toBe(0.6);
  });
});

describe("hellOf, the hunt's strength", () => {
  it("is castOf's rule: 0 with no hunt, 1 at full hell, 0.6 under calm", () => {
    expect(hellOf(0, false)).toBe(0);
    expect(hellOf(0, true)).toBe(0);
    expect(hellOf(1, false)).toBe(1);
    expect(hellOf(1, true)).toBe(0.6);
    for (const h of STEPS) for (const calm of [false, true]) expect(hellOf(h, calm)).toBe(castOf(h, calm));
  });
});

describe("the frame writes the cast", () => {
  it("writeHellLook puts the tier's one shape and the strength on the look, the same object every call", () => {
    const look = { cast: 0, castShape: null };
    for (const tier of ["high", "low", "medium"]) {
      writeHellLook(look, tier, 0.4);
      const first = look.castShape;
      expect(first).toBe(HELL_CAST[tier === "low" ? "low" : "high"]);
      expect(look.cast).toBe(0.4);
      writeHellLook(look, tier, hellOf(1, true));
      expect(look.castShape).toBe(first);
      expect(look.cast).toBe(0.6);
    }
    expect(HELL_CAST.high).not.toBe(HELL_CAST.low);
  });
  it("hunt.cast is a number the renderer reads", () => {
    expect(typeof hunt.cast).toBe("number");
  });
});
