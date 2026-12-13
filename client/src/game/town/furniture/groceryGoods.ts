/**
 * What the grocery's shelves, chiller and bins are stocked with, drawn small: packs (a front, a top and a side, a label band across the front), tins (the front half of a six-sided
 * prism), bottles (a tin with a neck and a cap) and the produce's rounded pieces. The back of a pack is never seen (it stands against the gondola's back board), so it is not laid:
 * a pack is 12 to 16 vertices, a tin 16 to 20, a bottle 28.
 *
 * Every function takes the item's own frame (`Local`: `f` the way it faces, `r` across, `y` up) and `s`, 1 or -1, the way the goods face along `f`.
 */
import { hash01, type Rgb } from "../meshBuilder.js";
import type { Local } from "./kit.js";

/** The shops' four palette colours (the walls' wainscots of `sim/inside/designs/aisle.ts`), by the palette the item is given. */
const PANELS: readonly Rgb[] = [[0.3, 0.45, 0.35], [0.2, 0.27, 0.5], [0.62, 0.2, 0.2], [0.72, 0.58, 0.38]];
export function panelOf(n: number): Rgb {
  return PANELS[Math.min(3, Math.max(0, Math.floor(n)))] as Rgb;
}
export const scale = (c: Rgb, k: number): Rgb => [c[0] * k, c[1] * k, c[2] * k];
/** Cream enamel, white enamel, a dark grey enamel and the pale metal of a tin's lid, as multiples of `painted`'s albedo. */
export const CREAM: Rgb = [1.55, 1.5, 1.38];
export const WHITE: Rgb = [1.6, 1.6, 1.62];
export const GREY: Rgb = [0.4, 0.4, 0.43];
export const LID: Rgb = [1.4, 1.4, 1.45];

const lum = (c: Rgb): number => c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11;
/** A label band's colour against a body's: pale on a dark one and dark on a pale one. */
const bandOf = (c: Rgb): Rgb => (lum(c) > 0.9 ? [0.25, 0.25, 0.3] : [1.7, 1.65, 1.5]);

type P = readonly [number, number, number];

/** A pack: its front, its top and its right side, from `fFront` back by `deep`, and (unless `band` is null) a label band across the front. */
export function pack(L: Local, s: 1 | -1, fFront: number, deep: number, r0: number, r1: number, y0: number, y1: number, col: Rgb, band: Rgb | null, side = true, turn = 0): void {
  const fb = fFront - s * deep;
  // Turned a few degrees about the pack's middle (drawing only).
  const cf = (fFront + fb) / 2;
  const cr = (r0 + r1) / 2;
  const ca = Math.cos(turn);
  const sa = Math.sin(turn);
  const T = (q: readonly [number, number, number]): [number, number, number] => (turn === 0 ? [q[0], q[1], q[2]] : [cf + (q[0] - cf) * ca - (q[1] - cr) * sa, cr + (q[0] - cf) * sa + (q[1] - cr) * ca, q[2]]);
  L.g.out.solid(() => {
    L.poly([T([fFront, r0, y0]), T([fFront, r1, y0]), T([fFront, r1, y1]), T([fFront, r0, y1])], [s, 0, 0], "painted", { tint: col });
    L.poly([T([fb, r0, y1]), T([fFront, r0, y1]), T([fFront, r1, y1]), T([fb, r1, y1])], [0, 0, 1], "painted", { tint: scale(col, 1.1) });
    if (side) L.poly([T([fb, r1, y0]), T([fFront, r1, y0]), T([fFront, r1, y1]), T([fb, r1, y1])], [0, 1, 0], "painted", { tint: scale(col, 0.75) });
    if (band !== null) {
      const h = y1 - y0;
      const f = fFront + s * 0.002;
      L.poly([T([f, r0 + 0.005, y0 + h * 0.3]), T([f, r1 - 0.005, y0 + h * 0.3]), T([f, r1 - 0.005, y0 + h * 0.62]), T([f, r0 + 0.005, y0 + h * 0.62])], [s, 0, 0], "painted", { tint: band });
    }
  });
}

