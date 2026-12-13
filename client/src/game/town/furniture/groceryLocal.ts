/**
 * The local things of a small-town grocery on the Washington coast, each cheap: by the door a stack of firewood bundles, an ice chest and a coffee pot on a small table; in the coastal corner a bait fridge, a tackle
 * pegboard, rods in a barrel, a rack of rain slickers, a row of rubber boots, and crab rings and buoys on the wall; the market's white chest freezer; the mercantile's old tin signs, buoys and flag hung from the ceiling; the front window's
 * butcher paper; and a framed old photograph. The floor-standing ones have a footprint (`sim/inside/kinds.ts`), the hung ones none. A thing faces `f` into the room with its back at `-f` against the wall.
 */
import type { Decor, Item } from "../../../sim/inside/design.js";
import { textPixels, textRuns } from "../signFont.js";
import { hash01, type Rgb } from "../meshBuilder.js";
import { CREAM, GREY, LID, WHITE, panelOf, scale } from "./groceryGoods.js";
import type { Geo } from "./kit.js";

const WOODY: Rgb = [2.2, 1.7, 1.2];
const BLUE: Rgb = [0.25, 0.5, 1.7];

/** Firewood: a stack of bundles in a plastic wrap, two layers of three (0.5 by 0.8 m, 0.6 m high). */
export function firewoodStack(g: Geo, it: Item): void {
  const L = g.at(it.s, it.d, it.face);
  for (let z = 0; z < 2; z++) for (let j = 0; j < 3; j++) {
    const r = -0.27 + j * 0.27;
    L.box(-0.25, 0.25, r - 0.12, r + 0.12, z * 0.28, z * 0.28 + 0.27, "painted", { tint: [1.5, 1.2, 0.8] });
    L.poly([[0.251, r - 0.1, z * 0.28 + 0.05], [0.251, r + 0.1, z * 0.28 + 0.05], [0.251, r + 0.1, z * 0.28 + 0.22], [0.251, r - 0.1, z * 0.28 + 0.22]], [1, 0, 0], "dark_wood", { tint: [2.4, 1.9, 1.4] });
  }
}

/** An ice chest: a white box with a blue lid and a handle (0.5 by 0.8 m, 0.5 m high). */
export function iceChest(g: Geo, it: Item): void {
  const L = g.at(it.s, it.d, it.face);
  L.box(-0.25, 0.25, -0.4, 0.4, 0, 0.38, "painted", { tint: WHITE });
  L.box(-0.27, 0.27, -0.42, 0.42, 0.38, 0.46, "painted", { tint: BLUE });
  L.box(0.27, 0.3, -0.12, 0.12, 0.4, 0.43, "painted", { tint: GREY });
}

/** A coffee pot on a small table with paper cups: a round table 0.6 m across at 0.8 m, a pot with a glowing amber window and a stack of cups. */
export function coffeeTable(g: Geo, it: Item): void {
  const L = g.at(it.s, it.d, it.face);
  L.frustum(0, 0, 0, 0.78, 0.04, 0.04, 5, "painted", { tint: GREY });
  L.frustum(0, 0, 0.78, 0.8, 0.3, 0.3, 8, "dark_wood", { tint: WOODY });
  L.frustum(0.05, -0.08, 0.8, 0.98, 0.07, 0.07, 6, "painted", { tint: [0.3, 0.3, 0.33] });
  L.poly([[0.123, -0.12, 0.84], [0.123, -0.04, 0.84], [0.123, -0.04, 0.95], [0.123, -0.12, 0.95]], [1, 0, 0], "paper", { glow: 1.2, tint: [1.3, 0.8, 0.35] });
  for (let k = 0; k < 3; k++) L.frustum(0.05, 0.14, 0.8 + k * 0.04, 0.88 + k * 0.04, 0.035, 0.04, 6, "painted", { tint: WHITE });
}

/** A small old white fridge for bait, with a hand-lettered card on the door (0.6 by 0.6 m, 1.0 m high). */
export function baitFridge(g: Geo, it: Item): void {
  const L = g.at(it.s, it.d, it.face);
  L.box(-0.3, 0.3, -0.3, 0.3, 0, 1.0, "painted", { tint: [1.5, 1.48, 1.35] });
  L.poly([[0.301, -0.22, 0.55], [0.301, 0.22, 0.55], [0.301, 0.22, 0.65], [0.301, -0.22, 0.65]], [1, 0, 0], "painted", { tint: [1.0, 1.0, 0.9] });
  for (const r of [-0.18, -0.02, 0.1]) L.poly([[0.302, r, 0.57], [0.302, r + 0.07, 0.57], [0.302, r + 0.07, 0.63], [0.302, r, 0.63]], [1, 0, 0], "painted", { tint: [0.25, 0.25, 0.28] });
  L.box(0.3, 0.32, 0.24, 0.27, 0.5, 0.8, "painted", { tint: GREY });
}

