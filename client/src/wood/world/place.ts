import { churchGround } from "../region.js";
import type { Point, Solid } from "../region.js";
import { apart, at, cellCentre, copy, D, segDist } from "./geom.js";
import { layoutArea } from "./layout.js";
import { HALF, buildNetwork } from "./paths.js";
import type { Network } from "./paths.js";
import { between, dist, KIND, stream } from "./rand.js";
import type {
  Area,
  AreaLayout,
  Gate,
  Mark,
  Path,
  Puzzle,
  Theme,
  ToolId,
  World,
} from "./types.js";
import { WORLD_GEN } from "./version.js";

export { cellCentre };

const THEMES: Theme[] = ["mill", "well", "lodge"];
const CELL = 6;
const GATE_HALF = 1.5;
const TRIES = 60;
const PATH_TRIES = 24;
// The three bands of a site's entrance distance from the tower: near, middle, far.
const BAND_LO = [75, 95, 120],
  BAND_HI = [90, 115, 140];
// Which site gets which band, six ways.
const PERMS: [number, number, number][] = [
  [0, 1, 2],
  [0, 2, 1],
  [1, 0, 2],
  [1, 2, 0],
  [2, 0, 1],
  [2, 1, 0],
];
const FIXED_DISTANCES = [85, 105, 130];
const tower: Point = { x: 0, z: 0 };

type Frame = { origin: Point; ahead: Point; right: Point };

function frameOf(bearing: number, distance: number): Frame {
  const ahead = D(bearing);
  return {
    origin: at(tower, ahead, distance),
    ahead: { x: ahead.x, z: ahead.z },
    right: { x: -ahead.z, z: ahead.x },
  };
}

function areaOf(f: Frame, layout: AreaLayout, i: number): Area {
  return {
    index: i,
    theme: THEMES[i],
    origin: f.origin,
    ahead: f.ahead,
    right: f.right,
    cell: CELL,
    layout,
  } as Area;
}

// Every area is clear of the other areas (the glade and the thicket's margins are the paths' business).
function areasFit(areas: Area[], glade: number): boolean {
  const cs = areas.map((a) => a.layout.cells.map((_, k) => cellCentre(a, k)));
  for (let i = 0; i < 3; i++) {
    for (const p of cs[i] as Point[]) {
      if (dist(p, tower) < glade + 12 + CELL) return false;
      for (let j = i + 1; j < 3; j++)
        for (const q of cs[j] as Point[])
          if (dist(p, q) < CELL * 2.5) return false;
    }
  }
  return true;
}

function line(a: Point, b: Point): Point[] {
  const n = Math.floor(dist(a, b) / 2.5) + 1,
    out: Point[] = [];
  for (let k = 0; k < n; k++)
    out.push({
      x: a.x + ((b.x - a.x) * k) / n,
      z: a.z + ((b.z - a.z) * k) / n,
    });
  out.push({ x: b.x, z: b.z });
  return out;
}

function chainOf(paths: Path[], site: number): Point[] {
  const out: Point[] = [];
  for (const p of paths)
    if (p.kind === "main" && p.site === site)
      p.line.forEach((q, k) => {
        if (out.length === 0 || k > 0) out.push(copy(q));
      });
  return out;
}

function cumOf(l: Point[]): number[] {
  const out = [0];
  for (let i = 1; i < l.length; i++)
    out.push((out[i - 1] as number) + dist(l[i - 1] as Point, l[i] as Point));
  return out;
}

// The point at arclength s on a line, and its unit tangent.
function along(l: Point[], cum: number[], s: number): { p: Point; t: Point } {
  let i = 1;
  while (i < l.length - 1 && (cum[i] as number) < s) i++;
  const a = l[i - 1] as Point,
    b = l[i] as Point;
  const len = (cum[i] as number) - (cum[i - 1] as number) || 1;
  const f = Math.max(0, Math.min(1, (s - (cum[i - 1] as number)) / len));
  return {
    p: { x: a.x + (b.x - a.x) * f, z: a.z + (b.z - a.z) * f },
    t: { x: (b.x - a.x) / len, z: (b.z - a.z) / len },
  };
}

function nearOtherPath(p: Point, paths: Path[], skip: (q: Path) => boolean, within: number): boolean {
  for (const q of paths) {
    if (skip(q)) continue;
    for (let i = 1; i < q.line.length; i++)
      if (segDist(p, q.line[i - 1] as Point, q.line[i] as Point) < within) return true;
  }
  return false;
}

