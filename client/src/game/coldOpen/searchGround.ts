import type { Point } from "./hunt.js";
import { along, type RoutePoint } from "./passage.js";
import { PAIR } from "./tiers.js";

/**
 * How the monster works in one ground. `searcher` is the first: it wanders among the spots, spots the player by sight, hunts by jumps.
 * `statue` moves only while it is not looked at; `blocker` stands in the road and hears; `pair` is two statues: the first stands ahead as a
 * statue does (`kindOf` says so), the second (`Stalker.enterSecond`, the walk's `twin`) comes in once the player is a third of the way in.
 */
export type Manner = "searcher" | "statue" | "blocker" | "pair";
/** A point on the route's centre line with its path (m). */
export type Mark = Point & { readonly path: number };
/**
 * `manner` is undefined only in a ground made by hand (a searcher). `line` is the centre line across the ground every `LINE_STEP` m where a person
 * can stand: where a statue first stands ahead of the player and where a blocker's far end is. `centre` is the blocker's place: on the line, in
 * the ground's middle, and one of its `spots` (so the cover keeps clear of it).
 */
export type Ground = {
  readonly index: number; readonly leg: number; readonly from: number; readonly to: number; readonly spots: readonly Point[];
  readonly manner?: Manner; readonly line?: readonly Mark[]; readonly centre?: Point;
};

/** What the rules treat a ground's (first) monster as: a `pair`'s is a statue, and its second is a statue too. */
export function kindOf(g: Pick<Ground, "manner"> | null | undefined): "searcher" | "statue" | "blocker" {
  const m = g?.manner ?? "searcher";
  return m === "pair" ? "statue" : m;
}

/**
 * Where a pair's second creature may come in, the best first: the road `PAIR.back` metres from the player (`path`, m along the route; within the
 * ground, `to`), behind them while the first (`other`) is still ahead and ahead of them once it is beside or behind (so the second is on the far side of the
 * player from the first), and only points more than 120 degrees from `other` as the player at `at` sees them. Empty when the first is too near the
 * player or the road bends so that none is: the entry waits.
 */
export function apartSpots(route: RoutePoint[], path: number, at: Point, other: Point, to: number = Infinity): Point[] {
  const gx = other.x - at.x, gz = other.z - at.z, gl = Math.sqrt(gx * gx + gz * gz);
  const a = along(route, path - 1), b = along(route, path + 1), tl = Math.sqrt((b.x - a.x) * (b.x - a.x) + (b.z - a.z) * (b.z - a.z)) || 1;
  const firstAhead = (gx * (b.x - a.x) + gz * (b.z - a.z)) / tl > 0;
  const out: Point[] = [];
  for (const side of firstAhead ? [-1, 1] : [1, -1]) {
    for (const d of PAIR.back) {
      const at2 = path + side * d;
      if (at2 > to) continue;
      const p = along(route, at2), dx = p.x - at.x, dz = p.z - at.z, dl = Math.sqrt(dx * dx + dz * dz);
      if (gl < 1e-6 || dl < 1e-6 || (dx * gx + dz * gz) / (dl * gl) <= PAIR.apart) out.push({ x: p.x, z: p.z });
    }
  }
  return out;
}

const CLEAR = 14, MIN = 40, MAX = 70, SHARE = .28, JITTER = .06, GAP = 4, STEP = 7, MARGIN = 4, FALLBACK = 5;
const SIDES = [-3.5, 3.5, 0];
const LINE_STEP = 2;
// Where along each leg the centres fall: one ground, or two.
const CENTRES = [[], [.5], [.3, .72], [.5]] as const;

