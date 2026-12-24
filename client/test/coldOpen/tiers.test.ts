import { describe, expect, it } from "vitest";
import { GAZE, SPOT_STANCE, STALK, TIERS, hearing, stanceOf, tierFor } from "../../src/game/coldOpen/tiers.js";

describe("the numbers by lanterns lit", () => {
  it("has the spec's three stages", () => {
    expect(TIERS).toEqual([
      { sight: [18, 10, 5], spot: 1, jump: 3, lost: 5 },
      { sight: [21, 12, 6.5], spot: 0.95, jump: 2.4, lost: 6 },
      { sight: [24, 14, 8], spot: 0.9, jump: 1.8, lost: 7 },
    ]);
    expect(tierFor(0)).toBe(TIERS[0]);
    expect(tierFor(2)).toBe(TIERS[1]);
    expect(tierFor(9)).toBe(TIERS[2]);
  });
  it("has the looking rule and the monster's fixed numbers", () => {
    expect(GAZE).toEqual({ range: 25, seconds: 3, near: 30, edge: 0.15 });
    expect(STALK).toEqual({ keep: 6, rungs: [12, 8, 5, 3], idle: 4.8, clue: 2.6, flicker: 0.92, fade: 0.56, kind: 0.12, kindMost: 3, far: 49 });
    expect(SPOT_STANCE).toEqual([1, 1.57, 2.82]);
  });
  it("reads the stance from the eye's drop as the walk's controls set it", () => {
    expect([0, 0.38, 0.39, 0.57, 0.9, 0.91, 1.15].map(stanceOf)).toEqual([0, 0, 1, 1, 1, 2, 2]);
  });
  it("hears by stance, running and floor", () => {
    expect(hearing(2, false, "concrete")).toBe(3);
    expect(hearing(1, false, "wood")).toBe(6);
    expect(hearing(0, true, "grass")).toBe(25);
    expect(hearing(0, false, "wood")).toBe(16);
    expect(hearing(0, false, "concrete")).toBe(13);
    expect(hearing(0, false, "gravel")).toBe(13);
    expect(hearing(0, false, "grass")).toBe(9);
  });
});
