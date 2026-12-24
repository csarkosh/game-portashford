import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// A comparator that draws from a seeded stream gives a different order, and a different number of draws, in each engine
// (V8, JavaScriptCore and SpiderMonkey sort differently), so a pair's two machines would deal different cover.
const FILES = ["cover", "manners", "searchGround", "passage", "stalker", "walkHome"].map(n => `src/game/coldOpen/${n}.ts`);
const DRAW = /random|stream|rng|\bdraw\b|\bnext\(/i;

/** The text of every `.sort(...)` argument, to its matching paren. */
export function sortArguments(source: string): string[] {
  const found: string[] = [];
  for (let at = source.indexOf(".sort("); at >= 0; at = source.indexOf(".sort(", at + 1)) {
    let depth = 0, end = at + 5;
    for (; end < source.length; end++) {
      if (source[end] === "(") depth++;
      else if (source[end] === ")" && --depth === 0) break;
    }
    found.push(source.slice(at + 6, end));
  }
  return found;
}

describe("no draw inside a sort", () => {
  it("finds a drawing comparator when there is one", () => {
    expect(sortArguments("a.sort(() => random() - 0.5)").some(a => DRAW.test(a))).toBe(true);
    expect(sortArguments("a.sort((x, y) => keys[y] - keys[x] || x - y)").some(a => DRAW.test(a))).toBe(false);
  });
  for (const file of FILES) {
    it(`${file} sorts with no drawing comparator`, () => {
      if (!existsSync(file)) return;
      for (const arg of sortArguments(readFileSync(file, "utf8"))) expect(arg, arg).not.toMatch(DRAW);
    });
  }
});
