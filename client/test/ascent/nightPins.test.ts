import "../../src/terrain.js";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { NIGHT_TOWNS } from "../../src/ascent/townList";

// The generator's digests are pinned in nightCore.test.ts (raise NIGHT_GEN and re-pin when the same input gives another night).
describe("the screened towns", () => {
  it("are at least 100, without repeats, each a night token", () => {
    expect(NIGHT_TOWNS.length).toBeGreaterThanOrEqual(100);
    expect(new Set(NIGHT_TOWNS.map((t) => t.token)).size).toBe(NIGHT_TOWNS.length);
    for (const { token: t } of NIGHT_TOWNS) expect(t).toMatch(/^night\d{3,}$/);
  });

  it("leave today's playing list alone", () => {
    const source = readFileSync(new URL("../../src/ascent/night.ts", import.meta.url), "utf8");
    expect(source).toContain('export const towns = ["night10","night39","night09","night23","night26","night46","night11","night15","849fc92","night03"];');
  });
});

describe("the proved nights of a town", () => {
  it("every listed run of the first 3 towns plays a night that proves ok within NIGHT_LONGEST", async () => {
    const { seedFromToken } = await import("@csarkosh/engine/game/seed");
    const { nightFor } = await import("../../src/ascent/nightNet");
    const { proveNight, NIGHT_LONGEST } = await import("../../src/ascent/nightProof");
    for (const { token, runs } of NIGHT_TOWNS.slice(0, 3)) {
      const seed = seedFromToken(token);
      for (const run of runs) {
        const night = nightFor(seed, run);
        expect(night, token + " run " + run).not.toBeNull();
        expect(proveNight(seed, night!).ok, token + " run " + run).toBe(true);
        expect(night!.length).toBeLessThanOrEqual(NIGHT_LONGEST);
      }
    }
  }, 120000);
});
