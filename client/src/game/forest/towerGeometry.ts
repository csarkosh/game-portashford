/**
 * A fire lookout tower drawn (`sim/forest/tower.ts` is where it stands and what it holds, `sim/forest/towerSteps.ts` what is walked and solid): one cell's tower at two levels of detail, a pure function of its plan, in the one
 * standing layer, as `campGeometry.ts` builds a camp.
 *
 * A tower nobody has staffed for years: grey weathered timber, a cab of faded green boards with a band of windows, a shingled hip roof. Unease from ordinary things: a door standing open, a chair on the catwalk facing out,
 * shutters closed on all windows but one. Never a flag, a sign, a letter or number, a map, a dial, a bottle, a can, a weapon, bones, a body's shape, a doll, a symbol, a hanging loop of rope; nothing glows and the glass is dark.
 *
 * The frame is `(a, b)`: `a` along the front's outward direction, `b` along its turn, from the centre (`tower.ts`). **What is drawn solid is solid, and the reverse:** the deck, the landings and the flights are the stands
 * (their tops are the walked heights: a tread's lip lies on the stand's line), the rails stand where the bars are, and the cab's walls, its door gap and the fire finder's pedestal are the bars. Under the deck and the flights
 * the legs, girts, X braces, posts and boarded ends read as shut, which they are (the stands' high sides are walls).
 *
 * The far level is the same tower as boxes and sheets. Near between 2,500 and 14,000 vertices, far under 400.
 */
import { sliceDue, type Slices } from "@csarkosh/engine/game/syncJobs";
import { CAB_HALF, CAB_WALL_H, DECK_HALF, LANDING_H, LEGS, STAIR_W, TOP_LANDING, TOWER_HEIGHT, type TowerPlan } from "../../sim/forest/tower.js";
import { CAB_WALL, DECK_RAIL, DOOR_GAP, FLIGHTS, FLIGHT_LENGTH, LANDING_AT, PEDESTAL_HALF, RING_RAIL, flightHeights, footHeight, type FlightDef } from "../../sim/forest/towerSteps.js";
import { MeshBuilder, hash01, type MeshArrays, type Rgb, type Vec3 } from "../town/meshBuilder.js";
import { Cx, patch } from "./campGeometry.js";
import { unit, type Look } from "./cabinGeometry.js";

export type TowerLod = 0 | 1;
export type { MeshArrays };

// ---- Colours and looks.
const DARK: Rgb = [0.018, 0.016, 0.014];
const GLASS: Rgb = [0.05, 0.06, 0.065];
const SHADE: Rgb = [0.1, 0.09, 0.08];
const SHINGLE: Rgb = [0.15, 0.14, 0.12];
const ROPE: Rgb = [0.3, 0.27, 0.2];
const IRON: Rgb = [0.16, 0.16, 0.17];

/** The timber's flat colour and its tint (8.1 times it, as the cabin's boards'). */
const TIMBER: Rgb = [0.45, 0.44, 0.42];
const TIMBER_TINT: Rgb = [3.65, 3.56, 3.4];

const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));

/**
 * Weathered grey timber, varied by `id`, in the way of the cabin's wall boards (`cabinGeometry.ts` `boards`): the `planks_weathered` layer, whose picture is dark (about an eighth), lifted by a tint of 8.1 times the flat colour so
 * that the two meet at the colour (the cabin's WALL_TINT over WALL_COL), a grime that wears the lowest 1.3 m only, and the boards standing. A little paler and greyer than the cabin's (0.42, 0.39, 0.34).
 */
function grey(id: number, base: number): Look {
  const v = 0.85 + 0.3 * hash01(id, 11);
  return { layer: "planks_weathered", tint: [TIMBER_TINT[0] * v, TIMBER_TINT[1] * v, TIMBER_TINT[2] * v], colour: [TIMBER[0] * v, TIMBER[1] * v, TIMBER[2] * v], wear: (p: Vec3): number => 0.12 + 0.55 * clamp01(1 - (p[1] - base) / 1.3), kind: "grime", wear2: 0.12 + 0.12 * hash01(id, 12), kind2: "moss", turned: true, shift: 2 * hash01(id, 13) };
}
/** The deck's and the landings' planking: the same timber, as the cabin's deck is worn (0.4) and mossy (0.18). */
function planking(id: number): Look {
  const v = 0.85 + 0.25 * hash01(id, 31);
  return { layer: "planks_weathered", tint: [TIMBER_TINT[0] * 1.05 * v, TIMBER_TINT[1] * 1.05 * v, TIMBER_TINT[2] * 1.05 * v], colour: [TIMBER[0] * 1.05 * v, TIMBER[1] * 1.05 * v, TIMBER[2] * 1.05 * v], wear: 0.4, kind: "grime", wear2: 0.18, kind2: "moss", shift: 2 * hash01(id, 32) };
}
/** The cab's boards: faded green. */
function green(id: number): Look {
  const v = 0.85 + 0.25 * hash01(id, 41);
  return { layer: "planks_weathered", tint: [2.2 * v, 2.6 * v, 2.2 * v], colour: [0.27 * v, 0.32 * v, 0.27 * v], wear: 0.3, kind: "grime", wear2: 0.2, kind2: "moss", turned: true, shift: 2 * hash01(id, 42) };
}
const shingles: Look = { layer: "roof_shingle", tint: [0.3, 0.28, 0.24], colour: SHINGLE, wear: 0.25, kind: "moss" };

/** A face of the stand a flight is: heights and the frame it maps through. */
class Tower {
  readonly c: Cx<TowerPlan>;
  readonly p: TowerPlan;
  readonly base: number;
  readonly deckY: number;
  readonly foot: number;
  readonly hts: readonly { y0: number; y1: number }[];
  constructor(readonly m: MeshBuilder, p: TowerPlan) {
    this.p = p;
    this.c = new Cx(m, p);
    this.base = p.base;
    this.deckY = p.base + TOWER_HEIGHT;
    this.foot = footHeight(p);
    this.hts = FLIGHTS.map((_, k) => flightHeights(p, k, this.foot));
  }
  /** The world point of the tower's `(a, b)` at height `y`. */
  P(a: number, b: number, y: number): Vec3 {
    return this.c.w(b, a, y);
  }
  /** The world direction of `(da, db, dy)`. */
  D(da: number, db: number, dy: number): Vec3 {
    return [this.p.fx * da - this.p.fz * db, dy, this.p.fz * da + this.p.fx * db];
  }
  g(a: number, b: number): number {
    const q = this.P(a, b, 0);
    return this.c.g(q[0], q[2]);
  }
  /** A flight's point `o` down it and `s` across it, in `(a, b)`. */
  fl(k: number, o: number, s: number): [number, number] {
    const f = FLIGHTS[k] as FlightDef;
    return [f.a + o * f.da - s * f.db, f.b + o * f.db + s * f.da];
  }
  /** A flight's stand top `o` down it. */
  flightTop(k: number, o: number): number {
    const f = FLIGHTS[k] as FlightDef;
    const { y0, y1 } = this.hts[k] as { y0: number; y1: number };
    if (o <= f.level) return y0;
    return y0 + ((y1 - y0) * (o - f.level)) / (FLIGHT_LENGTH - f.level);
  }
  /** The stand top at a point of the ring or the deck, or null where nothing is walked (the start corner). */
  topAt(a: number, b: number): number | null {
    const e = 1e-6;
    const d = DECK_HALF + e;
    if (Math.abs(a) <= d && Math.abs(b) <= d) return this.deckY;
    if (a > d) {
      if (b > d) return this.base + (LANDING_H[0] as number);
      if (b >= -d) return this.flightTop(0, DECK_HALF - b);
      return null;
    }
    if (a < -d) {
      if (b > d) return this.base + (LANDING_H[1] as number);
      if (b >= -d) return this.flightTop(2, b + DECK_HALF);
      return this.base + (LANDING_H[2] as number);
    }
    return b > d ? this.flightTop(1, a + DECK_HALF) : this.flightTop(3, DECK_HALF - a);
  }

