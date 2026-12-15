// These checks read source files directly. Keep them independent of the
// 41-world walk so they can run on every change without rebuilding the coast.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { TABOO } from "./stationTaboo.js";

describe("station sources", () => {
  it("is a room the town dresses with no beer sign, no bottles of drink and no pull-tabs: the bar's wall dressing and the liquor store's and grocery's bottles are reached by neither the type nor the trade", () => {
    const dressing = readFileSync(new URL("../../src/game/town/roomDressing.ts", import.meta.url), "utf8");
    // `beerSign` is laid by the wall dressing's category 13, which only the bar's list (`type === "bar"`) holds.
    const cats = dressing.match(/const cats = [^;]+;/);
    expect(cats).not.toBeNull();
    const lists = (cats as RegExpMatchArray)[0].split(" : ").map((x) => x.trim());
    const withThirteen = lists.filter((l) => /\b13\b/.test(l));
    expect(withThirteen.length, "one list holds the beer sign").toBe(1);
    expect(withThirteen[0]).toMatch(/bar \?/);
    // The bottles in the window are the liquor store's and the grocery's alone.
    expect(dressing).toMatch(/if \(t === "liquor store" \|\| t === "grocery"\) winCyl/);
  });

  it("has no taboo word in the stop's own sources", () => {
    for (const f of ["sim/roadside/names.ts", "sim/roadside/station.ts", "sim/roadside/stationUse.ts", "game/town/padStation.ts", "game/town/padLamps.ts", "game/town/padGeometry.ts", "game/town/padParts.ts"]) {
      const text = readFileSync(new URL(`../../src/${f}`, import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
      expect(text, f).not.toMatch(TABOO);
    }
  });
});
