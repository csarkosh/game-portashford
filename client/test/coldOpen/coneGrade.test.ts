import "../../src/terrain.js";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { agx, paintStep } from "@csarkosh/engine/game/gradeParams";
import { exposureUnder } from "@csarkosh/engine/game/weather";
import { COLD_LOOK } from "../../src/game/coldOpen/coldGame.js";

/**
 * The Ascent's safe light seen from outside is drawn before the look's post chain (`shelterLightInk.wgsl`, `shOut*`). Like home's wash
 * (`coldLight.test.ts`), what it comes out as is the engine's own arithmetic of the grade, and its brightness is bound by the halation:
 * the glow measure (the larger of the luminance and the red over the rest) times the exposure, over the look's threshold, blooms.
 * The colours are the strongest the look allows with a 10 per cent margin; a change to the look (exposure, threshold, palette) fails here.
 */
const exposure = exposureUnder(COLD_LOOK.weather, 0) * COLD_LOOK.exposure;
const threshold = COLD_LOOK.glow!.threshold;
type Rgb = readonly [number, number, number];
const measure = (c: Rgb): number => Math.max(0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2], COLD_LOOK.glow!.warm! * Math.max(c[0] - Math.max(c[1], c[2]), 0));
const graded = (c: Rgb): number[] => {
  const o = paintStep(agx({ r: c[0] * exposure, g: c[1] * exposure, b: c[2] * exposure }), COLD_LOOK.palette);
  return [o.r, o.g, o.b].map((v) => Math.round(v * 255));
};
const shader = readFileSync(new URL("../../src/game/coldOpen/shaders/shelterLightInk.wgsl", import.meta.url), "utf8");
const constant = (name: string): Rgb => {
  const m = new RegExp(`const ${name}=vec3<f32>\\(([0-9.]+),([0-9.]+),([0-9.]+)\\);`).exec(shader)!;
  return [Number(m[1]), Number(m[2]), Number(m[3])];
};

describe("the safe light's cone from outside, by the grade's own arithmetic", () => {
  const tones = { rim: constant("shOutRim"), body: constant("shOutBody"), core: constant("shOutCore") };

  it("keeps every tone under the halation's threshold with a 10 per cent margin, so no cloud grows round it", () => {
    for (const [name, c] of Object.entries(tones)) {
      expect(measure(c) * exposure * 1.1, name).toBeLessThanOrEqual(threshold + 1e-3);
      // ... and they are the strongest that allow: within 5 per cent of the bound, not far under it.
      expect(measure(c) * exposure * 1.1, name).toBeGreaterThan(threshold * 0.95);
    }
  });

  it("comes out of the grade warm (red over green over blue), not the night's lilac", () => {
    for (const [name, c] of Object.entries(tones)) {
      const [r, g, b] = graded(c);
      expect(r, name).toBeGreaterThanOrEqual(g!);
      expect(g, name).toBeGreaterThanOrEqual(b!);
    }
    // The body: dull warm brown-rose with blue at 0.6 to 0.9 of red; the rim and its ink are the saturated orange the grade keeps whole.
    const [r, , b] = graded(tones.body);
    expect(b! / r!).toBeGreaterThan(0.6);
    expect(b! / r!).toBeLessThan(0.9);
    // At the bound there is no warm white-gold: a step paler than the core (1, 0.66, 0.2) is already blue (the grade's cliff), and brighter blooms.
    const paler = graded([0.2484, 0.164, 0.0497]);
    expect(paler[2]).toBeGreaterThan(paler[0]!);
  });
});
