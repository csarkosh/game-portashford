// The room's floor as a grid of walkable cells, made once when a player first enters it, and every walk the room's people take read from it. Screen side (not the simulation).
//
// The grid is 0.25 m cells over the room's floor. A cell is walkable where a hull stands there with `NAV_CLEAR` to spare (the hull's own fit, `fitsDesign`, and `NAV_CLEAR` of margin: a margin of one cell, 0.25 m, leaves a 1.4 m aisle a band 0.1 m wide that a 0.25 m grid misses, so the aisles fall apart), so
// that a route keeps off the furniture by the width of a body and does not brush it. Every node (a mark of the design, and the door) has one breadth-first search done at the build, eight
// ways with no corner cut, storing its parents; a route is read off a node's parents, pulled straight where the straight line keeps the margin, and cached by the pair of nodes.
// No search runs in a frame, so what a walk is does not depend on the frame rate: it is a function of the room.
import { fitsDesign } from "../../../sim/inside/designWalk.js";
import { FRONT_WALL } from "../../../sim/inside/design.js";
import { arriveIn, fromRoom, inRoom } from "../../../sim/inside/roomFrame.js";
import type { InsideRoom } from "../../../sim/inside/rooms.js";
import { HULL_RADIUS } from "../../../sim/town/hull.js";

export const NAV_CELL = 0.25;
/** The margin a route keeps from the furniture over the hull's own radius (0.5 m from the furniture in all: the middle 0.4 m of a 1.4 m aisle). */
export const NAV_CLEAR = 0.1;
/** A hull fits a place to this slack, as the walking's own check does (`fitsInRoom`). */
const FIT = 0.001;
/** How far a node whose own cell is not walkable looks for the cell it walks in by (cells), and how far along a route's ends a plain hull's fit is all that is asked (m). */
const ANCHOR_RINGS = 6;
const END_LOOSE = 1.0;
const SAMPLE = 0.1;

export type NavNode = { name: string; kind: string; x: number; z: number; fx: number; fz: number; id: number };
export type Route = { pts: Float32Array; len: number };

export type Nav = {
  readonly room: InsideRoom;
  /** Whether a hull fits at a world place. */
  free(x: number, z: number): boolean;
  nodeAt(name: string): NavNode | undefined;
  readonly nodes: readonly NavNode[];
  /** What the nav is made of (the routes made so far included): see `NavData`. */
  data(): NavData;
  /** The way from a node to another, or null if there is none. The same object for the same pair. */
  route(a: NavNode, b: NavNode): Route | null;
  /** Whether a hull fits all along the segment (sampled every 10 cm). */
  clearAlong(x0: number, z0: number, x1: number, z1: number): boolean;
  /**
   * A way from a place that is not a node to a node, round some bodies standing in the way (`avoid`: x, z, radius triples, flat): the cells within a radius of a body are shut, except those no nearer the body
   * than the start already is (so a body already close can leave). Searched on the grid, pulled straight where the margin and the bodies' circles allow; null if there is none. Not cached: for a rare, local detour.
   */
  detour(x0: number, z0: number, to: NavNode, avoid: readonly number[]): Route | null;
};

/**
 * What a nav is made of that depends on the room's design alone: the walkable grid, the cell each node walks in by, the search from each node, and every route between two nodes (null where there is none). Plain typed
 * arrays: a worker makes it (`insideBuild.ts`) and the page takes it, so entering a room builds none of it.
 */
export type NavData = {
  readonly ok: Uint8Array;
  readonly anchors: Int32Array;
  readonly parents: readonly (Int32Array | null)[];
  readonly routes: readonly { readonly a: number; readonly b: number; readonly pts: Float32Array | null; readonly len: number }[];
};

const NAVS = new WeakMap<InsideRoom, Nav>();
/** The data a worker made, for rooms not yet entered: at most `PRIMED_KEEP` of them, the oldest let go first. */
const PRIMED = new Map<InsideRoom, NavData>();
const PRIMED_KEEP = 3;

/** Keeps a nav's data made elsewhere for the room's first `navOf`. */
export function primeNav(room: InsideRoom, data: NavData): void {
  if (NAVS.has(room)) return;
  PRIMED.delete(room);
  PRIMED.set(room, data);
  while (PRIMED.size > PRIMED_KEEP) PRIMED.delete(PRIMED.keys().next().value as InsideRoom);
}

/** Whether the room's nav is made, or its data is at hand: entering it then builds nothing. */
export const navReady = (room: InsideRoom): boolean => NAVS.has(room) || PRIMED.has(room);

/** The room's nav, built on the first call (from the data primed for it, if there is any). */
export function navOf(room: InsideRoom): Nav {
  let nav = NAVS.get(room);
  if (nav === undefined) {
    const pre = PRIMED.get(room);
    PRIMED.delete(room);
    nav = build(room, pre);
    NAVS.set(room, nav);
  }
  return nav;
}

