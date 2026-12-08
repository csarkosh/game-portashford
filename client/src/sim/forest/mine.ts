/**
 * A small abandoned adit in the forest, built as such prospects were (Pacific Northwest, 1890 to 1940): a dark opening in a raw cut slope with no building or door-like frame; a long **collar** of six round-pole timber sets standing
 * proud of the hill and out along the dump, with pole lagging over the caps and down the sides; a **closure** set in the second set (a rough timber barricade, or a steel bat gate); a long flat-topped tongue of **waste rock** at the portal's level, its sides at
 * the angle of repose, **rails on ties** leading out along its top to its lip, a rust-orange stain from the portal, and a tipping car at the lip or tipped down the slope. The player cannot go in: the closure is solid and the hill is the
 * land. A later stage may open it: **the closure's centre (the portal's sill point), the facing and the opening's size are in the plan (`portal`)** and the closure is a group of its own in the drawing.
 *
 * A pure function of the world's seed and the mine cell (`mineSite.ts` says where), exact arithmetic only (the facing is a `FACINGS` triple). Allocates; made once per cell by its callers, never per frame or step.
 *
 * **The frame.** `f` is the metres along the facing from P, the old face of the hill (out of the hill, down the slope), `s` the metres along its quarter turn `(x, z) -> (-z, x)` (`Cx.w`: world = P + f * (fx, fz) + s * (-fz, fx)),
 * `y` the height over the world. The sets stand at `f` = 6.5 to 1.0 (`SET_F`), the closure in the second; behind it a decline (`plan.decline`) falls into the earth, or, where none fits, the black backing stands in the last. **The sill** is the height of the dump's top and of the collar's floor: the highest ground
 * under the top (its whole outline, on a 0.25 m grid, the collar's floor with it) plus 5 cm, so that the land never stands over the floor or the top anywhere a player can see: the rock terrain cannot clip into the entrance.
 */
import { elevationSampleAt } from "@csarkosh/engine/sim/terrain";
import { cellHash } from "./cells.js";
import { FACINGS } from "./kinds.js";
import { MINE_SITE_FACING, MINE_SITE_OK, MINE_SITE_X, MINE_SITE_Z, mineSite } from "./mineSite.js";

/** The opening: 1.4 m wide at the floor (between the posts' inner faces), 1.9 m high. */
export const OPEN_W = 1.4;
export const OPEN_H = 1.9;
/**
 * The collar's six sets' places in `f`, outermost first, 1.1 m apart: the outermost stands 6.5 m out from the old face (the dump's least length is 9 m), the closure in the second. Behind the closure the floor descends (`decline`) and the sets
 * there are dark prisms on it; where no decline fits the black backing stands at the last (`BACKING_F`, just inside its posts so that nothing of the hill shows in front of it).
 */
export const SET_F: readonly number[] = [6.5, 5.4, 4.3, 3.2, 2.1, 1.0];
/** The outermost set's place. */
export const OUTER_F = 6.5;
export const CLOSURE_F = 5.4;
export const BACKING_F = 0.05;
/**
 * The decline behind the closure: from `DECLINE_LEAD` m inside it the floor falls 1 in `1 / DECLINE_SLOPE` (1 down in 2.2 along: 24 degrees) toward the hill, the walls and roof going down with it, as far as it can safely (never under `DECLINE_MIN` m of
 * run, or the mine keeps its plain dark sheet; never over `DECLINE_MOST`). Everything of it stands at least `DECLINE_MARGIN` m over the true land beneath (the drawn hill is a coarser mesh and stands up to a metre over the true land near the back of the collar;
 * `DECLINE_SAFE` is the slack for the grid it is read on) and inside the dump's mass or the collar. It is `DECLINE_HALF` wide each side of the axis.
 */
