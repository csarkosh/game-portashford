/**
 * The places a room's people use, made from a built design: the line at the till, the places to stand before the stock, the places to step aside to and the rounds-staff's posts, all as `Design.marks` (the grocery's, `designs/aisle.ts`).
 *
 * Every mark is a clear floor a hull stands on, reached from the room's arrival by the walking's own rules (a 0.5 m grid flood, as the tests' `floodOf`), and has a unit `face` (the way a body there looks). A place to stand before something is
 * 0.55 to 0.7 m from the edge of what it faces (`edgeDistance`), which the maker checks by the ray itself.
 *
 * Simulation code: the arithmetic of AGENTS.md applies.
 */
import { arrivalOf } from "./convert.js";
import { FRONT_WALL, cm, type Block, type Design, type Item, type Mark, type Spot } from "./design.js";
import { acts, fitsDesign, groundAt } from "./designWalk.js";
import { footOf } from "./kinds.js";
import { HULL_RADIUS } from "../town/hull.js";

const { abs, floor, max, min, sqrt } = Math;

/** The hull's radius the walking's rules fit a body by (`rooms.ts`'s `fitsInRoom` less its millimetre of slack). */
const R = HULL_RADIUS + 0.01;
/** The cell of the grid a reach is flooded on. */
const CELL = 0.5;
/** How far from a face a place to stand is. */
export const STAND = 0.62;
/** The line's pitch, and the least a place of it is clear of anything (the hull and a hand's breadth). */
export const QUEUE_PITCH = 0.96;
const QUEUE_CLEAR = 0.45;
const QUEUE_MAX = 8;
const QUEUE_MIN = 4;
const QUEUE_MIN_FROM_ARRIVAL = 1.4;

/** The distance along a unit axis `(fs, fd)` from `(s, d)` to the nearest thing that acts on a body standing (a block of the design that acts at floor level, or the room's outer walls), or `limit` if none is nearer. */
export function edgeDistance(design: Pick<Design, "width" | "depth" | "blocks">, s: number, d: number, fs: number, fd: number, limit = 4): number {
  let best = limit;
  // The outer box.
  if (fs > 0) best = min(best, (design.width - s) / fs);
  else if (fs < 0) best = min(best, (0 - s) / fs);
  if (fd > 0) best = min(best, (design.depth - d) / fd);
  else if (fd < 0) best = min(best, (FRONT_WALL - d) / fd);
  for (let i = 0; i < design.blocks.length; i++) {
    const b = design.blocks[i] as Block;
    if (!acts(b, 0)) continue;
    const os = s - b.s;
    const od = d - b.d;
    // The ray in the block's own axes: along (ax, ad) and across (-ad, ax).
    const o0 = os * b.ax + od * b.ad;
    const o1 = -os * b.ad + od * b.ax;
    const v0 = fs * b.ax + fd * b.ad;
    const v1 = -fs * b.ad + fd * b.ax;
    let t0 = 0;
    let t1 = best;
    let miss = false;
    for (let k = 0; k < 2 && !miss; k++) {
      const o = k === 0 ? o0 : o1;
      const v = k === 0 ? v0 : v1;
      const h = k === 0 ? b.ha : b.hb;
      if (abs(v) < 1e-9) {
        if (abs(o) > h) miss = true;
      } else {
        const a = (-h - o) / v;
        const z = (h - o) / v;
        t0 = max(t0, min(a, z));
        t1 = min(t1, max(a, z));
        if (t0 > t1) miss = true;
      }
    }
    if (!miss && t0 < best) best = t0;
  }
  return best;
}

/** Whether a body of the walking's hull reached from the design's arrival stands within a cell of a place: the grid flood of the tests, as a lookup. */
export type Reach = (s: number, d: number) => boolean;

