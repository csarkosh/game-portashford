/**
 * A mine's entrance drawn (`sim/forest/mine.ts` is where it is and what is about it, `sim/forest/mineSteps.ts` what is walked and solid): one cell's mine at two levels of detail, a pure function of its plan, in the one standing layer,
 * in the tower's and the cabin's timber (weathered, grey-brown), the cabin room's iron (`ironLook`: dark) and the mud layer for earth.
 *
 * A timber portal set into a wooded hill, boarded across, a cribbed wing each side holding the bank, a level timber apron in front on piers (and cribbing) with two rails on sleepers from under the boards to a buffer, and a small
 * cart. Never a letter, numeral, symbol, label, sign, pick, explosive, bottle, remains or light: the lantern by the cap is unlit iron and glass, and the glass is dark.
 *
 * **The boards are a group of their own** (`mineGroups`): `boards` holds the 5 to 8 boards across the opening and nothing else, so that a later stage that opens the mine may leave them out or swap them; `body` is the rest. Behind them
 * is a flat black backing 6 cm behind the boards (`BACKING`), set in the 30 cm reveal of the jambs (`JAMB_FRONT`), so that the gaps between the boards read as dark depth. The stream (`mineSlices`) lays the two groups into the one
 * standing mesh.
 *
 * **What is drawn is solid, and the reverse** (`mineSteps.ts`): the apron's top is the stand at the sill's height; the boarded opening, the jambs, the wings, the buffer's beam and the cart on the rails stand where the bars are.
 * Nothing but the tipped cart lies past the apron's outer end.
 *
 * The frame is the plan's `(s, f)` (`mine.ts`), `y` absolute. The far level is the same mine as boxes and sheets: near at most `MINE_NEAR_MOST` vertices, far at most `MINE_FAR_MOST`.
 */
import { sliceDue, type Slices } from "@csarkosh/engine/game/syncJobs";
import {
  APRON_L, APRON_W, BACKING, BOARD_T, BUFFER_F, BUFFER_T, CAP_H, CRIB_R, DECK_T, GAUGE, JAMB_BACK, JAMB_FRONT, JAMB_HALF, MOUND_BACK, MOUND_BEYOND, MOUND_OVER, OPEN_H, OPEN_W, PIER_COLS, PIER_ROWS, RAIL_TOP, SLEEPER_H, STEP_TREAD, STEPS_W, WING_DF, WING_DS, WING_END_OVER, WING_LEN, WING_STEPS, WING_THICK,
  RAMP_GRADE, THING_BARROW, THING_CABLE, THING_DRUMS, THING_LANTERN, THING_PROPS, THING_SHOVEL, type MinePlan, type MineThing,
} from "../../sim/forest/mine.js";
import { BUFFER_HALF } from "../../sim/forest/mineSteps.js";
import { MeshBuilder, hash01, type MeshArrays, type Rgb } from "../town/meshBuilder.js";
import { frameCx, type Cx, type Look } from "./cabinGeometry.js";
import { ironLook, litterLook, TOP5, SIDES } from "./cabinRoomGeometry.js";

export type MineLod = 0 | 1;
export type { MeshArrays };

/** The most vertices a mine has near and far. */
export const MINE_NEAR_MOST = 5000;
export const MINE_FAR_MOST = 200;

/** The black backing's colour: flat, nearly black. */
export const BACKING_COL: Rgb = [0.004, 0.004, 0.005];
const FAR_WOOD: Rgb = [0.34, 0.31, 0.27];
const FAR_EARTH: Rgb = [0.2, 0.15, 0.09];
const FAR_IRON: Rgb = [0.1, 0.1, 0.11];
const GLASS: Rgb = [0.04, 0.045, 0.05];
const CABLE: Rgb = [0.05, 0.045, 0.045];
const SINK = 0.03;

type P3 = readonly [number, number, number];

/** The timber of every standing face lies a little lighter than the deck's top (the same layer, tint route and flat colour as `decking`, times `LIFT`): a face in shade reads as dark as a deck in the sun if it is not. */
const LIFT = 1.3;
function timber(id: number, k = 1): Look {
  const v = (0.8 + 0.3 * hash01(id, 11)) * k * LIFT;
  return { layer: "planks_weathered", tint: [3.4 * v, 3.2 * v, 3.0 * v], colour: [0.4 * v, 0.375 * v, 0.35 * v], wear: 0.4, kind: "grime", wear2: 0.2, kind2: "moss", turned: true, shift: 2 * hash01(id, 13) };
}
/** Logs and cribbing: the same timber, not turned (it runs along the log). */
function logs(id: number): Look {
  return { ...timber(id, 0.95), turned: false };
}
/** The soil of the mound: the camp's litter (`mud`), and the stones' own layer and colour, as the camp's fire ring. */
const SOIL: Rgb = [0.2, 0.15, 0.09];
const STONE: Rgb = [0.3, 0.29, 0.26];
const stoneLook = (id: number): Look => {
  const v = 0.85 + 0.3 * hash01(id, 41);
  return { layer: "stone", tint: [1.9 * v, 1.9 * v, 1.85 * v], colour: [STONE[0] * v, STONE[1] * v, STONE[2] * v], wear: 0.15, kind: "grime", shift: 2 * hash01(id, 42) };
};
/** Decking: worn and mossy. */
function decking(id: number): Look {
  const v = 0.8 + 0.25 * hash01(id, 31);
  return { layer: "planks_weathered", tint: [3.4 * v, 3.2 * v, 3.0 * v], colour: [0.4 * v, 0.375 * v, 0.35 * v], wear: 0.45, kind: "grime", wear2: 0.2, kind2: "moss", shift: 2 * hash01(id, 32) };
}

