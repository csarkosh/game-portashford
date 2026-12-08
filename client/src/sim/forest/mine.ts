/**
 * A mine's entrance in the forest: a timber portal set into a steep wooded hillside, boarded across, with a level timber apron in front carrying a short run of narrow rail and a small tipping cart. The player cannot go in:
 * the boards are shut and the hill is solid. Cold air and a slow drip are heard through them (`game/forest/placeVoices.ts`). A later stage may open it: **the sill point, the facing and the opening's size are in the plan
 * (`portal`), and the boards are a group of their own in the drawing (`game/forest/mineGeometry.ts`)**.
 *
 * A pure function of the world's seed and the mine cell (`mineSite.ts` says where), exact arithmetic only (the facing is a `FACINGS` triple). Allocates; made once per cell by its callers, never per frame or step.
 *
 * **The frame.** `f` is the metres along the facing from the sill point P (out of the hill, down the slope), `s` the metres along its quarter turn `(x, z) -> (-z, x)` (`Cx.w`: world = P + f * (fx, fz) + s * (-fz, fx)), `y` the
 * height over the sill. The portal's front plane is `f = 0`: its jambs and cap stand from `-JAMB_BACK` to `JAMB_FRONT` (the reveal is `JAMB_FRONT`), the boards lie in `[0, BOARD_T]` between the jambs and the black backing
 * `BACKING` behind them. The cribbed wings run `WING_LEN` out from each jamb along `s`, from `-WING_BACK` to `WING_FRONT` in `f`. The apron is level at the sill's height, `APRON_W` across and `APRON_L` out from `f = 0`; its
 * inner end is in the bank, its outer end on piers (and cribbing) down to the falling ground; two rails on sleepers run from the boards to a timber buffer. A flight of steps may go down one side, and an earth ramp at
 * each inner corner meets the land at grade.
 */
import { elevationSampleAt } from "@csarkosh/engine/sim/terrain";
import { cellHash } from "./cells.js";
import { FACINGS } from "./kinds.js";
import { MINE_SITE_FACING, MINE_SITE_H, MINE_SITE_OK, MINE_SITE_X, MINE_SITE_Z, mineSite } from "./mineSite.js";

/** The opening: 1.8 m wide, 2.0 m high. */
export const OPEN_W = 1.8;
export const OPEN_H = 2.0;
/** The portal's timber in `f`: the jambs and cap stand this far behind the front plane and this far in front of it (the reveal). */
export const JAMB_BACK = 0.1;
export const JAMB_FRONT = 0.3;
/** The boards' thickness, and the black backing's distance behind them. */
export const BOARD_T = 0.04;
export const BACKING = 0.06;
/**
 * The wings: retaining walls of horizontal logs that run from the posts' outer faces outward and forward at a splay, along the Pythagorean direction `(WING_DS, WING_DF)` = (4/5, 3/5) in `(s, f)` (36.9 degrees off the face), `WING_LEN`
 * long and `WING_THICK` thick; the tops of their log courses step down from the cap's top at the post to `WING_END_OVER` over the ground at the outer end (a wedge on each side), and each course is cut where it meets the ground
 * (`wingGround`, read at `WING_STEPS` + 1 stations along each wing's line).
 */
export const WING_DS = 0.8;
export const WING_DF = 0.6;
export const WING_LEN = 2.4;
export const WING_THICK = 0.3;
export const WING_END_OVER = 0.5;
export const WING_STEPS = 8;
/** The earth mound: it reaches this far back into the hill behind the face, and this far past each wing's outer end; it covers the cap by `MOUND_OVER`. */
export const MOUND_BACK = 3;
export const MOUND_BEYOND = 1;
export const MOUND_OVER = 0.35;
/** The apron: across, and out from the front plane. */
export const APRON_W = 3.4;
export const APRON_L = 4.8;
/** The deck's thickness, a sleeper's height, a rail's top over the deck. */
export const DECK_T = 0.12;
export const SLEEPER_H = 0.07;
export const RAIL_TOP = 0.13;
/** The rails end here (the buffer's beam stands from `BUFFER_F` to `BUFFER_F + BUFFER_T`). */
export const BUFFER_F = 4.4;
export const BUFFER_T = 0.3;
/** A step's rise and tread, the most steps in a flight, and the flight's width. */
export const STEP_RISE = 0.2;
export const STEP_TREAD = 0.28;
export const STEPS_MOST = 12;
export const STEPS_W = 1.0;
/** The earth ramps at the apron's inner corners: where they lie in `f`, how wide, the grade they run down at and the furthest they may run. */
export const RAMP_F0 = 1.9;
export const RAMP_F1 = 2.9;
export const RAMP_GRADE = 0.7;
export const RAMP_MOST = 5;
/** The outer end must stand over the ground by more than this for a flight of steps. */
export const STEPS_OVER = 0.8;
/** The ground this much under the piers' feet is where they stop (less 3 cm, as the camp's boxes). */
export const PIER_ROWS: readonly number[] = [2.4, 4.5];
export const PIER_COLS: readonly number[] = [-1.5, 0, 1.5];