// Poles: run i from church gate i across the glade, then beside main path i, then the main-path cell centres.
function polesFor(
  next: () => number,
  net: Network,
  paths: Path[],
  areas: Area[],
): Point[][] {
  const gates = net.gates;
  const doors: Point[] = [...gates];
  areas.forEach((a) =>
    a.layout.cells.forEach((c, k) =>
      c.edges.forEach((e, s) => {
        if (e === "entrance" || e === "locked" || e === "shortcut") {
          const dir = [a.ahead, a.right, { x: -a.ahead.x, z: -a.ahead.z }, { x: -a.right.x, z: -a.right.z }][s] as Point;
          doors.push(at(cellCentre(a, k), dir, CELL / 2));
        }
      }),
    ),
  );
  return areas.map((a, i) => {
    const out: Point[] = [];
    const g = gates[i] as Point;
    const mouth = at(tower, D(net.mouths[i] as number), net.glade);
    const len = dist(g, mouth);
    const dir = { x: (mouth.x - g.x) / len, z: (mouth.z - g.z) / len };
    for (let f = between(next, 10, 12); f < len - 3; f += between(next, 10, 12)) out.push(at(g, dir, f));
    const chain = chainOf(paths, i);
    const cum = cumOf(chain);
    const L = cum[cum.length - 1] as number;
    const side = next() < 0.5 ? -1 : 1;
    const own = (q: Path) => q.kind === "main" && q.site === i;
    for (let s = between(next, 12, 16); s < L - 10; s += between(next, 12, 16)) {
      for (let shift = 0; shift < 5; shift++) {
        const { p, t } = along(chain, cum, s + shift);
        const q = { x: p.x + -t.z * side * (HALF + 0.6), z: p.z + t.x * side * (HALF + 0.6) };
        if (dist(q, tower) < net.glade + 1) continue;
        if (nearOtherPath(q, paths, own, HALF + 0.9)) continue;
        out.push(q);
        break;
      }
    }
    const main = a.layout.main;
    for (let m = 1; m < main.length; m++) out.push(cellCentre(a, main[m] as number));
    return out.filter((p) => doors.every((q) => dist(p, q) >= 1.6));
  });
}

function treesFor(next: () => number, net: Network, poles: Point[][]): Solid[] {
  const out: Solid[] = [];
  const g = net.glade;
  const lines: [Point, Point][] = [];
  net.gates.forEach((gt, i) => lines.push([gt, at(tower, D(net.mouths[i] as number), g)]));
  const roadAt = at(tower, D(net.roadMouth), g);
  let nearest = net.gates[0] as Point;
  for (const gt of net.gates) if (dist(gt, roadAt) < dist(nearest, roadAt)) nearest = gt;
  lines.push([roadAt, nearest]);
  const mouths = lines.map((l) => l[1]).concat([roadAt]);
  const want = between(next, 8, 16);
  for (let n = 0; n < 900 && out.length < want; n++) {
    const x = (next() * 2 - 1) * g,
      z = (next() * 2 - 1) * g,
      r = 0.18 + 0.32 * next();
    const p = { x, z };
    const d = dist(p, tower);
    if (d < churchGround + 2.5 + r + 0.3 || d + r > g - 1) continue;
    if (lines.some((l) => segDist(p, l[0], l[1]) < 3 + r + 0.3)) continue;
    if (mouths.some((m) => dist(p, m) < 5)) continue;
    if (poles.some((run) => run.some((q) => dist(p, q) < r + 2.5))) continue;
    if (out.some((t) => dist(p, t) < t.r + r + 0.5)) continue;
    out.push({ x, z, r });
  }
  return out;
}

function nearLine(q: Point, l: Point[]): number {
  let m = Infinity;
  for (let i = 1; i < l.length; i++) m = Math.min(m, segDist(q, l[i - 1] as Point, l[i] as Point));
  return m;
}

