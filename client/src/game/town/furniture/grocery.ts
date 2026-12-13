/**
 * What the grocery (`sim/inside/designs/aisle.ts`) is made of: the gondola shelf (cream enamel uprights and boards, end panels and a header in the shop's palette colour, rows of small packs, tins and bottles with a pale price strip along each
 * board), the produce bin of tilted wooden crates each heaped with one colour of fruit or vegetable, the chiller wall (dark door frames, glass, a lit inside of shelves of bottles and cartons, a coloured fascia), the checkout (a pale laminate
 * desk with the till and its lit screen facing the keeper, a dark belt with ribs between rails, a divider bar, a card reader and a bag stand), the stack of shopping baskets, and the cork notice board with its papers.
 * Real sizes: a gondola 1.7 m high with five boards 36 cm apart, a produce bin 0.85 m at its back and 0.55 m at its front, a chiller 2.1 m high, the checkout's desk at 0.95 m and its belt at 0.82 m, a basket 0.24 m high.
 * The goods (`groceryGoods.ts`) are drawn front and top only, and the room's hung things (`groceryCeiling.ts`) are the strip lights and the aisle signs.
 *
 * Every piece of shelving and cabinet is painted enamel (`painted`), not the steel layer, which is rust-stained. The palette an item is given (its last number: a shelf's `p3`, a chiller's and a checkout's `p1`) picks the colour of its panels, 0 to 3 as the room's.
 */
import type { Decor, Item } from "../../../sim/inside/design.js";
import { hash01, type Rgb } from "../meshBuilder.js";
import { CREAM, GREY, LID, WHITE, bottle, panelOf, pack, piece, scale, stockBoard } from "./groceryGoods.js";
import { hangingScale, hotCase, marketStands, register, showcase } from "./groceryCounter.js";
import type { Geo } from "./kit.js";

/** The packs' colours, as a multiple of `painted`'s albedo: dry goods in warm colours, tins and jars in cool ones. */
const WARM: readonly Rgb[] = [[1.7, 0.35, 0.25], [1.6, 1.05, 0.3], [1.2, 0.55, 0.2], [0.55, 0.32, 0.18], [1.5, 1.35, 1.05], [1.2, 0.8, 0.5]];
const COOL: readonly Rgb[] = [[0.25, 0.5, 1.6], [0.3, 1.2, 0.5], [1.3, 1.3, 1.35], [0.85, 0.9, 0.95], [0.2, 0.75, 0.9], [1.5, 0.4, 0.5]];
/** Apples, oranges, lettuce, lemons and potatoes. */
const PRODUCE: readonly Rgb[] = [[1.9, 0.3, 0.2], [1.9, 1.0, 0.2], [0.6, 1.5, 0.3], [1.9, 1.6, 0.3], [1.1, 0.72, 0.4]];

/** How deep an end-cap bay is, metres along the gondola. */
const CAP = 0.22;

/** The heights of the gondola's five boards: the lowest 12 cm up on a plinth, the rest 36 cm apart. */
const LEVELS: readonly number[] = [0.12, 0.48, 0.84, 1.2, 1.56];
/** The market's lower free gondola (1.5 m, four shelves), the mercantile's low wooden one (1.4 m, three) and its tall wall shelving (2.4 m, six). */
const LOW: readonly number[] = [0.12, 0.45, 0.78, 1.11, 1.44];
const LOW_WOOD: readonly number[] = [0.15, 0.6, 1.05, 1.4];
const TALL: readonly number[] = [0.12, 0.5, 0.88, 1.26, 1.64, 2.02, 2.4];
/** Stained dark wood, as a multiple of `dark_wood`'s albedo. */
const WOOD: Rgb = [1.9, 1.7, 1.55];

/**
 * A gondola shelf: a plinth, an end panel at each end in the shop's colour, a cream back board, five cream boards, a header board in the shop's colour and, on each of the four lower boards, a row of goods (packs, tins and bottles of
 * different size and colour, a gap here and there) with a pale price strip along the board's front. `p0` its length, `p1` 1 for one against a wall (goods on its front only, 0.44 m deep), `p2` the stock (0 dry goods in warm colours, 1 tins and jars
 * in cool ones, 2 both), `p3` the palette.
 */