/** The things that may be about (a bit each in `things`). */
export const THING_BARROW = 1;
export const THING_SHOVEL = 2;
export const THING_CABLE = 4;
export const THING_PROPS = 8;
export const THING_DRUMS = 16;
export const THING_LANTERN = 32;

/** A variant's proportions, by variant 0 to 3: the jambs' half width, the cap's depth (height), the wings' height over the sill, the cribs' log radius, the rails' gauge (between their middles). */
export const JAMB_HALF: readonly number[] = [0.13, 0.16, 0.14, 0.18];
export const CAP_H: readonly number[] = [0.22, 0.3, 0.26, 0.34];
export const WING_H: readonly number[] = [2.3, 2.6, 2.2, 2.8];
export const CRIB_R: readonly number[] = [0.1, 0.12, 0.09, 0.13];
export const GAUGE: readonly number[] = [0.5, 0.6, 0.55, 0.45];
/** The things each variant has to begin with; one more or one less by the cell's hash. */
const BASE_THINGS: readonly number[] = [THING_BARROW | THING_SHOVEL | THING_LANTERN, THING_PROPS | THING_CABLE, THING_DRUMS | THING_LANTERN | THING_SHOVEL, THING_BARROW | THING_CABLE | THING_PROPS];
const ALL_THINGS = [THING_BARROW, THING_SHOVEL, THING_CABLE, THING_PROPS, THING_DRUMS, THING_LANTERN];

/** A board across the opening: its place over the sill, how far past each side's jamb face it runs into the timber, and, if it hangs, which end holds it. */
export type MineBoard = {
  /** Bottom and top, over the sill. */
  readonly y0: number;
  readonly y1: number;
  /** The ends in `s` (inside the jambs, so out of sight there). */
  readonly s0: number;
  readonly s1: number;
  /** 0 nailed at both ends; otherwise the end it hangs by: -1 the `-s` end, 1 the `+s` end (the other end swings down and out). */
  readonly hang: -1 | 0 | 1;
};

/** A thing standing on the apron: its kind (one of `THING_*`), its middle `(s, f)` and half sizes along each, a quarter-turn-free footprint inside the apron. */
export type MineThing = { readonly kind: number; readonly s: number; readonly f: number; readonly hs: number; readonly hf: number };

/** The cart: `mode` 1 on the rails (middle at `f`), 2 tipped on its side on the slope off the end (middle at `(s, f)`); its half sizes in `s` and `f` standing. */
export type MineCart = { readonly mode: 1 | 2; readonly s: number; readonly f: number; readonly hs: number; readonly hf: number };

/** A flight of timber steps down one side of the apron. */
export type MineSteps = { readonly side: -1 | 1; readonly f: number; readonly count: number; readonly rise: number };

/** An earth ramp at an inner corner: the side, the `f` span, how far out from the apron's edge it runs before it is under the land. */
export type MineRamp = { readonly side: -1 | 1; readonly f0: number; readonly f1: number; readonly reach: number };

export type MinePlan = {
  readonly seed: number;
  readonly mi: number;
  readonly mj: number;
  readonly variant: number;
  readonly hash: number;
  /** The sill point, world, and the facing (out of the hill). */
  readonly x: number;
  readonly z: number;
  readonly fx: number;
  readonly fz: number;
  /** The sill's height: the ground at P, and the apron's top. */
  readonly sill: number;
  /** What a later stage that opens the mine reads: the sill point (the middle of the opening's foot, on the front plane), the facing and the opening's size. */
  readonly portal: { readonly x: number; readonly y: number; readonly z: number; readonly fx: number; readonly fz: number; readonly w: number; readonly h: number };
  /** The ground under the apron's outer corners and middle, at `f = APRON_L`, `s` = -1.7, 0, 1.7. */
  readonly endGround: readonly [number, number, number];
  /** The ground under each pier: rows `PIER_ROWS`, columns `PIER_COLS`. */
  readonly pierGround: readonly (readonly number[])[];
  /** The ground along each wing's centre line, from the post (station 0) to the outer end (station `WING_STEPS`), for the `-s` wing and then the `+s` wing. */
  readonly wingGround: readonly [readonly number[], readonly number[]];
  readonly boards: readonly MineBoard[];
  readonly cart: MineCart;
  readonly things: readonly MineThing[];
  /** A `THING_*` mask of what is about, whether on the apron or not (the shovel leans on a wing and the lantern hangs on the portal). */
  readonly thingMask: number;
  /** The side the shovel leans on and the side the lantern's bracket is on (-1 or 1). */
  readonly shovelSide: -1 | 1;
  readonly lanternSide: -1 | 1;
  readonly steps: MineSteps | null;
  readonly ramps: readonly MineRamp[];
  /** Whether the outer end is on cribbing (stacked logs across the end) as well as piers. */
  readonly crib: boolean;
};

