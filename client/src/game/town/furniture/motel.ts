/**
 * The coast motel's office (`sim/inside/designs/lodging.ts`): the timber counter the clerk stands behind, with its returns back to the wall behind the clerk; the key board on that wall; the wood stove
 * on the lobby's back wall. Real sizes: the counter 1.05 m high and 0.6 deep, a key board 0.7 by 0.55 with a dozen hooks, a stove 0.6 wide and 0.75 high with its pipe to the ceiling.
 */
import type { Decor, Item } from "../../../sim/inside/design.js";
import { hash01, type Rgb } from "../meshBuilder.js";
import type { Geo } from "./kit.js";

const PINE: Rgb = [1.45, 1.2, 0.85];
const TOP: Rgb = [0.75, 0.6, 0.5];
const BLACK: Rgb = [0.12, 0.12, 0.12];

/**
 * The counter: a front of upright pine boards on a dark plinth, a worn dark top with a lip toward the guest, and `p1` metres of return at each end back to the wall behind the clerk (a hinged flap in the
 * right one). On the top: a bell on the guest's side, a guest book open beside it, a small register and a lamp at the left end, a dish of mints. `p0` its length. It faces the guest.
 */
export function receptionDesk(g: Geo, it: Item): void {
  const L = g.at(it.s, it.d, it.face);
  const len = it.p[0] ?? 3;
  const ret = it.p[1] ?? 0;
  const h = len / 2;
  // The plinth, the boards of the front, the clerk's side plain.
  L.box(-0.28, 0.28, -h, h, 0, 0.1, "dark_wood", { tint: [0.7, 0.7, 0.7] });
  const n = Math.max(4, Math.round(len / 0.14));
  for (let k = 0; k < n; k++) {
    const r0 = -h + (k * len) / n;
    const shade = 0.85 + 0.3 * hash01(it.id * 31 + k + g.seed, 141);
    L.box(0.27, 0.3, r0 + 0.004, r0 + len / n - 0.004, 0.1, 1.0, "oak", { tint: [PINE[0] * shade, PINE[1] * shade, PINE[2] * shade] }, true, false);
  }
  L.box(-0.3, 0.27, -h, h, 0.1, 1.0, "oak", { tint: [1.1, 0.9, 0.7] }, false);
  // The top, overhanging the front, and a ledge for the clerk under it.
  L.box(-0.32, 0.36, -h - 0.03, h + 0.03, 1.0, 1.05, "dark_wood", { tint: TOP });
  L.box(-0.3, -0.05, -h + 0.05, h - 0.05, 0.75, 0.78, "oak", { tint: [1.0, 0.8, 0.6] });
  // The returns, each a short stretch of the same counter back to the wall, the right one a flap on hinges with a gap under its top.
  if (ret > 0.05) for (const side of [-1, 1]) {
    const r0 = side < 0 ? -h : h - 0.2;
    L.box(-0.3 - ret, -0.3, r0, r0 + 0.2, 0, side < 0 ? 1.0 : 0.1, "oak", { tint: PINE });
    if (side > 0) L.box(-0.3 - ret, -0.3, r0 + 0.02, r0 + 0.18, 0.2, 0.95, "oak", { tint: PINE });
    L.box(-0.32 - ret, -0.3, r0 - 0.01, r0 + 0.21, 1.0, 1.05, "dark_wood", { tint: TOP });
  }
  // The bell: a dome of brass on a black base, on the guest's side.
  const rb = -0.25 * h;
  L.frustum(0.2, rb, 1.05, 1.07, 0.045, 0.045, 10, "steel", { tint: BLACK });
  L.frustum(0.2, rb, 1.07, 1.11, 0.042, 0.012, 10, "brass");
  // The guest book, open, with a pen.
  L.poly([[0.12, rb + 0.15, 1.052], [0.32, rb + 0.15, 1.052], [0.32, rb + 0.37, 1.052], [0.12, rb + 0.37, 1.052]], [0, 0, 1], "paper", { tint: [1.2, 1.15, 1.0] });
  L.box(0.2, 0.21, rb + 0.38, rb + 0.52, 1.052, 1.06, "steel", { tint: BLACK });
  // The register: a small grey box with its drawer, and a lamp with a green shade at the left end.
  L.box(-0.25, 0.0, h * 0.25, h * 0.25 + 0.36, 1.05, 1.2, "painted", { tint: [0.5, 0.52, 0.5] });
  L.box(-0.2, -0.05, h * 0.25 + 0.04, h * 0.25 + 0.32, 1.2, 1.24, "painted", { tint: [0.25, 0.25, 0.25] });
  L.frustum(0, -h + 0.35, 1.05, 1.07, 0.08, 0.08, 8, "brass");
  L.frustum(0, -h + 0.35, 1.07, 1.38, 0.012, 0.012, 5, "brass", undefined, false, false);
  L.frustum(0, -h + 0.35, 1.32, 1.45, 0.14, 0.07, 10, "glass", { tint: [0.25, 0.7, 0.4], glow: 0.8 }, true, true);
  // A dish of mints.
  L.frustum(0.22, rb - 0.25, 1.05, 1.08, 0.04, 0.07, 10, "glass", { tint: [1.1, 1.1, 1.1] });
}

