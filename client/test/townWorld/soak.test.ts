import { describe, expect, it } from "vitest";
import { SOAKED_AT, stepSoak, type Soak } from "../../src/game/town/room/soak.js";

const run = (s: Soak, rain: number, outside: boolean, onFoot: boolean, secs: number): void => {
  for (let i = 0; i < secs * 10; i++) stepSoak(s, rain, outside, onFoot, 0.1);
};

describe("being soaked", () => {
  it("fills in 45 s of heavy rain outside on foot", () => {
    const s: Soak = { wet: 0 };
    run(s, 0.8, true, true, 44);
    expect(s.wet).toBeLessThan(1);
    expect(s.wet).toBeGreaterThan(SOAKED_AT);
    run(s, 0.8, true, true, 2);
    expect(s.wet).toBe(1);
  });
  it("does not fill under 0.35 of rain, in a car or indoors, and drains over 240 s", () => {
    for (const [rain, outside, onFoot] of [[0.3, true, true], [0.9, true, false], [0.9, false, true]] as const) {
      const s: Soak = { wet: 0 };
      run(s, rain, outside, onFoot, 60);
      expect(s.wet, `${rain} ${outside} ${onFoot}`).toBe(0);
    }
    const s: Soak = { wet: 1 };
    run(s, 0, false, true, 120);
    expect(s.wet).toBeCloseTo(0.5, 5);
    run(s, 0, false, true, 130);
    expect(s.wet).toBe(0);
  });
  it("a step of 0 s changes nothing, and the world starts dry", () => {
    const s: Soak = { wet: 0.4 };
    stepSoak(s, 1, true, true, 0);
    expect(s.wet).toBe(0.4);
    expect(SOAKED_AT).toBe(0.6);
  });
});
