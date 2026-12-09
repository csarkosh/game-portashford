/**
 * The highway villages' names (`villages/names.ts` `highwayVillageName`): no name of a valley's village within ten valleys, none shared with a highway village four windows either side, no word shared within two windows (16 km), the same names
 * whatever the order the windows are asked in, and nothing of a record but its name changed from before names were unique (`highwayNamePins.json`: digests of windows -8 to 8 of seeds 20261121, 1 and 7, taken before the change and re-taken at VILLAGE_GEN 4 because the mixed coast moved the stop tables the villages are made from).
 */
import "../../src/terrain.js";
import { describe, expect, it, vi } from "vitest";
import { VH_K0, VH_WINDOW } from "../../src/sim/town/villageTuning.js";
import { highwayVillageName } from "../../src/sim/villages/names.js";
import { villageNameFor } from "../../src/sim/villages/names.js";
import type { Village } from "../../src/sim/villages/record.js";
import { highwayVillageOf } from "../../src/sim/villages/lookup.js";
import { hold } from "./highwayCensus.js";
import { digestNoName } from "./highwayNameDigest.js";
import pins from "./highwayNamePins.json" with { type: "json" };

const SEEDS = [20261121, 1, 7, 99];
const words = (n: string): string[] => n.split(" ");

describe("highway villages' names", () => {
  it("differ from every valley village's name within 10 valleys of the village's nearest valley (so within 11 of the window's), from the highway villages' of the four windows either side, and share no word within two windows", () => {
    for (const seed of SEEDS) {
      for (let w = -70; w <= 70; w++) {
        const n = highwayVillageName(seed, w, VH_K0);
        const kc = Math.round(((w + 0.5) * VH_WINDOW) / 9000);
        for (let k = kc - 11; k <= kc + 11; k++) expect(n, `${seed} w${w} valley ${k}`).not.toBe(villageNameFor(seed, k));
        for (let q = w + 1; q <= w + 4; q++) {
          const m = highwayVillageName(seed, q, VH_K0);
          expect(n, `${seed} w${w} q${q}`).not.toBe(m);
          if (q - w <= 2) for (const a of words(n)) expect(words(m), `${seed} ${n} / ${m}`).not.toContain(a);
        }
      }
    }
  });

  it("are the same whatever the order the windows are asked in", async () => {
    const order = (seed: number, ws: number[]): Promise<string[]> =>
      (async () => {
        vi.resetModules();
        const m = await import("../../src/sim/villages/names.js");
        const got = new Map<number, string>();
        for (const w of ws) got.set(w, m.highwayVillageName(seed, w, VH_K0));
        return [...Array(61).keys()].map((i) => got.get(i - 30) as string);
      })();
    for (const seed of SEEDS) {
      const up = [...Array(61).keys()].map((i) => i - 30);
      const down = [...up].reverse();
      const mixed = [...up].sort((a, b) => ((a * 7919) % 61) - ((b * 7919) % 61) || a - b);
      const a = await order(seed, up);
      expect(await order(seed, down)).toEqual(a);
      expect(await order(seed, mixed)).toEqual(a);
      expect(a.length).toBe(61);
    }
  });

  it("the played world's villages are named as pinned, windows -6 to 6", () => {
    const want: Record<number, string> = { [-6]: "COOPER MEADOWS", [-5]: "MASON HOLLOW", [-4]: "TUCKER LANDING", [-3]: "RANSOM BRIDGE", [-2]: "JARVIS CREEK", [-1]: "PARKER MEADOWS", 0: "COOPER VALLEY", 1: "RIDLEY PRAIRIE", 2: "NELSON LANDING", 3: "TALBOT FALLS", 4: "ELKHORN SPRINGS", 5: "MORLEY LANDING", 6: "RANSOM HOLLOW" };
    for (let w = -6; w <= 6; w++) {
      hold(20261121, w - 1, w + 1);
      const v = highwayVillageOf(20261121, w);
      expect(v === null ? undefined : v?.name, `w${w}`).toBe(want[w]);
    }
  });

  it("changed nothing of a record but its name (windows -8 to 8 of three seeds, against digests re-taken at VILLAGE_GEN 4)", () => {
    for (const seed of [20261121, 1, 7]) {
      hold(seed, -9, 9);
      for (let w = -8; w <= 8; w++) {
        const v = highwayVillageOf(seed, w);
        const key = `${seed}:${w}`;
        expect(v === null ? "-" : digestNoName(v as Village), key).toBe((pins as Record<string, string>)[key]);
      }
    }
  });
});