export const DECLINE_SLOPE = 1 / 2.2;
export const DECLINE_LEAD = 0.4;
export const DECLINE_MIN = 2.2;
export const DECLINE_MOST = 5;
export const DECLINE_MARGIN = 1.0;
export const DECLINE_SAFE = 0.04;
export const DECLINE_HALF = 0.7;
/** The grid the land is read on to find the decline's run: a step in `f`, and in `s` across its width. */
export const DECLINE_STEP = 0.05;
export const DECLINE_S_STEP = 0.175;
/** Where the collar's lagging may be missing: only from this `f` out (the outer two sets), so that nobody sees into the decline from the side or above. */
export const LAG_GAP_F = CLOSURE_F - 0.5;
/** A post's radius, its batter (each leans in this far over its height), the cap log's radius and how far it overhangs a post's outer face. */
export const POST_R = 0.13;
export const BATTER = 0.15;
export const CAP_R = 0.14;
export const CAP_OVER = 0.2;
/** How much further the leaning post of a variant leans, and how far its cap drops at that end. */
export const LEAN_EXTRA = 0.12;
export const CAP_DROP = 0.12;
/** The lagging: 9 poles across the top, 6 down each side. */
export const LAG_TOP = 9;
export const LAG_SIDE = 6;
export const LAG_R = 0.045;
/** The track: gauge between the rails' middles, the rail's width and height, a tie's length, width (along the track) and height, the ties' pitch, where it starts and how far it runs out over the lip. */
export const GAUGE = 0.46;
export const RAIL_W = 0.04;
export const RAIL_H = 0.06;
export const TIE_L = 1.0;
export const TIE_W = 0.1;
export const TIE_H = 0.15;
export const TIE_PITCH = 0.6;
export const TRACK_START = 0.25;
export const LIP_OVER = 0.6;
/** The dump: its top is 3.6 m wide (half `DUMP_HALF0`) at the portal widening to 5 m (half `DUMP_HALF1`) at the lip, `DUMP_LENS[variant]` long (shorter where the ground falls away fast), its sides and end at `DUMP_SLOPE` down for each metre out (3 in 4: 37 degrees). */
export const DUMP_HALF0 = 1.8;
export const DUMP_HALF1 = 2.5;
export const DUMP_LENS: readonly number[] = [9, 11.5, 13.5, 16];
export const DUMP_LEN_MIN = 9;
export const DUMP_SLOPE = 0.75;
/** The dump is at most this tall at its lip before it is cut short, metres. */
export const DUMP_TALL = 7.5;
/** The skirt's rays: a step, the furthest, and the ring's size (10 points down each side and 3 along the lip). */
export const RAY_STEP = 0.25;
export const RAY_MOST = 14;
export const SKIRT_N = 23;
/** The grid the sill is read on, metres. */
export const SILL_GRID = 0.25;
/** The car (a one-ton end-dump car): length, width, and its top over the rail's top. */
export const CAR_LEN = 1.1;
export const CAR_WIDE = 0.75;
export const CAR_TOP = 0.85;
/** The things that may be about (a bit each in `things`). */
export const THING_PIPES = 1;
export const THING_PROPS = 2;
export const THING_RAILS = 4;
export const THING_DRUM = 8;

/** A plank or pole of the barricade: its centre height over the sill, its height, its tilt (the rise over the opening's width, crooked) and whether it has fallen (and lies on the floor in front). */
export type MineBoard = { readonly y: number; readonly h: number; readonly tilt: number; readonly fallen: boolean };

/** The decline behind the closure: where it starts (`f0`, the floor still at the sill), where it ends (`f1`, the end wall), its run in `f` (`f0 - f1`) and the floor's height at the end. */
export type MineDecline = { readonly f0: number; readonly f1: number; readonly run: number; readonly y1: number };

/** The floor's height of a decline at `f` (the sill out to `f0`, falling at `DECLINE_SLOPE` a metre behind it). */
export const declineFloor = (sill: number, d: { readonly f0: number }, f: number): number => sill - DECLINE_SLOPE * Math.max(0, d.f0 - f);

