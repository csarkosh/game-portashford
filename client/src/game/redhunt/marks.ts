/**
 * The way marks, as pure geometry: the rules put a mark beside each path every 13 to 26 m (`world.marks`: its place on the corridor's edge, its path, the site's theme the path leads to, one of four kinds
 * and the side of the path it stands on), and this draws one small thing at each, in the theme of the site the path leads to, from the live game's own pieces at the sizes of its sites (survey A2):
 *
 * - the old mill's: a stack of three planks' worth of `logs` strapped in iron, five `planks` leaning on a stake, a `sawhorse`, a `stake` with the enamel tag "MILL";
 * - the stone well's: a verdigris `pipe` on two chocks with a copper collar, the yard's `bucket`, a `trough` with a mossy rim, a `stake` ("WELL");
 * - the sexton's lodge's: a leaning `stone` with a mossy dome, the yard's `cross`, a `cairn`, a `stake` ("LODGE").
 *
 * The road's marks (the way in from the trailhead leads to no site) have no theme and are left bare. Nothing here touches the GPU (`marksParts.ts` makes the meshes); the same seed gives the same arrays.
 *
 * **Where a thing stands.** Each thing is built in its own frame (x along the path, y up, z toward the path) and turned by its seed's yaw; it is then pushed outward from the mark until its nearest part is on
 * the corridor's edge (`world.half` from the centre line), a hand's breadth inside what the walker's body (0.29 m) leaves. Where the rules' own walk (`clearance.ts`) says another corridor or a clearing's open
 * ground lets a walker's centre within `EYE_CLEAR` of a part, the thing is moved further out in 0.1 m steps, up to 1.2 m, and left out (counted) if it still is not clear. Trees are not moved for: a mark may land by a trunk.
 */
import type { MeshArrays, Vec3 } from "../town/meshBuilder.js";
import type { Point } from "../../wood/region.js";
import { KIND, stream } from "../../wood/world/rand.js";
import type { Mark, Theme, World } from "../../wood/world/types.js";
import { gap, footGap, EYE_CLEAR, standsNear, type Footprint } from "./clearance.js";
import { fenceFootprints } from "./fence.js";
import { gateFootprints } from "./gates.js";
import { poleFootprints } from "./line.js";
import { joinArrays } from "./church.js";
import { Joinery, worldMapper, type Kind } from "./joinery.js";
import { nightFor } from "./night.js";
import { SITE_PLAQUES, namePlaque, type SignLayout } from "./phone.js";
import { GROUND_Y } from "./redWorld.js";

/** The four things of each theme, by kind (`Mark.kind`). */
export const MARK_SET: Record<Theme, readonly [string, string, string, string]> = {
  mill: ["logs", "planks", "sawhorse", "stake"],
  well: ["pipe", "bucket", "trough", "stake"],
  lodge: ["stone", "cross", "cairn", "stake"],
};

const TURN_SALT = 8401;
/** The yaw a thing is turned by, at most (rad), and how far from the centre line a thing may reach at its farthest (m) before its yaw is narrowed. */
const MAX_TURN = 0.5;
const MAX_REACH = 1.35;
/** How the thing is moved out where the walk says it is not clear: by steps of this many metres, up to this far. */
const STEP = 0.1;
const MAX_SHIFT = 1.2;
/** How far (m) a thing's footprint keeps from a pole, a fence or a gate frame, and how far along the path it may be slid for it (steps of `STEP`, both ways), and the yaws it is narrowed to, as fractions of its yaw, if no slide serves. */
const OBSTACLE_CLEAR = 0.03;
const MAX_SLIDE = 1.2;
const NARROWER = [0.6, 0.3, 0] as const;
/** The grid step of the walk that finds where a walker's centre can stand. */
const STAND_STEP = 0.1;

// ---- the pieces, in the thing's own frame ----

type V = readonly [number, number, number];
type Axes = readonly [V, V, V];
const IDENTITY: Axes = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
/** `v` turned about the x axis by `rx` and then about the z axis by `rz`. */
const rot = (v: V, rx: number, rz: number): V => {
  const c1 = Math.cos(rx), s1 = Math.sin(rx);
  const y = v[1] * c1 - v[2] * s1, z = v[1] * s1 + v[2] * c1;
  const c2 = Math.cos(rz), s2 = Math.sin(rz);
  return [v[0] * c2 - y * s2, v[0] * s2 + y * c2, z];
};
const turn = (A: Axes, rx: number, rz: number): Axes => [rot(A[0], rx, rz), rot(A[1], rx, rz), rot(A[2], rx, rz)];