export function groceryShelf(g: Geo, it: Item): void {
  const L = g.at(it.s, it.d, it.face);
  const len = it.p[0] ?? 2;
  const single = it.p[1] === 1;
  const lean = it.p[2] ?? 2;
  const merc = it.p[5] === 0;
  const chalk = (c: Rgb): Rgb => [c[0] * 0.55 + 0.7, c[1] * 0.55 + 0.7, c[2] * 0.55 + 0.7];
  const panel = merc ? WOOD : chalk(scale(panelOf(it.p[3] ?? 0), 1.45));
  // The enamel's material and colours (the market's), or stained dark wood's (the mercantile's).
  const mat = merc ? "dark_wood" : "painted";
  const body: Rgb = merc ? WOOD : CREAM;
  // Tall wall shelving only down the side walls (the back wall's carries the shop's board).
  const tall = merc && single && it.face.d === 0;
  const levels = merc ? (tall ? TALL : single ? LEVELS : LOW_WOOD) : single ? LEVELS : LOW;
  const top = levels[levels.length - 1] as number;
  const h = len / 2;
  const ha = single ? 0.22 : 0.3;
  const pal = lean === 0 ? WARM : lean === 1 ? COOL : [...WARM, ...COOL];
  const key = it.id * 7 + g.seed;
  // An end-cap display (`p4` 1) on the end that looks toward the front of the room (`d` falling): the last `CAP` metres of the gondola's length are a bay open at its end (the market's), or a produce crate (the mercantile's).
  const capEnd = it.p[4] === 1 && it.face.d === 0 && !single ? (it.face.s > 0 ? -1 : 1) : 0;
  const rl = capEnd < 0 ? -h + CAP : -h;
  const rh = capEnd > 0 ? h - CAP : h;
  L.box(-ha + 0.02, ha - 0.02, -h, h, 0, 0.1, mat, { tint: merc ? scale(WOOD, 0.7) : GREY });
  for (const r of [rl, rh - 0.03]) L.box(-ha, ha, r, r + 0.03, 0.1, top + 0.06, mat, { tint: panel });
  const back: Rgb = merc ? scale(WOOD, 0.85) : [1.3, 1.25, 1.15];
  if (single) L.box(-ha, -ha + 0.02, rl + 0.03, rh - 0.03, 0.1, top + 0.06, mat, { tint: back });
  else L.box(-0.01, 0.01, rl + 0.03, rh - 0.03, 0.1, top + 0.06, mat, { tint: back });
  for (const y of levels) L.box(-ha + 0.02, ha - 0.02, rl + 0.03, rh - 0.03, y, y + 0.025, mat, { tint: body });
  if (!merc) L.box(-ha, ha, rl, rh, top + 0.06, top + 0.12, "painted", { tint: scale(panel, 1.15) });
  const rows = levels.length - 1;
  // The far wall's shelving (facing the front) is stocked more thinly: it is seen from the door at a distance.
  const far = single && it.face.d !== 0;
  for (const sgn of single ? [1] : [1, -1]) {
    const salt = sgn > 0 ? 0 : 977;
    const front = sgn * (ha - 0.019);
    const edge = single ? ha - 0.03 : ha - 0.04;
    for (let z = 0; z < rows; z++) {
      const y = levels[z] as number;
      // Hand-lettered price cards along the board's front edge at irregular spacing, each a small pale card with a dark scrawl; about every third group has a larger yellow or orange sale card.
      for (let r = rl + 0.1, i = 0; r < rh - 0.2; i++) {
        const at = key + z * 53 + i * 11 + salt;
        const sale = hash01(at, 141) < 0.33;
        const cw = sale ? 0.11 : 0.065;
        const ch = sale ? 0.07 : 0.04;
        const c: Rgb = sale ? (hash01(at, 142) < 0.5 ? [1.8, 1.6, 0.3] : [1.9, 1.0, 0.25]) : [1.6, 1.6, 1.5];
        // A card stands on the board's edge: its back is never seen.
        L.g.out.solid(() => {
          L.poly([[front, r, y - 0.005 + 0.005 * hash01(at, 143)], [front, r + cw, y], [front, r + cw, y + ch], [front, r, y + ch - 0.004]], [sgn, 0, 0], merc ? "paper" : "painted", { tint: c });
          L.poly([[front + sgn * 0.0015, r + 0.012, y + ch * 0.35], [front + sgn * 0.0015, r + cw - 0.012, y + ch * 0.35], [front + sgn * 0.0015, r + cw - 0.012, y + ch * 0.55], [front + sgn * 0.0015, r + 0.012, y + ch * 0.55]], [sgn, 0, 0], "painted", { tint: [0.2, 0.2, 0.22] });
        });
        r += 0.22 + 0.5 * hash01(at, 144);
      }
      stockBoard(L, { s: sgn as 1 | -1, fFront: sgn * edge, deepMax: single ? 0.17 : 0.2, r0: rl + 0.07, r1: rh - 0.07, yb: y + 0.025, zone: (levels[z + 1] as number) - 0.01 - (y + 0.025), key: key + z * 131 + salt, pal, lean, gapP: z === 0 ? (far ? 0.7 : 0.4) : z >= rows - 2 ? 0.04 : far ? 0.2 : 0.08 });
    }
  }
  // On the top of the mercantile's wall shelving: galvanised tubs, kerosene lamps, cast-iron pans and enamel pots.
  if (tall) {
    const ytop = top + 0.06;
    for (let r = rl + 0.25, i = 0; r < rh - 0.2; r += 0.3 + 0.2 * hash01(key + i * 5, 90), i++) {
      const t = Math.floor(hash01(key + i * 3, 91) * 4);
      if (t === 0) L.frustum(0.0, r, ytop, ytop + 0.16, 0.13, 0.17, 6, "painted", { tint: [1.4, 1.4, 1.45] }, true, true);
      else if (t === 1) {
        L.frustum(0, r, ytop, ytop + 0.1, 0.07, 0.05, 5, "painted", { tint: [0.5, 0.5, 0.5] });
        L.frustum(0, r, ytop + 0.1, ytop + 0.25, 0.04, 0.04, 5, "paper", { glow: 0.7, tint: [1.3, 1.2, 0.8] });
      } else if (t === 2) L.frustum(0, r, ytop, ytop + 0.07, 0.12, 0.14, 6, "painted", { tint: [0.25, 0.25, 0.27] });
      else L.frustum(0, r, ytop, ytop + 0.17, 0.09, 0.08, 6, "painted", { tint: hash01(key + i, 92) < 0.5 ? [0.3, 0.5, 1.5] : [1.5, 1.4, 1.1] });
    }
  }
  if (capEnd === 0) return;
  const out = capEnd < 0 ? { s: it.face.d, d: -it.face.s } : { s: -it.face.d, d: it.face.s };
  const E = g.at(it.s, it.d, out);
  const w = ha - 0.03;
  if (merc) {
    // A produce crate at the end of the run: slatted timber sides, filled with potatoes or onions.
    E.box(h - CAP + 0.02, h, -w, w, 0, 0.3, "dark_wood", { tint: [1.8, 1.5, 1.3] });
    const col: Rgb = hash01(key + 4002, 93) < 0.5 ? [1.1, 0.72, 0.4] : [1.5, 0.9, 0.3];
    for (let j = 0; j < 4; j++) piece(E, h - CAP / 2 - 0.0, -w + 0.1 + j * ((2 * w - 0.2) / 3), 0.3, 0.06, col);
    return;
  }
  // The bay: two cheeks in the shop's colour, two short cream shelves between them, goods on them facing out of the end; drawn in a frame that faces along the end.
  for (const sg of [-1, 1]) E.box(h - CAP, h, sg * w - 0.015, sg * w + 0.015, 0.1, 1.45, "painted", { tint: panel });
  [0.55, 1.05].forEach((y, k) => {
    E.box(h - CAP + 0.03, h, -w, w, y, y + 0.025, "painted", { tint: CREAM });
    stockBoard(E, { s: 1, fFront: h - 0.03, deepMax: 0.15, r0: -w + 0.03, r1: w - 0.03, yb: y + 0.025, zone: 0.36, key: key + 4001 + k * 131, pal, lean });
  });
}