/** One thing about on the dump: its kind (`THING_*`), its middle `(s, f)`, and half sizes in `s` and `f`. */
export type MineThing = { readonly kind: number; readonly s: number; readonly f: number; readonly hs: number; readonly hf: number };

/** A tie of the track: its `f`, its skew (the shift of its far end along the track, metres, signed), and how far it is sunk. */
export type MineTie = { readonly f: number; readonly skew: number; readonly sunk: number };

export type MinePlan = {
  readonly seed: number;
  readonly mi: number;
  readonly mj: number;
  readonly variant: number;
  readonly hash: number;
  /** P, the old face of the hill, world, and the facing (out of the hill). */
  readonly x: number;
  readonly z: number;
  readonly fx: number;
  readonly fz: number;
  /** The dump's top and the collar's floor: the highest ground under them plus 5 cm. */
  readonly sill: number;
  /** What a later stage that opens the mine reads: the closure's centre on the floor (the portal's sill point), the facing and the opening's size. */
  readonly portal: { readonly x: number; readonly y: number; readonly z: number; readonly fx: number; readonly fz: number; readonly w: number; readonly h: number };
  /** The dump's length. */
  readonly len: number;
  /** The decline behind the closure, or null where less than `DECLINE_MIN` m of it fits (the mine keeps its plain dark sheet). */
  readonly decline: MineDecline | null;
  /** The skirt's ring (`SKIRT_N` points round the top's outline, back left to back right): each point's `(s, f)` on the top's edge, its outward direction, the distance out to where the side meets the land (0 where the land is at or over the top) and the ground there. */
  readonly skirt: { readonly s: readonly number[]; readonly f: readonly number[]; readonly ns: readonly number[]; readonly nf: readonly number[]; readonly d: readonly number[]; readonly g: readonly number[] };
  /** 0 a rough barricade, 1 a steel bat gate. */
  readonly closure: 0 | 1;
  /** The barricade's planks (`closure` 0): 4 to 6, uneven, with gaps of 5 to 15 cm between them, one fallen. */
  readonly boards: readonly MineBoard[];
  /** Which post leans further and has its cap dropped at its end: -1 the `-s` one, 1 the `+s` one, 0 neither. */
  readonly lean: -1 | 0 | 1;
  /** Bits of the top lagging's poles (`LAG_TOP`) and the sides' (`LAG_SIDE` on each side, the `-s` side's bits first) that are missing, and which pole hangs by one end (an index over both, or -1). */
  readonly lagMissing: number;
  readonly lagHang: number;
  /** One short crib of three logs on a side by variant (-1, 1) or 0 for none. */
  readonly crib: -1 | 0 | 1;
  /** The ties of the track, from the collar to the lip. */
  readonly ties: readonly MineTie[];
  /** A spur off the track: the side it goes to (-1, 1) and the `f` it leaves at, or none (0). */
  readonly spur: -1 | 0 | 1;
  readonly spurF: number;
  /** The car: 1 on the rails near the lip (middle at `(0, f)`), 2 on its side on the slope (middle at `(s, f)`, standing on the dump's side). */
  readonly car: { readonly mode: 1 | 2; readonly s: number; readonly f: number };
  /** The rust stain's side (-1, 1), and its fan's side. */
  readonly stainSide: -1 | 1;
  readonly things: readonly MineThing[];
  readonly thingMask: number;
  /** The side the pipes, props and rails lie on. */
  readonly thingSide: -1 | 1;
};

/** A draw in [0, 1) from a hash and a number of its own (exact: a 16-bit divide). */
export function draw(h: number, k: number): number {
  let v = Math.imul(h ^ Math.imul(k + 1, 0x9e3779b1), 0x85ebca6b);
  v ^= v >>> 13;
  v = Math.imul(v, 0xc2b2ae35);
  v ^= v >>> 16;
  return ((v >>> 8) & 0xffff) / 65536;
}

