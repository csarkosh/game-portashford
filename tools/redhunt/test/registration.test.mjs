import { readFileSync } from "node:fs";
import { it, expect } from "vitest";

const text = (path) => readFileSync(new URL("../../../" + path, import.meta.url), "utf8");

it("vite.config.ts picks src/redhunt/main.ts for /redhunt/", () => {
  const config = text("client/vite.config.ts");
  expect(config).toContain('process.env.PORTASHTON_BASE === "/redhunt/"');
  expect(config).toContain("/src/redhunt/main.ts");
});

it("screens.css title rules exclude redhunt", () => {
  const css = text("client/src/downbelow/screens.css");
  const rules = css.split("\n").filter((line) => line.startsWith(".downbelow:not(.ascent):not(.wood)"));
  expect(rules.length).toBeGreaterThan(0);
  for (const rule of rules) expect(rule).toContain(":not(.redhunt)");
});

it("the title and loading screen each use a Red Hunt film with its own matching still", () => {
  const sources = [...text("client/src/redhunt/screens.ts").matchAll(/assets\/video\/([^"]+)/g)].map(m => m[1]);
  expect(sources.sort()).toEqual(["redhunt.belfry.jpg", "redhunt.belfry.mp4", "redhunt.trail.jpg", "redhunt.trail.mp4"]);
});

it("the lobby keeps the live game's player name key", () => {
  expect(text("client/src/redhunt/lobby.ts")).toContain("redhunt.playerName");
});

it("carousel, events and party already list redhunt", () => {
  for (const file of ["carousel.ts", "events.ts", "party.ts"]) expect(text("client/src/mini/" + file)).toContain("redhunt");
});

it("deploy still builds /redhunt/ with build:redhunt", async () => {
  // Production uses the shared shell without preview scene links.
  const { clientBuildArgs } = await import("../../deploy/lib/buildEnv.mjs");
  expect(clientBuildArgs("/redhunt/", null)).toEqual(["run", "build:redhunt"]);
  expect(text("tools/deploy/lib/buildClient.mjs")).toContain("clientBuildArgs(env.PORTASHTON_BASE, mode)");
});
