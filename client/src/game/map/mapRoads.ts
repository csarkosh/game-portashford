/**
 * Routes by road outside the town. The town's street graph (`mapRoute.ts`) ends where the town's data does, 3 km north and south of the anchor; past it the world is a highway beside the shore, a valley every 9 km with a road inland and, here and
 * there, a village on the highway or up a valley. A route that starts or ends out there is made of the pieces of a small network, joined to the town's graph at its ports:
 *
 * - **the highway**, sampled by the world's own line for it (`roadCenterX`) every `HW_STEP` metres (wider where the stretch is so long that it would be more than `SAMPLES_MAX` samples: past 130 km),
 * - **a valley's road** inland from where it leaves the highway (the bridge's end), by `inlandRoadAt` every `VALLEY_STEP` metres, valley 0's from the town's data's end (its port, `PORT_V0`),
 * - **a pass** over the divide between two valleys, meeting their roads at the surveyed junctions and sampled on the same spline as the gravel,
 * - **a village's way to a door**: the shop's own tail (`mapVillageGeo.ts`: from the door across the lane or the path to the road) when the village's record is at hand, and a village's side street,
 * - **straight** from a point that is on no road to the nearest point of one (a waypoint dropped in a field), and
 * - **the town's graph**, by `planRoute`, from and to the town's three ports: the highway's two ends and valley 0's road.
 *
 * The network for one route is a handful of nodes (the two ends, the places they meet a road, the valleys' roots and the ports), and the shortest way over it is found by a plain search; only the edges the search looks at are sampled, so a route's cost is
 * the length of its roads over the sample step (`calls` of the result, pinned by a test: at most `CALLS_MAX` of each kind), whatever the number of villages. No segment lies over water that the roads themselves do not cross: the highway and the valleys' roads are
 * the world's own, and a straight leg is a waypoint's own.
 *
 * Pure: no canvas and no DOM.
 */
import { bridgeSpanFor, inlandRoadAt, roadCenterX } from "@csarkosh/engine/sim/olympic";
import { VALLEY_SPACING } from "@csarkosh/engine/sim/valleys";
import { passOf, passNear, passRow, type PassRoad } from "../../sim/town/passRoad.js";
import { passLine } from "./mapRegion.js";
import { planFor } from "../../sim/town/planFor.js";
import { siteFor } from "../../sim/town/siteFor.js";
import { SITE_HIGHWAY, SITE_VALLEY, villageCentreAt, type Village } from "../../sim/villages/record.js";
import { HIGHWAY, REACH, type MapData } from "./mapData.js";
import { finishRoute, planRoute, planRouteJob, routeLengths, SEARCH_END, routeLengthsJob, SNAP_START, type Graph, type Profile, type Route } from "./mapRoute.js";
import type { FrameBudget } from "./mapBudget.js";
import { shopsOf, type Joint } from "./mapVillageGeo.js";
import type { VillageRow } from "./villageRow.js";

/** The highway is sampled every this many metres (a chord this long lies within 2 m of a curve of 340 m radius, the most the highway bends, and is within 0.1 percent of its length). */
export const HW_STEP = 64;
/** A valley's road is sampled every this many metres of x. */
export const VALLEY_STEP = 64;
/** The most samples of one stretch: a longer one is sampled wider. */
export const SAMPLES_MAX = 2048;
/** The most of each kind of call to the world one route makes (a pinned bound). */
export const CALLS_MAX = 4096;
/** A point this near a shop's door is the door's. */
export const DOOR_NEAR = 3;
/** A point this near a village's side street is on it. */
export const STREET_NEAR = 12;
/** How far from the town's data's east end valley 0's road is taken up as a road of the coast. */
export const PORT_V0 = 40;

export type RoadWorld = {
  readonly data: MapData;
  readonly graph: Graph;
  /** The villages whose records are at hand and lie near either end of a route (the shops' doors and the side streets are theirs). */
  readonly villages: readonly Village[];
};

/** What a route cost the world: the highway's centres and the valleys' road samples it asked for. */
export type RoadCalls = { hw: number; valley: number };
/** The last route's calls (a test's). */
export const LAST_CALLS: RoadCalls = { hw: 0, valley: 0 };
/** How many routes `planWorldRoute` has made in all, and how many highway centres the distance tables have asked for (a test's counters: no frame's distances plan a route, and a table asks a few centres at a time). */
export const PLANNED = { routes: 0, tableCalls: 0 };

type Town = { readonly seed: number; readonly ax: number; readonly z0: number; readonly z1: number; readonly hwName: string; readonly valleyName: string; readonly x0: number };
const TOWNS = new WeakMap<MapData, Town>();

function townOf(data: MapData): Town {
  let t = TOWNS.get(data);
  if (t === undefined) {
    const plan = planFor(data.seed);
    const hw = data.segments.find((s) => s.cls === HIGHWAY && s.name !== "");
    t = { seed: data.seed, ax: siteFor(data.seed).anchor.x, z0: data.z0, z1: data.z1, hwName: hw?.name ?? plan.streets.find((s) => s.kind === "highway")?.name ?? "", valleyName: plan.streets.find((s) => s.kind === "route")?.name ?? "", x0: siteFor(data.seed).anchor.x + REACH - PORT_V0 };
    TOWNS.set(data, t);
  }
  return t;
}

