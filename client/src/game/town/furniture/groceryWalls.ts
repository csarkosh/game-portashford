/**
 * What a grocery's walls carry besides its shelving (`sim/inside/designs/aisle.ts` places them on the wall that is free): the panelling to a metre (the mercantile's stained tongue-and-groove with a chair rail and a skirting, the market's scored hardboard in
 * the palette's paint with a thin rail and scuffs along its foot), the market's painted frieze of words under the ceiling, the mercantile's worn ghost sign, a mural of the bay or a chart of the coast, the working clutter of a store's walls (a security mirror,
 * a fan, conduit with a switch, an extinguisher, an EXIT sign, a thermostat, a calendar, a dispenser, a clipboard, a wall phone, coat hooks, a high shelf of slow stock, crossed oars with a life ring), hand-painted labels and arrows, and the wear (faded
 * rectangles, water stains, scuffs), and the market's gumball machine by the door. Every one is a few flat quads and thin boxes; the lettering is the sign font's runs (`textRuns`). A thing faces `f` into the room with its back at `-f` on the wall, `r` along it.
 * The `text` of a piece says which kind it is (`palette:words`, a fitting's name) and how far from the wall it reaches is `reachOf`.
 */
import type { Decor, Item } from "../../../sim/inside/design.js";
import { textPixels, textRuns } from "../signFont.js";
import { hash01, type Rgb } from "../meshBuilder.js";
import { panelOf, scale } from "./groceryGoods.js";
import type { Geo, Local } from "./kit.js";

const mix = (a: Rgb, b: Rgb, k: number): Rgb => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
const CREAM: Rgb = [1.55, 1.5, 1.35];
const WHITE: Rgb = [1.7, 1.7, 1.7];
const RED: Rgb = [1.7, 0.2, 0.18];
const DARK: Rgb = [0.12, 0.12, 0.13];

/** A flat rectangle standing `f` out from the wall, facing the room. */
function quad(L: Local, f: number, r0: number, r1: number, y0: number, y1: number, tint: Rgb, mat = "painted", glow?: number): void {
  L.poly([[f, r0, y0], [f, r1, y0], [f, r1, y1], [f, r0, y1]], [1, 0, 0], mat, glow === undefined ? { tint } : { tint, glow });
}
/** A flat convex polygon of (`r`, `y`) points `f` out from the wall. */
function flat(L: Local, f: number, pts: readonly (readonly [number, number])[], tint: Rgb, mat = "painted"): void {
  L.poly(pts.map((p): [number, number, number] => [f, p[0], p[1]]), [1, 0, 0], mat, { tint });
}
/** A flat ring-shaped polygon (a disc) of `sides` sides about (`r`, `y`). */
function ring(L: Local, f: number, r: number, y: number, rad: number, sides: number, tint: Rgb, mat = "painted"): void {
  flat(L, f, Array.from({ length: sides }, (_, i): [number, number] => [r + Math.cos((i / sides) * Math.PI * 2) * rad, y + Math.sin((i / sides) * Math.PI * 2) * rad]), tint, mat);
}
/** A bar of width `wid` between two points of the wall plane. */
function bar(L: Local, f: number, a: readonly [number, number], b: readonly [number, number], wid: number, tint: Rgb, mat = "painted"): void {
  const dr = b[0] - a[0];
  const dy = b[1] - a[1];
  const len = Math.hypot(dr, dy);
  const nr = (-dy / len) * (wid / 2);
  const ny = (dr / len) * (wid / 2);
  flat(L, f, [[a[0] + nr, a[1] + ny], [a[0] - nr, a[1] - ny], [b[0] - nr, b[1] - ny], [b[0] + nr, b[1] + ny]], tint, mat);
}

/** A text's lit pixels as quads (`letteringRects`) from `left` along the wall, its top at `top`, a pixel `px` metres. */
function lettering(L: Local, text: string, left: number, top: number, px: number, f: number, tint: Rgb): void {
  for (const q of letteringRects(text, left, top, px)) quad(L, f, q.r0, q.r1, q.y0, q.y1, tint);
}

const split = (dc: Decor): string[] => (dc.text ?? "").split(":");

/**
 * The panelling over the shell's own board (`dc.text` `character:palette`, character 0 the mercantile): the mercantile's boards with a thin joint every 0.14 m, a chair rail over them and a skirting moulding under; the market's hardboard panels with a joint
 * every 1.22 m and a score line across, a thin rail, and pale scuffs along the foot.
 */
function wallPanellingDraw(g: Geo, dc: Decor): void {
  const L = g.at(dc.s, dc.d, dc.face);
  const [ch, pal] = split(dc);
  const merc = ch === "0";
  const w = dc.w / 2;
  const key = dc.id * 13 + g.seed;
  if (merc) {
    const n = Math.max(1, Math.floor(dc.w / 0.2));
    for (let k = 1; k < n; k++) quad(L, 0.012, -w + (k * dc.w) / n - 0.004, -w + (k * dc.w) / n + 0.004, 0.13, 0.93, [0.3, 0.24, 0.2], "dark_wood");
    L.box(0, 0.05, -w, w, 0.94, 1.0, "dark_wood", { tint: [1.9, 1.5, 1.2] });
    L.box(0, 0.025, -w, w, 0.12, 0.2, "dark_wood", { tint: [1.1, 0.85, 0.7] });
    return;
  }
  const paint = panelOf(Number(pal ?? 0));
  const n = Math.max(1, Math.round(dc.w / 1.22));
  for (let k = 1; k < n; k++) quad(L, 0.012, -w + (k * dc.w) / n - 0.005, -w + (k * dc.w) / n + 0.005, 0.12, 0.95, scale(paint, 0.55));
  quad(L, 0.012, -w, w, 0.545, 0.555, scale(paint, 0.7));
  L.box(0, 0.035, -w, w, 0.95, 1.0, "painted", { tint: CREAM });
  // Scuffs along the foot: pale patches 0.15 m tall, a few to a stretch.
  const pale = mix(paint, [1.5, 1.5, 1.45], 0.55);
  for (let r = -w + 0.1 + 0.5 * hash01(key, 160), i = 0; r < w - 0.1; i++) {
    const len = Math.min(w - r, 0.2 + 0.6 * hash01(key + i, 161));
    quad(L, 0.014, r, r + len, 0.12, 0.27 - 0.04 * hash01(key + i, 162), pale);
    r += len + 0.4 + 1.0 * hash01(key + i, 163);
  }
}