/** Rods in a barrel: a barrel of staves 0.5 m across and 0.6 m high, three rods leaning out of it to 1.4 m. */
export function rodBarrel(g: Geo, it: Item): void {
  const L = g.at(it.s, it.d, it.face);
  L.frustum(0, 0, 0, 0.6, 0.23, 0.2, 8, "dark_wood", { tint: WOODY }, true, true);
  for (let k = 0; k < 3; k++) g.tube(L.p(0, -0.08 + k * 0.08, 0.5), L.p(-0.12 - k * 0.04, -0.2 + k * 0.2, 1.4), 0.01, 4, "painted", { tint: [0.3, 0.3, 0.3] });
}

/** A rack of rain slickers: a rail on two posts at 1.7 m with yellow and green coats hung from it (0.5 by 1.2 m). */
export function slickerRack(g: Geo, it: Item): void {
  const L = g.at(it.s, it.d, it.face);
  for (const r of [-0.58, 0.58]) L.box(-0.03, 0.03, r - 0.02, r + 0.02, 0, 1.8, "dark_wood", { tint: WOODY });
  L.box(-0.03, 0.03, -0.6, 0.6, 1.76, 1.8, "dark_wood", { tint: WOODY });
  for (let k = 0; k < 5; k++) {
    const r = -0.48 + k * 0.24;
    const col: Rgb = k % 2 === 0 ? [1.9, 1.6, 0.2] : [0.5, 1.2, 0.3];
    L.poly([[0.1, r - 0.11, 0.95], [0.1, r + 0.11, 0.95], [0.1, r + 0.1, 1.72], [0.1, r - 0.1, 1.72]], [1, 0, 0], "painted", { tint: col });
    L.poly([[0.1, r + 0.11, 0.95], [0.1, r - 0.11, 0.95], [-0.12, r - 0.1, 0.95], [-0.12, r + 0.1, 0.95]], [0, 0, 1], "painted", { tint: scale(col, 0.7) });
  }
}

/** A row of rubber boots on the floor: six boots, a pair brown, green and black (0.3 by 1.2 m, 0.35 m high). */
export function bootRow(g: Geo, it: Item): void {
  const L = g.at(it.s, it.d, it.face);
  const cols: Rgb[] = [[0.5, 0.35, 0.2], [0.25, 0.7, 0.3], [0.2, 0.2, 0.22]];
  for (let k = 0; k < 6; k++) {
    const r = -0.52 + k * 0.21;
    const c = cols[Math.floor(k / 2)] as Rgb;
    L.box(-0.1, 0.1, r - 0.06, r + 0.06, 0, 0.12, "painted", { tint: c });
    L.box(-0.07, 0.04, r - 0.06, r + 0.06, 0.12, 0.35, "painted", { tint: c });
  }
}

/** A chest freezer with a sliding lid: a low white box, a paler lid with a dark frost line along its edge (0.8 by 1.2 m, 0.9 m high). */
export function chestFreezer(g: Geo, it: Item): void {
  const L = g.at(it.s, it.d, it.face);
  L.box(-0.4, 0.4, -0.6, 0.6, 0, 0.84, "painted", { tint: [1.45, 1.45, 1.4] });
  L.box(-0.38, 0.38, -0.58, 0.58, 0.84, 0.9, "painted", { tint: [1.6, 1.65, 1.65] });
  L.poly([[0.38, -0.55, 0.845], [0.38, 0.55, 0.845], [0.38, 0.55, 0.875], [0.38, -0.55, 0.875]], [1, 0, 0], "painted", { tint: [0.45, 0.5, 0.55] });
  L.poly([[-0.34, 0.0, 0.901], [0.34, 0.0, 0.901], [0.34, 0.012, 0.901], [-0.34, 0.012, 0.901]], [0, 0, 1], "painted", { tint: [0.4, 0.45, 0.5] });
}

