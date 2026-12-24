import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { paintStep } from "@csarkosh/engine/game/gradeParams";
import { lookRain } from "@csarkosh/engine/game/gameLook";
import { makeWorld } from "../../../client/src/wood/world/place.ts";
import { CAST, MIST, NIGHT, RED_EXPOSURE, RED_FINISH, RED_HAZE, RED_HOUR, RED_PALETTE, redPaletteFor, RED_RAIN_AMOUNT, RED_WEATHER, GRADE_SUN, MOON_FADE, mistCap, moonIntensity, nightFor, nightLeft, redRain, redWeather } from "../../../client/src/game/redhunt/night.ts";
import { RED_LOOK, redLookFor } from "../../../client/src/game/redhunt/redLook.ts";
import { CHURCH_CLEAR, mistBands, nearestBands } from "../../../client/src/game/redhunt/mistPlace.ts";
import { mistCode } from "../../../client/src/game/redhunt/mistCode.ts";
import { castOf } from "../../../client/src/game/redhunt/look.ts";

const T = 120000;
const between = (v, a, b) => Number.isFinite(v) && v >= a && v <= b;

describe("the night's rain", () => {
  it("is off: the one constant is 0 and the look carries no rain and no rain in its weather", () => {
    expect(RED_RAIN_AMOUNT).toBe(0);
    expect(RED_LOOK.rain).toBeUndefined();
    expect(RED_LOOK.weather.rain).toBe(0);
  });
  it("is the live game's thin rain for any other amount, inside the engine's ranges, and the amount scales what is drawn and heard", () => {
    expect(redRain(0)).toBeUndefined();
    for (const amount of [0.2, 0.6, 1]) {
      const r = redRain(amount);
      expect(r).toBeDefined();
      // lookRain clamps to the ranges: a value inside them comes back unchanged.
      const held = lookRain(r);
      expect(held).not.toBeNull();
      expect(held.alpha).toBeCloseTo(r.alpha, 9);
      expect(held.width).toBeCloseTo(r.width, 9);
      expect(held.near).toBeCloseTo(1, 9);
      expect(redWeather(amount).rain).toBeCloseTo(amount, 9);
    }
    // At 1 the streak alpha is the live 0.20 over the engine's own 0.6; at 0.5 it is half of that and the weather's rain (the count, the fog, the sound) is half.
    expect(redRain(1).alpha).toBeCloseTo(0.2 / 0.6, 9);
    expect(lookRain(redRain(0.5)).alpha).toBeCloseTo(lookRain(redRain(1)).alpha / 2, 9);
    expect(redWeather(0.5).rain).toBeCloseTo(redWeather(1).rain / 2, 9);
    expect(redWeather(RED_RAIN_AMOUNT)).toEqual(RED_WEATHER);
  });
});

describe("the mist's values", () => {
  it("come from night.ts: the shader holds no smoothstep edge of its own, and night.ts has the near fade and the band's shape", () => {
    const wgsl = readFileSync(new URL("../../../client/src/game/redhunt/shaders/mist.wgsl", import.meta.url), "utf8");
    for (const m of wgsl.matchAll(/smoothstep\(([^)]*)\)/g)) {
      for (const arg of m[1].split(",")) expect(/^\s*(__[A-Z_]+__|0\.0|1\.0)\s*$/.test(arg) || /^\s*(mist|input)/.test(arg), m[0]).toBe(true);
    }
    expect(MIST.near.from).toBeLessThan(MIST.near.to);
    expect(MIST.reachFrom).toBeGreaterThan(0);
    for (const k of ["across", "floorFade", "topFrom", "grainFrom", "grainTo"]) expect(MIST.shape[k], k).toBeGreaterThan(0);
    const code = readFileSync(new URL("../../../client/src/game/redhunt/mistCode.ts", import.meta.url), "utf8");
    for (const key of ["__NEAR_FROM__", "__NEAR__", "__ACROSS__", "__FLOOR_FADE__", "__TOP_FROM__", "__GRAIN_FROM__", "__GRAIN_TO__"]) expect(code.includes(key) && wgsl.includes(key), key).toBe(true);
  });
});

