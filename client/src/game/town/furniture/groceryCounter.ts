/**
 * What stands on and over a grocery's checkout (`grocery.ts`), by character: the mercantile's glass-fronted showcase with its jars, its old brass register with notes taped to it and its hanging scale; the market's lottery-ticket stand
 * and gum and candy rack; both characters' hot case with a lit shelf and golden lumps and the specials board over it; and the cigarette case on the wall behind the keeper. All in the checkout's own frame (`f` toward the customers,
 * `r` along it, the keeper's desk at `f` -0.4 to -0.02) and inside its footprint on the floor.
 */
import type { Item } from "../../../sim/inside/design.js";
import { GLYPH_H, textPixels, textRuns } from "../signFont.js";
import { hash01, type Rgb } from "../meshBuilder.js";
import { CREAM, GREY, LID, WHITE } from "./groceryGoods.js";
import type { Geo, Local } from "./kit.js";

const BRASS: Rgb = [1.9, 1.3, 0.45];

/** A line of the sign font on a plane `f` out, its middle at `r0`, its top at `top`, a pixel `px` square, drawn on both faces when `both`. */
function lettering(L: Local, lines: readonly string[], r0: number, top: number, px: number, f: number, look: { tint: Rgb }): void {
  lines.forEach((line, k) => {
    const left = r0 - (textPixels(line) * px) / 2;
    const y = top - k * (GLYPH_H * px + px * 2);
    for (const run of textRuns(line)) L.poly([[f, left + run.c0 * px, y - run.r1 * px], [f, left + run.c1 * px, y - run.r1 * px], [f, left + run.c1 * px, y - run.r0 * px], [f, left + run.c0 * px, y - run.r0 * px]], [1, 0, 0], "painted", look);
  });
}

/**
 * The mercantile's showcase, at the counter's end away from the door: a case of oak with jars of jerky inside and jars of candy on top, from `ra` to `rb` along the counter (`ra` the lesser), on the customers' side, so that it stands
 * clear of the keeper (`checkoutBelt` keeps 0.45 m either side of the keeper's place free of anything above the counter).
 */
export function showcase(L: Local, ra: number, rb: number): void {
  const r0 = ra;
  const r1 = rb;
  const OAK: Rgb = [2.4, 1.8, 1.2];
  L.box(0.02, 0.38, r0, r1, 0.95, 0.99, "dark_wood", { tint: OAK });
  for (const f of [0.03, 0.37]) for (const r of [r0 + 0.01, r1 - 0.01]) L.box(f - 0.012, f + 0.012, r - 0.012, r + 0.012, 0.99, 1.3, "dark_wood", { tint: OAK });
  L.box(0.02, 0.38, r0, r1, 1.3, 1.34, "dark_wood", { tint: OAK });
  L.poly([[0.378, r0 + 0.03, 1.0], [0.378, r1 - 0.03, 1.0], [0.378, r1 - 0.03, 1.28], [0.378, r0 + 0.03, 1.28]], [1, 0, 0], "painted", { tint: [1.8, 1.9, 2.0], glow: 0.35 });
  const n = Math.max(1, Math.round((r1 - r0) / 0.19));
  for (let j = 0; j < n; j++) {
    const r = n === 1 ? (r0 + r1) / 2 : r0 + 0.11 + j * ((r1 - r0 - 0.22) / (n - 1));
    L.frustum(0.2, r, 0.99, 1.16, 0.075, 0.07, 6, "painted", { tint: [1.0, 1.4, 1.5] });
    L.frustum(0.2, r, 1.04, 1.12, 0.062, 0.06, 5, "painted", { tint: [0.85, 0.4, 0.2] });
    L.frustum(0.2, r, 1.16, 1.19, 0.077, 0.077, 6, "painted", { tint: LID });
    L.frustum(0.2, r, 1.34, 1.48, 0.07, 0.065, 6, "painted", { tint: [1.1, 1.4, 1.5] });
    L.frustum(0.2, r, 1.4, 1.46, 0.058, 0.055, 5, "painted", { tint: j % 2 === 0 ? [1.8, 0.4, 0.4] : [1.8, 1.5, 0.3] });
    L.frustum(0.2, r, 1.48, 1.51, 0.072, 0.072, 6, "painted", { tint: BRASS });
  }
}

