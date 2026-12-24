import type { NightInput } from "./types";

type Nodes = NightInput["nodes"];
type Edges = NightInput["edges"];

/** The length of one edge, from node coordinates. */
export function edgeLen(nodes: Nodes, edges: Edges, e: number): number {
  const a = nodes[edges[e]!.a]!;
  const b = nodes[edges[e]!.b]!;
  const dx = a.x - b.x;
  const dz = a.z - b.z;
  return Math.sqrt(dx * dx + dz * dz);
}

/** The length of a polyline of x,z pairs. */
export function polyLen(pts: readonly number[]): number {
  let s = 0;
  for (let i = 2; i < pts.length; i += 2) {
    const dx = pts[i]! - pts[i - 2]!;
    const dz = pts[i + 1]! - pts[i - 1]!;
    s += Math.sqrt(dx * dx + dz * dz);
  }
  return s;
}

/** For each node, the edges that touch it, in ascending edge order. */
export function adjacency(nodeCount: number, edges: Edges): number[][] {
  const adj: number[][] = [];
  for (let i = 0; i < nodeCount; i++) adj.push([]);
  for (let e = 0; e < edges.length; e++) {
    adj[edges[e]!.a]!.push(e);
    if (edges[e]!.b !== edges[e]!.a) adj[edges[e]!.b]!.push(e);
  }
  return adj;
}

export type Paths = {
  readonly dist: number[];
  readonly prevNode: number[];
  readonly prevEdge: number[];
  /** The first edge out of the source on the way to each node (-1 for the source and unreached nodes). */
  readonly arm: number[];
};

/**
 * Shortest paths from `src`. `cost(edge, length)` gives an edge's cost, or a negative number to leave it out.
 * A plain array scan: ties go to the lower node index, and an edge only improves a node when strictly shorter.
 */
export function shortest(nodes: Nodes, edges: Edges, adj: readonly (readonly number[])[], src: number, cost: (e: number, len: number) => number): Paths {
  const n = nodes.length;
  const dist: number[] = [];
  const prevNode: number[] = [];
  const prevEdge: number[] = [];
  const arm: number[] = [];
  const done: boolean[] = [];
  for (let i = 0; i < n; i++) {
    dist.push(Infinity);
    prevNode.push(-1);
    prevEdge.push(-1);
    arm.push(-1);
    done.push(false);
  }
  dist[src] = 0;
  for (;;) {
    let u = -1;
    let best = Infinity;
    for (let i = 0; i < n; i++) {
      if (!done[i] && dist[i]! < best) {
        best = dist[i]!;
        u = i;
      }
    }
    if (u < 0) break;
    done[u] = true;
    for (const e of adj[u]!) {
      const v = edges[e]!.a === u ? edges[e]!.b : edges[e]!.a;
      if (done[v]) continue;
      const c = cost(e, edgeLen(nodes, edges, e));
      if (c < 0) continue;
      const nd = dist[u]! + c;
      if (nd < dist[v]!) {
        dist[v] = nd;
        prevNode[v] = u;
        prevEdge[v] = e;
        arm[v] = u === src ? e : arm[u]!;
      }
    }
  }
  return { dist, prevNode, prevEdge, arm };
}

/** The nodes (and the edges between them) from the source to `to`, source first. */
export function route(p: Paths, to: number): { nodes: number[]; edges: number[] } {
  const ns: number[] = [];
  const es: number[] = [];
  let v = to;
  while (v >= 0) {
    ns.push(v);
    if (p.prevEdge[v]! >= 0) es.push(p.prevEdge[v]!);
    v = p.prevNode[v]!;
  }
  ns.reverse();
  es.reverse();
  return { nodes: ns, edges: es };
}
