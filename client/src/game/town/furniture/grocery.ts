/**
 * What the grocery (`sim/inside/designs/aisle.ts`) is made of: the gondola shelf with its goods as blocks of different colour and height, the produce bin of sloped crates of round fruit and greens, the chiller wall of glass
 * doors on lit shelves, the checkout (a belt between steel rails with a divider bar on it, the keeper's desk with the till, a card reader and a bag rack), the stack of shopping baskets, and the cork notice board with its papers.
 * Real sizes: a gondola 1.7 m high with five boards 36 cm apart, a produce bin 0.85 m at its back and 0.55 m at its front, a chiller 2.1 m high, the checkout's desk at 0.95 m and its belt at 0.82 m, a basket 0.24 m high.
 *
 * Goods are boxes (a solid has no backs, so a block is 20 vertices): a single-sided gondola of 2.0 m is about 580 vertices and a double-sided one of 2.4 m about 1,100, a produce bin of 1.6 m about 620, a chiller 2.4 m long about 1,400, a checkout about 440 and a stack of baskets about 410.
 */
import type { Decor, Item } from "../../../sim/inside/design.js";
import { hash01, type Rgb } from "../meshBuilder.js";
import { glassPanel } from "./glass.js";
import type { Geo } from "./kit.js";

/** The packs' colours, as a multiple of `painted`'s albedo: dry goods in warm colours, tins and jars in cool ones. */
const WARM: readonly Rgb[] = [[1.7, 0.35, 0.25], [1.6, 1.05, 0.3], [1.2, 0.55, 0.2], [0.55, 0.32, 0.18], [1.5, 1.35, 1.05], [1.2, 0.8, 0.5]];
const COOL: readonly Rgb[] = [[0.25, 0.5, 1.6], [0.3, 1.2, 0.5], [1.3, 1.3, 1.35], [0.85, 0.9, 0.95], [0.2, 0.75, 0.9], [1.5, 0.4, 0.5]];
/** The header boards' colours: the store's brand on the top of a run. */
const BRANDS: readonly Rgb[] = [[0.3, 1.2, 0.5], [0.25, 0.5, 1.6], [1.7, 0.35, 0.25], [1.6, 1.05, 0.3]];
/** Fruit and greens: apples, oranges, lettuce, lemons, plums. */
const PRODUCE: readonly Rgb[] = [[1.9, 0.3, 0.2], [1.9, 1.0, 0.2], [0.6, 1.5, 0.3], [1.9, 1.6, 0.3], [1.0, 0.35, 1.2]];
const STEEL: Rgb = [0.55, 0.58, 0.62];
const DARK: Rgb = [0.3, 0.3, 0.32];
const WHITE: Rgb = [1.5, 1.5, 1.55];

/** The heights of the gondola's five boards: the lowest 12 cm up on a plinth, the rest 36 cm apart. */
const LEVELS: readonly number[] = [0.12, 0.48, 0.84, 1.2, 1.56];

/**
 * A gondola shelf: a plinth, an upright at each end, five boards, a header board in a colour of the store's brand and, on each of the four lower boards, a row of goods as blocks of different colour, height and depth
 * with a gap here and there and a paper edge-strip along the board's front. `p0` its length, `p1` 1 for one against a wall (goods on its front only, 0.44 m deep), `p2` the stock (0 dry goods in warm colours, 1 tins and jars in cool ones, 2 both).
 */