/**
 * A produce bin: a back board, a lower front board, sloped end boards and a divider every half metre, with a sloped bed of timber from 0.80 m at its back to 0.55 m at its front, so that each crate stands tilted toward the customer,
 * heaped with many small rounded pieces of one colour (apple red, green, orange, lemon yellow, potato brown), a different colour in each crate. `p0` its length.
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
  const first = Math.floor(hash01(key, 56) * PRODUCE.length);
  for (let k = 0; k < crates; k++) {
    const col = PRODUCE[(first + k * 2) % PRODUCE.length] as Rgb;
    const rc = -h + 0.05 + (k + 0.5) * cw;
    // Four rows down the slope, each as wide as the crate allows; the two at the back a second layer deep.
    const rad = 0.052;
    const per = Math.max(2, Math.floor((cw - 0.04) / (2 * rad * 0.95)));
    for (const [row, f] of [-0.28, -0.12, 0.04, 0.2].entries()) {
      for (let j = 0; j < per; j++) {
        const at = key + k * 97 + row * 13 + j;
        const rr = rc + (j - (per - 1) / 2) * ((cw - 0.04 - 2 * rad) / Math.max(1, per - 1)) + (hash01(at, 57) - 0.5) * 0.012;
        const v = 0.88 + 0.24 * hash01(at, 58);
        const y = bed(f) - 0.01;
        piece(L, f + (hash01(at, 59) - 0.5) * 0.02, rr, y, rad, [col[0] * v, col[1] * v, col[2] * v]);
        if (row < 2 && j % 2 === 0) piece(L, f + 0.05, rr + 0.025, y + 0.05, rad * 0.9, [col[0] * 1.05, col[1] * 1.05, col[2] * 1.05]);
      }
    }
  }
}

/**
 * A chiller wall: a white cabinet 0.8 m deep with a fascia along the top in the shop's colour (a lit strip on it), its back lined with a cold-blue light and its five pale shelves lit, each with bottles and cartons, and across the front
 * a glass door for each 0.75 m (clear glass as `glass.ts` draws it) in a dark frame with a handle. `p0` its length, `p1` the palette.
 */
