import { churchGround } from "../region.js";
import type { Point, Solid } from "../region.js";
import { layoutArea } from "./layout.js";
import { between, dist, KIND, stream } from "./rand.js";
import type {
  Area,
  AreaLayout,
  Gate,
  Puzzle,
  Theme,
  ToolId,
  World,
} from "./types.js";
import { WORLD_GEN } from "./version.js";

const THEMES: Theme[] = ["mill", "well", "lodge"];
const CELL = 6;
const RADIUS = 66;
const SPARE = 6;
const GATE_HALF = 1.5;
const RING = churchGround + 6;
const TRIES = 60;
const FAR = 32,
  SMIN = 22,
  SMAX = 44;
const DMIN = 18,
  DMAX = 26;

// Sixteen directions a sixteenth of a turn apart; index 0 points along +z, then clockwise.
const C = 0.9238795325112867,
  S = 0.3826834323650898,
  H = 0.7071067811865476;
const DIRS: Point[] = [
  { x: 0, z: 1 },
  { x: S, z: C },
  { x: H, z: H },
  { x: C, z: S },
  { x: 1, z: 0 },
  { x: C, z: -S },
  { x: H, z: -H },
  { x: S, z: -C },
  { x: 0, z: -1 },
  { x: -S, z: -C },
  { x: -H, z: -H },
  { x: -C, z: -S },
  { x: -1, z: 0 },
  { x: -C, z: S },
  { x: -H, z: H },
  { x: -S, z: C },
];
const D = (i: number): Point => DIRS[((i % 16) + 16) % 16] as Point;
const apart = (a: number, b: number) => {
  const k = Math.abs(a - b);
  return Math.min(k, 16 - k);
};
const at = (o: Point, dir: Point, f: number): Point => ({
  x: o.x + dir.x * f,
  z: o.z + dir.z * f,
});
const tower: Point = { x: 0, z: 0 };

type Frame = { origin: Point; ahead: Point; right: Point };

export function cellCentre(area: Area, cell: number): Point {
  const c = area.layout.cells[cell] as AreaLayout["cells"][number];
  const along = (c.v + 0.5) * area.cell,
    across = c.u * area.cell;
  return {
    x: area.origin.x + area.right.x * across + area.ahead.x * along,
    z: area.origin.z + area.right.z * across + area.ahead.z * along,
  };
}

function frameOf(bearing: number, distance: number): Frame {
  const ahead = D(bearing);
  return {
    origin: at(tower, ahead, distance),
    ahead: { x: ahead.x, z: ahead.z },
    right: { x: -ahead.z, z: ahead.x },
  };
}

function centres(frames: Frame[], layouts: AreaLayout[]): Point[][] {
  return frames.map((f, i) => {
    const area = {
      origin: f.origin,
      ahead: f.ahead,
      right: f.right,
      cell: CELL,
      layout: layouts[i],
    } as Area;
    return (layouts[i] as AreaLayout).cells.map((_, k) => cellCentre(area, k));
  });
}

// Every area is clear of the church and of the other areas, and inside the radius.
function areasFit(cs: Point[][], radius: number): boolean {
  for (let i = 0; i < 3; i++) {
    for (const p of cs[i] as Point[]) {
      const r = dist(p, tower);
      if (r <= churchGround + CELL + 1 || r >= radius - SPARE - CELL)
        return false;
      for (let j = i + 1; j < 3; j++)
        for (const q of cs[j] as Point[])
          if (dist(p, q) < CELL * 2.5) return false;
    }
  }
  return true;
}

function line(a: Point, b: Point): Point[] {
  const n = Math.floor(dist(a, b) / 4) + 1,
    out: Point[] = [];
  for (let k = 0; k < n; k++)
    out.push({
      x: a.x + ((b.x - a.x) * k) / n,
      z: a.z + ((b.z - a.z) * k) / n,
    });
  out.push({ x: b.x, z: b.z });
  return out;
}

function nearSegment(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x,
    dz = b.z - a.z,
    len = dx * dx + dz * dz;
  let f = len === 0 ? 0 : ((p.x - a.x) * dx + (p.z - a.z) * dz) / len;
  f = Math.max(0, Math.min(1, f));
  return dist(p, { x: a.x + dx * f, z: a.z + dz * f });
}

function nearTrail(p: Point, trails: Point[][]): number {
  let best = Infinity;
  for (const t of trails)
    for (let i = 1; i < t.length; i++)
      best = Math.min(best, nearSegment(p, t[i - 1] as Point, t[i] as Point));
  return best;
}

// The way round the church, a sixteenth of a turn at a time, on the side that holds no third area.
function ring(from: number, to: number, other: number): Point[] {
  const forward = (to - from + 16) % 16,
    pos = (other - from + 16) % 16;
  const step = pos > 0 && pos < forward ? -1 : 1;
  const count = step === 1 ? forward : 16 - forward;
  const out: Point[] = [];
  for (let k = 0; k <= count; k++)
    out.push(at(tower, D(from + step * k), RING));
  return out;
}