/** A box in the mine's frame: `s0..s1`, `f0..f1`, `y0..y1` (absolute), `faces` as `Cx.box`'s `[+s, -s, +f, -f, top, bottom]`. */
function bx(c: Cx, s0: number, s1: number, f0: number, f1: number, y0: number, y1: number, look: Look | Rgb, faces: readonly boolean[] = TOP5): void {
  c.box((s0 + s1) / 2, (f0 + f1) / 2, 1, 0, (s1 - s0) / 2, (f1 - f0) / 2, y0, y1, faces, look);
}

/** A beam between two end centres `a` and `b` of the frame (`[s, f, y]`) leaning in a plane whose horizontal axis is `lateral` ("f" or "s"): half sizes `hl` along the other horizontal axis and `hn` across the beam in its plane. Six faces. */
function beam(c: Cx, a: P3, b: P3, lateral: "f" | "s", hl: number, hn: number, look: Look | Rgb, ends = true): void {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const dz = b[2] - a[2];
  const len = Math.sqrt(dx * dx + dy * dy + dz * dz);
  // The horizontal axis the beam leans in (`h`) and the lateral axis `l` (unit vectors in `(s, f)`).
  const l: readonly [number, number] = lateral === "f" ? [1, 0] : [0, 1];
  const h: readonly [number, number] = lateral === "f" ? [0, 1] : [1, 0];
  const along = dx * h[0] + dy * h[1];
  // The unit direction in the plane `(h, y)` and its perpendicular.
  const ux = along / len;
  const uy = dz / len;
  const nh = -uy;
  const ny = ux;
  const corner = (p: P3, sl: number, sn: number): P3 => [p[0] + l[0] * hl * sl + h[0] * nh * hn * sn, p[1] + l[1] * hl * sl + h[1] * nh * hn * sn, p[2] + ny * hn * sn];
  const q = [
    [corner(a, -1, -1), corner(a, 1, -1), corner(a, 1, 1), corner(a, -1, 1)],
    [corner(b, -1, -1), corner(b, 1, -1), corner(b, 1, 1), corner(b, -1, 1)],
  ] as const;
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    const out: P3 = i === 0 ? [h[0] * nh * -1, h[1] * nh * -1, -ny] : i === 1 ? [l[0], l[1], 0] : i === 2 ? [h[0] * nh, h[1] * nh, ny] : [-l[0], -l[1], 0];
    c.face([q[0][i] as P3, q[0][j] as P3, q[1][j] as P3, q[1][i] as P3], out, look);
  }
  if (ends) {
    c.face([q[1][0] as P3, q[1][1] as P3, q[1][2] as P3, q[1][3] as P3], [h[0] * ux, h[1] * ux, uy], look);
    c.face([q[0][3] as P3, q[0][2] as P3, q[0][1] as P3, q[0][0] as P3], [-h[0] * ux, -h[1] * ux, -uy], look);
  }
}

/** A prism of `n` sides standing at `(s, f)`: radius `r0` at the foot `y0`, `r1` at the top `y1`, its top shut (`topLook`) where given. */
function prism(c: Cx, s: number, f: number, n: number, r0: number, r1: number, y0: number, y1: number, look: Look | Rgb, top: Look | Rgb | null): void {
  const at = (k: number, r: number): [number, number] => {
    // A ring without trigonometry: the corners of a regular polygon from a table of eight and twelve points.
    const ring = n === 8 ? RING8 : n === 10 ? RING10 : RING12;
    const q = ring[k % n] as readonly [number, number];
    return [s + q[0] * r, f + q[1] * r];
  };
  for (let k = 0; k < n; k++) {
    const a0 = at(k, r0);
    const a1 = at(k + 1, r0);
    const b0 = at(k, r1);
    const b1 = at(k + 1, r1);
    c.face([[a0[0], a0[1], y0], [a1[0], a1[1], y0], [b1[0], b1[1], y1], [b0[0], b0[1], y1]], [(a0[0] + a1[0]) / 2 - s, (a0[1] + a1[1]) / 2 - f, 0], look);
  }
  if (top !== null) c.face(Array.from({ length: n }, (_, k): P3 => [at(k, r1)[0], at(k, r1)[1], y1]), [0, 0, 1], top);
}
const ring = (n: number): readonly (readonly [number, number])[] => Array.from({ length: n }, (_, k): readonly [number, number] => [Math.cos((2 * Math.PI * k) / n), Math.sin((2 * Math.PI * k) / n)]);
const RING8 = ring(8);
const RING10 = ring(10);
const RING12 = ring(12);

/** A wheel with its axis along `s`: centre `(s, f, y)`, radius `r`, width `w`, eight sides. */
function wheel(c: Cx, s: number, f: number, y: number, r: number, w: number, look: Look | Rgb): void {
  const pt = (k: number, ds: number): P3 => {
    const q = RING8[k % 8] as readonly [number, number];
    return [s + ds, f + q[0] * r, y + q[1] * r];
  };
  for (let k = 0; k < 8; k++) c.face([pt(k, -w / 2), pt(k + 1, -w / 2), pt(k + 1, w / 2), pt(k, w / 2)], [0, (pt(k, 0)[1] + pt(k + 1, 0)[1]) / 2 - f, (pt(k, 0)[2] + pt(k + 1, 0)[2]) / 2 - y], look);
  c.face(Array.from({ length: 8 }, (_, k) => pt(k, w / 2)), [1, 0, 0], look);
  c.face(Array.from({ length: 8 }, (_, k) => pt(7 - k, -w / 2)), [-1, 0, 0], look);
}

// ---------------------------------------------------------------------------------------------------------------- the portal and its boards

