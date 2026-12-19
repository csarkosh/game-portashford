import { mkdirSync, writeFileSync } from "node:fs";
import { expect, it } from "vitest";
import { cellCentre, makeWorld } from "../../../../client/src/wood/world/place.ts";
import { areaLabel, mapView, sheetSvg, trailheadBox, worldSvg } from "../../../../client/src/wood/world/svg.ts";

// each world is built once for the whole file
const CACHE = new Map();
const worldOf = (s) => {
  if (!CACHE.has(s)) CACHE.set(s, makeWorld(s));
  return CACHE.get(s);
};
const count = (hay, needle) => hay.split(needle).length - 1;
const from = Number(process.env.WOOD_SHEET_FROM ?? 1);
const twelve = () => {
  const out = [];
  for (let s = from; s < from + 12; s++) out.push(worldOf(s));
  return out;
};

it("a world draws as one well-formed SVG", () => {
  const world = worldOf(7);
  const svg = worldSvg(world);
  expect(svg.startsWith("<svg")).toBe(true);
  expect(svg.endsWith("</svg>")).toBe(true);
  for (let seed = 1; seed <= 12; seed++) {
    const w = worldOf(seed);
    const m = worldSvg(w);
    const cells = w.areas.reduce((t, a) => t + a.layout.cells.length, 0);
    expect(count(m, 'class="cell"'), `seed ${seed} cells`).toBe(cells);
    expect(count(m, 'class="hatch"'), `seed ${seed} hatches`).toBe(w.areas[w.barred].layout.cells.length);
    expect(count(m, 'class="path"'), `seed ${seed} paths`).toBe(w.paths.length);
    expect(count(m, 'class="junction"'), `seed ${seed} junctions`).toBe(w.junctions.filter((j) => j.r > w.half).length);
  }
  expect(svg).toContain(">seed 7<");
  expect(svg).not.toContain("NaN");
  expect(svg).not.toContain("Infinity");
  expect(svg).not.toContain("undefined");
  expect(svg).not.toContain("<script");
  // every path, spurs too, is drawn the width of the ground it is
  expect(svg).not.toContain("narrow");
  const widths = new Set([...svg.matchAll(/class="path"[^>]*stroke-width="([^"]+)"/g)].map((m) => m[1]));
  expect(widths.size).toBe(1);
  for (const area of world.areas) expect(svg).toContain(area.theme.toUpperCase());
  expect(worldSvg(world, { labels: false }).length).toBeLessThan(svg.length);
}, 300000);

it("a cross junction is drawn as a junction, with a ring", () => {
  let seen = 0;
  for (let seed = 1; seed <= 12; seed++) {
    const w = worldOf(seed);
    const m = worldSvg(w);
    const crosses = w.junctions.filter((j) => j.kind === "cross");
    seen += crosses.length;
    expect(count(m, 'class="ring"'), `seed ${seed} rings`).toBe(crosses.length);
    expect(crosses.every((j) => j.r > w.half), `seed ${seed} cross is a junction`).toBe(true);
    expect(m, `seed ${seed} legend`).toContain("cross (four ways meet)");
  }
  expect(seen).toBeGreaterThan(0);
}, 300000);

it("the sheet holds every world", () => {
  const worlds = twelve();
  const svg = sheetSvg(worlds, 4);
  expect(svg.startsWith("<svg")).toBe(true);
  expect(svg.endsWith("</svg>")).toBe(true);
  expect(svg).not.toContain("NaN");
  for (const w of worlds) expect(count(svg, `>seed ${w.seed}<`)).toBe(1);
}, 300000);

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
}, 300000);

it("area labels sit clear of every cell, the church, the trailhead and each other, inside the view", () => {
  const inside = (b, q, m) => b.x0 - m < q.x && q.x < b.x1 + m && b.z0 - m < q.z && q.z < b.z1 + m;
  for (let seed = 1; seed <= 100; seed++) {
    const world = worldOf(seed);
    const view = mapView(world);
    const placed = [];
    for (const area of world.areas) {
      const label = areaLabel(world, area, 420, placed);
      const say = `seed ${seed} ${area.theme}`;
      expect(label.clear, `${say} no clear spot`).toBe(true);
      const b = label.box;
      expect(Math.min(b.x0, b.z0), say).toBeGreaterThanOrEqual(-view);
      expect(Math.max(b.x1, b.z1), say).toBeLessThanOrEqual(view);
      expect(label.x >= b.x0 - 1e-9 && label.x <= b.x1 + 1e-9, say).toBe(true);
      const t = trailheadBox(world);
      expect(b.x0 < t.x1 && t.x0 < b.x1 && b.z0 < t.z1 && t.z0 < b.z1, `${say} trailhead`).toBe(false);
      for (const o of placed)
        expect(b.x0 < o.x1 && o.x0 < b.x1 && b.z0 < o.z1 && o.z0 < b.z1, `${say} label`).toBe(false);
      // nearest point of the box to the tower is outside the church wall
      const nx = Math.min(Math.max(0, b.x0), b.x1),
        nz = Math.min(Math.max(0, b.z0), b.z1);
      expect(Math.sqrt(nx * nx + nz * nz), `${say} church`).toBeGreaterThan(world.wall);
      const mids = [
        { x: b.x0, z: b.z0 }, { x: b.x1, z: b.z0 }, { x: b.x0, z: b.z1 }, { x: b.x1, z: b.z1 },
        { x: (b.x0 + b.x1) / 2, z: b.z0 }, { x: (b.x0 + b.x1) / 2, z: b.z1 },
        { x: b.x0, z: (b.z0 + b.z1) / 2 }, { x: b.x1, z: (b.z0 + b.z1) / 2 },
        { x: (b.x0 + b.x1) / 2, z: (b.z0 + b.z1) / 2 },
      ];
      for (const other of world.areas)
        for (let i = 0; i < other.layout.cells.length; i++) {
          const c = cellCentre(other, i);
          const hh = other.cell / 2 + 1;
          const R = other.right, A = other.ahead;
          for (const q of mids) {
            const dx = q.x - c.x, dz = q.z - c.z;
            const clear = Math.abs(dx * R.x + dz * R.z) >= hh || Math.abs(dx * A.x + dz * A.z) >= hh;
            expect(clear, `${say} over a cell`).toBe(true);
          }
          for (const k of [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, 0]]) {
            const q = { x: c.x + R.x * (other.cell / 2) * k[0] + A.x * (other.cell / 2) * k[1], z: c.z + R.z * (other.cell / 2) * k[0] + A.z * (other.cell / 2) * k[1] };
            expect(inside(b, q, 0), `${say} cell inside label`).toBe(false);
          }
        }
      placed.push(b);
    }
  }
}, 300000);