  // ---- primitives
  /** A face from tower-frame corners `[a, b, y]`, the outward direction `(da, db, dy)` and a look. */
  face(pts: readonly Vec3[], out: Vec3, look: Look | Rgb, back = false): void {
    this.c.face(pts.map((q) => this.P(q[0], q[1], q[2])), this.D(out[0], out[1], out[2]), look, back ? { back: true } : undefined);
  }
  /** An axis-aligned box in the frame. `faces` is `[+a, -a, +b, -b, top, bottom]`. */
  box(a0: number, a1: number, b0: number, b1: number, y0: number, y1: number, look: Look | Rgb, faces: readonly boolean[] = [true, true, true, true, true, true], top?: Look | Rgb): void {
    const f = (k: number): boolean => faces[k] !== false;
    if (f(0)) this.face([[a1, b0, y0], [a1, b1, y0], [a1, b1, y1], [a1, b0, y1]], [1, 0, 0], look);
    if (f(1)) this.face([[a0, b1, y0], [a0, b0, y0], [a0, b0, y1], [a0, b1, y1]], [-1, 0, 0], look);
    if (f(2)) this.face([[a1, b1, y0], [a0, b1, y0], [a0, b1, y1], [a1, b1, y1]], [0, 1, 0], look);
    if (f(3)) this.face([[a0, b0, y0], [a1, b0, y0], [a1, b0, y1], [a0, b0, y1]], [0, -1, 0], look);
    if (f(4)) this.face([[a0, b0, y1], [a1, b0, y1], [a1, b1, y1], [a0, b1, y1]], [0, 0, 1], top ?? look);
    if (f(5)) this.face([[a0, b0, y0], [a1, b0, y0], [a1, b1, y0], [a0, b1, y0]], [0, 0, -1], look);
  }
  /** A post: centre `(a, b)`, half sizes along `a` and `b`, from `y0` to `y1`. */
  post(a: number, b: number, ha: number, hb: number, y0: number, y1: number, look: Look | Rgb, faces?: readonly boolean[]): void {
    this.box(a - ha, a + ha, b - hb, b + hb, y0, y1, look, faces);
  }
  /**
   * A beam between two end centres (tower-frame `[a, b, y]`) with half sizes `hs` (horizontal, across the beam) and `hv` (the other way across). Its six faces. For an upright beam, `hs` is along `a`.
   */
  beam(p0: Vec3, p1: Vec3, hs: number, hv: number, look: Look | Rgb, ends = true): void {
    const w0 = this.P(p0[0], p0[1], p0[2]);
    const w1 = this.P(p1[0], p1[1], p1[2]);
    const d = unit([w1[0] - w0[0], w1[1] - w0[1], w1[2] - w0[2]]);
    const s: Vec3 = Math.hypot(d[0], d[2]) < 1e-6 ? this.D(1, 0, 0) : unit([d[2], 0, -d[0]]);
    const v: Vec3 = unit([d[1] * s[2] - d[2] * s[1], d[2] * s[0] - d[0] * s[2], d[0] * s[1] - d[1] * s[0]]);
    const C = (e: 0 | 1, i: number, j: number): Vec3 => {
      const q = e === 0 ? w0 : w1;
      return [q[0] + s[0] * hs * i + v[0] * hv * j, q[1] + s[1] * hs * i + v[1] * hv * j, q[2] + s[2] * hs * i + v[2] * hv * j];
    };
    const n = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];
    const put = (pts: Vec3[], hint: Vec3): void => this.c.face(pts, hint, look);
    put([C(0, 1, -1), C(1, 1, -1), C(1, 1, 1), C(0, 1, 1)], s);
    put([C(0, -1, -1), C(1, -1, -1), C(1, -1, 1), C(0, -1, 1)], n(s, -1));
    put([C(0, -1, 1), C(1, -1, 1), C(1, 1, 1), C(0, 1, 1)], v);
    put([C(0, -1, -1), C(1, -1, -1), C(1, 1, -1), C(0, 1, -1)], n(v, -1));
    if (ends) {
      put([C(1, -1, -1), C(1, 1, -1), C(1, 1, 1), C(1, -1, 1)], d);
      put([C(0, -1, -1), C(0, 1, -1), C(0, 1, 1), C(0, -1, 1)], n(d, -1));
    }
  }
}

// ---------------------------------------------------------------------------------------------------------------- the frame

/** The ring's outer line's coordinate (the rails' centre) and the rails' post half size. */
const RAIL_AT = RING_RAIL;
const LEG = 0.11;
const GIRT_T = 0.025;
const GIRT_H = 0.075;
const UNDER = 0.28;
const BIG_POST = 0.075;
const RAIL_H = 1.05;

/** The legs, the girts at each landing's height and the X braces in the four tiers on all four sides. */
function frame(t: Tower): void {
  const { p, base } = t;
  const look = (k: number): Look => grey(p.hash + 100 + k, base);
  const levels = [LANDING_H[0] as number, LANDING_H[1] as number, LANDING_H[2] as number];
  const topY = t.deckY - 0.45;
  LEGS.forEach(([a, b], k) => {
    const g = p.ground[k] as number;
    t.post(a, b, LEG, LEG, g - 0.15, t.deckY - 0.35, look(k));
  });
  // Each side's plane lies just outside its two legs; its second diagonal is 5 cm further out.
  const sides: readonly { na: number; nb: number; legs: readonly [number, number] }[] = [
    { na: 1, nb: 0, legs: [1, 2] },
    { na: 0, nb: 1, legs: [3, 2] },
    { na: -1, nb: 0, legs: [0, 3] },
    { na: 0, nb: -1, legs: [0, 1] },
  ];
  sides.forEach((sd, si) => {
    const pos = (u: number, w: number): [number, number] => (sd.na !== 0 ? [sd.na * w, u] : [u, sd.nb * w]);
    // `u` runs along the side from its first leg to its second.
    const [l0, l1] = sd.legs;
    const leg0 = LEGS[l0] as readonly [number, number];
    const leg1 = LEGS[l1] as readonly [number, number];
    const u0 = sd.na !== 0 ? leg0[1] : leg0[0];
    const u1 = sd.na !== 0 ? leg1[1] : leg1[0];
    const g0 = (p.ground[l0] as number) + 0.22;
    const g1 = (p.ground[l1] as number) + 0.22;
    const w0 = DECK_HALF - 0.2 + LEG + GIRT_T;
    for (const lv of levels) {
      const a = pos(u0, w0);
      const b = pos(u1, w0);
      t.beam([a[0], a[1], base + lv], [b[0], b[1], base + lv], GIRT_T, GIRT_H, look(10 + si));
    }
    // The tiers: from the ground to the first girt, between girts, and from the last to the deck's rim.
    const ys: number[] = levels.map((l) => base + l);
    const tiers: { lo0: number; lo1: number; hi: number }[] = [
      { lo0: g0, lo1: g1, hi: ys[0] as number - GIRT_H },
      { lo0: (ys[0] as number) + GIRT_H, lo1: (ys[0] as number) + GIRT_H, hi: ys[1] as number - GIRT_H },
      { lo0: (ys[1] as number) + GIRT_H, lo1: (ys[1] as number) + GIRT_H, hi: ys[2] as number - GIRT_H },
      { lo0: (ys[2] as number) + GIRT_H, lo1: (ys[2] as number) + GIRT_H, hi: topY },
    ];
    tiers.forEach((tr, ti) => {
      const wA = w0 + 0.055;
      const wB = w0 + 0.11;
      const a0 = pos(u0, wA);
      const a1 = pos(u1, wA);
      const b0 = pos(u0, wB);
      const b1 = pos(u1, wB);
      t.beam([a0[0], a0[1], tr.lo0], [a1[0], a1[1], tr.hi], GIRT_T, GIRT_H, look(20 + 4 * si + ti));
      t.beam([b1[0], b1[1], tr.lo1], [b0[0], b0[1], tr.hi], GIRT_T, GIRT_H, look(40 + 4 * si + ti));
    });
  });
}