/** The faded colours a frieze's words are painted in, a small set. */
const FADED: readonly Rgb[] = [[1.55, 0.95, 0.78], [1.6, 1.35, 0.7], [1.0, 1.4, 1.05], [0.95, 1.15, 1.5], [1.7, 1.62, 1.45]];

/** The market's painted frieze (`dc.text` `palette:WORD|WORD|…`): a band of the palette's colour faded, a thin cream line above and below, and the words in the sign font, a pixel 0.04 m, spread along it, each in one of five faded colours. */
function wallFriezeDraw(g: Geo, dc: Decor): void {
  const L = g.at(dc.s, dc.d, dc.face);
  const [pal, list] = split(dc);
  const words = (list ?? "").split("|").filter((x) => x.length > 0);
  const w = dc.w / 2;
  const y0 = dc.y - dc.h / 2;
  const y1 = dc.y + dc.h / 2;
  const key = dc.id * 7 + g.seed;
  quad(L, 0.012, -w, w, y0, y1, mix(scale(panelOf(Number(pal ?? 0)), 1.25), [1.4, 1.35, 1.2], 0.4));
  for (const y of [y0 + 0.02, y1 - 0.04]) quad(L, 0.016, -w, w, y, y + 0.02, CREAM);
  const px = 0.04;
  const total = words.reduce((a, x) => a + textPixels(x) * px, 0);
  const gap = (dc.w - total) / (words.length + 1);
  let at = -w + gap;
  words.forEach((word, i) => {
    lettering(L, word, at, dc.y + 3.5 * px, px, 0.02, FADED[Math.floor(hash01(key + i * 7, 150) * FADED.length) % FADED.length] as Rgb);
    at += textPixels(word) * px + gap;
  });
}

/** A rectangle of a text's lettering, in the wall's own metres: along the wall from `r0` to `r1`, from `y0` to `y1` up. */
export type LetterRect = { readonly r0: number; readonly r1: number; readonly y0: number; readonly y1: number };

/** The rectangles of a text's lit pixels from `left` along the wall, its top at `top`, a pixel `px` metres: its runs (`textRuns`), every pixel of every glyph in them. */
export function letteringRects(text: string, left: number, top: number, px: number): LetterRect[] {
  return textRuns(text).map((run) => ({ r0: left + run.c0 * px, r1: left + run.c1 * px, y0: top - run.r1 * px, y1: top - run.r0 * px }));
}

/** The lines a ghost sign (`dc.text` `palette:LINE|LINE|LINE`) draws: the shop's own name first, then what it says under it. */
export function ghostLines(text: string): string[] {
  return (text.split(":")[1] ?? "").split("|").filter((x) => x.length > 0);
}

/**
 * The mercantile's ghost sign: a faded board with a double border and two or three lines of big lettering. It is worn without ever changing what a letter is: the lettering is drawn whole, and the wear is
 * two or three soft-edged patches in which it is lower in contrast (the ink drawn nearer the board's colour, a step at a time out to a patch's edge), and a few pieces of the border left out.
 */
