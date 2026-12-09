import { describe, expect, it } from "vitest";
import { NIGHT_BASE, OFF_STEPS, ON_STEPS, nightCode } from "../../src/game/town/hours.js";
import { hoursCodeFor, nightShareCode } from "../../src/game/town/townMaterial.js";

/**
 * The shader decodes a surface's hours from a whole code that reaches the pixel interpolated across its triangle, a hair either side of itself.
 * Decoded as it arrives, a code on an exact multiple of the steps floors one step down for some pixels and not others: a window's on and off
 * hours flashed pixel by pixel as the camera moved (the title film's lit window, 2026-12-09). Rounded first, every pixel decodes it alike.
 */
describe("the shader's decode of a surface's hours", () => {
  /** The decode as the shader does it: the on step and the off step of a night code, the code rounded first or not. */
  const decode = (code: number, rounded: boolean): [number, number] => {
    const nk = (rounded ? Math.round(code) : code) - NIGHT_BASE;
    const on = Math.floor(nk / OFF_STEPS);
    return [on, Math.round((nk - on * OFF_STEPS) * 1000) / 1000];
  };
  /** A code as interpolation hands it over: a part in a million under itself. */
  const under = (code: number): number => code * (1 - 1e-6);

  it("rounds the code before it divides it, in the night share and in the hours share", () => {
    expect(nightShareCode("tsWearV.z")).toContain("let nk=round(tsWearV.z)-");
    expect(hoursCodeFor(false)).toContain("let hk=round(tsWearV.z)-");
    expect(hoursCodeFor(true)).toContain("let hk=round(hzc)-");
  });

  it("decodes every night code to its own on and off steps when it arrives a hair under itself", () => {
    for (let on = 0; on < ON_STEPS; on++) {
      for (let off = 0; off < OFF_STEPS; off++) {
        expect(decode(under(nightCode(on, off)), true)).toEqual([on, off]);
      }
    }
  });

  it("is the decode that went wrong unrounded: a code with an off step of 0 a hair under itself took the step before", () => {
    const code = nightCode(20, 0);
    expect(decode(code, false)).toEqual([20, 0]);
    expect(decode(under(code), false)[0]).toBe(19);
  });
});
