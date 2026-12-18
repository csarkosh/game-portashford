// Top-down maps of generated worlds, as plain SVG text (string building only).
// Orientation: world x to the right, world z down the page, the church tower at the centre.
// Everything is drawn in pixels of the map's own square; `px` converts metres.
import { cellCentre } from "./place.js";
import type { Area, Edge, Role, World } from "./types.js";

const FOREST = "#16281d";
const ROLE_FILL: Record<Role, string> = {
  entrance: "#f2d16b",
  passage: "#d9dee3",
  small: "#8fc1ea",
  large: "#4fb3a9",
  record: "#c59be8",
  tool: "#f0a04b",
  break: "#e85d5d",
  dead: "#7b8794",
};
const ROLE_NAME: Record<Role, string> = {
  entrance: "entrance cell",
  passage: "passage",
  small: "small room",
  large: "large room",
  record: "record room",
  tool: "tool room",
  break: "break room",
  dead: "dead end",
};
const ROLES: Role[] = ["entrance", "passage", "small", "large", "record", "tool", "break", "dead"];
const WALL = "#0b0f0d";
const LOCKED = "#ff2fa0";
const SHORTCUT = "#18e0ff";
const ENTRANCE = "#7dff5a";
const ROUTE = "#10213f";
const AREA_NAME = { mill: "MILL", well: "WELL", lodge: "LODGE" } as const;
const PUZZLE_NAME = { sluices: "sluices", winch: "winch", trace: "trace" } as const;

const n = (v: number): string => String(Math.round(v * 10) / 10);

function text(x: number, y: number, size: number, body: string, extra = ""): string {
  return (
    `<text x="${n(x)}" y="${n(y)}" font-family="Helvetica, Arial, sans-serif" font-size="${n(size)}" ` +
    `fill="#f4f1e8" stroke="#000" stroke-width="${n(size * 0.18)}" paint-order="stroke" ${extra}>${body}</text>`
  );
}

type Mark = "R" | "T" | "B";
// Three different shapes, so the mark reads without the letter: circle, square, triangle.
function mark(letter: Mark, x: number, y: number, r: number): string {
  const edge = `fill="#fff" stroke="#000" stroke-width="${n(r * 0.2)}"`;
  let shape: string;
  if (letter === "R") shape = `<circle cx="${n(x)}" cy="${n(y)}" r="${n(r)}" ${edge}/>`;
  else if (letter === "T")
    shape = `<rect x="${n(x - r * 0.9)}" y="${n(y - r * 0.9)}" width="${n(r * 1.8)}" height="${n(r * 1.8)}" ${edge}/>`;
  else
    shape =
      `<polygon points="${n(x)},${n(y - r * 1.15)} ${n(x + r * 1.1)},${n(y + r * 0.85)} ` +
      `${n(x - r * 1.1)},${n(y + r * 0.85)}" ${edge}/>`;
  const dy = letter === "B" ? r * 0.55 : r * 0.38;
  return (
    shape +
    `<text x="${n(x)}" y="${n(y + dy)}" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" ` +
    `font-weight="bold" font-size="${n(r * 1.15)}" fill="#000">${letter}</text>`
  );
}

