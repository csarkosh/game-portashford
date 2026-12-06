import { describe, expect, it } from "vitest";
import { stickThrottle } from "../src/game/car/touchThrottle.js";

describe("a touch driver's stick as the pedal", () => {
  it("full right and full left keep the throttle at full", () => {
    expect(stickThrottle(1, 0)).toBe(1);
    expect(stickThrottle(-1, 0)).toBe(1);
  });
  it("forward is the stick's push, as it was", () => {
    expect(stickThrottle(0, 1)).toBe(1);
    expect(stickThrottle(0, 0.4)).toBeCloseTo(0.4);
  });
  it("back is the brake or reverse, as it was", () => {
    expect(stickThrottle(0, -1)).toBe(-1);
    expect(stickThrottle(0.5, -0.5)).toBe(-0.5);
  });
  it("a small push stays small and a still stick gives nothing", () => {
    expect(stickThrottle(0, 0)).toBe(0);
    expect(stickThrottle(0.1, 0.1)).toBeCloseTo(Math.SQRT2 / 10);
  });
  it("a diagonal never goes past full", () => {
    expect(stickThrottle(1, 1)).toBe(1);
  });
});