/** The front half of an upright six-sided prism about (`fc`, `rc`) from `y0` to `y1` (3 side faces and a top), `rad` at its foot and `rad1` at its head: a tin, a bottle's body, a piece of fruit. */
export function half(L: Local, s: 1 | -1, fc: number, rc: number, y0: number, y1: number, rad: number, rad1: number, col: Rgb, top: Rgb, band: Rgb | null): void {
  const A = [-90, -30, 30, 90].map((d) => (d * Math.PI) / 180);
  const lo = A.map((a): P => [fc + s * Math.cos(a) * rad, rc + Math.sin(a) * rad, y0]);
  const hi = A.map((a): P => [fc + s * Math.cos(a) * rad1, rc + Math.sin(a) * rad1, y1]);
  L.g.out.solid(() => {
    for (let i = 0; i < 3; i++) {
      const m = (A[i]! + A[i + 1]!) / 2;
      L.poly([lo[i]!, lo[i + 1]!, hi[i + 1]!, hi[i]!], [s * Math.cos(m), Math.sin(m), 0], "painted", { tint: i === 1 ? col : scale(col, 0.82) });
    }
    L.poly(hi, [0, 0, 1], "painted", { tint: top });
    if (band !== null) {
      const f = fc + s * (Math.cos(Math.PI / 6) * (rad * 0.62 + rad1 * 0.38) + 0.002);
      const w = Math.sin(Math.PI / 6) * rad * 0.9;
      const h = y1 - y0;
      L.poly([[f, rc - w, y0 + h * 0.28], [f, rc + w, y0 + h * 0.28], [f, rc + w, y0 + h * 0.62], [f, rc - w, y0 + h * 0.62]], [s, 0, 0], "painted", { tint: band });
    }
  });
}

/** A bottle: a body, a neck of the body's colour and a cap of its own, `y0` to `y0` + 0.2 at the most. */
export function bottle(L: Local, s: 1 | -1, fc: number, rc: number, y0: number, h: number, col: Rgb, cap: Rgb): void {
  half(L, s, fc, rc, y0, y0 + h, 0.03, 0.027, col, scale(col, 1.1), null);
  L.g.out.solid(() => {
    const f = fc + s * 0.004;
    L.poly([[f, rc - 0.011, y0 + h], [f, rc + 0.011, y0 + h], [f, rc + 0.011, y0 + h + 0.04], [f, rc - 0.011, y0 + h + 0.04]], [s, 0, 0], "painted", { tint: scale(col, 0.9) });
    L.poly([[f, rc - 0.013, y0 + h + 0.04], [f, rc + 0.013, y0 + h + 0.04], [f, rc + 0.013, y0 + h + 0.06], [f, rc - 0.013, y0 + h + 0.06]], [s, 0, 0], "painted", { tint: cap });
  });
}

/** One board of goods: what a gondola's board, a chiller's shelf holds along `r0` to `r1` with its fronts at `fFront`, as packs, runs of tins and bottles by `lean` (0 packs, 1 tins and jars, 2 both), with a gap now and then. */
export type Board = { readonly s: 1 | -1; readonly fFront: number; readonly deepMax: number; readonly r0: number; readonly r1: number; readonly yb: number; readonly zone: number; readonly key: number; readonly pal: readonly Rgb[]; readonly lean: number; readonly gapP?: number };

