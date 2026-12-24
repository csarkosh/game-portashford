import { between, KIND, pick, stream } from "./rand.js";
import type { AreaLayout, Cell, Edge, Role, Side, Theme } from "./types.js";

const DU: [number, number, number, number] = [0, 1, 0, -1];
const DV: [number, number, number, number] = [1, 0, -1, 0];
const SIDES: Side[] = [0, 1, 2, 3];
// How many cells along the front from the entrance cell a shortcut gate stands at least.
const GATE_ALONG = 2;
const THEMES: Theme[] = ["mill", "well", "lodge"];

type Pos = { u: number; v: number };
type Plan = {
  pos: Pos[];
  links: [number, number][];
  main: number[];
  record: number;
  tool: number;
  barred: boolean;
  roles: Role[];
  shortcut: { cell: number; side: Side };
};

const P = (pos: Pos[], i: number): Pos => pos[i] as Pos;
const at = (pos: Pos[], u: number, v: number) => {
  for (let i = 0; i < pos.length; i++)
    if (P(pos, i).u === u && P(pos, i).v === v) return i;
  return -1;
};
const sideOf = (du: number, dv: number): Side =>
  du === 0 ? (dv > 0 ? 0 : 2) : du > 0 ? 1 : 3;
const linked = (links: [number, number][], a: number, b: number) =>
  links.some((l) => (l[0] === a && l[1] === b) || (l[0] === b && l[1] === a));
// An area's front is its entrance row: no cell lies toward the church past it, so the way in stays open ground.
const free = (pos: Pos[], u: number, v: number) => v >= 0 && at(pos, u, v) < 0;

function finish(p: Plan): AreaLayout {
  const { pos, links, main } = p;
  const first = main[0] as number;
  const locked: { cell: number; side: Side }[] = [];
  const lockedLinks: [number, number][] = [];
  if (p.barred) {
    const a = main[main.length - 2] as number,
      b = main[main.length - 1] as number;
    locked.push({ cell: first, side: 2 });
    locked.push({
      cell: a,
      side: sideOf(P(pos, b).u - P(pos, a).u, P(pos, b).v - P(pos, a).v),
    });
    lockedLinks.push([a, b]);
  }
  const cells: Cell[] = pos.map((c, i) => {
    const edges: Edge[] = SIDES.map((s) => {
      const n = at(pos, c.u + DU[s], c.v + DV[s]);
      if (n < 0) return "wall";
      if (!linked(links, i, n)) return "wall";
      return linked(lockedLinks, i, n) ? "locked" : "open";
    });
    return {
      u: c.u,
      v: c.v,
      role: p.roles[i] as Role,
      edges: edges as Cell["edges"],
    };
  });
  (cells[first] as Cell).edges[2] = p.barred ? "locked" : "entrance";
  (cells[p.shortcut.cell] as Cell).edges[p.shortcut.side] = "shortcut";
  return {
    cells,
    main,
    record: p.record,
    tool: p.tool,
    locked,
    shortcut: p.shortcut,
  };
}

// A shape that is always valid, for the rare seed whose draws cannot be placed: the main goes along the front to the break,
// whose gate faces the church three cells along from the entrance; the loop lies behind the main (the record on it), and the
// tool, when there is one, on a spur off the entrance cell, so the break stays a dead end.
export function fixed(tool: boolean, barred: boolean): AreaLayout {
  const pos: Pos[] = [
    { u: 0, v: 0 },
    { u: 1, v: 0 },
    { u: 2, v: 0 },
    { u: 3, v: 0 },
    { u: 1, v: 1 },
    { u: 2, v: 1 },
  ];
  const links: [number, number][] = [
    [0, 1],
    [1, 2],
    [2, 3],
    [1, 4],
    [4, 5],
    [5, 2],
  ];
  const roles: Role[] = ["entrance", "passage", "passage", "break", "passage", "record"];
  if (tool) {
    pos.push({ u: 0, v: 1 });
    links.push([0, 6]);
    roles.push("tool");
  }
  return finish({
    pos,
    links,
    main: [0, 1, 2, 3],
    record: 5,
    tool: tool ? 6 : -1,
    barred,
    roles,
    shortcut: { cell: 3, side: 2 },
  });
}

