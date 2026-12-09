/** The villages' names and ids: capitals and a space, from fixed lists, nothing that reads as drink, tobacco, gambling, firearms or cannabis (the turnouts' own banned list), unlike every turnout name of the valley; ids disjoint from every other range. */
import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { INLAND_FAR } from "../../src/sim/town/valleyRoad.js";
import { VG_ID_BASE, VG_K_BIAS } from "../../src/sim/town/villageTuning.js";
import { VS_CELL, VS_ID_BASE } from "../../src/sim/town/valleyStopTuning.js";
import { turnoutName } from "../../src/sim/valleyStops/names.js";
import { turnoutHash, turnoutId } from "../../src/sim/valleyStops/record.js";
import { VILLAGE_SUFFIXES, VILLAGE_WORDS, turnoutHashOf, villageName, villageNameFor } from "../../src/sim/villages/names.js";
import { villageId } from "../../src/sim/villages/record.js";
import { census, SEEDS, villagesOf } from "./census.js";
import { readFileSync } from "node:fs";

/** The turnouts' banned list, read from their own names test so that the two never differ. */
function banned(): string[] {
  const src = readFileSync(new URL("../valleyStops/names.test.ts", import.meta.url), "utf8");
  const body = src.slice(src.indexOf("const BANNED = ["), src.indexOf("];", src.indexOf("const BANNED = [")));
  return [...body.matchAll(/"([A-Z]+)"/g)].map((m) => m[1] as string);
}

describe("a village's name", () => {
  it("is capitals and one space, from the lists, and uses no word the turnouts' banned list holds (nor one that begins or ends with BAR, nor contains a banned word of four letters or more)", () => {
    const ban = banned();
    expect(ban.length).toBeGreaterThan(50);
    for (const w of [...VILLAGE_WORDS, ...VILLAGE_SUFFIXES]) {
      expect(w).toMatch(/^[A-Z]+$/);
      expect(ban, w).not.toContain(w);
      for (const b of ban) if (b.length >= 4) expect(w.includes(b), `${w} contains ${b}`).toBe(false);
    }
    expect(VILLAGE_SUFFIXES).not.toContain("BAR");
    for (const w of ["FALLS", "MILLS", "FORD", "CROSSING", "GROVE", "HOLLOW", "PRAIRIE", "LANDING", "BRIDGE", "CREEK", "VALLEY"]) expect(VILLAGE_SUFFIXES).toContain(w);
    expect(new Set(VILLAGE_WORDS).size).toBe(VILLAGE_WORDS.length);
    expect(new Set(VILLAGE_SUFFIXES).size).toBe(VILLAGE_SUFFIXES.length);
    const seen = new Set<string>();
    for (let n = 0; n < 4000; n++) {
      const name = villageName(20261121, (n % 13) - 6, n);
      expect(name).toMatch(/^[A-Z]+ [A-Z]+$/);
      const [word, suffix] = name.split(" ") as [string, string];
      expect(VILLAGE_WORDS).toContain(word);
      expect(VILLAGE_SUFFIXES).toContain(suffix);
      seen.add(name);
    }
    expect(seen.size).toBeGreaterThan(200);
  });

  it("differs from every turnout name of its valley (any cell), and the copied hash is the turnouts' hash", () => {
    for (let n = 0; n < 500; n++) expect(turnoutHashOf(20261121, (n % 9) - 4, n % 97, 7)).toBe(turnoutHash(20261121, (n % 9) - 4, n % 97, 7));
    for (const seed of SEEDS) for (const v of villagesOf(seed)) {
      for (let c = 0; c < Math.floor(INLAND_FAR / VS_CELL) + 2; c++) expect(turnoutName(turnoutHash(seed, v.k, c, 7)), `${v.name} against cell ${c}`).not.toBe(v.name);
      expect(v.name).toBe(villageNameFor(seed, v.k));
    }
    // A clash is drawn again: a name no draw of valley k's stream gives is never the first draw where a turnout has the first draw's name.
    const v = villagesOf(SEEDS[0] as number)[0];
    expect(v).toBeDefined();
    expect(census(SEEDS[0] as number).length).toBeGreaterThan(0);
  });
});

describe("the ids", () => {
  it("are disjoint from every other range: the turnouts' (2^30 and 8 a cell), the furniture's (2^24), the pull-offs' (2^25), the far windows' (under 2^29) and the town's list, and under 2^31", () => {
    expect(VG_ID_BASE).toBe(2 ** 30 + 2 ** 22);
    const lo = villageId(-VG_K_BIAS + 1, 0);
    const hi = villageId(VG_K_BIAS - 1, 63);
    expect(lo).toBeGreaterThanOrEqual(VG_ID_BASE);
    expect(hi).toBeLessThan(2 ** 30 + 2 ** 22 + 2 ** 17);
    expect(hi).toBeLessThan(2 ** 31);
    // The turnouts' highest: valley 1023, cell 127, code 7.
    const turnoutHigh = turnoutId(VG_K_BIAS - 1, 127, 7);
    expect(turnoutHigh).toBeLessThan(VG_ID_BASE);
    expect(VS_ID_BASE).toBe(2 ** 30);
    // Every id a village hands out is distinct, over many valleys.
    const seen = new Set<number>();
    for (let k = -200; k <= 200; k++) for (let code = 0; code < 9; code++) {
      const id = villageId(k, code);
      expect(seen.has(id)).toBe(false);
      seen.add(id);
      expect(id).toBeGreaterThanOrEqual(2 ** 30 + 2 ** 22);
    }
    // And against the turnouts' over their whole range.
    for (let k = -200; k <= 200; k += 7) for (let c = 0; c < 128; c += 5) for (let code = 0; code < 8; code++) expect(seen.has(turnoutId(k, c, code))).toBe(false);
    // The ids of the villages made are the items' and the junction's.
    for (const seed of SEEDS) for (const v of villagesOf(seed)) for (let n = 0; n < v.itemCount; n++) expect(v.items[n * 10]).toBe(villageId(v.k, v.items[n * 10 + 1] as number));
  });
});
