import { describe, it, expect } from "vitest";
import { whole } from "../../src/game/coldOpen/sound/dsp.js";
import { resonance, SOUNDS } from "../../src/game/forest/mineScare/resonance.js";
import { brineGeometry } from "../../src/game/forest/mineScare/brine.js";

describe("mine sound and close-up", () => {
  for (const name of SOUNDS)
    it(name + " has headroom, stereo returns and a silent tail", () => {
      const rate = 44100;
      const { direct, left, right } = whole(resonance(name, rate));
      expect(direct.length).toBe(left.length);
      expect(direct.reduce((peak, sample) => Math.max(peak, Math.abs(sample)), 0)).toBeCloseTo(.78);
      expect(Math.abs(direct.at(-1)!)).toBeLessThan(.001);
      expect(left.length).toBe(right.length);
      let peak = 0,
        delta = 0;
      for (let i = 0; i < left.length; i++) {
        peak = Math.max(peak, Math.abs(left[i]!), Math.abs(right[i]!));
        delta += Math.abs(left[i]! - right[i]!);
      }
      expect(peak).toBeGreaterThan(0.5);
      expect(peak).toBeLessThan(0.99);
      expect(delta).toBeGreaterThan(10);
      expect(Math.abs(left.at(-1)!)).toBe(0);
      expect(Math.abs(right.at(-1)!)).toBe(0);
    });
  it("eases water in and leaves a soft wash behind a step", () => {
    for (const sound of ["splash", "splashB", "wade", "wadeB", "drain"] as const) {
      const { direct } = whole(resonance(sound, 32000));
      const rms = (from: number, to: number) => {
        const samples = direct.subarray(from * 32, to * 32);
        return Math.sqrt(samples.reduce((sum, x) => sum + x * x, 0) / samples.length);
      };
      const body = rms(60, 160);
      expect(rms(0, 20)).toBeLessThan(body * .15);
      expect(rms(320, 450)).toBeGreaterThan(body * .1);
      expect(rms(530, 680)).toBeLessThan(body * .25);
    }
  });
  it("sustains the runoff between the widely spaced foreground impacts at 48 kHz", () => {
    const rate = 48000;
    const { left, right } = whole(resonance("runoff", rate));
    // A long reverb tail attached to a single drip would fail this check.
    for (let start = rate / 2; start < 5.5 * rate; start += rate / 2) {
      let energy = 0;
      for (let i = start; i < start + rate / 2; i++) energy += left[i]! ** 2 + right[i]! ** 2;
      expect(Math.sqrt(energy / rate)).toBeGreaterThan(.025);
    }
  });
  it("keeps the dark throat and enamel distinct, with the reduced mouth opening", () => {
    const g = brineGeometry();
    const width = (slot: number) => {
      let min = Infinity, max = -Infinity;
      for (let i = 0; i < g.positions.length / 3; i++) {
        if (g.surface[i * 12 + 9] !== slot) continue;
        min = Math.min(min, g.positions[i * 3]!);
        max = Math.max(max, g.positions[i * 3]!);
      }
      return max - min;
    };
    // Catch regressions to the previous oversized opening, including
    // teeth left behind at the original scale.
    expect(width(13.5)).toBeGreaterThan(.30);
    expect(width(13.5)).toBeLessThan(.40);
    expect(width(13.75)).toBeCloseTo(width(13.5), 1);
  });
  it("opens the jaw without changing topology or displacing the feet", () => {
    const near = brineGeometry(),
      start = brineGeometry(0.24);
    expect(near.indices.length).toBe(start.indices.length);
    expect(near.indices.length / 3).toBeLessThan(14000);
    expect(near.normals.every(Number.isFinite)).toBe(true);
    let difference = 0;
    for (let i = 1; i < near.positions.length; i += 3) {
      const y = near.positions[i]!,
        first = start.positions[i]!;
      if (y < 1.4 && y !== first) throw Error("the figure shifted below the jaw");
      difference = Math.max(difference, first - y);
    }
    expect(difference).toBeGreaterThan(0.09);
  });
});