/** The highway's name as the town's data has it. */
export function highwayNameOf(data: MapData): string {
  return townOf(data).hwName;
}

/** Whether a point is in the town's data (its streets are the graph's) and not on the coast beyond it. */
export function townSide(data: MapData, x: number, z: number): boolean {
  const t = townOf(data);
  return z >= t.z0 && z <= t.z1 && x <= t.x0;
}

const STARTS = new Map<number, { x: number; z: number } | null>();

/** Where valley `k`'s road leaves the highway (the bridge's end), or null for a valley without one; valley 0's is its port. */
function valleyStart(t: Town, k: number): { x: number; z: number } | null {
  if (k === 0) {
    const r = inlandRoadAt(t.seed, 0, t.x0);
    return r === null ? null : { x: t.x0, z: r.centreZ };
  }
  const key = t.seed * 4096 + k;
  let s = STARTS.get(key);
  if (s === undefined) {
    const sp = bridgeSpanFor(t.seed, k);
    const r = sp === null ? null : inlandRoadAt(t.seed, k, Math.max(sp.xA, sp.xB));
    s = r === null ? null : { x: r.startX, z: r.startZ };
    if (STARTS.size > 512) STARTS.clear();
    STARTS.set(key, s);
  }
  return s;
}

type Counter = RoadCalls;

const hwX = (t: Town, z: number, c: Counter): number => {
  c.hw++;
  return roadCenterX(t.seed, z);
};

/** The centre z of valley `k`'s road at x, or null. */
const valleyZ = (t: Town, k: number, x: number, c: Counter): number | null => {
  c.valley++;
  const r = inlandRoadAt(t.seed, k, x);
  return r === null ? null : r.centreZ;
};

/** The highway from z `a` to z `b` (either order) as x, z pairs from `a` to `b`. */
function hwLine(t: Town, a: number, b: number, c: Counter): number[] {
  const n = Math.max(1, Math.min(SAMPLES_MAX, Math.ceil(Math.abs(b - a) / HW_STEP)));
  const out: number[] = [];
  for (let i = 0; i <= n; i++) {
    const z = i === n ? b : a + ((b - a) * i) / n;
    out.push(hwX(t, z, c), z);
  }
  return out;
}

/** Valley `k`'s road from x `a` to x `b` as x, z pairs from `a` to `b` (null where the road is missing on the way). */
function valleyLine(t: Town, k: number, a: number, b: number, c: Counter): number[] | null {
  const n = Math.max(1, Math.min(SAMPLES_MAX, Math.ceil(Math.abs(b - a) / VALLEY_STEP)));
  const out: number[] = [];
  for (let i = 0; i <= n; i++) {
    const x = i === n ? b : a + ((b - a) * i) / n;
    const z = valleyZ(t, k, x, c);
    if (z === null) return null;
    out.push(x, z);
  }
  return out;
}

type PassJoint = { kind: "pass"; road: PassRoad; z: number };
type Attach =
  | { readonly kind: "town"; readonly x: number; readonly z: number }
  | { readonly kind: "road"; readonly joint: Joint | PassJoint; readonly tail: readonly number[] };

/** The nearest point of the highway to (x, z) within 400 m of z along it (the ternary search of a convex distance), kept out of the town's own stretch. */
function nearestHw(t: Town, x: number, z: number, c: Counter): { z: number; d: number } {
  if (z >= t.z0 && z <= t.z1) return { z, d: Infinity };
  let lo = z - 400;
  let hi = z + 400;
  const f = (zz: number): number => Math.hypot(hwX(t, zz, c) - x, zz - z);
  for (let i = 0; i < 26; i++) {
    const m1 = lo + (hi - lo) / 3;
    const m2 = hi - (hi - lo) / 3;
    if (f(m1) < f(m2)) hi = m2;
    else lo = m1;
  }
  let zz = (lo + hi) / 2;
  // Never inside the town's stretch.
  if (z < t.z0) zz = Math.min(zz, t.z0);
  else zz = Math.max(zz, t.z1);
  return { z: zz, d: f(zz) };
}

/** The nearest point of valley `k`'s road to (x, z): a scan along x and a ternary search about its best. */
function nearestValley(t: Town, k: number, x: number, z: number, c: Counter): { x: number; z: number; d: number } | null {
  const s = valleyStart(t, k);
  if (s === null) return null;
  const xe = Math.max(s.x, x + 600);
  const cs = Math.max(VALLEY_STEP * 2, (xe - s.x) / 300);
  let best = Infinity;
  let bx = s.x;
  for (let xx = s.x; xx <= xe + cs; xx += cs) {
    const zz = valleyZ(t, k, Math.min(xx, xe), c);
    if (zz === null) continue;
    const d = Math.hypot(Math.min(xx, xe) - x, zz - z);
    if (d < best) {
      best = d;
      bx = Math.min(xx, xe);
    }
  }
  if (!Number.isFinite(best)) return null;
  let lo = Math.max(s.x, bx - cs);
  let hi = Math.min(xe, bx + cs);
  const f = (xx: number): number => {
    const zz = valleyZ(t, k, xx, c);
    return zz === null ? Infinity : Math.hypot(xx - x, zz - z);
  };
  for (let i = 0; i < 24; i++) {
    const m1 = lo + (hi - lo) / 3;
    const m2 = hi - (hi - lo) / 3;
    if (f(m1) < f(m2)) hi = m2;
    else lo = m1;
  }
  const xx = (lo + hi) / 2;
  const zz = valleyZ(t, k, xx, c);
  if (zz === null) return null;
  return { x: xx, z: zz, d: Math.hypot(xx - x, zz - z) };
}

