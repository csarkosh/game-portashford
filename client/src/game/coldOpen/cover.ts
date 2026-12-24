/**
 * Cover (the Ascent): things standing beside the road in every search ground that hide the player from the monster, from its stare and from the
 * red light's eye, and that cannot be walked through. Pure data and geometry: no DOM, no clock, no `Math.random`; a seeded stream per night
 * and ground, like `searchGround.ts`.
 *
 * Tall kinds (van, dumpster, crates, fence, shelter) hide a standing player; low kinds (`low: true`) only a crouched or prone one. A piece is an oriented box in plan: centre,
 * unit long axis (`ux`, `uz`), half extents; its `height` is for drawing and says what the player's eye clears. The bus shelter is a
 * pocket made of three thin pieces (a back and two side walls, the open side toward the road) that share one `group`; every other piece is its own group.
 */
import type { Point } from "./hunt.js";
import { along, type RoutePoint } from "./passage.js";
import type { Ground } from "./searchGround.js";

export type CoverKind = "car" | "van" | "dumpster" | "crates" | "fence" | "shelter" | "hedge" | "planter" | "wall";

export type Cover = {
  readonly kind: CoverKind;
  readonly x: number;
  readonly z: number;
  /** Unit long axis. */
  readonly ux: number;
  readonly uz: number;
  readonly halfLong: number;
  readonly halfWide: number;
  readonly height: number;
  /** Hides only a crouched or prone player. */
  readonly low: boolean;
  /** The index of the search ground it stands in. */
  readonly ground: number;
  /** Pieces that make one thing (the shelter's three) share it. */
  readonly group: number;
  /** The stretch of the route (path, metres) it spans, for measuring the gaps. */
  readonly from: number;
  readonly to: number;
};

type Size = { readonly long: number; readonly wide: number; readonly height: number; readonly low: boolean };
/** Half extents and heights. Tall: car 1.45 m, van 2.1, dumpster 1.75, crates 1.7, fence 1.9, shelter 2.3. Low: hedge 1.0, planter 0.8, wall 0.95. */
export const SIZES: Readonly<Record<CoverKind, Size>> = Object.freeze({
  car: { long: 2.2, wide: 0.9, height: 1.45, low: true },
  van: { long: 2.6, wide: 1.0, height: 2.1, low: false },
  dumpster: { long: 0.95, wide: 0.65, height: 1.75, low: false },
  crates: { long: 0.8, wide: 0.6, height: 1.7, low: false },
  fence: { long: 2.0, wide: 0.1, height: 1.9, low: false },
  shelter: { long: 1.5, wide: 0.06, height: 2.3, low: false },
  hedge: { long: 1.5, wide: 0.45, height: 1.0, low: true },
  planter: { long: 0.7, wide: 0.35, height: 0.8, low: true },
  wall: { long: 1.6, wide: 0.2, height: 0.95, low: true },
});
export const TALL: readonly CoverKind[] = ["van", "dumpster", "crates", "fence", "shelter"];
/** A car is low cover: its roof (1.45 m) is under a standing eye, so it hides a crouched or prone player only. */
export const LOW: readonly CoverKind[] = ["car", "hedge", "planter", "wall"];
/** How much of each kind is dealt (a weight): cars and walls are common, a shelter rare. */
const WEIGHT: Readonly<Record<CoverKind, number>> = { car: 3, van: 2, dumpster: 2, crates: 2, fence: 2, shelter: 1, hedge: 2, planter: 1, wall: 2 };

/** The nearest a piece's edge comes to the route's line (the road stays walkable down its middle), and the centre's band: 2.6 to 4.6 m, widened to keep that edge. */
export const NEAREST = 2.2;
const BAND_LOW = 2.6, BAND_HIGH = 4.6;
/** The most the next piece may be on, along the route between nearest ends, metres, and the share of every ground's length that must be that near a piece. */
export const REACH = 8;
export const SHARE = 0.9;
/** How near a piece may come to a spot the monster stands on, to a lantern's light's edge (the radius is the lantern's), to another piece: metres. */
export const SPOT_CLEAR = 3, PIECE_CLEAR = 0.3;
/** The shelter: its open side's width is twice `SIZES.shelter.long`, it is this deep, its side walls are this thick (half). */
const SHELTER_DEEP = 1.5;
const GAP_LOW = 0.8, GAP_HIGH = 3.5;
const MEMORY_CLEAR = 3;

type Part = Omit<Cover, "ground" | "group" | "from" | "to">;