/**
 * An old brass register on the desk, beside the keeper, centred at `rm` along the counter and `k` of its full 0.4 m width (a short counter narrows it): its keys on the low front step toward the keeper, its tall back with a small flag window and
 * notes taped to it toward the customers.
 */
export function register(L: Local, rm: number, k: number): void {
  const w = (x: number): number => rm + x * k;
  L.box(-0.34, -0.08, w(-0.2), w(0.2), 0.95, 1.07, "painted", { tint: BRASS });
  L.box(-0.2, -0.1, w(-0.14), w(0.14), 1.07, 1.22, "painted", { tint: BRASS });
  for (let row = 0; row < 3; row++) for (let j = 0; j < 5; j++) L.poly([[-0.335 + row * 0.045, w(-0.15 + j * 0.065), 1.0705], [-0.3 + row * 0.045, w(-0.15 + j * 0.065), 1.0705], [-0.3 + row * 0.045, w(-0.11 + j * 0.065), 1.0705], [-0.335 + row * 0.045, w(-0.11 + j * 0.065), 1.0705]], [0, 0, 1], "painted", { tint: CREAM });
  L.poly([[-0.099, w(-0.07), 1.12], [-0.099, w(0.07), 1.12], [-0.099, w(0.07), 1.19], [-0.099, w(-0.07), 1.19]], [1, 0, 0], "paper", { glow: 1.0, tint: [1.5, 1.4, 1.1] });
  for (let j = 0; j < 3; j++) L.poly([[-0.079, w(-0.18 + j * 0.12), 0.99 + 0.02 * j], [-0.079, w(-0.1 + j * 0.12), 0.99 + 0.02 * j], [-0.079, w(-0.1 + j * 0.12), 1.05 + 0.02 * j], [-0.079, w(-0.18 + j * 0.12), 1.05 + 0.02 * j]], [1, 0, 0], "paper", { tint: [1.6, 1.55, 1.3] });
}

/**
 * The hanging scale: a rod from the ceiling at `r` along the counter, over the clerk's side (`f` -0.2), a dial and a pan on three chains. Its place is off the specials board's span on the wall behind the keeper (`aisle.ts` gives it at least 0.5 m
 * beyond the board's end), so the rod does not cross the board's words.
 */
export function hangingScale(L: Local, g: Geo, r: number): void {
  const y = Math.min(g.ceiling - 0.4, 1.95);
  L.box(-0.2 - 0.008, -0.2 + 0.008, r - 0.008, r + 0.008, y, g.ceiling, "painted", { tint: GREY }, true, false);
  L.frustum(-0.2, r, y - 0.14, y, 0.09, 0.09, 8, "painted", { tint: [1.6, 1.55, 1.3] });
  L.frustum(-0.2, r, y - 0.2, y - 0.14, 0.03, 0.02, 4, "painted", { tint: GREY });
  L.frustum(-0.2, r, y - 0.52, y - 0.46, 0.11, 0.1, 8, "painted", { tint: BRASS });
  for (const a of [0, 2.1, 4.2]) L.box(-0.2 + Math.cos(a) * 0.07 - 0.002, -0.2 + Math.cos(a) * 0.07 + 0.002, r + Math.sin(a) * 0.07 - 0.002, r + Math.sin(a) * 0.07 + 0.002, y - 0.46, y - 0.2, "painted", { tint: GREY }, true, false);
}