/** A piece with its own gain on top of the surface's: `end` the cut ends of the logs (paler by `END_GRAIN`), and `cross` (the lodge's cross), `copper` (the collar and the hoops) and `chock` (the pipe's chocks), each by its gain in `night.ts`' `marks`. */
type Own = "end" | "cross" | "copper" | "chock";
type Piece =
  | { t: "box"; k: Kind; c: V; s: V; A: Axes; colour?: number; own?: Own }
  | { t: "rod"; k: Kind; a: V; b: V; r: number; rb?: number; colour?: number; own?: Own }
  | { t: "oval"; k: Kind; c: V; r: V; A: Axes; colour?: number; own?: Own }
  | { t: "tag"; c: V; s: V };

/** How much paler than the barrel a log's cut end is. */
const END_GRAIN = 1.5;

const box = (k: Kind, c: V, s: V, o: { rx?: number; rz?: number; colour?: number; own?: Own } = {}): Piece => ({ t: "box", k, c, s, A: turn(IDENTITY, o.rx ?? 0, o.rz ?? 0), colour: o.colour, own: o.own });
const rod = (k: Kind, a: V, b: V, r: number, o: { rb?: number; colour?: number; own?: Own } = {}): Piece => ({ t: "rod", k, a, b, r, rb: o.rb, colour: o.colour, own: o.own });
const oval = (k: Kind, c: V, r: V, o: { rx?: number; rz?: number; colour?: number } = {}): Piece => ({ t: "oval", k, c, r, A: turn(IDENTITY, o.rx ?? 0, o.rz ?? 0), colour: o.colour });

/** Every piece leaned about the foot of the thing (its origin on the ground): the top goes toward -z by `rx` (away from the path) and toward -x by `rz`. */
const lean = (pieces: Piece[], rx: number, rz: number, lift = 0): Piece[] =>
  pieces.map((p): Piece => {
    const up = (v: V): V => {
      const q = rot(v, rx, rz);
      return [q[0], q[1] + lift, q[2]];
    };
    if (p.t === "rod") return { ...p, a: up(p.a), b: up(p.b) };
    if (p.t === "tag") return p;
    return { ...p, c: up(p.c), A: turn(p.A, rx, rz) };
  });

/** The lowest height a piece reaches (a rod's ends less their radii, a box's corners, an oval's radii: all a little low, never high). */
function lowest(p: Piece): number {
  if (p.t === "tag") return Infinity;
  if (p.t === "rod") {
    const len = Math.hypot(p.b[0] - p.a[0], p.b[1] - p.a[1], p.b[2] - p.a[2]) || 1;
    const flat = Math.sqrt(Math.max(0, 1 - ((p.b[1] - p.a[1]) / len) ** 2));
    return Math.min(p.a[1] - p.r * flat, p.b[1] - (p.rb ?? p.r) * flat);
  }
  const size: V = p.t === "oval" ? [p.r[0] * 2, p.r[1] * 2, p.r[2] * 2] : p.s;
  let m = Infinity;
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) m = Math.min(m, p.c[1] + (p.A[0][1] * sx * size[0] + p.A[1][1] * sy * size[1] + p.A[2][1] * sz * size[2]) / 2);
  return m;
}

/** The pieces set down so that the lowest rests on the ground. */
function seat(pieces: Piece[]): Piece[] {
  return lean(pieces, 0, 0, -Math.min(...pieces.map(lowest)));
}

/** The colours the sites' pieces are laid in: the yard's iron and enamel body (`yards.ts`), and the live pipe's own, a dark verdigris copper with a dull copper collar. */
const COLOUR = { pipe: 0x2e3a34, copper: 0x6b3f26, pail: 0x3a3d40, yardIron: 0x57463a, enamelBody: 0x182320 } as const;