function ghostSignDraw(g: Geo, dc: Decor): void {
  const L = g.at(dc.s, dc.d, dc.face);
  const [pal] = split(dc);
  const lines = ghostLines(dc.text ?? "");
  const w = dc.w / 2;
  const h = dc.h / 2;
  const key = dc.id * 11 + g.seed;
  const bg = mix(scale(panelOf(Number(pal ?? 0)), 0.8), [0.78, 0.74, 0.62], 0.55);
  const edge = mix(bg, [1.5, 1.45, 1.3], 0.5);
  quad(L, 0.012, -w, w, dc.y - h, dc.y + h, bg);
  // The border: the thick ring in pieces of about 0.6 m, a seventh of them worn away; the thin ring whole.
  const piece = (a: number, t: number, along: "r" | "y", from: number, to: number, id: number): void => {
    const n = t < 0.02 ? 1 : Math.max(1, Math.round((to - from) / 0.6));
    for (let k = 0; k < n; k++) {
      if (n > 1 && hash01(key * 7 + id * 13 + k, 152) < 0.15) continue;
      const lo = from + ((to - from) * k) / n;
      const hi = from + ((to - from) * (k + 1)) / n;
      if (along === "r") quad(L, 0.016, lo, hi, a, a + t, edge);
      else quad(L, 0.016, a, a + t, lo, hi, edge);
    }
  };
  let id = 0;
  for (const [a, t] of [[0.04, 0.025], [0.09, 0.012]] as const) {
    piece(dc.y + h - a - t, t, "r", -w + a, w - a, id++);
    piece(dc.y - h + a, t, "r", -w + a, w - a, id++);
    piece(-w + a, t, "y", dc.y - h + a, dc.y + h - a, id++);
    piece(w - a - t, t, "y", dc.y - h + a, dc.y + h - a, id++);
  }
  // Each line as wide as the board lets it, the shop's own name the biggest.
  const room = 2 * w - 0.4;
  const caps = [0.07, 0.05, 0.04];
  const px = lines.map((l, i) => Math.min(caps[Math.min(i, 2)] as number, room / Math.max(1, textPixels(l))));
  const gapY = 0.08;
  let total = px.reduce((a, p) => a + 7 * p, 0) + gapY * Math.max(0, lines.length - 1);
  const k = Math.min(1, (2 * h - 0.3) / total);
  total *= k;
  let top = dc.y + total / 2;
  // The lettering reads from across the room: a good deal brighter than the board. The patches of wear: three at most, each a centre and a radius on the board, strongest at the centre, in three steps to its edge.
  const full = mix(bg, [1.5, 1.45, 1.3], 0.55);
  const patches = Array.from({ length: 2 + Math.floor(hash01(key, 153) * 2) }, (_, i) => ({ r: (hash01(key + i * 5, 154) - 0.5) * 2 * (w - 0.3), y: dc.y + (hash01(key + i * 5, 155) - 0.5) * (h * 1.2), rad: 0.25 + hash01(key + i * 5, 156) * 0.3 }));
  const wearAt = (r: number, y: number): number => {
    let best = 0;
    for (const p of patches) {
      const d = Math.hypot(r - p.r, y - p.y) / p.rad;
      if (d < 1) best = Math.max(best, d < 0.4 ? 0.5 : d < 0.7 ? 0.35 : 0.18);
    }
    return best;
  };
  lines.forEach((l, i) => {
    const p = (px[i] as number) * k;
    for (const q of letteringRects(l, -(textPixels(l) * p) / 2, top, p)) quad(L, 0.02, q.r0, q.r1, q.y0, q.y1, mix(full, bg, wearAt((q.r0 + q.r1) / 2, (q.y0 + q.y1) / 2)));
    top -= 7 * p + gapY * k;
  });
}

/** A painted frame of four strips round a picture of `w` by `h` metres. */
function frame(L: Local, w: number, h: number, y: number, thick: number, tint: Rgb): void {
  quad(L, 0.03, -w, w, y + h - thick, y + h, tint, "dark_wood");
  quad(L, 0.03, -w, w, y - h, y - h + thick, tint, "dark_wood");
  quad(L, 0.03, -w, -w + thick, y - h + thick, y + h - thick, tint, "dark_wood");
  quad(L, 0.03, w - thick, w, y - h + thick, y + h - thick, tint, "dark_wood");
}

/** A mural of the bay in a painted frame, flat coloured shapes: sky and sun, two ranges of hills, the water, a lighthouse on a rock, two boats. */
function bayMuralDraw(g: Geo, dc: Decor): void {
  const L = g.at(dc.s, dc.d, dc.face);
  const w = dc.w / 2 - 0.07;
  const h = dc.h / 2 - 0.07;
  const key = dc.id * 5 + g.seed;
  const y0 = dc.y - h;
  const y1 = dc.y + h;
  frame(L, dc.w / 2, dc.h / 2, dc.y, 0.07, [1.3, 0.95, 0.65]);
  quad(L, 0.032, -w, w, y0, y1, [0.9, 1.15, 1.45]);
  ring(L, 0.034, -w * 0.45, y1 - h * 0.35, h * 0.12, 12, [1.8, 1.6, 0.8]);
  const sea = y0 + (y1 - y0) * 0.38;
  // A range of hills as trapezoids between its crest's points (`r` as a fraction of the half width, height as a fraction of the picture's).
  const hill = (f: number, crest: readonly (readonly [number, number])[], tint: Rgb): void => {
    for (let i = 0; i + 1 < crest.length; i++) {
      const a = crest[i] as readonly [number, number];
      const b = crest[i + 1] as readonly [number, number];
      flat(L, f, [[w * a[0], sea], [w * b[0], sea], [w * b[0], y0 + (y1 - y0) * b[1]], [w * a[0], y0 + (y1 - y0) * a[1]]], tint);
    }
  };
  hill(0.036, [[-1, 0.55], [-0.6, 0.6], [-0.35, 0.6], [0.2, 0.74 + 0.05 * hash01(key, 170)], [1, 0.62]], [0.55, 0.65, 0.8]);
  hill(0.038, [[-1, 0.5 + 0.06 * hash01(key, 171)], [-0.4, 0.55], [0.2, 0.46], [1, 0.5]], [0.4, 0.62, 0.42]);
  quad(L, 0.04, -w, w, y0, sea, [0.3, 0.52, 0.85]);
  for (let k = 0; k < 3; k++) quad(L, 0.042, -w + 0.3 + k * 0.5, -w + 0.7 + k * 0.5, y0 + 0.07 + 0.09 * k, y0 + 0.09 + 0.09 * k, [0.7, 0.85, 1.2]);
  // The lighthouse on its rock at the right: a white tower with a red band, a lantern and a roof.
  const lx = w * 0.62;
  flat(L, 0.043, [[lx - 0.3, sea - 0.04], [lx + 0.3, sea - 0.04], [lx + 0.18, sea + 0.1], [lx - 0.18, sea + 0.1]], [0.4, 0.36, 0.34]);
  const tb = sea + 0.1;
  const tt = Math.min(y1 - 0.2, tb + h * 0.95);
  flat(L, 0.044, [[lx - 0.1, tb], [lx + 0.1, tb], [lx + 0.06, tt], [lx - 0.06, tt]], WHITE);
  flat(L, 0.045, [[lx - 0.083, tb + (tt - tb) * 0.4], [lx + 0.083, tb + (tt - tb) * 0.4], [lx + 0.074, tb + (tt - tb) * 0.62], [lx - 0.074, tb + (tt - tb) * 0.62]], RED);
  quad(L, 0.045, lx - 0.08, lx + 0.08, tt, tt + 0.07, [1.8, 1.7, 0.6]);
  flat(L, 0.045, [[lx - 0.1, tt + 0.07], [lx + 0.1, tt + 0.07], [lx, tt + 0.17]], RED);
  // Two boats: a hull and a sail each.
  for (const [bx, by, sc, sail] of [[-w * 0.45, y0 + (sea - y0) * 0.55, 1, WHITE], [w * 0.05, y0 + (sea - y0) * 0.28, 0.7, RED]] as const) {
    flat(L, 0.044, [[bx - 0.22 * sc, by + 0.07 * sc], [bx + 0.22 * sc, by + 0.07 * sc], [bx + 0.14 * sc, by], [bx - 0.14 * sc, by]], [0.2, 0.15, 0.12]);
    flat(L, 0.046, [[bx - 0.02 * sc, by + 0.08 * sc], [bx + 0.16 * sc, by + 0.08 * sc], [bx - 0.02 * sc, by + 0.4 * sc]], sail);
  }
}

