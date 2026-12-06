/** The turnouts' names: capitals and a space only, from a short authored list of river and forest words and words for a place by the water, and nothing that reads as a drinking place, tobacco, gambling, firearms or cannabis. */
import { describe, expect, it } from "vitest";
import { TURNOUT_SUFFIXES, TURNOUT_WORDS, turnoutName } from "../../src/sim/valleyStops/names.js";
import { turnoutHash } from "../../src/sim/valleyStops/record.js";

const BANNED = [
  "BAR", "PUB", "TAP", "TAVERN", "SALOON", "BEER", "ALE", "WINE", "RUM", "GIN", "WHISKEY", "VODKA", "LIQUOR", "BOURBON", "SPIRITS", "BREW", "BOOZE", "CIDER", "KEG", "DRAM", "STILL", "HOP", "HOPS",
  "TOBACCO", "CIGAR", "CIGARETTE", "SMOKE", "SNUFF", "VAPE", "PIPE", "CASINO", "BET", "POKER", "DICE", "LOTTO", "ODDS", "JACKPOT", "GUN", "RIFLE", "PISTOL", "SHOTGUN", "AMMO", "FIREARM", "SHOT", "TRIGGER",
  "CANNABIS", "WEED", "POT", "HEMP", "MARIJUANA", "GRASS", "DANK", "KUSH", "BUD",
];

describe("a turnout's name", () => {
  it("is capitals and one space, from the lists, and uses no word that reads as drink, tobacco, gambling, firearms or cannabis", () => {
    for (const w of [...TURNOUT_WORDS, ...TURNOUT_SUFFIXES]) {
      expect(w).toMatch(/^[A-Z]+$/);
      expect(BANNED, w).not.toContain(w);
    }
    expect(new Set(TURNOUT_WORDS).size).toBe(TURNOUT_WORDS.length);
    expect(new Set(TURNOUT_SUFFIXES).size).toBe(TURNOUT_SUFFIXES.length);
    // "BAR" is for a gravel bar in a river and would read as a drinking place on a sign: never a suffix.
    expect(TURNOUT_SUFFIXES).not.toContain("BAR");
    const seen = new Set<string>();
    for (let c = 0; c < 4000; c++) {
      const name = turnoutName(turnoutHash(20261121, c % 7 - 3, c, 7));
      expect(name).toMatch(/^[A-Z]+ [A-Z]+$/);
      const [word, suffix] = name.split(" ") as [string, string];
      expect(TURNOUT_WORDS).toContain(word);
      expect(TURNOUT_SUFFIXES).toContain(suffix);
      seen.add(name);
    }
    expect(seen.size, "the names vary").toBeGreaterThan(200);
    expect(turnoutName(12345)).toBe(turnoutName(12345));
  });
});