/** The jambs, the cap, the sill timber, the black backing and the reveal: everything of the portal but the boards. */
function portal(c: Cx, p: MinePlan): void {
  const v = p.variant;
  const jh = JAMB_HALF[v] as number;
  const half = OPEN_W / 2;
  const wood = timber(p.hash, 1);
  const y0 = p.sill;
  // The jambs: from the sill to the cap, a foot into the apron; the cap across them and over the opening, with the lintel's ends proud of the jambs.
  for (const sg of [-1, 1]) {
    const a = sg < 0 ? -half - 2 * jh : half;
    const b = sg < 0 ? -half : half + 2 * jh;
    bx(c, a, b, -JAMB_BACK, JAMB_FRONT, y0 - 0.02, y0 + OPEN_H, timber(p.hash + sg, 1), [true, true, true, true, false, false]);
  }
  const capH = CAP_H[v] as number;
  bx(c, -half - 2 * jh - 0.12, half + 2 * jh + 0.12, -JAMB_BACK, JAMB_FRONT + 0.04, y0 + OPEN_H, y0 + OPEN_H + capH, wood, TOP5);
  // The sill timber between the jambs, at the apron's level, and the black backing 6 cm behind the boards.
  bx(c, -half, half, -JAMB_BACK, JAMB_FRONT, y0 - 0.06, y0 + 0.03, timber(p.hash + 5, 0.9), TOP5);
  c.face([[-half, -BACKING, y0], [half, -BACKING, y0], [half, -BACKING, y0 + OPEN_H], [-half, -BACKING, y0 + OPEN_H]], [0, 1, 0], BACKING_COL);
}

/** The boards across the opening: a group of their own. Each lies in `[0, BOARD_T]` of `f`, from the sill's height; the hanging one is nailed at one end and swings down and out at the other. */
function boardsOf(c: Cx, p: MinePlan): void {
  p.boards.forEach((b, k) => {
    const look = timber(p.hash + 100 + 7 * k, 1.05 - 0.2 * hash01(p.hash, 200 + k));
    const y0 = p.sill + b.y0;
    const y1 = p.sill + b.y1;
    if (b.hang === 0) {
      bx(c, b.s0, b.s1, 0, BOARD_T, y0, y1, look, [false, false, true, false, true, true]);
      return;
    }
    // Nailed at the `held` end; the free end is turned down about it (a drop of 0.72 over 1.8 m, shortened by its cosine) and out 10 cm.
    const held = b.hang;
    const sh = held * (OPEN_W / 2);
    const sf = held * (OPEN_W / 2 - 1.8 * 0.9165);
    const drop = 0.72;
    const out = 0.1;
    const A: P3 = [sh, 0, y0];
    const B: P3 = [sh, 0, y1];
    const C: P3 = [sf, out, y1 - drop];
    const D: P3 = [sf, out, y0 - drop];
    const A2: P3 = [sh, BOARD_T, y0];
    const B2: P3 = [sh, BOARD_T, y1];
    const C2: P3 = [sf, out + BOARD_T, y1 - drop];
    const D2: P3 = [sf, out + BOARD_T, y0 - drop];
    c.face([A2, D2, C2, B2], [0, 1, 0.1], look);
    c.face([A, B, C, D], [0, -1, -0.1], look);
    c.face([B, C, C2, B2], [0, 0.2, 1], look);
    c.face([A, D, D2, A2], [0, -0.2, -1], look);
  });
}

// ---------------------------------------------------------------------------------------------------------------- the wings

/** The cap's top over the world (the portal's highest timber). */
export const capTop = (p: MinePlan): number => p.sill + OPEN_H + (CAP_H[p.variant] as number);
/** The post's outer face, `s`. */
export const postOf = (p: MinePlan): number => OPEN_W / 2 + 2 * (JAMB_HALF[p.variant] as number);
/** Where a wing's top ends over the world: `WING_END_OVER` over the ground at its outer end (never higher than the cap less 0.3). */
export const wingTopEnd = (p: MinePlan, sg: -1 | 1): number => Math.min(capTop(p) - 0.3, ((sg < 0 ? p.wingGround[0] : p.wingGround[1]) as readonly number[])[WING_STEPS] as number + WING_END_OVER);

/**
 * A wing: a retaining wall of log courses running out and forward from the post along `(sg * WING_DS, WING_DF)`; each course's top is a step of a wedge from the cap's top at the post to `wingTopEnd` at the outer end, and it
 * is cut at its inner end where the ground along the line is under it (`wingGround`): a course whose top is under the ground all along is not drawn. The courses stand from the lowest ground along the line.
 */
function wing(c: Cx, p: MinePlan, sg: -1 | 1): void {
  const top = capTop(p);
  const topEnd = wingTopEnd(p, sg);
  const g = (sg < 0 ? p.wingGround[0] : p.wingGround[1]) as readonly number[];
  const base = Math.min(p.sill - 0.4, ...g) - SINK;
  // The courses are cut so that the deck's top (the sill) lies half way up one, never at a joint: no face of a course is within a few centimetres of the deck's top, where the wing crosses the deck's edge.
  const m = Math.max(0, Math.round((p.sill - base) / (2 * (CRIB_R[p.variant] as number)) - 0.5));
  const step = (p.sill - base) / (m + 0.5);
  const courses = Math.min(30, Math.max(1, Math.ceil((top - base) / step)));
  const post = postOf(p);
  const as = sg * WING_DS;
  for (let k = 0; k < courses; k++) {
    const y0 = base + k * step;
    const y1 = Math.min(top, y0 + step - 0.012);
    const tEnd = Math.min(WING_LEN, (WING_LEN * (top - y1)) / (top - topEnd));
    let i = 0;
    while (i <= WING_STEPS && (g[i] as number) >= y1) i++;
    const tStart = i > WING_STEPS ? WING_LEN : (WING_LEN * i) / WING_STEPS;
    if (tEnd - tStart < 0.15) continue;
    const tm = (tStart + tEnd) / 2;
    c.box(sg * post + as * tm, WING_DF * tm, as, WING_DF, (tEnd - tStart) / 2, WING_THICK / 2, y0, y1, [true, tStart > 0.05, true, true, true, false], logs(p.hash + 40 * k + sg));
  }
}