export function chillerWall(g: Geo, it: Item): void {
  const L = g.at(it.s, it.d, it.face);
  const len = it.p[0] ?? 2.4;
  const h = len / 2;
  const key = it.id * 11 + g.seed;
  const doors = Math.max(1, Math.round(len / 0.75));
  const dw = len / doors;
  const fascia = scale(panelOf(it.p[1] ?? 0), 1.6);
  const FRAME: Rgb = [0.3, 0.3, 0.33];
  L.box(-0.4, 0.4, -h, h, 0, 0.14, "painted", { tint: GREY });
  L.box(-0.4, -0.34, -h, h, 0.14, 2.0, "painted", { tint: WHITE });
  for (const r of [-h, h - 0.04]) L.box(-0.4, 0.4, r, r + 0.04, 0.14, 2.1, "painted", { tint: WHITE });
  L.box(-0.4, 0.4, -h, h, 2.0, 2.1, "painted", { tint: WHITE });
  // The fascia along the top: a board in the shop's colour over the doors, with a lit pale strip across it.
  L.box(0.36, 0.43, -h, h, 1.94, 2.1, "painted", { tint: fascia }, true, false);
  L.poly([[0.432, -h + 0.08, 2.0], [0.432, h - 0.08, 2.0], [0.432, h - 0.08, 2.06], [0.432, -h + 0.08, 2.06]], [1, 0, 0], "paper", { glow: 1.4, tint: [1.2, 1.25, 1.3] });
  // The cabinet's own cold light on its back, and a lit strip under the fascia.
  L.poly([[-0.335, -h + 0.04, 0.2], [-0.335, h - 0.04, 0.2], [-0.335, h - 0.04, 1.93], [-0.335, -h + 0.04, 1.93]], [1, 0, 0], "painted", { glow: 1.5, tint: [0.7, 1.0, 1.4] });
  L.poly([[0.358, -h + 0.04, 1.93], [0.358, h - 0.04, 1.93], [0.358, h - 0.04, 1.94], [0.358, -h + 0.04, 1.94]], [1, 0, 0], "paper", { glow: 1.6, tint: [1.2, 1.25, 1.3] });
  const shelves = [0.45, 0.8, 1.15, 1.5];
  for (const y of shelves) {
    L.box(-0.34, 0.34, -h + 0.04, h - 0.04, y, y + 0.02, "painted", { tint: WHITE });
    L.poly([[0.341, -h + 0.04, y], [0.341, h - 0.04, y], [0.341, h - 0.04, y + 0.02], [0.341, -h + 0.04, y + 0.02]], [1, 0, 0], "paper", { glow: 1.1, tint: [1.2, 1.25, 1.3] });
  }
  // Bottles and cartons, in rows along each shelf and on the cabinet's floor: milk and juice cartons (a pack with a cap), water and soft drink bottles.
  const rows = [0.16, ...shelves.map((y) => y + 0.02)];
  const GOODS: readonly Rgb[] = [[1.5, 1.5, 1.6], [0.25, 0.5, 1.6], [1.9, 1.0, 0.2], [0.3, 1.2, 0.5], [1.5, 1.4, 1.1], [1.7, 0.35, 0.25]];
  rows.forEach((yb, z) => {
    for (let d = 0; d < doors; d++) {
      let r = -h + d * dw + 0.07;
      const end = -h + (d + 1) * dw - 0.06;
      for (let i = 0; r < end - 0.06; i++) {
        const at = key + z * 61 + d * 29 + i * 7;
        if (hash01(at, 58) < 0.2) {
          r += 0.12;
          continue;
        }
        const col = GOODS[Math.floor(hash01(at, 59) * GOODS.length)] as Rgb;
        if (hash01(at, 60) < 0.65) {
          const w = Math.min(0.09, end - r);
          const ht = 0.2 + 0.06 * hash01(at, 61);
          pack(L, 1, 0.3, 0.12, r, r + w, yb, yb + ht, col, [1.7, 1.7, 1.65], false);
          pack(L, 1, 0.3, 0.05, r + 0.012, r + w - 0.012, yb + ht, yb + ht + 0.03, [0.3, 0.3, 0.33], null, false);
          r += w + 0.012;
        } else {
          bottle(L, 1, 0.26, r + 0.03, yb, 0.16 + 0.06 * hash01(at, 62), col, GOODS[Math.floor(hash01(at, 63) * GOODS.length)] as Rgb);
          r += 0.075;
        }
      }
    }
  });
  // The doors: a dark frame round each, a pane of clear glass, a handle on the edge.
  L.box(0.36, 0.4, -h, -h + 0.03, 0.14, 2.0, "painted", { tint: FRAME });
  for (let d = 0; d < doors; d++) {
    const r0 = -h + d * dw;
    const r1 = r0 + dw;
    L.box(0.36, 0.4, r1 - 0.03, r1, 0.14, 2.0, "painted", { tint: FRAME });
    L.box(0.36, 0.4, r0, r1, 0.14, 0.2, "painted", { tint: FRAME }, true, false);
    L.box(0.36, 0.4, r0, r1, 1.88, 1.94, "painted", { tint: FRAME }, true, false);
    // The pane: clear, so only a short pale glint at its top corner (not `glass.ts`'s long streaks, which are the steel layer's rust-speckled texture).
    L.poly([[0.397, r1 - 0.1, 1.8], [0.397, r1 - 0.065, 1.8], [0.397, r1 - 0.045, 1.86], [0.397, r1 - 0.08, 1.86]], [1, 0, 0], "painted", { tint: [1.6, 1.7, 1.8], glow: 0.7 });
    L.box(0.4, 0.43, r1 - 0.09, r1 - 0.07, 0.8, 1.3, "painted", { tint: LID });
  }
}