/** A tide-and-chart map of the coast in a painted frame: a pale sheet, a faint grid, the land to the right of a coastline of a dozen bends with depth rings off it, a compass rose, and red pins. */
function tideChartDraw(g: Geo, dc: Decor): void {
  const L = g.at(dc.s, dc.d, dc.face);
  const w = dc.w / 2 - 0.07;
  const h = dc.h / 2 - 0.07;
  const key = dc.id * 3 + g.seed;
  frame(L, dc.w / 2, dc.h / 2, dc.y, 0.07, [1.0, 0.8, 0.6]);
  quad(L, 0.032, -w, w, dc.y - h, dc.y + h, [1.45, 1.4, 1.15], "paper");
  quad(L, 0.034, -w, w, dc.y - h, dc.y + h, [0.8, 1.1, 1.3]);
  for (let k = 1; k < 4; k++) {
    quad(L, 0.036, -w, w, dc.y - h + (2 * h * k) / 4 - 0.004, dc.y - h + (2 * h * k) / 4 + 0.004, [0.55, 0.75, 1.0]);
    quad(L, 0.036, -w + (2 * w * k) / 4 - 0.004, -w + (2 * w * k) / 4 + 0.004, dc.y - h, dc.y + h, [0.55, 0.75, 1.0]);
  }
  // The coastline from the top of the sheet to its foot.
  const n = 12;
  const pts: [number, number][] = Array.from({ length: n + 1 }, (_, i) => [w * (0.1 + 0.25 * Math.sin(i * 0.9 + key * 0.37) + 0.12 * hash01(key + i, 172)) + 0.2, dc.y + h - (2 * h * i) / n]);
  for (let i = 0; i < n; i++) {
    const a = pts[i] as [number, number];
    const b = pts[i + 1] as [number, number];
    flat(L, 0.038, [[a[0], a[1]], [w, a[1]], [w, b[1]], [b[0], b[1]]], [1.2, 1.0, 0.65]);
  }
  for (const [off, tint] of [[0.16, [0.45, 0.7, 1.0]]] as const) {
    for (let i = 0; i < n; i++) {
      const a = pts[i] as [number, number];
      const b = pts[i + 1] as [number, number];
      flat(L, 0.04, [[a[0] - off - 0.006, a[1]], [a[0] - off + 0.006, a[1]], [b[0] - off + 0.006, b[1]], [b[0] - off - 0.006, b[1]]], tint);
    }
  }
  for (let i = 0; i < n; i++) {
    const a = pts[i] as [number, number];
    const b = pts[i + 1] as [number, number];
    flat(L, 0.042, [[a[0] - 0.01, a[1]], [a[0] + 0.01, a[1]], [b[0] + 0.01, b[1]], [b[0] - 0.01, b[1]]], [0.3, 0.25, 0.2]);
  }
  // The compass rose at the sea's upper left: two long and two short points, an N over it.
  const cr = -w * 0.62;
  const cy = dc.y + h * 0.4;
  flat(L, 0.044, [[cr, cy + 0.2], [cr + 0.035, cy], [cr, cy - 0.2], [cr - 0.035, cy]], [0.15, 0.15, 0.2]);
  flat(L, 0.044, [[cr - 0.14, cy], [cr, cy + 0.035], [cr + 0.14, cy], [cr, cy - 0.035]], [0.15, 0.15, 0.2]);
  lettering(L, "N", cr - 3 * 0.012, cy + 0.34, 0.012, 0.046, [0.15, 0.15, 0.2]);
  for (let k = 0; k < 3; k++) {
    const p = pts[2 + k * 3] as [number, number];
    quad(L, 0.046, p[0] + 0.12, p[0] + 0.17, p[1] - 0.05, p[1], RED);
  }
}

/** How far from the wall each variant of a `wall_fitting` reaches, metres. */
const FITTING_REACH: Readonly<Record<string, number>> = { mirror: 0.075, fan: 0.41, conduit: 0.07, extinguisher: 0.118, exit: 0.075, thermostat: 0.04, calendar: 0.025, dispenser: 0.115, clipboard: 0.035, phone: 0.115, hooks: 0.12, oars: 0.065, shelf: 0.3 };

/**
 * How far a decoration of a wall kind this file draws reaches from the wall, metres (a test holds the drawing to it, and the density rule to it: nothing hung lower than 2.0 m reaches more than 0.12 m).
 */