function legendRows(): { swatch: (x: number, y: number, s: number) => string; label: string }[] {
  const rows: { swatch: (x: number, y: number, s: number) => string; label: string }[] = [];
  for (const role of ROLES)
    rows.push({
      label: ROLE_NAME[role],
      swatch: (x, y, s) =>
        `<rect x="${n(x)}" y="${n(y - s * 0.8)}" width="${n(s)}" height="${n(s * 0.8)}" fill="${ROLE_FILL[role]}" stroke="${WALL}" stroke-width="${n(s * 0.1)}"/>`,
    });
  const bar = (colour: string) => (x: number, y: number, s: number) =>
    `<line x1="${n(x)}" y1="${n(y - s * 0.4)}" x2="${n(x + s)}" y2="${n(y - s * 0.4)}" stroke="${colour}" stroke-width="${n(s * 0.3)}"/>`;
  rows.push({
    label: "wall",
    swatch: (x, y, s) => bar("#e8e2cf")(x, y, s) + bar(WALL)(x + s * 0.05, y - s * 0.12, s * 0.9),
  });
  rows.push({ label: "locked gate", swatch: bar(LOCKED) });
  rows.push({ label: "shortcut gate", swatch: bar(SHORTCUT) });
  rows.push({ label: "area entrance", swatch: bar(ENTRANCE) });
  rows.push({
    label: "main path",
    swatch: (x, y, s) =>
      `<line x1="${n(x)}" y1="${n(y - s * 0.4)}" x2="${n(x + s)}" y2="${n(y - s * 0.4)}" stroke="${ROUTE}" stroke-width="${n(s * 0.14)}"/>`,
  });
  rows.push({ label: "R  record", swatch: (x, y, s) => mark("R", x + s * 0.5, y - s * 0.4, s * 0.45) });
  rows.push({ label: "T  tool", swatch: (x, y, s) => mark("T", x + s * 0.5, y - s * 0.4, s * 0.45) });
  rows.push({ label: "B  break", swatch: (x, y, s) => mark("B", x + s * 0.5, y - s * 0.4, s * 0.45) });
  rows.push({
    label: "barred area (hatched)",
    swatch: (x, y, s) =>
      `<rect x="${n(x)}" y="${n(y - s * 0.8)}" width="${n(s)}" height="${n(s * 0.8)}" fill="url(#hatch-legend)" stroke="${WALL}" stroke-width="${n(s * 0.1)}"/>`,
  });
  return rows;
}

function hatchDef(id: string, size: number): string {
  const g = n(size);
  return (
    `<pattern id="${id}" width="${g}" height="${g}" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">` +
    `<rect width="${g}" height="${g}" fill="#2a0d0d" fill-opacity="0.3"/>` +
    `<line x1="0" y1="0" x2="0" y2="${g}" stroke="#ff4d4d" stroke-width="${n(size * 0.3)}"/></pattern>`
  );
}

// A legend laid out in columns inside a box of the given width; returns its markup and height.
function legend(x: number, y: number, width: number, font: number, cols: number): { svg: string; height: number } {
  const rows = legendRows();
  const per = Math.floor((rows.length + cols - 1) / cols);
  const line = font * 1.5,
    colW = width / cols;
  let out = "";
  for (let i = 0; i < rows.length; i++) {
    const col = Math.floor(i / per),
      row = i - col * per;
    const rx = x + col * colW,
      ry = y + (row + 1) * line;
    const r = rows[i] as (typeof rows)[number];
    out += r.swatch(rx, ry, font * 1.2) + text(rx + font * 1.8, ry - font * 0.15, font, r.label);
  }
  return { svg: out, height: (per + 0.4) * line };
}

function edgeEnds(
  area: Area,
  c: { x: number; z: number },
  side: number,
): { ax: number; az: number; bx: number; bz: number } {
  const h = area.cell / 2;
  const f = side === 0 ? area.ahead : side === 2 ? { x: -area.ahead.x, z: -area.ahead.z } : side === 1 ? area.right : { x: -area.right.x, z: -area.right.z };
  // the edge runs along the other axis of the cell
  const t = side === 0 || side === 2 ? area.right : area.ahead;
  const mx = c.x + f.x * h,
    mz = c.z + f.z * h;
  return { ax: mx - t.x * h, az: mz - t.z * h, bx: mx + t.x * h, bz: mz + t.z * h };
}

const NEIGHBOUR: [number, number][] = [
  [0, 1],
  [1, 0],
  [0, -1],
  [-1, 0],
];