/** The stake's enamel tag: 0.42 m wide on the stake's face toward the path, the picture's aspect (`namePlaque`). */
export const TAG = { width: 0.42, height: (0.42 * namePlaque("x").h) / namePlaque("x").w, depth: 0.02, y: 0.76 } as const;
const STAKE_FACE = 0.045;
const FACE_LIFT = 0.0008;

function stake(): Piece[] {
  return [
    box("timber", [0, 0.5, 0], [0.09, 1.0, 0.09]),
    box("iron", [0, TAG.y, STAKE_FACE + TAG.depth / 2], [TAG.width, TAG.height, TAG.depth], { colour: COLOUR.enamelBody }),
    { t: "tag", c: [0, TAG.y, STAKE_FACE + TAG.depth + FACE_LIFT], s: [TAG.width, TAG.height, 0] },
  ];
}

/** The pipe's axis: from the sunk end up to the raised one (the pipe lies at a slight angle, its low end 5 cm into the ground). */
const PIPE = { r: 0.125, from: -0.55, to: 0.55, low: 0.125 - 0.05, high: 0.245, collar: 0.174 } as const;
const pipeY = (x: number): number => PIPE.low + ((x - PIPE.from) * (PIPE.high - PIPE.low)) / (PIPE.to - PIPE.from);

/** The pail's sizes: bottom and top radius, height, the hoops' height and thickness, the bail's radius. */
const PAIL = { bottom: 0.13, top: 0.17, h: 0.3, hoop: 0.03, hoops: [0.025, 0.255], bail: 0.17 } as const;
const pailR = (y: number): number => PAIL.bottom + ((PAIL.top - PAIL.bottom) * y) / PAIL.h;