export function stockBoard(L: Local, o: Board): void {
  let r = o.r0;
  let i = 0;
  const pick = (at: number): Rgb => o.pal[Math.floor(hash01(at, 72) * o.pal.length)] as Rgb;
  while (r < o.r1 - 0.05 && i < 40) {
    const at = o.key + i * 17;
    i++;
    if (hash01(at, 70) < (o.gapP ?? 0.08)) {
      r += 0.1 + 0.1 * hash01(at, 71);
      continue;
    }
    const t = hash01(at, 73);
    const kind = o.lean === 0 ? 0 : o.lean === 1 ? (t < 0.3 ? 1 : t < 0.42 ? 2 : 0) : t < 0.75 ? 0 : t < 0.92 ? 1 : 2;
    const col = pick(at);
    if (kind === 0) {
      const w = Math.min(0.1 + 0.12 * hash01(at, 74), o.r1 - r);
      const h = o.zone * (0.55 + 0.4 * hash01(at, 75));
      pack(L, o.s, o.fFront, Math.min(o.deepMax, 0.07 + 0.11 * hash01(at, 76)), r, r + w, o.yb, o.yb + h, col, hash01(at, 77) < 0.8 ? bandOf(col) : null, hash01(at, 81) < 0.25, hash01(at, 145) < 0.15 ? (hash01(at, 146) - 0.5) * 0.15 : 0);
      r += w + 0.012;
    } else if (kind === 1) {
      // A run of tins seen from the front: one quad with a divider line between each pair, and a pale lid strip along its top.
      const n = 2 + Math.floor(hash01(at, 78) * 2);
      const h = 0.075 + 0.05 * hash01(at, 79);
      const w = Math.min(0.07 * n, o.r1 - r);
      const f = o.fFront - o.s * 0.04;
      L.g.out.solid(() => {
        L.poly([[f, r, o.yb], [f, r + w, o.yb], [f, r + w, o.yb + h], [f, r, o.yb + h]], [o.s, 0, 0], "painted", { tint: col });
        L.poly([[f - o.s * 0.06, r, o.yb + h], [f, r, o.yb + h], [f, r + w, o.yb + h], [f - o.s * 0.06, r + w, o.yb + h]], [0, 0, 1], "painted", { tint: LID });
        for (let k = 1; k < n && k * 0.07 < w; k++) {
          const x = r + k * 0.07;
          const ff = f + o.s * 0.002;
          L.poly([[ff, x - 0.002, o.yb], [ff, x + 0.002, o.yb], [ff, x + 0.002, o.yb + h], [ff, x - 0.002, o.yb + h]], [o.s, 0, 0], "painted", { tint: bandOf(col) });
        }
      });
      r += w + 0.012;
    } else {
      // Two bottles: a body, a neck and a cap each, as flat shapes.
      const h = 0.12 + 0.05 * hash01(at, 80);
      const cap = pick(at + 7);
      const f = o.fFront - o.s * 0.04;
      L.g.out.solid(() => {
        for (let k = 0; k < 2 && r + 0.065 < o.r1; k++) {
          const rc = r + 0.03;
          L.poly([[f, rc - 0.03, o.yb], [f, rc + 0.03, o.yb], [f, rc + 0.027, o.yb + h], [f, rc - 0.027, o.yb + h]], [o.s, 0, 0], "painted", { tint: col });
          L.poly([[f, rc - 0.011, o.yb + h], [f, rc + 0.011, o.yb + h], [f, rc + 0.011, o.yb + h + 0.04], [f, rc - 0.011, o.yb + h + 0.04]], [o.s, 0, 0], "painted", { tint: scale(col, 0.9) });
          L.poly([[f, rc - 0.013, o.yb + h + 0.04], [f, rc + 0.013, o.yb + h + 0.04], [f, rc + 0.013, o.yb + h + 0.06], [f, rc - 0.013, o.yb + h + 0.06]], [o.s, 0, 0], "painted", { tint: cap });
          r += 0.066;
        }
      });
      r += 0.012;
    }
  }
}

/** A piece of produce: a rounded lump about (`fc`, `rc`) standing on `y0`, `rad` across and 1.2 times as high, its head narrower. */
export function piece(L: Local, fc: number, rc: number, y0: number, rad: number, col: Rgb): void {
  half(L, 1, fc, rc, y0, y0 + rad * 1.2, rad, rad * 0.55, col, scale(col, 1.12), null);
}
