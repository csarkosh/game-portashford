// Top-down maps of generated worlds, as plain SVG text (string building only).
// Orientation: world x to the right, world z down the page, the church tower at the centre.
// Everything is drawn in pixels of the map's own square; `px` converts metres.
import { cellCentre, GATE_HALF } from "./geom.js";
import type { Area, Edge, PathKind, PathTheme, Role, World } from "./types.js";

const THICKET = "#0d1812";
const GLADE = "#3b5c43";
// A corridor's colour by the site it leads to, distinct from each other and from the cells'.
const THEME_COLOUR: Record<PathTheme, string> = { mill: "#e0782a", well: "#3fb0ec", lodge: "#9be03c", road: "#c2b79b" };
const MARKS: Record<PathTheme, string> = {
  mill: "flume trestle, millstone, sluice board, sawdust heap",
  well: "cairn, stone trough, bucket post, worn step",
  lodge: "lantern post, antler rack, trap line, hide frame",
  road: "milestone, fence post, cart rut, signpost",
};
const THEMES_ALL: PathTheme[] = ["mill", "well", "lodge", "road"];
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
const JUNCTION = "#d8d2bd";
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
    label: "route through an area",
    swatch: (x, y, s) =>
      `<line x1="${n(x)}" y1="${n(y - s * 0.4)}" x2="${n(x + s)}" y2="${n(y - s * 0.4)}" stroke="${ROUTE}" stroke-width="${n(s * 0.14)}"/>`,
  });
  rows.push({ label: "waymark (a tick beside a path)", swatch: (x, y, s) => `<circle cx="${n(x + s * 0.5)}" cy="${n(y - s * 0.4)}" r="${n(s * 0.22)}" fill="#f4f1e8" stroke="#000" stroke-width="${n(s * 0.08)}"/>` });
  const strip = (colour: string, extra: string, w = 0.5) => (x: number, y: number, s: number) =>
    `<line x1="${n(x)}" y1="${n(y - s * 0.4)}" x2="${n(x + s)}" y2="${n(y - s * 0.4)}" stroke="${colour}" stroke-width="${n(s * w)}"/>` + extra;
  const centre = (x: number, y: number, s: number, colour: string, dash: string, w: number) =>
    `<line x1="${n(x)}" y1="${n(y - s * 0.4)}" x2="${n(x + s)}" y2="${n(y - s * 0.4)}" stroke="${colour}" stroke-width="${n(s * w)}" ${dash}/>`;
  for (const theme of THEMES_ALL) {
    rows.push({
      label: `${theme} path`,
      swatch: (x, y, s) => strip(THEME_COLOUR[theme], "")(x, y, s),
    });
    const [a, b] = MARKS[theme].split(", ").reduce<[string, string]>((acc, w, i) => (i < 2 ? [acc[0] + (acc[0] ? ", " : "") + w, acc[1]] : [acc[0], acc[1] + (acc[1] ? ", " : "") + w]), ["", ""]);
    rows.push({ label: `   ${a},`, swatch: () => "" });
    rows.push({ label: `   ${b}`, swatch: () => "" });
  }
  rows.push({ label: "main path (dark line)", swatch: (x, y, s) => strip("#9a9a9a", centre(x, y, s, "#0b0f0d", "", 0.12))(x, y, s) });
  rows.push({ label: "braid (dashed)", swatch: (x, y, s) => strip("#9a9a9a", centre(x, y, s, "#fff", `stroke-dasharray="${n(s * 0.3)} ${n(s * 0.2)}"`, 0.12))(x, y, s) });
  rows.push({ label: "link (dotted)", swatch: (x, y, s) => strip("#9a9a9a", centre(x, y, s, "#fff", `stroke-dasharray="${n(s * 0.08)} ${n(s * 0.16)}" stroke-linecap="round"`, 0.14))(x, y, s) });
  rows.push({ label: "spur (dead end)", swatch: (x, y, s) => strip("#9a9a9a", "")(x, y, s) });
  rows.push({ label: "shortcut (cyan dashes)", swatch: (x, y, s) => strip("#9a9a9a", centre(x, y, s, SHORTCUT, `stroke-dasharray="${n(s * 0.22)} ${n(s * 0.14)}"`, 0.14))(x, y, s) });
  rows.push({ label: "glade", swatch: (x, y, s) => `<rect x="${n(x)}" y="${n(y - s * 0.8)}" width="${n(s)}" height="${n(s * 0.8)}" fill="${GLADE}"/>` });
  rows.push({ label: "thicket (no way through)", swatch: (x, y, s) => `<rect x="${n(x)}" y="${n(y - s * 0.8)}" width="${n(s)}" height="${n(s * 0.8)}" fill="${THICKET}" stroke="#2c4a37" stroke-width="${n(s * 0.06)}"/>` });
  rows.push({ label: "clearing, fork, end, trailhead", swatch: (x, y, s) => `<circle cx="${n(x + s * 0.5)}" cy="${n(y - s * 0.4)}" r="${n(s * 0.38)}" fill="${JUNCTION}" stroke="#000" stroke-width="${n(s * 0.06)}"/>` });
  rows.push({
    label: "cross (four ways meet)",
    swatch: (x, y, s) =>
      `<circle cx="${n(x + s * 0.5)}" cy="${n(y - s * 0.4)}" r="${n(s * 0.3)}" fill="${JUNCTION}" fill-opacity="0.55" stroke="#000" stroke-width="${n(s * 0.06)}"/><circle cx="${n(x + s * 0.5)}" cy="${n(y - s * 0.4)}" r="${n(s * 0.45)}" fill="none" stroke="#fff" stroke-width="${n(s * 0.09)}"/>`,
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

// Half the width of the map in metres: the world's radius and a margin for the labels. A sheet uses the largest on it.
export function mapView(world: World): number {
  return world.radius + 4;
}

export type Box = { x0: number; x1: number; z0: number; z1: number };
export type AreaLabel = { x: number; z: number; anchor: "start" | "middle" | "end"; box: Box; lines: [string, string, string]; clear: boolean };

// The font size, in pixels, of a map of this size.
const fontFor = (size: number): number => Math.max(8.5, size * 0.024);

// The trailhead's label, in metres (it stands above the dot).
export function trailheadBox(world: World, size = 420, view = mapView(world)): Box {
  const f = fontFor(size) / ((size * 0.47) / view);
  return { x0: world.start.x - f * 2.6, x1: world.start.x + f * 2.6, z0: world.start.z - f * 2.2, z1: world.start.z + f * 0.5 };
}

// Does the box touch a cell's square grown by one metre? (separating axes: the page's two, the cell's two)
function touchesCell(b: Box, area: Area, i: number): boolean {
  const c = cellCentre(area, i);
  const hh = area.cell / 2 + 1;
  const bx = (b.x0 + b.x1) / 2,
    bz = (b.z0 + b.z1) / 2,
    ex = (b.x1 - b.x0) / 2,
    ez = (b.z1 - b.z0) / 2;
  const dx = bx - c.x,
    dz = bz - c.z;
  const r = area.right,
    a = area.ahead;
  // cell extent on the page axes
  const cx = hh * (Math.abs(r.x) + Math.abs(a.x)),
    cz = hh * (Math.abs(r.z) + Math.abs(a.z));
  if (Math.abs(dx) >= ex + cx || Math.abs(dz) >= ez + cz) return false;
  // box extent on the cell axes
  const pr = ex * Math.abs(r.x) + ez * Math.abs(r.z),
    pa = ex * Math.abs(a.x) + ez * Math.abs(a.z);
  if (Math.abs(dx * r.x + dz * r.z) >= hh + pr || Math.abs(dx * a.x + dz * a.z) >= hh + pa) return false;
  return true;
}

// Does the box reach a corridor or the open ground of a junction?
function touchesCorridor(b: Box, world: World): boolean {
  const m = world.half + 0.6;
  for (const p of world.paths)
    for (const q of p.line) if (q.x > b.x0 - m && q.x < b.x1 + m && q.z > b.z0 - m && q.z < b.z1 + m) return true;
  for (const j of world.junctions) {
    if (j.r <= world.half) continue;
    const nx = Math.min(Math.max(j.at.x, b.x0), b.x1),
      nz = Math.min(Math.max(j.at.z, b.z0), b.z1);
    if ((nx - j.at.x) * (nx - j.at.x) + (nz - j.at.z) * (nz - j.at.z) < j.r * j.r) return true;
  }
  return false;
}

const hit = (a: Box, b: Box): boolean => a.x0 < b.x1 && b.x0 < a.x1 && a.z0 < b.z1 && b.z0 < a.z1;

// Where an area's two label lines go, in metres: beyond the area's farthest cell corner along the direction
// from the tower through the area's centre, growing away from the area, kept inside the view and clear of the
// trailhead's label and of the labels already placed (a pushed label moves farther out along that direction).
export function areaLabel(world: World, area: Area, size = 420, placed: readonly Box[] = [], view = mapView(world)): AreaLabel {
  const f = fontFor(size) / ((size * 0.47) / view); // one font height in metres
  const cells = area.layout.cells;
  let cx = 0,
    cz = 0;
  for (let i = 0; i < cells.length; i++) {
    const c = cellCentre(area, i);
    cx += c.x;
    cz += c.z;
  }
  cx /= cells.length;
  cz /= cells.length;
  const len = Math.sqrt(cx * cx + cz * cz) || 1;
  const dx = cx / len,
    dz = cz / len;
  const h = area.cell / 2;
  let far = 0;
  for (let i = 0; i < cells.length; i++) {
    const c = cellCentre(area, i);
    for (let sr = -1; sr <= 1; sr += 2)
      for (let sa = -1; sa <= 1; sa += 2) {
        const qx = c.x + area.right.x * h * sr + area.ahead.x * h * sa - cx;
        const qz = c.z + area.right.z * h * sr + area.ahead.z * h * sa - cz;
        const d = qx * dx + qz * dz;
        if (d > far) far = d;
      }
  }
  const barred = world.barred === area.index;
  let mainLength = 0;
  for (const p of world.paths) if (p.kind === "main" && p.site === area.index) mainLength += p.length;
  const third = `${area.theme} · ${Math.round(mainLength)} m`;
  const lines: [string, string, string] = [
    `${AREA_NAME[area.theme]}${barred ? " (barred)" : ""}`,
    `${PUZZLE_NAME[area.puzzle.kind]}, ${area.tool < 0 ? "no tool" : "tool " + (area.tool + 1)}`,
    third,
  ];
  const tall = 3.6 * f;
  const lim = view - 0.5;
  const trail = trailheadBox(world, size, view);
  const R = 0.7071067811865476;
  // The usual direction first; only if no spot along it is clear, the eight compass points.
  const tries: [number, number][] = [[dx, dz], [0, -1], [1, 0], [0, 1], [-1, 0], [R, -R], [R, R], [-R, R], [-R, -R]];
  // If nothing is clear, the subtitle shrinks (puzzle name dropped, then tool dropped) and the search runs again.
  const tool = area.tool < 0 ? "no tool" : "tool " + (area.tool + 1);
  const subtitles = [lines[1], tool, ""];
  let fallback: AreaLabel | null = null;
  for (const sub of subtitles)
   for (const avoid of [true, false]) {
    const ls: [string, string, string] = [lines[0], sub, third];
    const w = Math.max(ls[0].length * 0.72, ls[1].length * 0.56, third.length * 0.56) * f;
    const h2 = sub === "" ? 2.5 * f : tall;
    for (const [ux, uz] of tries) {
      const anchor = ux > 0.4 ? "start" : ux < -0.4 ? "end" : "middle";
      for (let out = 0; out <= 30; out += 2) {
        let x = cx + ux * (far + 1.5 + out),
          z = cz + uz * (far + 1.5 + out);
        const x0 = anchor === "start" ? x : anchor === "end" ? x - w : x - w / 2;
        const z0 = uz > 0.4 ? z : uz < -0.4 ? z - h2 : z - h2 / 2;
        let box: Box = { x0, x1: x0 + w, z0, z1: z0 + h2 };
        // keep the box inside the view
        const sx = box.x0 < -lim ? -lim - box.x0 : box.x1 > lim ? lim - box.x1 : 0;
        const sz = box.z0 < -lim ? -lim - box.z0 : box.z1 > lim ? lim - box.z1 : 0;
        box = { x0: box.x0 + sx, x1: box.x1 + sx, z0: box.z0 + sz, z1: box.z1 + sz };
        x += sx;
        z += sz;
        let clash = hit(box, trail) || box.x0 < -lim - 1e-9 || box.x1 > lim + 1e-9 || box.z0 < -lim - 1e-9 || box.z1 > lim + 1e-9;
        const nx = Math.min(Math.max(0, box.x0), box.x1),
          nz = Math.min(Math.max(0, box.z0), box.z1);
        if (Math.sqrt(nx * nx + nz * nz) <= world.wall + 1) clash = true;
        for (const o of placed) if (hit(box, o)) clash = true;
        for (const other of world.areas)
          for (let i = 0; i < other.layout.cells.length; i++) if (touchesCell(box, other, i)) clash = true;
        // a label keeps off the corridors where there is a place that does; otherwise corridors are what it may cover
        if (!clash && avoid && touchesCorridor(box, world)) continue;
        const label: AreaLabel = { x, z, anchor, box, lines: ls, clear: !clash };
        if (fallback === null) fallback = label;
        if (!clash) return label;
      }
    }
  }
  return fallback as AreaLabel;
}

function worldBody(world: World, size: number, uid: string, view = mapView(world)): string {
  const scale = (size * 0.47) / view,
    mid = size / 2;
  const px = (x: number): number => mid + x * scale;
  const pz = (z: number): number => mid + z * scale;
  const pt = (p: { x: number; z: number }): string => `${n(px(p.x))},${n(pz(p.z))}`;
  const font = fontFor(size);
  const hatch = `hatch-${uid}`;
  let out = `<defs>${hatchDef(hatch, Math.max(3, scale * 1.6))}`;
  out += `</defs><rect width="${n(size)}" height="${n(size)}" fill="${THICKET}"/>`;

  // the glade, the corridors, the clearings and ends, the waymarks
  out += `<circle cx="${n(mid)}" cy="${n(mid)}" r="${n(world.glade * scale)}" fill="${GLADE}"/>`;
  for (const t of world.trees)
    out += `<circle cx="${n(px(t.x))}" cy="${n(pz(t.z))}" r="${n(Math.max(0.9, t.r * scale))}" fill="#27472f"/>`;
  const wide = Math.max(2.2, 2 * world.half * scale);
  const line = (p: { line: { x: number; z: number }[] }): string => p.line.map(pt).join(" ");
  for (const p of world.paths) {
    out += `<polyline class="path" points="${line(p)}" fill="none" stroke="${THEME_COLOUR[p.theme]}" stroke-width="${n(wide)}" stroke-linecap="round" stroke-linejoin="round"/>`;
  }
  const centre: Record<PathKind, string> = {
    main: `stroke="#0b0f0d" stroke-width="${n(Math.max(0.8, wide * 0.2))}"`,
    braid: `stroke="#fff" stroke-opacity="0.9" stroke-width="${n(Math.max(0.8, wide * 0.2))}" stroke-dasharray="${n(wide * 0.9)} ${n(wide * 0.6)}"`,
    link: `stroke="#fff" stroke-opacity="0.9" stroke-width="${n(Math.max(1, wide * 0.24))}" stroke-dasharray="0.1 ${n(wide * 0.6)}" stroke-linecap="round"`,
    shortcut: `stroke="${SHORTCUT}" stroke-width="${n(Math.max(0.9, wide * 0.24))}" stroke-dasharray="${n(wide * 0.6)} ${n(wide * 0.4)}"`,
    spur: "",
    road: "",
  };
  for (const p of world.paths)
    if (centre[p.kind] !== "") out += `<polyline class="centre" points="${line(p)}" fill="none" ${centre[p.kind]} stroke-linejoin="round"/>`;
  for (const j of world.junctions) {
    if (j.r <= world.half) continue;
    const fill = j.kind === "clearing" ? "#a9c796" : j.kind === "end" ? "#6e8d62" : j.kind === "trailhead" ? "#fff" : JUNCTION;
    out += `<circle class="junction" cx="${n(px(j.at.x))}" cy="${n(pz(j.at.z))}" r="${n(Math.max(2, j.r * scale))}" fill="${fill}" fill-opacity="${j.kind === "fork" || j.kind === "cross" ? 0.55 : 0.9}" stroke="#000" stroke-width="1"/>`;
    if (j.kind === "cross")
      out += `<circle class="ring" cx="${n(px(j.at.x))}" cy="${n(pz(j.at.z))}" r="${n(Math.max(2, j.r * scale) + 3)}" fill="none" stroke="#fff" stroke-width="1.6"/>`;
  }
  for (const m of world.marks)
    out += `<circle class="mark" cx="${n(px(m.at.x))}" cy="${n(pz(m.at.z))}" r="${n(Math.max(1, scale * 0.55))}" fill="#f4f1e8" stroke="#000" stroke-width="0.6"/>`;

  // poles and cable: one thin line per run, from its church gate to its area's break
  world.poles.forEach((run, i) => {
    let pts = pt((world.gates[i] as (typeof world.gates)[number]).at);
    for (const p of run) pts += " " + pt(p);
    out += `<polyline points="${pts}" fill="none" stroke="#e9e1a8" stroke-opacity="0.8" stroke-width="1"/>`;
    for (const p of run) out += `<circle cx="${n(px(p.x))}" cy="${n(pz(p.z))}" r="${n(Math.max(1.6, scale * 0.5))}" fill="#e9e1a8"/>`;
  });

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
      out += `<polygon class="cell" points="${tint(i)}" fill="${ROLE_FILL[cell.role]}"/>`;
      if (barred) out += `<polygon class="hatch" points="${tint(i)}" fill="url(#${hatch})"/>`;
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
          // a gap with a coloured bar across the gateway the walk has: GATE_HALF either side of the edge's middle
          const colour = kind === "locked" ? LOCKED : kind === "shortcut" ? SHORTCUT : ENTRANCE;
          const f0 = 0.5 - GATE_HALF / area.cell,
            f1 = 0.5 + GATE_HALF / area.cell;
          const bx1 = x1 + (x2 - x1) * f0,
            by1 = y1 + (y2 - y1) * f0,
            bx2 = x1 + (x2 - x1) * f1,
            by2 = y1 + (y2 - y1) * f1;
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
  out += text(px(world.start.x), pz(world.start.z) - font * 0.9, font * 0.9, "trailhead", 'text-anchor="middle"');

  // area names, upright, beyond each area and growing away from it
  const placed: Box[] = [];
  world.areas.forEach((area) => {
    const l = areaLabel(world, area, size, placed, view);
    placed.push(l.box);
    const lx = px(l.x),
      top = pz(l.box.z0);
    const a = `text-anchor="${l.anchor}"`;
    out += text(lx, top + font * 1.0, font, l.lines[0], a + ' font-weight="bold"');
    if (l.lines[1] !== "") out += text(lx, top + font * 2.2, font * 0.8, l.lines[1], a);
    out += text(lx, top + font * (l.lines[1] !== "" ? 3.3 : 2.2), font * 0.8, l.lines[2], a);
  });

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
  let view = 0;
  for (const w of worlds) view = Math.max(view, mapView(w));
  const cols = Math.max(1, columns),
    rows = Math.floor((worlds.length + cols - 1) / cols);
  const width = cols * cell,
    font = 12;
  const lg = legend(10, 0, width - 20, font, Math.max(2, Math.min(7, cols + 2)));
  const height = rows * cell + lg.height + 12;
  let out = `<svg xmlns="http://www.w3.org/2000/svg" width="${n(width)}" height="${n(height)}" viewBox="0 0 ${n(width)} ${n(height)}">`;
  out += `<defs>${hatchDef("hatch-legend", 4)}</defs><rect width="${n(width)}" height="${n(height)}" fill="#0c1410"/>`;
  for (let i = 0; i < worlds.length; i++) {
    const col = i % cols,
      row = Math.floor(i / cols);
    const w = worlds[i] as World;
    out += `<svg x="${n(col * cell)}" y="${n(row * cell)}" width="${n(cell)}" height="${n(cell)}" viewBox="0 0 ${n(cell)} ${n(cell)}">${worldBody(w, cell, String(w.seed), view)}</svg>`;
    out += `<rect x="${n(col * cell)}" y="${n(row * cell)}" width="${n(cell)}" height="${n(cell)}" fill="none" stroke="#000" stroke-width="2"/>`;
  }
  out += `<g transform="translate(0 ${n(rows * cell + 6)})">${lg.svg}</g></svg>`;
  return out;
}