export function reachOf(design: Design): Reach {
  const nx = floor(design.width / CELL) + 2;
  const nz = floor(design.depth / CELL) + 2;
  const seen = new Uint8Array(nx * nz);
  const stands = (s: number, d: number): boolean => groundAt(design, s, d, 0) !== null && fitsDesign(design, s, d, 0, R, 0.001);
  const at = (i: number, j: number): { s: number; d: number } => ({ s: (i + 0.5) * CELL, d: (j + 0.5) * CELL });
  const arr = design.arrive;
  const queue: number[] = [floor(arr.s / CELL), floor(arr.d / CELL)];
  seen[queue[1]! * nx + queue[0]!] = 1;
  for (let q = 0; q < queue.length; q += 2) {
    const i = queue[q] as number;
    const j = queue[q + 1] as number;
    const from = q === 0 ? { s: arr.s, d: arr.d } : at(i, j);
    for (let di = -1; di <= 1; di++) {
      for (let dj = -1; dj <= 1; dj++) {
        if (di === 0 && dj === 0) continue;
        const ni = i + di;
        const nj = j + dj;
        if (ni < 0 || nj < 0 || ni >= nx || nj >= nz || seen[nj * nx + ni] === 1) continue;
        const c = at(ni, nj);
        if (!stands(c.s, c.d) || !stands((from.s + c.s) / 2, (from.d + c.d) / 2)) continue;
        seen[nj * nx + ni] = 1;
        queue.push(ni, nj);
      }
    }
  }
  return (s, d) => {
    const i0 = floor(s / CELL);
    const j0 = floor(d / CELL);
    for (let i = i0 - 1; i <= i0 + 1; i++) {
      for (let j = j0 - 1; j <= j0 + 1; j++) {
        if (i < 0 || j < 0 || i >= nx || j >= nz || seen[j * nx + i] !== 1) continue;
        const c = at(i, j);
        if (abs(c.s - s) < CELL && abs(c.d - d) < CELL) return true;
      }
    }
    return false;
  };
}

/** What the maker is told of a grocery built without marks. `stands` are the places before the free gondolas' faces (in the room's frame, facing the gondola). */
export type MarkSite = {
  readonly design: Design;
  /** The customer's place at the till and the way the customer there looks (toward the keeper). */
  readonly spot: Spot;
  readonly counterFace: Spot;
  /** The notice board's place along the front wall, if it was hung. */
  readonly board: number | undefined;
  readonly stands: readonly { readonly s: number; readonly d: number; readonly face: Spot }[];
};

const dist = (a: Spot, b: Spot): number => sqrt((a.s - b.s) * (a.s - b.s) + (a.d - b.d) * (a.d - b.d));