/** Where a point meets the roads: the town's graph, a shop's door, a village's side street, or the nearest point of the highway or of a valley's road, joined to it by a straight tail. */
function attach(w: RoadWorld, t: Town, x: number, z: number, c: Counter): Attach {
  if (townSide(w.data, x, z)) return { kind: "town", x, z };
  for (const v of w.villages) {
    for (const s of shopsOf(v)) {
      if (Math.hypot(s.x - x, s.z - z) < DOOR_NEAR) return { kind: "road", joint: s.joint, tail: s.tail };
    }
    if (v.site === SITE_VALLEY && v.street) {
      const g = v.streetGeo;
      const mx = g[1] as number, mz = g[2] as number, ux = g[3] as number, uz = g[4] as number, len = g[7] as number;
      const along = Math.min(len, Math.max(0, (x - mx) * ux + (z - mz) * uz));
      const px = mx + ux * along;
      const pz = mz + uz * along;
      if (Math.hypot(px - x, pz - z) <= STREET_NEAR) return { kind: "road", joint: { kind: "valley", k: v.k, x: mx }, tail: [x, z, px, pz, mx, mz, mx, villageCentreAt(v, mx)] };
    }
  }
  let best: Attach | null = null;
  let bestD = Infinity;
  const hw = nearestHw(t, x, z, c);
  if (hw.d < bestD) {
    bestD = hw.d;
    best = { kind: "road", joint: { kind: "hw", z: hw.z }, tail: [x, z, hwX(t, hw.z, c), hw.z] };
  }
  const k0 = Math.round(z / VALLEY_SPACING);
  for (let k = k0 - 1; k <= k0 + 1; k++) {
    const v = nearestValley(t, k, x, z, c);
    if (v !== null && v.d < bestD) {
      bestD = v.d;
      best = { kind: "road", joint: { kind: "valley", k, x: v.x }, tail: [x, z, v.x, v.z] };
    }
  }
  const road = passNear(t.seed, x, z);
  if (road) {
    // Project on the curving pass. Start from the best short interval so
    // that two consecutive hairpins cannot trap the local search.
    let bz = z;
    const distance = (v: number): number => Math.hypot(x - passRow(road, v)[0], z - v);
    for (let v = Math.max(road.z0, z - bestD); v <= Math.min(road.z1, z + bestD); v += 80) {
      if (distance(v) < distance(bz)) bz = v;
    }
    let lo = Math.max(road.z0, bz - 80), hi = Math.min(road.z1, bz + 80);
    for (let j = 0; j < 24; j++) {
      const a = lo + (hi - lo) / 3, b = hi - (hi - lo) / 3;
      if (distance(a) < distance(b)) hi = b;
      else lo = a;
    }
    const at = (hi + lo) / 2;
    if (distance(at) < bestD) return { kind: "road", joint: { kind: "pass", road, z: at }, tail: [x, z, passRow(road, at)[0], at] };
  }
  return best ?? { kind: "town", x, z };
}

type Node = { readonly id: string; readonly x: number; readonly z: number };
type Line = { pts: number[]; names: string[] };
type Edge = { readonly a: string; readonly b: string; readonly make: () => Line | null };

/** The shortest way from one point to another over the town's graph and the roads of the coast: a route, or null where there is none (the search found no way). */
/** A leg of the town's streets between two of a world route's nodes, made whole by `planRoute` or, by a frame's budget, in slices beforehand (`planWorldRouteJob`). */
type Leg = { readonly a: { readonly x: number; readonly z: number }; readonly b: { readonly x: number; readonly z: number } };
const LEGS = new WeakMap<Graph, Map<string, Line>>();
const LEGS_MAX = 64;
const legKey = (profile: Profile, l: Leg): string => `${profile}|${l.a.x.toFixed(2)},${l.a.z.toFixed(2)}|${l.b.x.toFixed(2)},${l.b.z.toFixed(2)}`;
function legsOf(g: Graph): Map<string, Line> {
  let m = LEGS.get(g);
  if (m === undefined) {
    m = new Map();
    LEGS.set(g, m);
  }
  if (m.size > LEGS_MAX) m.clear();
  return m;
}