// Stretches of the road where the monster searches, one to three legs in:
// none before the first lantern, one, two, and one on the way home.
export function grounds(route: RoutePoint[], lamps: readonly { path: number }[], layout: number, stands: (x: number, z: number) => boolean): Ground[] {
  const total = route.at(-1)!.path;
  const bounds = [route[0]!.path, ...lamps.map(l => l.path), total - 42];
  let state = layout;
  const random = () => ((state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296);
  const made: Ground[] = [];
  for (let leg = 1; leg < 4; leg++) {
    const start = bounds[leg]!, end = bounds[leg + 1]!, length = end - start;
    let low = start + CLEAR;
    const high = end - CLEAR;
    for (const share of CENTRES[leg]!) {
      const centre = start + length * (share + (random() * 2 - 1) * JITTER);
      const span = high - low;
      if (span < MIN) continue;
      const size = Math.min(span, Math.max(MIN, Math.min(MAX, length * SHARE)));
      const from = Math.min(Math.max(centre - size / 2, low), high - size);
      const to = from + size;
      made.push({ index: made.length, leg, from, to, spots: spots(route, from, to, stands) });
      low = to + GAP;
    }
  }
  const dealt = manners(layout, made.map(g => g.leg));
  return made.map((g, i) => withManner(g, dealt[i]!, route, stands));
}

/**
 * The manners of a night's grounds, one per ground in order, dealt from the night's seed (its own stream: nothing else reads it). The first
 * ground is a searcher or a statue; the two of the middle leg are two different manners of searcher, statue and blocker; the last is a pair or a
 * blocker; and a night of three grounds or more has at least three different manners.
 */
export function manners(layout: number, legs: readonly number[]): Manner[] {
  let state = (Math.imul(layout >>> 0, 2654435761) ^ MANNER_STREAM) >>> 0;
  const random = () => ((state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296);
  random();
  const pick = <T>(list: readonly T[]): T => list[Math.floor(random() * list.length)]!;
  let out: Manner[] = [];
  for (let attempt = 0; attempt < 24; attempt++) {
    out = [];
    const middle: Manner[] = [];
    for (const leg of legs) {
      if (leg === 1) out.push(pick(["searcher", "statue"] as const));
      else if (leg === 2) {
        const m = pick((["searcher", "statue", "blocker"] as const).filter(k => !middle.includes(k)));
        middle.push(m);
        out.push(m);
      } else out.push(pick(["pair", "blocker"] as const));
    }
    if (legs.length < 3 || new Set(out).size >= 3) break;
  }
  return out;
}
const MANNER_STREAM = 0x6d616e6e;

export function withManner(g: Ground, manner: Manner, route: RoutePoint[], stands: (x: number, z: number) => boolean): Ground {
  const all: Mark[] = [];
  for (let path = g.from; path <= g.to + 1e-9; path += LINE_STEP) {
    const p = along(route, path);
    all.push({ x: p.x, z: p.z, path });
  }
  const line = all.filter(p => stands(p.x, p.z));
  const used = line.length >= 2 ? line : all;
  if (manner !== "blocker") return { ...g, manner, line: used };
  const middle = (g.from + g.to) / 2;
  const centre = used.reduce((best, p) => (Math.abs(p.path - middle) < Math.abs(best.path - middle) ? p : best), used[0]!);
  const near = g.spots.some(s => (s.x - centre.x) * (s.x - centre.x) + (s.z - centre.z) * (s.z - centre.z) <= 1);
  return { ...g, manner, line: used, centre: { x: centre.x, z: centre.z }, spots: near ? g.spots : [...g.spots, { x: centre.x, z: centre.z }] };
}

export function spots(route: RoutePoint[], from: number, to: number, stands: (x: number, z: number) => boolean): Point[] {
  const onRoute: Point[] = [], kept: Point[] = [];
  for (let path = from + MARGIN, i = 0; path <= to - MARGIN; path += STEP, i++) {
    const at = along(route, path), a = along(route, path - 1), b = along(route, path + 1);
    const d = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    const side = SIDES[i % SIDES.length]!;
    const x = at.x + (b.z - a.z) / d * side, z = at.z - (b.x - a.x) / d * side;
    onRoute.push({ x: at.x, z: at.z });
    if (stands(x, z)) kept.push({ x, z });
  }
  return kept.length < FALLBACK ? onRoute : kept;
}
