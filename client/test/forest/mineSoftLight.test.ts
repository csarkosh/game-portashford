/** The descent's lamps going out (`softLight.ts`): the mine beyond goes dark, the pool about the player keeps an ember, and a burst of flicker comes out as a soft dip. Nothing here is timed. */
import { beforeEach, describe, expect, it } from "vitest";
import { LAMP_FLOATS } from "../../src/game/forest/mineInside/lampLight.js";
import { AIR_EMBER, EMBER, FAR_EMBER, FAR_M, NEAR_M, resetSoftLight, softenLamps } from "../../src/game/forest/mineInside/softLight.js";

const eye = new Float64Array([0, 1.6, 0, 0]);
/** A lamp overhead, one between, one down the hall: each lit at 1. */
const lamps = (): Float32Array => new Float32Array([0, 4, 0, 1, (NEAR_M + FAR_M) / 2, 1.6, 0, 1, FAR_M + 6, 1.6, 0, 1]);
const level = (l: Float32Array, i: number): number => l[i * LAMP_FLOATS + 3]!;
/** Holds the master at `milli` for `frames` frames of 16 ms and returns the lamps of the last. */
function hold(milli: number, frames: number): { lamps: Float32Array; air: number } {
  let out = lamps(),
    air = 1000;
  for (let i = 0; i < frames; i++) {
    out = lamps();
    air = softenLamps(out, 3, eye, milli, 16);
  }
  return { lamps: out, air };
}

describe("the descent's lamps going out", () => {
  beforeEach(() => resetSoftLight());

  it("leaves lit lamps exactly as they were", () => {
    const { lamps: l, air } = hold(1000, 30);
    expect([level(l, 0), level(l, 1), level(l, 2)]).toEqual([1, 1, 1]);
    expect(air).toBe(1000);
  });

  it("darkens the mine beyond the most and the pool underfoot the least, and never to nothing", () => {
    const { lamps: l, air } = hold(30, 90);
    expect(level(l, 0)).toBeGreaterThan(EMBER);
    expect(level(l, 0)).toBeLessThan(EMBER + 0.05);
    expect(level(l, 2)).toBeGreaterThanOrEqual(FAR_EMBER);
    expect(level(l, 2)).toBeLessThan(FAR_EMBER + 0.03);
    expect(level(l, 1)).toBeGreaterThan(level(l, 2));
    expect(level(l, 1)).toBeLessThan(level(l, 0));
    expect(air).toBeGreaterThanOrEqual(AIR_EMBER * 1000);
    expect(air).toBeLessThan(AIR_EMBER * 1000 + 30);
  });

  it("takes the far lamps first and brings the pool back first", () => {
    const falling = hold(30, 3).lamps;
    expect(level(falling, 2)).toBeLessThan(level(falling, 0) - 0.3);
    hold(30, 90);
    const rising = hold(1000, 4).lamps;
    expect(level(rising, 0)).toBeGreaterThan(level(rising, 2) + 0.15);
  });

  it("turns frame-by-frame flicker into a shallow ripple in the pool", () => {
    let low = 1,
      high = 0;
    for (let i = 0; i < 120; i++) {
      const out = lamps();
      softenLamps(out, 3, eye, i % 2 ? 1000 : 100, 16);
      if (i >= 60) {
        low = Math.min(low, level(out, 0));
        high = Math.max(high, level(out, 0));
      }
    }
    expect(high - low).toBeLessThan(0.12);
    expect(low).toBeGreaterThan(0.4);
  });

  it("holds still on a paused frame", () => {
    hold(30, 10);
    const before = lamps(),
      after = lamps();
    softenLamps(before, 3, eye, 30, 0);
    softenLamps(after, 3, eye, 1000, 0);
    expect(Array.from(after)).toEqual(Array.from(before));
  });
});
