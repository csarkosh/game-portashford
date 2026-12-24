/**
 * A real town read into the night generator's input (`makeNight`): the street graph's foot edges, the street lamps snapped to them, and
 * today's way home with the graph nodes it passes. Nothing here draws or plays; the played game does not read it.
 */
import type { Kind, Night, NightInput } from "../sim/ascent/types";
import { makeNight } from "../sim/ascent/night";
import { mapDataFor } from "../game/map/mapData.js";
import { allowed, graphFor } from "../game/map/mapRoute.js";
import { homeFor } from "../game/coldOpen/home.js";
import { townGround } from "../game/town/townGeometry.js";
import { lensAt } from "../game/town/props/lamps.js";
import { LAMP_RADIUS } from "../game/town/watchLights.js";
import type { Trial } from "../game/coldOpen/passage.js";

/**
 * The town net reader's version. Raise it when the same town would give another net (a change to the map, the street graph, home, or the lamps,
 * or to how this file reads them), and re-screen the towns: `townList.ts` records the value it was screened under.
 */
export const NET_GEN = 1;

/** Every kind the generator deals is a trial the game has. */
export const KIND_IS_TRIAL = (k: Kind) => k satisfies Trial;

/** A lamp further than this from every street is no lantern (metres): the proof cannot accept one further off. */
const LAMP_SNAP = LAMP_RADIUS + 3;
/** A stretch of a lead or tail this long within `NODE_ON_WAY` of an edge means it runs along it (metres). */
const ALONG_LEAST = 3;
/** A graph node within this of the way home is on it (metres). */
const NODE_ON_WAY = 2;

const cm = (v: number): number => Math.round(v * 100) / 100;

const NETS = new Map<number, NightInput | null>();
const NIGHTS = new Map<string, Night | null>();

/** The nearest point of a segment to (x, z): how far along it (0..1) and how far off (metres). */
function nearest(ax: number, az: number, bx: number, bz: number, x: number, z: number): { t: number; d: number } {
  const dx = bx - ax, dz = bz - az;
  const l2 = dx * dx + dz * dz;
  const t = l2 > 0 ? Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / l2)) : 0;
  return { t, d: Math.hypot(ax + dx * t - x, az + dz * t - z) };
}

export function netFor(seed: number): NightInput | null {
  if (NETS.has(seed)) return NETS.get(seed) ?? null;
  const net = read(seed);
  NETS.set(seed, net);
  return net;
}

/** The edges a polyline runs along: sampled every metre, each sample snapped to its nearest edge; an edge counts with `ALONG_LEAST` samples within `NODE_ON_WAY`. */
function alongEdges(nodes: NightInput["nodes"], edges: NightInput["edges"], pts: readonly number[]): number[] {
  const count = new Map<number, number>();
  const sample = (x: number, z: number): void => {
    let best = -1, bd = Infinity;
    for (let i = 0; i < edges.length; i++) {
      const a = nodes[edges[i]!.a]!, b = nodes[edges[i]!.b]!;
      const d = nearest(a.x, a.z, b.x, b.z, x, z).d;
      if (d < bd) { bd = d; best = i; }
    }
    if (best >= 0 && bd <= NODE_ON_WAY) count.set(best, (count.get(best) ?? 0) + 1);
  };
  for (let i = 0; i + 3 < pts.length; i += 2) {
    const dx = pts[i + 2]! - pts[i]!, dz = pts[i + 3]! - pts[i + 1]!;
    const n = Math.max(1, Math.floor(Math.hypot(dx, dz)));
    for (let k = 0; k < n; k++) sample(pts[i]! + (dx * k) / n, pts[i + 1]! + (dz * k) / n);
  }
  const out: number[] = [];
  for (const [e, c] of count) if (c >= ALONG_LEAST) out.push(e);
  return out.sort((a, b) => a - b);
}

function read(seed: number): NightInput | null {
  const home = homeFor(seed);
  if (!home) return null;
  const g = graphFor(mapDataFor(seed));
  const nodes = g.nodeX.map((x, i) => ({ x: cm(x), z: cm(g.nodeZ[i]!) }));
  const edges: { a: number; b: number }[] = [];
  for (const e of g.edges) if (allowed("foot", e.cls)) edges.push({ a: e.a, b: e.b });

  const ground = townGround(seed);
  const lamps: NightInput["lamps"][number][] = [];
  for (const pole of ground.plan.props.poles) {
    const lens = lensAt(ground, pole);
    if (!lens) continue;
    const x = cm(lens.x), z = cm(lens.z);
    let best = -1, bt = 0, bd = Infinity;
    for (let i = 0; i < edges.length; i++) {
      const a = nodes[edges[i]!.a]!, b = nodes[edges[i]!.b]!;
      const n = nearest(a.x, a.z, b.x, b.z, x, z);
      if (n.d < bd) { bd = n.d; best = i; bt = n.t; }
    }
    if (best >= 0 && bd <= LAMP_SNAP) lamps.push({ x, z, edge: best, t: bt });
  }

  const way = home.route.pts.map(cm);
  // Each street node within 2 m of the way, at the distance walked to the way's nearest point to it.
  const onStreet = new Uint8Array(nodes.length);
  for (const e of edges) { onStreet[e.a] = 1; onStreet[e.b] = 1; }
  let first: { node: number; path: number } | null = null;
  let last: { node: number; path: number } | null = null;
  for (let n = 0; n < nodes.length; n++) {
    if (!onStreet[n]) continue;
    let walked = 0, bd = Infinity, bp = 0;
    for (let i = 0; i + 3 < way.length; i += 2) {
      const ax = way[i]!, az = way[i + 1]!, bx = way[i + 2]!, bz = way[i + 3]!;
      const m = nearest(ax, az, bx, bz, nodes[n]!.x, nodes[n]!.z);
      const seg = Math.hypot(bx - ax, bz - az);
      if (m.d < bd) { bd = m.d; bp = walked + m.t * seg; }
      walked += seg;
    }
    if (bd > NODE_ON_WAY) continue;
    if (!first || bp < first.path || (bp === first.path && n < first.node)) first = { node: n, path: bp };
    if (!last || bp > last.path || (bp === last.path && n < last.node)) last = { node: n, path: bp };
  }
  if (!first || !last) return null;
  // The lead: the way's points before the first node's place, then that node; the tail: the last node, then the points after its place.
  const lead: number[] = [];
  const tail: number[] = [nodes[last.node]!.x, nodes[last.node]!.z];
  let walked = 0;
  for (let i = 0; i < way.length; i += 2) {
    if (i) walked += Math.hypot(way[i]! - way[i - 2]!, way[i + 1]! - way[i - 1]!);
    if (walked < first.path - 1e-9) lead.push(way[i]!, way[i + 1]!);
    if (walked > last.path + 1e-9) tail.push(way[i]!, way[i + 1]!);
  }
  lead.push(nodes[first.node]!.x, nodes[first.node]!.z);
  const edgesOf = (pts: readonly number[]): number[] => alongEdges(nodes, edges, pts);
  return { nodes, edges, lamps, dock: { lead, node: first.node, edges: edgesOf(lead) }, home: { node: last.node, tail, edges: edgesOf(tail) } };
}

/** `makeNight` on the town's net, once per (seed, layout); null where the town has no home or no night. */
export function nightFor(seed: number, layout: number): Night | null {
  const key = seed + ":" + layout;
  if (NIGHTS.has(key)) return NIGHTS.get(key) ?? null;
  const net = netFor(seed);
  const night = net ? makeNight(net, layout) : null;
  NIGHTS.set(key, night);
  return night;
}