// ---------------------------------------------------------------------------------------------------------------- the deck, the landings and the flights

function deck(t: Tower): void {
  const { p, deckY } = t;
  const D = DECK_HALF;
  // The slab 10 cm thick, with its rim and joists under it.
  t.box(-D, D, -D, D, deckY - 0.1, deckY, planking(p.hash + 300), [true, true, true, true, true, true]);
  const r = D - 0.08;
  const look = grey(p.hash + 310, t.base);
  // The rim along the sides of `b` is full length; the rim along the sides of `a` stops short of it (nothing is flush with it).
  for (const a of [-r, r]) t.box(a - 0.05, a + 0.05, -D + 0.04, D - 0.04, deckY - 0.35, deckY - 0.1, look, [true, true, true, true, false, true]);
  for (const b of [-r, r]) t.box(-D + 0.12, D - 0.12, b - 0.05, b + 0.05, deckY - 0.35, deckY - 0.1, look, [false, false, true, true, false, true]);
  for (const a of [-1.4, -0.7, 0, 0.7, 1.4]) t.box(a - 0.04, a + 0.04, -D + 0.12, D - 0.12, deckY - 0.3, deckY - 0.1, look, [true, true, false, false, false, true]);
}

/** A flat landing: a slab over a square of the ring. */
function landing(t: Tower, a0: number, a1: number, b0: number, b1: number, y: number, id: number): void {
  const look = grey(id, t.base);
  t.box(a0, a1, b0, b1, y - 0.08, y, planking(id), [true, true, true, true, true, true]);
  // Two joists under it, across.
  const horiz = a1 - a0 >= b1 - b0;
  if (horiz) for (const f of [0.25, 0.75]) t.box(a0 + 0.05, a1 - 0.05, b0 + (b1 - b0) * f - 0.04, b0 + (b1 - b0) * f + 0.04, y - 0.28, y - 0.08, look, [false, false, true, true, false, true]);
  else for (const f of [0.25, 0.75]) t.box(a0 + (a1 - a0) * f - 0.04, a0 + (a1 - a0) * f + 0.04, b0 + 0.05, b1 - 0.05, y - 0.28, y - 0.08, look, [true, true, false, false, false, true]);
}

/** How many treads a flight has: an even number at a rise near 0.2 (so that its middle is a lip). */
function treadCount(rise: number): number {
  return Math.max(2, 2 * Math.round(rise / 0.4));
}

/** The lips' places down a flight (`o`, top): the treads `1..N` (the last is the landing below, left out where a landing is), their tops on the stand's line. */
function lips(t: Tower, k: number): { o: number; y: number }[] {
  const f = FLIGHTS[k] as FlightDef;
  const { y0, y1 } = t.hts[k] as { y0: number; y1: number };
  const n = treadCount(y0 - y1);
  const out: { o: number; y: number }[] = [];
  const run = FLIGHT_LENGTH - f.level;
  const last = k === 0 ? n : n - 1;
  for (let i = 1; i <= last; i++) {
    const o = f.level + (run * i) / n;
    out.push({ o, y: t.flightTop(k, o) });
  }
  return out;
}

const TREAD_DEEP = 0.28;
const TREAD_THICK = 0.05;
const TREAD_HALF = 0.485;
const STRINGER_AT = 0.49;

function flight(t: Tower, k: number): void {
  const f = FLIGHTS[k] as FlightDef;
  const { p } = t;
  const id = p.hash + 400 + 17 * k;
  const look = grey(id, t.base);
  const wood = planking(id);
  const W = (o: number, s: number, y: number): Vec3 => {
    const q = t.fl(k, o, s);
    return [q[0], q[1], y];
  };
  const along = (o: number): [number, number] => t.fl(k, o, 0);
  void along;
  // The level end (flight 4's top landing).
  if (f.level > 0) {
    const a = t.fl(k, 0, -STAIR_W / 2);
    const b = t.fl(k, f.level, STAIR_W / 2);
    const { y0 } = t.hts[k] as { y0: number };
    landing(t, Math.min(a[0], b[0]), Math.max(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[1], b[1]), y0, id + 1);
  }
  // Two stringers under the treads, along the stand's line and 16 cm under it, from the upper end down to where their underside meets the land (flight 1 meets it at the foot, or before it where the hill rises beside it).
  const o0 = f.level;
  // (The beam's vertical half extent is its half depth over the cosine of the slope; it hangs that far under the line, and 4 cm more, so that its top stays under the treads and the rails' feet on a steep flight too.)
  const sl = Math.abs(t.flightTop(k, FLIGHT_LENGTH) - t.flightTop(k, o0)) / (FLIGHT_LENGTH - o0);
  const hang = 0.04 + 0.11 * Math.sqrt(1 + sl * sl);
  for (const s of [-STRINGER_AT, STRINGER_AT]) {
    let oEnd = o0;
    for (let o = o0; o <= FLIGHT_LENGTH + 1e-9; o += 0.1) {
      const [qa, qb] = t.fl(k, Math.min(o, FLIGHT_LENGTH), s);
      if (t.flightTop(k, Math.min(o, FLIGHT_LENGTH)) - hang - 0.12 * Math.sqrt(1 + sl * sl) / 1.09 < t.g(qa, qb) - 0.04) break;
      oEnd = Math.min(o, FLIGHT_LENGTH);
    }
    if (oEnd - o0 < 0.2) continue;
    t.beam(W(o0, s, t.flightTop(k, o0) - hang), W(oEnd, s, t.flightTop(k, oEnd) - hang), 0.025, 0.11, look);
  }
  // The treads: open planks, their lips on the stand's line. A tread whose top is under the land at any corner (the hill rises beside the stair) is not laid: the land is what is walked on there.
  const ls = lips(t, k);
  ls.forEach((l, i) => {
    const q0 = t.fl(k, l.o - TREAD_DEEP, -TREAD_HALF);
    const q1 = t.fl(k, l.o, TREAD_HALF);
    const q2 = t.fl(k, l.o - TREAD_DEEP, TREAD_HALF);
    const q3 = t.fl(k, l.o, -TREAD_HALF);
    if (l.y < Math.max(t.g(q0[0], q0[1]), t.g(q1[0], q1[1]), t.g(q2[0], q2[1]), t.g(q3[0], q3[1]))) return;
    t.box(Math.min(q0[0], q1[0]), Math.max(q0[0], q1[0]), Math.min(q0[1], q1[1]), Math.max(q0[1], q1[1]), l.y - TREAD_THICK, l.y, hash01(id, i) < 0.5 ? wood : look, [true, true, true, true, true, true], wood);
  });
}