function coastRoute(w: RoadWorld, profile: Profile, sx: number, sz: number, gx: number, gz: number, c: Counter, missing?: Leg[]): Route | null {
  const t = townOf(w.data);
  const A = attach(w, t, sx, sz, c);
  const B = attach(w, t, gx, gz, c);
  const nodes = new Map<string, Node>();
  const edges: Edge[] = [];
  const addNode = (id: string, x: number, z: number): void => {
    if (!nodes.has(id)) nodes.set(id, { id, x, z });
  };
  const tailEdge = (from: string, to: string, pts: readonly number[]): void => {
    edges.push({ a: from, b: to, make: () => lineOf(pts, "") });
  };
  addNode("A", sx, sz);
  addNode("B", gx, gz);
  // The spine: nodes on the highway by z; valleys: nodes on a road by x.
  const spine: { id: string; z: number }[] = [];
  const valleys = new Map<number, { id: string; x: number }[]>();
  const spineNode = (z: number): string => {
    const id = `h${z.toFixed(3)}`;
    if (!nodes.has(id)) {
      addNode(id, hwX(t, z, c), z);
      spine.push({ id, z });
    }
    return id;
  };
  const valleyNode = (k: number, x: number): string => {
    const id = `v${k}:${x.toFixed(3)}`;
    if (!nodes.has(id)) {
      addNode(id, x, valleyZ(t, k, x, c) ?? 0);
      let list = valleys.get(k);
      if (list === undefined) valleys.set(k, (list = []));
      list.push({ id, x });
    }
    return id;
  };
  const roots = new Set<number>();
  const stops = new Map<PassRoad, { id: string; z: number }[]>();
  const jointNode = (j: Joint | PassJoint): string => {
    if (j.kind === "pass") {
      const id = `p${j.road.k}:${j.z.toFixed(3)}`;
      addNode(id, passRow(j.road, j.z)[0], j.z);
      const list = stops.get(j.road) ?? [];
      list.push({ id, z: j.z });
      stops.set(j.road, list);
      return id;
    }
    if (j.kind === "hw") return spineNode(j.z);
    roots.add(j.k);
    return valleyNode(j.k, j.x);
  };
  // The ports of the town: the highway's two ends and valley 0's road.
  const needTown = A.kind === "town" || B.kind === "town" || [A, B].some((q) => q.kind === "road" && q.joint.kind === "valley" && q.joint.k === 0);
  const ports: string[] = [];
  const townEnds = (): void => {
    const tn = spineNode(t.z1);
    const ts = spineNode(t.z0);
    ports.push(tn, ts);
    const s0 = valleyStart(t, 0);
    if (s0 !== null) ports.push(valleyNode(0, s0.x));
  };
  if (needTown || (A.kind === "road" && B.kind === "road" && spanCrossesTown(A, B, t))) townEnds();
  const attachNode = (q: Attach, id: string): void => {
    if (q.kind === "road") tailEdge(id, jointNode(q.joint), q.tail);
  };
  attachNode(A, "A");
  attachNode(B, "B");
  // Only the divides between the endpoints can shorten the trip. A
  // junction shared by two passes is one node on its valley road.
  const valleyIndex = (a: Attach): number => a.kind === "town" ? 0
    : a.joint.kind === "hw" ? Math.round(a.joint.z / VALLEY_SPACING)
    : a.joint.kind === "pass" ? a.joint.road.k : a.joint.k;
  const aK = valleyIndex(A), bK = valleyIndex(B);
  // A distant destination can span hundreds of valleys. Outside the local
  // network use the highway, retaining both ends' own pass approaches.
  if ((roots.size || stops.size) && Math.abs(aK - bK) <= 10) {
    for (let k = Math.min(aK, bK); k < Math.max(aK, bK); k++) {
      const p = passOf(t.seed, k);
      if (p && !stops.has(p)) stops.set(p, []);
    }
  }
  for (const [p, list] of stops) {
    roots.add(p.k);
    roots.add(p.k + 1);
    list.push({ id: valleyNode(p.k, p.xs[0]!), z: p.z0 },
      { id: valleyNode(p.k + 1, p.xs[p.xs.length - 1]!), z: p.z1 });
    list.sort((a, b) => a.z - b.z);
    for (let i = 1; i < list.length; i++) {
      const a = list[i - 1]!, b = list[i]!;
      edges.push({ a: a.id, b: b.id, make: () => lineOf(passLine(p, a.z, b.z, 24), p.name) });
    }
  }
  if (!ports.length && (roots.has(0) || Math.min(aK, bK) < 0 && Math.max(aK, bK) > 0)) townEnds();
  // A road branch's root joins the spine (valley k's start is the highway's point at its z).
  for (const k of roots) {
    const s = valleyStart(t, k);
    if (s === null) continue;
    const root = valleyNode(k, s.x);
    if (k === 0) {
      if (!ports.includes(root)) ports.push(root);
    } else {
      const hid = spineNode(s.z);
      tailEdge(root, hid, [s.x, s.z]);
    }
  }
  // Spine edges between neighbours (the town's own stretch is the town's).
  spine.sort((p, q) => p.z - q.z);
  for (let i = 1; i < spine.length; i++) {
    const p = spine[i - 1] as { id: string; z: number };
    const q = spine[i] as { id: string; z: number };
    if (p.z >= t.z0 - 1e-6 && q.z <= t.z1 + 1e-6) continue;
    edges.push({ a: p.id, b: q.id, make: () => lineOf(hwLine(t, p.z, q.z, c), t.hwName) });
  }
  for (const [k, list] of valleys) {
    list.sort((p, q) => p.x - q.x);
    for (let i = 1; i < list.length; i++) {
      const p = list[i - 1] as { id: string; x: number };
      const q = list[i] as { id: string; x: number };
      edges.push({
        a: p.id, b: q.id,
        make: () => {
          const line = valleyLine(t, k, p.x, q.x, c);
          return line === null ? null : lineOf(line, k === 0 ? t.valleyName : "");
        },
      });
    }
  }
  // The town: between its ports, and from a point of it to each.
  const townEdge = (a: string, b: string): void => {
    const na = nodes.get(a) as Node;
    const nb = nodes.get(b) as Node;
    edges.push({
      a, b,
      make: () => {
        const legs = legsOf(w.graph);
        const key = legKey(profile, { a: na, b: nb });
        let l = legs.get(key);
        if (l === undefined) {
          // A frame's budget asks for the legs it lacks first (a dry pass over the world's roads), and makes them in slices.
          if (missing !== undefined) {
            if (!missing.some((m) => legKey(profile, m) === key)) missing.push({ a: na, b: nb });
            return { pts: [na.x, na.z, nb.x, nb.z], names: [""] };
          }
          const r = planRoute(w.graph, profile, na.x, na.z, nb.x, nb.z);
          l = { pts: r.pts.slice(), names: r.names.slice() };
          legs.set(key, l);
        }
        return { pts: l.pts.slice(), names: l.names.slice() };
      },
    });
  };
  for (let i = 0; i < ports.length; i++) for (let j = i + 1; j < ports.length; j++) townEdge(ports[i] as string, ports[j] as string);
  if (A.kind === "town") for (const p of ports) townEdge("A", p);
  if (B.kind === "town") for (const p of ports) townEdge("B", p);

  // Shortest way by a plain search; an edge's line is made once, when the search first looks at it.
  const made = new Map<Edge, { line: Line | null; len: number }>();
  const lineFor = (e: Edge): { line: Line | null; len: number } => {
    let m = made.get(e);
    if (m === undefined) {
      const l = e.make();
      m = { line: l, len: l === null ? Infinity : lengthOf(l.pts) };
      made.set(e, m);
    }
    return m;
  };
  const dist = new Map<string, number>([["A", 0]]);
  const via = new Map<string, { e: Edge; from: string }>();
  const done = new Set<string>();
  for (;;) {
    let u: string | null = null;
    let ud = Infinity;
    for (const [id, d] of dist) if (!done.has(id) && d < ud) {
      u = id;
      ud = d;
    }
    if (u === null || u === "B") break;
    done.add(u);
    for (const e of edges) {
      if (e.a !== u && e.b !== u) continue;
      const v = e.a === u ? e.b : e.a;
      if (done.has(v)) continue;
      const len = lineFor(e).len;
      if (ud + len < (dist.get(v) ?? Infinity)) {
        dist.set(v, ud + len);
        via.set(v, { e, from: u });
      }
    }
  }
  if (!via.has("B")) return null;
  const chain: { e: Edge; from: string; to: string }[] = [];
  for (let at = "B"; at !== "A";) {
    const step = via.get(at) as { e: Edge; from: string };
    chain.push({ e: step.e, from: step.from, to: at });
    at = step.from;
  }
  chain.reverse();
  const pts: number[] = [sx, sz];
  const names: string[] = [];
  for (const step of chain) {
    const fwd = lineFor(step.e).line;
    if (fwd === null) return null;
    const l = step.e.a === step.from ? fwd : { pts: reversed(fwd.pts), names: fwd.names.slice().reverse() };
    // The line's first point is where the last one ended: it is dropped.
    for (let i = 2; i < l.pts.length; i += 2) {
      pts.push(l.pts[i] as number, l.pts[i + 1] as number);
      names.push(l.names[i / 2 - 1] ?? "");
    }
  }
  pts.push(gx, gz);
  names.push("");
  const first = A.kind === "road" ? Math.hypot(((A.tail[2] as number) - sx), (A.tail[3] as number) - sz) : 0;
  return finishRoute(pts, names, profile, first > SNAP_START, false);
}

