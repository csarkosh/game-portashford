/**
 * The trail's marker post (`sim/forest/trailhead.ts`'s `postX`, `postZ`): a 1.5 m squared timber, 12 cm each way, weathered grey-brown, leaning a degree or two by the hash (never over three), standing on the ground's own height, with a board 28 cm square and 2 cm
 * thick near its top, turned to face the middle of the pad it leaves, and on the board a walker in flat pale paint, 3 mm proud: an octagon of a head, a torso leaning forward, two legs striding, an arm reaching to a staff. No word, no letter, no number.
 *
 * Coloured quads only (no atlas, no texture of its own: the timber is the town's weathered-plank layer, as the shelter's is). The paint is laid as the town lays paint (`paint.ts`): each part a rank of its own (parts that meet are of different ranks, so the depth
 * buffer is never asked to tell two faces of one rank apart). The post's front face is not laid behind the board (two pieces, above and below it), so no two faces of the one look the same way within 2 cm.
 */
import { elevationSampleAt } from "@csarkosh/engine/sim/terrain";
import type { Trailhead } from "../../sim/forest/trailhead.js";
import { MeshBuilder, hash01, type MeshArrays, type Rgb } from "../town/meshBuilder.js";
import { frameCx, type Look } from "./cabinGeometry.js";
import { extrude, rectProfile, type P3 } from "./extrudeGeometry.js";

export type { MeshArrays };

/** The post's height over the ground, its side, the board's side and thickness, and where the board's middle stands over the ground. */
export const POST_HEIGHT = 1.5;
export const POST_SIDE = 0.12;
export const BOARD_SIDE = 0.28;
export const BOARD_THICK = 0.02;
export const BOARD_MID = 1.3;
/** The least the post leans, and the most, degrees. */
export const POST_LEAN_MOST = 3;
/** How far the post's foot goes into the ground. */
const SUNK = 0.1;
/** How far the paint lies out of the board's face. */
const PAINT_OUT = 0.003;
/** The most vertices a post has. */
export const POST_MOST = 200;

const PAINT_COL: Rgb = [0.8, 0.76, 0.64];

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

/** The weathered timber, brown or grey by the hash, as the shelter's. */
function timber(id: number, k: number): Look {
  const v = (0.8 + 0.3 * hash01(id, 11)) * k * 1.3;
  const grey = hash01(id, 17) < 0.5;
  const tint: Rgb = grey ? [3.1 * v, 3.0 * v, 2.9 * v] : [2.7 * v, 2.3 * v, 1.9 * v];
  const colour: Rgb = grey ? [0.41 * v, 0.4 * v, 0.38 * v] : [0.36 * v, 0.29 * v, 0.22 * v];
  return { layer: "planks_weathered", tint, colour, wear: 0.3, kind: "grime", wear2: 0.2, kind2: "moss", turned: false, shift: 2 * hash01(id, 13) };
}

/** The post's arrays: one standing mesh. */
export function postArrays(p: PostPlan): { solid: MeshArrays | null; flat: MeshArrays | null } {
  const m = new MeshBuilder();
  const c = frameCx(m, p);
  const y0 = p.ground - SUNK;
  const y1 = p.ground + POST_HEIGHT;
  const look = timber(p.hash + 1, 0.95);
  const dark = timber(p.hash + 2, 0.7);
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
  // The head: an octagon.
  paint(Array.from({ length: 8 }, (_, k): readonly [number, number] => [0.022 + Math.cos((2 * Math.PI * (k + 0.5)) / 8) * 0.027, 0.086 + Math.sin((2 * Math.PI * (k + 0.5)) / 8) * 0.027]), 1);
  limb([0.016, 0.052], [-0.012, -0.024], 0.04, 1);
  limb([-0.012, -0.024], [0.055, -0.1], 0.028, 2);
  limb([-0.012, -0.024], [-0.07, -0.1], 0.028, 3);
  limb([0.018, 0.04], [0.078, 0.0], 0.02, 4);
  limb([0.088, 0.105], [0.072, -0.108], 0.012, 5);
  return { solid: m.take(), flat: null };
}