// ---------------------------------------------------------------------------------------------------------------- what closes the space under the stair

/** The posts along the ring's outer line, as `[a, b]`: the corners, the joins and the middles. */
const FRAME_POSTS: readonly (readonly [number, number])[] = [
  [RAIL_AT, -DECK_HALF], [RAIL_AT, 0], [RAIL_AT, DECK_HALF], [RAIL_AT, RAIL_AT],
  [DECK_HALF, RAIL_AT], [0, RAIL_AT], [-DECK_HALF, RAIL_AT], [-RAIL_AT, RAIL_AT],
  [-RAIL_AT, DECK_HALF], [-RAIL_AT, 0], [-RAIL_AT, -DECK_HALF], [-RAIL_AT, -RAIL_AT],
  [-DECK_HALF, -RAIL_AT], [0, -RAIL_AT], [DECK_RAIL, -RAIL_AT],
];

function underside(t: Tower): void {
  const { p } = t;
  const look = (k: number): Look => grey(p.hash + 500 + k, t.base);
  const posts: { a: number; b: number; g: number; u: number | null }[] = FRAME_POSTS.map(([a, b]) => {
    const top = t.topAt(a, b);
    return { a, b, g: t.g(a, b), u: top === null ? null : top - UNDER - 0.08 };
  });
  // The posts, from the ground to the rail's top over the stand.
  posts.forEach((q, k) => {
    const top = t.topAt(q.a, q.b);
    if (top === null) return;
    t.post(q.a, q.b, BIG_POST, BIG_POST, q.g - 0.15, top + RAIL_H, look(k));
  });
  // Between neighbours: a girt at the underside and an X from the ground to it (the two diagonals and the girt each in a plane of their own, 5.5 cm apart, outward from the centre).
  for (let k = 0; k + 1 < posts.length; k++) {
    const A = posts[k] as (typeof posts)[number];
    const B = posts[k + 1] as (typeof posts)[number];
    if (A.u === null || B.u === null) continue;
    // The ring's corners and the start corner's side are posts of different lines; a bay is along one line only.
    if (Math.abs(A.a - B.a) > 1e-6 && Math.abs(A.b - B.b) > 1e-6) continue;
    const alongB = Math.abs(A.a - B.a) < 1e-6;
    const sg = alongB ? Math.sign(A.a) : Math.sign(A.b);
    const off = (q: { a: number; b: number }, d: number): [number, number] => (alongB ? [q.a + sg * d, q.b] : [q.a, q.b + sg * d]);
    const g0 = off(A, -0.035);
    const g1 = off(B, -0.035);
    // (Not where it would lie in the land: at the foot of the stair the girt is left out.)
    if (A.u - 0.075 >= A.g + 0.02 && B.u - 0.075 >= B.g + 0.02) {
      // (Stopped short of each post, so that two girts that meet at one do not overlap.)
      const len = Math.hypot(B.a - A.a, B.b - A.b);
      const cut = 0.11 / len;
      const au = A.u;
      const bu = B.u;
      const at = (u: number): [number, number, number] => [g0[0] + (g1[0] - g0[0]) * u, g0[1] + (g1[1] - g0[1]) * u, au + (bu - au) * u];
      t.beam(at(cut), at(1 - cut), 0.01, 0.075, look(30 + k), false);
    }
    const lo0 = A.g + 0.12;
    const lo1 = B.g + 0.12;
    const hi0 = A.u - 0.1;
    const hi1 = B.u - 0.1;
    if (hi0 - lo0 < 0.35 || hi1 - lo1 < 0.35) continue;
    // (Under a flight steeper than 0.7 the stringer runs through where the braces would be: the bay keeps its girt and its posts.)
    if (Math.abs(A.u - B.u) > 0.7 * Math.hypot(B.a - A.a, B.b - A.b)) continue;
    // (Nor on a cliff, where a brace would be taller than 4.5 m: it would cross the stair's own timbers.)
    if (Math.max(hi0 - lo0, hi1 - lo1) > 4.5) continue;
    const d0 = off(A, -0.005);
    const d1 = off(B, -0.005);
    const e0 = off(A, 0.025);
    const e1 = off(B, 0.025);
    t.beam([d0[0], d0[1], lo0], [d1[0], d1[1], hi1], 0.01, 0.07, look(60 + k), false);
    t.beam([e1[0], e1[1], lo1], [e0[0], e0[1], hi0], 0.01, 0.07, look(90 + k), false);
  }
  // The open end under the top landing toward the start corner: boards from the ground up to the landing's underside, their foot following the land.
  const ea = DECK_HALF - 0.08;
  const b0 = -RAIL_AT + BIG_POST;
  const b1 = -DECK_HALF - 0.12;
  const bd = grey(p.hash + 700, t.base);
  t.face([[ea, b0, t.g(ea, b0) - 0.03], [ea, b1, t.g(ea, b1) - 0.03], [ea, b1, t.deckY - 0.3], [ea, b0, t.deckY - 0.3]], [1, 0, 0], bd, true);
  // And, where the stair's foot stands a hand over the land, across the start of the flight.
  const fb = -DECK_HALF - 0.02;
  const fa0 = DECK_HALF + 0.1;
  const fa1 = RAIL_AT - BIG_POST;
  const topF = t.foot - UNDER;
  if (topF - Math.max(t.g(fa0, fb), t.g(fa1, fb)) > 0.35) t.face([[fa0, fb, t.g(fa0, fb) - 0.03], [fa1, fb, t.g(fa1, fb) - 0.03], [fa1, fb, topF], [fa0, fb, topF]], [0, -1, 0], grey(p.hash + 710, t.base), true);
}

// ---------------------------------------------------------------------------------------------------------------- the rails

/** The highest land under a rail post's footprint (0.05 round its centre). */
function landAround(t: Tower, a: number, b: number): number {
  return Math.max(t.g(a - 0.05, b - 0.05), t.g(a + 0.05, b - 0.05), t.g(a + 0.05, b + 0.05), t.g(a - 0.05, b + 0.05));
}