function spanCrossesTown(a: Attach, b: Attach, t: Town): boolean {
  const z = (q: Attach): number => (q.kind === "town" ? q.z : q.joint.kind === "hw" ? q.joint.z : 0);
  if (a.kind !== "road" || b.kind !== "road" || a.joint.kind !== "hw" || b.joint.kind !== "hw") return false;
  return Math.min(z(a), z(b)) <= t.z0 && Math.max(z(a), z(b)) >= t.z1;
}

function lineOf(pts: readonly number[], name: string): { pts: number[]; names: string[] } {
  const n = pts.length / 2 - 1;
  return { pts: pts.slice(), names: Array.from({ length: Math.max(0, n) }, () => name) };
}

function reversed(pts: readonly number[]): number[] {
  const out: number[] = [];
  for (let i = pts.length - 2; i >= 0; i -= 2) out.push(pts[i] as number, pts[i + 1] as number);
  return out;
}

function lengthOf(pts: readonly number[]): number {
  let len = 0;
  for (let i = 2; i < pts.length; i += 2) len += Math.hypot((pts[i] as number) - (pts[i - 2] as number), (pts[i + 1] as number) - (pts[i - 1] as number));
  return len;
}

/**
 * The route from (`sx`, `sz`) to (`gx`, `gz`) by the town's streets and the coast's roads: where both are in the town's data it is `planRoute` (as it was); otherwise the roads of `coastRoute`, or, where there is none, a straight line.
 * The calls the world was asked for are in `LAST_CALLS`.
 */
export function planWorldRoute(w: RoadWorld, profile: Profile, sx: number, sz: number, gx: number, gz: number): Route {
  LAST_CALLS.hw = 0;
  LAST_CALLS.valley = 0;
  PLANNED.routes++;
  if (townSide(w.data, sx, sz) && townSide(w.data, gx, gz)) return planRoute(w.graph, profile, sx, sz, gx, gz);
  const c: Counter = { hw: 0, valley: 0 };
  const r = coastRoute(w, profile, sx, sz, gx, gz, c);
  LAST_CALLS.hw = c.hw;
  LAST_CALLS.valley = c.valley;
  return r ?? finishRoute([sx, sz, gx, gz], [""], profile, false, true);
}