/** What each thing is made of, from the seed's detail stream of its mark (`rng`: the slide and turn of each log, which side the stakes stand on, whether the pail lies on its side). */
const THINGS: Record<string, (rng: () => number) => Piece[]> = {
  // Five round logs, three on the ground and two in the hollows above, turned a degree or two and slid along a little so the ends are not flush; two short stakes hold the stack at one side.
  logs: (rng) => {
    const out: Piece[] = [];
    const log = (z: number, y: number, r: number): void => {
      const slide = (rng() * 2 - 1) * 0.04, yaw = (rng() * 2 - 1) * 0.03, half = 0.75;
      const a: V = [-half + slide, y, z - half * Math.sin(yaw)], b: V = [half + slide, y, z + half * Math.sin(yaw)];
      const len = Math.hypot(b[0] - a[0], b[2] - a[2]);
      const d: V = [(b[0] - a[0]) / len, 0, (b[2] - a[2]) / len];
      const disc = 0.012;
      out.push(rod("timber", a, b, r));
      out.push(rod("timber", b, [b[0] + d[0] * disc, y, b[2] + d[2] * disc], r * 0.985, { own: "end" }));
      out.push(rod("timber", a, [a[0] - d[0] * disc, y, a[2] - d[2] * disc], r * 0.985, { own: "end" }));
    };
    for (const z of [-0.25, 0, 0.25]) log(z, 0.12, 0.12);
    for (const z of [-0.125, 0.125]) log(z, 0.12 + Math.sqrt((0.12 + 0.115) ** 2 - 0.125 ** 2), 0.115);
    const side = rng() < 0.5 ? -1 : 1;
    for (const x of [-0.5, 0.5]) out.push(box("timber", [x, 0.225, side * 0.43], [0.07, 0.45, 0.07]));
    return out;
  },
  // Five boards of the deck, 1.1 long, leaning back on a stake behind them.
  planks: () => [
    ...[-0.48, -0.24, 0, 0.24, 0.48].map((x, i) => box("timber", [x, 0.52, 0.0], [0.23, 1.1, 0.086], { rx: -0.42 + [0, 0.03, -0.02, 0.02, -0.03][i]! })),
    box("timber", [0, 0.5, -0.3], [0.09, 1.0, 0.09]),
  ],
  // A rail 1.1 long on two legs splayed outward, 0.7 high, the whole 1.2 m across at most.
  sawhorse: () => [
    box("timber", [0, 0.67, 0], [1.1, 0.09, 0.09]),
    ...[-1, 1].map((s) => box("timber", [s * 0.4695, 0.343, 0], [0.07, 0.7, 0.07], { rz: s * 0.2 })),
  ],
  stake,
  // The pipe of the yard on two chocks at a slight angle, its low end sunk, one dull copper collar.
  pipe: () => [
    rod("iron", [PIPE.from, pipeY(PIPE.from), 0], [PIPE.to, pipeY(PIPE.to), 0], PIPE.r, { colour: COLOUR.pipe }),
    rod("iron", [0.09, pipeY(0.09), 0], [0.21, pipeY(0.21), 0], PIPE.collar, { colour: COLOUR.copper, own: "copper" }),
    ...[0, 0.4].map((x) => {
      const h = pipeY(x) - PIPE.r;
      return box("timber", [x, h / 2, 0], [0.18, h, 0.34], { own: "chock" });
    }),
  ],
  // A tapered pail with a bail and two hoops, on its side for half the marks.
  bucket: (rng) => {
    const tipped = rng() < 0.5, way = rng() < 0.5 ? -1 : 1;
    const n = 6;
    const pieces: Piece[] = [rod("iron", [0, 0, 0], [0, PAIL.h, 0], PAIL.bottom, { rb: PAIL.top, colour: COLOUR.pail })];
    for (const y of PAIL.hoops) pieces.push(rod("iron", [0, y, 0], [0, y + PAIL.hoop, 0], pailR(y) + 0.008, { rb: pailR(y + PAIL.hoop) + 0.008, colour: COLOUR.copper, own: "copper" }));
    for (let k = 0; k < n; k++) {
      const p = (i: number): V => [-PAIL.bail * Math.cos((Math.PI * i) / n), PAIL.h + PAIL.bail * Math.sin((Math.PI * i) / n), 0];
      pieces.push(rod("iron", p(k), p(k + 1), 0.008, { colour: COLOUR.pail }));
    }
    return tipped ? seat(lean(pieces, 0, way * (Math.PI / 2 + Math.atan((PAIL.top - PAIL.bottom) / PAIL.h)))) : pieces;
  },
  // A stone trough with a mossy rim.
  trough: () => [
    box("block", [0, 0.2, 0], [1.1, 0.4, 0.5]),
    ...[-1, 1].map((s) => box("lichen", [0, 0.43, s * 0.205], [1.14, 0.06, 0.09])),
    ...[-1, 1].map((s) => box("lichen", [s * 0.525, 0.43, 0], [0.09, 0.06, 0.32])),
  ],
  stone: () => lean([box("block", [0, 0.445, 0], [0.73, 0.89, 0.33]), oval("lichen", [0, 0.89, 0], [0.365, 0.12, 0.165])], (-6 * Math.PI) / 180, 0, 0.012),
  // The yard's cross-post raised: 1.15 m out of the ground, its arm at 0.85, in the pale stone.
  cross: () => lean([
    box("block", [0, 0.06, 0], [0.3, 0.12, 0.3]),
    box("block", [0, 0.575, 0], [0.122, 1.15, 0.145], { own: "cross" }),
    box("block", [0, 0.85, 0], [0.52, 0.11, 0.15], { own: "cross" }),
  ], -0.04, 0.05, 0.01),
  // Three stones of the yard's rubble, the largest 0.5 across.
  cairn: () => [
    oval("block", [0, 0.15, 0], [0.25, 0.15, 0.21], { rz: 0.1 }),
    oval("block", [0.04, 0.37, 0.02], [0.18, 0.12, 0.16], { rz: -0.15 }),
    oval("block", [-0.03, 0.55, 0], [0.12, 0.09, 0.11], { rz: 0.2 }),
  ],
};
for (const theme of Object.keys(MARK_SET) as Theme[]) for (const name of MARK_SET[theme]) if (THINGS[name] === undefined) throw new Error("marks: no thing named " + name);