function worldBody(world: World, size: number, uid: string): string {
  // fit the picture to what is drawn (the areas, the trailhead), never beyond the forest's radius
  let reach = Math.max(world.wall * 2, Math.sqrt(world.start.x * world.start.x + world.start.z * world.start.z));
  for (const a of world.areas) {
    let far = 0;
    for (const c of a.layout.cells) if (c.v > far) far = c.v;
    for (let i = 0; i < a.layout.cells.length; i++) {
      const c = cellCentre(a, i);
      const d = Math.sqrt(c.x * c.x + c.z * c.z) + a.cell * 1.5;
      if (d > reach) reach = d;
    }
  }
  const view = Math.min(world.radius, reach + 14);
  const scale = (size * 0.47) / view,
    mid = size / 2;
  const px = (x: number): number => mid + x * scale;
  const pz = (z: number): number => mid + z * scale;
  const pt = (p: { x: number; z: number }): string => `${n(px(p.x))},${n(pz(p.z))}`;
  const font = Math.max(9, size * 0.03);
  const hatch = `hatch-${uid}`;
  let out = `<defs>${hatchDef(hatch, Math.max(3, scale * 1.6))}`;
  out += `</defs><rect width="${n(size)}" height="${n(size)}" fill="${FOREST}"/>`;

  // forest limit, trees
  out += `<circle cx="${n(mid)}" cy="${n(mid)}" r="${n(world.radius * scale)}" fill="none" stroke="#2c4a37" stroke-width="1" stroke-dasharray="3 4"/>`;
  for (const t of world.trees)
    out += `<circle cx="${n(px(t.x))}" cy="${n(pz(t.z))}" r="${n(Math.max(0.9, t.r * scale))}" fill="#2f5d3d"/>`;

  // trails
  for (const trail of world.trails) {
    let pts = "";
    for (const p of trail) pts += (pts === "" ? "" : " ") + pt(p);
    out += `<polyline points="${pts}" fill="none" stroke="#b79b6a" stroke-width="${n(Math.max(1.4, scale * 1.2))}" stroke-dasharray="${n(scale * 2)} ${n(scale * 1.2)}" stroke-linejoin="round"/>`;
  }

  // poles and cable
  if (world.poles.length > 1) {
    let pts = "";
    for (const p of world.poles) pts += (pts === "" ? "" : " ") + pt(p);
    out += `<polyline points="${pts}" fill="none" stroke="#e9e1a8" stroke-opacity="0.75" stroke-width="1"/>`;
  }
  for (const p of world.poles) out += `<circle cx="${n(px(p.x))}" cy="${n(pz(p.z))}" r="${n(Math.max(1.6, scale * 0.5))}" fill="#e9e1a8"/>`;

  // areas
  for (const area of world.areas) {
    const cells = area.layout.cells;
    const barred = world.barred === area.index;
    const tint = (i: number): string => {
      const c = cellCentre(area, i);
      const h = area.cell / 2;
      const a = area.ahead,
        r = area.right;
      const corner = (sr: number, sa: number): string => `${pt({ x: c.x + r.x * h * sr + a.x * h * sa, z: c.z + r.z * h * sr + a.z * h * sa })}`;
      return `${corner(-1, -1)} ${corner(1, -1)} ${corner(1, 1)} ${corner(-1, 1)}`;
    };
    for (let i = 0; i < cells.length; i++) {
      const cell = cells[i] as (typeof cells)[number];
      out += `<polygon points="${tint(i)}" fill="${ROLE_FILL[cell.role]}"/>`;
      if (barred) out += `<polygon points="${tint(i)}" fill="url(#${hatch})"/>`;
    }
    // edges, each once (a shared edge is drawn by the lower-numbered cell)
    for (let i = 0; i < cells.length; i++) {
      const cell = cells[i] as (typeof cells)[number];
      const c = cellCentre(area, i);
      for (let side = 0; side < 4; side++) {
        const nb = NEIGHBOUR[side] as [number, number];
        let shared = false;
        for (let j = 0; j < i; j++) {
          const o = cells[j] as (typeof cells)[number];
          if (o.u === cell.u + nb[0] && o.v === cell.v + nb[1]) shared = true;
        }
        if (shared) continue;
        const kind: Edge = cell.edges[side] as Edge;
        const e = edgeEnds(area, c, side);
        const x1 = px(e.ax),
          y1 = pz(e.az),
          x2 = px(e.bx),
          y2 = pz(e.bz);
        const w = Math.max(1.2, scale * 0.5);
        const full = `x1="${n(x1)}" y1="${n(y1)}" x2="${n(x2)}" y2="${n(y2)}"`;
        if (kind === "wall") out += `<line ${full} stroke="${WALL}" stroke-width="${n(w)}" stroke-linecap="square"/>`;
        else if (kind === "open")
          out += `<line ${full} stroke="${WALL}" stroke-opacity="0.35" stroke-width="1" stroke-dasharray="1 3"/>`;
        else {
          // a gap with a coloured bar across its middle part
          const colour = kind === "locked" ? LOCKED : kind === "shortcut" ? SHORTCUT : ENTRANCE;
          const bx1 = x1 + (x2 - x1) * 0.2,
            by1 = y1 + (y2 - y1) * 0.2,
            bx2 = x1 + (x2 - x1) * 0.8,
            by2 = y1 + (y2 - y1) * 0.8;
          out += `<line ${full} stroke="${WALL}" stroke-opacity="0.35" stroke-width="1" stroke-dasharray="1 3"/>`;
          out += `<line x1="${n(bx1)}" y1="${n(by1)}" x2="${n(bx2)}" y2="${n(by2)}" stroke="${colour}" stroke-width="${n(w * 2.4)}" stroke-linecap="butt"/>`;
        }
      }
    }
    // main path
    let route = "";
    for (const i of area.layout.main) route += (route === "" ? "" : " ") + pt(cellCentre(area, i));
    out += `<polyline points="${route}" fill="none" stroke="#fff" stroke-width="${n(Math.max(3, scale * 0.9))}" stroke-opacity="0.7" stroke-linejoin="round"/>`;
    out += `<polyline points="${route}" fill="none" stroke="${ROUTE}" stroke-width="${n(Math.max(1.4, scale * 0.35))}" stroke-linejoin="round"/>`;
    // marks
    const r = Math.max(5, scale * 1.8);
    const record = cellCentre(area, area.layout.record);
    out += mark("R", px(record.x), pz(record.z), r);
    if (area.layout.tool >= 0) {
      const t = cellCentre(area, area.layout.tool);
      out += mark("T", px(t.x), pz(t.z), r);
    }
    for (let i = 0; i < cells.length; i++)
      if ((cells[i] as (typeof cells)[number]).role === "break") {
        const b = cellCentre(area, i);
        out += mark("B", px(b.x), pz(b.z), r);
      }
  }

  // church: wall, gates, tower
  const wr = world.wall * scale;
  out += `<circle cx="${n(mid)}" cy="${n(mid)}" r="${n(wr)}" fill="#34383a" stroke="#c9c2ae" stroke-width="${n(Math.max(2, scale * 0.7))}"/>`;
  for (const g of world.gates) {
    const len = Math.sqrt(g.at.x * g.at.x + g.at.z * g.at.z);
    const tx = -g.at.z / len,
      tz = g.at.x / len;
    out += `<line x1="${n(px(g.at.x - tx * g.half))}" y1="${n(pz(g.at.z - tz * g.half))}" x2="${n(px(g.at.x + tx * g.half))}" y2="${n(pz(g.at.z + tz * g.half))}" stroke="#f2d16b" stroke-width="${n(Math.max(3, scale * 1.1))}"/>`;
  }
  out += `<rect x="${n(mid - scale * 2)}" y="${n(mid - scale * 2)}" width="${n(scale * 4)}" height="${n(scale * 4)}" fill="#e8e2cf" stroke="#000" stroke-width="1"/>`;
  out += text(mid, mid + scale * 6.5, font * 0.9, "church", 'text-anchor="middle"');

  // trailhead
  out += `<circle cx="${n(px(world.start.x))}" cy="${n(pz(world.start.z))}" r="${n(Math.max(3, scale * 1.2))}" fill="#fff" stroke="#000" stroke-width="1"/>`;
  out += text(px(world.start.x), pz(world.start.z) - font * 0.9, font * 0.9, "trailhead", 'text-anchor="middle"');

  // area names, upright, past each area's far end, kept inside the picture
  for (const area of world.areas) {
    let far = 0;
    for (const c of area.layout.cells) if (c.v > far) far = c.v;
    const reachM = (far + 1) * area.cell + area.cell * 0.9;
    const at = {
      x: area.origin.x + area.ahead.x * reachM,
      z: area.origin.z + area.ahead.z * reachM,
    };
    const anchor = area.ahead.x > 0.4 ? "start" : area.ahead.x < -0.4 ? "end" : "middle";
    const barred = world.barred === area.index;
    const title = `${AREA_NAME[area.theme]}${barred ? " (barred)" : ""}`;
    const wide = title.length * font * 0.85; // a generous guess at the title's width
    const x0 = px(at.x);
    const lx =
      anchor === "start"
        ? Math.min(size - wide - 4, x0 - font * 0.5)
        : anchor === "end"
          ? Math.max(wide + 4, x0 + font * 0.5)
          : Math.min(size - wide / 2 - 4, Math.max(wide / 2 + 4, x0));
    const ly = Math.min(size - font * 2.5, Math.max(font * 3.6, pz(at.z) + (area.ahead.z > 0.4 ? font * 1.2 : 0)));
    const a = `text-anchor="${anchor}"`;
    out += text(lx, ly, font * 1.15, title, a + ' font-weight="bold"');
    out += text(lx, ly + font * 1.15, font * 0.85, `${PUZZLE_NAME[area.puzzle.kind]}, ${area.tool < 0 ? "no tool" : "tool " + (area.tool + 1)}`, a);
  }

  out += text(8, font * 1.5, font * 1.5, `seed ${world.seed}`, 'font-weight="bold"');
  return out;
}