describe("the mist's shader text", () => {
  it("has every placeholder replaced, by a finite number, and the level's brush is buried", () => {
    const wgsl = readFileSync(new URL("../../../client/src/game/redhunt/shaders/mist.wgsl", import.meta.url), "utf8");
    const body = wgsl.split("/*@body*/")[1];
    expect(body).toMatch(/__[A-Z_]+__/);
    const out = mistCode(body);
    expect(out).not.toMatch(/__[A-Z_]+__/);
    expect(out).not.toMatch(/NaN|Infinity|undefined/);
  });
});

describe("the episode's level", () => {
  it("has a brush, and every brush is buried", () => {
    const level = JSON.parse(readFileSync(new URL("../../../client/levels/redhunt.json", import.meta.url), "utf8"));
    expect(level.brushes.length).toBeGreaterThan(0);
    // Nothing of the episode's level is at or above y -1 anywhere within the world's reach: it cannot be seen from, or stood on, the floor.
    for (const b of level.brushes) expect(b.max[1]).toBeLessThan(-1);
  });
});

describe("one look a tier", () => {
  it("builds the look of each tier from its record, the tiers sharing the hour, the weather, the finish and the rain the shell reads from the game's one look", () => {
    const low = redLookFor("low"), high = redLookFor("high");
    expect(redLookFor("medium")).toEqual(high);
    expect(RED_LOOK).toEqual(high);
    expect(low.exposure).toBe(NIGHT.low.exposure);
    expect(low.haze).toBe(NIGHT.low.haze);
    expect(low.exposure).not.toBe(high.exposure);
    for (const k of ["hour", "weather", "finish", "rain", "weatherName"]) expect(low[k], k).toEqual(high[k]);
  });
});