/** The room's nav data, made whole (every route too), without keeping the nav: a worker's work. */
export function navDataOf(room: InsideRoom): NavData {
  const nav = build(room, undefined);
  for (const a of nav.nodes) for (const b of nav.nodes) nav.route(a, b);
  return nav.data();
}

function build(room: InsideRoom, pre: NavData | undefined): Nav {
  const design = room.design;
  const W = design.width;
  const nx = Math.max(1, Math.ceil(W / NAV_CELL));
  const nz = Math.max(1, Math.ceil((design.depth - FRONT_WALL) / NAV_CELL));
  const hull = HULL_RADIUS;
  const margin = HULL_RADIUS + NAV_CLEAR;
  const fit = (s: number, d: number): boolean => fitsDesign(design, s, d, 0, hull, FIT);
  const fitMargin = (s: number, d: number): boolean => fitsDesign(design, s, d, 0, margin, FIT);
  const cs = (i: number): number => (i + 0.5) * NAV_CELL;
  const cd = (j: number): number => FRONT_WALL + (j + 0.5) * NAV_CELL;

  const ok = pre !== undefined ? pre.ok : new Uint8Array(nx * nz);
  if (pre === undefined) for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) ok[j * nx + i] = fitMargin(cs(i), cd(j)) ? 1 : 0;

  const toWorld = (s: number, d: number): { x: number; z: number } => fromRoom(room, room.s0 + s, d);
  const frame = (x: number, z: number): { s: number; d: number } => {
    const at = inRoom(room, x, z);
    return { s: at.s - room.s0, d: at.d };
  };
  const faceWorld = (fs: number, fd: number): { fx: number; fz: number } => ({ fx: room.tx * fs - room.nx * fd, fz: room.tz * fs - room.nz * fd });

  // ---- the nodes: the design's marks and the door.
  const nodes: NavNode[] = [];
  const at: { s: number; d: number }[] = [];
  const marks = design.marks ?? [];
  for (let i = 0; i < marks.length; i++) {
    const m = marks[i] as NonNullable<typeof design.marks>[number];
    const w = toWorld(m.s, m.d);
    const f = faceWorld(m.face?.s ?? 0, m.face?.d ?? 1);
    nodes.push({ name: m.name, kind: m.kind ?? "mark", x: w.x, z: w.z, fx: f.fx, fz: f.fz, id: nodes.length });
    at.push({ s: m.s, d: m.d });
  }
  const arrive = arriveIn(room);
  const door = frame(arrive.x, arrive.z);
  const df = faceWorld(0, 1);
  nodes.push({ name: "door", kind: "door", x: arrive.x, z: arrive.z, fx: df.fx, fz: df.fz, id: nodes.length });
  at.push(door);

  /** Whether a hull fits along a segment of the room's frame: with the margin everywhere but within `END_LOOSE` of the ends, where the hull's own fit is all that is asked. */
  const segmentOk = (s0: number, d0: number, s1: number, d1: number, looseStart: boolean, looseEnd: boolean): boolean => {
    const len = Math.hypot(s1 - s0, d1 - d0);
    const n = Math.max(1, Math.ceil(len / SAMPLE));
    for (let k = 0; k <= n; k++) {
      const t = k / n;
      const s = s0 + (s1 - s0) * t;
      const d = d0 + (d1 - d0) * t;
      const loose = (looseStart && t * len <= END_LOOSE) || (looseEnd && (1 - t) * len <= END_LOOSE);
      if (!(loose ? fit(s, d) : fitMargin(s, d))) return false;
    }
    return true;
  };

  // ---- the cell each node walks in by: its own, or the nearest walkable one a hull reaches in a straight line.
  const anchors: number[] = pre !== undefined ? Array.from(pre.anchors) : [];
  for (const p of pre !== undefined ? [] : at) {
    const ci = Math.min(nx - 1, Math.max(0, Math.floor(p.s / NAV_CELL)));
    const cj = Math.min(nz - 1, Math.max(0, Math.floor((p.d - FRONT_WALL) / NAV_CELL)));
    let best = -1;
    let bestSq = Infinity;
    for (let j = Math.max(0, cj - ANCHOR_RINGS); j <= Math.min(nz - 1, cj + ANCHOR_RINGS); j++) {
      for (let i = Math.max(0, ci - ANCHOR_RINGS); i <= Math.min(nx - 1, ci + ANCHOR_RINGS); i++) {
        if (ok[j * nx + i] !== 1) continue;
        const sq = (cs(i) - p.s) * (cs(i) - p.s) + (cd(j) - p.d) * (cd(j) - p.d);
        if (sq >= bestSq) continue;
        if (!segmentOk(p.s, p.d, cs(i), cd(j), true, false)) continue;
        bestSq = sq;
        best = j * nx + i;
      }
    }
    anchors.push(best);
  }

  // ---- one breadth-first search from each node's anchor: eight ways, a diagonal only where both of its sides are walkable.
  const parents: (Int32Array | null)[] = pre !== undefined ? [...pre.parents] : [];
  const DI = [1, -1, 0, 0, 1, 1, -1, -1];
  const DJ = [0, 0, 1, -1, 1, -1, 1, -1];
  const queue = new Int32Array(nx * nz);
  for (let n = 0; n < (pre !== undefined ? 0 : nodes.length); n++) {
    const root = anchors[n] as number;
    if (root < 0) {
      parents.push(null);
      continue;
    }
    const par = new Int32Array(nx * nz).fill(-2);
    par[root] = -1;
    let head = 0;
    let tail = 0;
    queue[tail++] = root;
    while (head < tail) {
      const c = queue[head++] as number;
      const ci = c % nx;
      const cj = (c - ci) / nx;
      for (let k = 0; k < 8; k++) {
        const ni = ci + (DI[k] as number);
        const nj = cj + (DJ[k] as number);
        if (ni < 0 || nj < 0 || ni >= nx || nj >= nz) continue;
        const nc = nj * nx + ni;
        if (ok[nc] !== 1 || par[nc] !== -2) continue;
        if (k >= 4 && (ok[cj * nx + ni] !== 1 || ok[nj * nx + ci] !== 1)) continue;
        par[nc] = c;
        queue[tail++] = nc;
      }
    }
    parents.push(par);
  }

  const routes = new Map<number, Route | null>();
  if (pre !== undefined) for (const r of pre.routes) routes.set(r.a * 4096 + r.b, r.pts === null ? null : { pts: r.pts, len: r.len });
  const route = (a: NavNode, b: NavNode): Route | null => {
    const key = a.id * 4096 + b.id;
    const kept = routes.get(key);
    if (kept !== undefined) return kept;
    const made = make(a, b);
    routes.set(key, made);
    return made;
  };

  const make = (a: NavNode, b: NavNode): Route | null => {
    const pa = at[a.id] as { s: number; d: number };
    const pb = at[b.id] as { s: number; d: number };
    if (a === b) return { pts: new Float32Array([a.x, a.z, b.x, b.z]), len: 0 };
    const par = parents[a.id];
    const start = anchors[b.id] as number;
    if (par === null || par === undefined || start < 0 || par[start] === -2) return null;
    // The cells from b's anchor back to a's, turned around to run from a.
    const cells: number[] = [];
    for (let c = start; c >= 0; c = par[c] as number) cells.push(c);
    cells.reverse();
    const ps: number[] = [pa.s, pa.d];
    for (const c of cells) ps.push(cs(c % nx), cd(Math.floor(c / nx)));
    ps.push(pb.s, pb.d);
    const count = ps.length / 2;
    // Pulled straight: from each point the furthest one that the margin lets a straight line reach.
    const kept: number[] = [0];
    let i = 0;
    while (i < count - 1) {
      let j = count - 1;
      while (j > i + 1 && !segmentOk(ps[2 * i] as number, ps[2 * i + 1] as number, ps[2 * j] as number, ps[2 * j + 1] as number, i === 0, j === count - 1)) j--;
      kept.push(j);
      i = j;
    }
    const pts = new Float32Array(kept.length * 2);
    let len = 0;
    for (let k = 0; k < kept.length; k++) {
      const p = kept[k] as number;
      const w = k === 0 ? { x: a.x, z: a.z } : k === kept.length - 1 ? { x: b.x, z: b.z } : toWorld(ps[2 * p] as number, ps[2 * p + 1] as number);
      pts[2 * k] = w.x;
      pts[2 * k + 1] = w.z;
      if (k > 0) len += Math.hypot(w.x - (pts[2 * k - 2] as number), w.z - (pts[2 * k - 1] as number));
    }
    return { pts, len };
  };

  const detour = (x0: number, z0: number, to: NavNode, avoid: readonly number[]): Route | null => {
    const goal = anchors[to.id] as number;
    if (goal < 0) return null;
    const st = frame(x0, z0);
    const av: number[] = [];
    for (let k = 0; k < avoid.length; k += 3) {
      const f = frame(avoid[k] as number, avoid[k + 1] as number);
      av.push(f.s, f.d, avoid[k + 2] as number, Math.min(avoid[k + 2] as number, Math.hypot(f.s - st.s, f.d - st.d) - 0.02));
    }
    /** Whether a place is clear of the bodies: no nearer one than its radius, or than the start was. */
    const clearOf = (s: number, d: number): boolean => {
      for (let k = 0; k < av.length; k += 4) if (Math.hypot(s - (av[k] as number), d - (av[k + 1] as number)) < (av[k + 3] as number)) return false;
      return true;
    };
    const ci = Math.min(nx - 1, Math.max(0, Math.floor(st.s / NAV_CELL)));
    const cj = Math.min(nz - 1, Math.max(0, Math.floor((st.d - FRONT_WALL) / NAV_CELL)));
    const root = cj * nx + ci;
    const par = new Int32Array(nx * nz).fill(-2);
    par[root] = -1;
    const q = new Int32Array(nx * nz);
    let head = 0;
    let tail = 0;
    q[tail++] = root;
    while (head < tail && par[goal] === -2) {
      const c = q[head++] as number;
      const i0 = c % nx;
      const j0 = (c - i0) / nx;
      for (let k = 0; k < 8; k++) {
        const ni = i0 + (DI[k] as number);
        const nj = j0 + (DJ[k] as number);
        if (ni < 0 || nj < 0 || ni >= nx || nj >= nz) continue;
        const nc = nj * nx + ni;
        if (ok[nc] !== 1 || par[nc] !== -2 || !clearOf(cs(ni), cd(nj))) continue;
        if (k >= 4 && (ok[j0 * nx + ni] !== 1 || ok[nj * nx + i0] !== 1)) continue;
        par[nc] = c;
        q[tail++] = nc;
      }
    }
    if (par[goal] === -2) return null;
    const cells: number[] = [];
    for (let c = goal; c >= 0; c = par[c] as number) cells.push(c);
    cells.reverse();
    const goalAt = at[to.id] as { s: number; d: number };
    const ps: number[] = [st.s, st.d];
    for (const c of cells) ps.push(cs(c % nx), cd(Math.floor(c / nx)));
    ps.push(goalAt.s, goalAt.d);
    const count = ps.length / 2;
    const segClear = (i: number, j: number): boolean => {
      const s0 = ps[2 * i] as number;
      const d0 = ps[2 * i + 1] as number;
      const s1 = ps[2 * j] as number;
      const d1 = ps[2 * j + 1] as number;
      const len = Math.hypot(s1 - s0, d1 - d0);
      const n = Math.max(1, Math.ceil(len / SAMPLE));
      for (let k = 0; k <= n; k++) {
        const t = k / n;
        const s = s0 + (s1 - s0) * t;
        const d = d0 + (d1 - d0) * t;
        const loose = (i === 0 && t * len <= END_LOOSE) || (j === count - 1 && (1 - t) * len <= END_LOOSE);
        if (!(loose ? fit(s, d) : fitMargin(s, d)) || !clearOf(s, d)) return false;
      }
      return true;
    };
    const kept: number[] = [0];
    let i = 0;
    while (i < count - 1) {
      let j = count - 1;
      while (j > i + 1 && !segClear(i, j)) j--;
      kept.push(j);
      i = j;
    }
    const pts = new Float32Array(kept.length * 2);
    let len = 0;
    for (let k = 0; k < kept.length; k++) {
      const p = kept[k] as number;
      const w = k === 0 ? { x: x0, z: z0 } : k === kept.length - 1 ? { x: to.x, z: to.z } : toWorld(ps[2 * p] as number, ps[2 * p + 1] as number);
      pts[2 * k] = w.x;
      pts[2 * k + 1] = w.z;
      if (k > 0) len += Math.hypot(w.x - (pts[2 * k - 2] as number), w.z - (pts[2 * k - 1] as number));
    }
    return { pts, len };
  };

  const byName = new Map<string, NavNode>();
  for (const n of nodes) byName.set(n.name, n);

  const data = (): NavData => {
    const out: { a: number; b: number; pts: Float32Array | null; len: number }[] = [];
    for (const [key, r] of routes) out.push({ a: Math.floor(key / 4096), b: key % 4096, pts: r === null ? null : r.pts, len: r === null ? 0 : r.len });
    return { ok, anchors: Int32Array.from(anchors), parents, routes: out };
  };

  return {
    room,
    nodes,
    data,
    free: (x, z) => {
      const p = frame(x, z);
      return fit(p.s, p.d);
    },
    nodeAt: (name) => byName.get(name),
    route,
    detour,
    clearAlong: (x0, z0, x1, z1) => {
      const p = frame(x0, z0);
      const q = frame(x1, z1);
      return segmentOk0(fit, p.s, p.d, q.s, q.d);
    },
  };
}

/** Whether `fits` holds all along a segment, sampled every 10 cm. */
function segmentOk0(fits: (s: number, d: number) => boolean, s0: number, d0: number, s1: number, d1: number): boolean {
  const len = Math.hypot(s1 - s0, d1 - d0);
  const n = Math.max(1, Math.ceil(len / SAMPLE));
  for (let k = 0; k <= n; k++) {
    const t = k / n;
    if (!fits(s0 + (s1 - s0) * t, d0 + (d1 - d0) * t)) return false;
  }
  return true;
}
