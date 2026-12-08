/**
 * The trail's marker post (`sim/forest/trailhead.ts`'s `postX`, `postZ`): a 1.8 m squared timber, 12 cm each way, weathered brown, leaning a degree or two by the hash (never over three), standing on the ground's own height, with a dark brown board 40 cm square and 2 cm
 * thick near its top (its middle 1.55 m up), turned to face the middle of the pad it leaves, and on the board a walker in flat pale cream paint 3 mm proud, 32 cm tall, no stroke under 3.5 cm: an octagon of a head, a torso leaning forward, two legs striding, an arm reaching to a staff. No word, no letter, no number.
 *
 * Coloured quads only (no atlas, no texture of its own: the timber is the town's weathered-plank layer, as the shelter's is). The paint is laid as the town lays paint (`paint.ts`): each part a rank of its own (parts that meet are of different ranks, so the depth
 * buffer is never asked to tell two faces of one rank apart). The post's front face is not laid behind the board (two pieces, above and below it), so no two faces of the one look the same way within 2 cm.
 */
import { elevationSampleAt } from "@csarkosh/engine/sim/terrain";
import type { Trailhead } from "../../sim/forest/trailhead.js";
import { MeshBuilder, hash01, type MeshArrays, type Rgb } from "../town/meshBuilder.js";
import { LOG_COL, frameCx, type Look } from "./cabinGeometry.js";
import { extrude, rectProfile, type P3 } from "./extrudeGeometry.js";

export type { MeshArrays };

/** The post's height over the ground, its side, the board's side and thickness, and where the board's middle stands over the ground. */
export const POST_HEIGHT = 1.8;
export const POST_SIDE = 0.12;
export const BOARD_SIDE = 0.4;
export const BOARD_THICK = 0.02;
export const BOARD_MID = 1.55;
/** The least the post leans, and the most, degrees. */
export const POST_LEAN_MOST = 3;
/** How far the post's foot goes into the ground. */
const SUNK = 0.1;
/** How far the paint lies out of the board's face. */
const PAINT_OUT = 0.003;
/** The most vertices a post has. */
export const POST_MOST = 200;

const PAINT_COL: Rgb = [0.9, 0.85, 0.7];

export type PostPlan = {
  readonly seed: number;
  readonly hash: number;
  /** The post's foot and the ground's height there. */
  readonly x: number;
  readonly z: number;
  readonly ground: number;
  /** The unit direction in plan from the post toward the pad's middle: the way the board faces. */
  readonly fx: number;
  readonly fz: number;
  /** The lean: the top stands `leanS` along the board and `leanF` toward the pad over its foot (metres), the angle in degrees. */
  readonly leanS: number;
  readonly leanF: number;
  readonly lean: number;
};

/** The post of a record, its board turned to the middle of the pad at `(midX, midZ)`. */
export function postPlan(rec: Trailhead, midX: number, midZ: number): PostPlan {
  let fx = midX - rec.postX;
  let fz = midZ - rec.postZ;
  const l = Math.sqrt(fx * fx + fz * fz);
  if (l > 1e-6) {
    fx /= l;
    fz /= l;
  } else {
    fx = -1;
    fz = 0;
  }
  const lean = POST_LEAN_MOST * (0.15 + 0.85 * hash01(rec.hash, 71));
  const a = hash01(rec.hash, 72) * Math.PI * 2;
  const run = (POST_HEIGHT + SUNK) * Math.tan((lean * Math.PI) / 180);
  return {
    seed: rec.seed,
    hash: rec.hash,
    x: rec.postX,
    z: rec.postZ,
    ground: elevationSampleAt(rec.seed, rec.postX, rec.postZ).h,
    fx,
    fz,
    leanS: Math.cos(a) * run,
    leanF: Math.sin(a) * run,
    lean,
  };
}

/**
 * The weathered timber, in the cabin's log brown (`LOG_COL`, a tint to match: a dark colour with a pale tint renders pale). Its boards STAND (`turned`): laid the way boards lie, the weathered-plank picture ran in horizontal bands up the post's four faces, like a striped pole.
 */