/** A tackle pegboard on a wall: a board 1.0 by 0.9 m with rows of hooks, small packets in colours and a few lures (hung; `y` 1.5 m the middle). */
export function tackleBoard(g: Geo, it: Decor): void {
  const L = g.at(it.s, it.d, it.face);
  const dy = it.y - 1.5;
  L.box(0, 0.03, -0.5, 0.5, 1.05 + dy, 1.95 + dy, "painted", { tint: [1.2, 1.1, 0.8] });
  for (let row = 0; row < 4; row++) for (let j = 0; j < 6; j++) {
    const at = it.id * 11 + row * 7 + j;
    if (hash01(at, 131) < 0.2) continue;
    const r = -0.42 + j * 0.17;
    const y = 1.12 + row * 0.2 + dy;
    if (hash01(at, 132) < 0.7) L.poly([[0.034, r, y], [0.034, r + 0.09, y], [0.034, r + 0.09, y + 0.13], [0.034, r, y + 0.13]], [1, 0, 0], "painted", { tint: hash01(at, 133) < 0.5 ? [1.7, 0.4, 0.2] : [0.3, 0.8, 1.5] });
    else L.poly([[0.034, r + 0.03, y], [0.034, r + 0.06, y], [0.034, r + 0.05, y + 0.12], [0.034, r + 0.04, y + 0.12]], [1, 0, 0], "painted", { tint: [1.8, 1.6, 0.4] });
  }
}

/** Crab rings and buoys on a wall: two flat mesh hoops (a ring of dark wire with a pale net) and three round buoys in red and orange, hung from hooks (`w` 1.6 m). */
export function crabGear(g: Geo, it: Decor): void {
  const L = g.at(it.s, it.d, it.face);
  const dy = it.y - 1.6;
  for (const r of [-0.55, 0.15]) {
    L.disc(r, 1.6 + dy, 0.28, 0.05, 0.075, 10, "painted", { tint: [0.3, 0.3, 0.3] });
    L.poly(Array.from({ length: 10 }, (_, i): [number, number, number] => [0.08, r + Math.cos((i / 10) * Math.PI * 2) * 0.24, 1.6 + dy + Math.sin((i / 10) * Math.PI * 2) * 0.24]), [1, 0, 0], "painted", { tint: [1.0, 1.0, 0.85] });
  }
  const buoys: [number, Rgb][] = [[0.62, [1.8, 0.3, 0.2]], [0.8, [1.9, 0.9, 0.2]], [0.68, [1.8, 0.3, 0.2]]];
  buoys.forEach(([r, c], k) => L.disc(r, 1.9 + dy - k * 0.15, 0.1, 0.05, 0.128, 6, "painted", { tint: c }));
}

/** A high-school pennant: a felt triangle pointing along the wall in the school's colour, a pale band across it and a small white block (`w` by `h`). */
export function pennant(g: Geo, dc: Decor): void {
  const L = g.at(dc.s, dc.d, dc.face);
  const w = dc.w / 2;
  const col = scale(panelOf(dc.id + 1), 1.8);
  L.poly([[0.015, -w, dc.y + dc.h / 2], [0.015, w, dc.y], [0.015, -w, dc.y - dc.h / 2]], [1, 0, 0], "painted", { tint: col });
  L.poly([[0.02, -w, dc.y + dc.h * 0.12], [0.02, -w * 0.45, dc.y + dc.h * 0.12], [0.02, -w * 0.45, dc.y - dc.h * 0.12], [0.02, -w, dc.y - dc.h * 0.12]], [1, 0, 0], "painted", { tint: [1.7, 1.7, 1.6] });
}

/** A small board of licences in the sign font: a dark board with the word LICENSES in pale blocks and a line of small cards under it (`w` by `h`). */
export function licenseBoard(g: Geo, dc: Decor): void {
  const L = g.at(dc.s, dc.d, dc.face);
  const w = dc.w / 2;
  L.box(0, 0.025, -w, w, dc.y - dc.h / 2, dc.y + dc.h / 2, "dark_wood", { tint: [1.2, 1.1, 1.0] }, false);
  L.poly([[0.027, -w + 0.02, dc.y - dc.h / 2 + 0.02], [0.027, w - 0.02, dc.y - dc.h / 2 + 0.02], [0.027, w - 0.02, dc.y + dc.h / 2 - 0.02], [0.027, -w + 0.02, dc.y + dc.h / 2 - 0.02]], [1, 0, 0], "painted", { tint: [0.1, 0.16, 0.14] });
  const word = "LICENSES";
  const px = Math.min(0.012, (2 * w - 0.08) / (textPixels(word) + 1));
  const left = -(textPixels(word) * px) / 2;
  const top = dc.y + dc.h / 2 - 0.05;
  for (const run of textRuns(word)) L.poly([[0.03, left + run.c0 * px, top - run.r1 * px], [0.03, left + run.c1 * px, top - run.r1 * px], [0.03, left + run.c1 * px, top - run.r0 * px], [0.03, left + run.c0 * px, top - run.r0 * px]], [1, 0, 0], "painted", { tint: [1.6, 1.6, 1.5] });
  for (let k = 0; k < 4; k++) L.poly([[0.03, -w + 0.05 + k * ((2 * w - 0.1) / 4), dc.y - dc.h / 2 + 0.03], [0.03, -w + 0.05 + (k + 0.8) * ((2 * w - 0.1) / 4), dc.y - dc.h / 2 + 0.03], [0.03, -w + 0.05 + (k + 0.8) * ((2 * w - 0.1) / 4), dc.y - dc.h / 2 + 0.07], [0.03, -w + 0.05 + k * ((2 * w - 0.1) / 4), dc.y - dc.h / 2 + 0.07]], [1, 0, 0], "painted", { tint: [1.5, 1.45, 1.2] });
}