/** A rail along a polyline of the frame: `from` and `to` are `[a, b]`; posts at the ends and every 1.4 m at most, a top rail and a mid rail following the stand under it. */
function railRun(t: Tower, pts: readonly (readonly [number, number])[], bigAt: (k: number) => boolean, id: number, endPost = true, sink = 0.02, bigPosts: readonly (readonly [number, number])[] = []): void {
  const look = grey(id, t.base);
  const stations: { a: number; b: number; y: number }[] = [];
  const isBig: boolean[] = [];
  for (let k = 0; k + 1 < pts.length; k++) {
    const [a0, b0] = pts[k] as readonly [number, number];
    const [a1, b1] = pts[k + 1] as readonly [number, number];
    const len = Math.hypot(a1 - a0, b1 - b0);
    const n = Math.max(1, Math.ceil(len / 1.4 - 1e-9));
    for (let i = 0; i < n; i++) {
      const u = i / n;
      const a = a0 + (a1 - a0) * u;
      const b = b0 + (b1 - b0) * u;
      stations.push({ a, b, y: Math.max(t.topAt(a, b) ?? NaN, landAround(t, a, b)) });
      isBig.push(i === 0 && bigAt(k));
    }
  }
  const [la, lb] = pts[pts.length - 1] as readonly [number, number];
  stations.push({ a: la, b: lb, y: Math.max(t.topAt(la, lb) ?? NaN, landAround(t, la, lb)) });
  isBig.push(!endPost);
  stations.forEach((q, i) => {
    if (!Number.isFinite(q.y) || isBig[i] === true || bigPosts.some((b) => Math.hypot(b[0] - q.a, b[1] - q.b) < 0.12)) return;
    t.post(q.a, q.b, 0.05, 0.05, q.y - sink, q.y + RAIL_H, look);
  });
  for (let i = 0; i + 1 < stations.length; i++) {
    const A = stations[i] as (typeof stations)[number];
    const B = stations[i + 1] as (typeof stations)[number];
    if (!Number.isFinite(A.y) || !Number.isFinite(B.y)) continue;
    t.beam([A.a, A.b, A.y + 0.99], [B.a, B.b, B.y + 0.99], 0.02, 0.02, look, false);
    t.beam([A.a, A.b, A.y + 0.52], [B.a, B.b, B.y + 0.52], 0.015, 0.03, look, false);
  }
}

function rails(t: Tower): void {
  const { p } = t;
  const R = RAIL_AT;
  const E = DECK_RAIL;
  const D = DECK_HALF;
  // The ring's outer line, from the stair's foot round to the end of the top landing; its corners and joins have the big posts (`underside`).
  railRun(t, [[R, -D], [R, D], [R, R], [D, R], [-D, R], [-R, R], [-R, D], [-R, -D], [-R, -R], [-D, -R], [E, -R], [E, -E]], () => true, p.hash + 800, false, 0.02, FRAME_POSTS);
  // The deck's four edges, the gap of the top landing on side 3 (from `a` = 1.6).
  const gap = DECK_HALF - TOP_LANDING;
  railRun(t, [[E, -E], [E, E], [-E, E], [-E, -E], [gap, -E]], () => false, p.hash + 810, true, 0);
}

// ---------------------------------------------------------------------------------------------------------------- the cab

type Side = { readonly k: number; readonly na: number; readonly nb: number };
const SIDES: readonly Side[] = [{ k: 0, na: 1, nb: 0 }, { k: 1, na: 0, nb: 1 }, { k: 2, na: -1, nb: 0 }, { k: 3, na: 0, nb: -1 }];

/** The cab's frame: `u` along side `s` (its direction of travel, a quarter turn of its normal), `w` out along its normal, `y` over the deck. */
function cabPoint(sd: Side, u: number, w: number): [number, number] {
  return [w * sd.na - u * sd.nb, w * sd.nb + u * sd.na];
}

/** A box on a side of the cab: `u0..u1` along it, `w0..w1` out, `y0..y1` over the deck. */
function cabBox(t: Tower, sd: Side, u0: number, u1: number, w0: number, w1: number, y0: number, y1: number, look: Look | Rgb, faces?: readonly boolean[]): void {
  const A = cabPoint(sd, u0, w0);
  const B = cabPoint(sd, u1, w1);
  const f = faces;
  // The faces are named in the cab's side frame `[+u, -u, +w, -w, top, bottom]`; turned to the box's own `[+a, -a, +b, -b, top, bottom]`.
  let mapped = f;
  if (f !== undefined) {
    const sel = (da: number, db: number): number => {
      // The side-frame face whose normal is `(da, db)`.
      const nu = da * -sd.nb + db * sd.na;
      const nw = da * sd.na + db * sd.nb;
      if (nu > 0.5) return 0;
      if (nu < -0.5) return 1;
      return nw > 0 ? 2 : 3;
    };
    mapped = [f[sel(1, 0)] as boolean, f[sel(-1, 0)] as boolean, f[sel(0, 1)] as boolean, f[sel(0, -1)] as boolean, f[4] as boolean, f[5] as boolean];
  }
  t.box(Math.min(A[0], B[0]), Math.max(A[0], B[0]), Math.min(A[1], B[1]), Math.max(A[1], B[1]), t.deckY + y0, t.deckY + y1, look, mapped);
}

const WIN_LO = 0.9;
const WIN_HI = 2.0;
const MULL_AT = DOOR_GAP / 2 + 0.04;
const BAY_EDGE = CAB_HALF - CAB_WALL;

/** The window bays of a cab side as `[u0, u1]` along the side: three, or two on the door's side (the door replaces the middle one). */
export function cabBays(doorSide: boolean): [number, number][] {
  return doorSide ? [[-BAY_EDGE + 0.05, -MULL_AT], [MULL_AT, BAY_EDGE - 0.05]] : [[-BAY_EDGE + 0.05, -MULL_AT], [-MULL_AT + 0.04, MULL_AT - 0.04], [MULL_AT, BAY_EDGE - 0.05]];
}

/** The cab's window band: the heights over the deck of the glass's lower and upper edges, and how far out the far form's band stands (`far`). */
export const BAND_LO = WIN_LO;
export const BAND_HI = WIN_HI;
export const BAND_OUT = CAB_HALF + 0.03;

/** The middle of the cab's window band, world (the tower's centre, over the deck): for the tower's light (`lights.ts`). */
export function cabCentre(p: TowerPlan): { readonly x: number; readonly y: number; readonly z: number } {
  return { x: p.x, y: p.base + TOWER_HEIGHT + (WIN_LO + WIN_HI) / 2, z: p.z };
}

/** The world point of the tower's `(a, b)` at height `y`. */
export function towerWorld(p: TowerPlan, a: number, b: number, y: number): Vec3 {
  return [p.x - p.fz * b + p.fx * a, y, p.z + p.fx * b + p.fz * a];
}

/** A cab side's frame, for what is laid over its windows: the outward direction `(na, nb)` of side `k` in the tower's `(a, b)` and the point of `(u, w)` on it. */
export function cabSidePoint(k: number, u: number, w: number): [number, number] {
  return cabPoint(SIDES[k] as Side, u, w);
}