describe("the look", () => {
  it("has every number finite and inside the engine's documented ranges", () => {
    expect(between(RED_LOOK.exposure, 0.2, 6)).toBe(true);
    expect(RED_LOOK.exposure).toBe(RED_EXPOSURE);
    expect(RED_LOOK.hour).toBe(RED_HOUR);
    for (const k of ["cloudCover", "mist", "rain", "wetness", "dread"]) expect(between(RED_WEATHER[k], 0, 1)).toBe(true);
    expect(RED_LOOK.weather).toEqual(RED_WEATHER);
    expect(RED_WEATHER.wetness).toBeGreaterThan(0);
    expect(between(RED_HAZE, 0, 100)).toBe(true);
    for (const band of [RED_PALETTE.shadows, RED_PALETTE.midtones, RED_PALETTE.highlights]) {
      for (const k of ["r", "g", "b"]) expect(between(band[k], 0, 2)).toBe(true);
      expect(between(band.density, 0, 4)).toBe(true);
      expect(between(band.saturation, -1, 1)).toBe(true);
    }
    expect(between(RED_PALETTE.saturation, -1, 0)).toBe(true);
    expect(between(RED_PALETTE.contrast, 0.5, 3)).toBe(true);
    expect(between(RED_PALETTE.pivot, 0, 1)).toBe(true);
    for (const k of ["r", "g", "b"]) expect(between(RED_PALETTE.lift[k], 0, 0.05)).toBe(true);
    expect(RED_LOOK.palette).toEqual(RED_PALETTE);
    expect(RED_LOOK.paletteOnLow).toBe(true);
    // The grade by the sun's height holds the night's exposure and palette up to dusk and the tier's dawn exposure at the dawn.
    expect(RED_LOOK.grades.map((g) => g.sun)).toEqual([GRADE_SUN.night, GRADE_SUN.dawn]);
    // The night end of the grade is the night's palette exactly.
    expect(RED_LOOK.grades[0].palette).toEqual(RED_PALETTE);
    const morning = RED_LOOK.grades[1].palette;
    expect(morning.contrast).toBe(NIGHT.high.dawnContrast);
    const grey = paintStep({ r: 0.35, g: 0.35, b: 0.35 }, morning);
    expect(grey.r).toBeGreaterThan(grey.g);
    expect(grey.g).toBeGreaterThan(grey.b);
    expect(RED_LOOK.grades[0].exposure).toBe(RED_LOOK.exposure);
  });
  it("wears the live grade: a grey comes out times (0.74, 0.81, 1.0), as near as the engine's three overlapping bands allow, and blue stays the largest channel", () => {
    for (const l of [0.1, 0.2, 0.35, 0.5, 0.8]) {
      const out = paintStep({ r: l, g: l, b: l }, RED_PALETTE);
      // The bands are laid one after the other over their masks, which overlap in a band's edge: within 6 % of the live multiple, in the ratios.
      expect(out.r / out.b).toBeGreaterThan(0.74 * 0.94);
      expect(out.r / out.b).toBeLessThan(0.74 * 1.06);
      expect(out.g / out.b).toBeGreaterThan(0.81 * 0.94);
      expect(out.g / out.b).toBeLessThan(0.81 * 1.06);
      // And the whole is as bright as the live grade leaves it (its luminance times 0.809), within 8 %.
      const luma = 0.2126 * out.r + 0.7152 * out.g + 0.0722 * out.b;
      expect(luma).toBeGreaterThan(l * 0.809 * 0.92);
      expect(luma).toBeLessThan(l * 0.809 * 1.08 + 0.01);
    }
  });
  it("has the live game's vignette (29 % at the corners) and grain, and no ink line", () => {
    expect(RED_LOOK.finish).toBe(RED_FINISH);
    expect(RED_FINISH.edge).toBeCloseTo(0.71, 9);
    expect(RED_FINISH.grain).toBeCloseTo(0.031, 9);
    expect(RED_FINISH.line).toBe(0);
    expect(RED_FINISH.bands).toBe(0);
  });
  it("has no engine import at run time in night.ts (a node test can read it)", () => {
    const text = readFileSync(new URL("../../../client/src/game/redhunt/night.ts", import.meta.url), "utf8");
    const imports = text.split("\n").filter((l) => /^import /.test(l));
    expect(imports.length).toBeGreaterThan(0);
    for (const l of imports) expect(l).toMatch(/^import type /);
  });
});

