/**
 * What makes a grocery one of its two characters (`sim/inside/designs/aisle.ts`): the old mercantile's worn floor path and bare bulbs on cords, and the sixties market's checkerboard vinyl and acoustic ceiling tiles. All hang
 * from the ceiling or lie on the floor, and none is stood in (`sim/inside/kinds.ts`: no footprint). Floor marks stand 4 and 8 mm off the floor so that no two faces lie within 3 mm of each other.
 */
import type { Item } from "../../../sim/inside/design.js";
import { hash01, type Rgb } from "../meshBuilder.js";
import { CREAM, GREY, panelOf, scale } from "./groceryGoods.js";
import type { Geo } from "./kit.js";

/** Checkerboard vinyl: the dark squares of 0.6 m tiles over the room's pale floor, in the shop's colour (`p0` width, `p1` the first `d`, `p2` the last `d`, `p3` the palette). */
export function floorChecker(g: Geo, it: Item): void {
  const L = g.at(0, 0, { s: 1, d: 0 });
  const w = it.p[0] ?? 6;
  const d0 = it.p[1] ?? 0.15;
  const d1 = it.p[2] ?? 8;
  const dark = scale(panelOf(it.p[3] ?? 0), 1.1);
  const T = 0.6;
  for (let j = 0; d0 + j * T < d1 - 0.01; j++) {
    for (let i = 0; i * T < w - 0.01; i++) {
      if ((i + j) % 2 !== 0) continue;
      const a = d0 + j * T;
      const b = Math.min(d1, a + T);
      const x0 = i * T;
      const x1 = Math.min(w, x0 + T);
      L.poly([[x0, a, 0.004], [x1, a, 0.004], [x1, b, 0.004], [x0, b, 0.004]], [0, 0, 1], "painted", { tint: dark });
    }
  }
}

/** A worn or scuffed band on the floor from (`p0`, `p1`) to (`p2`, `p3`), `p4` wide, in wood a paler tone (`p5` 0) or as a scuffed paler band of vinyl (`p5` 1). */
export function floorWear(g: Geo, it: Item): void {
  const L = g.at(0, 0, { s: 1, d: 0 });
  const [s0, d0, s1, d1, w, kind] = [it.p[0] ?? 0, it.p[1] ?? 0, it.p[2] ?? 0, it.p[3] ?? 0, it.p[4] ?? 0.9, it.p[5] ?? 0];
  const lo = Math.min(s0, s1) - (s0 === s1 ? w / 2 : 0);
  const hi = Math.max(s0, s1) + (s0 === s1 ? w / 2 : 0);
  const a = Math.min(d0, d1) - (d0 === d1 ? w / 2 : 0);
  const b = Math.max(d0, d1) + (d0 === d1 ? w / 2 : 0);
  const mat = kind === 0 ? "dark_wood" : "painted";
  const tint: Rgb = kind === 0 ? [1.5, 1.4, 1.3] : [1.25, 1.22, 1.12];
  L.poly([[lo, a, 0.008], [hi, a, 0.008], [hi, b, 0.008], [lo, b, 0.008]], [0, 0, 1], mat, { tint });
}

/** Acoustic ceiling tiles of 0.6 m (with `p4` 1 instead the mercantile's joints between old boards, one 0.14 m apart from the next across the width, along the depth): thin dark lines between them and a few stained brown (`p0` width, `p1` the first `d`, `p2` the last, `p3` a seed). */
export function ceilingTiles(g: Geo, it: Item): void {
  const L = g.at(0, 0, { s: 1, d: 0 });
  const w = it.p[0] ?? 6;
  const d0 = it.p[1] ?? 0.15;
  const d1 = it.p[2] ?? 8;
  const y = g.ceiling - 0.004;
  if (it.p[4] === 1) {
    // The mercantile's old boards: one long thin joint per 0.14 m across the width, running the room's depth, a dark brown on the ceiling's dark paint.
    const joint: Rgb = [0.05, 0.04, 0.03];
    for (let x = 0.14; x < w - 0.05; x += 0.14) L.poly([[x - 0.004, d0, y], [x + 0.004, d0, y], [x + 0.004, d1, y], [x - 0.004, d1, y]], [0, 0, -1], "painted", { tint: joint });
    return;
  }
  const T = 0.6;
  const line: Rgb = [0.55, 0.55, 0.52];
  for (let x = T; x < w - 0.05; x += T) L.poly([[x - 0.006, d0, y], [x + 0.006, d0, y], [x + 0.006, d1, y], [x - 0.006, d1, y]], [0, 0, -1], "painted", { tint: line });
  for (let d = d0 + T; d < d1 - 0.05; d += T) L.poly([[0, d - 0.006, y], [w, d - 0.006, y], [w, d + 0.006, y], [0, d + 0.006, y]], [0, 0, -1], "painted", { tint: line });
  const cols = Math.max(1, Math.floor(w / T));
  const rows = Math.max(1, Math.floor((d1 - d0) / T));
  const seed = it.p[3] ?? 0;
  for (let k = 0; k < 3; k++) {
    const i = Math.floor(hash01(seed + k * 7, 94) * cols);
    const j = Math.floor(hash01(seed + k * 7, 95) * rows);
    const x = i * T + 0.02;
    const d = d0 + j * T + 0.02;
    L.poly([[x, d, y], [x + T - 0.04, d, y], [x + T - 0.04, d + T - 0.04, y], [x, d + T - 0.04, y]], [0, 0, -1], "painted", { tint: [1.15, 0.8, 0.5] });
  }
}

/** A bare warm bulb on a cord from the ceiling, its place the cord's: `p0` the cord's drop (0.7 m). */
export function bulbCord(g: Geo, it: Item): void {
  const L = g.at(it.s, it.d, it.face);
  const drop = it.p[0] ?? 0.7;
  const y = g.ceiling - drop;
  L.box(-0.004, 0.004, -0.004, 0.004, y, g.ceiling, "painted", { tint: GREY }, true, false);
  L.frustum(0, 0, y - 0.05, y, 0.022, 0.022, 5, "painted", { tint: CREAM }, false, true);
  L.frustum(0, 0, y - 0.15, y - 0.05, 0.05, 0.022, 6, "paper", { glow: 5, tint: [1.2, 0.9, 0.55] }, false, true);
}
