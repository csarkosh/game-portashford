/**
 * The Ascent's night as data: from a small street net and a seed, a lit crossroads near the dock, three
 * lanterns in three parts of town, the ways out and back, the road home, search grounds, eye-trial slots and
 * dread gaps. Pure: the same net and seed give the same night on every machine. Metres, plain numbers.
 */
import { hashSeed, next, pick, range, shuffled, type Rng } from "../town/rng";
import { NIGHT_GEN } from "./version";
import { adjacency, edgeLen, polyLen, route, shortest, type Paths } from "./net";
import type { Dread, Kind, Lantern, Leg, LegId, Night, NightInput, Slot } from "./types";

export const NIGHT = Object.freeze({
  crossNear: 60, crossFar: 320, crossTries: 24, lanternNear: 60, lanternFar: 150, lanternStep: 12, placeEnd: 2, apart: 60, shareMost: 0.4, lampWeight: 4,
  backPenalty: 3, loopShare: 0.5,
  groundMin: 40, groundMax: 70, groundLeast: 25, lightClear: 15, slotEvery: 40, slotEdge: 15, dreadMin: 25, dreadMax: 60,
});

/** The five streams: each its own constant, kept here (the town's stage table is the town's). */
const STREAM = { cross: 0x6e637273, lantern: 0x6c616e74, ground: 0x67726e64, slot: 0x736c6f74, dread: 0x64726561 } as const;
const stream = (seed: number, tag: number): Rng => ({ state: hashSeed(seed, tag) });

const KINDS: readonly Kind[] = ["watch", "duck", "crawl", "search", "crowd", "wave", "follow", "shadow", "tower", "cross"];
/** The kinds allowed with n lanterns lit, in their own (fixed) order. */
const ALLOWED: readonly (readonly Kind[])[] = [
  ["watch", "duck", "wave"],
  ["watch", "duck", "wave", "search", "follow", "shadow"],
  ["watch", "duck", "wave", "search", "follow", "shadow", "crawl", "crowd", "tower"],
  KINDS,
];
const DREAD: readonly Dread["kind"][] = ["dark", "row", "glimpse"];
const MAX_DRAWS = 64;


type Seg = { edge: number; len: number };
type Trail = { pts: number[]; segs: Seg[] };

/** The point on an edge `t` of the way from its `a` end. */
function onEdge(input: NightInput, e: number, t: number): { x: number; z: number } {
  const ed = input.edges[e]!;
  const a = input.nodes[ed.a]!;
  const b = input.nodes[ed.b]!;
  return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t };
}

/** Drop points that repeat the one before them. */
function dedupe(pts: readonly number[]): number[] {
  const out: number[] = [];
  for (let i = 0; i < pts.length; i += 2) {
    const n = out.length;
    if (n >= 2 && Math.abs(out[n - 2]! - pts[i]!) < 0.005 && Math.abs(out[n - 1]! - pts[i + 1]!) < 0.005) continue;
    out.push(pts[i]!, pts[i + 1]!);
  }
  return out;
}

const dist2 = (ax: number, az: number, bx: number, bz: number): number => Math.sqrt((ax - bx) * (ax - bx) + (az - bz) * (az - bz));

/** The way along nodes, with its edge lengths: a trail. */
function trailOf(input: NightInput, nodeList: readonly number[], edgeList: readonly number[]): Trail {
  const pts: number[] = [];
  for (const n of nodeList) pts.push(input.nodes[n]!.x, input.nodes[n]!.z);
  const segs: Seg[] = edgeList.map((e) => ({ edge: e, len: edgeLen(input.nodes, input.edges, e) }));
  return { pts, segs };
}

/** How many of `n` crossroads candidates are kept: the first half, but at least six (all if fewer). */
export function keep(n: number): number {
  return Math.min(n, Math.max(6, Math.floor(n / 2)));
}

type Cand = { node: number; total: number; away: boolean[]; dockNodes: number[]; homeNodes: number[]; dockPts: number[]; homePts: number[] };