function marksFor(next: () => number, paths: Path[]): Mark[] {
  const out: Mark[] = [];
  for (const p of paths) {
    const cum = cumOf(p.line);
    const L = cum[cum.length - 1] as number;
    if (L < 12) continue;
    const mine: Mark[] = [];
    let s = Math.min(between(next, 6, 12), Math.max(L / 2, 0));
    if (L - 5 < s) s = L / 2;
    while (s <= L - 5 || mine.length === 0) {
      let side = next() < 0.5 ? -1 : 1;
      let spot = p.line[0] as Point;
      let used = side;
      let sUsed = s;
      // on a tight bend the inner side falls nearer the line than the half-width: take the other side, or a step on
      for (let shift = 0; shift < 8; shift++) {
        sUsed = Math.min(L, s + shift * 1.5);
        const { p: q, t } = along(p.line, cum, sUsed);
        let ok = false;
        for (let k = 0; k < 2 && !ok; k++) {
          used = side;
          spot = { x: q.x + -t.z * side * HALF, z: q.z + t.x * side * HALF };
          ok = Math.abs(nearLine(spot, p.line) - HALF) <= 0.15;
          if (!ok) side = -side;
        }
        if (ok) break;
      }
      mine.push({
        at: spot,
        path: p.id,
        theme: p.theme,
        kind: between(next, 0, 3) as 0 | 1 | 2 | 3,
        side: used as -1 | 1,
      });
      s = sUsed + between(next, 15, 25);
    }
    if (mine.length >= 3 && mine.every((m) => m.kind === (mine[0] as Mark).kind))
      (mine[1] as Mark).kind = ((((mine[1] as Mark).kind + 1) % 4) as 0 | 1 | 2 | 3);
    out.push(...mine);
  }
  return out;
}

function puzzleFor(next: () => number, theme: Theme): Puzzle {
  const n = between(next, 2, 4) as 2 | 3 | 4;
  const which = between(next, 0, n - 1);
  if (theme === "mill") return { kind: "sluices", gates: n, fault: which };
  if (theme === "well")
    return { kind: "winch", pawls: n, fault: which, turns: 3 };
  return { kind: "trace", runs: n, line: which };
}