function trailsFor(
  start: Point,
  frames: Frame[],
  bearings: number[],
): { gates: Gate[]; trails: Point[][] } {
  const gates: Gate[] = frames.map((f) => ({
    at: at(tower, f.ahead, churchGround),
    half: GATE_HALF,
  }));
  let near = 0;
  for (let i = 1; i < 3; i++)
    if (
      dist(start, (gates[i] as Gate).at) < dist(start, (gates[near] as Gate).at)
    )
      near = i;
  const trails: Point[][] = [line(start, (gates[near] as Gate).at)];
  frames.forEach((f, i) => trails.push(line((gates[i] as Gate).at, f.origin)));
  for (const [a, b, c] of [
    [0, 1, 2],
    [1, 2, 0],
    [0, 2, 1],
  ] as const) {
    const path = ring(
      bearings[a] as number,
      bearings[b] as number,
      bearings[c] as number,
    );
    const fa = frames[a] as Frame,
      fb = frames[b] as Frame;
    const out = line(fa.origin, path[0] as Point);
    for (let k = 1; k < path.length; k++)
      out.push(...line(path[k - 1] as Point, path[k] as Point).slice(1));
    out.push(...line(path[path.length - 1] as Point, fb.origin).slice(1));
    trails.push(out);
  }
  return { gates, trails };
}

// Trails and the trailhead keep clear of every area but their own.
// Whether a point lies strictly inside one of an area's cells (the entrance edge itself does not count).
function inCell(f: Frame, layout: AreaLayout, p: Point): boolean {
  const rx = p.x - f.origin.x,
    rz = p.z - f.origin.z;
  const u = rx * f.right.x + rz * f.right.z,
    v = rx * f.ahead.x + rz * f.ahead.z;
  return layout.cells.some(
    (c) =>
      Math.abs(u - c.u * CELL) < CELL / 2 - 0.01 &&
      v > c.v * CELL + 0.01 &&
      v < (c.v + 1) * CELL - 0.01,
  );
}

function trailsFit(
  start: Point,
  cs: Point[][],
  trails: Point[][],
  radius: number,
  frames: Frame[],
  layouts: AreaLayout[],
): boolean {
  for (const tr of trails)
    for (let k = 1; k < tr.length; k++) {
      const a = tr[k - 1] as Point,
        b = tr[k] as Point;
      const n = Math.max(1, Math.ceil(dist(a, b) / 0.25));
      for (let m = 0; m <= n; m++) {
        const p = {
          x: a.x + ((b.x - a.x) * m) / n,
          z: a.z + ((b.z - a.z) * m) / n,
        };
        for (let i = 0; i < 3; i++)
          if (inCell(frames[i] as Frame, layouts[i] as AreaLayout, p))
            return false;
      }
    }
  const r = dist(start, tower);
  if (r < churchGround + 6 || r > radius - SPARE) return false;
  for (const a of cs)
    for (const p of a) if (dist(start, p) < CELL * 2.5) return false;
  for (let t = 0; t < trails.length; t++) {
    const own = t >= 1 && t <= 3 ? [t - 1] : [];
    for (const p of trails[t] as Point[]) {
      if (dist(p, tower) > radius - SPARE) return false;
      for (let i = 0; i < 3; i++) {
        if (own.includes(i)) continue;
        // a neighbour trail ends at its two areas' entrances
        if (t >= 4 && (t - 4 === 0 ? i !== 2 : t - 4 === 1 ? i !== 0 : i !== 1))
          continue;
        for (const q of cs[i] as Point[])
          if (dist(p, q) < CELL * 1.5) return false;
      }
    }
  }
  return true;
}

// Where the entrance, the locked edges and the shortcut of every area open.
function doorways(
  frames: Frame[],
  layouts: AreaLayout[],
  cs: Point[][],
): Point[] {
  const out: Point[] = [];
  frames.forEach((f, i) => {
    const sides = [
      f.ahead,
      f.right,
      { x: -f.ahead.x, z: -f.ahead.z },
      { x: -f.right.x, z: -f.right.z },
    ];
    (layouts[i] as AreaLayout).cells.forEach((c, k) =>
      c.edges.forEach((e, s) => {
        if (e === "entrance" || e === "locked" || e === "shortcut")
          out.push(
            at((cs[i] as Point[])[k] as Point, sides[s] as Point, CELL / 2),
          );
      }),
    );
  });
  return out;
}