/** The pieces of one night: every ground's, both sides of the road. */
export function coverFor(
  seed: number, route: RoutePoint[], made: readonly Ground[], stands: (x: number, z: number) => boolean,
  lamps: readonly Point[] = [], lampRadius = 0, memories: readonly (Point | null)[] = [],
): Cover[] {
  const all: Cover[] = [];
  let group = 0;
  const kinds = new Set<CoverKind>();
  const roomFor = (g: Ground, parts: readonly Part[], from: number, to: number): boolean => {
    const rest = [...all];
    for (const p of parts) {
      for (const [x, z] of samples(p)) if (!stands(x, z)) return false;
      if (p.kind === "shelter" && !stands(pocketOf(p, parts).x, pocketOf(p, parts).z)) return false;
      for (const s of g.spots) if (rectDistance(p, s.x, s.z) < SPOT_CLEAR) return false;
      for (const l of lamps) if (rectDistance(p, l.x, l.z) < lampRadius + PIECE_CLEAR) return false;
      for (const m of memories) if (m && rectDistance(p, m.x, m.z) < MEMORY_CLEAR) return false;
      for (const o of rest) if (overlaps(p, o, PIECE_CLEAR)) return false;
      // The road stays walkable down its middle: the route's own points near the piece keep their distance.
      for (let q = from - 8; q <= to + 8; q += 0.25) {
        const r = along(route, q);
        if (rectDistance(p, r.x, r.z) < NEAREST + 0.05) return false;
      }
    }
    return true;
  };
  const put = (g: Ground, kind: CoverKind, parts: readonly Part[], from: number, to: number): void => {
    const id = group++;
    for (const p of parts) all.push({ ...p, ground: g.index, group: id, from, to });
    kinds.add(kind);
  };
  /** Try `kind` with its near end at `s` on `side`, at each offset in `offsets`; place it and return its far end, or -1. */
  const attempt = (g: Ground, kind: CoverKind, s: number, side: number, offsets: readonly number[]): number => {
    const size = SIZES[kind], span = kind === "shelter" ? size.long * 2 : size.long * 2;
    for (const offset of offsets) {
      const parts = layout(route, kind, s, side, offset);
      if (!parts) continue;
      if (roomFor(g, parts, s, s + span)) {
        put(g, kind, parts, s, s + span);
        return s + span;
      }
    }
    return -1;
  };
  const offsetsOf = (kind: CoverKind, random: () => number): number[] => {
    const wide = kind === "shelter" ? 0 : SIZES[kind].wide;
    const low = Math.max(BAND_LOW, NEAREST + wide + 0.05), high = Math.max(BAND_HIGH, low + 0.6);
    const list: number[] = [];
    for (let o = low; o <= high + 1e-9; o += 0.5) list.push(o);
    // Nearer first is likelier; a seeded rotation makes two nights differ.
    const turn = Math.floor(random() * list.length);
    return list.slice(turn).concat(list.slice(0, turn));
  };

  // Fisher-Yates with a fixed number of draws (pool length less one); never a sort with a drawing comparator.
  const shuffle = <T,>(list: readonly T[], random: () => number): T[] => {
    const out = [...list];
    for (let i = out.length - 1; i > 0; i--) { const k = Math.floor(random() * (i + 1)); [out[i], out[k]] = [out[k]!, out[i]!]; }
    return out;
  };

  for (const g of made) {
    let state = (Math.imul(seed >>> 0, 2654435761) ^ Math.imul(g.index + 1, 40503) ^ 0x9e3779b9) >>> 0;
    const random = () => ((state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296);
    const pick = (from: readonly CoverKind[], avoid?: CoverKind): CoverKind => {
      const pool = from.filter(k => k !== avoid);
      let total = 0;
      for (const k of pool) total += WEIGHT[k];
      let r = random() * total;
      for (const k of pool) if ((r -= WEIGHT[k]) < 0) return k;
      return pool[0]!;
    };
    // What this ground must hold: two tall kinds and a low one, dealt first, so that they land early on the sides.
    const tallA = pick(TALL), tallB = pick(TALL, tallA), lowA = pick(LOW);
    const must: CoverKind[] = [tallA, lowA, tallB];
    for (const side of [random() < 0.5 ? -1 : 1, 0]) {
      if (side === 0) break;
      for (const sd of [side, -side]) {
        let s = g.from + random() * 2, last: CoverKind | undefined;
        while (s < g.to - 1.5) {
          const first = must.length ? must[0]! : pick([...TALL, ...LOW], last);
          // One key per kind, drawn before any comparison: no draw ever happens inside a comparator, so every engine deals the same cover.
          const rest = [...TALL, ...LOW].filter(k => k !== first);
          const keys = rest.map(k => WEIGHT[k] + (random() - 0.5) * 2);
          const order = [first, ...rest.map((k, i) => i).sort((a, b) => keys[b]! - keys[a]! || a - b).map(i => rest[i]!)];
          let end = -1, used: CoverKind | undefined;
          for (const kind of order) {
            end = attempt(g, kind, s, sd, offsetsOf(kind, random));
            if (end >= 0) { used = kind; break; }
          }
          if (end < 0) { s += 1.2; continue; }
          last = used;
          const at = must.indexOf(used!);
          if (at >= 0) must.splice(at, 1);
          s = end + GAP_LOW + random() * (GAP_HIGH - GAP_LOW);
        }
      }
    }
    // What the greedy sweep left short: a missing tall kind or low kind goes wherever it fits.
    const present = (list: readonly CoverKind[]) => list.filter(k => all.some(c => c.ground === g.index && c.kind === k));
    const fill = (pool: readonly CoverKind[], want: number): void => {
      for (const kind of shuffle(pool, random)) {
        if (present(pool).length >= want) return;
        if (present([kind]).length) continue;
        for (let s = g.from; s < g.to - 1.5; s += 0.75) {
          const side = random() < 0.5 ? -1 : 1;
          if (attempt(g, kind, s, side, offsetsOf(kind, random)) >= 0 || attempt(g, kind, s, -side, offsetsOf(kind, random)) >= 0) break;
        }
      }
    };
    fill(TALL, 2);
    fill(LOW, 1);
  }
  // Five kinds at least across the night: a kind that is missing goes into the first ground that has room for it.
  if (made.length) {
    const every = [...TALL, ...LOW];
    for (const kind of every) {
      if (kinds.size >= 5) break;
      if (kinds.has(kind)) continue;
      const stream = (Math.imul(seed >>> 0, 2246822519) ^ every.indexOf(kind)) >>> 0;
      let state = stream;
      const random = () => ((state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296);
      search: for (const g of made) for (let s = g.from; s < g.to - 1.5; s += 0.75) for (const side of [-1, 1]) {
        if (attempt(g, kind, s, side, offsetsOf(kind, random)) >= 0) break search;
      }
    }
  }
  return all;
}

/** The parts of one piece with its near end at path `s` on `side` (+1 the left of the way, -1 the right: the sign the spots use), its nearest edge `offset` from the line (a shelter's open side). */
function layout(route: RoutePoint[], kind: CoverKind, s: number, side: number, offset: number): Part[] | null {
  const size = SIZES[kind];
  const mid = s + size.long;
  const at = along(route, mid), a = along(route, mid - 1), b = along(route, mid + 1);
  const ex = b.x - a.x, ez = b.z - a.z, d = Math.sqrt(ex * ex + ez * ez);
  if (d < 1e-6) return null;
  const ux = (b.x - a.x) / d, uz = (b.z - a.z) / d;
  // The side's normal, as `searchGround.ts`'s spots take it.
  const nx = uz * side, nz = -ux * side;
  if (kind === "shelter") {
    const back = offset + SHELTER_DEEP - size.wide, wing = offset + SHELTER_DEEP / 2;
    const leg = SHELTER_DEEP / 2;
    const part = (cx: number, cz: number, lx: number, lz: number, hl: number): Part => ({ kind, x: cx, z: cz, ux: lx, uz: lz, halfLong: hl, halfWide: size.wide, height: size.height, low: false });
    const ends = size.long - size.wide;
    return [
      part(at.x + nx * back, at.z + nz * back, ux, uz, size.long),
      part(at.x + nx * wing + ux * ends, at.z + nz * wing + uz * ends, nx, nz, leg),
      part(at.x + nx * wing - ux * ends, at.z + nz * wing - uz * ends, nx, nz, leg),
    ];
  }
  const o = offset + size.wide;
  return [{ kind, x: at.x + nx * o, z: at.z + nz * o, ux, uz, halfLong: size.long, halfWide: size.wide, height: size.height, low: size.low }];
}

/** The middle of a shelter's pocket: where a player steps in. */
function pocketOf(back: Part, parts: readonly Part[]): Point {
  const wings = parts.filter(p => p !== back);
  if (wings.length < 2) return back;
  return { x: (wings[0]!.x + wings[1]!.x) / 2, z: (wings[0]!.z + wings[1]!.z) / 2 };
}

/** The centre and the four corners of a piece. */
function samples(c: Part): [number, number][] {
  const vx = -c.uz, vz = c.ux, out: [number, number][] = [[c.x, c.z]];
  for (const i of [-1, 1]) for (const j of [-1, 1]) out.push([c.x + c.ux * c.halfLong * i + vx * c.halfWide * j, c.z + c.uz * c.halfLong * i + vz * c.halfWide * j]);
  return out;
}

/** How far (x, z) is from the piece's footprint, 0 inside. */
export function rectDistance(c: Pick<Cover, "x" | "z" | "ux" | "uz" | "halfLong" | "halfWide">, x: number, z: number): number {
  const dx = x - c.x, dz = z - c.z;
  const lu = dx * c.ux + dz * c.uz, lv = -dx * c.uz + dz * c.ux;
  const ou = Math.max(0, Math.abs(lu) - c.halfLong), ov = Math.max(0, Math.abs(lv) - c.halfWide);
  return Math.sqrt(ou * ou + ov * ov);
}

/** Whether two footprints come within `margin` of each other (a separating axis test of the boxes grown by it). */
function overlaps(a: Part, b: Pick<Cover, "x" | "z" | "ux" | "uz" | "halfLong" | "halfWide">, margin: number): boolean {
  const axes = [[a.ux, a.uz], [-a.uz, a.ux], [b.ux, b.uz], [-b.uz, b.ux]] as const;
  const dx = b.x - a.x, dz = b.z - a.z;
  for (const [ax, az] of axes) {
    const ra = a.halfLong * Math.abs(a.ux * ax + a.uz * az) + a.halfWide * Math.abs(-a.uz * ax + a.ux * az);
    const rb = b.halfLong * Math.abs(b.ux * ax + b.uz * az) + b.halfWide * Math.abs(-b.uz * ax + b.ux * az);
    if (Math.abs(dx * ax + dz * az) > ra + rb + margin) return false;
  }
  return true;
}

const EPS = 1e-9;

/**
 * Whether the segment from (ax, az) to (bx, bz) meets the piece's footprint (the closed box: touching a corner or an edge counts, and a
 * zero-length segment is a point, inside or not).
 */
export function crosses(c: Pick<Cover, "x" | "z" | "ux" | "uz" | "halfLong" | "halfWide">, ax: number, az: number, bx: number, bz: number): boolean {
  const px = ax - c.x, pz = az - c.z, qx = bx - c.x, qz = bz - c.z;
  const u0 = px * c.ux + pz * c.uz, v0 = -px * c.uz + pz * c.ux;
  const u1 = qx * c.ux + qz * c.uz, v1 = -qx * c.uz + qz * c.ux;
  let t0 = 0, t1 = 1;
  for (const [p, d, h] of [[u0, u1 - u0, c.halfLong], [v0, v1 - v0, c.halfWide]] as const) {
    if (Math.abs(d) < EPS) {
      if (Math.abs(p) > h + EPS) return false;
      continue;
    }
    let near = (-h - p) / d, far = (h - p) / d;
    if (near > far) [near, far] = [far, near];
    t0 = Math.max(t0, near);
    t1 = Math.min(t1, far);
    if (t0 > t1 + EPS) return false;
  }
  return true;
}

/** Whether (x, z) is inside a piece's footprint grown by `margin`. */
export function insideCover(pieces: readonly Cover[], x: number, z: number, margin = 0): boolean {
  for (const c of pieces) if (rectDistance(c, x, z) <= margin && Math.abs(x - c.x) < 8 && Math.abs(z - c.z) < 8) return true;
  return false;
}

/** Whether the line from `a` to `b` is free of cover: no tall piece crossed, and no low piece unless `low` is false (a low piece hides only the crouched or prone). */
export function coverClear(pieces: readonly Cover[], a: Point, b: Point, low: boolean): boolean {
  const lox = Math.min(a.x, b.x), hix = Math.max(a.x, b.x), loz = Math.min(a.z, b.z), hiz = Math.max(a.z, b.z);
  for (const c of pieces) {
    if (c.low && !low) continue;
    const r = c.halfLong + c.halfWide;
    if (c.x + r < lox || c.x - r > hix || c.z + r < loz || c.z - r > hiz) continue;
    if (crosses(c, a.x, a.z, b.x, b.z)) return false;
  }
  return true;
}

/** How much of the ground's length is within `REACH` of a piece (0 to 1), and the longest stretch with none near on either side, metres. */
export function reachOf(pieces: readonly Cover[], g: Pick<Ground, "index" | "from" | "to">): { share: number; longest: number } {
  const mine = pieces.filter(c => c.ground === g.index);
  const step = 0.25;
  let near = 0, total = 0, run = 0, longest = 0;
  for (let q = g.from; q <= g.to; q += step) {
    total++;
    // Distance along the route from q to the nearest end of a piece (0 within one).
    let best = Infinity;
    for (const c of mine) best = Math.min(best, q < c.from ? c.from - q : q > c.to ? q - c.to : 0);
    if (best <= REACH) { near++; run = 0; } else { run += step; longest = Math.max(longest, run); }
  }
  return { share: total ? near / total : 1, longest };
}
