import { describe, expect, it } from "vitest";
import { whole } from "../../src/game/coldOpen/sound/dsp.js";
import { catchLooks } from "../../src/game/forest/mineScare/caught.js";
import { FLASH_FRAMES, intrusion, type Flash } from "../../src/game/forest/mineScare/intrusion.js";
import { cutoff, directLevel } from "../../src/game/forest/mineInside/soundDistance.js";
import { reflections, roomLevel } from "../../src/game/forest/mineScare/mineAcoustics.js";
import { SCARE_FPS } from "../../src/game/scare/score.js";

const rate = 32000;
describe("mine perspective", () => {
  it("puts the first returns after the point source and diffuses them into a decaying tail", () => {
    const input = new Float32Array(rate);
    input[0] = 1;
    const { direct, left, right } = whole(reflections(input, rate));
    expect(direct[0]).toBeCloseTo(.78);
    const first = (a: Float32Array) => a.findIndex(x => x !== 0) / rate;
    expect(first(left)).toBeGreaterThan(.01);
    expect(first(right)).toBeGreaterThan(first(left));
    expect(first(right)).toBeLessThan(.02);
    const energy = (start: number) => left.subarray(start, start + rate / 5).reduce((sum, x) => sum + x*x, 0);
    expect(energy(rate / 5)).toBeGreaterThan(.0001);
    expect(energy(rate / 5)).toBeGreaterThan(energy(rate * .7) * 4);
  });
  it("loses direct sound faster than reflections and muffles a guard behind cover", () => {
    expect(roomLevel(18, 1) / roomLevel(1, 1)).toBeGreaterThan(directLevel(18, false));
    expect(roomLevel(5, 0)).toBeLessThan(roomLevel(5, 1));
    expect(cutoff(18, false)).toBeLessThan(cutoff(1, false));
    expect(cutoff(5, true)).toBeLessThan(cutoff(5, false) * .2);
    expect(directLevel(5, true)).toBeLessThan(directLevel(5, false));
  });
  for (const name of Object.keys(FLASH_FRAMES) as Flash[]) {
    it(name + " keeps both the bass and the attack through its picture cut", () => {
      const { direct, left } = whole(intrusion(name, rate));
      const frames = name === "caught" ? catchLooks(false).length : FLASH_FRAMES[name];
      expect(direct.length).toBe(Math.round(frames * rate / SCARE_FPS));
      let low = 0, body = 0, bite = 0, late = 0;
      for (let i = 0; i < direct.length; i++) {
        const v = direct[i]!;
        low += .025 * (v - low);
        body += low * low;
        bite += (v - low) ** 2;
        if (i > direct.length * .6) late += v*v;
      }
      for (const energy of [body, bite, late]) expect(Math.sqrt(energy / direct.length)).toBeGreaterThan(.01);
      expect(Math.abs(direct.at(-1)!)).toBeLessThan(.001);
      expect(Math.abs(left.at(-1)!)).toBe(0);
    });
  }
});