function timber(id: number, k: number): Look {
  const v = (0.8 + 0.3 * hash01(id, 11)) * k;
  return { layer: "planks_weathered", tint: [2.2 * v, 1.95 * v, 1.7 * v], colour: [LOG_COL[0] * v, LOG_COL[1] * v, LOG_COL[2] * v], wear: 0.3, kind: "grime", wear2: 0.2, kind2: "moss", turned: true, shift: 2 * hash01(id, 13) };
}

/** The board: dark brown in both colour and tint. */
function boardOf(id: number): Look {
  return { layer: "planks_weathered", tint: [1.0, 0.82, 0.65], colour: [0.15, 0.095, 0.06], wear: 0.2, kind: "grime", turned: true, shift: 2 * hash01(id, 13) };
}

/** The post's arrays: one standing mesh. */
export function postArrays(p: PostPlan): { solid: MeshArrays | null; flat: MeshArrays | null } {
  const m = new MeshBuilder();
  addPost(m, p);
  return { solid: m.take(), flat: null };
}

/** The post's arrays with the trail's stakes laid into the same mesh (the `forest_trail_post` part's one item: no streamed part of their own). */
export function postWithStakesArrays(p: PostPlan, stakes: readonly StakePlan[]): { solid: MeshArrays | null; flat: MeshArrays | null } {
  const m = new MeshBuilder();
  addPost(m, p);
  for (let k = 0; k < stakes.length; k++) addStake(m, p.seed, stakes[k] as StakePlan);
  return { solid: m.take(), flat: null };
}

function addPost(m: MeshBuilder, p: PostPlan): void {
  const c = frameCx(m, p);
  const y0 = p.ground - SUNK;
  const y1 = p.ground + POST_HEIGHT;
  const look = timber(p.hash + 1, 0.95);
  const dark = boardOf(p.hash + 2);
  // The axis at height y.
  const t = (y: number): number => (y - y0) / (y1 - y0);
  const ax = (y: number): [number, number] => [p.leanS * t(y), p.leanF * t(y)];
  const foot: P3 = [0, 0, y0];
  const head: P3 = [p.leanS, p.leanF, y1];
  // The post: the front side (toward the pad) is laid in two pieces, above and below the board.
  extrude(c, foot, head, [0, 1, 0], rectProfile(POST_SIDE / 2, POST_SIDE / 2), look, look, look, [2]);
  const bLo = p.ground + BOARD_MID - BOARD_SIDE / 2;
  const bHi = p.ground + BOARD_MID + BOARD_SIDE / 2;
  const hs = POST_SIDE / 2;
  const piece = (ya: number, yb: number): void => {
    const [sa, fa] = ax(ya);
    const [sb, fb] = ax(yb);
    c.face([[sa - hs, fa + hs, ya], [sa + hs, fa + hs, ya], [sb + hs, fb + hs, yb], [sb - hs, fb + hs, yb]], [0, 1, 0], look);
  };
  piece(y0, bLo);
  piece(bHi, y1);
  // The board, on the front of the post, its face a hair past 2 cm of timber.
  const [bs, bf] = ax(p.ground + BOARD_MID);
  const f0 = bf + hs;
  const f1 = f0 + BOARD_THICK;
  extrude(c, [bs, f0, p.ground + BOARD_MID], [bs, f1, p.ground + BOARD_MID], [0, 0, 1], rectProfile(BOARD_SIDE / 2, BOARD_SIDE / 2), dark, dark, dark);
  // The walker, in the board's own plane `x` right, `y` up from its middle, a rank each (parts that meet are of different ranks).
  const fp = f1 + PAINT_OUT;
  const at = (x: number, y: number): P3 => [bs + x, fp, p.ground + BOARD_MID + y];
  const paint = (pts: readonly (readonly [number, number])[], rank: number): void => c.face(pts.map((q) => at(q[0], q[1])), [0, 1, 0], PAINT_COL, { paint: rank });
  /** A limb: a quad `w` wide about the segment from `a` to `b`. */
  const limb = (a: readonly [number, number], b: readonly [number, number], w: number, rank: number): void => {
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const l = Math.sqrt(dx * dx + dy * dy);
    const nx = (-dy / l) * (w / 2);
    const ny = (dx / l) * (w / 2);
    paint([[a[0] + nx, a[1] + ny], [b[0] + nx, b[1] + ny], [b[0] - nx, b[1] - ny], [a[0] - nx, a[1] - ny]], rank);
  };
  // The walker, 32 cm tall (80% of the board), every stroke 3.5 cm or wider. Units are the board's own metres, `x` right, `y` up from its middle.
  // The head: an octagon of radius 4 cm.
  paint(Array.from({ length: 8 }, (_, k): readonly [number, number] => [0.03 + Math.cos((2 * Math.PI * (k + 0.5)) / 8) * 0.04, 0.12 + Math.sin((2 * Math.PI * (k + 0.5)) / 8) * 0.04]), 1);
  limb([0.025, 0.075], [-0.015, -0.035], 0.075, 1);
  limb([-0.015, -0.035], [0.08, -0.155], 0.045, 2);
  limb([-0.015, -0.035], [-0.1, -0.155], 0.045, 3);
  limb([0.02, 0.055], [0.115, 0.0], 0.038, 4);
  limb([0.13, 0.15], [0.105, -0.16], 0.036, 5);
}