/** Round lagging across the cap: four logs lying on it from the face back, under the mound. */
function lagging(c: Cx, p: MinePlan): void {
  const r = 0.08;
  const len = 2 * (postOf(p) + 0.12);
  for (let k = 0; k < 4; k++) wheel(c, 0, 0.12 - 0.17 * k, capTop(p) + r - 0.01, r, len, logs(p.hash + 330 + k));
}

/** The grid of the mound: 5 rows (back to front) by 7 columns (`-s` to `+s`), in the frame, the heights of its vertices over the world, and the columns' and rows' places. */
export function moundGrid(c: Cx, p: MinePlan): { s: number[]; f: number[][]; y: number[][] } {
  const post = postOf(p);
  const wEnd = post + WING_DS * WING_LEN;
  const xo = wEnd + MOUND_BEYOND;
  const cols = [-xo, -wEnd, -post, 0, post, wEnd, xo];
  const wedgeF = WING_DF * WING_LEN - (WING_THICK / 2) / WING_DS;
  const front = [wedgeF, wedgeF, 0.05, 0.05, 0.05, wedgeF, wedgeF];
  const top = capTop(p);
  const f: number[][] = [];
  const y: number[][] = [];
  for (let i = 0; i < 5; i++) {
    f.push(cols.map((_, j) => -MOUND_BACK + ((front[j] as number) + MOUND_BACK) * (i / 4)));
    y.push(cols.map((s, j) => {
      const ff = (f[i] as number[])[j] as number;
      const g = c.ground(s, ff) + 0.05;
      const ring = i === 0 || j === 0 || j === 6 || (i === 4 && (j < 2 || j > 4));
      if (ring) return g;
      if (i === 4) return top + 0.25;
      if (j >= 2 && j <= 4) return Math.max(g, top + MOUND_OVER);
      return Math.max(g, wingTopEnd(p, j < 3 ? -1 : 1) + MOUND_OVER);
    }));
  }
  return { s: cols, f, y };
}

/** The earth mound over the portal's top and the wings' backs, tied into the hill, with a few half-buried stones. */
function mound(c: Cx, p: MinePlan): void {
  const { s, f, y } = moundGrid(c, p);
  const rows = f.map((row, i) => row.map((ff, j): readonly [number, number, number] => c.w(s[j] as number, ff, (y[i] as number[])[j] as number)));
  const mid = c.w(0, -1.5, p.sill - 6);
  c.m.grid(rows, mid, {
    colour: (i, j) => {
      const v = 0.85 + 0.3 * hash01(p.hash + 900, i * 7 + j);
      return [SOIL[0] * v, SOIL[1] * v, SOIL[2] * v];
    },
    layer: "mud",
    tint: [0.95, 0.85, 0.72],
    uv: (i, j) => [(rows[i] as readonly (readonly [number, number, number])[])[j]?.[0] ?? 0, (rows[i] as readonly (readonly [number, number, number])[])[j]?.[2] ?? 0],
    wear: () => [0.2, "leaf"],
  });
  // Stones, half buried, on the interior vertices.
  const off = Math.floor(hash01(p.hash + 950, 1) * 15);
  for (let k = 0; k < 6; k++) {
    // Six of the fifteen interior vertices, no two the same (7 is prime to 15).
    const idx = (k * 7 + off) % 15;
    const i = 1 + Math.floor(idx / 5);
    const j = 1 + (idx % 5);
    const r = 0.18 + 0.12 * hash01(p.hash + 970, k);
    const ys = (y[i] as number[])[j] as number;
    prism(c, s[j] as number, (f[i] as number[])[j] as number, 8, r, r * 0.7, ys - 0.1, ys + 0.1 + 0.1 * hash01(p.hash + 980, k), stoneLook(p.hash + k), stoneLook(p.hash + 50 + k));
  }
}

// ---------------------------------------------------------------------------------------------------------------- the apron

/** The decking, its stringers, its piers and the cribbed end. */
function apron(c: Cx, p: MinePlan): void {
  const hw = APRON_W / 2;
  const y = p.sill;
  // Deck boards along `f`, 0.2 wide with 1 cm gaps, ends ragged by 0 to 10 cm.
  const n = 17;
  const w = APRON_W / n;
  for (let k = 0; k < n; k++) {
    const s0 = -hw + k * w + 0.005;
    const s1 = -hw + (k + 1) * w - 0.005;
    const end = APRON_L - 0.06 * hash01(p.hash, 400 + k) * (k === 0 || k === n - 1 ? 0 : 1);
    bx(c, s0, s1, 0, end, y - DECK_T, y, decking(p.hash + 11 * k), [k === n - 1, k === 0, true, false, true, false]);
  }
  // Stringers along the sides and a fascia across the end, under the deck.
  const low = Math.min(p.endGround[0], p.endGround[1], p.endGround[2]);
  const under = Math.max(y - 0.4, Math.min(y - 0.3, low + 0.2));
  for (const sg of [-1, 1]) bx(c, sg < 0 ? -hw + 0.03 : hw - 0.17, sg < 0 ? -hw + 0.17 : hw - 0.03, 0.2, APRON_L - 0.08, under, y - DECK_T, timber(p.hash + 70 + sg), [sg > 0, sg < 0, true, false, false, true]);
  bx(c, -hw + 0.06, hw - 0.06, APRON_L - 0.16, APRON_L - 0.04, under + 0.03, y - DECK_T, timber(p.hash + 73), [true, true, true, false, false, true]);
  // Piers: a post to each of the two rows' three places where the ground is a way under the deck, down 3 cm into it, with a girt across each row.
  PIER_ROWS.forEach((f, ri) => {
    PIER_COLS.forEach((s, ci) => {
      const g = (p.pierGround[ri] as readonly number[])[ci] as number;
      if (g > y - 0.45) return;
      bx(c, s - 0.08, s + 0.08, f - 0.08, f + 0.08, g - SINK, under, timber(p.hash + 90 + 3 * ri + ci, 0.9), SIDES);
    });
  });
  const girtY = under - 0.05;
  const lowestRow = Math.min(...(p.pierGround[1] as readonly number[]));
  if (lowestRow < girtY - 0.3) bx(c, -1.54, 1.54, 4.46, 4.54, girtY - 0.14, girtY, timber(p.hash + 99), [true, true, true, true, true, false]);
  // The end on cribbing: courses of logs across the end where it stands over 1.2 m and the cell says so.
  if (p.crib) {
    const r = 0.1;
    const bottom = low - SINK;
    const top = under;
    const courses = Math.min(20, Math.max(1, Math.ceil((top - bottom) / (2 * r))));
    const step = (top - bottom) / courses;
    for (let k = 0; k < courses; k++) bx(c, -hw + 0.09, hw - 0.09, APRON_L - 0.36, APRON_L - 0.16, bottom + k * step, bottom + (k + 1) * step - 0.012, logs(p.hash + 130 + k), [true, true, true, false, false, false]);
  }
}