/** The plan points (x, z in the thing's frame) every piece reaches, for its footprint and its extent: a box's eight corners, a rod's ends (a radius each way), an oval's bounding box. */
function pointsOf(p: Piece): [number, number][] {
  const out: [number, number][] = [];
  if (p.t === "rod") {
    // A rod: its ends, a radius each way across its plan direction and (a tilted end's cap) a little along it; a plumb one, a square of its radius.
    const dx = p.b[0] - p.a[0], dz = p.b[2] - p.a[2], flat = Math.hypot(dx, dz), len = Math.hypot(flat, p.b[1] - p.a[1]);
    const ends: [V, number][] = [[p.a, p.r], [p.b, p.rb ?? p.r]];
    for (const [e, r] of ends) {
      if (flat < 1e-6) {
        for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) out.push([e[0] + sx * r, e[2] + sz * r]);
      } else {
        const ux = dx / flat, uz = dz / flat, pad = (r * Math.abs(p.b[1] - p.a[1])) / len;
        for (const along of [-pad, pad]) for (const across of [-r, r]) out.push([e[0] + ux * along - uz * across, e[2] + uz * along + ux * across]);
      }
    }
    return out;
  }
  const size: V = p.t === "oval" ? [p.r[0] * 2, p.r[1] * 2, p.r[2] * 2] : p.s;
  const A: Axes = p.t === "tag" ? IDENTITY : p.A;
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
    out.push([
      p.c[0] + (A[0][0] * sx * size[0] + A[1][0] * sy * size[1] + A[2][0] * sz * size[2]) / 2,
      p.c[2] + (A[0][2] * sx * size[0] + A[1][2] * sy * size[1] + A[2][2] * sz * size[2]) / 2,
    ]);
  }
  return out;
}

// ---- the places ----

export type Thing = {
  /** The mark's index in `world.marks`, and the mark itself. */
  index: number;
  mark: Mark;
  /** The thing's name (`MARK_SET`), null for the road's marks. */
  name: string | null;
  /** `drawn`, or why not: `road` (no site) or `clearance` (still not clear after the greatest move). */
  why: "drawn" | "road" | "clearance";
  /** How far it was moved out for the walk's clearance (m, a multiple of 0.1). */
  shift: number;
  /** How far it was slid along the path (m, a multiple of 0.1, signed) to stand clear of a pole, a fence or a gate frame. */
  slide: number;
  /** Its direction along its frame's x axis, in the plan (rad, `atan2(z, x)`). */
  heading: number;
  /** How far its long axis is turned from the path's direction at the mark (rad, folded into a quarter turn either way): the seed's yaw, as narrowed. */
  turn: number;
  /** Where its frame's origin stands, and the unit vectors of its x axis (`a`) and its z axis (`b`, toward the path), in the plan. */
  origin: Point;
  a: Point;
  b: Point;
  /** The parts' footprints (oriented rectangles in the plan), empty where it is not drawn. */
  footprints: Footprint[];
};

const PLANS = new WeakMap<World, Thing[]>();
const OBSTACLES = new WeakMap<World, Footprint[]>();

/** What a thing may not touch: every pole's foot, every site's fence (foot rail and posts) and gate frames and shut leaves. */
function obstaclesOf(world: World): Footprint[] {
  let o = OBSTACLES.get(world);
  if (o === undefined) {
    o = [...poleFootprints(world), ...world.areas.flatMap((area) => fenceFootprints(world, area)), ...gateFootprints(world, true)];
    OBSTACLES.set(world, o);
  }
  return o;
}
/** The pieces each thing is made of, from the detail stream of its mark. */
const PIECES = new WeakMap<Thing, Piece[]>();
const DETAIL_SALT = 8500;

/** The nearest point of a path's centre line to `p`: the unit tangent there. */
function tangentAt(line: Point[], p: Point): Point {
  let best = Infinity, t: Point = { x: 1, z: 0 };
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1] as Point, b = line[i] as Point;
    const ex = b.x - a.x, ez = b.z - a.z;
    const l2 = ex * ex + ez * ez;
    const s = l2 > 0 ? Math.min(1, Math.max(0, ((p.x - a.x) * ex + (p.z - a.z) * ez) / l2)) : 0;
    const d = Math.hypot(a.x + ex * s - p.x, a.z + ez * s - p.z);
    if (d < best && l2 > 0) {
      best = d;
      const l = Math.sqrt(l2);
      t = { x: ex / l, z: ez / l };
    }
  }
  return t;
}