/** The key board: a pine board `w` by `h` with three rows of brass hooks, most holding a key on a coloured plastic tag, a few empty (rooms let). */
export function keyBoard(g: Geo, dc: Decor): void {
  const L = g.at(dc.s, dc.d, dc.face);
  const w = dc.w / 2;
  const y0 = dc.y - dc.h / 2;
  const y1 = dc.y + dc.h / 2;
  L.box(0, 0.025, -w, w, y0, y1, "oak", { tint: PINE });
  L.box(0.025, 0.035, -w, w, y1 - 0.06, y1, "dark_wood");
  const tags: readonly Rgb[] = [[1.6, 0.4, 0.3], [0.4, 0.8, 1.4], [1.5, 1.3, 0.4], [0.5, 1.2, 0.5]];
  for (let row = 0; row < 3; row++) for (let k = 0; k < 6; k++) {
    const r = -w + 0.07 + (k * (2 * w - 0.14)) / 5;
    const y = y1 - 0.12 - row * ((dc.h - 0.18) / 3);
    L.box(0.025, 0.05, r - 0.006, r + 0.006, y - 0.006, y + 0.006, "brass");
    if (hash01(dc.id * 13 + row * 6 + k + g.seed, 142) < 0.25) continue;
    L.box(0.04, 0.046, r - 0.008, r + 0.008, y - 0.06, y, "brass");
    L.box(0.038, 0.048, r - 0.018, r + 0.018, y - 0.11, y - 0.055, "painted", { tint: tags[(row + k) % tags.length] as Rgb });
  }
}

/** A cast-iron wood stove facing the room: a black box on short legs with a glass door glowing orange, a hearth of brick under it, and its pipe straight up `p0` metres to the ceiling. */
export function woodStove(g: Geo, it: Item): void {
  const L = g.at(it.s, it.d, it.face);
  const pipe = it.p[0] ?? 1.4;
  L.box(-0.5, 0.55, -0.6, 0.6, 0, 0.04, "brick", { tint: [0.9, 0.7, 0.6] });
  for (const a of [-0.2, 0.2]) for (const r of [-0.25, 0.25]) L.box(a - 0.02, a + 0.02, r - 0.02, r + 0.02, 0.04, 0.16, "steel", { tint: BLACK }, true, false);
  L.box(-0.28, 0.28, -0.3, 0.3, 0.16, 0.75, "steel", { tint: BLACK });
  L.box(-0.3, 0.3, -0.32, 0.32, 0.75, 0.79, "steel", { tint: [0.16, 0.16, 0.16] });
  L.poly([[0.282, -0.17, 0.28], [0.282, 0.17, 0.28], [0.282, 0.17, 0.6], [0.282, -0.17, 0.6]], [1, 0, 0], "glass", { tint: [1.6, 0.6, 0.15], glow: 1.4 });
  L.box(0.28, 0.32, 0.2, 0.23, 0.42, 0.46, "steel", { tint: [0.3, 0.3, 0.3] });
  L.frustum(-0.05, 0, 0.79, 0.79 + pipe, 0.075, 0.075, 10, "steel", { tint: BLACK }, false, false);
}