export function groceryShelf(g: Geo, it: Item): void {
  const L = g.at(it.s, it.d, it.face);
  const len = it.p[0] ?? 2;
  const single = it.p[1] === 1;
  const lean = it.p[2] ?? 2;
  const h = len / 2;
  const ha = single ? 0.22 : 0.3;
  const pal = lean === 0 ? WARM : lean === 1 ? COOL : [...WARM, ...COOL];
  const key = it.id * 7 + g.seed;
  L.box(-ha + 0.02, ha - 0.02, -h, h, 0, 0.1, "steel", { tint: DARK });
  for (const r of [-h, h - 0.03]) L.box(-ha, ha, r, r + 0.03, 0.1, 1.62, "steel", { tint: STEEL });
  if (single) L.box(-ha, -ha + 0.02, -h + 0.03, h - 0.03, 0.1, 1.62, "painted", { tint: [1.3, 1.25, 1.15] });
  else L.box(-0.01, 0.01, -h + 0.03, h - 0.03, 0.1, 1.62, "painted", { tint: [1.3, 1.25, 1.15] });
  for (const y of LEVELS) L.box(-ha + 0.02, ha - 0.02, -h + 0.03, h - 0.03, y, y + 0.025, "steel", { tint: STEEL });
  const brand = BRANDS[Math.floor(hash01(key, 51) * BRANDS.length)] as Rgb;
  L.box(-ha, ha, -h, h, 1.62, 1.7, "painted", { tint: brand });
  const n = Math.max(3, Math.round(len / 0.46));
  const cell = (len - 0.12) / n;
  for (const sgn of single ? [1] : [1, -1]) {
    const salt = sgn > 0 ? 0 : 977;
    // The paper strip along each board's front.
    const front = sgn * (ha - 0.019);
    for (let z = 0; z < 4; z++) {
      const y = (LEVELS[z] as number) + 0.0;
      L.poly([[front, -h + 0.06, y], [front, h - 0.06, y], [front, h - 0.06, y + 0.025], [front, -h + 0.06, y + 0.025]], [sgn, 0, 0], "paper", { tint: [1.2, 1.2, 1.15] });
    }
    for (let z = 0; z < 4; z++) {
      const yb = (LEVELS[z] as number) + 0.025;
      const zone = (LEVELS[z + 1] as number) - 0.01 - yb;
      let col = pal[0] as Rgb;
      for (let i = 0; i < n; i++) {
        const at = key + z * 131 + i * 17 + salt;
        if (hash01(at, 52) < 0.1) continue;
        if (i === 0 || hash01(at, 53) > 0.5) col = pal[Math.floor(hash01(at, 51) * pal.length)] as Rgb;
        const tall = zone * (0.55 + 0.42 * hash01(at, 54));
        const deep = 0.14 + 0.07 * hash01(at, 55);
        const r0 = -h + 0.06 + i * cell + 0.0175;
        const edge = single ? ha - 0.03 : ha - 0.04;
        const f0 = sgn > 0 ? edge - deep : -edge;
        const f1 = sgn > 0 ? edge : -edge + deep;
        L.box(f0, f1, r0, r0 + cell - 0.035, yb, yb + tall, "painted", { tint: col });
      }
    }
  }
}

/**
 * A produce bin: a back board, a lower front board, sloped end boards and a divider every half metre, with a sloped bed of timber from 0.80 m at its back to 0.55 m at its front, on which each crate holds its fruit or greens as
 * two columns of three round lumps in its own colour. `p0` its length.
 */
export function produceBin(g: Geo, it: Item): void {
  const L = g.at(it.s, it.d, it.face);
  const len = it.p[0] ?? 1.6;
  const h = len / 2;
  const key = it.id * 13 + g.seed;
  const wood = { tint: [0.85, 0.65, 0.5] as Rgb };
  L.box(-0.4, -0.36, -h, h, 0, 0.85, "oak", wood);
  L.box(0.32, 0.4, -h, h, 0, 0.55, "oak", wood);
  // The bed slopes down toward the customers: 0.80 m at f -0.36, 0.55 m at f 0.32.
  const bed = (f: number): number => 0.8 - ((f + 0.36) / 0.68) * 0.25;
  L.poly([[-0.36, -h + 0.03, 0.8], [-0.36, h - 0.03, 0.8], [0.32, h - 0.03, 0.55], [0.32, -h + 0.03, 0.55]], [0.3, 0, 1], "oak", { tint: [0.55, 0.42, 0.32] });
  for (const r of [-h, h]) L.poly([[-0.4, r, 0], [0.4, r, 0], [0.4, r, 0.55], [-0.4, r, 0.85]], [0, r > 0 ? 1 : -1, 0], "oak", wood);
  const crates = Math.max(1, Math.round(len / 0.5));
  const cw = (len - 0.1) / crates;
  for (let k = 1; k < crates; k++) {
    const r = -h + 0.05 + k * cw;
    L.poly([[-0.36, r, 0.55], [0.32, r, 0.55], [0.32, r, 0.62], [-0.36, r, 0.82]], [0, 1, 0], "oak", wood);
  }
  for (let k = 0; k < crates; k++) {
    const col = PRODUCE[Math.floor(hash01(key + k * 5, 56) * PRODUCE.length)] as Rgb;
    const rc = -h + 0.05 + (k + 0.5) * cw;
    for (const f of [-0.2, 0, 0.2]) {
      for (const dr of [-cw / 4, cw / 4]) {
        const jitter = hash01(key + k * 31 + Math.round(f * 10) * 7 + (dr > 0 ? 1 : 0), 57);
        const y = bed(f) - 0.02;
        L.frustum(f, rc + dr, y, y + 0.1 + 0.01 * jitter, 0.075, 0.06, 5, "painted", { tint: [col[0] * (0.9 + 0.2 * jitter), col[1], col[2]] });
      }
    }
  }
}

