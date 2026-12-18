import { mkdirSync, writeFileSync } from "node:fs";
import { expect, it } from "vitest";
import { makeWorld } from "../../../../client/src/wood/world/place.ts";
import { sheetSvg, worldSvg } from "../../../../client/src/wood/world/svg.ts";

const count = (hay, needle) => hay.split(needle).length - 1;
const from = Number(process.env.WOOD_SHEET_FROM ?? 1);
const twelve = () => {
  const out = [];
  for (let s = from; s < from + 12; s++) out.push(makeWorld(s));
  return out;
};

it("a world draws as one well-formed SVG", () => {
  const world = makeWorld(7);
  const svg = worldSvg(world);
  expect(svg.startsWith("<svg")).toBe(true);
  expect(svg.endsWith("</svg>")).toBe(true);
  expect(count(svg, "<polygon") + count(svg, "<rect") + count(svg, "<path")).toBeGreaterThanOrEqual(
    world.areas.reduce((a, b) => a + b.layout.cells.length, 0),
  );
  expect(svg).toContain(">seed 7<");
  expect(svg).not.toContain("NaN");
  expect(svg).not.toContain("<script");
  for (const area of world.areas) expect(svg).toContain(area.theme.toUpperCase());
  expect(worldSvg(world, { labels: false }).length).toBeLessThan(svg.length);
});

it("the sheet holds every world", () => {
  const worlds = twelve();
  const svg = sheetSvg(worlds, 4);
  expect(svg.startsWith("<svg")).toBe(true);
  expect(svg.endsWith("</svg>")).toBe(true);
  expect(svg).not.toContain("NaN");
  for (const w of worlds) expect(count(svg, `>seed ${w.seed}<`)).toBe(1);
});

it("writes the sheet when asked", () => {
  const worlds = twelve();
  const dir = process.env.WOOD_SHEET_DIR;
  const sheet = sheetSvg(worlds, 4);
  expect(sheet.length).toBeGreaterThan(1000);
  if (!dir) return;
  mkdirSync(dir, { recursive: true });
  writeFileSync(`${dir}/sheet.svg`, sheet);
  let page = `<!doctype html><html><head><meta charset="utf-8"><title>Red Hunt worlds</title>` +
    `<style>body{background:#0c1410;color:#f4f1e8;font-family:Helvetica,Arial,sans-serif;margin:16px}img{display:block;max-width:100%;height:auto}h2{margin:32px 0 8px}</style></head><body>` +
    `<h1>Red Hunt worlds</h1><img src="sheet.svg" alt="the sheet of worlds">`;
  for (const w of worlds) {
    writeFileSync(`${dir}/world-${w.seed}.svg`, worldSvg(w));
    page += `<h2>seed ${w.seed}</h2><img src="world-${w.seed}.svg" alt="world ${w.seed}" width="900">`;
  }
  writeFileSync(`${dir}/index.html`, page + `</body></html>`);
});