function cab(t: Tower): void {
  const { p } = t;
  const wall = CAB_HALF - CAB_WALL;
  const W = (id: number): Look => green(p.hash + id);
  for (const sd of SIDES) {
    const doorSide = sd.k === p.doorSide;
    const id = 900 + 10 * sd.k;
    // Sides 1 and 3 (along `a`) run between the walls of sides 0 and 2, which have the corners.
    const reach = sd.k % 2 === 1 ? CAB_HALF - CAB_WALL : CAB_HALF;
    // The wall: boards under the windows, the plate over them. On the door's side the doorway is open to the floor.
    if (doorSide) {
      cabBox(t, sd, -reach, -DOOR_GAP / 2, wall, CAB_HALF, 0, WIN_LO, W(id), [true, true, true, true, true, true]);
      cabBox(t, sd, DOOR_GAP / 2, reach, wall, CAB_HALF, 0, WIN_LO, W(id + 1), [true, true, true, true, true, true]);
      // The doorway's jambs run up to the header.
      cabBox(t, sd, -DOOR_GAP / 2 - 0.08, -DOOR_GAP / 2, wall - 0.02, CAB_HALF + 0.02, WIN_LO, WIN_HI, W(id + 2), [true, true, true, true, false, false]);
      cabBox(t, sd, DOOR_GAP / 2, DOOR_GAP / 2 + 0.08, wall - 0.02, CAB_HALF + 0.02, WIN_LO, WIN_HI, W(id + 3), [true, true, true, true, false, false]);
    } else {
      cabBox(t, sd, -reach, reach, wall, CAB_HALF, 0, WIN_LO, W(id), [true, true, true, true, true, true]);
    }
    cabBox(t, sd, -reach, reach, wall, CAB_HALF, WIN_HI, CAB_WALL_H, W(id + 4), [true, true, true, true, true, true]);
    // Corner posts and mullions, a little proud of the wall.
    for (const u of sd.k % 2 === 0 ? [-CAB_HALF + 0.05, CAB_HALF - 0.05] : []) cabBox(t, sd, u - 0.05, u + 0.05, wall - 0.03, CAB_HALF + 0.03, WIN_LO, WIN_HI, W(id + 5), [false, false, true, true, false, false]);
    if (!doorSide) for (const u of [-MULL_AT, MULL_AT]) cabBox(t, sd, u - 0.04, u + 0.04, wall - 0.02, CAB_HALF + 0.02, WIN_LO, WIN_HI, W(id + 6), [true, true, true, true, false, false]);
    // The glass: dark panes in the bays (three bays; the door replaces the middle bay of its side), seen from both sides.
    const bays = cabBays(doorSide);
    for (const [u0, u1] of bays) {
      const q = (u: number, y: number): Vec3 => {
        const c = cabPoint(sd, u, CAB_HALF - CAB_WALL / 2);
        return [c[0], c[1], t.deckY + y];
      };
      t.face([q(u0, WIN_LO + 0.03), q(u1, WIN_LO + 0.03), q(u1, WIN_HI - 0.03), q(u0, WIN_HI - 0.03)], [sd.na, sd.nb, 0], GLASS, true);
    }
    shutters(t, sd, bays);
  }
  door(t);
  roof(t);
}

/** The shutters of one side: propped open by a strut, closed over the glass, or (the first of the side) hanging by one hinge. */
function shutters(t: Tower, sd: Side, bays: readonly [number, number][]): void {
  const { p } = t;
  const state = p.shutters[sd.k] as number;
  const look = green(p.hash + 950 + sd.k);
  const old = grey(p.hash + 960 + sd.k, t.base);
  const ytop = t.deckY + WIN_HI;
  const wOut = CAB_HALF + 0.03;
  const at = (u: number, w: number, y: number): Vec3 => {
    const c = cabPoint(sd, u, w);
    return [c[0], c[1], y];
  };
  // Hinged over each window bay (on the door's side, the two bays beside it).
  bays.forEach(([u0, u1], bi) => {
    const uc = (u0 + u1) / 2;
    const hw = (u1 - u0) / 2 - 0.01;
    if (state === 1) {
      // Closed: a board panel flat over the glass.
      cabBox(t, sd, uc - hw, uc + hw, wOut, wOut + 0.03, WIN_LO - 0.02, WIN_HI + 0.02, look);
      return;
    }
    if (state === 2 && bi === 0) {
      // Hanging by the top corner on the +u side, turned 22 degrees in the wall's plane: its top edge runs from the hinge toward -u and up, its side hangs along the turned vertical.
      const sn = 0.3746;
      const cs = 0.9272;
      const L = WIN_HI - WIN_LO;
      const top = at(uc + hw - cs * hw, wOut + 0.02, ytop + sn * hw);
      const bottom = at(uc + hw - cs * hw - sn * L, wOut + 0.02, ytop + sn * hw - cs * L);
      t.beam(top, bottom, 0.015, hw, old);
      return;
    }
    // Propped open: held out 50 degrees from the wall by a strut.
    const sn = 0.766;
    const cs = 0.6428;
    const L = 0.55;
    const end = at(uc, wOut + L * sn, ytop - L * cs);
    t.beam(at(uc, wOut, ytop), end, hw, 0.015, look);
    t.beam(end, at(uc, wOut, ytop - 0.55), 0.012, 0.012, old);
  });
}

/** The door's leaf: shut, standing open (100 degrees out, hinged at the far jamb), or none. */
function door(t: Tower): void {
  const { p } = t;
  const sd = SIDES[p.doorSide] as Side;
  const look = green(p.hash + 990);
  const at = (u: number, w: number, y: number): Vec3 => {
    const c = cabPoint(sd, u, w);
    return [c[0], c[1], y];
  };
  const wd = DOOR_GAP - 0.1;
  const wm = CAB_HALF - CAB_WALL / 2;
  if (p.door === 0) {
    cabBox(t, sd, -wd / 2, wd / 2, wm - 0.025, wm + 0.025, 0.02, WIN_HI - 0.03, look);
    // A dark pane high in the leaf.
    const q = (u: number, y: number): Vec3 => at(u, wm + 0.06, t.deckY + y);
    t.face([q(-0.25, 1.35), q(0.25, 1.35), q(0.25, 1.75), q(-0.25, 1.75)], [sd.na, sd.nb, 0], GLASS);
    return;
  }
  if (p.door === 1) {
    // Hinged at the jamb on the +u side (the far side from the way the walker comes), the free edge swung 100 degrees round, outward.
    const y = t.deckY + (0.02 + WIN_HI - 0.03) / 2;
    const hu = DOOR_GAP / 2 - 0.02;
    const hw = CAB_HALF + 0.04;
    const dir: [number, number] = [0.1736, 0.9848];
    t.beam(at(hu, hw, y), at(hu + dir[0] * wd, hw + dir[1] * wd, y), 0.02, (WIN_HI - 0.05) / 2, look);
  }
}

function roof(t: Tower): void {
  const { p } = t;
  const ey = t.deckY + CAB_WALL_H + 0.02;
  const H = CAB_HALF + 0.5;
  const rise = 1.0;
  const apex: Vec3 = [0, 0, ey + rise];
  const C = (sa: number, sb: number): Vec3 => [sa * H, sb * H, ey];
  const corners = [C(-1, -1), C(1, -1), C(1, 1), C(-1, 1)];
  // The soffit, then the four slopes.
  t.face(corners, [0, 0, -1], DARK);
  for (let k = 0; k < 4; k++) {
    const a = corners[k] as Vec3;
    const b = corners[(k + 1) % 4] as Vec3;
    const mid: [number, number] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    t.face([a, b, apex], [mid[0], mid[1], rise * 1.0], shingles);
  }
  // A fascia along each edge.
  for (const sd of SIDES) {
    // Sides 1 and 3 run between the fascia of sides 0 and 2.
    const reach = sd.k % 2 === 1 ? H - 0.06 : H;
    const A = cabPoint(sd, -reach, H - 0.03);
    const B = cabPoint(sd, reach, H - 0.03);
    t.beam([A[0], A[1], ey - 0.06], [B[0], B[1], ey - 0.06], 0.03, 0.07, grey(p.hash + 1000 + sd.k, t.base), false);
  }
  // The finial, and where there is one the mast with its guy.
  t.post(0, 0, 0.07, 0.07, ey + rise - 0.05, ey + rise + 0.3, grey(p.hash + 1010, t.base));
  if (p.mast) {
    t.beam([0, 0, ey + rise + 0.3], [0, 0, ey + rise + 2.0], 0.015, 0.015, IRON);
    t.beam([0, 0, ey + rise + 1.4], [H * 0.55, H * 0.55, ey + rise * 0.45], 0.006, 0.006, ROPE);
  }
}