export function reachOf(dc: Decor): number {
  switch (dc.kind) {
    case "wall_panelling": return 0.05;
    case "wall_frieze": case "ghost_sign": return 0.025;
    case "bay_mural": case "tide_chart": return 0.06;
    case "wall_label": return 0.025;
    case "wall_wear": return 0.035;
    case "wall_fitting": return FITTING_REACH[split(dc)[0] ?? ""] ?? 0.12;
    default: return 0.05;
  }
}

/** The security mirror: a dark rim, a convex face in three bright rings. */
function mirror(L: Local, dc: Decor): void {
  const rad = dc.w / 2;
  L.disc(0, dc.y, rad, 0, 0.04, 14, "painted", { tint: [0.4, 0.4, 0.42] });
  ring(L, 0.05, 0, dc.y, rad * 0.9, 14, [1.0, 1.15, 1.3]);
  ring(L, 0.058, 0, dc.y, rad * 0.68, 14, [1.2, 1.4, 1.6]);
  ring(L, 0.066, 0, dc.y, rad * 0.4, 12, [1.5, 1.7, 1.9]);
  quad(L, 0.068, -rad * 0.3, -rad * 0.1, dc.y + rad * 0.15, dc.y + rad * 0.3, [2.2, 2.2, 2.3]);
}

/** The oscillating fan on its bracket: a plate, a motor on an arm, and a round guard with the blades behind it. */
function fan(L: Local, dc: Decor): void {
  const y = dc.y;
  L.box(0, 0.02, -0.06, 0.06, y - 0.09, y + 0.09, "painted", { tint: [0.5, 0.5, 0.55] });
  L.box(0.02, 0.3, -0.04, 0.04, y - 0.04, y + 0.04, "painted", { tint: [0.4, 0.4, 0.42] });
  L.disc(0, y, 0.22, 0.3, 0.4, 12, "painted", { tint: [1.25, 1.22, 1.1] });
  bar(L, 0.402, [-0.18, y], [0.18, y], 0.05, [0.3, 0.3, 0.32], "painted");
  bar(L, 0.402, [0, y - 0.18], [0, y + 0.18], 0.05, [0.3, 0.3, 0.32], "painted");
  ring(L, 0.405, 0, y, 0.03, 6, [0.9, 0.88, 0.8], "painted");
}

/** Exposed conduit down the wall from the ceiling, clamped, a junction box on it and a light switch at its foot. */
function conduit(L: Local, dc: Decor): void {
  const top = dc.y + dc.h / 2;
  const bottom = dc.y - dc.h / 2;
  L.box(0.012, 0.04, -0.015, 0.015, bottom + 0.12, top, "painted", { tint: [0.95, 0.95, 1.0] });
  for (let y = bottom + 0.9; y < top - 0.05; y += 0.8) L.box(0.005, 0.045, -0.03, 0.03, y, y + 0.03, "painted", { tint: [0.6, 0.6, 0.62] });
  const jb = bottom + 0.55;
  L.box(0, 0.06, -0.07, 0.07, jb, jb + 0.12, "painted", { tint: [0.65, 0.66, 0.7] });
  for (const [r, y] of [[-0.05, jb + 0.02], [0.05, jb + 0.02], [-0.05, jb + 0.1], [0.05, jb + 0.1]] as const) quad(L, 0.062, r - 0.006, r + 0.006, y - 0.006, y + 0.006, DARK);
  L.box(0, 0.014, -0.045, 0.045, bottom, bottom + 0.12, "painted", { tint: WHITE });
  L.box(0.014, 0.03, -0.007, 0.007, bottom + 0.05, bottom + 0.085, "painted", { tint: [1.2, 1.2, 1.2] });
}

/** The extinguisher on its bracket with a small red sign over it. */
function extinguisher(L: Local, dc: Decor): void {
  const y0 = dc.y - dc.h / 2;
  L.box(0, 0.012, -0.05, 0.05, y0 + 0.1, y0 + 0.4, "painted", { tint: [0.3, 0.3, 0.32] });
  L.frustum(0.06, 0, y0 + 0.03, y0 + 0.4, 0.05, 0.05, 6, "painted", { tint: RED });
  L.frustum(0.06, 0, y0 + 0.4, y0 + 0.46, 0.02, 0.02, 6, "painted", { tint: [0.3, 0.3, 0.32] });
  L.box(0.05, 0.1, -0.03, 0.03, y0 + 0.46, y0 + 0.49, "painted", { tint: [0.3, 0.3, 0.32] });
  quad(L, 0.012, -0.11, 0.11, y0 + 0.62, y0 + 0.86, RED);
  flat(L, 0.016, [[-0.05, y0 + 0.66], [0.05, y0 + 0.66], [0, y0 + 0.82]], WHITE);
}

/** The EXIT sign over the door, lit green (`exit:g`) or red (`exit:r`). */
function exitSign(L: Local, dc: Decor, green: boolean): void {
  L.box(0, 0.06, -0.23, 0.23, dc.y - 0.1, dc.y + 0.1, "painted", { tint: [0.25, 0.25, 0.27] }, true, true);
  quad(L, 0.062, -0.21, 0.21, dc.y - 0.08, dc.y + 0.08, green ? [0.2, 1.9, 0.5] : [2.0, 0.2, 0.15], "painted", 0.8);
  const px = 0.0125;
  lettering(L, "EXIT", -(textPixels("EXIT") * px) / 2, dc.y + 3.5 * px, px, 0.064, [2.2, 2.2, 2.2]);
}