/**
 * A checkout, its front facing its customers': the keeper's desk behind (pale laminate, the till on it with a lit screen leaning toward the keeper, a bag stand at the far end), and on the customers' side a belt cabinet with the
 * shop's colour as a stripe, a dark belt with pale ribs between two enamel rails, ended by a gate, a divider bar standing across it, and a card reader on the bagging end. `p0` its length, `p1` the palette.
 */
export function checkoutBelt(g: Geo, it: Item): void {
  const L = g.at(it.s, it.d, it.face);
  const len = it.p[0] ?? 2.2;
  const h = len / 2;
  const key = it.id * 17 + g.seed;
  const merc = it.p[2] === 0;
  const stripe = scale(panelOf(it.p[1] ?? 0), 1.6);
  const mat = merc ? "dark_wood" : "painted";
  const body = { tint: merc ? ([1.8, 1.5, 1.3] as Rgb) : ([1.35, 1.35, 1.4] as Rgb) };
  const top = { tint: merc ? ([2.7, 2.2, 1.8] as Rgb) : ([0.55, 0.55, 0.6] as Rgb) };
  // The desk, its top, and the bagging end across the full depth.
  L.box(-0.4, -0.02, -h, h, 0, 0.92, mat, body);
  L.box(-0.4, -0.0, -h, h, 0.92, 0.95, mat, top);
  L.box(0, 0.4, -h, -h + 0.5, 0, 0.92, mat, body);
  L.box(0, 0.4, -h, -h + 0.5, 0.92, 0.95, mat, top);
  const t0 = -h + 0.08;
  const t1 = t0 + 0.4;
  const rm = (t0 + t1) / 2;
  // `it.p[3]` is the sign of `r` toward the door (1, or -1); `u` is the place along the counter from the keeper (at 0), positive toward the door.
  const dir = it.p[3] === 1 ? 1 : -1;
  const span = (u0: number, u1: number): [number, number] => [Math.min(dir * u0, dir * u1), Math.max(dir * u0, dir * u1)];
  if (merc) {
    // The customers' side is a long worn counter at the desk's height. Along it from the end away from the door: the showcase with its jars (customers' side) and the bag stand (keeper's side); then a clear 0.9 m before the keeper (nothing above the
    // counter within 0.45 m of the keeper's place); then, toward the door, the brass register beside the keeper (keys toward the keeper, back to the customers) and the hot case on the customers' side.
    L.box(0, 0.4, -h + 0.5, h, 0, 0.92, mat, body);
    L.box(0, 0.4, -h + 0.5, h, 0.92, 0.95, mat, top);
    L.box(0.02, 0.38, -dir * (h - 0.08), -dir * h, 0.95, 0.99, "dark_wood", { tint: [2.0, 1.6, 1.3] });
    if (h - 0.04 - 0.5 >= 0.2) showcase(L, ...span(-h + 0.04, -0.5));
    const k = Math.min(1, (h - 0.5) / 0.4);
    register(L, dir * (0.5 + 0.2 * k), k);
    const u1 = Math.min(0.95, h - 0.02);
    hotCase(L, g, ...span(Math.max(0.5, u1 - 0.4), u1), key, 0.42);
    hangingScale(L, g, dir * (it.p[4] ?? -1.15));
  } else {
    // The belt: its cabinet (painted laminate with a stripe of the shop's colour), the belt itself (near black, with pale ribs), the two rails and the gate at its end.
    L.box(0, 0.4, -h + 0.5, h, 0, 0.78, "painted", body);
    L.poly([[0.401, -h + 0.5, 0.4], [0.401, h, 0.4], [0.401, h, 0.52], [0.401, -h + 0.5, 0.52]], [1, 0, 0], "painted", { tint: stripe });
    L.box(0.06, 0.34, -h + 0.52, h - 0.08, 0.78, 0.82, "ceiling_dark", { tint: [0.9, 0.9, 0.9] });
    for (let r = -h + 0.7; r < h - 0.12; r += 0.28) L.poly([[0.07, r, 0.8205], [0.33, r, 0.8205], [0.33, r + 0.018, 0.8205], [0.07, r + 0.018, 0.8205]], [0, 0, 1], "ceiling_dark", { tint: [3.2, 3.2, 3.2] });
    L.box(0.02, 0.06, -h + 0.5, h - 0.04, 0.78, 0.88, "painted", { tint: CREAM });
    L.box(0.34, 0.38, -h + 0.5, h - 0.04, 0.78, 0.88, "painted", { tint: CREAM });
    L.box(0.02, 0.38, h - 0.08, h, 0.78, 0.95, "painted", { tint: CREAM });
    const bar = -h + 0.9 + (len - 1.6) * (0.2 + 0.4 * hash01(key, 62));
    L.box(0.07, 0.33, bar - 0.02, bar + 0.02, 0.82, 0.9, "painted", { tint: [1.8, 0.8, 0.12] });
    for (const f of [0.08, 0.32]) L.box(f - 0.015, f + 0.015, bar - 0.03, bar + 0.03, 0.82, 0.84, "painted", { tint: GREY });
    // The till, beige and old: a case on the desk, a lit screen on a neck leaning toward the keeper, a pad of keys before it.
    L.box(-0.36, -0.1, t0, t1, 0.95, 1.04, "painted", { tint: [1.5, 1.35, 1.05] });
    L.box(-0.25, -0.21, rm - 0.02, rm + 0.02, 1.04, 1.1, "painted", { tint: GREY });
    L.poly([[-0.205, rm - 0.115, 1.09], [-0.205, rm + 0.115, 1.09], [-0.15, rm + 0.115, 1.3], [-0.15, rm - 0.115, 1.3]], [-1, 0, 0.3], "painted", { tint: [0.2, 0.2, 0.22] });
    L.poly([[-0.2071, rm - 0.1, 1.105], [-0.2071, rm + 0.1, 1.105], [-0.1599, rm + 0.1, 1.285], [-0.1599, rm - 0.1, 1.285]], [-1, 0, 0.3], "paper", { glow: 1.0, tint: [0.45, 1.1, 0.8] });
    L.poly([[-0.34, rm - 0.12, 1.041], [-0.2, rm - 0.12, 1.041], [-0.2, rm + 0.12, 1.041], [-0.34, rm + 0.12, 1.041]], [0, 0, 1], "painted", { tint: [1.5, 1.5, 1.55] });
    L.box(0.16, 0.3, -h + 0.12, -h + 0.26, 0.95, 1.0, "painted", { tint: [0.3, 0.3, 0.33] });
    L.poly([[0.17, -h + 0.14, 1.001], [0.29, -h + 0.14, 1.001], [0.29, -h + 0.24, 1.001], [0.17, -h + 0.24, 1.001]], [0, 0, 1], "paper", { glow: 1.4, tint: [0.6, 1.2, 1.4] });
    marketStands(L, h - 0.55, -h + 0.38);
    hotCase(L, g, t1 + 0.05, t1 + 0.45, key);
  }
  // The bag stand at the far end: a foot plate, two posts, a rail and three bags hung from it (two white, one brown). The mercantile's stands at the end away from the door.
  const sg = merc ? -dir : 1;
  L.box(-0.32, -0.06, sg * (h - 0.38), sg * (h - 0.06), 0.95, 0.97, "painted", { tint: GREY });
  for (const r of [sg * (h - 0.35), sg * (h - 0.09)]) L.box(-0.2, -0.18, r - 0.01, r + 0.01, 0.97, 1.3, "painted", { tint: CREAM });
  L.box(-0.215, -0.165, sg * (h - 0.35), sg * (h - 0.09), 1.28, 1.3, "painted", { tint: CREAM });
  const bags: readonly Rgb[] = [[1.7, 1.7, 1.65], [1.3, 0.9, 0.55], [1.7, 1.7, 1.65]];
  bags.forEach((c, k) => {
    const r = sg * (h - 0.3 + k * 0.095);
    L.box(-0.235, -0.145, r - 0.035, r + 0.035, 1.02, 1.27, "painted", { tint: c });
  });
}

