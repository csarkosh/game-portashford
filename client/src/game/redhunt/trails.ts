/**
 * The Red Hunt's trails: the tracks people wore across the open glade and the distance from a point to the nearest trail (a path's centre line or a
 * glade track). Pure functions from a `World` to numbers and points: no engine, no GPU, no DOM, no clock and no random number. The floor colours
 * the ground by this distance and the wood keeps its ferns and stones off the worn tracks by it; both import this file, and it imports neither.
 */
import type { Point } from "../../wood/region.js";
import { KIND, stream } from "../../wood/world/rand.js";
import type { World } from "../../wood/world/types.js";

// ---- the tracks worn across the glade ----

/** The trodden plate at the belfry's foot: worn earth within this many metres of the tower, metres. */
export const CHURCH_WORN = 5;
/** Where a track crosses the wall: it runs this far outside the gate on the tower-to-gate ray before it turns in. */
const TRACK_OUTSIDE = 4;
/** A track's points are at most this far apart, metres (a path's line is within 3; the wander adds under half a metre), and its sideways wander in the glade at most `TRACK_WANDER`. */
const TRACK_STEP = 2.5;
export const TRACK_WANDER = 1.2;
/** The salt of the tracks' stream, apart from every other draw on `KIND.glade`. */
const TRACK_SALT = 7301;

const tracksOf = new WeakMap<World, Point[][]>();

/**
 * The tracks people would have worn across the open glade (the world has no paths there: the whole glade is walkable): one from each glade
 * junction (and each trailhead on the rim) to the church's nearest gate, then through the gate toward the tower, stopping `CHURCH_WORN` m from it.
 * The stretch from the junction to the point `TRACK_OUTSIDE` m outside the gate wanders sideways by at most `TRACK_WANDER` (zero at both ends); from
 * there it is straight, through the gate. Pure and deterministic: the wander is the world's seed through its own stream. Floor dressing only:
 * the rules know nothing of them, and the glade is walkable everywhere.
 */
export function gladeTracks(world: World): Point[][] {
  const known = tracksOf.get(world);
  if (known !== undefined) return known;
  const { tower } = world;
  const tracks: Point[][] = [];
  world.junctions.forEach((j, index) => {
    // A glade junction, or a trailhead that lies on the glade's rim (the start is usually farther out, and its own path leads in).
    if (j.kind !== "glade" && !(j.kind === "trailhead" && Math.hypot(j.at.x - tower.x, j.at.z - tower.z) <= world.glade + j.r + 0.5)) return;
    let gate = world.gates[0];
    for (const g of world.gates) if (Math.hypot(g.at.x - j.at.x, g.at.z - j.at.z) < Math.hypot(gate.at.x - j.at.x, gate.at.z - j.at.z)) gate = g;
    const gx = gate.at.x - tower.x, gz = gate.at.z - tower.z, gl = Math.hypot(gx, gz);
    const ux = gx / gl, uz = gz / gl;
    const outside = { x: tower.x + ux * (gl + TRACK_OUTSIDE), z: tower.z + uz * (gl + TRACK_OUTSIDE) };
    const dx = outside.x - j.at.x, dz = outside.z - j.at.z, len = Math.hypot(dx, dz);
    const next = stream(world.seed, KIND.glade, TRACK_SALT + index);
    const amp = (0.4 + 0.6 * next()) * TRACK_WANDER, phase = next() * Math.PI * 2, turns = 0.75 + next() * 1.25;
    const line: Point[] = [];
    const n = Math.max(1, Math.ceil(len / TRACK_STEP));
    for (let k = 0; k <= n; k++) {
      const t = k / n;
      // Zero at both ends: the sine of the whole stretch times a slower one.
      const side = amp * Math.sin(Math.PI * t) * Math.sin(phase + Math.PI * 2 * turns * t);
      line.push({ x: j.at.x + dx * t - (dz / len) * side, z: j.at.z + dz * t + (dx / len) * side });
    }
    // Through the gate and on toward the tower, to the plate's edge.
    const inner = gl + TRACK_OUTSIDE - CHURCH_WORN;
    const m = Math.ceil(inner / TRACK_STEP);
    for (let k = 1; k <= m; k++) {
      const r = gl + TRACK_OUTSIDE - (inner * k) / m;
      line.push({ x: tower.x + ux * r, z: tower.z + uz * r });
    }
    tracks.push(line);
  });
  tracksOf.set(world, tracks);
  return tracks;
}

// ---- the distance to the paths ----

/** Path segments bucketed on an 8 m grid, so a point asks only the few near it. */
const BUCKET = 8;
/** `trailDistance` is exact within this many metres; farther it answers this (the blend is 1 well before it). */
export const TRAIL_SEARCH = 4;

type Segments = { grid: Map<number, number[]>; data: Float64Array };
const indexes = new WeakMap<World, Segments>();
const key = (i: number, j: number): number => (i + 4096) * 8192 + (j + 4096);

function segmentsOf(world: World): Segments {
  const known = indexes.get(world);
  if (known !== undefined) return known;
  const list: number[] = [];
  for (const l of [...world.paths.map((path) => path.line), ...gladeTracks(world)]) {
    for (let k = 1; k < l.length; k++) {
      const a = l[k - 1] as Point, b = l[k] as Point;
      list.push(a.x, a.z, b.x, b.z);
    }
  }
  const data = Float64Array.from(list);
  const grid = new Map<number, number[]>();
  for (let s = 0; s < data.length; s += 4) {
    const x0 = Math.min(data[s] as number, data[s + 2] as number) - TRAIL_SEARCH, x1 = Math.max(data[s] as number, data[s + 2] as number) + TRAIL_SEARCH;
    const z0 = Math.min(data[s + 1] as number, data[s + 3] as number) - TRAIL_SEARCH, z1 = Math.max(data[s + 1] as number, data[s + 3] as number) + TRAIL_SEARCH;
    for (let i = Math.floor(x0 / BUCKET); i <= Math.floor(x1 / BUCKET); i++) {
      for (let j = Math.floor(z0 / BUCKET); j <= Math.floor(z1 / BUCKET); j++) {
        const k = key(i, j);
        const at = grid.get(k);
        if (at === undefined) grid.set(k, [s]);
        else at.push(s);
      }
    }
  }
  const made = { grid, data };
  indexes.set(world, made);
  return made;
}

/** The distance from `p` to the nearest path's centre line (or glade track's), metres: exact within `TRAIL_SEARCH`, and `TRAIL_SEARCH` beyond. */
export function trailDistance(world: World, p: Point): number {
  const { grid, data } = segmentsOf(world);
  const at = grid.get(key(Math.floor(p.x / BUCKET), Math.floor(p.z / BUCKET)));
  let best = TRAIL_SEARCH;
  if (at === undefined) return best;
  for (const s of at) {
    const ax = data[s] as number, az = data[s + 1] as number;
    const dx = (data[s + 2] as number) - ax, dz = (data[s + 3] as number) - az;
    const len2 = dx * dx + dz * dz;
    const t = len2 < 1e-12 ? 0 : Math.max(0, Math.min(1, ((p.x - ax) * dx + (p.z - az) * dz) / len2));
    const d = Math.hypot(p.x - (ax + dx * t), p.z - (az + dz * t));
    if (d < best) best = d;
  }
  return best;
}