export function worldSvg(world: World, options?: { size?: number; labels?: boolean }): string {
  const size = options?.size ?? 900;
  const labels = options?.labels !== false;
  const key = labels ? legend(10, 0, size - 20, Math.max(10, size * 0.016), 4) : null;
  const height = size + (key ? key.height + 12 : 0);
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${n(size)}" height="${n(height)}" viewBox="0 0 ${n(size)} ${n(height)}">` +
    `<rect width="${n(size)}" height="${n(height)}" fill="#0c1410"/>` +
    (key ? `<defs>${hatchDef("hatch-legend", 4)}</defs>` : "") +
    `<svg width="${n(size)}" height="${n(size)}" viewBox="0 0 ${n(size)} ${n(size)}">${worldBody(world, size, String(world.seed))}</svg>` +
    (key ? `<g transform="translate(0 ${n(size + 6)})">${key.svg}</g>` : "") +
    `</svg>`
  );
}

export function sheetSvg(worlds: readonly World[], columns: number, cell = 420): string {
  const cols = Math.max(1, columns),
    rows = Math.floor((worlds.length + cols - 1) / cols);
  const width = cols * cell,
    font = 12;
  const lg = legend(10, 0, width - 20, font, Math.max(2, Math.min(6, cols + 1)));
  const height = rows * cell + lg.height + 12;
  let out = `<svg xmlns="http://www.w3.org/2000/svg" width="${n(width)}" height="${n(height)}" viewBox="0 0 ${n(width)} ${n(height)}">`;
  out += `<defs>${hatchDef("hatch-legend", 4)}</defs><rect width="${n(width)}" height="${n(height)}" fill="#0c1410"/>`;
  for (let i = 0; i < worlds.length; i++) {
    const col = i % cols,
      row = Math.floor(i / cols);
    const w = worlds[i] as World;
    out += `<svg x="${n(col * cell)}" y="${n(row * cell)}" width="${n(cell)}" height="${n(cell)}" viewBox="0 0 ${n(cell)} ${n(cell)}">${worldBody(w, cell, String(w.seed))}</svg>`;
    out += `<rect x="${n(col * cell)}" y="${n(row * cell)}" width="${n(cell)}" height="${n(cell)}" fill="none" stroke="#000" stroke-width="2"/>`;
  }
  out += `<g transform="translate(0 ${n(rows * cell + 6)})">${lg.svg}</g></svg>`;
  return out;
}