function polesFor(
  frames: Frame[],
  layouts: AreaLayout[],
  gates: Gate[],
  cs: Point[][],
): Point[][] {
  const doors = doorways(frames, layouts, cs).concat(gates.map((g) => g.at));
  return frames.map((f, i) => {
    const out: Point[] = [];
    const g = (gates[i] as Gate).at,
      len = dist(g, f.origin);
    const dir = { x: (f.origin.x - g.x) / len, z: (f.origin.z - g.z) / len };
    for (let k = 1; k * 7 < len - 3; k++) out.push(at(g, dir, k * 7));
    const main = (layouts[i] as AreaLayout).main;
    for (let m = 1; m < main.length; m++)
      out.push((cs[i] as Point[])[main[m] as number] as Point);
    return out.filter((p) => doors.every((q) => dist(p, q) >= 1.6));
  });
}

function treesFor(
  next: () => number,
  radius: number,
  cs: Point[][],
  trails: Point[][],
  poles: Point[][],
  start: Point,
): Solid[] {
  const out: Solid[] = [];
  const all = cs.flat();
  for (let n = 0; n < 900; n++) {
    const x = (next() * 2 - 1) * radius,
      z = (next() * 2 - 1) * radius,
      r = 0.18 + 0.32 * next();
    const p = { x, z };
    const d = dist(p, tower);
    if (d + r > radius - SPARE || d < churchGround + r + 2) continue;
    if (all.some((c) => dist(p, c) < CELL * 1.6)) continue;
    if (nearTrail(p, trails) < r + 3 || dist(p, start) < r + 3) continue;
    if (poles.some((run) => run.some((q) => dist(p, q) < r + 2))) continue;
    if (out.some((t) => dist(p, t) < t.r + r + 0.5)) continue;
    out.push({ x, z, r });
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
  const place = stream(s, KIND.place),
    walk = stream(s, KIND.trails);

  let radius = RADIUS;
  let frames: Frame[] = [],
    cs: Point[][] = [],
    start: Point = { x: 0, z: 0 },
    made: { gates: Gate[]; trails: Point[][] } | null = null;
  // Past the redraws, the areas a third of a turn apart at the middle distance, stepped outward until they fit.
  for (let t = 0; t < tries + steps && !made; t++) {
    const fallback = t >= tries;
    let bearings: [number, number, number], distances: [number, number, number];
    if (fallback) {
      bearings = [0, 5, 11];
      const far = FAR + (t - tries) * 4;
      distances = [far, far, far];
    } else {
      bearings = [
        between(place, 0, 15),
        between(place, 0, 15),
        between(place, 0, 15),
      ];
      distances = [
        between(place, DMIN, DMAX),
        between(place, DMIN, DMAX),
        between(place, DMIN, DMAX),
      ];
      if (
        apart(bearings[0], bearings[1]) < 4 ||
        apart(bearings[0], bearings[2]) < 4 ||
        apart(bearings[1], bearings[2]) < 4
      )
        continue;
    }
    const fr = bearings.map((b, i) => frameOf(b, distances[i] as number));
    const c = centres(fr, layouts);
    if (!areasFit(c, radius)) continue;
    // the trailhead: drawn a few times, or at the middle of the widest gap in the fallback
    for (let k = 0; k < (fallback ? 1 : 12) && !made; k++) {
      const st = fallback
        ? at(tower, D(8), 30)
        : at(tower, D(between(walk, 0, 15)), between(walk, SMIN, SMAX));
      const m = trailsFor(st, fr, bearings);
      if (trailsFit(st, c, m.trails, radius, fr, layouts)) {
        made = m;
        start = st;
      }
    }
    if (made) {
      frames = fr;
      cs = c;
    }
  }
  if (!made) {
    // Last resort, valid for every layout. No cell lies toward the church past the entrance row (v >= 0), and a
    // layout has at most 9 cells joined from the entrance, so a cell centre lies within 8.5 cells (51 m) of the
    // origin. At 80 m the cells clear the wall (80 - 51 > 24), the areas, a third of a turn or more apart, clear each
    // other (chord of 133 m > 2 * 51 + 18), and the ring (18 m) and the trailhead (40 m out, midway between two
    // areas) keep at least 11 m from every cell of an area they do not serve. The radius follows.
    const bearingsMade = [0, 5, 11];
    frames = bearingsMade.map((b) => frameOf(b, 80));
    cs = centres(frames, layouts);
    let far = 0;
    for (const a of cs) for (const q of a) far = Math.max(far, dist(q, tower));
    radius = Math.max(RADIUS, Math.floor(far) + SPARE + CELL + 1);
    start = at(tower, D(8), 40);
    made = trailsFor(start, frames, bearingsMade);
  }

  const pz = stream(s, KIND.puzzle);
  const areas = frames.map((f, i) => {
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
  const poles = polesFor(frames, layouts, made.gates, cs);
  const trees = treesFor(
    stream(s, KIND.trees),
    radius,
    cs,
    made.trails,
    poles,
    start,
  );
  return {
    gen: WORLD_GEN,
    seed: s,
    radius,
    tower: { x: 0, z: 0 },
    wall: churchGround,
    gates: made.gates as [Gate, Gate, Gate],
    start,
    areas,
    barred,
    trails: made.trails,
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