/**
 * The same route as `planWorldRoute` in slices, for a frame that has a budget: the town's legs between the world's nodes (the ports, the ends) are searched in slices (`planRouteJob`), a dry pass over the roads asking which are lacking and the last pass using them,
 * and each pass yields. Where both ends are in the town it is `planRouteJob`. The last `next()` answers the route.
 */
export function* planWorldRouteJob(w: RoadWorld, profile: Profile, sx: number, sz: number, gx: number, gz: number): Generator<number, Route, void> {
  if (townSide(w.data, sx, sz) && townSide(w.data, gx, gz)) return yield* planRouteJob(w.graph, profile, sx, sz, gx, gz);
  PLANNED.routes++;
  const legs = legsOf(w.graph);
  for (let pass = 0; pass < 16; pass++) {
    const missing: Leg[] = [];
    const c: Counter = { hw: 0, valley: 0 };
    const r = coastRoute(w, profile, sx, sz, gx, gz, c, missing);
    if (missing.length === 0) {
      LAST_CALLS.hw = c.hw;
      LAST_CALLS.valley = c.valley;
      return r ?? finishRoute([sx, sz, gx, gz], [""], profile, false, true);
    }
    yield 0;
    for (const m of missing) {
      const route = yield* planRouteJob(w.graph, profile, m.a.x, m.a.z, m.b.x, m.b.z);
      legs.set(legKey(profile, m), { pts: route.pts.slice(), names: route.names.slice() });
      yield SEARCH_END;
    }
  }
  return finishRoute([sx, sz, gx, gz], [""], profile, false, true);
}

/**
 * How far each goal is from a start by road, metres: the whole route's length. Where the start and the goals are all in the town's data it is `routeLengths`, one search; otherwise each goal's route.
 */
export function roadLengths(w: RoadWorld, profile: Profile, sx: number, sz: number, goals: readonly { x: number; z: number }[]): number[] {
  if (townSide(w.data, sx, sz) && goals.every((g) => townSide(w.data, g.x, g.z))) return routeLengths(w.graph, profile, sx, sz, goals);
  return goals.map((g) => planWorldRoute(w, profile, sx, sz, g.x, g.z).length);
}

/**
 * The name the slim line says for a player at (x, z) off the town's streets: the highway's name within 18 m of its centre line (outside the town's data), a valley road's name (the plan gives valley 0's) within 18 m of it, or the name of the village
 * whose reach holds the player (a highway village's z from `zA` to `zB` with 40 m more, within 150 m of its x; a valley village's centre within 250 m). Empty where none.
 */
export function coastStreetName(data: MapData, villages: readonly VillageRow[], x: number, z: number): string {
  const t = townOf(data);
  const outside = !(z >= t.z0 && z <= t.z1);
  const hx = outside ? roadCenterX(t.seed, z) : NaN;
  const onHighway = outside && Math.abs(x - hx) <= 18;
  // In a village's reach the village's name stands, except on the highway itself (within `HIGHWAY_EDGE` m inland of its centre line, or seaward of it).
  if (!onHighway || x - hx > HIGHWAY_EDGE) {
    for (const r of villages) {
      if (r.site === SITE_HIGHWAY ? z >= r.zA - 40 && z <= r.zB + 40 && Math.abs(x - r.x) <= 150 : Math.hypot(x - r.x, z - r.z) <= 250) return r.name;
    }
  }
  if (onHighway) return t.hwName;
  const pass = passNear(t.seed, x, z);
  if (pass && Math.abs(x - passRow(pass, z)[0]) <= 18) return pass.name;
  if (x > t.x0 - 100) {
    for (let k = Math.round(z / VALLEY_SPACING) - 1; k <= Math.round(z / VALLEY_SPACING) + 1; k++) {
      const s = valleyStart(t, k);
      if (s === null || x < s.x) continue;
      const r = inlandRoad(t, k, x);
      if (r !== null && Math.abs(r - z) <= 18 && k === 0 && t.valleyName !== "") return t.valleyName;
    }
  }
  for (const r of villages) {
    if (r.site === SITE_HIGHWAY ? z >= r.zA - 40 && z <= r.zB + 40 && Math.abs(x - r.x) <= 150 : Math.hypot(x - r.x, z - r.z) <= 250) return r.name;
  }
  return "";
}

/** How far inland of the highway's centre line a player is on the highway itself and not in the village's lane beside it, metres. */
export const HIGHWAY_EDGE = 6;

function inlandRoad(t: Town, k: number, x: number): number | null {
  const r = inlandRoadAt(t.seed, k, x);
  return r === null ? null : r.centreZ;
}

/** How many highway centres a step of the tables asks at the most (a frame's), and the tables' sample step along the highway, metres. */
export const TABLE_CALLS = 16;
export const TABLE_STEP = 64;
/** The town's distances from a point are said for a player this near it, metres, and are made again from the player's point when the player is farther than `HERE_FRESH`. */
export const HERE_NEAR = 60;
export const HERE_FRESH = 15;