/** The half width of the dump's top at `f` along a dump of length `len`. */
export const dumpHalf = (len: number, f: number): number => DUMP_HALF0 + ((DUMP_HALF1 - DUMP_HALF0) * f) / len;

/** The world point of the mine's `(s, f)` at height `y`. */
export function mineWorld(p: MinePlan | { readonly x: number; readonly z: number; readonly fx: number; readonly fz: number }, s: number, f: number, y: number): [number, number, number] {
  return [p.x - p.fz * s + p.fx * f, y, p.z + p.fx * s + p.fz * f];
}

/** The planks of the barricade, `n` of them, uneven, with gaps of 5 to 15 cm, crooked, one fallen. */
function boardsOf(h: number, n: number): MineBoard[] {
  const gaps: number[] = [];
  let gapSum = 0;
  for (let k = 0; k < n - 1; k++) {
    const g = 0.05 + 0.1 * draw(h, 20 + k);
    gaps.push(g);
    gapSum += g;
  }
  const weights: number[] = [];
  let wSum = 0;
  for (let k = 0; k < n; k++) {
    const w = 0.6 + 0.8 * draw(h, 40 + k);
    weights.push(w);
    wSum += w;
  }
  const fallen = 1 + Math.floor(draw(h, 60) * (n - 2));
  const out: MineBoard[] = [];
  let y = 0;
  for (let k = 0; k < n; k++) {
    const height = ((OPEN_H - gapSum) * (weights[k] as number)) / wSum;
    out.push({ y: y + height / 2, h: height, tilt: (draw(h, 70 + k) - 0.5) * 0.2, fallen: k === fallen });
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
  const fc = FACINGS[MINE_SITE_FACING[slot] as number] as readonly [number, number, number];
  const fx = fc[0] / fc[2];
  const fz = fc[1] / fc[2];
  const hash = cellHash(seed ^ 0x4d494e50, mi, mj);
  const h2 = cellHash(seed ^ 0x4d494e51, mi, mj);
  const variant = hash & 3;
  const land = (s: number, f: number): number => {
    const q = mineWorld({ x, z, fx, fz }, s, f, 0);
    return elevationSampleAt(seed, q[0], q[2]).h;
  };
  /** The highest ground under the dump's top for a dump of length `len` (its outline and the collar's floor, on `SILL_GRID`), plus 5 cm. */
  const sillFor = (len: number): number => {
    let hi = -Infinity;
    for (let f = 0; f <= len + 1e-9; f += SILL_GRID) {
      const half = dumpHalf(len, f);
      for (let s = -half; s <= half + 1e-9; s += SILL_GRID) hi = Math.max(hi, land(s, f));
    }
    return hi + 0.05;
  };
  // The length: the largest, from the variant's down to `DUMP_LEN_MIN`, whose lip stands at most `DUMP_TALL` over the land and whose end meets the land at the angle of repose (the ground beyond the lip comes up to the side's line within `RAY_MOST`): a dump on ground that
  // falls away steeper than that is a cliff, and is kept at the least.
  const meets = (f: number): boolean => {
    for (let t = RAY_STEP; t <= RAY_MOST + 1e-9; t += RAY_STEP) if (land(0, f + t) >= sill0 - DUMP_SLOPE * t) return true;
    return false;
  };
  const sill0 = sillFor(DUMP_LENS[variant] as number);
  let len = DUMP_LEN_MIN as number;
  for (let f = DUMP_LENS[variant] as number; f > DUMP_LEN_MIN; f -= 0.5) {
    if (land(0, f) >= sill0 - DUMP_TALL && meets(f)) {
      len = f;
      break;
    }
  }
  const sill = len === (DUMP_LENS[variant] as number) ? sill0 : sillFor(len);
  // The skirt: from the top's edge, rays out along each point's outward direction, each ending where the side (3 down for 4 out) meets the land.
  const ss: number[] = [];
  const ff: number[] = [];
  const ns: number[] = [];
  const nf: number[] = [];
  const diag = 0.7071;
  for (let k = 0; k < 10; k++) {
    const f = (len * k) / 9;
    ss.push(-dumpHalf(len, f));
    ff.push(f);
    ns.push(k === 9 ? -diag : -1);
    nf.push(k === 9 ? diag : 0);
  }
  for (let k = 1; k <= 3; k++) {
    ss.push((-dumpHalf(len, len) * (2 - k)) / 2);
    ff.push(len);
    ns.push(0);
    nf.push(1);
  }
  for (let k = 9; k >= 0; k--) {
    const f = (len * k) / 9;
    ss.push(dumpHalf(len, f));
    ff.push(f);
    ns.push(k === 9 ? diag : 1);
    nf.push(k === 9 ? diag : 0);
  }
  const d: number[] = [];
  const g: number[] = [];
  for (let k = 0; k < SKIRT_N; k++) {
    let reach = 0;
    let foot = land(ss[k] as number, ff[k] as number);
    if (foot < sill) {
      reach = RAY_MOST;
      for (let t = RAY_STEP; t <= RAY_MOST + 1e-9; t += RAY_STEP) {
        const at = land((ss[k] as number) + (ns[k] as number) * t, (ff[k] as number) + (nf[k] as number) * t);
        if (sill - DUMP_SLOPE * t <= at) {
          reach = t;
          foot = at;
          break;
        }
        foot = at;
      }
    }
    d.push(reach);
    g.push(foot);
  }
  const closure: 0 | 1 = ((hash >>> 2) & 1) === 1 ? 1 : 0;
  const lean: -1 | 0 | 1 = (variant & 1) === 1 ? (((hash >>> 3) & 1) === 1 ? 1 : -1) : 0;
  let lagMissing = 0;
  for (let k = 0; k < LAG_TOP + 2 * LAG_SIDE; k++) if (draw(h2, 200 + k) < 0.12 + 0.03 * variant) lagMissing |= 1 << k;
  const lagHang = draw(h2, 230) < 0.7 ? Math.floor(draw(h2, 231) * LAG_TOP) : -1;
  const crib: -1 | 0 | 1 = variant === 2 ? (((hash >>> 4) & 1) === 1 ? 1 : -1) : 0;
  // The track: ties every 0.6 m from the collar to the lip, a quarter skewed, a few sunk.
  const ties: MineTie[] = [];
  for (let f = TRACK_START; f < len - 0.3; f += TIE_PITCH) {
    const i = ties.length;
    ties.push({ f, skew: draw(h2, 300 + i) < 0.25 ? (draw(h2, 400 + i) - 0.5) * 0.3 : 0, sunk: draw(h2, 500 + i) < 0.2 ? 0.04 + 0.04 * draw(h2, 600 + i) : 0 });
  }
  let spur: -1 | 0 | 1 = ((hash >>> 5) & 1) === 1 ? (((hash >>> 6) & 1) === 1 ? 1 : -1) : 0;
  const thingSide: -1 | 1 = ((hash >>> 7) & 1) === 1 ? 1 : -1;
  let thingMask = 0;
  for (const bit of [THING_PIPES, THING_PROPS, THING_RAILS, THING_DRUM]) if (draw(h2, 700 + bit) < 0.55) thingMask |= bit;
  const things: MineThing[] = [];
  // The things lie on the dump's top beyond the collar (`fa` to `fb`, nothing in the shed), each in its own stretch of `f` and lane of `s`, inside the top's narrowest width: pipes out of the collar along one side, ending broken, and a drum beside them; props and then
  // a pile of rails on the other side. Where the top beyond the collar is too short for one, it is left out.
  const fa = OUTER_F + 0.45;
  const fb = len - 0.5;
  if ((thingMask & THING_PIPES) !== 0) {
    const start = fa + 0.2 * draw(h2, 701);
    const hf = Math.min(3.5, (fb - start) / 2);
    if (hf >= 0.5) things.push({ kind: THING_PIPES, s: thingSide * 0.85, f: start + hf, hs: 0.28, hf });
  }
  let cursor = fa;
  if ((thingMask & THING_PROPS) !== 0 && cursor + 1.3 <= fb) {
    things.push({ kind: THING_PROPS, s: -thingSide * 1.2, f: cursor + 0.65, hs: 0.3, hf: 0.65 });
    cursor += 1.5;
  }
  if ((thingMask & THING_RAILS) !== 0) {
    const hf = Math.min(1.5, (fb - cursor) / 2);
    if (hf >= 0.45) things.push({ kind: THING_RAILS, s: -thingSide * 1.25, f: cursor + hf, hs: 0.2, hf });
  }
  if ((thingMask & THING_DRUM) !== 0) things.push({ kind: THING_DRUM, s: thingSide * 1.55, f: fb - 0.4, hs: 0.4, hf: 0.28 });
  // A spur is laid only where it crosses none of the things on its side and the top has room beyond the collar.
  const spurF = Math.max(len - 4.5 - draw(h2, 3), OUTER_F + 0.6);
  if (spurF + 2.7 > len) spur = 0;
  for (const t of things) if (spur !== 0 && (t.s > 0 ? 1 : t.s < 0 ? -1 : 0) === spur && t.f + t.hf > spurF - 0.5 && t.f - t.hf < spurF + 2.7) spur = 0;
  // The car: on the rails near the lip (clear of the collar), or on its side on the dump's slope.
  // On the rails only where the dump runs at least 4 m past the collar, so that the car never stands in front of the gate and hides the way down.
  const carMode: 1 | 2 = ((hash >>> 8) & 1) === 1 || len < OUTER_F + 4 ? 2 : 1;
  const carAt = Math.min(len - 0.8, Math.max(len * 0.62, OUTER_F + 1.2));
  const half = dumpHalf(len, carAt);
  const car = carMode === 1 ? { mode: 1 as const, s: 0, f: Math.max(len - 1.5 - 0.6 * draw(h2, 800), OUTER_F + 2.5) } : { mode: 2 as const, s: (((hash >>> 9) & 1) === 1 ? 1 : -1) * (half + 1.0), f: carAt };
  // The decline: from `DECLINE_LEAD` inside the closure the floor falls at `DECLINE_SLOPE`; its run is the longest, to `DECLINE_MOST`, for which the whole floor's width stays `DECLINE_MARGIN` (and the grid's slack) over the true land.
  let decline: MineDecline | null = null;
  const dF0 = CLOSURE_F - DECLINE_LEAD;
  let steps = 0;
  const most = Math.floor(DECLINE_MOST / DECLINE_STEP + 1e-6);
  for (let n = 1; n <= most; n++) {
    const r = n * DECLINE_STEP;
    const floorY = sill - DECLINE_SLOPE * r;
    let clear = true;
    for (let q = -4; q <= 4 && clear; q++) if (floorY - land(q * DECLINE_S_STEP, dF0 - r) < DECLINE_MARGIN + DECLINE_SAFE) clear = false;
    if (!clear) break;
    steps = n;
  }
  if (steps * DECLINE_STEP >= DECLINE_MIN - 1e-9) {
    const run = steps * DECLINE_STEP;
    decline = { f0: dF0, f1: dF0 - run, run, y1: sill - DECLINE_SLOPE * run };
  }
  return {
    seed, mi, mj, variant, hash, x, z, fx, fz, sill,
    portal: { x: x + fx * CLOSURE_F, y: sill, z: z + fz * CLOSURE_F, fx, fz, w: OPEN_W, h: OPEN_H },
    len, decline,
    skirt: { s: ss, f: ff, ns, nf, d, g },
    closure,
    boards: boardsOf(h2, 4 + Math.floor(draw(h2, 2) * 3)),
    lean, lagMissing, lagHang, crib, ties, spur, spurF, car,
    stainSide: ((hash >>> 10) & 1) === 1 ? 1 : -1,
    things, thingMask, thingSide,
  };
}