/** The rails on sleepers, from under the boards to the buffer. */
function rails(c: Cx, p: MinePlan): void {
  const y = p.sill;
  const gauge = GAUGE[p.variant] as number;
  const iron = ironLook(p.hash);
  for (let f = 0.5; f < BUFFER_F - 0.05; f += 0.6) bx(c, -gauge / 2 - 0.22, gauge / 2 + 0.22, f - 0.06, f + 0.06, y, y + SLEEPER_H, timber(p.hash + Math.round(f * 10), 0.85), TOP5);
  for (const sg of [-1, 1]) bx(c, sg * gauge / 2 - 0.025, sg * gauge / 2 + 0.025, 0.04, BUFFER_F, y + SLEEPER_H, y + RAIL_TOP, iron, [true, true, true, true, true, false]);
  // The buffer: a beam across the rails on two uprights.
  for (const sg of [-1, 1]) bx(c, sg * 0.48 - 0.07, sg * 0.48 + 0.07, BUFFER_F, BUFFER_F + BUFFER_T, y - DECK_T, y + 0.55, timber(p.hash + 150 + sg), TOP5);
  bx(c, -BUFFER_HALF - 0.03, BUFFER_HALF + 0.03, BUFFER_F + 0.03, BUFFER_F + BUFFER_T - 0.03, y + 0.3, y + 0.5, timber(p.hash + 153), TOP5);
}

// ---------------------------------------------------------------------------------------------------------------- the ramps and the steps

/** The earth ramps at the inner corners, from the apron's edge down to where they are under the land (`mud`, the camp's leaf-litter layer). */
function ramps(c: Cx, p: MinePlan): void {
  const look = litterLook(p.hash);
  for (const r of p.ramps) {
    const e = r.side * (APRON_W / 2);
    const o = r.side * (APRON_W / 2 + Math.max(r.reach, 0.05));
    const yEnd = p.sill - RAMP_GRADE * Math.max(r.reach, 0.05);
    c.face([[e, r.f0, p.sill], [o, r.f0, yEnd], [o, r.f1, yEnd], [e, r.f1, p.sill]], [0, 0, 1], look);
    for (const f of [r.f0, r.f1]) {
      const dir = f === r.f0 ? -1 : 1;
      // A triangle: the slope's two ends and the ground under its inner end (at its outer end the slope is under the land).
      c.face([[e, f, p.sill], [o, f, yEnd], [e, f, Math.min(p.sill - 0.15, c.ground(e, f) - SINK)]], [0, dir, 0], look);
    }
  }
}

/** A flight of plank steps down one side of the apron: the treads on two stringers. */
function steps(c: Cx, p: MinePlan): void {
  const st = p.steps;
  if (st === null) return;
  const sg = st.side;
  const hw = APRON_W / 2;
  // Each tread a block of timber from its top down into the ground under it (the flight is solid timber, as a crib is).
  for (let k = 1; k <= st.count; k++) {
    const top = p.sill - k * st.rise;
    const s0 = sg * (hw + (k - 1) * STEP_TREAD + 0.03);
    const s1 = sg * (hw + k * STEP_TREAD + 0.03);
    const sa = Math.min(s0, s1);
    const sb = Math.max(s0, s1);
    const foot = Math.min(c.ground(sa, st.f - STEPS_W / 2), c.ground(sb, st.f - STEPS_W / 2), c.ground(sa, st.f + STEPS_W / 2), c.ground(sb, st.f + STEPS_W / 2)) - SINK;
    bx(c, sa, sb, st.f - STEPS_W / 2, st.f + STEPS_W / 2, Math.min(foot, top - 0.1), top, decking(p.hash + 160 + k), [true, true, true, true, true, false]);
  }
}

// ---------------------------------------------------------------------------------------------------------------- the cart and the things