/** The highway out from one of the town's ports, as a cumulative table of arc length at every `TABLE_STEP` metres of z, made a few samples at a time. */
type Spine = { readonly dir: 1 | -1; readonly z0: number; readonly zs: number[]; readonly xs: number[]; readonly cum: number[]; want: number };

/**
 * The road distances the map says every second, without making a route (`planWorldRoute` is for the one destination): from far out on the highway to a place of the town it is the highway's arc length from the player's
 * point to the town's nearer port (a cumulative table by `TABLE_STEP` metres from each port outward, extended by `step` at most `TABLE_CALLS` centres a frame as the player or a village needs it) plus that place's distance from the port by the
 * town's streets (made once for each port and profile). A highway village's distance is the arc to its z; a valley village's adds its road's length from the highway (made once for each village, one a call). Where a table does not reach yet
 * the answer is null and the caller says the straight line. Off the highway the straight distance to the road's point at the same z is added.
 */
export class RoadTables {
  private readonly t: Town;
  private readonly north: Spine;
  private readonly south: Spine;
  private readonly ports = new Map<string, number[]>();
  private readonly across = new Map<Profile, number>();
  private readonly valleys = new Map<number, number | null>();
  private near: { profile: Profile; x: number; z: number; to: number[] } | null = null;
  /** The town's own distances from the player's point (to the places, by `places`), made in slices and kept while the player stays near the point they were made for. */
  private here: { profile: Profile; x: number; z: number; to: number[] } | null = null;
  /** Searches asked for and not made yet, in the order asked: the first is the one worked on, a slice at a time (`step`). A search is asked for once, by its key. */
  private readonly queue: { readonly key: string; readonly gen: Generator<number, void, void> }[] = [];

  constructor(private readonly data: MapData) {
    this.t = townOf(data);
    this.north = this.spine(1, this.t.z1);
    this.south = this.spine(-1, this.t.z0);
  }

  private spine(dir: 1 | -1, z0: number): Spine {
    PLANNED.tableCalls++;
    return { dir, z0, zs: [z0], xs: [roadCenterX(this.t.seed, z0)], cum: [0], want: z0 };
  }

  /** Asks for the table out to z (a player's, a village's). */
  need(z: number): void {
    if (z > this.t.z1) this.north.want = Math.max(this.north.want, z + TABLE_STEP);
    else if (z < this.t.z0) this.south.want = Math.min(this.south.want, z - TABLE_STEP);
  }

  /** Extends the tables toward what was asked, at most `TABLE_CALLS` highway centres, and with a frame's budget no more than it has left (a centre is a unit). */
  step(budget?: FrameBudget): void {
    let left = TABLE_CALLS;
    for (const sp of [this.north, this.south]) {
      while (left > 0 && (sp.want - (sp.zs[sp.zs.length - 1] as number)) * sp.dir > 0 && (budget === undefined || !budget.exhausted())) {
        const i = sp.zs.length;
        const z = sp.z0 + sp.dir * TABLE_STEP * i;
        const x = roadCenterX(this.t.seed, z);
        PLANNED.tableCalls++;
        left--;
        sp.cum.push((sp.cum[i - 1] as number) + Math.hypot(x - (sp.xs[i - 1] as number), z - (sp.zs[i - 1] as number)));
        sp.zs.push(z);
        sp.xs.push(x);
      }
    }
    // The searches asked for (a port's places, the town's distances from the player), a slice at a time.
    this.work(budget);
  }

  /** The arc length from the port to z along the highway and the road's x there, or null where the table does not reach z. */
  private arc(sp: Spine, z: number): { s: number; x: number } | null {
    const u = ((z - sp.z0) * sp.dir) / TABLE_STEP;
    const i = Math.floor(u);
    if (i < 0 || i + 1 >= sp.zs.length) return null;
    const f = u - i;
    return { s: (sp.cum[i] as number) + f * ((sp.cum[i + 1] as number) - (sp.cum[i] as number)), x: (sp.xs[i] as number) + f * ((sp.xs[i + 1] as number) - (sp.xs[i] as number)) };
  }

  private side(z: number): Spine | null {
    return z > this.t.z1 ? this.north : z < this.t.z0 ? this.south : null;
  }

  /** Asks for a search to be made in slices, once (`step` works on it); `done` gets its answer. */
  private ask(key: string, make: () => Generator<number, void, void>): void {
    if (!this.queue.some((q) => q.key === key)) this.queue.push({ key, gen: make() });
  }

  /** Each place's distance from a port by the town's streets, made once for the port and the profile (in slices; null until then). */
  private fromPort(graph: Graph, profile: Profile, sp: Spine): number[] | null {
    const key = `${sp.dir}|${profile}`;
    const v = this.ports.get(key);
    if (v === undefined) {
      this.ask(`port|${key}`, function* (this: RoadTables) {
        this.ports.set(key, yield* routeLengthsJob(graph, profile, sp.xs[0] as number, sp.z0, this.data.places));
      }.bind(this));
    }
    return v ?? null;
  }

  private portToPort(graph: Graph, profile: Profile): number | null {
    const v = this.across.get(profile);
    if (v === undefined) {
      this.ask(`across|${profile}`, function* (this: RoadTables) {
        const d = yield* routeLengthsJob(graph, profile, this.north.xs[0] as number, this.t.z1, [{ x: this.south.xs[0] as number, z: this.t.z0 }]);
        this.across.set(profile, d[0] as number);
      }.bind(this));
    }
    return v ?? null;
  }