// ---------------------------------------------------------------------------------------------------------------- inside the cab

function inside(t: Tower): void {
  const { p } = t;
  const open = p.door !== 0 || p.shutters.some((s) => s !== 1);
  if (!open) return;
  const y0 = t.deckY + 0.03;
  const I = CAB_HALF - CAB_WALL - 0.02;
  t.face([[-I, -I, y0], [I, -I, y0], [I, I, y0], [-I, I, y0]], [0, 0, 1], planking(p.hash + 1100));
  // The fire finder: a round table 0.5 across on a post 1.0 high, a flat disc and a sighting bar, no marks.
  const pe = PEDESTAL_HALF;
  const post = t.P(0, 0, y0);
  t.m.cylinder(post[0], post[2], y0, 0.08, 0.93, 8, SHADE, SHADE);
  t.m.cylinder(post[0], post[2], y0 + 0.93, pe, 0.04, 12, [0.2, 0.17, 0.12], [0.24, 0.2, 0.15]);
  t.beam([-pe, 0, y0 + 1.0], [pe, 0, y0 + 1.0], 0.012, 0.012, IRON);
  // A bare cot frame along the back wall, a flat mattress under 8 cm thick on it.
  const look = grey(p.hash + 1110, t.base);
  const cot: [number, number][] = [[-I + 0.05, -0.9], [-I + 0.05, 0.9], [-I + 0.65, -0.9], [-I + 0.65, 0.9]];
  for (const [a, b] of cot) t.post(a, b, 0.025, 0.025, y0, y0 + 0.35, look);
  for (const a of [-I + 0.05, -I + 0.65]) t.box(a - 0.02, a + 0.02, -0.9, 0.9, y0 + 0.33, y0 + 0.39, look, [true, true, false, false, true, true]);
  t.box(-I + 0.07, -I + 0.63, -0.88, 0.88, y0 + 0.39, y0 + 0.46, [0.3, 0.28, 0.22], [true, true, true, true, true, true]);
  if (p.inside !== null) chair(t, 0.75, -0.7, 1, 0, p.inside.tipped, y0, p.hash + 1120);
}

// ---------------------------------------------------------------------------------------------------------------- chairs

/** A chair at `(a, b)` facing `(fa, fb)`, upright or on its side, its feet on `floor`. */
function chair(t: Tower, a: number, b: number, fa: number, fb: number, tipped: boolean, floor: number, id: number): void {
  const look: Look = { layer: "planks_weathered", tint: [2.6, 2.4, 2.1], colour: [0.33, 0.28, 0.2], wear: 0.45, kind: "grime", shift: 0.4 + hash01(id, 1) };
  const L = 0.2;
  const leg = 0.022;
  // The chair's own frame: x across (to its right), y up, z forward; the boxes are (centre, half sizes).
  const parts: [number, number, number, number, number, number][] = [];
  for (const [sx, sz, tall] of [[-1, -1, true], [1, -1, true], [-1, 1, false], [1, 1, false]] as const) parts.push([sx * (L - leg), tall ? 0.45 : 0.225, sz * (L - leg), leg, tall ? 0.45 : 0.225, leg]);
  parts.push([0, 0.465, 0, L, 0.015, L]);
  parts.push([0, 0.88, -(L - leg), L - leg, 0.02, 0.012]);
  for (const x of [-0.08, 0.08]) parts.push([x, 0.64, -(L - leg), 0.018, 0.16, 0.01]);
  // Turned onto its side: the chair's up becomes across.
  const rot = (x: number, y: number, z: number): [number, number, number] => (tipped ? [-y, x, z] : [x, y, z]);
  let low = Infinity;
  for (const [cx, cy, cz, hx, hy, hz] of parts) for (const i of [-1, 1]) for (const j of [-1, 1]) for (const k of [-1, 1]) low = Math.min(low, rot(cx + i * hx, cy + j * hy, cz + k * hz)[1]);
  const tx = -fb;
  const tb = fa;
  const T = (x: number, y: number, z: number): Vec3 => {
    const [rx, ry, rz] = rot(x, y, z);
    return t.P(a + tx * rx + fa * rz, b + tb * rx + fb * rz, floor + ry - low);
  };
  for (const [cx, cy, cz, hx, hy, hz] of parts) {
    const corner = (i: number, j: number, k: number): Vec3 => T(cx + i * hx, cy + j * hy, cz + k * hz);
    const faces: [[number, number, number][], [number, number, number]][] = [
      [[[1, -1, -1], [1, 1, -1], [1, 1, 1], [1, -1, 1]], [1, 0, 0]],
      [[[-1, -1, -1], [-1, 1, -1], [-1, 1, 1], [-1, -1, 1]], [-1, 0, 0]],
      [[[-1, 1, -1], [1, 1, -1], [1, 1, 1], [-1, 1, 1]], [0, 1, 0]],
      [[[-1, -1, -1], [1, -1, -1], [1, -1, 1], [-1, -1, 1]], [0, -1, 0]],
      [[[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]], [0, 0, 1]],
      [[[-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1]], [0, 0, -1]],
    ];
    for (const [cs, n] of faces) {
      const o = T(cx, cy, cz);
      const q = T(cx + n[0] * 1, cy + n[1] * 1, cz + n[2] * 1);
      t.c.face(cs.map(([i, j, k]) => corner(i, j, k)), [q[0] - o[0], q[1] - o[1], q[2] - o[2]], look);
    }
  }
}

/** The catwalk's chair, facing out from its side. */
function catwalkChair(t: Tower): void {
  const ch = t.p.chair;
  if (ch === null) return;
  const sd = SIDES[ch.side] as Side;
  const r = (CAB_HALF + DECK_HALF - 0.08) / 2;
  const [a, b] = cabPoint(sd, ch.along, r);
  chair(t, a, b, sd.na, sd.nb, ch.tipped, t.deckY, t.p.hash + 1200);
}

// ---------------------------------------------------------------------------------------------------------------- the trodden earth

function earth(t: Tower): MeshArrays | null {
  const b = new MeshBuilder();
  const s = t.P(3.4, -3.4, 0);
  patch(t.c, b, s[0], s[2], 1.3, 1.9, t.p.hash + 7001, 0);
  const f = t.P(3.4, -5.1, 0);
  patch(t.c, b, f[0], f[2], 0.9, 1.3, t.p.hash + 7002, 0.004);
  return b.vertices > 0 ? b.take() : null;
}

// ---------------------------------------------------------------------------------------------------------------- the far level