/** The market's lottery-ticket stand (a leaning board with rows of coloured tickets) on the desk at `r`, and its gum and candy rack (a small stand of packs in rows) at `rr` on the customers' end. */
export function marketStands(L: Local, r: number, rr: number): void {
  L.box(-0.3, -0.2, r - 0.14, r + 0.14, 0.95, 1.3, "painted", { tint: GREY });
  for (let row = 0; row < 3; row++) for (let j = 0; j < 3; j++) L.poly([[-0.199, r - 0.12 + j * 0.085, 1.0 + row * 0.1], [-0.199, r - 0.05 + j * 0.085, 1.0 + row * 0.1], [-0.199, r - 0.05 + j * 0.085, 1.07 + row * 0.1], [-0.199, r - 0.12 + j * 0.085, 1.07 + row * 0.1]], [1, 0, 0], "painted", { tint: ([[1.8, 0.3, 0.2], [0.3, 1.3, 0.5], [1.8, 1.5, 0.3]] as Rgb[])[(row + j) % 3] as Rgb });
  L.box(0.1, 0.3, rr - 0.09, rr + 0.09, 0.95, 1.2, "painted", { tint: WHITE });
  for (let row = 0; row < 3; row++) for (let j = 0; j < 4; j++) L.poly([[0.301, rr - 0.08 + j * 0.04, 0.97 + row * 0.075], [0.301, rr - 0.045 + j * 0.04, 0.97 + row * 0.075], [0.301, rr - 0.045 + j * 0.04, 1.03 + row * 0.075], [0.301, rr - 0.08 + j * 0.04, 1.03 + row * 0.075]], [1, 0, 0], "painted", { tint: ([[1.8, 0.4, 0.4], [0.3, 0.8, 1.6], [1.8, 1.4, 0.3], [0.4, 1.4, 0.5]] as Rgb[])[(row * 2 + j) % 4] as Rgb });
}

/** A hot case on the desk between `r0` and `r1` (shifted `fo` toward the customers: the mercantile's stands on their side, at the door end): a glass warmer with a lit shelf and golden lumps (jojos and chicken). The specials board is on the wall behind the keeper. */
export function hotCase(L: Local, _g: Geo, r0: number, r1: number, key: number, fo = 0): void {
  L.box(-0.38 + fo, -0.04 + fo, r0, r1, 0.95, 0.99, "painted", { tint: GREY });
  for (const f of [-0.37 + fo, -0.05 + fo]) for (const r of [r0 + 0.01, r1 - 0.01]) L.box(f - 0.01, f + 0.01, r - 0.01, r + 0.01, 0.99, 1.3, "painted", { tint: GREY });
  L.box(-0.38 + fo, -0.04 + fo, r0, r1, 1.3, 1.34, "painted", { tint: GREY });
  L.poly([[-0.375 + fo, r0 + 0.02, 1.27], [-0.375 + fo, r1 - 0.02, 1.27], [-0.375 + fo, r1 - 0.02, 1.295], [-0.375 + fo, r0 + 0.02, 1.295]], [0, 0, -1], "paper", { glow: 2.2, tint: [1.6, 1.2, 0.6] });
  L.box(-0.36 + fo, -0.06 + fo, r0 + 0.02, r1 - 0.02, 1.1, 1.115, "painted", { tint: WHITE });
  const n = Math.max(3, Math.floor((r1 - r0) / 0.1));
  for (let j = 0; j < n; j++) {
    const r = r0 + 0.07 + j * ((r1 - r0 - 0.14) / Math.max(1, n - 1));
    for (const [y, f] of [[0.99, -0.2], [1.115, -0.22]] as const) L.frustum(f + fo, r + 0.02 * (hash01(key + j * 3 + y * 10, 137) - 0.5), y, y + 0.07 + 0.03 * hash01(key + j, 138), 0.04, 0.035, 5, "painted", { tint: hash01(key + j, 139) < 0.5 ? [1.7, 1.1, 0.4] : [1.5, 0.85, 0.3] });
  }
}

/** The cigarette case on the wall behind the keeper (hung; its back on the wall): a case 1.2 m wide, a dark frame, rows of packs in red, white and gold, and a lit strip under it. */
export function cigaretteCase(g: Geo, it: Item): void {
  const L = g.at(it.s, it.d, it.face);
  L.box(0, 0.12, -0.6, 0.6, 1.25, 2.0, "painted", { tint: [0.35, 0.3, 0.28] });
  for (let row = 0; row < 5; row++) for (let j = 0; j < 12; j++) L.poly([[0.121, -0.57 + j * 0.095, 1.3 + row * 0.14], [0.121, -0.49 + j * 0.095, 1.3 + row * 0.14], [0.121, -0.49 + j * 0.095, 1.4 + row * 0.14], [0.121, -0.57 + j * 0.095, 1.4 + row * 0.14]], [1, 0, 0], "painted", { tint: ([[1.8, 0.3, 0.25], [1.6, 1.6, 1.5], [1.7, 1.3, 0.4], [0.3, 0.8, 0.5]] as Rgb[])[(row + j * 2 + it.id) % 4] as Rgb });
  }