/**
 * A chiller wall: a white cabinet 0.8 m deep, its back lined with a cold-blue light of its own, four lit steel shelves with milk, juice and bottles as blocks, a white vent along the top, and across the front a glass door for each 0.75 m
 * (clear glass as `glass.ts` draws it) in a pale frame with a steel handle. `p0` its length.
 */
export function chillerWall(g: Geo, it: Item): void {
  const L = g.at(it.s, it.d, it.face);
  const len = it.p[0] ?? 2.4;
  const h = len / 2;
  const key = it.id * 11 + g.seed;
  const doors = Math.max(1, Math.round(len / 0.75));
  const dw = len / doors;
  L.box(-0.4, 0.4, -h, h, 0, 0.14, "steel", { tint: DARK });
  L.box(-0.4, -0.34, -h, h, 0.14, 2.0, "painted", { tint: WHITE });
  for (const r of [-h, h - 0.04]) L.box(-0.4, 0.4, r, r + 0.04, 0.14, 2.1, "painted", { tint: WHITE });
  L.box(-0.4, 0.4, -h, h, 2.0, 2.1, "painted", { tint: WHITE });
  // The cabinet's own cold light on its back, and a warm strip under the vent.
  L.poly([[-0.335, -h + 0.04, 0.2], [-0.335, h - 0.04, 0.2], [-0.335, h - 0.04, 1.95], [-0.335, -h + 0.04, 1.95]], [1, 0, 0], "painted", { glow: 0.9, tint: [0.6, 0.9, 1.4] });
  L.poly([[0.398, -h + 0.04, 1.94], [0.398, h - 0.04, 1.94], [0.398, h - 0.04, 1.99], [0.398, -h + 0.04, 1.99]], [1, 0, 0], "paper", { glow: 1.2, tint: [1.2, 1.25, 1.3] });
  const shelves = [0.45, 0.8, 1.15, 1.5];
  for (const y of shelves) L.box(-0.34, 0.34, -h + 0.04, h - 0.04, y, y + 0.02, "steel", { tint: STEEL });
  // Milk, juice and bottles: two blocks in each door's width on each shelf and on the floor of the cabinet.
  const rows = [0.16, ...shelves.map((y) => y + 0.02)];
  const GOODS: readonly Rgb[] = [[1.5, 1.5, 1.6], [0.25, 0.5, 1.6], [1.9, 1.0, 0.2], [0.3, 1.2, 0.5], [1.5, 1.4, 1.1], [1.7, 0.35, 0.25]];
  rows.forEach((yb, z) => {
    const tall = z === 4 ? 0.3 : 0.27;
    for (let d = 0; d < doors; d++) {
      for (let k = 0; k < 2; k++) {
        const at = key + z * 61 + d * 7 + k;
        if (hash01(at, 58) < 0.12) continue;
        const col = GOODS[Math.floor(hash01(at, 59) * GOODS.length)] as Rgb;
        const r0 = -h + d * dw + 0.07 + k * (dw / 2 - 0.02);
        L.box(-0.28, -0.02 - 0.08 * hash01(at, 60), r0, r0 + dw / 2 - 0.1, yb, yb + tall * (0.7 + 0.3 * hash01(at, 61)), "painted", { tint: col });
      }
    }
  });
  // The doors: a pale frame round each, a pane of clear glass, a steel handle on the edge.
  L.box(0.36, 0.4, -h, -h + 0.03, 0.14, 2.0, "painted", { tint: WHITE });
  for (let d = 0; d < doors; d++) {
    const r0 = -h + d * dw;
    const r1 = r0 + dw;
    L.box(0.36, 0.4, r1 - 0.03, r1, 0.14, 2.0, "painted", { tint: WHITE });
    L.box(0.36, 0.4, r0, r1, 0.14, 0.2, "painted", { tint: WHITE }, true, false);
    L.box(0.36, 0.4, r0, r1, 1.94, 2.0, "painted", { tint: WHITE }, true, false);
    glassPanel((pts, hint, mat, look) => L.poly(pts, hint, mat, look), [0.396, r0 + 0.03, 0.2], [0.396, r1 - 0.03, 0.2], [0.396, r1 - 0.03, 1.94], [0.396, r0 + 0.03, 1.94], [1, 0, 0]);
    L.box(0.4, 0.43, r1 - 0.09, r1 - 0.07, 0.8, 1.3, "steel", { tint: STEEL });
  }
}