describe("the light by tier", () => {
  it("takes the moon down over the dawn: all of it by night, none by 06:30, smoothly, never up again by day", () => {
    for (const h of [19.5, 22, 0, 2, MOON_FADE.from]) expect(nightLeft(h), String(h)).toBe(1);
    expect(nightLeft(MOON_FADE.to)).toBe(0);
    expect(nightLeft(6.5)).toBe(0);
    expect(nightLeft(30.5)).toBe(0);
    expect(nightLeft(30.5 - 24)).toBe(nightLeft(6.5));
    const mid = nightLeft((MOON_FADE.from + MOON_FADE.to) / 2);
    expect(mid).toBeGreaterThan(0.4);
    expect(mid).toBeLessThan(0.6);
    let last = 1;
    for (let h = MOON_FADE.from; h <= MOON_FADE.to; h += 0.05) {
      expect(nightLeft(h)).toBeLessThanOrEqual(last + 1e-12);
      last = nightLeft(h);
    }
  });
  it("hands the moon light the tier's intensity times what of the night is left: all of it at night, none at 06:30, between at 05:30", () => {
    for (const tier of ["high", "low"]) {
      const rec = nightFor(tier);
      expect(moonIntensity(tier, 19.5), tier).toBe(rec.moon);
      expect(moonIntensity(tier, 6.5), tier).toBe(0);
      const mid = moonIntensity(tier, 5.5);
      expect(mid).toBeGreaterThan(0);
      expect(mid).toBeLessThan(rec.moon);
      expect(mid).toBe(rec.moon * nightLeft(5.5));
    }
  });
  it("gives each tier a dawn exposure and contrast, under the night's exposure (the night's, in a morning's fog, was a white page with no belfry in it), and the grades hold the night's at the night end and the dawn's at the dawn end", () => {
    for (const [tier, rec] of [["high", NIGHT.high], ["low", NIGHT.low]]) {
      expect(rec.dawnExposure, tier).toBeLessThan(rec.exposure);
      expect(between(rec.dawnContrast, 1, 3), tier).toBe(true);
      expect(between(rec.dawnContrast, 0.5, 3), tier).toBe(true);
      const look = redLookFor(tier);
      // The night end of the grade is the look's own palette (the tier's lift and warm), not another object that merely has the same contrast.
      expect(look.grades[0].palette, tier).toBe(look.palette);
      expect(look.grades[0].palette, tier).toEqual(redPaletteFor(rec.lift, rec.warm));
      expect(look.grades[0].sun).toBe(GRADE_SUN.night);
      expect(look.grades[0].exposure).toBe(rec.exposure);
      expect(look.grades[0].palette.contrast).toBe(RED_PALETTE.contrast);
      expect(look.grades[1].sun).toBe(GRADE_SUN.dawn);
      expect(look.grades[1].exposure).toBe(rec.dawnExposure);
      expect(look.grades[1].palette.contrast).toBe(rec.dawnContrast);
      const morning = look.grades[1].palette;
      expect(morning.saturation).toBeGreaterThan(0);
      expect(morning.midtones.r).toBeGreaterThan(morning.midtones.b);
      expect(morning.lift.r).toBeGreaterThan(morning.lift.b);
    }
  });
  it("the pole lanterns fade over a rising pair of distances on each tier, and the gain is positive", () => {
    for (const rec of [NIGHT.high, NIGHT.low]) {
      expect(rec.poleFade[0]).toBeGreaterThan(0);
      expect(rec.poleFade[1]).toBeGreaterThan(rec.poleFade[0]);
      expect(rec.poleGain).toBeGreaterThan(0);
      expect(rec.poleLens).toBeGreaterThan(0);
      expect(rec.poleLensWarmth).toBeGreaterThanOrEqual(1);
      expect(rec.poleShift.out).toBeGreaterThan(0);
      expect(rec.poleShift.down).toBeGreaterThan(0);
    }
  });
  it("has a Low record that differs from High, and every value in it finite and positive", () => {
    expect(nightFor("high")).toBe(NIGHT.high);
    expect(nightFor("medium")).toBe(NIGHT.high);
    expect(nightFor("low")).toBe(NIGHT.low);
    expect(NIGHT.low).not.toEqual(NIGHT.high);
    for (const rec of [NIGHT.high, NIGHT.low]) {
      for (const [k, v] of Object.entries(rec)) {
        if (typeof v === "boolean") continue;
        const numbers = (typeof v === "object" ? Object.values(v) : [v]).flat();
        // The lantern's shift may be 0 (High) or negative (Low's drop) and a warm value 0 (Low's saturation): those need only be finite; every other number is positive.
        for (const n of numbers) expect(k === "lanternShift" || k === "warm" ? Number.isFinite(n) : n > 0 && Number.isFinite(n), k).toBe(true);
      }
    }
    for (const rec of [NIGHT.high, NIGHT.low]) for (const n of Object.values(rec.warm)) expect(n >= 0).toBe(true);
    // Low is its own look too: more exposure and haze, a higher lift.
    expect(NIGHT.low.exposure).toBeGreaterThan(NIGHT.high.exposure);
    expect(NIGHT.low.lift[0]).toBeGreaterThan(NIGHT.high.lift[0]);
    // Low has no post chain and was the darker: its light is not lower.
    expect(NIGHT.low.moon).toBeGreaterThanOrEqual(NIGHT.high.moon);
    expect(NIGHT.low.crownSky).toBeGreaterThan(NIGHT.high.crownSky);
  });
  it("gives the wood's floor a small moss wear, in the record, on both tiers", () => {
    for (const rec of [NIGHT.high, NIGHT.low]) expect(between(rec.mossWear, 0, 0.25)).toBe(true);
    expect(NIGHT.high.mossWear).toBeGreaterThan(0);
  });
  it("keeps the worn earth darker than the live colour times its mean (it was a blown-out plain), and the moss as it was", () => {
    expect(NIGHT.high.floorTrail).toBeLessThan(1);
    expect(NIGHT.high.floorWood).toBeGreaterThan(0);
  });
});

