import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

// The party box is in one place, with one look, on every episode's title and loading screen, so it is where the player
// saw it last: the bottom right corner, and on a narrow window the bottom left, under the warning (titleLayout.test.ts).
// These read the stylesheets as text, as the browser would.
const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
const SHEETS = [
  "../../src/mini/titleLayout.ts",
  "../../src/mini/screens.css",
  "../../src/ascent/screens.css",
  "../../src/wood/wood.css",
];
/** Every innermost rule of a sheet, as [selector, body]. */
const rules = (sheet: string) => [...sheet.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => [m[1]!.trim(), m[2]!] as const);

it("has no rule that moves the party box out of its corner while a game loads", () => {
  for (const path of SHEETS) {
    for (const [selector, body] of rules(read(path))) {
      if (!selector.includes("db-lobby") || !selector.includes("opening-up")) continue;
      expect(body, `${path}: ${selector}`).not.toMatch(/(^|[;\s])(top|left|inset)\s*:/);
    }
  }
});

it("pins the title's box to the bottom right, and keeps it there over the loading screen", () => {
  const layout = rules(read("../../src/mini/titleLayout.ts"));
  const framed = layout.find(([selector]) => selector === ".db-lobby.db-framed")![1];
  expect(framed).toMatch(/right: max\(\.75rem, env\(safe-area-inset-right\)\)/);
  expect(framed).toMatch(/bottom: var\(--title-bottom\)/);
  expect(framed).not.toMatch(/(^|[;\s])(top|left)\s*:/);
  const loading = layout.find(([selector]) => selector === "body > .db-lobby.db-framed")![1];
  expect(loading).toContain("position: fixed");
  // The loading screen (`.opening`, game/landing.ts) is at 40.
  expect(Number(/z-index: (\d+)/.exec(loading)![1])).toBeGreaterThan(40);
  expect(read("../../src/game/landing.ts")).toMatch(/\.opening \{\s*position: fixed; inset: 0; z-index: 40;/);
});

it("leaves the play box's bottom edge to screens.css on touch, so it stays in the bottom corner", () => {
  const touch = rules(read("../../src/mini/titleLayout.ts")).find(([selector]) => selector === "html.downbelow body > .db-lobby.db-hud")![1];
  // The title's sheet comes after screens.css, so a `bottom` here would win and send the partner's name to the top.
  expect(touch).not.toMatch(/(^|[;\s])bottom\s*:/);
});

it("lifts the loading screen's progress lines above the box where they would run under it", () => {
  const lift = rules(read("../../src/mini/titleLayout.ts")).find(([selector]) => selector.includes(".opening-readout"));
  expect(lift?.[0]).toBe("body.opening-up:has(> .db-lobby.db-framed) .opening-readout");
  expect(lift?.[1]).toContain("var(--party-height, 0px)");
  expect(read("../../src/mini/lobby.ts")).toContain('document.documentElement.style.setProperty("--party-height", height)');
});

it("frames the box on every loading screen, a game started from a direct link included", () => {
  const lobby = read("../../src/mini/lobby.ts");
  expect(lobby).toMatch(/if \(loading && !box\.classList\.contains\("db-framed"\)\) \{\s*installTitleLayout\(\);\s*box\.classList\.add\("db-framed"\);\s*\}\s*if \(playing === next\) return;/);
  // and before its session asks: the loading screen's class going on is the cue.
  expect(lobby).toContain("loadingCue?.observe(document.body, { attributes: true, attributeFilter: [\"class\"] });");
});