/**
 * A checkout, its facing its customers': the keeper's desk behind with the till (a dark case and a lit screen leaning toward the customer), the card reader on the bagging end, a bag rack with white bags at the far end; on the customers'
 * side a belt of dark rubber between two steel rails, ended by a steel gate, with a divider bar in orange standing across it. `p0` its length.
 */
export function checkoutBelt(g: Geo, it: Item): void {
  const L = g.at(it.s, it.d, it.face);
  const len = it.p[0] ?? 2.2;
  const h = len / 2;
  const key = it.id * 17 + g.seed;
  const body = { tint: [0.9, 0.9, 0.95] as Rgb };
  // The desk, its timber top, and the bagging end across the full depth.
  L.box(-0.4, -0.02, -h, h, 0, 0.92, "painted", body);
  L.box(-0.4, -0.0, -h, h, 0.92, 0.95, "dark_wood", { tint: [0.9, 0.9, 0.9] });
  L.box(0, 0.4, -h, -h + 0.5, 0, 0.92, "painted", body);
  L.box(0, 0.4, -h, -h + 0.5, 0.92, 0.95, "dark_wood", { tint: [0.9, 0.9, 0.9] });
  // The belt: its cabinet, the rubber, the two rails and the gate at its end.
  L.box(0, 0.4, -h + 0.5, h, 0, 0.78, "steel", { tint: [0.45, 0.45, 0.48] });
  L.box(0.06, 0.34, -h + 0.52, h - 0.08, 0.78, 0.82, "ceiling_dark", { tint: [1.2, 1.2, 1.2] });
  L.box(0.02, 0.06, -h + 0.5, h - 0.04, 0.78, 0.88, "steel", { tint: STEEL });
  L.box(0.34, 0.38, -h + 0.5, h - 0.04, 0.78, 0.88, "steel", { tint: STEEL });
  L.box(0.02, 0.38, h - 0.08, h, 0.78, 0.95, "steel", { tint: STEEL });
  // The divider bar, stood on the rubber a third of the way along by the hash.
  const bar = -h + 0.9 + (len - 1.6) * (0.2 + 0.4 * hash01(key, 62));
  L.box(0.07, 0.33, bar - 0.02, bar + 0.02, 0.82, 0.9, "painted", { tint: [1.6, 0.8, 0.15] });
  // The till: a case, its screen leaning back toward the customer, and the card reader.
  const t0 = -h + 0.08;
  const t1 = t0 + 0.36;
  L.box(-0.34, -0.06, t0, t1, 0.95, 1.08, "painted", { tint: [0.3, 0.3, 0.33] });
  L.box(-0.26, -0.22, t0, t1, 1.08, 1.3, "painted", { tint: [0.25, 0.25, 0.28] });
  L.poly([[-0.06, t0 + 0.02, 1.08], [-0.06, t1 - 0.02, 1.08], [-0.2, t1 - 0.02, 1.28], [-0.2, t0 + 0.02, 1.28]], [1, 0, 1], "paper", { glow: 1.4, tint: [0.5, 1.3, 0.9] });
  L.box(0.16, 0.3, -h + 0.12, -h + 0.26, 0.95, 1.02, "painted", { tint: [0.3, 0.3, 0.33] });
  L.poly([[0.16, -h + 0.14, 1.021], [0.3, -h + 0.14, 1.021], [0.3, -h + 0.24, 1.021], [0.16, -h + 0.24, 1.021]], [0, 0, 1], "paper", { glow: 1.2, tint: [0.6, 1.2, 1.4] });
  // The bag rack: two steel uprights with two white bags hung from a rail, at the far end of the desk.
  for (const r of [h - 0.34, h - 0.1]) L.box(-0.3, -0.28, r - 0.01, r + 0.01, 0.95, 1.22, "steel", { tint: STEEL });
  L.box(-0.31, -0.27, h - 0.34, h - 0.1, 1.2, 1.22, "steel", { tint: STEEL });
  for (const r of [h - 0.29, h - 0.2]) L.box(-0.3, -0.26, r - 0.03, r + 0.03, 0.97, 1.19, "paper", { tint: [1.2, 1.2, 1.15] });
}