/** A thing at origin `o` with frame `a`, `b`: the footprints of its pieces. */
function footprintsOf(pieces: Piece[], o: Point, a: Point, b: Point): Footprint[] {
  return pieces.map((p): Footprint => {
    const pts = pointsOf(p);
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const [x, z] of pts) {
      x0 = Math.min(x0, x); x1 = Math.max(x1, x);
      z0 = Math.min(z0, z); z1 = Math.max(z1, z);
    }
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    return { kind: "box", centre: { x: o.x + a.x * cx + b.x * cz, z: o.z + a.z * cx + b.z * cz }, along: { x: a.x, z: a.z }, halfAlong: (x1 - x0) / 2, halfAcross: (z1 - z0) / 2 };
  });
}

/**
 * One thing per mark of `world`, in the order of `world.marks`. `opts.turn` replaces the seed's yaw (radians, one call a mark) and is for tests: with it the plan is made afresh and not kept.
 */
export function markThings(world: World, opts?: { turn?: () => number }): Thing[] {
  if (opts === undefined) {
    const have = PLANS.get(world);
    if (have !== undefined) return have;
  }
  const rng = stream(world.seed, KIND.glade, TURN_SALT);
  const out = world.marks.map((mark, index): Thing => {
    const drawn = (rng() * 2 - 1) * MAX_TURN;
    const jitter = opts?.turn !== undefined ? opts.turn() : drawn;
    const none = (why: Thing["why"], name: string | null): Thing => ({ index, mark, name, why, shift: 0, slide: 0, heading: 0, turn: 0, origin: mark.at, a: { x: 1, z: 0 }, b: { x: 0, z: 1 }, footprints: [] });
    if (mark.theme === "road") return none("road", null);
    const name = MARK_SET[mark.theme][mark.kind] as string;
    const pieces = (THINGS[name] as (rng: () => number) => Piece[])(stream(world.seed, KIND.glade, DETAIL_SALT + index));
    const line = (world.paths[mark.path] as { line: Point[] }).line;
    const t = tangentAt(line, mark.at);
    // The mark stands `half` from the centre line on its side: outward is the normal on that side.
    const n: Point = { x: -t.z * mark.side, z: t.x * mark.side };
    const pts = pieces.flatMap(pointsOf);
    // The frame turned by `yaw`: z points back toward the path, x is square to it. `near` is the thing's nearest part to the path (along the outward normal), `reach` how far across it stretches.
    const frameOf = (yaw: number): { a: Point; b: Point; near: number; reach: number } => {
      const c = Math.cos(yaw), s = Math.sin(yaw);
      const b = { x: -n.x * c + n.z * s, z: -n.x * s - n.z * c };
      const a = { x: -b.z, z: b.x };
      let lo = Infinity, hi = -Infinity;
      for (const [x, z] of pts) {
        const d = (a.x * x + b.x * z) * n.x + (a.z * x + b.z * z) * n.z;
        lo = Math.min(lo, d);
        hi = Math.max(hi, d);
      }
      return { a, b, near: lo, reach: hi - lo };
    };
    // The angle from the path's direction to the long axis, folded into a quarter turn either way.
    const angleOf = (a: Point): number => {
      let angle = Math.atan2(t.x * a.z - t.z * a.x, t.x * a.x + t.z * a.z);
      if (angle > Math.PI / 2) angle -= Math.PI;
      else if (angle < -Math.PI / 2) angle += Math.PI;
      return angle;
    };
    // The seed's yaw, narrowed where the thing would reach too far across; a thing still too wide after twelve narrowings is left out and never drawn unchecked.
    let yaw = jitter;
    let frame = frameOf(yaw);
    for (let k = 0; k < 12 && frame.reach > MAX_REACH; k++) {
      yaw *= 0.8;
      frame = frameOf(yaw);
    }
    if (frame.reach > MAX_REACH) return { ...none("clearance", name), heading: Math.atan2(frame.a.z, frame.a.x), turn: angleOf(frame.a) };
    // The box that bounds the thing's parts in its own frame; the walk's stands round it: its parts lie within half the diagonal of that box, and the eye is kept `EYE_CLEAR` from them.
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const [x, z] of pts) {
      x0 = Math.min(x0, x); x1 = Math.max(x1, x);
      z0 = Math.min(z0, z); z1 = Math.max(z1, z);
    }
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    const around = Math.hypot(x1 - x0, z1 - z0) / 2 + EYE_CLEAR + STAND_STEP;
    // The poles', fences' and gate frames' footprints near enough to matter: within the thing's reach of where it can stand (its farthest slide and shift).
    const roam = around + MAX_SHIFT + MAX_SLIDE + 3;
    const near = obstaclesOf(world).filter((f) => Math.hypot(f.centre.x - mark.at.x, f.centre.z - mark.at.z) <= roam + (f.kind === "disc" ? f.r : Math.max(f.halfAlong, f.halfAcross) * 1.5));
    // The slides along the path, nearest first, both ways: 0, +0.1, -0.1, +0.2 ...
    const slides: number[] = [0];
    for (let k = 1; k <= Math.round(MAX_SLIDE / STEP); k++) slides.push(Math.round(k * STEP * 10) / 10, -Math.round(k * STEP * 10) / 10);
    // Only a thing that meets an obstacle is slid or narrowed for it: one the walk's clearance leaves out is left out as before.
    let blocked = false;
    const yaws = [yaw, ...NARROWER.map((f) => yaw * f)];
    for (let q = 0; q < yaws.length && (q === 0 || blocked); q++) {
      const { a, b, near: lo } = q === 0 ? frame : frameOf(yaws[q] as number);
      const angle = angleOf(a);
      const base = { index, mark, name, heading: Math.atan2(a.z, a.x), turn: angle, a, b };
      for (let k = 0; k <= Math.round(MAX_SHIFT / STEP); k++) {
        const shift = Math.round(k * STEP * 10) / 10;
        for (const slide of slides) {
          const o = { x: mark.at.x + n.x * (shift - lo) + t.x * slide, z: mark.at.z + n.z * (shift - lo) + t.z * slide };
          const feet = footprintsOf(pieces, o, a, b);
          if (!near.every((f) => feet.every((p) => footGap(p, f) >= OBSTACLE_CLEAR))) {
            blocked = true;
            continue;
          }
          const stands = standsNear(world, { x: o.x + a.x * cx + b.x * cz, z: o.z + a.z * cx + b.z * cz }, around, STAND_STEP);
          if (stands.every((s) => feet.every((f) => gap(f, s) >= EYE_CLEAR))) {
            const thing: Thing = { ...base, why: "drawn", shift, slide, origin: o, footprints: feet };
            PIECES.set(thing, pieces);
            return thing;
          }
          // The walk's clearance fails here, not an obstacle: slides do not help it, the next shift is tried.
          if (slide === 0) break;
        }
      }
    }
    return { ...none("clearance", name), heading: Math.atan2(frame.a.z, frame.a.x), turn: angleOf(frame.a) };
  });
  if (opts === undefined) PLANS.set(world, out);
  return out;
}

