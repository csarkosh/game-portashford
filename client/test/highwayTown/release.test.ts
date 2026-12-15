import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { expect, it, vi } from "vitest";

it("ships Pearl and gives different world identities to builds with and without beach crossings", async () => {
  const production = parseEnv(readFileSync(new URL("../../.env.production", import.meta.url), "utf8"));
  expect(production.VITE_PEARL).toBe("1");
  expect(production.VITE_COASTAL_WEATHER).toBe("1");
  expect(production.VITE_HIGHWAY_TOWNS).toBe("1");
  const tuning = async (value: string) => {
    vi.stubEnv("VITE_HIGHWAY_TOWNS", value);
    vi.resetModules();
    return (await import("../../src/sim/town/villageTuning.js")).VILLAGE_TUNABLES;
  };
  try {
    const original = await tuning("0");
    expect(original).not.toHaveProperty("VH_BEACH_ACCESS");
    expect(await tuning(production.VITE_HIGHWAY_TOWNS!)).toEqual({ ...original, VH_BEACH_ACCESS: 1 });
  } finally {
    vi.unstubAllEnvs();
    vi.resetModules();
  }
});