export function makeWorldWith(seed: number, tries: number, steps = 8): World {
  const s = seed >>> 0;
  const barred = between(stream(s, KIND.barred), 0, 2) as 0 | 1 | 2;
  const layouts = THEMES.map((t, i) =>
    layoutArea(s, t, { tool: i !== barred, barred: i === barred }),
  );
  const place = stream(s, KIND.place);
  const glade = between(stream(s, KIND.glade), 30, 38);

  let frames: Frame[] = [],
    areas: Area[] = [],
    net: Network | null = null;
  const tryNetwork = (fr: Frame[], bearings: number[], salt: number, count: number, forced: boolean): void => {
    const geo = fr.map((f, i) => areaOf(f, layouts[i] as AreaLayout, i));
    if (!areasFit(geo, glade)) return;
    for (let q = 0; q < count && !net; q++) {
      const made = buildNetwork(geo, bearings, glade, stream(s, KIND.paths, salt * 64 + q), forced);
      if (made) {
        net = made;
        frames = fr;
        areas = geo;
      }
    }
  };
  // Past the redraws, the areas a third of a turn apart at fixed distances, turned a sixteenth at a time.
  for (let t = 0; t < tries + steps && !net; t++) {
    const fallback = t >= tries;
    let bearings: number[], distances: number[];
    if (fallback) {
      const k = t - tries;
      bearings = [k % 16, (5 + k) % 16, (11 + k) % 16];
      distances = FIXED_DISTANCES;
    } else {
      bearings = [between(place, 0, 15), between(place, 0, 15), between(place, 0, 15)];
      const perm = PERMS[between(place, 0, 5)] as [number, number, number];
      distances = perm.map((b) => between(place, BAND_LO[b] as number, BAND_HI[b] as number));
      if (
        apart(bearings[0] as number, bearings[1] as number) < 4 ||
        apart(bearings[0] as number, bearings[2] as number) < 4 ||
        apart(bearings[1] as number, bearings[2] as number) < 4
      )
        continue;
    }
    tryNetwork(
      bearings.map((b, i) => frameOf(b, distances[i] as number)),
      bearings,
      fallback ? 100 + (t - tries) : t,
      PATH_TRIES,
      false,
    );
  }
  if (!net) {
    // Last resort, valid for every layout. No cell lies toward the church past the entrance row (v >= 0), and a
    // layout has at most 9 cells joined from the entrance, so a cell centre lies within 8.5 cells (51 m) of the
    // origin. At 85, 105 and 130 m, a third of a turn or more apart, the areas clear each other (the nearest
    // chord is 158 m, more than 2 * 51 + 15) and every cell clears the glade. The corridors are drawn on
    // streams of their own until one fits; the forced draw then keeps whatever corridors it found.
    const bearings = [0, 5, 11];
    const fr = bearings.map((b, i) => frameOf(b, FIXED_DISTANCES[i] as number));
    tryNetwork(fr, bearings, 200, 30, false);
    if (!net) tryNetwork(fr, bearings, 400, 60, true);
  }
  const made = net as Network | null;
  if (!made) throw new Error("no corridors fit");

  const pz = stream(s, KIND.puzzle);
  const worldAreas = frames.map((f, i) => {
    const open = i !== barred;
    const tool: ToolId | -1 = open ? ((i < barred ? i : i - 1) as ToolId) : -1;
    return {
      index: i as 0 | 1 | 2,
      theme: THEMES[i] as Theme,
      origin: f.origin,
      ahead: f.ahead,
      right: f.right,
      cell: CELL,
      layout: layouts[i] as AreaLayout,
      barred: !open,
      tool,
      puzzle: puzzleFor(pz, THEMES[i] as Theme),
    };
  }) as [Area, Area, Area];
  void areas;
  const gates: Gate[] = made.gates.map((p) => ({ at: p, half: GATE_HALF }));
  const roadPath = made.paths.find((p) => p.kind === "road") as Path;
  const roadMouth = at(tower, D(made.roadMouth), glade);
  let near = 0;
  for (let i = 1; i < 3; i++)
    if (dist(roadMouth, (gates[i] as Gate).at) < dist(roadMouth, (gates[near] as Gate).at)) near = i;
  const trails: Point[][] = [
    [...roadPath.line, ...line(roadMouth, (gates[near] as Gate).at).slice(1)].map(copy),
  ];
  worldAreas.forEach((a, i) => {
    const mouth = at(tower, D(made.mouths[i] as number), glade);
    trails.push([...line((gates[i] as Gate).at, mouth), ...chainOf(made.paths, i).slice(1)].map(copy));
    void a;
  });
  for (const p of made.paths)
    if (p.kind !== "road" && p.kind !== "main") trails.push(p.line.map(copy));

  const poles = polesFor(stream(s, KIND.trails), made, made.paths, worldAreas);
  const trees = treesFor(stream(s, KIND.trees), made, poles);
  const marks = marksFor(stream(s, KIND.marks), made.paths);

  let far = 0;
  for (const a of worldAreas)
    a.layout.cells.forEach((_, k) => {
      far = Math.max(far, dist(cellCentre(a, k), tower) + CELL * 0.7072);
    });
  for (const p of made.paths) for (const q of p.line) far = Math.max(far, dist(q, tower) + HALF);
  for (const j of made.junctions) far = Math.max(far, dist(j.at, tower) + j.r);
  const radius = far + 10;

  return {
    gen: WORLD_GEN,
    seed: s,
    radius,
    glade,
    half: HALF,
    tower: { x: 0, z: 0 },
    wall: churchGround,
    gates: gates as [Gate, Gate, Gate],
    start: copy(made.start),
    areas: worldAreas,
    barred,
    trails,
    paths: made.paths,
    junctions: made.junctions,
    marks,
    poles,
    trees,
  };
}

export function makeWorld(seed: number): World {
  return makeWorldWith(seed, TRIES);
}

// A short hash of every number in the world, rounded to 1e-6.
export function worldDigest(world: World): string {
  let h1 = 0x811c9dc5 | 0,
    h2 = 0x1b873593 | 0;
  const mix = (n: number) => {
    h1 = Math.imul(h1 ^ n, 16777619);
    h2 = Math.imul(h2 ^ (n + 0x9e3779b9), 0x85ebca6b);
    h2 ^= h2 >>> 13;
  };
  const feed = (v: unknown): void => {
    if (typeof v === "number") {
      const r = Math.round(v * 1e6);
      mix(r | 0);
      mix(Math.floor(r / 4294967296) | 0);
    } else if (typeof v === "string") {
      mix(v.length);
      for (let i = 0; i < v.length; i++) mix(v.charCodeAt(i));
    } else if (typeof v === "boolean") mix(v ? 1 : 0);
    else if (Array.isArray(v)) {
      mix(v.length);
      for (const x of v) feed(x);
    } else if (v && typeof v === "object") {
      for (const k of Object.keys(v)) {
        feed(k);
        feed((v as Record<string, unknown>)[k]);
      }
    }
  };
  feed(world);
  const hex = (n: number) => (n >>> 0).toString(16).padStart(8, "0");
  return hex(h1) + hex(h2);
}
