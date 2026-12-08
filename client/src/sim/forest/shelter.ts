/**
 * A trail shelter (stage 14a): the log lean-to at the end of a trailhead's route (`trailhead.ts`), a pure function of the record: a roof sloping down to a back wall and two side walls of round logs, open at the front toward the walker
 * arriving (the record's `fx`, `fz` turned about), a plank floor on four corner posts, a bench along the back wall, a fire ring in front, and by the hash one of three states with the loose things that go with it.
 *
 * The frame is the site's: the origin at the middle of the floor, `f` along the open front's direction `(fx, fz)` (out of the shelter), `s` along `(-fz, fx)` across it (as the cabin's and the table's frames).
 * - **The size** by hash: 3.6, 4.2 or 4.8 m across (`width`) by 2.6 or 3.0 m deep (`depth`).
 * - **The floor** of planks, its top `FLOOR_LIFT` (25 cm) over the highest ground under it (its four corners, the middles of its sides and its middle), on four corner posts, each as long as its ground needs (`ground`).
 * - **The roof** over the floor: 2.3 m at the front eave and 1.4 m at the back (`roofFront`, `roofBack`, world heights), sagging by `sag` at the middle of the front eave (none but in state 2).
 * - **The bench** along the back wall, 45 cm high and 40 cm deep, from wall to wall; in state 2 one end is down (`bench.broken` is the side, -1 or 1, along `s`; 0 where it stands).
 * - **The fire ring** `RING_OUT` (2.6 m) in front of the open side, radius `RING_RADIUS`.
 * - **The state, by hash, in thirds:** 0 kept (a stack of split wood by a side wall inside, a broom of twigs leaning against the front end of the other); 1 someone was just here (a pack and a bedroll on the bench, a pair of boots side by side at the floor's front
 *   edge, a mug by the fire ring); 2 long empty (the bench broken, the roof sagging, a drift of needles on the floor).
 * Every place is a whole number of centimetres. What the plan says is solid is `shelterSteps.ts`. Allocates; made once per record by whoever asks (`shelterStepsNear` keeps what it makes).
 *
 * Simulation code: `+ - * /`, `floor`, `round`, `abs`, `min`, `max`, `sqrt` only.
 */
import { elevationSampleAt } from "@csarkosh/engine/sim/terrain";
import { unit01 } from "./camp.js";
import type { Trailhead } from "./trailhead.js";

/** A log wall's thickness, the floor's lift over the highest ground, the eaves over the floor, the bench's height and depth, the fire ring's distance from the floor's front edge and its radius. */
export const WALL = 0.2;
export const FLOOR_LIFT = 0.25;
export const EAVE_FRONT = 2.3;
export const EAVE_BACK = 1.4;
export const BENCH_HEIGHT = 0.45;
export const BENCH_DEPTH = 0.4;
export const RING_OUT = 2.6;
export const RING_RADIUS = 0.55;
/** The widths and depths a shelter may have, metres. */
export const WIDTHS: readonly number[] = [3.6, 4.2, 4.8];
export const DEPTHS: readonly number[] = [2.6, 3.0];
/** The farthest any loose thing or the ring's edge lies from the site, in plan, metres. */
export const SHELTER_REACH = 5;

/** What a loose thing is. */
export const THING_WOOD = 0;
export const THING_BROOM = 1;
export const THING_PACK = 2;
export const THING_BOOTS = 3;
export const THING_MUG = 4;
export const THING_BEDROLL = 5;
export const THING_NEEDLES = 6;

/** A loose thing: its centre in the shelter's frame, the way it faces (a quarter turn, a unit direction in the frame; its length lies along `(df, -ds)`), its size and what it stands on. */
export type ShelterThing = {
  /** `THING_*`. */
  readonly kind: number;
  readonly s: number;
  readonly f: number;
  readonly ds: number;
  readonly df: number;
  /** Along `(df, -ds)` and across it, metres. */
  readonly length: number;
  readonly width: number;
  /** 0 on the plank floor, 1 on the bench's top, 2 on the ground. */
  readonly on: 0 | 1 | 2;
  /** The world height of what it stands on. */
  readonly y: number;
};

export type ShelterPlan = {
  readonly seed: number;
  /** The stop's number in the world, and the record's hash. */
  readonly number: number;
  readonly hash: number;
  /** The site: the floor's middle. */
  readonly x: number;
  readonly z: number;
  /** The direction of the open front, out of the shelter (the arriving walker's direction turned about): a unit vector. */
  readonly fx: number;
  readonly fz: number;
  /** 0 kept, 1 just here, 2 long empty. */
  readonly state: 0 | 1 | 2;
  /** Across (along `s`) and deep (along `f`), metres. */
  readonly width: number;
  readonly depth: number;
  /** The floor's top surface, world height (level). */
  readonly floor: number;
  /** The ground under the four corner posts, in the order (-s, -f), (+s, -f), (+s, +f), (-s, +f); and the highest ground under the floor. */
  readonly ground: readonly [number, number, number, number];
  readonly groundMax: number;
  /** The roof's height over the front eave and over the back wall (world heights, before the sag) and how far the front eave's middle sags (0 unless the state is 2). */
  readonly roofFront: number;
  readonly roofBack: number;
  readonly sag: number;
  /** The bench along the back wall: from `s0` to `s1` across and `f0` to `f1` deep, its top `BENCH_HEIGHT` over the floor, and which end is down (-1 or 1 along `s`), 0 where it stands whole. */
  readonly bench: { readonly s0: number; readonly s1: number; readonly f0: number; readonly f1: number; readonly broken: -1 | 0 | 1 };
  /** The fire ring: its middle in the frame, its radius and the ground under it. */
  readonly ring: { readonly s: number; readonly f: number; readonly radius: number; readonly ground: number };
  readonly things: readonly ShelterThing[];
};