/** A stack of shopping baskets on a steel stand: four baskets, red and blue in turn, each nested 17 cm above the last, a handle over the top one. */
export function basketStack(g: Geo, it: Item): void {
  const L = g.at(it.s, it.d, it.face);
  L.box(-0.18, 0.18, -0.18, 0.18, 0, 0.04, "painted", { tint: GREY });
  L.box(-0.015, 0.015, -0.015, 0.015, 0.04, 0.8, "painted", { tint: CREAM });
  const cols: readonly Rgb[] = [[1.9, 0.2, 0.2], [0.2, 0.4, 1.9]];
  const flip = hash01(it.id * 19 + g.seed, 63) < 0.5 ? 0 : 1;
  for (let k = 0; k < 4; k++) {
    const y0 = 0.1 + 0.17 * k;
    L.frustum(0, 0, y0, y0 + 0.24, 0.13, 0.19, 8, "painted", { tint: cols[(k + flip) % 2] as Rgb }, true, false);
  }
  L.tubeR(0, 0.87, -0.17, 0.17, 0.008, 4, "painted", { tint: CREAM });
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
  // A tide table down the right edge: a tall pale strip with rows of dark figures.
  const tw = 0.1;
  L.poly([[0.039, w - 0.04 - tw, y0 + 0.05], [0.039, w - 0.04, y0 + 0.05], [0.039, w - 0.04, y1 - 0.05], [0.039, w - 0.04 - tw, y1 - 0.05]], [1, 0, 0], "paper", { tint: [1.5, 1.5, 1.4] });
  for (let k = 0; k < 9; k++) L.poly([[0.042, w - 0.035 - tw, y1 - 0.09 - k * ((dc.h - 0.2) / 9)], [0.042, w - 0.045, y1 - 0.09 - k * ((dc.h - 0.2) / 9)], [0.042, w - 0.045, y1 - 0.1 - k * ((dc.h - 0.2) / 9)], [0.042, w - 0.035 - tw, y1 - 0.1 - k * ((dc.h - 0.2) / 9)]], [1, 0, 0], "painted", { tint: [0.4, 0.4, 0.4] });
  // The rest: papers and cards in a grid of 4 by 3 cells, crowded, each at its own angle and place in its cell.
  const count = 9 + Math.floor(hash01(key, 52) * 3);
  const cols = 4;
  const cw = (2 * w - 0.2 - tw) / cols;
  const ch = (dc.h - 0.14) / 3;
  let placed = 0;
  for (let cell = 0; cell < 12 && placed < count; cell++) {
    const c = (cell + Math.floor(hash01(key, 64) * 12)) % 12;
    const col = c % cols;
    const row = Math.floor(c / cols);
    const pw = Math.min(cw - 0.02, 0.1 + 0.07 * hash01(key + c, 65));
    const ph = Math.min(ch - 0.03, 0.13 + 0.1 * hash01(key + c, 66));
    const r = -w + 0.07 + col * cw + (cw - pw) * hash01(key + c, 67);
    const y = y0 + 0.07 + row * ch + (ch - ph) * hash01(key + c, 68);
    const skew = (hash01(key + c, 70) - 0.5) * 0.06;
    const t = TINTS[Math.floor(hash01(key + c, 69) * TINTS.length)] as Rgb;
    L.poly([[0.039, r, y], [0.039, r + pw, y + skew], [0.039, r + pw, y + ph + skew], [0.039, r, y + ph]], [1, 0, 0], "paper", { tint: t });
    if (ph > 0.15) L.poly([[0.043, r + 0.015, y + ph * 0.4], [0.043, r + pw - 0.015, y + ph * 0.4], [0.043, r + pw - 0.015, y + ph * 0.4 + 0.008], [0.043, r + 0.015, y + ph * 0.4 + 0.008]], [1, 0, 0], "painted", { tint: [0.4, 0.4, 0.4] });
    // The flyer with tear-off tabs: a row of small tabs along its foot.
    if (placed === 2) for (let k = 0; k < 4; k++) L.poly([[0.04, r + 0.005 + k * (pw / 4), y - 0.035], [0.04, r + (k + 1) * (pw / 4) - 0.005, y - 0.035], [0.04, r + (k + 1) * (pw / 4) - 0.005, y], [0.04, r + 0.005 + k * (pw / 4), y]], [1, 0, 0], "paper", { tint: t });
    const pr = r + pw / 2;
    const py = y + ph - 0.03;
    L.poly([[0.047, pr - 0.008, py - 0.008], [0.047, pr + 0.008, py - 0.008], [0.047, pr + 0.008, py + 0.008], [0.047, pr - 0.008, py + 0.008]], [1, 0, 0], "painted", { tint: [1.4, 0.1, 0.08] });
    placed++;
  }
}
