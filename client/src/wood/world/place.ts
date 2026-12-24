import { churchGround } from "../region.js";
import type { Point, Solid } from "../region.js";
import { at, cellCentre, copy, cumOf, D, segDist } from "./geom.js";
import { layoutArea } from "./layout.js";
import { HALF, buildNetwork, built } from "./paths.js";
import { searches } from "./route.js";
import { route } from "./walk.js";
import type { Doors } from "./walk.js";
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
const PATH_TRIES = 6;
// Past this many networks built and thrown away on drawn placements, a world goes to the fixed placement.
const BUILD_BUDGET = 60;
// The three bands of a site's entrance distance from the tower: near, middle, far.
const BAND_LO = [75, 95, 120],
  BAND_HI = [90, 115, 140];
// The gap triples allowed between the three bearings (a quarter turn or more each, at least two of them 5 or less).
const GAP_TRIPLES: [number, number, number][] = [
  [4, 4, 8],
  [4, 8, 4],
  [8, 4, 4],
  [4, 5, 7],
  [4, 7, 5],
  [5, 4, 7],
  [5, 7, 4],
  [7, 4, 5],
  [7, 5, 4],
  [5, 5, 6],
  [5, 6, 5],
  [6, 5, 5],
];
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

function chainOf(paths: Path[], site: number): Point[] {
  const out: Point[] = [];
  for (const p of paths)
    if (p.kind === "main" && p.site === site)
      p.line.forEach((q, k) => {
        if (out.length === 0 || k > 0) out.push(copy(q));
      });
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

// The arclength along a line of the point nearest to q.
function projS(l: Point[], cum: number[], q: Point): number {
  let best = Infinity,
    bs = 0;
  for (let i = 1; i < l.length; i++) {
    const p0 = l[i - 1] as Point,
      p1 = l[i] as Point;
    const dx = p1.x - p0.x,
      dz = p1.z - p0.z;
    const len2 = dx * dx + dz * dz || 1;
    const f = Math.max(0, Math.min(1, ((q.x - p0.x) * dx + (q.z - p0.z) * dz) / len2));
    const d = dist(q, { x: p0.x + dx * f, z: p0.z + dz * f });
    if (d < best) {
      best = d;
      bs = (cum[i - 1] as number) + f * Math.sqrt(len2);
    }
  }
  return bs;
}

// Poles: run i from church gate i across the glade, then beside main path i (always clear of every path's centre line
// and of every junction, 10 to 18 m apart along the run, or up to 26 m across a junction), then the main-path cell centres.
function polesFor(next: () => number, net: Network, paths: Path[], areas: Area[]): Point[][] {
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
  const clear = (q: Point): boolean => {
    for (const p of paths)
      for (let i = 1; i < p.line.length; i++)
        if (segDist(q, p.line[i - 1] as Point, p.line[i] as Point) < HALF + 0.45) return false;
    for (const j of net.junctions) if (dist(q, j.at) < j.r + 0.05) return false;
    return doors.every((d) => dist(q, d) >= 1.6);
  };
  return areas.map((a, i) => {
    const g = gates[i] as Point;
    const chain = chainOf(paths, i);
    const run = [copy(g), ...chain];
    const cum = cumOf(run);
    const L = cum[cum.length - 1] as number;
    const lead = dist(g, chain[0] as Point);
    const out: Point[] = [];
    const side = next() < 0.5 ? -1 : 1;
    const spots = (sc: number): Point[] => {
      const { p, t } = along(run, cum, sc);
      if (sc < lead - 4) return [p];
      const o = HALF + 0.8;
      return [
        [side, o],
        [-side, o],
        [side, o + 0.9],
        [-side, o + 0.9],
      ].map(([sd, off]) => ({ x: p.x - t.z * (sd as number) * (off as number), z: p.z + t.x * (sd as number) * (off as number) }));
    };
    let prev = -1;
    let first = true;
    for (;;) {
      const target = first ? between(next, 10, 12) : prev + between(next, 12, 16);
      if (target > L - 8) break;
      let got: Point | null = null,
        gotS = 0;
      const tryAt = (sc: number, lo: number, hi: number): void => {
        if (got || sc < 0 || sc > L - 4) return;
        for (const q of spots(sc)) {
          const ps = projS(run, cum, q);
          if (!first && (ps - prev < lo || ps - prev > hi)) continue;
          if (!first && ps < prev) continue;
          if (sc >= lead - 4 && dist(q, tower) < net.glade + 1) continue;
          if (!clear(q)) continue;
          got = q;
          gotS = ps;
          return;
        }
      };
      for (const d of [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5]) tryAt(target + d, 10.4, 17.6);
      if (!got) for (let e = 18; e <= 25; e += 1) tryAt(prev + e, 17.6, 25.6);
      if (!got) break;
      out.push(got);
      prev = gotS;
      first = false;
    }
    const main = a.layout.main;
    for (let m = 1; m < main.length; m++) {
      const c = cellCentre(a, main[m] as number);
      if (doors.every((q) => dist(c, q) >= 1.6)) out.push(c);
    }
    return out;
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
    let prevS = -100;
    let s = Math.min(between(next, 6, 12), Math.max(L / 2, 0));
    if (L - 5 < s) s = L / 2;
    while (s <= L - 5 || mine.length === 0) {
      let found: { spot: Point; side: -1 | 1; ps: number } | null = null;
      // on a tight bend the inner side falls nearer the line than the half-width: take the other side, or a step on
      for (const d of [0, 1, -1, 2, -2, 3, -3, 4, -4, 6, -6]) {
        const sc = Math.max(0, Math.min(L, s + d));
        const { p: q, t } = along(p.line, cum, sc);
        const first = next() < 0.5 ? -1 : 1;
        for (const side of [first, -first] as (-1 | 1)[]) {
          const spot = { x: q.x + -t.z * side * HALF, z: q.z + t.x * side * HALF };
          if (Math.abs(nearLine(spot, p.line) - HALF) > 0.15) continue;
          const ps = projS(p.line, cum, spot);
          if (mine.length > 0 && (ps - prevS < 13.5 || ps - prevS > 26.5)) continue;
          found = { spot, side, ps };
          break;
        }
        if (found) break;
      }
      if (!found) {
        s += 2;
        if (s > L - 5 && mine.length > 0) break;
        if (s > L) break;
        continue;
      }
      mine.push({
        at: found.spot,
        path: p.id,
        theme: p.theme,
        kind: between(next, 0, 3) as 0 | 1 | 2 | 3,
        side: found.side,
      });
      prevS = found.ps;
      s = found.ps + between(next, 17, 23);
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

// The owner's ruling: an opened shortcut gate is the short run home. From the break, the far end of the site, the way to
// the church through the opened gate is shorter than through the entrance, by at least 10 m or a tenth of it, at every
// site. The same `route` the walking tests measure it with.
const SAVES = 10,
  SAVES_SHARE = 0.1;
function shortcutsBad(w: World): number[] {
  const run = (from: Point, doors: Doors): number => {
    const r = route(w, doors, from, w.tower);
    // no way at all is no way home: -1
    if (r.length === 0) return -1;
    let sum = 0,
      a = from;
    for (const b of r) {
      sum += dist(a, b);
      a = b;
    }
    return sum;
  };
  const bad: number[] = [];
  for (const area of w.areas) {
    const from = cellCentre(area, area.layout.main[area.layout.main.length - 1] as number);
    const shut = run(from, { gates: 3, done: 0 });
    const open = run(from, { gates: 3, done: 1 << area.index });
    const saved = shut - open;
    if (shut < 0 || open < 0 || !(saved >= SAVES || saved >= SAVES_SHARE * shut) || saved <= 1e-6) bad.push(area.index);
  }
  return bad;
}

// A site whose opened shortcut keeps missing the bar this many builds running has a layout that cannot pay on these
// placements (a gate beside a short way out): that site alone is drawn again, up to LAYOUT_REDRAWS times.
const LAYOUT_PATIENCE = 3;
const LAYOUT_REDRAWS = 12;
// and this many builds in a row (since the last redraw) that find no network draw a site again whichever it was.
const LAYOUT_IDLE = 8;
const layoutSeed = (s: number, redraw: number): number => {
  let x = s >>> 0;
  for (let k = 0; k < redraw; k++) x = (Math.imul(x ^ 0x5bd1e995, 0x85ebca6b) + k + 1) >>> 0;
  return x;
};

// What the last world cost to make: networks built, and searches run in them.
// `phase` is where the world was found (drawn placements, the ladder of fixed ones, or the last resort) and `redraws`
// how many layouts were drawn again on the way.
export const lastWorld = { builds: 0, searches: 0, forced: false, chained: 0, phase: "drawn" as "drawn" | "ladder" | "last", redraws: 0 };

// One seed's whole ladder of draws, or null when every draw of it fails. `dead` makes it fail without drawing (for tests).
function drawWorld(s: number, tries: number, steps: number, forcedOnly: boolean, dead: boolean): World | null {
  lastWorld.forced = false;
  const barred = between(stream(s, KIND.barred), 0, 2) as 0 | 1 | 2;
  const redraws = [0, 0, 0];
  const misses = [0, 0, 0];
  let idle = 0,
    turn = 0;
  const layoutOf = (i: number): AreaLayout =>
    layoutArea(layoutSeed(s, redraws[i] as number), THEMES[i] as Theme, { tool: i !== barred, barred: i === barred });
  const layouts = THEMES.map((_, i) => layoutOf(i));
  const place = stream(s, KIND.place);
  const glade = between(stream(s, KIND.glade), 30, 38);

  // The world a network makes on a placement: its poles, trees and marks drawn, its radius measured.
  const worldOf = (frames: Frame[], made: Network): World => {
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
    const gates: Gate[] = made.gates.map((p) => ({ at: p, half: GATE_HALF }));
    const poles = polesFor(stream(s, KIND.poles), made, made.paths, worldAreas);
    const trees = treesFor(stream(s, KIND.trees), made, poles);
    const marks = marksFor(stream(s, KIND.marks), made.paths);

    // the true farthest point of anything laid out: every corner of every cell (a cell is CELL across and along)
    let far = 0;
    for (const a of worldAreas)
      a.layout.cells.forEach((_, k) => {
        const c = cellCentre(a, k);
        for (const [u, v] of [
          [-1, -1],
          [-1, 1],
          [1, -1],
          [1, 1],
        ] as [number, number][]) {
          const q = {
            x: c.x + a.right.x * u * (CELL / 2) + a.ahead.x * v * (CELL / 2),
            z: c.z + a.right.z * u * (CELL / 2) + a.ahead.z * v * (CELL / 2),
          };
          far = Math.max(far, dist(q, tower));
        }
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
      paths: made.paths,
      junctions: made.junctions,
      marks,
      poles,
      trees,
    };
  };

  let world: World | null = null;
  const tryNetwork = (fr: Frame[], bearings: number[], salt: number, count: number, forced: boolean, relaxed = false): void => {
    const geoOf = (): Area[] => fr.map((f, i) => areaOf(f, layouts[i] as AreaLayout, i));
    let geo = geoOf();
    if (dead || !areasFit(geo, glade)) return;
    const redraw = (i: number): boolean => {
      if ((redraws[i] as number) >= LAYOUT_REDRAWS) return false;
      misses[i] = 0;
      redraws[i] = (redraws[i] as number) + 1;
      layouts[i] = layoutOf(i);
      idle = 0;
      return true;
    };
    for (let q = 0; q < count && !world; q++) {
      const made = buildNetwork(
        geo,
        bearings,
        glade,
        stream(s, KIND.paths, salt * 64 + q),
        forced,
        stream(s, KIND.dense, salt * 64 + q),
        salt >= 100,
        relaxed,
      );
      let again = false;
      if (made) {
        const w = worldOf(fr, made);
        const bad = shortcutsBad(w);
        if (bad.length === 0) {
          world = w;
          lastWorld.phase = salt < 100 ? "drawn" : salt < 200 ? "ladder" : "last";
        }
        else for (const i of bad) if (++(misses[i] as number) >= LAYOUT_PATIENCE && redraw(i)) again = true;
      }
      // builds that find no network at all, whatever the placement, point at a layout the corridors cannot be drawn round:
      // after LAYOUT_IDLE of them a site is drawn again, each in turn, passing over a site that has used up its redraws
      if (!made && ++idle >= LAYOUT_IDLE)
        for (let k = 0; k < 3 && !again; k++) if (redraw(turn++ % 3)) again = true;
      if (again) {
        geo = geoOf();
        if (!areasFit(geo, glade)) return;
      }
    }
  };
  // Past the redraws, the areas a third of a turn apart at fixed distances, turned a sixteenth at a time.
  for (let t = 0; t < tries + steps && !world; t++) {
    if (t < tries && built.count >= BUILD_BUDGET) t = tries;
    const fallback = t >= tries;
    let bearings: number[], distances: number[];
    if (fallback) {
      const k = t - tries;
      bearings = [k % 16, (4 + k) % 16, (8 + k) % 16];
      distances = FIXED_DISTANCES;
    } else {
      // the gaps round the tower, in sixteenths of a turn, drawn from one table
      const g = GAP_TRIPLES[between(place, 0, GAP_TRIPLES.length - 1)] as [number, number, number];
      const b0 = between(place, 0, 15);
      bearings = [b0, (b0 + g[0]) % 16, (b0 + g[0] + g[1]) % 16];
      const perm = (PERMS[between(place, 0, 5)] as [number, number, number]).slice() as [number, number, number];
      distances = perm.map((b) => between(place, BAND_LO[b] as number, BAND_HI[b] as number));
    }
    tryNetwork(
      bearings.map((b, i) => frameOf(b, distances[i] as number)),
      bearings,
      fallback ? 100 + (t - tries) : t,
      PATH_TRIES,
      false,
    );
  }
  if (!world) {
    // Last resort, valid for every layout. No cell lies toward the church past the entrance row (v >= 0), and a
    // layout has at most 9 cells joined from the entrance, so a cell centre lies within 8.5 cells (51 m) of the
    // origin. At 85, 105 and 130 m, a third of a turn or more apart, the areas clear each other (the nearest
    // chord is 135 m, more than 2 * 51 + 15) and every cell clears the glade. The corridors are drawn on
    // streams of their own until one fits; the forced draw then keeps whatever corridors it found.
    const bearings = [0, 4, 8];
    const fr = bearings.map((b, i) => frameOf(b, FIXED_DISTANCES[i] as number));
    if (!forcedOnly) tryNetwork(fr, bearings, 200, 30, false);
    lastWorld.forced = !world;
    if (!world) tryNetwork(fr, bearings, 400, 120, true);
    // and when even that finds nothing, a forced draw that needs neither four loops nor the required links
    if (!world) tryNetwork(fr, bearings, 500, 60, true, true);
  }
  lastWorld.redraws = redraws.reduce((a, b) => a + b, 0);
  lastWorld.builds = built.count;
  lastWorld.searches = searches.count;
  return world;
}

// How many more seeds of the chain a world may be taken from when every draw of the asked seed fails.
const CHAIN = 8;
const nextSeed = (s: number): number => (Math.imul(s, 0x9e3779b1) + 1) >>> 0;

// `forcedOnly` goes straight to the last resort's forced draw, which the other draws seldom or never reach (for tests).
// `dead` is the number of leading seeds of the chain whose every draw is made to fail (for tests).
export function makeWorldWith(seed: number, tries: number, steps = 8, forcedOnly = false, dead = 0): World {
  const asked = seed >>> 0;
  built.count = 0;
  searches.count = 0;
  let s = asked;
  for (let link = 0; link <= CHAIN; link++) {
    const w = drawWorld(s, tries, steps, forcedOnly, link < dead);
    if (w) {
      // the world of the chain's seed, handed out under the seed that was asked for
      w.seed = asked;
      lastWorld.chained = link;
      return w;
    }
    s = nextSeed(s);
  }
  // Unreachable in practice: the forced draw no longer needs a loop or a link, and fails only when a main path, the
  // road or a shortcut-free layout cannot be drawn in 24 tries, which no one of the 501 tested seeds has come near;
  // for all nine seeds of a chain to do so at once is not believed to happen.
  throw new Error("no corridors fit");
}

export function makeWorld(seed: number): World {
  return makeWorldWith(seed, TRIES);
}

// The fields of each kind of object in a world, in the order the digest reads them (a table, so that no object's keys
// are enumerated).
const FIELDS: Record<string, string[]> = {
  point: ["x", "z"],
  solid: ["x", "z", "r"],
  world: ["gen", "seed", "radius", "glade", "half", "tower", "wall", "gates", "start", "areas", "barred", "paths", "junctions", "marks", "poles", "trees"],
  gate: ["at", "half"],
  area: ["index", "theme", "origin", "ahead", "right", "cell", "layout", "barred", "tool", "puzzle"],
  layout: ["cells", "main", "record", "tool", "locked", "shortcut"],
  cell: ["u", "v", "role", "edges"],
  sided: ["cell", "side"],
  sluices: ["kind", "gates", "fault"],
  winch: ["kind", "pawls", "fault", "turns"],
  trace: ["kind", "runs", "line"],
  path: ["id", "kind", "theme", "site", "line", "from", "to", "length"],
  junction: ["id", "kind", "at", "r"],
  mark: ["at", "path", "theme", "kind", "side"],
};
function keysOf(v: object): string[] {
  const has = (k: string): boolean => k in v;
  const kind = (v as { kind?: string }).kind;
  let which: string | null = null;
  if (has("gen")) which = "world";
  else if (has("index")) which = "area";
  else if (has("cells")) which = "layout";
  else if (has("role")) which = "cell";
  else if (kind === "sluices" || kind === "winch" || kind === "trace") which = kind;
  else if (has("length")) which = "path";
  else if (has("half")) which = "gate";
  else if (has("path")) which = "mark";
  else if (has("id")) which = "junction";
  else if (has("side")) which = "sided";
  else if (has("r")) which = "solid";
  else if (has("x")) which = "point";
  if (which === null) throw new Error("worldDigest: an object of no known kind");
  return FIELDS[which] as string[];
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
      for (const k of keysOf(v)) {
        feed(k);
        feed((v as Record<string, unknown>)[k]);
      }
    }
  };
  feed(world);
  const hex = (n: number) => (n >>> 0).toString(16).padStart(8, "0");
  return hex(h1) + hex(h2);
}
