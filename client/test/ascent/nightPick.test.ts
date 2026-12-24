import { describe, expect, it } from "vitest";
import { NIGHT_TOWNS } from "../../src/ascent/townList";
import { nightPick } from "../../src/ascent/night";

describe("nightPick", () => {
  it("layout 0 is the first town and its first run", () => {
    expect(nightPick(0)).toEqual({ token: NIGHT_TOWNS[0]!.token, run: NIGHT_TOWNS[0]!.runs[0] });
  });
  it("one lap of the towns moves to the second run", () => {
    expect(nightPick(NIGHT_TOWNS.length)).toEqual({ token: NIGHT_TOWNS[0]!.token, run: NIGHT_TOWNS[0]!.runs[1] });
  });
  it("every town has at least 6 runs, each an unsigned 32-bit whole number", () => {
    for (const t of NIGHT_TOWNS) {
      expect(t.runs.length).toBeGreaterThanOrEqual(6);
      for (const r of t.runs) { expect(Number.isInteger(r)).toBe(true); expect(r).toBeGreaterThanOrEqual(0); expect(r).toBeLessThanOrEqual(4294967295); }
    }
  });
  it("never throws over layouts spread across the 32-bit range", () => {
    for (let i = 0; i < 2000; i++) {
      const layout = Math.floor((i / 1999) * 4294967295);
      const p = nightPick(layout);
      expect(NIGHT_TOWNS.some((t) => t.token === p.token && t.runs.includes(p.run))).toBe(true);
    }
  });
});