/** The squared distance from a point to the nearest segment of a polyline (x,z pairs). */
function nearSq(pts: readonly number[], x: number, z: number): number {
  let best = Infinity;
  for (let i = 0; i + 3 < pts.length; i += 2) {
    const ax = pts[i]!, az = pts[i + 1]!;
    const dx = pts[i + 2]! - ax, dz = pts[i + 3]! - az;
    const l2 = dx * dx + dz * dz;
    const t = l2 > 0 ? Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / l2)) : 0;
    const ex = ax + dx * t - x, ez = az + dz * t - z;
    const d = ex * ex + ez * ez;
    if (d < best) best = d;
  }
  return best;
}

/** Every junction 60 to 320 m from the dock with a road home clear of the dock way, shortest trip first. The dock way never walks an edge the lead walked, nor the road home one the tail walked. */
function candidates(input: NightInput, adj: readonly (readonly number[])[]): Cand[] {
  const { nodes, edges } = input;
  const leadLen = polyLen(input.dock.lead);
  const leadEdge: boolean[] = edges.map(() => false);
  for (const e of input.dock.edges) leadEdge[e] = true;
  const fromDock = shortest(nodes, edges, adj, input.dock.node, (e, len) => (leadEdge[e] ? -1 : len));
  const cands: Cand[] = [];
  for (let c = 0; c < nodes.length; c++) {
    if (adj[c]!.length < 3 || c === input.home.node) continue;
    const d = leadLen + fromDock.dist[c]!;
    if (!(d >= NIGHT.crossNear && d <= NIGHT.crossFar)) continue;
    const dr = route(fromDock, c);
    const noHome: boolean[] = edges.map(() => false);
    for (const e of dr.edges) noHome[e] = true;
    for (const e of input.dock.edges) noHome[e] = true;
    for (const e of input.home.edges) noHome[e] = true;
    const toHome = shortest(nodes, edges, adj, input.home.node, (e, len) => (noHome[e] ? -1 : len));
    if (toHome.dist[c] === Infinity) continue;
    const hr = route(toHome, c); // home.node .. c
    const away: boolean[] = noHome.slice();
    for (const e of hr.edges) away[e] = true;
    for (const e of input.home.edges) away[e] = true;
    const dockNodes = dr.nodes;
    const homeNodes = hr.nodes.slice().reverse();
    const dockPts: number[] = [...input.dock.lead];
    for (const n of dockNodes) dockPts.push(nodes[n]!.x, nodes[n]!.z);
    const homePts: number[] = [];
    for (const n of homeNodes) homePts.push(nodes[n]!.x, nodes[n]!.z);
    homePts.push(...input.home.tail);
    cands.push({ node: c, total: d + toHome.dist[c]!, away, dockNodes, homeNodes, dockPts, homePts });
  }
  cands.sort((x, y) => (x.total !== y.total ? x.total - y.total : x.node - y.node));
  return cands;
}

/** A stretch of an edge, as fractions of its length from its `a` end. */
type Stretch = { e: number; lo: number; hi: number };
/** A spot a lantern may stand: a point on an edge, under a street lamp (lamp >= 0) or placed. */
type Place = { edge: number; t: number; lamp: number; x: number; z: number; dist: number; arm: number; reach: number; st: Stretch[] };