function thermostat(L: Local, dc: Decor): void {
  L.box(0, 0.03, -0.06, 0.06, dc.y - 0.06, dc.y + 0.06, "painted", { tint: CREAM });
  quad(L, 0.031, -0.035, 0.035, dc.y + 0.005, dc.y + 0.04, [0.1, 0.16, 0.12]);
  ring(L, 0.032, 0, dc.y - 0.025, 0.018, 8, [0.55, 0.55, 0.58]);
}

/** A wall calendar: a picture of the harbour over a month's grid. */
function calendar(L: Local, dc: Decor): void {
  const w = dc.w / 2;
  const y0 = dc.y - dc.h / 2;
  const y1 = dc.y + dc.h / 2;
  quad(L, 0.01, -w, w, y0, y1, [1.45, 1.4, 1.25], "paper");
  const pic = y1 - 0.02 - dc.h * 0.4;
  quad(L, 0.013, -w + 0.02, w - 0.02, pic, y1 - 0.02, [0.8, 1.1, 1.5]);
  quad(L, 0.015, -w + 0.02, w - 0.02, pic, pic + dc.h * 0.14, [0.3, 0.55, 0.85]);
  flat(L, 0.015, [[-w + 0.02, pic + dc.h * 0.14], [w - 0.02, pic + dc.h * 0.14], [w - 0.02, pic + dc.h * 0.2], [0, pic + dc.h * 0.3], [-w + 0.02, pic + dc.h * 0.2]], [0.4, 0.62, 0.42]);
  quad(L, 0.013, -w + 0.02, w - 0.02, pic - 0.05, pic - 0.01, RED);
  const g0 = y0 + 0.03;
  const g1 = pic - 0.07;
  for (let k = 0; k <= 4; k++) quad(L, 0.012, -w + 0.02, w - 0.02, g0 + ((g1 - g0) * k) / 4 - 0.002, g0 + ((g1 - g0) * k) / 4 + 0.002, [0.35, 0.33, 0.3]);
  for (let k = 0; k <= 5; k++) quad(L, 0.012, -w + 0.02 + ((2 * w - 0.04) * k) / 5 - 0.002, -w + 0.02 + ((2 * w - 0.04) * k) / 5 + 0.002, g0, g1, [0.35, 0.33, 0.3]);
  quad(L, 0.012, -0.01, 0.01, y1 - 0.012, y1 - 0.004, DARK);
}

/** A towel and twine dispenser: a cream box with a slot, a spool of twine on top. */
function dispenser(L: Local, dc: Decor): void {
  L.box(0, 0.1, -0.14, 0.14, dc.y - 0.14, dc.y + 0.1, "painted", { tint: CREAM });
  quad(L, 0.101, -0.1, 0.1, dc.y - 0.1, dc.y - 0.07, DARK);
  quad(L, 0.101, -0.06, 0.06, dc.y - 0.03, dc.y + 0.05, [1.3, 1.3, 1.25], "paper");
  L.frustum(0.055, 0, dc.y + 0.1, dc.y + 0.14, 0.045, 0.04, 8, "paper", { tint: [1.3, 1.1, 0.8] });
}

/** A clipboard on a nail: a board, a sheet with lines of writing, a steel clip. */
function clipboard(L: Local, dc: Decor): void {
  const w = dc.w / 2;
  const y0 = dc.y - dc.h / 2;
  const y1 = dc.y + dc.h / 2;
  quad(L, 0.012, -w, w, y0, y1, [1.2, 0.95, 0.7], "dark_wood");
  quad(L, 0.016, -w + 0.015, w - 0.015, y0 + 0.02, y1 - 0.06, [1.6, 1.6, 1.5], "paper");
  for (let k = 0; k < 6; k++) quad(L, 0.018, -w + 0.04, w - 0.04 - 0.02 * (k % 3), y1 - 0.1 - k * 0.035, y1 - 0.095 - k * 0.035, [0.2, 0.2, 0.25]);
  L.box(0.012, 0.03, -0.04, 0.04, y1 - 0.07, y1 - 0.02, "painted", { tint: [0.9, 0.9, 0.95] });
}

/** A wall phone of the pay-phone days: a black body with a dial, the handset on its hook and a curled cord down. */
function phone(L: Local, dc: Decor): void {
  const y = dc.y + 0.1;
  L.box(0, 0.09, -0.07, 0.07, y - 0.15, y + 0.12, "painted", { tint: [0.14, 0.12, 0.11] });
  L.disc(0.01, y + 0.01, 0.045, 0.09, 0.095, 10, "painted", { tint: CREAM });
  L.box(0.05, 0.1, -0.105, -0.075, y - 0.14, y + 0.14, "painted", { tint: [0.1, 0.09, 0.09] });
  for (let k = 0; k < 5; k++) quad(L, 0.02, -0.105, -0.075, y - 0.16 - k * 0.03, y - 0.15 - k * 0.03, [0.1, 0.09, 0.09]);
}

/** Coat hooks on a board with a yellow slicker on one and a dark hat on another. */
function hooks(L: Local, dc: Decor): void {
  const top = dc.y + dc.h / 2;
  L.box(0, 0.02, -0.4, 0.4, top - 0.1, top, "dark_wood", { tint: [1.4, 1.1, 0.9] });
  for (const r of [-0.1, 0.3]) L.box(0.02, 0.07, r - 0.012, r + 0.012, top - 0.07, top - 0.045, "painted", { tint: [0.7, 0.7, 0.72] });
  L.box(0.02, 0.075, -0.2, 0.0, top - 0.9, top - 0.12, "painted", { tint: [1.9, 1.6, 0.25] });
  L.box(0.02, 0.07, -0.23, -0.2, top - 0.72, top - 0.14, "painted", { tint: [1.7, 1.45, 0.22] });
  L.box(0.02, 0.1, -0.17, -0.03, top - 0.2, top - 0.1, "painted", { tint: [1.7, 1.45, 0.22] });
  L.box(0.04, 0.115, 0.22, 0.38, top - 0.22, top - 0.16, "painted", { tint: [0.25, 0.24, 0.22] });
}