  /** The searches the tables have asked for and not finished (a test's count). */
  get pending(): number {
    return this.queue.length;
  }

  /** Works the asked-for searches to the end (a test's, or a tool's: no frame does). */
  settle(): void {
    while (this.queue.length > 0) this.work(undefined);
  }

  /** A slice of the first search asked for (a frame's budget lets more slices follow while it has time, and a frame that has already searched gives it none). */
  private work(budget?: FrameBudget): void {
    const q = this.queue[0];
    if (q === undefined || (budget !== undefined && budget.searched)) return;
    if (budget !== undefined) budget.searched = true;
    do {
      const r = q.gen.next();
      if (budget !== undefined) budget.units++;
      if (r.done === true) {
        this.queue.shift();
        return;
      }
    } while (budget !== undefined && !budget.exhausted());
  }

  /** How far each place of the data is from (sx, sz) by road, or null where a table does not reach the player (or the player is in valley 0's road, past the town). */
  places(graph: Graph, profile: Profile, sx: number, sz: number): number[] | null {
    if (townSide(this.data, sx, sz)) {
      // In the town: the streets' distances from the point where the last search began, in slices, while the player is within `HERE_NEAR` of it; a search for the point now is asked for when it has gone farther (a player in a room is at the door, so does not move).
      const h = this.here;
      const stale = h === null || h.profile !== profile || Math.hypot(h.x - sx, h.z - sz) > HERE_FRESH;
      if (stale) {
        this.ask(`here|${profile}`, function* (this: RoadTables) {
          this.here = { profile, x: sx, z: sz, to: yield* routeLengthsJob(graph, profile, sx, sz, this.data.places) };
        }.bind(this));
      }
      return h !== null && h.profile === profile && Math.hypot(h.x - sx, h.z - sz) <= HERE_NEAR ? h.to : null;
    }
    const sp = this.side(sz);
    if (sp === null) return null;
    this.need(sz);
    const a = this.arc(sp, sz);
    if (a === null) return null;
    const from = this.fromPort(graph, profile, sp);
    if (from === null) return null;
    const off = Math.abs(sx - a.x);
    return from.map((l) => a.s + off + l);
  }

  /** The length of valley `k`'s road from the highway to x, made once (null where it has no road). */
  private valleyArc(k: number, x: number): number | null {
    const kept = this.valleys.get(k);
    if (kept !== undefined) return kept;
    const s = valleyStart(this.t, k);
    const line = s === null ? null : valleyLine(this.t, k, s.x, x, { hw: 0, valley: 0 });
    const len = line === null ? null : lengthOf(line);
    this.valleys.set(k, len);
    return len;
  }

  /** Makes the valley road lengths of the rows that lack them, one a call. */
  warm(rows: readonly VillageRow[]): void {
    for (const r of rows) {
      if (r.site === SITE_VALLEY && !this.valleys.has(r.k)) {
        this.valleyArc(r.k, r.x);
        return;
      }
    }
  }

  /** How far a village is from (sx, sz) by road, or null where a table or a valley's length is not made yet. */
  village(graph: Graph, profile: Profile, sx: number, sz: number, row: VillageRow): number | null {
    const t = this.t;
    let tz = row.z;
    let tail = 0;
    if (row.site === SITE_VALLEY) {
      const s = valleyStart(t, row.k);
      const up = this.valleys.get(row.k);
      if (s === null || up === undefined || up === null) return null;
      tz = s.z;
      tail = up;
    }
    const ts = this.side(tz);
    if (ts === null) return null;
    this.need(tz);
    const at = this.arc(ts, tz);
    if (at === null) return null;
    if (row.site === SITE_HIGHWAY) tail = Math.abs(row.x - at.x);
    let head: number;
    if (townSide(this.data, sx, sz)) {
      const n = this.near;
      if (n === null || n.profile !== profile || Math.hypot(n.x - sx, n.z - sz) > HERE_FRESH) {
        this.ask(`near|${profile}`, function* (this: RoadTables) {
          this.near = { profile, x: sx, z: sz, to: yield* routeLengthsJob(graph, profile, sx, sz, [{ x: this.north.xs[0] as number, z: t.z1 }, { x: this.south.xs[0] as number, z: t.z0 }]) };
        }.bind(this));
      }
      if (n === null || n.profile !== profile || Math.hypot(n.x - sx, n.z - sz) > HERE_NEAR) return null;
      head = n.to[ts === this.north ? 0 : 1] as number;
    } else {
      const ps = this.side(sz);
      if (ps === null) return null;
      this.need(sz);
      const ap = this.arc(ps, sz);
      if (ap === null) return null;
      let across = 0;
      if (ps !== ts) {
        const p = this.portToPort(graph, profile);
        if (p === null) return null;
        across = p;
      }
      head = Math.abs(sx - ap.x) + (ps === ts ? Math.abs(ap.s - at.s) : ap.s + across + at.s);
      return head + tail;
    }
    return head + at.s + tail;
  }
}

const TABLES = new WeakMap<MapData, RoadTables>();

/** The distance tables of a map's data, made on first asking. */
export function roadTablesFor(data: MapData): RoadTables {
  let t = TABLES.get(data);
  if (t === undefined) {
    t = new RoadTables(data);
    TABLES.set(data, t);
  }
  return t;
}