/** An open bin: its outer faces, the thin rim on top, the inner faces (2 cm in, facing in) and a floor; open above. */
function openBin(c: Cx, s0: number, s1: number, f0: number, f1: number, y0: number, y1: number, look: Look | Rgb, inner: Look | Rgb): void {
  bx(c, s0, s1, f0, f1, y0, y1, look, [true, true, true, true, false, true]);
  const w = 0.03;
  // The rim: four strips across the top between the outer and the inner faces.
  c.face([[s0, f0, y1], [s1, f0, y1], [s1 - w, f0 + w, y1], [s0 + w, f0 + w, y1]], [0, 0, 1], look);
  c.face([[s0, f1, y1], [s0 + w, f1 - w, y1], [s1 - w, f1 - w, y1], [s1, f1, y1]], [0, 0, 1], look);
  c.face([[s0, f0, y1], [s0 + w, f0 + w, y1], [s0 + w, f1 - w, y1], [s0, f1, y1]], [0, 0, 1], look);
  c.face([[s1, f0, y1], [s1, f1, y1], [s1 - w, f1 - w, y1], [s1 - w, f0 + w, y1]], [0, 0, 1], look);
  c.face([[s0 + w, f0 + w, y0 + 0.08], [s1 - w, f0 + w, y0 + 0.08], [s1 - w, f0 + w, y1], [s0 + w, f0 + w, y1]], [0, 1, 0], inner);
  c.face([[s0 + w, f1 - w, y0 + 0.08], [s0 + w, f1 - w, y1], [s1 - w, f1 - w, y1], [s1 - w, f1 - w, y0 + 0.08]], [0, -1, 0], inner);
  c.face([[s0 + w, f0 + w, y0 + 0.08], [s0 + w, f0 + w, y1], [s0 + w, f1 - w, y1], [s0 + w, f1 - w, y0 + 0.08]], [1, 0, 0], inner);
  c.face([[s1 - w, f0 + w, y0 + 0.08], [s1 - w, f1 - w, y0 + 0.08], [s1 - w, f1 - w, y1], [s1 - w, f0 + w, y1]], [-1, 0, 0], inner);
  c.face([[s0 + w, f0 + w, y0 + 0.08], [s1 - w, f0 + w, y0 + 0.08], [s1 - w, f1 - w, y0 + 0.08], [s0 + w, f1 - w, y0 + 0.08]], [0, 0, 1], inner);
}

/** The cart: on the rails, or tipped on its side on the slope off the end. */
function cart(c: Cx, p: MinePlan): void {
  const k = p.cart;
  const iron = ironLook(p.hash + 7);
  const rust: Look = { ...iron, tint: [0.1, 0.075, 0.06], colour: [0.07, 0.05, 0.04] };
  if (k.mode === 1) {
    const base = p.sill + RAIL_TOP + 0.12;
    const gauge = GAUGE[p.variant] as number;
    // An open bin on four wheels on the rails.
    openBin(c, -k.hs, k.hs, k.f - k.hf, k.f + k.hf, base, base + 0.5, rust, { ...rust, colour: [0.03, 0.025, 0.02], tint: [0.04, 0.035, 0.03] });
    for (const sg of [-1, 1]) for (const df of [-0.38, 0.38]) wheel(c, sg * gauge / 2, k.f + df, p.sill + RAIL_TOP + 0.11, 0.11, 0.05, iron);
    return;
  }
  // Tipped: on its side beyond the end, its open side toward `+s`, its settled height the lowest of the ground under its corners.
  const g = Math.min(c.ground(k.s - k.hs, k.f - k.hf), c.ground(k.s + k.hs, k.f - k.hf), c.ground(k.s + k.hs, k.f + k.hf), c.ground(k.s - k.hs, k.f + k.hf)) - 0.02;
  bx(c, k.s - k.hs, k.s + k.hs, k.f - k.hf, k.f + k.hf, g, g + 0.8, rust, [false, true, true, true, true, true]);
  c.face([[k.s + k.hs, k.f - k.hf + 0.04, g + 0.04], [k.s + k.hs, k.f + k.hf - 0.04, g + 0.04], [k.s + k.hs, k.f + k.hf - 0.04, g + 0.76], [k.s + k.hs, k.f - k.hf + 0.04, g + 0.76]], [1, 0, 0], BACKING_COL);
  for (const df of [-0.38, 0.38]) wheel(c, k.s - k.hs - 0.03, k.f + df, g + 0.4, 0.11, 0.05, iron);
}

function barrow(c: Cx, p: MinePlan, t: MineThing): void {
  const y = p.sill;
  const wood = timber(p.hash + 210, 1);
  const iron = ironLook(p.hash + 11);
  openBin(c, t.s - 0.25, t.s + 0.25, t.f - 0.2, t.f + 0.35, y + 0.3, y + 0.55, iron, iron);
  wheel(c, t.s, t.f + 0.5, y + 0.16, 0.16, 0.06, iron);
  for (const sg of [-1, 1]) {
    beam(c, [t.s + sg * 0.22, t.f - 0.65, y + 0.62], [t.s + sg * 0.22, t.f - 0.17, y + 0.5], "f", 0.02, 0.03, wood);
    bx(c, t.s + sg * 0.22 - 0.03, t.s + sg * 0.22 + 0.03, t.f - 0.42, t.f - 0.36, y, y + 0.5, wood, SIDES);
  }
}

function shovel(c: Cx, p: MinePlan, t: MineThing): void {
  const wood = timber(p.hash + 220, 1.1);
  const f = t.f;
  // The handle leans on the wing's face; the blade is a plate at its foot.
  const lean = (WING_DF / WING_DS) * (Math.abs(t.s) - postOf(p)) + WING_THICK / 2 / WING_DS + 0.03;
  beam(c, [t.s, f, p.sill + 0.28], [t.s, lean, p.sill + 1.4], "f", 0.018, 0.018, wood);
  beam(c, [t.s, f + 0.02, p.sill + 0.0], [t.s, f, p.sill + 0.3], "f", 0.1, 0.012, ironLook(p.hash + 13));
}

function cable(c: Cx, p: MinePlan, t: MineThing): void {
  prism(c, t.s, t.f, 10, 0.4, 0.4, p.sill, p.sill + 0.12, CABLE, CABLE);
  prism(c, t.s, t.f, 10, 0.34, 0.34, p.sill + 0.12, p.sill + 0.24, CABLE, CABLE);
  prism(c, t.s, t.f, 10, 0.4, 0.4, p.sill + 0.24, p.sill + 0.36, CABLE, CABLE);
}