/** A draw in [0, 1) from a hash and a number of its own (exact: a 16-bit divide). */
function draw(h: number, k: number): number {
  let v = Math.imul(h ^ Math.imul(k + 1, 0x9e3779b1), 0x85ebca6b);
  v ^= v >>> 13;
  v = Math.imul(v, 0xc2b2ae35);
  v ^= v >>> 16;
  return ((v >>> 8) & 0xffff) / 65536;
}

/** The world point of the frame's `(s, f)`. */
const at = (fx: number, fz: number, x: number, z: number, s: number, f: number): [number, number] => [x - fz * s + fx * f, z + fx * s + fz * f];

/** The boards across the opening, `n` of them, uneven, with gaps of 2 to 9 cm, one by hash hanging by one end. */
function boardsOf(h: number, n: number, hangs: boolean): MineBoard[] {
  const gaps: number[] = [];
  let gapSum = 0;
  for (let k = 0; k < n - 1; k++) {
    const g = 0.02 + 0.07 * draw(h, 20 + k);
    gaps.push(g);
    gapSum += g;
  }
  const weights: number[] = [];
  let wSum = 0;
  for (let k = 0; k < n; k++) {
    const w = 0.7 + 0.6 * draw(h, 40 + k);
    weights.push(w);
    wSum += w;
  }
  const out: MineBoard[] = [];
  const hung = hangs ? 1 + Math.floor(draw(h, 60) * (n - 2)) : -1;
  let y = 0;
  for (let k = 0; k < n; k++) {
    const height = ((OPEN_H - gapSum) * (weights[k] as number)) / wSum;
    const hang: -1 | 0 | 1 = k === hung ? (draw(h, 61) < 0.5 ? -1 : 1) : 0;
    out.push({ y0: y, y1: y + height, s0: -OPEN_W / 2 - 0.05 * draw(h, 70 + k), s1: OPEN_W / 2 + 0.05 * draw(h, 90 + k), hang });
    y += height + (k < n - 1 ? (gaps[k] as number) : 0);
  }
  return out;
}