function attempt(
  next: () => number,
  tool: boolean,
  barred: boolean,
): AreaLayout | null {
  const extraTool = tool ? 1 : 0;
  const total = between(next, 6, 9);
  const len = between(next, 3, Math.min(5, total - 1 - extraTool));
  const pos: Pos[] = [{ u: 0, v: 0 }];
  const links: [number, number][] = [];
  for (let i = 1; i < len; i++) {
    const last = P(pos, i - 1);
    const options = SIDES.filter((s) =>
      free(pos, last.u + DU[s], last.v + DV[s]),
    );
    if (options.length === 0) return null;
    const s = pick(next, options);
    pos.push({ u: last.u + DU[s], v: last.v + DV[s] });
    links.push([i - 1, i]);
  }
  const main: number[] = [];
  for (let i = 0; i < len; i++) main.push(i);
  const grow = (parents: number[]) => {
    const options: [number, Side][] = [];
    for (const parent of parents)
      for (const s of SIDES)
        if (free(pos, P(pos, parent).u + DU[s], P(pos, parent).v + DV[s]))
          options.push([parent, s]);
    if (options.length === 0) return -1;
    const [parent, s] = pick(next, options);
    pos.push({ u: P(pos, parent).u + DU[s], v: P(pos, parent).v + DV[s] });
    links.push([parent, pos.length - 1]);
    return pos.length - 1;
  };
  const record = grow(main.slice(0, len - 1));
  if (record < 0) return null;
  let toolCell = -1;
  if (tool) {
    toolCell = grow(main.slice(0, len - 1));
    if (toolCell < 0) return null;
  }
  const nonBreak: number[] = [];
  while (pos.length < total) {
    nonBreak.length = 0;
    for (let i = 0; i < pos.length; i++) if (i !== len - 1) nonBreak.push(i);
    if (grow(nonBreak) < 0) return null;
  }
  // The one loop: a passage between two neighbouring cells that are not yet joined. The break stays a dead end.
  const pairs: [number, number][] = [];
  for (let i = 0; i < pos.length; i++)
    for (let j = i + 1; j < pos.length; j++) {
      if (i === len - 1 || j === len - 1) continue;
      const near =
        Math.abs(P(pos, i).u - P(pos, j).u) +
          Math.abs(P(pos, i).v - P(pos, j).v) ===
        1;
      if (near && !linked(links, i, j)) pairs.push([i, j]);
    }
  if (pairs.length === 0) return null;
  links.push(pick(next, pairs));
  // The record and the tool stay on different side branches: off the main path, their rooms are never joined.
  if (tool) {
    const reach = [record];
    for (let k = 0; k < reach.length; k++)
      for (const l of links)
        for (const [a, b] of [
          [l[0], l[1]],
          [l[1], l[0]],
        ] as [number, number][])
          if (a === reach[k] && b >= len && !reach.includes(b)) reach.push(b);
    if (reach.includes(toolCell)) return null;
  }
  const roles: Role[] = [];
  for (let i = 0; i < pos.length; i++) {
    if (i === 0) roles.push("entrance");
    else if (i === len - 1) roles.push("break");
    else if (i === record) roles.push("record");
    else if (i === toolCell) roles.push("tool");
    else {
      const degree = links.filter((l) => l[0] === i || l[1] === i).length;
      roles.push(
        pick(
          next,
          degree >= 2
            ? (["passage", "small", "large"] as const)
            : (["dead", "small", "large"] as const),
        ),
      );
    }
  }
  // The shortcut leaves the area from the break, or from a cell beside it, and always toward the church: it is the short
  // way home, and a gate on any other side must wrap the site. A gate on a cell beside the entrance gains nothing over the
  // entrance either, so the cell lies GATE_ALONG cells or more along the front from the entrance cell. A layout with no
  // such gate is thrown away.
  const brk = len - 1;
  const outer = (cell: number) =>
    SIDES.filter(
      (s) =>
        at(pos, P(pos, cell).u + DU[s], P(pos, cell).v + DV[s]) < 0 &&
        !(cell === 0 && s === 2),
    ).map((s): { cell: number; side: Side } => ({ cell, side: s }));
  let options = outer(brk);
  for (let i = 0; i < pos.length; i++) if (linked(links, i, brk)) options = options.concat(outer(i));
  const towards = options.filter((o) => o.side === 2 && Math.abs(P(pos, o.cell).u) >= GATE_ALONG);
  if (towards.length === 0) return null;
  const shortcut = pick(next, towards);
  return finish({
    pos,
    links,
    main,
    record,
    tool: toolCell,
    barred,
    roles,
    shortcut,
  });
}

export function layoutArea(
  seed: number,
  theme: Theme,
  opts: { tool: boolean; barred: boolean },
): AreaLayout {
  const next = stream(seed >>> 0, KIND.layout, THEMES.indexOf(theme));
  for (let i = 0; i < 120; i++) {
    const layout = attempt(next, opts.tool, opts.barred);
    if (layout) return layout;
  }
  return fixed(opts.tool, opts.barred);
}

// The same string for a layout, a turned copy and a mirrored copy.
export function shapeKey(layout: AreaLayout): string {
  const turns: ((u: number, v: number) => [number, number])[] = [
    (u, v) => [u, v],
    (u, v) => [-v, u],
    (u, v) => [-u, -v],
    (u, v) => [v, -u],
  ];
  let best = "";
  for (const mirror of [false, true]) {
    for (const turn of turns) {
      const move = (u: number, v: number) => turn(mirror ? -u : u, v);
      const sideMap = (s: Side) => {
        const [du, dv] = move(DU[s], DV[s]);
        return sideOf(du, dv);
      };
      const moved = layout.cells.map((c) => {
        const [u, v] = move(c.u, c.v);
        const edges: string[] = ["", "", "", ""];
        for (const s of SIDES) edges[sideMap(s)] = c.edges[s];
        return { u, v, role: c.role, edges };
      });
      let minU = Infinity,
        minV = Infinity;
      for (const c of moved) {
        minU = Math.min(minU, c.u);
        minV = Math.min(minV, c.v);
      }
      moved.sort((a, b) => a.v - b.v || a.u - b.u);
      const key = moved
        .map(
          (c) => `${c.u - minU},${c.v - minV},${c.role},${c.edges.join(".")}`,
        )
        .join(";");
      if (best === "" || key < best) best = key;
    }
  }
  return best;
}