// ---------------------------------------------------------------------------------------------------------------- the stakes

/** A stake: 7 cm square timber, 1.3 m over the ground at its high edge, its top cut at a slant (4 cm over the 7 cm), leaning at most 4 degrees, a pale band round its top 12 cm, 2 mm proud. Drawn only (never in the simulation's steps). */
export const STAKE_SIDE = 0.07;
export const STAKE_HEIGHT = 1.3;
export const STAKE_CUT = 0.04;
export const STAKE_BAND = 0.12;
export const STAKE_PROUD = 0.002;
export const STAKE_LEAN_MOST = 4;
/** How far a stake stands to the side of the route, and the least path length between the strip's start and the first stake's station. */
export const STAKE_OFFSET = 0.6;
export const STAKE_START = 3;
/** The station of the first stake lies this far outside the flat at least (so the stake itself, 0.6 m aside, is 3 m or more from it). */
export const STAKE_FLAT = STAKE_START + STAKE_OFFSET + 0.1;
/** The path length between stakes, about. */
export const STAKE_EVERY = 10;
/** The stretch under which none stand, and under which one stands. */
export const STAKE_NONE = 6;
export const STAKE_ONE = 12;
/** The most vertices a stake has (nine quads). */
export const STAKE_VERTICES = 36;
/** The most vertices the post plus its stakes have (measured 188 to 404 over the 30 records of the test worlds, 3 to 9 stakes each; the bound allows 12 stakes). */
export const POST_STAKES_MOST = POST_MOST + 12 * STAKE_VERTICES;

export type StakePlan = {
  readonly x: number;
  readonly z: number;
  readonly ground: number;
  readonly hash: number;
  /** The square's yaw as a unit vector, and the lean (the top stands `leanS`, `leanF` over its foot at the top's height; the angle in degrees). */
  readonly fx: number;
  readonly fz: number;
  readonly leanS: number;
  readonly leanF: number;
  readonly lean: number;
  /** The path length along the strip at which the stake stands, from the strip's start. */
  readonly arc: number;
};

/** How many stakes a stretch of `length` metres of path has: none under 6 m, one to 12 m, then one about every 10 m (two at least). */
export function stakeCount(length: number): number {
  if (length < STAKE_NONE) return 0;
  if (length <= STAKE_ONE) return 1;
  return Math.max(2, Math.round(length / STAKE_EVERY) + 1);
}

/**
 * The stakes of a strip: stations `0..last` of `xs`, `zs` (the strip's, `last` the one just before the record's `exit`), the stretch from the first station that is 3 m of path past the strip's start (and `STAKE_FLAT` outside the flat, by `outside`)
 * to station `last`, the stakes evenly over it, each 0.6 m right or left of the route (the side from the stake's index), on the ground's own height there.
 */
