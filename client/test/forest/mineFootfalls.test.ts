import { describe, expect, it } from "vitest";
import { whole } from "../../src/game/coldOpen/sound/dsp.js";
import { Footing, MATERIALS } from "../../src/game/forest/mineInside/footing.js";
import { WetSteps } from "../../src/game/forest/mineInside/water.js";
import { DRAGS, TAKES, footfall } from "../../src/game/forest/mineScare/footfalls.js";

describe("mine footfalls", () => {
  it("resolves the surface at the sole, including angled rails above sleepers", () => {
    const floor = new Footing();
    floor.board(1, 1, 1, 0, .5, .045);
    floor.rail([0, .135, 0], [2, .135, 2]);
    floor.rock(3, 3, .11);
    floor.puddle(4, 4, .4);
    expect(floor.at(1, 1)).toBe("steel");
    expect(floor.at(1.34, 1.02)).toBe("wood");
    expect(floor.at(1.34, 1.16)).toBe("gravel");
    expect(floor.at(3, 3)).toBe("rock");
    expect(floor.at(4, 4)).toBe("puddle");
    expect(floor.at(4, 4.37)).toBe("gravel");
  });

  it("marks dry contacts only on travel and keeps the cadence through runoff", () => {
    const feet = new WetSteps();
    feet.advance(1, 1, 0, .25);
    expect(feet.landed).toBe(false);
    expect(feet.advance(1, 1.8, 0, .4)).toBe(0);
    expect(feet.landed).toBe(true);
    expect(feet.footS).toBeGreaterThan(1);
    feet.advance(1, 1.8, 0, .4);
    expect(feet.landed).toBe(false);
    expect(feet.advance(1, 2.5, .2, .4)).toBe(.2);
    expect(feet.footS).toBeLessThan(1);
    expect(feet.advance(1, 3.3, 0, .4)).toBeLessThan(0);
    expect(feet.landed).toBe(true);
    feet.advance(1, 4.1, 0, 0);
    expect(feet.landed).toBe(false);
    feet.advance(18, 6, 0, .4);
    expect(feet.landed).toBe(false);
  });

  it("renders distinct steps and scuffs with a quiet onset and decaying room return", () => {
    const signatures = new Set<number>();
    for (const mat of MATERIALS) for (let i = 0; i < TAKES + DRAGS; i++) {
      const { direct, left, right, sampleRate } = whole(footfall(mat, i));
      const peak = (a: Float32Array) => a.reduce((n, x) => Math.max(n, Math.abs(x)), 0);
      expect(peak(direct)).toBeCloseTo(.78);
      expect(peak(direct.subarray(0, sampleRate * .002))).toBe(0);
      expect(peak(direct.subarray(sampleRate * .4))).toBe(0);
      expect(Math.max(peak(left), peak(right))).toBeCloseTo(.76);
      expect(peak(left.subarray(-240))).toBeLessThan(.02);
      signatures.add(direct[1200]!);
    }
    expect(signatures.size).toBe(MATERIALS.length * (TAKES + DRAGS));
  });
});