describe("the ground mist", () => {
  it("is capped at 72 on High and 24 on Low, to 2.4 m, in the colour 0x677082", () => {
    expect(mistCap("high")).toBe(72);
    expect(mistCap("medium")).toBe(72);
    expect(mistCap("low")).toBe(24);
    expect(MIST.height).toBe(2.4);
    expect(MIST.colour).toBe(0x677082);
  });
  it("is placed from the seed alone, the same twice, different for another seed, never in the church's ground, never above 2.4 m", () => {
    const a = makeWorld(17), b = makeWorld(17), c = makeWorld(18);
    const ba = mistBands(a), bb = mistBands(b), bc = mistBands(c);
    expect(ba.length).toBeGreaterThan(24);
    expect(bb).toEqual(ba);
    expect(bc).not.toEqual(ba);
    for (const band of ba) {
      expect(Math.hypot(band.x - a.tower.x, band.z - a.tower.z)).toBeGreaterThanOrEqual(a.wall + CHURCH_CLEAR);
      expect(band.height).toBeGreaterThan(0);
      expect(band.height).toBeLessThanOrEqual(2.4);
      expect(band.width).toBeGreaterThan(0);
    }
  }, T);
  it("draws no more than the cap, the nearest, within its reach, and none when none are near", () => {
    const w = makeWorld(17);
    const bands = mistBands(w);
    const here = { x: bands[0].x, z: bands[0].z };
    for (const cap of [72, 24]) {
      const near = nearestBands(bands, here, cap);
      expect(near.length).toBeLessThanOrEqual(cap);
      expect(near[0]).toBe(bands[0]);
      for (let i = 1; i < near.length; i++) {
        const d = (p) => Math.hypot(p.x - here.x, p.z - here.z);
        expect(d(near[i])).toBeGreaterThanOrEqual(d(near[i - 1]));
        expect(d(near[i])).toBeLessThanOrEqual(MIST.reach);
      }
    }
    expect(nearestBands(bands, { x: 1e6, z: 1e6 }, 72)).toEqual([]);
  }, T);
});

describe("the hunt's red cast", () => {
  it("maps 0 to the night and 1 to the red", () => {
    expect(castOf(0, false)).toBe(CAST.night);
    expect(castOf(1, false)).toBe(CAST.red);
    expect(castOf(1, true)).toBeLessThan(CAST.red);
    expect(RED_LOOK.weather.rain).toBe(0);
  });
});

describe("the palette's warm values by tier", () => {
  it("High's palette is exactly the live one and Low's differs only in the warm values", () => {
    const hi = redPaletteFor(NIGHT.high.lift, NIGHT.high.warm);
    expect(hi).toEqual({ ...RED_PALETTE, lift: { r: NIGHT.high.lift[0], g: NIGHT.high.lift[1], b: NIGHT.high.lift[2] } });
    expect(NIGHT.high.warm).toEqual({ keep: 1, saturation: 0.8 });
    const lo = redPaletteFor(NIGHT.low.lift, NIGHT.low.warm);
    const { keepWarm, warmSaturation, ...rest } = lo;
    const { keepWarm: _k, warmSaturation: _s, ...rest0 } = { ...RED_PALETTE, lift: lo.lift }; // eslint-disable-line @typescript-eslint/no-unused-vars
    expect(rest).toEqual(rest0);
    expect(keepWarm).toBe(NIGHT.low.warm.keep);
    expect(warmSaturation).toBe(NIGHT.low.warm.saturation);
  });
});