/** The footprints of every drawn thing's parts. */
export const markFootprints = (world: World): Footprint[] => markThings(world).flatMap((t) => t.footprints);

/** How many marks are drawn, how many of those had to be moved out, how many were left out for the clearance, and how many are the road's (bare). */
export function markStats(world: World): { drawn: number; moved: number; left: number; road: number } {
  const s = { drawn: 0, moved: 0, left: 0, road: 0 };
  for (const t of markThings(world)) {
    if (t.why === "road") s.road++;
    else if (t.why === "clearance") s.left++;
    else {
      s.drawn++;
      if (t.shift > 0 || t.slide !== 0) s.moved++;
    }
  }
  return s;
}

// ---- the geometry ----

/** The scene point and direction of a point and a vector in a thing's frame. */
const placed = (t: Thing) => ({
  pos: (v: V): Vec3 => [t.origin.x + t.a.x * v[0] + t.b.x * v[2], GROUND_Y + v[1], t.origin.z + t.a.z * v[0] + t.b.z * v[2]],
  dir: (v: V): Vec3 => [t.a.x * v[0] + t.b.x * v[2], v[1], t.a.z * v[0] + t.b.z * v[2]],
});

/** Every drawn thing as one mesh, and where each one's vertices are (`from` up to but not `to`, by mark). */
export function markMeshes(world: World, tier: string): { arrays: MeshArrays; ranges: { index: number; from: number; to: number }[] } {
  const low = tier === "low";
  const night = nightFor(tier);
  const church = night.church;
  const gains: Record<Kind, number> = { timber: night.marks.timber / church.timber, block: night.marks.stone / church.stone, lichen: night.marks.stone / church.stone, roof: 1, iron: night.marks.iron / church.iron };
  const sides = low ? 6 : 10;
  const lat = low ? 3 : 5, lon = low ? 6 : 9;
  const parts: MeshArrays[] = [];
  const ranges: { index: number; from: number; to: number }[] = [];
  let at = 0;
  for (const t of markThings(world)) {
    if (t.why !== "drawn") continue;
    const m = placed(t);
    const j = new Joinery(worldMapper, tier, church.lichenWear);
    for (const p of PIECES.get(t) as Piece[]) {
      if (p.t === "tag") continue;
      const gain = gains[p.k] * (p.own === undefined ? 1 : p.own === "end" ? END_GRAIN : night.marks[p.own]);
      if (p.t === "box") j.box(p.k, m.pos(p.c), [m.dir(p.A[0]), m.dir(p.A[1]), m.dir(p.A[2])], p.s, { colour: p.colour, gain });
      else if (p.t === "rod") j.rod(p.k, m.pos(p.a), m.pos(p.b), p.r, p.rb ?? p.r, p.r > 0.1 ? sides : low ? 4 : 6, { colour: p.colour, gain });
      else j.oval(p.k, m.pos(p.c), [m.dir(p.A[0]), m.dir(p.A[1]), m.dir(p.A[2])], p.r, lat, lon, { colour: p.colour, gain });
    }
    const g = j.mb.finish();
    const n = g.positions.length / 3;
    ranges.push({ index: t.index, from: at, to: at + n });
    at += n;
    parts.push(g);
  }
  return { arrays: joinArrays(parts), ranges };
}

