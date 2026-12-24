import { describe, expect, it } from "vitest";
import { walkDim } from "../../src/game/coldOpen/walkView.js";

describe("what dims the picture", () => {
  it("is the night's dark alone for a player who takes the flashing, so a jump is masked by the glitch burst and not by black", () => {
    expect(walkDim(false, 0.2, 1)).toBe(0.2);
    expect(walkDim(false, 0, 0.8)).toBe(0);
  });
  it("is the larger of the dark and the capped smooth dim under reduced flashing", () => {
    expect(walkDim(true, 0.2, 0.32)).toBe(0.32);
    expect(walkDim(true, 0.5, 0.32)).toBe(0.5);
  });
});