/** The world point of the plan's point `(s, f)`. */
export function shelterWorld(p: ShelterPlan, s: number, f: number): readonly [number, number] {
  return [p.x - p.fz * s + p.fx * f, p.z + p.fx * s + p.fz * f];
}

/** Out of line: the plan of a trailhead's shelter. */
export function shelterPlan(th: Trailhead): ShelterPlan {
  const seed = th.seed;
  const hash = th.hash;
  // The open front faces the walker arriving.
  const fx = -th.fx;
  const fz = -th.fz;
  const u = (salt: number): number => unit01(hash, salt);
  const pick = (salt: number, n: number): number => Math.floor(u(salt) * n);
  /** A whole number of centimetres in [-m, m], in metres. */
  const cm = (salt: number, m: number): number => (Math.floor(u(salt) * (2 * m + 1)) - m) / 100;
  const groundAt = (s: number, f: number): number => elevationSampleAt(seed, th.x - fz * s + fx * f, th.z + fx * s + fz * f).h;
  const width = WIDTHS[pick(1, 3)] as number;
  const depth = DEPTHS[pick(2, 2)] as number;
  const r = u(3);
  const state: 0 | 1 | 2 = r < 1 / 3 ? 0 : r < 2 / 3 ? 1 : 2;
  const hw = width / 2;
  const hd = depth / 2;
  const ground: [number, number, number, number] = [groundAt(-hw, -hd), groundAt(hw, -hd), groundAt(hw, hd), groundAt(-hw, hd)];
  const groundMax = Math.max(ground[0], ground[1], ground[2], ground[3], groundAt(0, -hd), groundAt(0, hd), groundAt(-hw, 0), groundAt(hw, 0), groundAt(0, 0));
  const floor = groundMax + FLOOR_LIFT;
  const roofFront = floor + EAVE_FRONT;
  const roofBack = floor + EAVE_BACK;
  const sag = state === 2 ? (25 + 5 * pick(4, 6)) / 100 : 0;
  const benchTop = floor + BENCH_HEIGHT;
  const broken: -1 | 0 | 1 = state === 2 ? (u(5) < 0.5 ? -1 : 1) : 0;
  const bench = { s0: -(hw - WALL), s1: hw - WALL, f0: -hd + WALL, f1: -hd + WALL + BENCH_DEPTH, broken };
  const ringF = hd + RING_OUT;
  const ring = { s: 0, f: ringF, radius: RING_RADIUS, ground: groundAt(0, ringF) };
  const things: ShelterThing[] = [];
  const side = u(10) < 0.5 ? -1 : 1;
  if (state === 0) {
    // A stack of split wood by one side wall, standing against it; a broom of twigs leaning against the front end of the other.
    things.push({ kind: THING_WOOD, s: side * (hw - WALL - 0.3), f: cm(11, 15), ds: -side, df: 0, length: 1.2, width: 0.5, on: 0, y: floor });
    things.push({ kind: THING_BROOM, s: -side * (hw - WALL - 0.15), f: hd - 0.8, ds: side, df: 0, length: 1.3, width: 0.1, on: 0, y: floor });
  } else if (state === 1) {
    // A pack and a bedroll on the bench (the pack nearer the middle on one side, the roll along the bench on the other), boots side by side at the floor's front edge, a mug beside the fire ring.
    const benchF = (bench.f0 + bench.f1) / 2;
    things.push({ kind: THING_PACK, s: side * (0.4 + pick(12, 6) / 10), f: benchF, ds: 0, df: 1, length: 0.5, width: 0.35, on: 1, y: benchTop });
    things.push({ kind: THING_BEDROLL, s: -side * (0.75 + pick(13, 3) / 10), f: benchF, ds: 0, df: 1, length: 0.9, width: 0.3, on: 1, y: benchTop });
    things.push({ kind: THING_BOOTS, s: cm(14, 100), f: hd - 0.35, ds: 0, df: 1, length: 0.3, width: 0.3, on: 0, y: floor });
    const mugS = (u(15) < 0.5 ? -1 : 1) * 0.8;
    things.push({ kind: THING_MUG, s: mugS, f: ringF, ds: 0, df: 1, length: 0.1, width: 0.1, on: 2, y: groundAt(mugS, ringF) });
  } else {
    // A drift of needles blown in at the front on one side.
    things.push({ kind: THING_NEEDLES, s: side * (hw / 2), f: cm(16, 40), ds: 0, df: 1, length: 1.4, width: 0.9, on: 0, y: floor });
  }
  return {
    seed,
    number: th.number,
    hash,
    x: th.x,
    z: th.z,
    fx,
    fz,
    state,
    width,
    depth,
    floor,
    ground,
    groundMax,
    roofFront,
    roofBack,
    sag,
    bench,
    ring,
    things,
  };
}
