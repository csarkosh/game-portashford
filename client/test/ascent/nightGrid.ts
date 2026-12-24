import type { NightInput } from "../../src/sim/ascent/types";

/**
 * A street grid of cols x rows nodes (node = r * cols + c), `pitch` metres apart, with a lamp mid-edge on
 * every edge (none when `withLamps` is false). The dock lead comes in from 40 m below the bottom row to the
 * middle column's bottom node; home is that column's top node with a 20 m tail past it.
 */
export function grid(cols: number, rows: number, pitch: number, withLamps = true): NightInput {
  const nodes: { x: number; z: number }[] = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) nodes.push({ x: c * pitch, z: r * pitch });
  const edges: { a: number; b: number }[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (c + 1 < cols) edges.push({ a: r * cols + c, b: r * cols + c + 1 });
      if (r + 1 < rows) edges.push({ a: r * cols + c, b: (r + 1) * cols + c });
    }
  }
  const lamps = withLamps
    ? edges.map((e, i) => {
        const a = nodes[e.a]!;
        const b = nodes[e.b]!;
        return { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, edge: i, t: 0.5 };
      })
    : [];
  const col = Math.floor(cols / 2);
  const top = (rows - 1) * pitch;
  return {
    nodes, edges, lamps,
    dock: { lead: [col * pitch, -40, col * pitch, 0], node: col, edges: [] },
    home: { node: (rows - 1) * cols + col, tail: [col * pitch, top, col * pitch, top + 20], edges: [] },
  };
}

/** A 100 m street with three dead-end side streets at node 1: a junction whose lanterns all stand on dead ends. */
export function star(): NightInput {
  const nodes = [
    { x: 0, z: 0 }, { x: 0, z: 100 }, { x: 0, z: 200 }, { x: 0, z: 300 },
    { x: -200, z: 100 }, { x: 200, z: 140 }, { x: 200, z: 40 },
  ];
  const edges = [
    { a: 0, b: 1 }, { a: 1, b: 2 }, { a: 2, b: 3 },
    { a: 1, b: 4 }, { a: 1, b: 5 }, { a: 1, b: 6 },
  ];
  return {
    nodes, edges, lamps: [],
    dock: { lead: [0, -30, 0, 0], node: 0, edges: [] },
    home: { node: 3, tail: [0, 300, 0, 320], edges: [] },
  };
}

/** A single street: no node has three streets. */
export function line(): NightInput {
  const nodes = [0, 1, 2, 3, 4].map((i) => ({ x: 0, z: i * 60 }));
  const edges = [0, 1, 2, 3].map((i) => ({ a: i, b: i + 1 }));
  return { nodes, edges, lamps: [], dock: { lead: [0, -20, 0, 0], node: 0, edges: [] }, home: { node: 4, tail: [0, 240, 0, 250], edges: [] } };
}

/** A street whose only junction (node 5) is 500 m from the dock. */
export function farJunction(): NightInput {
  const nodes = [0, 1, 2, 3, 4, 5, 6].map((i) => ({ x: 0, z: i * 100 }));
  nodes.push({ x: 200, z: 500 }, { x: -200, z: 500 });
  const edges = [0, 1, 2, 3, 4, 5].map((i) => ({ a: i, b: i + 1 }));
  edges.push({ a: 5, b: 7 }, { a: 5, b: 8 });
  return { nodes, edges, lamps: [], dock: { lead: [0, 0], node: 0, edges: [] }, home: { node: 6, tail: [0, 600, 0, 610], edges: [] } };
}

/** The star, but the dock's lead runs up the street (edge 0) to node 1 and the home tail is said to run along edge 3 (a side street) so the home edges are tested too. */
export function starLead(): NightInput {
  const s0 = star();
  const n = { ...s0, nodes: [...s0.nodes, { x: -120, z: 220 }], edges: [...s0.edges, { a: 1, b: 7 }] };
  return { ...n, dock: { lead: [0, 10, 0, 100], node: 1, edges: [0] }, home: { node: 2, tail: [0, 200, 0, 300], edges: [3] } };
}

/** The star with home 30 m past the junction: its road home is a leg under 55 m. */
export function shortHome(): NightInput {
  const n = star();
  const nodes = n.nodes.map((p, i) => (i === 2 ? { x: 0, z: 130 } : p));
  return { ...n, nodes, home: { node: 2, tail: [0, 130, 0, 140], edges: [] } };
}

/** A street with one junction at node 1 that has a single side street (a long dead end): never three lanterns on two streets. */
export function oneSide(): NightInput {
  const nodes = [{ x: 0, z: 0 }, { x: 0, z: 100 }, { x: 0, z: 200 }, { x: 0, z: 300 }, { x: 300, z: 100 }];
  const edges = [{ a: 0, b: 1 }, { a: 1, b: 2 }, { a: 2, b: 3 }, { a: 1, b: 4 }];
  return { nodes, edges, lamps: [], dock: { lead: [0, -30, 0, 0], node: 0, edges: [] }, home: { node: 3, tail: [0, 300, 0, 310], edges: [] } };
}

/** Two junctions: node 1 has one dead-end side street of 200 m (it fails after drawing), node 2 has three (it works). */
export function twoJunctions(): NightInput {
  const nodes = [
    { x: 0, z: 0 }, { x: 0, z: 100 }, { x: 0, z: 200 }, { x: 0, z: 300 },
    { x: 200, z: 100 }, { x: -200, z: 200 }, { x: 200, z: 240 }, { x: 200, z: 160 },
  ];
  const edges = [
    { a: 0, b: 1 }, { a: 1, b: 2 }, { a: 2, b: 3 },
    { a: 1, b: 4 }, { a: 2, b: 5 }, { a: 2, b: 6 }, { a: 2, b: 7 },
  ];
  return { nodes, edges, lamps: [], dock: { lead: [0, -30, 0, 0], node: 0, edges: [] }, home: { node: 3, tail: [0, 300, 0, 310], edges: [] } };
}

/** A 7x7 grid with a lamp at both ends of every edge and one in the middle. */
export function gridEndLamps(): NightInput {
  const g = grid(7, 7, 50);
  const lamps = [...g.lamps];
  g.edges.forEach((e, i) => {
    const a = g.nodes[e.a]!;
    const b = g.nodes[e.b]!;
    lamps.push({ x: a.x, z: a.z, edge: i, t: 0 }, { x: b.x, z: b.z, edge: i, t: 1 });
  });
  return { ...g, lamps };
}