/** The marks of a built grocery: `counter`, `queue1`..`queueN`, `stop:<kind>:<n>`, `aside:<n>` and `staffpost:<n>` (the last of which are also `stop`s of kind `stop`). */
export function groceryMarks(site: MarkSite): Mark[] {
  const d = site.design;
  const arr = arrivalOf(d.width, d.doorS);
  const reach = reachOf(d);
  const fits = (s: number, t: number, r: number): boolean => fitsDesign(d, s, t, 0, r, 0.001) && reach(s, t);
  const out: Mark[] = [{ name: "counter", s: cm(site.spot.s), d: cm(site.spot.d), y: 0, face: site.counterFace, kind: "till" }];

  // ---- the line: from the till's place along the customers' lane, going whichever way gives the longest line away from the door, turning once to the open floor if the lane runs out.
  const AXES: readonly Spot[] = [{ s: 1, d: 0 }, { s: -1, d: 0 }, { s: 0, d: 1 }, { s: 0, d: -1 }];
  const lineFrom = (h0: Spot): { pts: Spot[]; dirs: Spot[]; turns: number } => {
    const pts: Spot[] = [];
    const dirs: Spot[] = [];
    let cur: Spot = { s: site.spot.s, d: site.spot.d };
    let h = h0;
    let turns = 0;
    const ok = (p: Spot): boolean => fits(p.s, p.d, QUEUE_CLEAR) && dist(p, arr) >= QUEUE_MIN_FROM_ARRIVAL;
    while (pts.length < QUEUE_MAX) {
      const next: Spot = { s: cm(cur.s + h.s * QUEUE_PITCH), d: cm(cur.d + h.d * QUEUE_PITCH) };
      if (ok(next)) {
        pts.push(next);
        dirs.push(h);
        cur = next;
        continue;
      }
      if (turns > 0) break;
      // One turn, to whichever side has the more room.
      const sides: Spot[] = h.s === 0 ? [{ s: 1, d: 0 }, { s: -1, d: 0 }] : [{ s: 0, d: 1 }, { s: 0, d: -1 }];
      let pick: Spot | null = null;
      let room = -1;
      for (const sd of sides) {
        const p: Spot = { s: cm(cur.s + sd.s * QUEUE_PITCH), d: cm(cur.d + sd.d * QUEUE_PITCH) };
        if (!ok(p)) continue;
        const e = edgeDistance(d, p.s, p.d, sd.s, sd.d);
        if (e > room) {
          room = e;
          pick = sd;
        }
      }
      if (pick === null) break;
      turns++;
      h = pick;
    }
    return { pts, dirs, turns };
  };
  // The line, standing as a row of 0.3 m blocks, leaves the till's place reached from the arrival: a line that would shut it off is cut short, and one under four places is not a line.
  const cut = (l: { pts: Spot[]; dirs: Spot[]; turns: number }): { pts: Spot[]; dirs: Spot[]; turns: number } | null => {
    for (let n = l.pts.length; n >= QUEUE_MIN; n--) {
      const blocks: Block[] = l.pts.slice(0, n).map((p) => ({ s: p.s, d: p.d, ax: 1, ad: 0, ha: 0.3, hb: 0.3, y0: 0, y1: 1.8 }));
      if (reachOf({ ...d, blocks: [...d.blocks, ...blocks] })(site.spot.s, site.spot.d)) return { pts: l.pts.slice(0, n), dirs: l.dirs.slice(0, n), turns: l.turns };
    }
    return null;
  };
  let line: { pts: Spot[]; dirs: Spot[]; turns: number } = { pts: [], dirs: [], turns: 0 };
  let lineScore = -1;
  for (const h of AXES) {
    const l = cut(lineFrom(h));
    if (l === null) continue;
    const last = l.pts[l.pts.length - 1] as Spot;
    // The most places first, then straight, then the line's end the further from the door.
    const score = l.pts.length * 1000 - l.turns * 100 + dist(last, arr);
    if (score > lineScore) {
      lineScore = score;
      line = l;
    }
  }
  for (let i = 0; i < line.pts.length; i++) {
    const p = line.pts[i] as Spot;
    const h = line.dirs[i] as Spot;
    out.push({ name: `queue${i + 1}`, s: p.s, d: p.d, y: 0, face: { s: -h.s === 0 ? 0 : -h.s, d: -h.d === 0 ? 0 : -h.d }, kind: "queue" });
  }
  const queued = (p: Spot, within: number): boolean => line.pts.some((q) => dist(p, q) < within);

  // ---- the places to stand before the stock.
  type Cand = { readonly s: number; readonly d: number; readonly face: Spot; readonly kind: "stop" | "chiller" | "produce" | "notice" | "coffee" | "corner" };
  const stand = (kind: Cand["kind"], it: Item): Cand | null => {
    const foot = footOf(it.kind, it.p);
    if (foot === null) return null;
    const far = foot.ha + STAND;
    return { s: cm(it.s + it.face.s * far), d: cm(it.d + it.face.d * far), face: { s: it.face.s === 0 ? 0 : -it.face.s, d: it.face.d === 0 ? 0 : -it.face.d }, kind };
  };
  const accept = (c: Cand | null): c is Cand => {
    if (c === null) return false;
    if (!fits(c.s, c.d, R) || dist(c, arr) < 1.0 || queued(c, 0.8)) return false;
    const e = edgeDistance(d, c.s, c.d, c.face.s, c.face.d);
    return e >= 0.55 && e <= 0.7;
  };
  const items = d.items;
  const perimeter: Cand[] = [];
  const first = (kind: string): Item | undefined => items.find((i) => i.kind === kind);
  for (const it of items) if (it.kind === "produce_bin") perimeter.push(stand("produce", it) as Cand);
  const coffee = first("coffee_table");
  if (coffee !== undefined) perimeter.push(stand("coffee", coffee) as Cand);
  let notice: Cand | null = null;
  if (site.board !== undefined) {
    // Before the board itself, or, where the door's strip of low things (firewood, an ice chest, a table, a rack) stands under it, before whatever of them is in the way.
    const depths: number[] = [cm(FRONT_WALL + STAND)];
    for (const it of items) {
      const foot = footOf(it.kind, it.p);
      if (foot !== null && it.d < 1.3 && it.d > FRONT_WALL + 0.1 && it.kind !== "produce_bin") depths.push(cm(it.d + foot.ha + STAND));
    }
    for (let k = 0; k < 11 && notice === null; k++) {
      const off = k === 0 ? 0 : (k % 2 === 1 ? 1 : -1) * 0.3 * floor((k + 1) / 2);
      for (const t of depths) {
        const c: Cand = { s: cm((site.board as number) + off), d: t, face: { s: 0, d: -1 }, kind: "notice" };
        if (accept(c) && !perimeter.some((o) => dist(o, c) < 0.8)) {
          notice = c;
          break;
        }
      }
    }
  }
  if (notice !== null) perimeter.push(notice);
  const chiller = first("chiller_wall");
  if (chiller !== undefined) perimeter.push(stand("chiller", chiller) as Cand);
  for (const k of ["bait_fridge", "rod_barrel", "slicker_rack"]) {
    const it = first(k);
    if (it === undefined) continue;
    const c = stand("corner", it);
    if (accept(c)) {
      perimeter.push(c);
      break;
    }
  }
  const stops: Cand[] = [];
  for (const c of perimeter) if (c !== null && accept(c) && !stops.some((o) => dist(o, c) < 0.8)) stops.push(c);
  // The shelves: the free gondolas' places and the wall shelving's, spread (the room's stock is a few runs; no more than ten places of it are marked).
  const shelf: Cand[] = [];
  for (const sd of site.stands) shelf.push({ s: sd.s, d: sd.d, face: sd.face, kind: "stop" });
  for (const it of items) if (it.kind === "grocery_shelf" && it.p[1] === 1) shelf.push(stand("stop", it) as Cand);
  const good: Cand[] = [];
  for (const c of shelf) if (accept(c) && !stops.some((o) => dist(o, c) < 1.0) && !good.some((o) => dist(o, c) < 1.0)) good.push(c);
  const SHELF_MAX = 10;
  if (good.length <= SHELF_MAX) stops.push(...good);
  else for (let k = 0; k < SHELF_MAX; k++) stops.push(good[floor((k * good.length) / SHELF_MAX)] as Cand);
  const counts: Record<string, number> = {};
  for (const c of stops) {
    counts[c.kind] = (counts[c.kind] ?? 0) + 1;
    out.push({ name: `stop:${c.kind}:${counts[c.kind]}`, s: c.s, d: c.d, y: 0, face: c.face, kind: c.kind });
  }

  // ---- the places to step aside to: free floor a little off the way from the door to the till, apart from each other and from the line.
  const asides: Spot[] = [];
  const toward = (p: Spot): number => {
    // The distance from the segment door to till.
    const vs = site.spot.s - arr.s;
    const vd = site.spot.d - arr.d;
    const len2 = vs * vs + vd * vd;
    const u = len2 === 0 ? 0 : max(0, min(1, ((p.s - arr.s) * vs + (p.d - arr.d) * vd) / len2));
    return dist(p, { s: arr.s + vs * u, d: arr.d + vd * u });
  };
  const grid: Spot[] = [];
  for (let s = 0.75; s < d.width - 0.5; s += CELL) for (let t = FRONT_WALL + 0.75; t < d.depth - 0.5; t += CELL) grid.push({ s: cm(s), d: cm(t) });
  for (const band of [[0.9, 2.2], [0.6, 3.2], [0, 99]] as const) {
    while (asides.length < 4) {
      let best: Spot | null = null;
      let bestGap = -1;
      for (const p of grid) {
        const off = toward(p);
        if (off < band[0] || off > band[1] || dist(p, arr) < 1.2 || queued(p, 1.0) || dist(p, site.spot) < 1.0 || !fits(p.s, p.d, 0.5)) continue;
        let gap = 4;
        for (const o of asides) gap = min(gap, dist(p, o));
        for (const o of stops) gap = min(gap, dist(p, o));
        if (gap > bestGap) {
          bestGap = gap;
          best = p;
        }
      }
      if (best === null || bestGap < 0.9) break;
      asides.push(best);
    }
    if (asides.length >= 4) break;
  }
  for (let i = 0; i < asides.length; i++) {
    const p = asides[i] as Spot;
    // Looking at the way they stepped from.
    const ts = arr.s - p.s;
    const td = arr.d - p.d;
    out.push({ name: `aside:${i + 1}`, s: p.s, d: p.d, y: 0, face: abs(ts) > abs(td) ? { s: ts > 0 ? 1 : -1, d: 0 } : { s: 0, d: td > 0 ? 1 : -1 }, kind: "aside" });
  }

  // ---- the rounds-staff's posts: beside the till on the customers' side, the door's sweep, and some of the shelf faces.
  const posts: { s: number; d: number; face: Spot }[] = [];
  const along: Spot = { s: abs(site.counterFace.s) > 0 ? 0 : 1, d: abs(site.counterFace.s) > 0 ? 1 : 0 };
  for (const sign of [1, -1]) {
    const p: Spot = { s: cm(site.spot.s + along.s * sign * 1.0), d: cm(site.spot.d + along.d * sign * 1.0) };
    if (fits(p.s, p.d, R) && !queued(p, 0.7) && posts.length === 0) posts.push({ s: p.s, d: p.d, face: site.counterFace });
  }
  const till = posts.length > 0 ? posts[0] : undefined;
  const sweep: { s: number; d: number; face: Spot }[] = [];
  for (const off of [1.5, -1.5, 2.0, -2.0]) {
    const p: Spot = { s: cm(arr.s + off), d: cm(arr.d + 0.6) };
    if (fits(p.s, p.d, R) && !queued(p, 0.7) && dist(p, arr) >= 1.2) {
      sweep.push({ s: p.s, d: p.d, face: { s: 0, d: 1 } });
      break;
    }
  }
  const names: Mark[] = [];
  if (till !== undefined) names.push({ name: "staffpost:till", s: till.s, d: till.d, y: 0, face: till.face, kind: "stop" });
  if (sweep[0] !== undefined) names.push({ name: "staffpost:door", s: sweep[0].s, d: sweep[0].d, y: 0, face: sweep[0].face, kind: "stop" });
  const shelves = stops.filter((c) => c.kind === "stop");
  for (let k = 0; k < 4 && shelves.length > 0 && names.length < 6; k++) {
    const c = shelves[floor((k * shelves.length) / 4)] as Cand;
    if (names.some((m) => dist(m, c) < 0.5)) continue;
    names.push({ name: `staffpost:${k + 1}`, s: c.s, d: c.d, y: 0, face: c.face, kind: "stop" });
  }
  out.push(...names);
  return out;
}