/** Floor stock at a run's end (0.6 by 0.6 m, 0.5 m high): `p0` 0 a crate of potatoes, 1 a stack of sacks, 2 a case of bottles. */
export function floorStock(g: Geo, it: Item): void {
  const L = g.at(it.s, it.d, it.face);
  const kind = it.p[0] ?? 0;
  if (kind === 0) {
    L.box(-0.25, 0.25, -0.28, 0.28, 0, 0.28, "dark_wood", { tint: [2.0, 1.6, 1.3] });
    for (let k = 0; k < 6; k++) L.frustum(-0.15 + (k % 2) * 0.28, -0.18 + Math.floor(k / 2) * 0.18, 0.28, 0.4, 0.07, 0.05, 5, "painted", { tint: [1.1, 0.72, 0.4] });
  } else if (kind === 1) {
    for (let k = 0; k < 3; k++) L.box(-0.22, 0.22, -0.28, 0.28, k * 0.17, k * 0.17 + 0.16, "painted", { tint: k % 2 === 0 ? [1.5, 1.25, 0.9] : [1.3, 1.1, 0.8] });
  } else {
    L.box(-0.2, 0.2, -0.28, 0.28, 0, 0.1, "dark_wood", { tint: [2.0, 1.6, 1.3] });
    for (let j = 0; j < 4; j++) for (let i = 0; i < 2; i++) L.frustum(-0.1 + i * 0.2, -0.21 + j * 0.14, 0.1, 0.32, 0.045, 0.04, 5, "painted", { tint: j % 2 === 0 ? [0.3, 0.8, 0.4] : [0.8, 0.5, 0.2] });
  }
}

/** An old framed photograph in sepia: a dark frame, a cream mount and a brown print with a pale sky and a dark line of hills (`w` by `h`, `y` its middle). */
export function oldPhoto(g: Geo, dc: Decor): void {
  const L = g.at(dc.s, dc.d, dc.face);
  const w = dc.w / 2;
  const y0 = dc.y - dc.h / 2;
  const y1 = dc.y + dc.h / 2;
  L.box(0, 0.03, -w, w, y0, y1, "dark_wood", { tint: [1.1, 1.0, 0.9] }, false);
  L.poly([[0.032, -w + 0.03, y0 + 0.03], [0.032, w - 0.03, y0 + 0.03], [0.032, w - 0.03, y1 - 0.03], [0.032, -w + 0.03, y1 - 0.03]], [1, 0, 0], "painted", { tint: [1.5, 1.4, 1.2] });
  const m = 0.07;
  L.poly([[0.034, -w + m, y0 + m], [0.034, w - m, y0 + m], [0.034, w - m, y1 - m], [0.034, -w + m, y1 - m]], [1, 0, 0], "painted", { tint: [1.25, 1.0, 0.7] });
  const hill = y0 + m + (y1 - y0 - 2 * m) * (0.3 + 0.25 * hash01(dc.id + g.seed, 134));
  L.poly([[0.036, -w + m, y0 + m], [0.036, w - m, y0 + m], [0.036, w - m, hill], [0.036, -w + m, hill + 0.05]], [1, 0, 0], "painted", { tint: [0.55, 0.38, 0.22] });
}

