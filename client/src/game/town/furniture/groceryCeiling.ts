/**
 * What hangs from a grocery's ceiling: a long strip light (a white housing and a bright diffuser) and an aisle sign (a board in the shop's palette colour on two rods, a number in white on both faces,
 * drawn as the blocks of the sign font). Neither is stood in (`sim/inside/kinds.ts`: no footprint).
 */
import type { Item } from "../../../sim/inside/design.js";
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

/** An aisle sign: `p0` the aisle's number, `p1` the palette; a board 70 by 26 cm hung 40 cm from the ceiling on two rods, facing along its item's `f` and back. */
export function aisleSign(g: Geo, it: Item): void {
  const L = g.at(it.s, it.d, it.face);
  const n = String(Math.max(1, Math.round(it.p[0] ?? 1)));
  const y1 = g.ceiling - 0.4;
  const y0 = y1 - 0.26;
  const w = 0.35;
  const board = scale(panelOf(it.p[1] ?? 0), 1.5);
  for (const r of [-w + 0.05, w - 0.05]) L.box(-0.006, 0.006, r - 0.006, r + 0.006, y1, g.ceiling, "painted", { tint: GREY }, true, false);
  L.box(-0.015, 0.015, -w, w, y0, y1, "painted", { tint: board });
  const px = Math.min(0.03, 0.18 / GLYPH_H);
  const cols = textPixels(n);
  for (const sgn of [1, -1]) {
    for (const run of textRuns(n)) {
      // A face looks along `sgn` and its right is the other way round on the back, so the digits read from there too.
      const a = (-cols / 2 + run.c0) * px * sgn;
      const b = (-cols / 2 + run.c1) * px * sgn;
      const top = y1 - 0.13 + (GLYPH_H * px) / 2;
      const f = sgn * 0.0165;
      L.poly([[f, a, top - run.r1 * px], [f, b, top - run.r1 * px], [f, b, top - run.r0 * px], [f, a, top - run.r0 * px]], [sgn, 0, 0], "painted", { tint: [1.7, 1.7, 1.6] });
    }
  }
}