/** Two oars crossed over a life ring. */
function oars(L: Local, dc: Decor): void {
  const y = dc.y;
  for (const [a, b] of [[[-0.7, y - 0.42], [0.7, y + 0.42]], [[-0.7, y + 0.42], [0.7, y - 0.42]]] as const) {
    bar(L, 0.03, a, b, 0.035, [1.9, 1.5, 1.0], "oak");
    const t = 0.78;
    bar(L, 0.034, [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], b, 0.16, [1.7, 1.3, 0.85], "oak");
  }
  const n = 12;
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * Math.PI * 2;
    const a1 = ((i + 1) / n) * Math.PI * 2;
    flat(L, 0.05, [[Math.cos(a0) * 0.27, y + Math.sin(a0) * 0.27], [Math.cos(a1) * 0.27, y + Math.sin(a1) * 0.27], [Math.cos(a1) * 0.14, y + Math.sin(a1) * 0.14], [Math.cos(a0) * 0.14, y + Math.sin(a0) * 0.14]], i % 3 === 0 ? WHITE : RED);
  }
}

/** A single high shelf on brackets, with slow stock on it: oil lamps, thermoses, coolers and pails. */
function shelf(L: Local, dc: Decor, key: number): void {
  const w = dc.w / 2;
  const y0 = dc.y - dc.h / 2;
  L.box(0, 0.28, -w, w, y0 + 0.07, y0 + 0.1, "dark_wood", { tint: [1.3, 1.0, 0.8] });
  for (let r = -w + 0.3; r <= w - 0.2; r += 1.2) {
    L.box(0, 0.02, r - 0.012, r + 0.012, y0, y0 + 0.07, "painted", { tint: [0.5, 0.5, 0.52] });
    L.poly([[0, r, y0 + 0.03], [0.24, r, y0 + 0.07], [0, r, y0 + 0.28]], [0, 1, 0], "painted", { tint: [0.5, 0.5, 0.52] });
  }
  const top = y0 + 0.1;
  for (let r = -w + 0.2, i = 0; r < w - 0.2; i++) {
    const t = Math.floor(hash01(key + i * 3, 173) * 4);
    if (t === 0) {
      L.frustum(0.12, r, top, top + 0.1, 0.07, 0.05, 6, "painted", { tint: [1.5, 1.3, 0.4] });
      L.frustum(0.12, r, top + 0.1, top + 0.3, 0.045, 0.04, 6, "painted", { tint: [1.4, 1.6, 1.7] });
      r += 0.4;
    } else if (t === 1) {
      L.frustum(0.12, r, top, top + 0.34, 0.06, 0.06, 6, "painted", { tint: hash01(key + i, 174) < 0.5 ? [0.8, 0.8, 0.85] : [1.6, 0.25, 0.2] });
      r += 0.3;
    } else if (t === 2) {
      L.box(0.03, 0.22, r - 0.16, r + 0.16, top, top + 0.26, "painted", { tint: [1.7, 0.25, 0.2] });
      L.box(0.03, 0.22, r - 0.16, r + 0.16, top + 0.17, top + 0.26, "painted", { tint: WHITE });
      r += 0.55;
    } else {
      L.frustum(0.12, r, top, top + 0.22, 0.09, 0.11, 8, "painted", { tint: [1.0, 1.05, 1.1] });
      r += 0.42;
    }
  }
}

/** The fittings of a store's wall, by the first word of `dc.text`. */
function wallFittingDraw(g: Geo, dc: Decor): void {
  const L = g.at(dc.s, dc.d, dc.face);
  const [name, arg] = split(dc);
  switch (name) {
    case "mirror": mirror(L, dc); break;
    case "fan": fan(L, dc); break;
    case "conduit": conduit(L, dc); break;
    case "extinguisher": extinguisher(L, dc); break;
    case "exit": exitSign(L, dc, arg === "g"); break;
    case "thermostat": thermostat(L, dc); break;
    case "calendar": calendar(L, dc); break;
    case "dispenser": dispenser(L, dc); break;
    case "clipboard": clipboard(L, dc); break;
    case "phone": phone(L, dc); break;
    case "hooks": hooks(L, dc); break;
    case "oars": oars(L, dc); break;
    case "shelf": shelf(L, dc, dc.id * 7 + g.seed); break;
    default: break;
  }
}

/** A hand-painted label (`dc.text` the words, a `<` or `>` after them for an arrow that way along the wall): dark letters in the sign font, a pixel 0.02 m, and the arrow's shaft and head. */
function wallLabelDraw(g: Geo, dc: Decor): void {
  const L = g.at(dc.s, dc.d, dc.face);
  const raw = dc.text ?? "";
  const arrow = raw.endsWith("<") ? -1 : raw.endsWith(">") ? 1 : 0;
  const word = arrow === 0 ? raw : raw.slice(0, -1);
  const px = 0.02;
  const ink: Rgb = hash01(dc.id * 3 + g.seed, 175) < 0.5 ? [0.2, 0.18, 0.18] : [0.7, 0.14, 0.1];
  const tw = textPixels(word) * px;
  const room = arrow === 0 ? 0 : 0.35;
  const left = -dc.w / 2 + (dc.w - tw - room) / 2 + (arrow < 0 ? room : 0);
  lettering(L, word, left, dc.y + 3.5 * px, px, 0.012, ink);
  if (arrow !== 0) {
    const x0 = arrow > 0 ? left + tw + 0.08 : left - 0.08;
    const x1 = x0 + arrow * 0.27;
    quad(L, 0.012, Math.min(x0, x1 - arrow * 0.08), Math.max(x0, x1 - arrow * 0.08), dc.y - 0.012, dc.y + 0.012, ink);
    flat(L, 0.012, [[x1 - arrow * 0.1, dc.y - 0.05], [x1, dc.y], [x1 - arrow * 0.1, dc.y + 0.05]], ink);
  }
}

