import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

// Every episode's title has "Buy me tokens", to its own door on donate.csarko.sh, named as its own site path is.
// The doors themselves are the csarko.sh repository's (`admin/api/src/donate/doors.mjs`).
const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

it("links each episode's title to its own door", () => {
  // The door, and after the credits the title's own id at the account site.
  expect(read("../../src/ascent/screens.ts")).toContain('"/ascentfromdarkness",() => import("./credits.js"),"ascentfromdarkness"');
  expect(read("../../src/downbelow/screens.ts")).toContain('"/downbelow",() => import("./credits.js"),"downbelow"');
  expect(read("../../src/redhunt/screens.ts")).toContain('"/redhunt",() => import("./credits.js"),"redhunt"');
  expect(read("../../src/wood/main.ts")).toContain('titleLayout.append(donationLink("/redhunt"));');
});
