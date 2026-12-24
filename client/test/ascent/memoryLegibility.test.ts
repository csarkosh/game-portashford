import "../../src/terrain.js";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { COLD_LOOK } from "../../src/game/coldOpen/coldGame.js";

/**
 * The memories must read as dark warm silhouettes against the gold light they stand in. Measured in the game, what covered them was the look's
 * halation: a blur 32 quarter-frame texels wide of everything over its threshold, which took the lit mist round a lantern and laid it over a figure
 * standing in it (a pure black figure came out within .2 of the mist beside it). The fog, the cone, the motes, the air and the draw order added nothing.
 * So the Ascent's look has no glow, the light's gold is the rest filter's, and the figures' tones are dark enough to stay dark under that filter.
 */
const SRC = fileURLToPath(new URL("../../src/", import.meta.url));
const read = (name: string): string => readFileSync(SRC + name, "utf8");
type Rgb = readonly [number, number, number];
const tone = (shader: string, name: string): Rgb => {
  const m = new RegExp(`let ${name}=vec3<f32>\\(([0-9.]+),([0-9.]+),([0-9.]+)\\);`).exec(shader);
  expect(m, name).not.toBeNull();
  return [Number(m![1]), Number(m![2]), Number(m![3])];
};
const lum = (c: Rgb): number => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

describe("the memories against the Ascent's light", () => {
  it("draws the Ascent with no halation, and leaves the cold open's glow as it was", () => {
    const session = read("ascent/session.ts");
    expect(session).toMatch(/const look=\{ \.\.\.COLD_LOOK, glow:undefined, weather:weather\(\) \};/);
    expect(COLD_LOOK.glow).toBeDefined();
  });

  it("lays the gold over the whole picture at rest, with no hue turn the tones would have to undo", () => {
    const view = read("game/coldOpen/walkView.ts");
    expect(view).toContain("`sepia(${.7*intensity}) saturate(${1+.7*intensity}) brightness(${1+.6*intensity})`");
    expect(view).not.toContain("hue-rotate");
  });

  it("keeps the tones warm, the ink darkest, and a figure far under the lit mist it stands in", () => {
    const shader = read("ascent/memory.wgsl");
    const light = tone(shader, "mmLight"), dark = tone(shader, "mmDark"), ink = tone(shader, "mmInk");
    for (const [name, c] of [["light", light], ["dark", dark], ["ink", ink]] as const) {
      expect(c[0], name).toBeGreaterThan(c[1]);
      expect(c[1], name).toBeGreaterThan(c[2]);
      expect(c[1] / c[0], name).toBeLessThanOrEqual(0.4);
    }
    expect(lum(ink)).toBeLessThan(lum(dark));
    expect(lum(dark)).toBeLessThan(lum(light));
    // The body's alpha over the rest mist (`fog.compute.wgsl`: (1, .93, .5) * (.26 + .36 * silver), at its dimmest): the lit tone comes out
    // under a quarter of the mist's luminance, so the filter that lifts both keeps it well apart.
    const alpha = Number(/mix\(mix\(([0-9.]+),0\.5,mmShadow\)/.exec(shader)![1]);
    expect(alpha).toBeGreaterThanOrEqual(0.9);
    const mist = lum([0.26, 0.93 * 0.26, 0.5 * 0.26]);
    expect(((1 - alpha) * mist + alpha * lum(light)) / mist).toBeLessThan(0.25);
  });
});