/** The mine of mine cell `(mi, mj)` (`mineSite.ts`), or null where none stands in it. */
export function minePlan(seed: number, mi: number, mj: number): MinePlan | null {
  const slot = mineSite(seed, mi, mj);
  if ((MINE_SITE_OK[slot] as number) !== 1) return null;
  // The site's pool is read now, before anything else can replace the slot.
  const x = MINE_SITE_X[slot] as number;
  const z = MINE_SITE_Z[slot] as number;
  const sill = MINE_SITE_H[slot] as number;
  const fc = FACINGS[MINE_SITE_FACING[slot] as number] as readonly [number, number, number];
  const fx = fc[0] / fc[2];
  const fz = fc[1] / fc[2];
  const hash = cellHash(seed ^ 0x4d494e50, mi, mj);
  const h2 = cellHash(seed ^ 0x4d494e51, mi, mj);
  const variant = hash & 3;
  const land = (s: number, f: number): number => {
    const q = at(fx, fz, x, z, s, f);
    return elevationSampleAt(seed, q[0], q[1]).h;
  };
  const endGround: [number, number, number] = [land(-APRON_W / 2, APRON_L), land(0, APRON_L), land(APRON_W / 2, APRON_L)];
  const pierGround = PIER_ROWS.map((f) => PIER_COLS.map((s) => land(s, f)));
  const post = OPEN_W / 2 + 2 * (JAMB_HALF[variant] as number);
  const wingLine = (sg: number): number[] => Array.from({ length: WING_STEPS + 1 }, (_, k) => land(sg * (post + WING_DS * ((WING_LEN * k) / WING_STEPS)), WING_DF * ((WING_LEN * k) / WING_STEPS)));
  const wingGround: [number[], number[]] = [wingLine(-1), wingLine(1)];
  const boards = boardsOf(h2, 5 + ((hash >>> 2) & 3), ((hash >>> 9) & 1) === 1);
  // The things: the variant's, with one of the six turned over by the hash (taken if it is not there, put away if it is).
  let thingMask = BASE_THINGS[variant] as number;
  thingMask ^= ALL_THINGS[Math.floor(draw(h2, 3) * ALL_THINGS.length)] as number;
  const sideA: -1 | 1 = ((hash >>> 7) & 1) === 1 ? 1 : -1;
  const sideB: -1 | 1 = sideA === 1 ? -1 : 1;
  const things: MineThing[] = [];
  // Side A: a wheelbarrow and a coil of cable. Side B: two drums and a stack of pit props. Each in its own stretch of `f`, whole inside the apron.
  if ((thingMask & THING_BARROW) !== 0) things.push({ kind: THING_BARROW, s: sideA * 1.15, f: 1.7 + 0.3 * draw(h2, 4), hs: 0.3, hf: 0.65 });
  if ((thingMask & THING_CABLE) !== 0) things.push({ kind: THING_CABLE, s: sideA * 1.1, f: 3.5 + 0.15 * draw(h2, 5), hs: 0.4, hf: 0.4 });
  if ((thingMask & THING_DRUMS) !== 0) {
    things.push({ kind: THING_DRUMS, s: sideB * 1.15, f: 1.2 + 0.2 * draw(h2, 6), hs: 0.28, hf: 0.28 });
    things.push({ kind: THING_DRUMS, s: sideB * 1.15, f: 2.0 + 0.2 * draw(h2, 7), hs: 0.28, hf: 0.28 });
  }
  if ((thingMask & THING_PROPS) !== 0) things.push({ kind: THING_PROPS, s: sideB * 1.1, f: 3.4 + 0.2 * draw(h2, 8), hs: 0.3, hf: 0.65 });
  const shovelSide: -1 | 1 = ((hash >>> 8) & 1) === 1 ? 1 : -1;
  const lanternSide: -1 | 1 = ((hash >>> 10) & 1) === 1 ? 1 : -1;
  if ((thingMask & THING_SHOVEL) !== 0) things.push({ kind: THING_SHOVEL, s: shovelSide * 1.55, f: 0.85, hs: 0.1, hf: 0.1 });
  // The cart: on the rails (1.2 long, 0.8 across) or tipped off the end on its side on the slope.
  const cart: MineCart = ((hash >>> 4) & 1) === 1
    ? { mode: 2, s: (draw(h2, 9) - 0.5) * 1.2, f: APRON_L + 1.2 + 0.4 * draw(h2, 10), hs: 0.6, hf: 0.45 }
    : { mode: 1, s: 0, f: 1.7 + 1.6 * draw(h2, 11), hs: 0.4, hf: 0.6 };
  // The way onto the apron: ramps at the inner corners, each to where it is under the land (or `RAMP_MOST`, and then none).
  const ramps: MineRamp[] = [];
  for (const side of [-1, 1] as const) {
    let reach = -1;
    for (let k = 0; k <= 25; k++) {
      const d = (RAMP_MOST * k) / 25;
      const top = sill - RAMP_GRADE * d;
      let under = true;
      for (const f of [RAMP_F0, (RAMP_F0 + RAMP_F1) / 2, RAMP_F1]) if (top > land(side * (APRON_W / 2 + d), f)) under = false;
      if (under) {
        reach = d;
        break;
      }
    }
    if (reach >= 0) ramps.push({ side, f0: RAMP_F0, f1: RAMP_F1, reach });
  }
  // A flight of steps down a side, where the outer end stands more than 0.8 m over the ground and the flight is short enough.
  let steps: MineSteps | null = null;
  const over = sill - Math.min(endGround[0], endGround[1], endGround[2]);
  if (over > STEPS_OVER && ((hash >>> 5) & 1) === 1) {
    const side: -1 | 1 = ((hash >>> 6) & 1) === 1 ? 1 : -1;
    const f = 3.5 + 0.6 * draw(h2, 12);
    let low = Infinity;
    for (const df of [-STEPS_W / 2, 0, STEPS_W / 2]) for (let k = 0; k <= 2; k++) low = Math.min(low, land(side * (APRON_W / 2 + 0.14 + STEP_TREAD * k), f + df));
    const drop = Math.max(0.05, sill - low);
    let count = Math.floor(drop / STEP_RISE);
    if (count * STEP_RISE < drop - 1e-9) count += 1;
    count = Math.max(2, count);
    if (count <= STEPS_MOST) steps = { side, f, count, rise: drop / count };
  }
  return {
    seed, mi, mj, variant, hash, x, z, fx, fz, sill,
    portal: { x, y: sill, z, fx, fz, w: OPEN_W, h: OPEN_H },
    endGround, pierGround, wingGround, boards, cart, things, thingMask, shovelSide, lanternSide, steps, ramps,
    crib: ((hash >>> 11) & 1) === 1 && over > 1.2,
  };
}

/** The world point of the mine's `(s, f)` at height `y`. */
export function mineWorld(p: MinePlan, s: number, f: number, y: number): [number, number, number] {
  return [p.x - p.fz * s + p.fx * f, y, p.z + p.fx * s + p.fz * f];
}