function far(t: Tower): void {
  const { p, deckY, base } = t;
  // Every timber part in the grey of the near form's boards.
  const rgb: Rgb = TIMBER;
  // The legs: four boxes (no top or bottom), and one X per side per two tiers, as thin boards.
  LEGS.forEach(([a, b], k) => t.post(a, b, LEG, LEG, (p.ground[k] as number) - 0.15, deckY - 0.35, rgb, [true, true, true, true, false, false]));
  const wl = DECK_HALF - 0.2 + LEG + 0.04;
  const sides: readonly (readonly [number, number])[] = [[1, 2], [3, 2], [0, 3], [0, 1]];
  sides.forEach(([l0, l1], si) => {
    const alongA = si === 1 || si === 3;
    const w = si === 0 || si === 1 ? wl : -wl;
    const leg0 = LEGS[l0] as readonly [number, number];
    const leg1 = LEGS[l1] as readonly [number, number];
    const u0 = alongA ? leg0[0] : leg0[1];
    const u1 = alongA ? leg1[0] : leg1[1];
    const P3 = (u: number, y: number): Vec3 => (alongA ? [u, w, y] : [w, u, y]);
    const out: Vec3 = alongA ? [0, w > 0 ? 1 : -1, 0] : [w > 0 ? 1 : -1, 0, 0];
    const g0 = (p.ground[l0] as number) + 0.1;
    const g1 = (p.ground[l1] as number) + 0.1;
    const lo = base + (LANDING_H[1] as number);
    const hi = deckY - 0.45;
    t.face([P3(u0, g0), P3(u1, lo), P3(u1, lo + 0.12), P3(u0, g0 + 0.12)], out, rgb);
    t.face([P3(u1, g1), P3(u0, lo), P3(u0, lo + 0.12), P3(u1, g1 + 0.12)], out, rgb);
    t.face([P3(u0, lo), P3(u1, hi), P3(u1, hi + 0.1), P3(u0, lo + 0.1)], out, rgb);
    t.face([P3(u1, lo), P3(u0, hi), P3(u0, hi + 0.1), P3(u1, lo + 0.1)], out, rgb);
  });
  // The deck, and the landings and flights as slabs 15 cm thick with nothing under them (a flight's never under the land).
  t.box(-DECK_HALF, DECK_HALF, -DECK_HALF, DECK_HALF, deckY - 0.1, deckY + 0.1, rgb, [true, true, true, true, true, false]);
  LANDING_AT.forEach(([a, b], k) => {
    const y = base + (LANDING_H[k] as number);
    const h = STAIR_W / 2;
    t.box(a - h, a + h, b - h, b + h, y - 0.05, y + 0.1, rgb, [a > 0, a < 0, b > 0, b < 0, true, false]);
  });
  FLIGHTS.forEach((f, k) => {
    // A beam along the flight's middle line, 1.2 m wide, its top on the stand's line (lifted where the land rises to it).
    const run = (o0: number, o1: number): void => {
      const at = (o: number): Vec3 => {
        const q = t.fl(k, o, 0);
        let land = -Infinity;
        for (const s of [-STAIR_W / 2, STAIR_W / 2]) {
          const r = t.fl(k, o, s);
          land = Math.max(land, t.g(r[0], r[1]));
        }
        return [q[0], q[1], Math.max(t.flightTop(k, o), land + 0.2) + 0.025];
      };
      t.beam(at(o0), at(o1), STAIR_W / 2, 0.075, rgb, false);
    };
    if (f.level > 0) {
      run(0, f.level);
      run(f.level, FLIGHT_LENGTH);
    } else run(0, FLIGHT_LENGTH);
  });
  // Under the stair, one X of thin boards on each side of the ring, from its end posts down to the ground.
  const R = RAIL_AT;
  for (const [a0, b0, a1, b1] of [[R, -DECK_HALF, R, R], [R, R, -R, R], [-R, R, -R, -R], [-R, -R, DECK_HALF, -R]] as const) {
    const u0 = (t.topAt(a0, b0) ?? t.foot) - UNDER;
    const u1 = (t.topAt(a1, b1) ?? t.foot) - UNDER;
    const g0 = t.g(a0, b0) + 0.1;
    const g1 = t.g(a1, b1) + 0.1;
    const out = t.D(b1 - b0, -(a1 - a0), 0);
    t.face([[a0, b0, g0], [a1, b1, Math.max(u1, g1 + 0.2)], [a1, b1, Math.max(u1, g1 + 0.2) + 0.12], [a0, b0, g0 + 0.12]], out, rgb);
    t.face([[a1, b1, g1], [a0, b0, Math.max(u0, g0 + 0.2)], [a0, b0, Math.max(u0, g0 + 0.2) + 0.12], [a1, b1, g1 + 0.12]], out, rgb);
    // A sill board along the ground between the end posts.
    t.face([[a0, b0, g0 - 0.1], [a1, b1, g1 - 0.1], [a1, b1, g1 + 0.12], [a0, b0, g0 + 0.12]], out, rgb);
  }
  // The cab: a box with a dark window band, and the hip roof with its finial and mast.
  t.box(-CAB_HALF, CAB_HALF, -CAB_HALF, CAB_HALF, deckY, deckY + CAB_WALL_H, [0.27, 0.32, 0.27], [true, true, true, true, false, false]);
  for (const sd of SIDES) {
    const q = (u: number, y: number): Vec3 => {
      const c = cabPoint(sd, u, CAB_HALF + 0.03);
      return [c[0], c[1], deckY + y];
    };
    t.face([q(-1.3, WIN_LO), q(1.3, WIN_LO), q(1.3, WIN_HI), q(-1.3, WIN_HI)], [sd.na, sd.nb, 0], GLASS);
  }
  const ey = deckY + CAB_WALL_H + 0.02;
  const H = CAB_HALF + 0.5;
  const apex: Vec3 = [0, 0, ey + 1.0];
  const C = (sa: number, sb: number): Vec3 => [sa * H, sb * H, ey];
  const cs = [C(-1, -1), C(1, -1), C(1, 1), C(-1, 1)];
  for (let k = 0; k < 4; k++) {
    const a = cs[k] as Vec3;
    const b = cs[(k + 1) % 4] as Vec3;
    t.face([a, b, apex], [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 1], SHINGLE);
  }
  t.post(0, 0, 0.07, 0.07, ey + 0.95, ey + 1.3, rgb, [true, true, true, true, false, false]);
  if (p.mast) t.beam([0, 0, ey + 1.3], [0, 0, ey + 3.0], 0.02, 0.02, IRON, false);
}

// ---------------------------------------------------------------------------------------------------------------- entry points

/** One tower's arrays at a level of detail, in slices (the scheduler's discipline: a slice of the work, then a yield). */
export function* towerSlices(plan: TowerPlan, lod: TowerLod): Slices<{ solid: MeshArrays | null; flat: MeshArrays | null }> {
  const m = new MeshBuilder();
  const t = new Tower(m, plan);
  if (lod === 1) {
    far(t);
    return { solid: m.vertices > 0 ? m.take() : null, flat: null };
  }
  frame(t);
  deck(t);
  if (sliceDue()) yield;
  LANDING_AT.forEach(([a, b], k) => landing(t, a - STAIR_W / 2, a + STAIR_W / 2, b - STAIR_W / 2, b + STAIR_W / 2, plan.base + (LANDING_H[k] as number), plan.hash + 600 + k));
  for (let k = 0; k < 4; k++) flight(t, k);
  if (sliceDue()) yield;
  underside(t);
  rails(t);
  if (sliceDue()) yield;
  cab(t);
  inside(t);
  catwalkChair(t);
  return { solid: m.vertices > 0 ? m.take() : null, flat: earth(t) };
}

/** One tower's arrays, built at once. */
export function towerArrays(plan: TowerPlan, lod: TowerLod): { solid: MeshArrays | null; flat: MeshArrays | null } {
  const it = towerSlices(plan, lod);
  for (;;) {
    const r = it.next();
    if (r.done === true) return r.value;
  }
}