function props(c: Cx, p: MinePlan, t: MineThing): void {
  const r = 0.1;
  const rows: readonly (readonly number[])[] = [[-0.22, 0, 0.22], [-0.11, 0.11], [0]];
  rows.forEach((row, k) => {
    row.forEach((s, q) => {
      // Each log a few centimetres shorter or longer than the next, so that no two end faces lie in one plane.
      const sh = 0.04 * hash01(p.hash + 600 + 7 * k + q, 3);
      bx(c, t.s + s - r, t.s + s + r, t.f - t.hf + sh, t.f + t.hf - 0.04 * hash01(p.hash + 700 + 7 * k + q, 4), p.sill + k * 0.2, p.sill + (k + 1) * 0.2, logs(p.hash + 230 + k * 5 + q), TOP5);
    });
  });
}

function drum(c: Cx, p: MinePlan, t: MineThing, k: number): void {
  const iron = ironLook(p.hash + 17 + k);
  prism(c, t.s, t.f, 10, 0.27, 0.27, p.sill, p.sill + 0.8, iron, iron);
  for (const y of [0.25, 0.55]) prism(c, t.s, t.f, 10, 0.285, 0.285, p.sill + y, p.sill + y + 0.04, iron, null);
}

/** The lantern by the cap: an iron bracket out from the jamb and an unlit lantern hung from its end, its glass dark. */
function lantern(c: Cx, p: MinePlan): void {
  const sg = p.lanternSide;
  const jh = JAMB_HALF[p.variant] as number;
  const s = sg * (OPEN_W / 2 + jh);
  const iron = ironLook(p.hash + 19);
  const y = p.sill + OPEN_H - 0.12;
  beam(c, [s, JAMB_FRONT, y], [s, JAMB_FRONT + 0.34, y], "f", 0.02, 0.02, iron);
  bx(c, s - 0.07, s + 0.07, JAMB_FRONT + 0.27, JAMB_FRONT + 0.41, y - 0.34, y - 0.06, iron, TOP5);
  bx(c, s - 0.04, s + 0.04, JAMB_FRONT + 0.3, JAMB_FRONT + 0.38, y - 0.29, y - 0.11, GLASS, [true, true, true, true, false, false]);
}

function things(c: Cx, p: MinePlan): void {
  let drums = 0;
  for (const t of p.things) {
    if (t.kind === THING_BARROW) barrow(c, p, t);
    else if (t.kind === THING_SHOVEL) shovel(c, p, t);
    else if (t.kind === THING_CABLE) cable(c, p, t);
    else if (t.kind === THING_PROPS) props(c, p, t);
    else if (t.kind === THING_DRUMS) drum(c, p, t, drums++);
  }
  if ((p.thingMask & THING_LANTERN) !== 0) lantern(c, p);
}

// ---------------------------------------------------------------------------------------------------------------- the far form

function far(c: Cx, p: MinePlan): void {
  const jh = JAMB_HALF[p.variant] as number;
  const half = OPEN_W / 2;
  const y = p.sill;
  const faces = [false, false, true, false, true, false];
  // The portal as two jambs and a cap on a black opening.
  bx(c, -half - 2 * jh, -half, -JAMB_BACK, JAMB_FRONT, y, y + OPEN_H, FAR_WOOD, faces);
  bx(c, half, half + 2 * jh, -JAMB_BACK, JAMB_FRONT, y, y + OPEN_H, FAR_WOOD, faces);
  bx(c, -half - 2 * jh, half + 2 * jh, -JAMB_BACK, JAMB_FRONT, y + OPEN_H, y + OPEN_H + (CAP_H[p.variant] as number), FAR_WOOD, faces);
  c.face([[-half, 0.01, y], [half, 0.01, y], [half, 0.01, y + OPEN_H], [-half, 0.01, y + OPEN_H]], [0, 1, 0], BACKING_COL);
  // The wings as wedges (a sheet each, its top stepping down from the cap to the outer end), and the earth over them as three sheets.
  const post = half + 2 * jh;
  const top = capTop(p);
  for (const sg of [-1, 1] as const) {
    const g = (sg < 0 ? p.wingGround[0] : p.wingGround[1]) as readonly number[];
    const se = sg * (post + WING_DS * WING_LEN);
    const fe = WING_DF * WING_LEN;
    c.face([[sg * post, 0, top], [se, fe, wingTopEnd(p, sg)], [se, fe, (g[WING_STEPS] as number) - SINK], [sg * post, 0, Math.min(y, g[0] as number) - SINK]], [0, 1, 0], FAR_WOOD, { both: true });
  }
  // The mound as one strip: the grid's back row and its front row.
  const gr = moundGrid(c, p);
  for (let j = 0; j < 6; j++) {
    const q = (i: number, k: number): readonly [number, number, number] => [gr.s[k] as number, (gr.f[i] as number[])[k] as number, (gr.y[i] as number[])[k] as number];
    c.face([q(0, j), q(0, j + 1), q(4, j + 1), q(4, j)], [0, 0, 1], FAR_EARTH, { both: true });
  }
  // The apron: its top and end, and a sheet under each of its sides and the end down to the ground.
  const hw = APRON_W / 2;
  bx(c, -hw, hw, 0, APRON_L, y - DECK_T, y, FAR_WOOD, [false, false, true, false, true, false]);
  c.face([[-hw, APRON_L - 0.1, p.endGround[0] - SINK], [hw, APRON_L - 0.1, p.endGround[2] - SINK], [hw, APRON_L - 0.1, y - DECK_T], [-hw, APRON_L - 0.1, y - DECK_T]], [0, 1, 0], FAR_IRON, { both: true });
  // Under the middle of the deck, the first row of piers as a sheet.
  const row = p.pierGround[0] as readonly number[];
  c.face([[-1.5, PIER_ROWS[0] as number, (row[0] as number) - SINK], [1.5, PIER_ROWS[0] as number, (row[2] as number) - SINK], [1.5, PIER_ROWS[0] as number, y - DECK_T], [-1.5, PIER_ROWS[0] as number, y - DECK_T]], [0, 1, 0], FAR_IRON, { both: true });
  for (const sg of [-1, 1]) c.face([[sg * hw, 0, y - DECK_T], [sg * hw, APRON_L - 0.1, y - DECK_T], [sg * hw, APRON_L - 0.1, p.endGround[sg < 0 ? 0 : 2] - SINK]], [sg, 0, 0], FAR_IRON, { both: true });
  // The way onto it: a sheet for each ramp and one for the flight of steps.
  for (const r of p.ramps) {
    const e = r.side * hw;
    const o = r.side * (hw + Math.max(r.reach, 0.05));
    c.face([[e, r.f0, y], [o, r.f0, y - RAMP_GRADE * Math.max(r.reach, 0.05)], [o, r.f1, y - RAMP_GRADE * Math.max(r.reach, 0.05)], [e, r.f1, y]], [0, 0, 1], FAR_WOOD, { both: true });
  }
  if (p.steps !== null) {
    const st = p.steps;
    const e = st.side * hw;
    const o = st.side * (hw + st.count * STEP_TREAD);
    c.face([[e, st.f - STEPS_W / 2, y], [o, st.f - STEPS_W / 2, y - st.count * st.rise], [o, st.f + STEPS_W / 2, y - st.count * st.rise], [e, st.f + STEPS_W / 2, y]], [0, 0, 1], FAR_WOOD, { both: true });
    // Its solid block of timber under the treads, as a sheet down the flight's middle to the ground.
    c.face([[e, st.f, y], [o, st.f, y - st.count * st.rise], [o, st.f, c.ground(o, st.f) - SINK], [e, st.f, Math.min(y - 0.2, c.ground(e, st.f) - SINK)]], [0, 1, 0], FAR_WOOD, { both: true });
  }
  // The cart: a box.
  const k = p.cart;
  if (k.mode === 1) bx(c, -k.hs, k.hs, k.f - k.hf, k.f + k.hf, y + RAIL_TOP, y + 0.7, FAR_IRON, TOP5);
  else {
    const g = Math.min(c.ground(k.s - k.hs, k.f - k.hf), c.ground(k.s + k.hs, k.f + k.hf)) - 0.02;
    bx(c, k.s - k.hs, k.s + k.hs, k.f - k.hf, k.f + k.hf, g, g + 0.8, FAR_IRON, TOP5);
  }
}