/** A stack of shopping baskets on a steel stand: four baskets, red and blue in turn, each nested 17 cm above the last, a handle over the top one. */
export function basketStack(g: Geo, it: Item): void {
  const L = g.at(it.s, it.d, it.face);
  L.box(-0.18, 0.18, -0.18, 0.18, 0, 0.04, "steel", { tint: DARK });
  L.box(-0.015, 0.015, -0.015, 0.015, 0.04, 0.8, "steel", { tint: STEEL });
  const cols: readonly Rgb[] = [[1.9, 0.2, 0.2], [0.2, 0.4, 1.9]];
  const flip = hash01(it.id * 19 + g.seed, 63) < 0.5 ? 0 : 1;
  for (let k = 0; k < 4; k++) {
    const y0 = 0.1 + 0.17 * k;
    L.frustum(0, 0, y0, y0 + 0.24, 0.13, 0.19, 8, "painted", { tint: cols[(k + flip) % 2] as Rgb }, true, false);
  }
  L.tubeR(0, 0.87, -0.17, 0.17, 0.008, 4, "steel", { tint: STEEL });
}

/**
 * A cork notice board: a timber frame 3 cm deep, a cork face, and papers and cards in pale tints, 5 to 9 of them in a grid of 3 by 3 cells (each in its own cell, at a hash's place in it, so none lies over another), a strip of grey on the
 * larger ones and a red pin at each one's head. No lettering beyond the painted strips.
 */
export function noticeBoard(g: Geo, dc: Decor): void {
  const L = g.at(dc.s, dc.d, dc.face);
  const w = dc.w / 2;
  const y0 = dc.y - dc.h / 2;
  const y1 = dc.y + dc.h / 2;
  const key = dc.id * 5 + g.seed;
  L.box(0, 0.03, -w, w, y0, y1, "dark_wood", { tint: [0.9, 0.9, 0.9] });
  L.poly([[0.035, -w + 0.04, y0 + 0.04], [0.035, w - 0.04, y0 + 0.04], [0.035, w - 0.04, y1 - 0.04], [0.035, -w + 0.04, y1 - 0.04]], [1, 0, 0], "painted", { tint: [1.0, 0.7, 0.4] });
  const TINTS: readonly Rgb[] = [[1.25, 1.25, 1.15], [1.15, 1.3, 1.4], [1.4, 1.25, 1.0], [1.4, 1.15, 1.2], [1.1, 1.4, 1.15]];
  const count = 5 + Math.floor(hash01(key, 52) * 5);
  const cw = (2 * w - 0.14) / 3;
  const ch = (dc.h - 0.14) / 3;
  let placed = 0;
  for (let cell = 0; cell < 9 && placed < count; cell++) {
    // Cells are taken in the hash's order from a start, so that which are empty differs between boards.
    const c = (cell + Math.floor(hash01(key, 64) * 9)) % 9;
    const col = c % 3;
    const row = Math.floor(c / 3);
    const pw = Math.min(cw - 0.03, 0.12 + 0.08 * hash01(key + c, 65));
    const ph = Math.min(ch - 0.04, 0.14 + 0.1 * hash01(key + c, 66));
    const r = -w + 0.07 + col * cw + (cw - pw) * hash01(key + c, 67);
    const y = y0 + 0.07 + row * ch + (ch - ph) * hash01(key + c, 68);
    const t = TINTS[Math.floor(hash01(key + c, 69) * TINTS.length)] as Rgb;
    L.poly([[0.039, r, y], [0.039, r + pw, y], [0.039, r + pw, y + ph], [0.039, r, y + ph]], [1, 0, 0], "paper", { tint: t });
    if (ph > 0.17) L.poly([[0.043, r + 0.015, y + ph * 0.4], [0.043, r + pw - 0.015, y + ph * 0.4], [0.043, r + pw - 0.015, y + ph * 0.4 + 0.008], [0.043, r + 0.015, y + ph * 0.4 + 0.008]], [1, 0, 0], "painted", { tint: [0.4, 0.4, 0.4] });
    const pr = r + pw / 2;
    const py = y + ph - 0.03;
    L.poly([[0.047, pr - 0.008, py - 0.008], [0.047, pr + 0.008, py - 0.008], [0.047, pr + 0.008, py + 0.008], [0.047, pr - 0.008, py + 0.008]], [1, 0, 0], "painted", { tint: [1.4, 0.1, 0.08] });
    placed++;
  }
}
