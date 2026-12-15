import { describe, expect, it } from "vitest";
import { CLOUD_GROUND_SIZE, CLOUD_GROUND_SPAN, cloudNoiseMap } from "@csarkosh/engine/game/cloudParams";
import { immersion } from "../../src/game/weather/immersion.js";

const size = CLOUD_GROUND_SIZE, span = CLOUD_GROUND_SPAN;
const ground = { centreX: 0, centreZ: 0, base: 0, range: 0 };
const eye = { x: -5, y: 1.6, z: 0 };
const dense = new Uint8Array(size * size * 4).fill(255);
const empty = new Uint8Array(size * size * 4);

describe("inside a marine bank", () => {
  it("keeps fog at the eye through plane boundaries, and clears above the bank", () => {
    for (const x of [-9.01, -9, -8.99, -0.01, 0, 0.01, 9]) {
      expect(immersion(dense, size, ground, span, { ...eye, x }, null, 0, 0, undefined, 0)).toBeCloseTo(0.069);
    }
    expect(immersion(dense, size, ground, span, { ...eye, y: 10 }, null, 0, 0, undefined, 0)).toBe(0);
  });

  it("follows the same wind translation across negative texels, independently of speed", () => {
    const map = cloudNoiseMap();
    for (const dx of [-110, -0.1, 0, 43, 102]) {
      const standing = immersion(map, size, ground, span, eye, null, dx, 12, undefined, 0);
      const moved = { ...eye, x: eye.x + 0.26 * 7, z: eye.z - 0.26 * 15 };
      expect(immersion(map, size, ground, span, moved, null, dx + 7, -3, undefined, 0)).toBeCloseTo(standing, 10);
    }
  });

  it("carries a bank surrounding the car up into chase view but leaves detached cameras alone", () => {
    const chase = { x: -10, y: 9, z: 0 };
    expect(immersion(dense, size, ground, span, chase, eye, 0, 0, undefined, 0)).toBeCloseTo(0.069 * 0.75);
    expect(immersion(dense, size, ground, span, { ...chase, x: 24 }, eye, 0, 0, undefined, 0)).toBe(0);
    expect(immersion(dense, size, null, span, chase, eye, 0, 0, undefined, 0)).toBeGreaterThan(0);
  });

  it("softens entry and exit consistently across frame rates", () => {
    const step = (map: Uint8Array, last: number, fps: number) => {
      for (let i = 0; i < fps / 5; i++) last = immersion(map, size, ground, span, eye, null, 0, 0, last, 1 / fps);
      return last;
    };
    const into = step(dense, 0, 60);
    expect(into).toBeGreaterThan(0);
    expect(into).toBeLessThan(0.069);
    expect(step(dense, 0, 30)).toBeCloseTo(into, 10);
    expect(step(empty, into, 60)).toBeGreaterThan(0);
    expect(step(empty, into, 60)).toBeLessThan(into);
    expect(step(empty, into, 120)).toBeCloseTo(step(empty, into, 60), 10);
  });
});