// ---------------------------------------------------------------------------------------------------------------- entry points

/** Concatenates two meshes' arrays into one (the second's indices moved past the first's vertices). */
export function joinArrays(a: MeshArrays | null, b: MeshArrays | null): MeshArrays | null {
  if (a === null) return b;
  if (b === null) return a;
  const nv = a.positions.length / 3;
  const indices = new Uint32Array(a.indices.length + b.indices.length);
  indices.set(a.indices);
  for (let i = 0; i < b.indices.length; i++) indices[a.indices.length + i] = (b.indices[i] as number) + nv;
  const cat = (x: Float32Array, y: Float32Array): Float32Array => {
    const out = new Float32Array(x.length + y.length);
    out.set(x);
    out.set(y, x.length);
    return out;
  };
  return { positions: cat(a.positions, b.positions), normals: cat(a.normals, b.normals), colors: cat(a.colors, b.colors), uvs: cat(a.uvs, b.uvs), surface: cat(a.surface, b.surface), indices };
}

export type MineGroups = { readonly body: MeshArrays | null; readonly boards: MeshArrays | null };

/** One mine's two groups at a level of detail, in slices: the body (everything but the boards) and the boards, each its own mesh arrays (the far level has no boards: the opening is its black quad). */
export function* mineGroupSlices(plan: MinePlan, lod: MineLod): Slices<MineGroups> {
  const m = new MeshBuilder();
  const c = frameCx(m, plan);
  if (lod === 1) {
    far(c, plan);
    return { body: m.vertices > 0 ? m.take() : null, boards: null };
  }
  portal(c, plan);
  for (const sg of [-1, 1] as const) wing(c, plan, sg);
  lagging(c, plan);
  mound(c, plan);
  if (sliceDue()) yield;
  apron(c, plan);
  rails(c, plan);
  if (sliceDue()) yield;
  ramps(c, plan);
  steps(c, plan);
  cart(c, plan);
  things(c, plan);
  const body = m.vertices > 0 ? m.take() : null;
  const mb = new MeshBuilder();
  boardsOf(frameCx(mb, plan), plan);
  return { body, boards: mb.vertices > 0 ? mb.take() : null };
}

/** The two groups, built at once. */
export function mineGroups(plan: MinePlan, lod: MineLod): MineGroups {
  const it = mineGroupSlices(plan, lod);
  for (;;) {
    const r = it.next();
    if (r.done === true) return r.value;
  }
}

/** One mine's arrays at a level of detail, in slices, the groups laid into the standing layer. */
export function* mineSlices(plan: MinePlan, lod: MineLod): Slices<{ solid: MeshArrays | null; flat: MeshArrays | null }> {
  const g = yield* mineGroupSlices(plan, lod);
  return { solid: joinArrays(g.body, g.boards), flat: null };
}

/** One mine's arrays, built at once. */
export function mineArrays(plan: MinePlan, lod: MineLod): { solid: MeshArrays | null; flat: MeshArrays | null } {
  const it = mineSlices(plan, lod);
  for (;;) {
    const r = it.next();
    if (r.done === true) return r.value;
  }
}

/** The vertex count of an arrays value, for tests. */
export const vertexCount = (m: MeshArrays | null): number => (m === null ? 0 : m.positions.length / 3);
