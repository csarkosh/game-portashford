/**
 * The mine's scare lets the clip's decoded frames (about 48 MB) go on leaving a mine and makes them again in the next one
 * (`game/forest/mineScare/mineScare.ts`): read from its source, since the scare needs a page's DOM and decoder.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const SOURCE = readFileSync(new URL("../../src/game/forest/mineScare/mineScare.ts", import.meta.url), "utf8");

/** The body of the returned object's method `name`, from its opening line to the first line closing it at the same indent. */
export function methodBody(source: string, name: string): string {
  const start = source.indexOf(`\n    ${name}(`);
  if (start < 0) return "";
  const end = source.indexOf("\n    },", start);
  return end < 0 ? "" : source.slice(start, end);
}

export function freesOnLeave(source: string): boolean {
  const leave = methodBody(source, "leave");
  return /scare\?\.dispose\(\);/.test(leave) && /scare = null;/.test(leave) && /tried = false;/.test(leave);
}

export function remakesInFrame(source: string): boolean {
  return /if \(!tried\) makeScare\(\);/.test(methodBody(source, "frame"));
}

describe("the mine's scare and the clip's frames", () => {
  it("lets the scare (and its decoded frames) go on leaving a mine", () => {
    expect(freesOnLeave(SOURCE)).toBe(true);
  });
  it("makes it again on the first frame in the next mine", () => {
    expect(remakesInFrame(SOURCE)).toBe(true);
  });
  it("is a check that can fail", () => {
    expect(freesOnLeave(SOURCE.replace("      scare?.dispose();\n      scare = null;\n      tried = false;\n    },", "    },"))).toBe(false);
    expect(remakesInFrame(SOURCE.replace("if (!tried) makeScare();", ""))).toBe(false);
  });
});
