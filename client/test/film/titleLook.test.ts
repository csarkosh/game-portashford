import { describe, expect, it } from "vitest";
import { sunPositionAt } from "@csarkosh/engine/game/sky";
import { PORTASHTON_LOOK, litGainAt } from "../../src/look.js";
import { TITLE_HOUR, TITLE_LOOK, TITLE_WINDOWS } from "../../src/film/titleLook.js";

describe("the title look", () => {
  it("has a glow, one palette and no warm highlight", () => {
    expect(TITLE_LOOK.glow).toBeDefined();
    expect(TITLE_LOOK.grades.length).toBe(0);
    expect(TITLE_LOOK.palette.highlights.r).toBeLessThanOrEqual(TITLE_LOOK.palette.highlights.g);
  });
  it("wears its palette on the low tier too, where no post chain would lay it on", () => {
    expect(TITLE_LOOK.paletteOnLow).toBe(true);
  });
  it("leaves the game's look alone", () => {
    expect(PORTASHTON_LOOK.paletteOnLow).toBeUndefined();
    expect(PORTASHTON_LOOK.glow).toBeUndefined();
    expect(PORTASHTON_LOOK.grades!.length).toBeGreaterThan(0);
    expect(PORTASHTON_LOOK.palette?.keepWarm).toBeUndefined();
    expect(litGainAt(23)).toBeGreaterThan(2);
  });
  it("throws each red window's light into the air as a shaft 45 m long that widens like a cone: the sky stays dark blue", () => {
    expect(TITLE_LOOK.air).toEqual({ scatter: 0.12, fog: 0.4, lobe: 1, reach: 45, spread: 0.4 });
  });
  it("holds the sky at 19:30 with the sun well down: no sunset in the frame", () => {
    expect(TITLE_HOUR).toBe(19.5);
    expect(TITLE_LOOK.hour).toBe(TITLE_HOUR);
    expect(sunPositionAt(TITLE_LOOK.hour).y).toBeLessThan(-0.15);
  });
  it("pins its weather: no mist of its own, and a steady rain", () => {
    expect(TITLE_LOOK.weather).toMatchObject({ cloudCover: 0.85, mist: 0, rain: 0.45, wetness: 0.8, dread: 0 });
    expect(TITLE_LOOK.exposure).toBe(2.4);
    expect(TITLE_LOOK.finish.line).toBe(0);
  });
  it("pins its rain: faint streaks, far rings and splashes of their own light, drops on the lens", () => {
    expect(TITLE_LOOK.rain).toEqual({ speed: 1, light: 0.25, near: 3, lens: 1.5, length: 3, width: 0.4, alpha: 0.42, ripples: 2, splashes: 150, lensFloor: 0.7, splashLight: 0.3, splashFar: 0.1, splashFade: 20 });
  });
  it("pulls the frame hard to a deep blue and keeps a saturated red out of it, taken back to its hue", () => {
    const p = TITLE_LOOK.palette;
    expect(p.shadows).toMatchObject({ r: 0.006, g: 0.014, b: 0.05, density: 2.6 });
    expect(p.midtones).toMatchObject({ r: 0.05, g: 0.14, b: 0.38, density: 2.6 });
    expect(p.highlights.density).toBe(0.1);
    expect(p.contrast).toBe(1.6);
    expect([p.keepWarm, p.warmSaturation, p.keepRed]).toEqual([1, 3, 1]);
  });
  it("has no grade, so its glow gain is 1 at its hour (the film's own, not play's dusk grade)", () => {
    expect(litGainAt(TITLE_LOOK.hour, TITLE_LOOK)).toBe(1);
  });
  it("throws a halo round the red windows and puts the other night lights and the storefronts out", () => {
    expect(TITLE_LOOK.glow).toEqual({ threshold: 0.5, strength: 3, radius: 3, mist: 1, warm: 1 });
    expect(TITLE_LOOK.water).toEqual({ bed: true, gloss: 0.6, ripple: 2, reflect: 3.5, chop: 1, skyline: 0.45, deep: 0.75, haze: 0.5 });
    expect(TITLE_WINDOWS.others).toBe(0);
    expect(TITLE_WINDOWS.shops).toBe(0);
  });
  it("lights the windows a pure red, as at 21:00, the rooms' and a scatter of a fifth of the never-lit ones too", () => {
    expect(TITLE_WINDOWS.colour[0]).toBeGreaterThan(TITLE_WINDOWS.colour[1] * 50);
    expect(TITLE_WINDOWS).toMatchObject({ gain: 2.1, lightsHour: 21, rooms: 1, darkWindows: 0.7 });
  });
});
