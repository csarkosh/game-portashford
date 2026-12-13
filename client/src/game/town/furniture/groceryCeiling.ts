/**
 * What hangs from a grocery's ceiling: a long strip light (a white housing and a bright diffuser) and an aisle sign (a board in the shop's palette colour on two rods, a number in white on both faces,
 * drawn as the blocks of the sign font). Neither is stood in (`sim/inside/kinds.ts`: no footprint).
 */
import type { Item } from "../../../sim/inside/design.js";
import { hash01 } from "../meshBuilder.js";
import { GLYPH_H, textPixels, textRuns } from "../signFont.js";
import type { Geo } from "./kit.js";
import { CREAM, GREY, panelOf, scale } from "./groceryGoods.js";

/** A strip light along its item's `r` axis: `p0` long (1.8 m), a single tube 14 cm wide, or (`p1` 1) a double fluorescent fitting 20 cm wide with two tubes, 6 cm deep, under the ceiling. */
export function stripLight(g: Geo, it: Item): void {
  const L = g.at(it.s, it.d, it.face);
  const len = (it.p[0] ?? 1.8) / 2;
  const y = g.ceiling;
  const dbl = it.p[1] === 1;
  const wd = dbl ? 0.1 : 0.07;
  L.box(-wd, wd, -len, len, y - 0.06, y - 0.005, "painted", { tint: CREAM }, true, false);
  const tubes = dbl ? [-0.05, 0.05] : [0];
  for (const c of tubes) {
    const hw = dbl ? 0.022 : 0.055;
    L.poly([[c - hw, -len + 0.02, y - 0.0615], [c + hw, -len + 0.02, y - 0.0615], [c + hw, len - 0.02, y - 0.0615], [c - hw, len - 0.02, y - 0.0615]], [0, 0, -1], "paper", { glow: 4.5, tint: [1, 0.97, 0.9] });
  }
}

/** The market's department words, one or two to a board (`|` breaks a line): in the sign font, which is not translated. */
export const DEPARTMENTS: readonly string[] = ["CHIPS|SODA", "DAIRY", "CANNED", "BREAD", "BEER", "TACKLE", "PRODUCE", "FROZEN", "COFFEE"];

/**
 * An aisle sign: `p0` the aisle's number (its department word's place in `DEPARTMENTS`), `p1` the palette; a hand-lettered board in the shop's colour hung 40 cm from the ceiling on two rods, facing along its item's `f` and back.
 * Each board is as wide as its word needs and hangs a few centimetres off level, by its number.
 */
export function aisleSign(g: Geo, it: Item): void {
  const L = g.at(it.s, it.d, it.face);
  const n = Math.max(1, Math.round(it.p[0] ?? 1));
  const lines = (DEPARTMENTS[(n - 1) % DEPARTMENTS.length] as string).split("|");
  const px = lines.length > 1 ? 0.016 : 0.025;
  const textH = lines.length * GLYPH_H * px + (lines.length - 1) * 2 * px;
  const cols = Math.max(...lines.map(textPixels));
  const w = Math.max(0.3, (cols * px + 0.12) / 2);
  const h = textH + 0.1;
  const y1 = g.ceiling - 0.4;
  const tilt = (hash01(n * 7 + g.seed, 147) - 0.5) * 0.06;
  const board = scale(panelOf(it.p[1] ?? 0), 1.5);
  // The board's corners: its left end `tilt` higher than its right.
  const yl = y1 + tilt;
  const yr = y1 - tilt;
  // The board is a closed slab (its ends are laid too), so its faces and letters have no backs: they would only lie inside it.
  g.out.solid(() => {
    for (const [r, y] of [[-w + 0.05, yl], [w - 0.05, yr]] as const) L.box(-0.006, 0.006, r - 0.006, r + 0.006, y, g.ceiling, "painted", { tint: GREY }, true, false);
    for (const f of [0.0165, -0.0165]) L.poly([[f, -w, yl - h], [f, w, yr - h], [f, w, yr], [f, -w, yl]], [Math.sign(f), 0, 0], "painted", { tint: board });
    L.poly([[-0.0165, -w, yl], [0.0165, -w, yl], [0.0165, w, yr], [-0.0165, w, yr]], [0, 0, 1], "painted", { tint: scale(board, 0.8) });
    L.poly([[-0.0165, -w, yl - h], [0.0165, -w, yl - h], [0.0165, w, yr - h], [-0.0165, w, yr - h]], [0, 0, -1], "painted", { tint: scale(board, 0.7) });
    for (const sgn of [1, -1]) {
      lines.forEach((line, k) => {
        const lc = textPixels(line);
        for (const run of textRuns(line)) {
          // A face looks along `sgn` and its right is the other way round on the back, so the letters read from there too.
          const a = (-lc / 2 + run.c0) * px * sgn;
          const b = (-lc / 2 + run.c1) * px * sgn;
          const top = y1 - 0.05 - k * (GLYPH_H * px + 2 * px);
          const f = sgn * 0.0172;
          const lean = (r: number): number => tilt * (-r / w);
          L.poly([[f, a, top - run.r1 * px + lean(a)], [f, b, top - run.r1 * px + lean(b)], [f, b, top - run.r0 * px + lean(b)], [f, a, top - run.r0 * px + lean(a)]], [sgn, 0, 0], "painted", { tint: [1.7, 1.7, 1.6] });
        }
      });
    }
    L.poly([[-0.0165, -w, yl - h], [0.0165, -w, yl - h], [0.0165, -w, yl], [-0.0165, -w, yl]], [0, -1, 0], "painted", { tint: scale(board, 0.75) });
    L.poly([[-0.0165, w, yr - h], [0.0165, w, yr - h], [0.0165, w, yr], [-0.0165, w, yr]], [0, 1, 0], "painted", { tint: scale(board, 0.75) });
  });
}