/** The places a lantern may stand, for a crossroads, in the order the draw sees them. */
function placesFor(input: NightInput, adj: readonly (readonly number[])[], c: Cand): { places: Place[]; paths: Paths; lens: number[] } {
  const { nodes, edges, lamps } = input;
  const away = c.away;
  const paths = shortest(nodes, edges, adj, c.node, (e, len) => (away[e] ? -1 : len));
  const lens = edges.map((_e, i) => edgeLen(nodes, edges, i));
  const chainEdges: (number[] | null)[] = nodes.map(() => null);
  const places: Place[] = [];
  const consider = (e: number, t: number, lamp: number, x: number, z: number): void => {
    const ed = edges[e]!;
    const da = paths.dist[ed.a]! + t * lens[e]!;
    const db = paths.dist[ed.b]! + (1 - t) * lens[e]!;
    const viaA = da <= db;
    const d = viaA ? da : db;
    if (!(d >= NIGHT.lanternNear && d <= NIGHT.lanternFar)) return;
    // A lantern keeps `lightClear` off the dock way and the road home, as the proof's shape check holds.
    const clear = NIGHT.lightClear * NIGHT.lightClear;
    if (nearSq(c.dockPts, x, z) < clear || nearSq(c.homePts, x, z) < clear) return;
    const reach = viaA ? ed.a : ed.b;
    if (chainEdges[reach] === null) chainEdges[reach] = route(paths, reach).edges;
    const st: Stretch[] = chainEdges[reach]!.map((k) => ({ e: k, lo: 0, hi: 1 }));
    st.push(viaA ? { e, lo: 0, hi: t } : { e, lo: t, hi: 1 });
    places.push({ edge: e, t, lamp, x, z, dist: d, arm: reach === c.node ? e : paths.arm[reach]!, reach, st });
  };
  for (let i = 0; i < lamps.length; i++) {
    const l = lamps[i]!;
    if (away[l.edge]) continue;
    // A lamp at a junction (or within `placeEnd` of one) is not a place to stand.
    if (l.t * lens[l.edge]! < NIGHT.placeEnd || (1 - l.t) * lens[l.edge]! < NIGHT.placeEnd) continue;
    const p = onEdge(input, l.edge, l.t);
    consider(l.edge, l.t, i, p.x, p.z);
  }
  for (let e = 0; e < edges.length; e++) {
    if (away[e]) continue;
    const steps = Math.max(2, Math.floor(lens[e]! / NIGHT.lanternStep));
    for (let s = 1; s < steps; s++) {
      const p = onEdge(input, e, s / steps);
      consider(e, s / steps, -1, p.x, p.z);
    }
  }
  return { places, paths, lens };
}

/** The part of its way two places share, edge by edge, in metres. */
function sharedLen(a: Place, b: Place, lens: readonly number[]): number {
  let sum = 0;
  for (const sa of a.st) {
    for (const sb of b.st) {
      if (sa.e !== sb.e) continue;
      const ov = Math.min(sa.hi, sb.hi) - Math.max(sa.lo, sb.lo);
      if (ov > 0) sum += ov * lens[sa.e]!;
    }
  }
  return sum;
}

/** Three lanterns for one crossroads, from a stream of their own (seed and node), or none. */
function pickAt(input: NightInput, adj: readonly (readonly number[])[], seed: number, c: Cand): { picked: Place[]; paths: Paths } | null {
  const { places, paths, lens } = placesFor(input, adj, c);
  const fits = (a: Place, b: Place): boolean => {
    if (dist2(a.x, a.z, b.x, b.z) < NIGHT.apart) return false;
    return sharedLen(a, b, lens) <= NIGHT.shareMost * Math.min(a.dist, b.dist);
  };
  const lanternRng = stream(hashSeed(seed, STREAM.lantern), c.node);
  let chosen: Place[] = [];
  for (let draw = 0; draw < MAX_DRAWS && chosen.length < 3; ) {
    const fit: Place[] = [];
    let total = 0;
    for (const pl of places) {
      let ok = true;
      for (const q of chosen) if (q === pl || !fits(q, pl)) ok = false;
      // The third lantern may not leave all three down one street.
      if (chosen.length === 2 && chosen[0]!.arm === chosen[1]!.arm && pl.arm === chosen[0]!.arm) ok = false;
      if (!ok) continue;
      fit.push(pl);
      total += pl.lamp >= 0 ? NIGHT.lampWeight : 1;
    }
    if (fit.length === 0) {
      if (chosen.length === 0) break;
      chosen = [];
      draw++;
      continue;
    }
    let x = next(lanternRng) * total;
    let hit = fit[fit.length - 1]!;
    for (const pl of fit) {
      x -= pl.lamp >= 0 ? NIGHT.lampWeight : 1;
      if (x < 0) {
        hit = pl;
        break;
      }
    }
    draw++;
    chosen.push(hit);
  }
  return chosen.length === 3 ? { picked: chosen, paths } : null;
}