export function stakePlans(seed: number, hash: number, xs: ArrayLike<number>, zs: ArrayLike<number>, last: number, outside: (x: number, z: number) => number): { stakes: StakePlan[]; from: number; to: number } {
  const none = { stakes: [] as StakePlan[], from: 0, to: 0 };
  if (last < 1 || last >= xs.length) return none;
  const cum = new Float64Array(last + 1);
  for (let j = 1; j <= last; j++) cum[j] = (cum[j - 1] as number) + Math.hypot((xs[j] as number) - (xs[j - 1] as number), (zs[j] as number) - (zs[j - 1] as number));
  let ja = 0;
  while (ja <= last && !((cum[ja] as number) >= STAKE_START && outside(xs[ja] as number, zs[ja] as number) >= STAKE_FLAT)) ja++;
  if (ja >= last) return none;
  const a0 = cum[ja] as number;
  const a1 = cum[last] as number;
  const n = stakeCount(a1 - a0);
  const stakes: StakePlan[] = [];
  let j = ja;
  for (let i = 0; i < n; i++) {
    const a = n === 1 ? (a0 + a1) / 2 : a0 + ((a1 - a0) * i) / (n - 1);
    while (j + 1 < last && (cum[j + 1] as number) < a) j++;
    const seg = (cum[j + 1] as number) - (cum[j] as number);
    if (seg < 1e-9) continue;
    const t = Math.min(1, Math.max(0, (a - (cum[j] as number)) / seg));
    const dx = ((xs[j + 1] as number) - (xs[j] as number)) / seg;
    const dz = ((zs[j + 1] as number) - (zs[j] as number)) / seg;
    const side = i % 2 === 0 ? 1 : -1;
    const x = (xs[j] as number) + ((xs[j + 1] as number) - (xs[j] as number)) * t + dz * STAKE_OFFSET * side;
    const z = (zs[j] as number) + ((zs[j + 1] as number) - (zs[j] as number)) * t - dx * STAKE_OFFSET * side;
    const id = Math.imul(hash | 0, 31) + i * 7 + 5;
    const lean = STAKE_LEAN_MOST * (0.1 + 0.9 * hash01(id, 81));
    const a2 = hash01(id, 82) * Math.PI * 2;
    const yaw = hash01(id, 83) * Math.PI;
    const run = (STAKE_HEIGHT + SUNK) * Math.tan((lean * Math.PI) / 180);
    stakes.push({ x, z, ground: elevationSampleAt(seed, x, z).h, hash: id, fx: Math.cos(yaw), fz: Math.sin(yaw), leanS: Math.cos(a2) * run, leanF: Math.sin(a2) * run, lean, arc: a });
  }
  return { stakes, from: a0, to: a1 };
}

const CORNERS: readonly (readonly [number, number])[] = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
const OUTWARD: readonly (readonly [number, number])[] = [[0, -1], [1, 0], [0, 1], [-1, 0]];

function addStake(m: MeshBuilder, seed: number, k: StakePlan): void {
  const c = frameCx(m, { seed, x: k.x, z: k.z, fx: k.fx, fz: k.fz });
  const hs = STAKE_SIDE / 2;
  const y0 = k.ground - SUNK;
  const y1 = k.ground + STAKE_HEIGHT;
  const look = timber(k.hash, 0.95);
  const tt = (y: number): number => (y - y0) / (y1 - y0);
  const at = (q: number, y: number): P3 => {
    const cs = CORNERS[q % 4] as readonly [number, number];
    return [k.leanS * tt(y) + cs[0] * hs, k.leanF * tt(y) + cs[1] * hs, y];
  };
  const topY = (q: number): number => y1 - (STAKE_CUT * (1 - (CORNERS[q % 4] as readonly [number, number])[1])) / 2;
  for (let q = 0; q < 4; q++) {
    const o = OUTWARD[q] as readonly [number, number];
    const r = (q + 1) % 4;
    // The side: the corner `q` to `r`; the bottom at the foot, the top at the cut.
    c.face([at(q, y0), at(r, y0), at(r, topY(r)), at(q, topY(q))], [o[0], o[1], 0], look);
  }
  for (let q = 0; q < 4; q++) {
    const o = OUTWARD[q] as readonly [number, number];
    const r = (q + 1) % 4;
    // The band, 2 mm out of the side, all along the cut's slant.
    const lift = (i: number, up: number): P3 => {
      const base = at(i, topY(i) - up);
      return [base[0] + o[0] * STAKE_PROUD, base[1] + o[1] * STAKE_PROUD, base[2]];
    };
    c.face([lift(q, STAKE_BAND), lift(r, STAKE_BAND), lift(r, 0), lift(q, 0)], [o[0], o[1], 0], PAINT_COL, { paint: 1 });
  }
  c.face([0, 1, 2, 3].map((q) => at(q, topY(q))), [0, 0, 1], look);
}