/** Wear on the wall (`dc.text` `sun`, `stain` or `scuff`): a pale rectangle where an old sign hung with a nail hole at each top corner; a brownish water stain in two shades running down from the ceiling; streaks of scuffing at trolley height. */
function wallWearDraw(g: Geo, dc: Decor): void {
  const L = g.at(dc.s, dc.d, dc.face);
  const w = dc.w / 2;
  const key = dc.id * 9 + g.seed;
  const y0 = dc.y - dc.h / 2;
  const y1 = dc.y + dc.h / 2;
  const name = split(dc)[0];
  if (name === "sun") {
    quad(L, 0.01, -w, w, y0, y1, [1.4, 1.37, 1.25]);
    for (const r of [-w + 0.06, w - 0.06]) quad(L, 0.012, r - 0.008, r + 0.008, y1 - 0.06, y1 - 0.044, [0.5, 0.45, 0.4]);
  } else if (name === "stain") {
    flat(L, 0.026, [[-w, y1], [w, y1], [w * 0.8, y1 - dc.h * 0.55], [w * 0.1, y1 - dc.h * 0.85], [-w * 0.5, y1 - dc.h * 0.5]], [1.0, 0.8, 0.55]);
    flat(L, 0.03, [[-w * 0.6, y1], [w * 0.55, y1], [w * 0.3, y1 - dc.h * 0.4], [-w * 0.2, y1 - dc.h * 0.55]], [0.8, 0.6, 0.4]);
  } else {
    for (let k = 0; k < 6; k++) {
      const r = -w + (dc.w - 0.3) * hash01(key + k, 176);
      const len = 0.15 + 0.3 * hash01(key + k, 177);
      const y = y0 + 0.02 + (dc.h - 0.04) * hash01(key + k, 178);
      quad(L, 0.03, r, Math.min(w, r + len), y, y + 0.02, [0.5, 0.47, 0.45]);
    }
  }
}

/** The market's gumball and toy-capsule machine by the door: a steel base, a red body with a coin slot and a chute, and a glass globe over it with gumballs showing. */
function gumballMachineDraw(g: Geo, it: Item): void {
  const L = g.at(it.s, it.d, it.face);
  L.box(-0.17, 0.17, -0.17, 0.17, 0, 0.04, "painted", { tint: [0.4, 0.4, 0.42] });
  L.frustum(0, 0, 0.04, 0.72, 0.13, 0.11, 6, "painted", { tint: RED });
  L.box(0.1, 0.15, -0.035, 0.035, 0.42, 0.52, "painted", { tint: [0.7, 0.7, 0.74] });
  L.box(0.09, 0.16, -0.05, 0.05, 0.2, 0.3, "painted", { tint: [0.15, 0.15, 0.17] });
  L.frustum(0, 0, 0.72, 0.76, 0.16, 0.16, 6, "painted", { tint: [0.4, 0.4, 0.42] });
  L.frustum(0, 0, 0.76, 1.16, 0.17, 0.17, 6, "painted", { tint: [1.45, 1.6, 1.7] }, false, true);
  const cols: Rgb[] = [[1.8, 0.2, 0.2], [0.2, 1.4, 0.3], [1.8, 1.5, 0.2], [0.3, 0.5, 1.8], [1.7, 0.5, 1.2], [1.8, 0.8, 0.2]];
  for (let k = 0; k < 6; k++) {
    const r = -0.08 + 0.08 * (k % 3);
    const y = 0.88 + 0.12 * Math.floor(k / 3);
    quad(L, 0.16, r - 0.035, r + 0.035, y, y + 0.09, cols[(k + it.id) % cols.length] as Rgb);
  }
  L.frustum(0, 0, 1.16, 1.2, 0.1, 0.05, 6, "painted", { tint: [0.4, 0.4, 0.42] });
}

/** A wall piece is laid with no backs: its back lies on the wall and is never seen (the faces are stood off as any other, and a piece costs half the vertices). */
function flatOn<T>(draw: (g: Geo, x: T) => void): (g: Geo, x: T) => void {
  return (g, x) => g.out.solid(() => draw(g, x));
}
export const wallPanelling: (g: Geo, x: Decor) => void = flatOn(wallPanellingDraw);
export const wallFrieze: (g: Geo, x: Decor) => void = flatOn(wallFriezeDraw);
export const ghostSign: (g: Geo, x: Decor) => void = flatOn(ghostSignDraw);
export const bayMural: (g: Geo, x: Decor) => void = flatOn(bayMuralDraw);
export const tideChart: (g: Geo, x: Decor) => void = flatOn(tideChartDraw);
export const wallFitting: (g: Geo, x: Decor) => void = flatOn(wallFittingDraw);
export const wallLabel: (g: Geo, x: Decor) => void = flatOn(wallLabelDraw);
export const wallWear: (g: Geo, x: Decor) => void = flatOn(wallWearDraw);
export const gumballMachine: (g: Geo, x: Item) => void = flatOn(gumballMachineDraw);