/** The three lanterns a night would have at one crossroads node, whatever else was tried first (for tests). */
export function lanternsAt(input: NightInput, seed: number, node: number): readonly { x: number; z: number; lamp: number; edge: number; t: number }[] | null {
  const adj = adjacency(input.nodes.length, input.edges);
  const c = candidates(input, adj).find((k) => k.node === node);
  if (!c) return null;
  const r = pickAt(input, adj, seed, c);
  return r ? r.picked.map((pl) => ({ x: pl.x, z: pl.z, lamp: pl.lamp, edge: pl.edge, t: pl.t })) : null;
}

/** The places a lantern may stand at one crossroads node, as the draw sees them (for tests). */
export function placesAt(input: NightInput, node: number): readonly { lamp: number; edge: number; t: number }[] | null {
  const adj = adjacency(input.nodes.length, input.edges);
  const c = candidates(input, adj).find((k) => k.node === node);
  return c ? placesFor(input, adj, c).places.map((pl) => ({ lamp: pl.lamp, edge: pl.edge, t: pl.t })) : null;
}

/** `skipDread` leaves the dread stage out (for the test that one stream does not move another). */
export function makeNight(input: NightInput, seed: number, variant: { readonly skipDread?: boolean } = {}): Night | null {
  const { nodes, edges } = input;
  const adj = adjacency(nodes.length, edges);

  // 1. Crossroads: the nearer half of the junctions, shuffled; the first that gives three lanterns.
  const cands = candidates(input, adj);
  const crossRng = stream(seed, STREAM.cross);
  const order = shuffled(crossRng, cands.slice(0, keep(cands.length)));
  let cand: Cand | null = null;
  let picked: Place[] | null = null;
  let out: Paths | null = null;
  let gone: boolean[] = [];
  for (let ti = 0; ti < order.length && ti < NIGHT.crossTries && !picked; ti++) {
    const r = pickAt(input, adj, seed, order[ti]!);
    if (r) {
      cand = order[ti]!;
      picked = r.picked;
      out = r.paths;
      gone = cand.away;
    }
  }
  if (!cand || !picked || !out) return null;
  const crossNode = cand.node;
  const cx = nodes[crossNode]!.x;
  const cz = nodes[crossNode]!.z;

  // 4. Ways.
  const outWays: Trail[] = [];
  const outEdgeSets: boolean[][] = [];
  for (const pl of picked) {
    const r = route(out, pl.reach);
    const tr = trailOf(input, r.nodes, r.edges);
    const lenTotal = edgeLen(nodes, edges, pl.edge);
    const ed = edges[pl.edge]!;
    tr.pts.push(pl.x, pl.z);
    tr.segs.push({ edge: pl.edge, len: (pl.reach === ed.a ? pl.t : 1 - pl.t) * lenTotal });
    outWays.push(tr);
    const set: boolean[] = edges.map(() => false);
    for (const sg of tr.segs) set[sg.edge] = true;
    outEdgeSets.push(set);
  }
  const backWays: Trail[] = [];
  const loops: boolean[] = [];
  for (let k = 0; k < 3; k++) {
    const set = outEdgeSets[k]!;
    const pl = picked[k]!;
    const ed = edges[pl.edge]!;
    const lenTotal = edgeLen(nodes, edges, pl.edge);
    const back = shortest(nodes, edges, adj, crossNode, (e, len) => (gone[e] ? -1 : set[e] ? len * NIGHT.backPenalty : len));
    const viaA = back.dist[ed.a]! + NIGHT.backPenalty * pl.t * lenTotal <= back.dist[ed.b]! + NIGHT.backPenalty * (1 - pl.t) * lenTotal;
    const endNode = viaA ? ed.a : ed.b;
    const r = route(back, endNode); // crossroads .. endNode
    const tr = trailOf(input, r.nodes.slice().reverse(), r.edges.slice().reverse());
    tr.pts.unshift(pl.x, pl.z);
    tr.segs.unshift({ edge: pl.edge, len: (viaA ? pl.t : 1 - pl.t) * lenTotal });
    backWays.push(tr);
    let total = 0;
    let shared = 0;
    for (const sg of tr.segs) {
      total += sg.len;
      if (set[sg.edge]) shared += sg.len;
    }
    loops.push(total > 0 && shared < NIGHT.loopShare * total);
  }

  const split = { dock: dedupe(cand.dockPts), home: dedupe(cand.homePts) };

  const lanterns: Lantern[] = picked.map((pl, k) => ({
    x: pl.x, z: pl.z, lamp: pl.lamp, edge: pl.edge, t: pl.t, arm: pl.arm, dist: pl.dist, loop: loops[k]!,
  }));
  let armCount = 0;
  for (let i = 0; i < 3; i++) {
    let first = true;
    for (let j = 0; j < i; j++) if (picked[j]!.arm === picked[i]!.arm) first = false;
    if (first) armCount++;
  }
  const arms = armCount as 2 | 3;

  // 6a. Preferences (slot stream).
  const slotRng = stream(seed, STREAM.slot);
  const prefs: Kind[][] = [];
  for (let k = 0; k < 3; k++) {
    let o = shuffled(slotRng, KINDS);
    for (let tries = 0; tries < 16; tries++) {
      let dup = false;
      for (const q of prefs) if (q.join() === o.join()) dup = true;
      if (!dup) break;
      o = shuffled(slotRng, KINDS);
    }
    prefs.push(o);
  }

  // Legs, in order.
  const ids: LegId[] = ["dock", "out0", "back0", "out1", "back1", "out2", "back2", "home"];
  const ways: number[][] = [
    split.dock, outWays[0]!.pts, backWays[0]!.pts, outWays[1]!.pts, backWays[1]!.pts, outWays[2]!.pts, backWays[2]!.pts, split.home,
  ];
  const groundRng = stream(seed, STREAM.ground);
  const dreadRng = stream(seed, STREAM.dread);
  const legs: Leg[] = [];
  let length = 0;
  for (let i = 0; i < 8; i++) {
    const id = ids[i]!;
    const pts = ways[i]!;
    const L = polyLen(pts);
    length += L;

    // 5. Ground.
    let ground: { from: number; to: number } | null = null;
    if (id !== "dock") {
      const want = range(groundRng, NIGHT.groundMin, NIGHT.groundMax);
      const span = L - 2 * NIGHT.lightClear;
      const len = Math.min(want, span);
      const u = next(groundRng);
      if (len >= NIGHT.groundLeast) {
        const from = NIGHT.lightClear + u * (span - len);
        ground = { from, to: from + len };
      }
    }

    // 6. Slots.
    const slots: Slot[] = [];
    const area = id === "home" ? 2 : id === "dock" ? 0 : (i - 1) >> 1;
    let idx = 0;
    for (let p = NIGHT.slotEvery; p <= L - NIGHT.slotEdge; p += NIGHT.slotEvery) {
      if (ground && p >= ground.from && p <= ground.to) continue;
      const kindsAt = (lit: number): Kind => {
        const allowed = ALLOWED[lit]!;
        const filtered = prefs[area]!.filter((k) => allowed.indexOf(k) >= 0);
        return filtered[idx % filtered.length]!;
      };
      const kinds: Kind[] = id === "home" ? [kindsAt(3)] : id === "dock" ? [kindsAt(0)] : [kindsAt(0), kindsAt(1), kindsAt(2)];
      slots.push({ path: p, kinds });
      idx++;
    }

    // 7. Dread.
    const dread: Dread[] = [];
    if (id !== "dock" && !variant.skipDread) {
      let p = 0;
      for (;;) {
        p += range(dreadRng, NIGHT.dreadMin, NIGHT.dreadMax);
        const kind = pick(dreadRng, DREAD);
        if (p >= L) break;
        if (ground && p >= ground.from && p <= ground.to) continue;
        if (p < NIGHT.lightClear || p > L - NIGHT.lightClear) continue;
        dread.push({ path: p, kind });
      }
    }
    legs.push({ id, way: { pts, length: L }, ground, slots, dread });
  }

  return {
    version: NIGHT_GEN,
    seed,
    cross: { x: cx, z: cz, node: crossNode },
    lanterns: [lanterns[0]!, lanterns[1]!, lanterns[2]!],
    arms,
    prefs,
    legs,
    length,
  };
}