/** The way marks of a world as one mesh's arrays (the stakes' tags are `markTags`). */
export const markGeometry = (world: World, tier: string): MeshArrays => markMeshes(world, tier).arrays;

export type MarkTag = {
  theme: Theme;
  /** The painted picture's layout (`phone.ts`' `namePlaque`, the word the switchboard's plaque for the site has). */
  layout: SignLayout;
  /** One quad per drawn stake of the theme, in the marks' order: positions, normals, uvs (0 to 1 per quad), indices. */
  geometry: { positions: Float32Array; normals: Float32Array; uvs: Float32Array; indices: Uint32Array };
};

/** The tags of the drawn stakes, one entry for each theme that has any: one picture, all its quads merged (so a site's tags are one draw). */
export function markTags(world: World): MarkTag[] {
  const out: MarkTag[] = [];
  for (const theme of Object.keys(MARK_SET) as Theme[]) {
    const stakes = markThings(world).filter((t) => t.why === "drawn" && t.name === "stake" && t.mark.theme === theme);
    if (stakes.length === 0) continue;
    const positions = new Float32Array(stakes.length * 12), normals = new Float32Array(stakes.length * 12), uvs = new Float32Array(stakes.length * 8), indices = new Uint32Array(stakes.length * 6);
    stakes.forEach((t, q) => {
      const m = placed(t);
      const tag = (PIECES.get(t) as Piece[]).find((p) => p.t === "tag") as Extract<Piece, { t: "tag" }>;
      const hw = tag.s[0] / 2, hh = tag.s[1] / 2;
      // The corners as a viewer in front sees them: bottom left, bottom right, top right, top left.
      const corners = ([[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]] as const).map(([x, y]) => m.pos([tag.c[0] + x, tag.c[1] + y, tag.c[2]]));
      positions.set(corners.flat(), q * 12);
      const nrm = m.dir([0, 0, 1]);
      for (let c = 0; c < 4; c++) normals.set(nrm, q * 12 + c * 3);
      uvs.set([0, 1, 1, 1, 1, 0, 0, 0], q * 8);
      indices.set([0, 1, 2, 0, 2, 3].map((i) => i + q * 4), q * 6);
    });
    out.push({ theme, layout: namePlaque(SITE_PLAQUES[theme]), geometry: { positions, normals, uvs, indices } });
  }
  return out;
}