/** An old enamel sign with no brand: a plain coloured oval with a pale border and a band of dark across it (`w` by `h`). */
export function enamelSign(g: Geo, dc: Decor): void {
  const L = g.at(dc.s, dc.d, dc.face);
  const n = 12;
  const ring = (k: number, f: number): [number, number, number][] => Array.from({ length: n }, (_, i): [number, number, number] => [f, Math.cos((i / n) * Math.PI * 2) * (dc.w / 2) * k, dc.y + Math.sin((i / n) * Math.PI * 2) * (dc.h / 2) * k]);
  L.poly(ring(1, 0.012), [1, 0, 0], "painted", { tint: [1.6, 1.5, 1.2] });
  L.poly(ring(0.9, 0.016), [1, 0, 0], "painted", { tint: scale(panelOf(dc.id), 1.7) });
  L.poly([[0.02, -dc.w / 2 * 0.8, dc.y - 0.04], [0.02, dc.w / 2 * 0.8, dc.y - 0.04], [0.02, dc.w / 2 * 0.8, dc.y + 0.04], [0.02, -dc.w / 2 * 0.8, dc.y + 0.04]], [1, 0, 0], "painted", { tint: [1.6, 1.5, 1.2] });
}

/** Two sheets of butcher paper taped to the window's inside: pale rectangles a little askew with a few dark blocks of lettering (`w` the pair's width, `y` the middle). */
export function butcherPaper(g: Geo, dc: Decor): void {
  const L = g.at(dc.s, dc.d, dc.face);
  [-1, 1].forEach((sg, k) => {
    const r = sg * dc.w * 0.25;
    const w = dc.w * 0.22;
    const tilt = (k === 0 ? 0.02 : -0.03);
    L.poly([[0.012, r - w, dc.y - dc.h / 2], [0.012, r + w, dc.y - dc.h / 2 + tilt], [0.012, r + w, dc.y + dc.h / 2 + tilt], [0.012, r - w, dc.y + dc.h / 2]], [1, 0, 0], "painted", { tint: [1.6, 1.5, 1.2] });
    for (let j = 0; j < 3; j++) L.poly([[0.016, r - w * 0.7, dc.y + dc.h * (0.25 - j * 0.22)], [0.016, r + w * (0.2 + 0.5 * hash01(dc.id + k * 5 + j, 135)), dc.y + dc.h * (0.25 - j * 0.22)], [0.016, r + w * (0.2 + 0.5 * hash01(dc.id + k * 5 + j, 135)), dc.y + dc.h * (0.31 - j * 0.22)], [0.016, r - w * 0.7, dc.y + dc.h * (0.31 - j * 0.22)]], [1, 0, 0], "painted", { tint: [0.25, 0.25, 0.28] });
  });
}

/** What hangs over the mercantile's aisles on a wire: `p0` 0 a tin sign (a flat coloured plate with a pale band), 1 a crab-pot buoy on a rope, 2 a small flag; the drop `p1` metres. */
export function hungThing(g: Geo, it: Item): void {
  const L = g.at(it.s, it.d, it.face);
  const drop = it.p[1] ?? 0.6;
  const y = g.ceiling - drop;
  const kind = it.p[0] ?? 0;
  L.box(-0.003, 0.003, -0.003, 0.003, y + 0.1, g.ceiling, "painted", { tint: GREY }, true, false);
  if (kind === 0) {
    const col = scale(panelOf(it.id), 1.7);
    L.box(-0.008, 0.008, -0.3, 0.3, y - 0.22, y + 0.1, "painted", { tint: col });
    L.poly([[0.0085, -0.26, y - 0.12], [0.0085, 0.26, y - 0.12], [0.0085, 0.26, y - 0.04], [0.0085, -0.26, y - 0.04]], [1, 0, 0], "painted", { tint: CREAM });
    L.poly([[-0.0085, -0.26, y - 0.12], [-0.0085, 0.26, y - 0.12], [-0.0085, 0.26, y - 0.04], [-0.0085, -0.26, y - 0.04]], [-1, 0, 0], "painted", { tint: CREAM });
  } else if (kind === 1) {
    L.frustum(0, 0, y - 0.3, y + 0.05, 0.14, 0.14, 6, "painted", { tint: hash01(it.id, 136) < 0.5 ? [1.8, 0.3, 0.2] : [1.9, 0.9, 0.2] });
    L.frustum(0, 0, y + 0.05, y + 0.1, 0.03, 0.03, 4, "painted", { tint: LID });
  } else {
    L.box(-0.004, 0.004, 0, 0.3, y - 0.2, y + 0.05, "painted", { tint: [1.7, 0.25, 0.2] });
    L.box(-0.005, 0.005, 0, 0.12, y - 0.2, y - 0.05, "painted", { tint: [0.3, 0.35, 1.2] });
  }
}
