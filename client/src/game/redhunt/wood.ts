/**
 * The Red Hunt's wood: where the firs, the ferns and the stones stand, as pure functions from a `World` to plain records. Nothing here touches the GPU
 * or the DOM; `woodParts.ts` turns each cell into meshes.
 *
 * What stands where follows the live game's wood (`wood/forest.ts`, `wood/region.ts`) on the generated world: firs on a jittered grid, each with the
 * trunk radius `0.18 + 0.32 u` and a canopy scaled by it, kept off every place a body can walk (the rule is `onGround`, the walking rule's own, read for a body of no width at the centre and on a ring a trunk and its flare out, so
 * no trunk and no root flare stands on ground the walker is let onto); ferns and stones scattered through each 26 m cell. Ferns and stones keep off the worn
 * ground: the paths' bands and the tracks worn across the glade (`trails.ts`, `trailDistance` reads both): within `FERN_FROM` of one, nothing stands on walkable ground.
 * The glade's own trees (`world.trees`) are the first firs, at exactly their places and radii, since the walker is pushed out of those.
 * The same seed gives the same wood: every draw comes from a stream of its own, and no random number or clock is read.
 *
 * **What is drawn is not what plays.** The wood is visual: it differs by tier (Low thins it) and is not bit-exact across browsers (`Math.cos`, `Math.sin` and
 * `Math.hypot` may differ in the last bit, and a different bit moves a thinning's cut). Nothing that plays (sight lines, hunter cover, sound, the walking rule) may
 * read `woodOf`; the rules read `world.trees` and the paths, which are the same on every machine. Only the glade's own trees (`world.trees`) are solid.
 */
import { hash01 } from "../town/meshBuilder.js";
import type { Point } from "../../wood/region.js";
import { cellDist } from "../../wood/world/geom.js";
import { stream, KIND, dist } from "../../wood/world/rand.js";
import { onGround } from "../../wood/world/walk.js";
import type { World } from "../../wood/world/types.js";
import { vergesOf } from "./verges.js";
import { edgeOf, inHut, type EdgePiece, type Hut } from "./edge.js";
import { trailDistance } from "./trails.js";

/** A cell's side, metres (the live game's). */
export const WOOD_CELL = 26;
/** The firs' jittered grid, metres, and the least distance between two firs. */
export const FIR_STEP = 2.2;
export const FIR_GAP = 3.25;
/** A fir stands clear of walkable ground by its trunk and this much more, metres. */
export const FIR_CLEAR = 0.3;
/** Every grid point is tried within this far of walkable ground; farther in, one in four. */
export const FIR_NEAR = 60;
/** Low keeps every fir within this far of walkable ground, and thins the rest. */
export const FIR_KEPT_LOW = 12;
/** The most of each kind, High and Low. */
export const FIRS_MOST = 7000;
export const FERNS_MOST = 9000;
export const STONES_MOST = 5000;
export const FIRS_MOST_LOW = 3000;
export const FERNS_MOST_LOW = 2500;
export const STONES_MOST_LOW = 1500;
/** The tries a cell makes for ferns and stones. */
export const CELL_TRIES = 370;
/** The trail distance past which a fern may stand, and from which a stone is a boulder, metres. */
export const FERN_FROM = 1.58;

/** A fir: where it stands, its trunk's radius, the canopy's scale across and up (the model's own size is one), and its turn about the up. */
export type Fir = { x: number; z: number; r: number; width: number; height: number; turn: number };
/** A fern or a stone: where, its size (a fern's scale, a stone's radius, metres), its turn, and its height over its width (a fern's 0.7 to 1.21, a stone's 0.55 to 0.95: a lump, never a disc). */
export type Plant = { x: number; z: number; size: number; turn: number; flat: number };
/** One 26 m cell of the wood, `cx = floor(x / WOOD_CELL)`, `cz = floor(z / WOOD_CELL)`. */
/** `young`, `edge` and `huts` are what stands along the edge of the walkable ground (`edge.ts`): young firs, drawn as the firs are, and the pieces and huts `edgeGeo.ts` builds. */
export type WoodCell = { cx: number; cz: number; firs: Fir[]; ferns: Plant[]; stones: Plant[]; young: Fir[]; edge: EdgePiece[]; huts: Hut[] };
export type Wood = { cells: WoodCell[] };

/** The most of each kind a tier draws. */
export function woodCaps(low: boolean): { firs: number; ferns: number; stones: number } {
  return low ? { firs: FIRS_MOST_LOW, ferns: FERNS_MOST_LOW, stones: STONES_MOST_LOW } : { firs: FIRS_MOST, ferns: FERNS_MOST, stones: STONES_MOST };
}

const smoothstep = (a: number, b: number, x: number): number => {
  const t = x <= a ? 0 : x >= b ? 1 : (x - a) / (b - a);
  return t * t * (3 - 2 * t);
};

/** How far the canopy and the ferns are sunk into the ground, metres (the live game's). */
export const FIR_SINK = 0.26;
/** The fir model's crown reaches this high at a scale of one, metres (its LOD1 and LOD2 alike: `max.y` of the crown part). */
export const CROWN_TOP = 8.86;
/** The crown's lowest foliage, and its radius, at a scale of one, metres (measured on the model: the crown spans 5.85 m across). */
export const CROWN_BOTTOM = 0.3;
export const CROWN_RADIUS = 2.9;

/** The least height of a stone over its radius. */
export const STONE_FLAT = 0.55;

// ---- how far a point is from walkable ground ----

const BUCKET = 60;
type Reach = { world: World; grid: Map<number, Point[]> };
const key = (i: number, j: number): number => (i + 512) * 4096 + (j + 512);
const reaches = new WeakMap<World, Reach>();

function reachIndex(world: World): Reach {
  const known = reaches.get(world);
  if (known !== undefined) return known;
  const grid = new Map<number, Point[]>();
  for (const path of world.paths) {
    for (const q of path.line) {
      const k = key(Math.floor(q.x / BUCKET), Math.floor(q.z / BUCKET));
      const at = grid.get(k);
      if (at === undefined) grid.set(k, [q]);
      else at.push(q);
    }
  }
  const made = { world, grid };
  reaches.set(world, made);
  return made;
}

/** How far `p` is from walkable ground, metres, near enough (the paths' lines less their half width, the glade, the junctions and the areas' cells), and `FIR_NEAR` where it is farther. */
export function groundReach(world: World, p: Point): number {
  const { grid } = reachIndex(world);
  let best = FIR_NEAR;
  const i = Math.floor(p.x / BUCKET), j = Math.floor(p.z / BUCKET);
  for (let a = i - 1; a <= i + 1; a++) {
    for (let b = j - 1; b <= j + 1; b++) {
      const at = grid.get(key(a, b));
      if (at === undefined) continue;
      for (const q of at) {
        const d = dist(p, q) - world.half;
        if (d < best) best = d;
      }
    }
  }
  best = Math.min(best, dist(p, world.tower) - world.glade);
  for (const jn of world.junctions) best = Math.min(best, dist(p, jn.at) - jn.r);
  for (const area of world.areas) if (dist(p, area.origin) < 100) best = Math.min(best, cellDist(area, p));
  return Math.max(0, best);
}

/** Whether a point is in an area's cells grown by `by` metres. */
function inAreas(world: World, p: Point, by: number): boolean {
  for (const area of world.areas) if (dist(p, area.origin) < 100 && cellDist(area, p) < by) return true;
  return false;
}

// ---- the firs ----

type Placed = Fir & { reach: number; at: number };

function scatterFirs(world: World, low: boolean): Fir[] {
  const rng = stream(world.seed, KIND.trees, 201);
  const reach = world.radius + 10;
  const n = Math.ceil((2 * reach) / FIR_STEP);
  const kept: Placed[] = [];
  // The kept firs by a grid of the least distance between them, so a candidate asks only its neighbours.
  const near = new Map<number, Point[]>();
  const nk = (i: number, j: number): number => (i + 2048) * 8192 + (j + 2048);
  const put = (p: Point): void => {
    const k = nk(Math.floor(p.x / FIR_GAP), Math.floor(p.z / FIR_GAP));
    const at = near.get(k);
    if (at === undefined) near.set(k, [p]);
    else at.push(p);
  };
  const crowded = (p: Point): boolean => {
    const i = Math.floor(p.x / FIR_GAP), j = Math.floor(p.z / FIR_GAP);
    for (let a = i - 1; a <= i + 1; a++) {
      for (let b = j - 1; b <= j + 1; b++) {
        for (const q of near.get(nk(a, b)) ?? []) if (dist(p, q) < FIR_GAP) return true;
      }
    }
    return false;
  };
  // The glade's own trees come first and stand where the world puts them.
  const glade: Fir[] = [];
  const own = stream(world.seed, KIND.trees, 202);
  for (const t of world.trees) {
    const width = 1.95 * t.r + 0.21;
    glade.push({ x: t.x, z: t.z, r: t.r, width, height: width * (1.25 + own()), turn: own() * Math.PI * 2 });
    put(t);
  }
  let index = 0;
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      // Every draw is made for every grid point, so one point's fate moves no other's.
      const x = world.tower.x - reach + (i + rng()) * FIR_STEP, z = world.tower.z - reach + (j + rng()) * FIR_STEP;
      const u = rng(), v = rng(), turn = rng() * Math.PI * 2;
      const at = index++;
      const p = { x, z };
      if (dist(p, world.tower) > reach) continue;
      const r = 0.18 + 0.32 * u;
      const d = groundReach(world, p);
      if (d >= FIR_NEAR && hash01(at, world.seed) >= 0.25) continue;
      if (dist(p, world.tower) < world.wall + 1 || inAreas(world, p, 1)) continue;
      const ring = r + FIR_CLEAR;
      if (onGround(world, p, 0)) continue;
      let clear = true;
      for (let k = 0; k < 8 && clear; k++) {
        const a = (k / 8) * Math.PI * 2;
        if (onGround(world, { x: x + Math.cos(a) * ring, z: z + Math.sin(a) * ring }, 0)) clear = false;
      }
      if (!clear || crowded(p)) continue;
      put(p);
      const width = 1.95 * r + 0.21;
      kept.push({ x, z, r, width, height: width * (1.25 + v), turn, reach: d, at });
    }
  }
  const most = woodCaps(low).firs - glade.length;
  const keep = most >= kept.length ? kept : thinned(kept, most, FIR_KEPT_LOW, world.seed);
  return glade.concat(keep.map(({ x, z, r, width, height, turn }) => ({ x, z, r, width, height, turn })));
}

/** The `most` of `list` kept: first those within `always` metres of walkable ground (Low's rule, and High's when it is over its cap), then the rest by their hash. In their own order. */
function thinned(list: Placed[], most: number, always: number, seed: number): Placed[] {
  const near = list.filter((f) => f.reach <= always);
  const far = list.filter((f) => f.reach > always);
  const room = Math.max(0, most - near.length);
  far.sort((a, b) => hash01(a.at, seed + 7) - hash01(b.at, seed + 7));
  return near.concat(far.slice(0, room)).sort((a, b) => a.at - b.at).slice(0, most);
}

// ---- ferns and stones ----

type Loose = Plant & { reach: number; at: number };

/** The largest stone that may stand on walkable ground, metres (a pebble: not solid, and the walk does not know it). */
export const PEBBLE = 0.1;

/** Whether a body of radius `r` at `p` stands clear of walkable ground at its centre and on a ring at its radius. */
function offGround(world: World, p: Point, r: number): boolean {
  if (onGround(world, p, r)) return false;
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    if (onGround(world, { x: p.x + Math.cos(a) * r, z: p.z + Math.sin(a) * r }, r)) return false;
  }
  return true;
}

function scatterLoose(world: World, ci: number, cj: number, ferns: Loose[], stones: Loose[], seq: { n: number }): void {
  const rng = stream(world.seed, KIND.trees, 300 + ((ci + 64) * 128 + (cj + 64)));
  const x0 = ci * WOOD_CELL, z0 = cj * WOOD_CELL;
  for (let n = 0; n < CELL_TRIES; n++) {
    // The same draws for every try, whatever becomes of it.
    const x = x0 + WOOD_CELL * rng(), z = z0 + WOOD_CELL * rng();
    const a = rng(), b = rng(), c = rng();
    const p = { x, z };
    const at = seq.n++;
    if (dist(p, world.tower) < world.wall) continue;
    if (inAreas(world, p, 0.25)) continue;
    const d = trailDistance(world, p);
    const fern = d > FERN_FROM && n % 2 === 1;
    // Not solid, but not on the trail: they stand on walkable ground only past the trail's band.
    if (d <= FERN_FROM && onGround(world, p, 0)) continue;
    const reach = groundReach(world, p);
    if (fern) ferns.push({ x, z, size: (0.76 + 1.45 * a) * smoothstep(1.25, 3, d), turn: b * Math.PI * 2, flat: 0.7 + 0.51 * c, reach, at });
    else {
      const size = d < 1.5 ? 0.03 + 0.06 * a : 0.07 + 0.38 * a;
      // A stone past a pebble is something a walker would meet: it stands off walkable ground at its centre and all round its radius.
      if (size > PEBBLE && !offGround(world, p, size)) continue;
      stones.push({ x, z, size, turn: b * Math.PI * 2, flat: STONE_FLAT + 0.4 * c, reach, at });
    }
  }
}

/** The `most` of `list` nearest walkable ground (ties in their own order), in their own order. */
function nearest(list: Loose[], most: number): Loose[] {
  if (list.length <= most) return list;
  return list.slice().sort((a, b) => a.reach - b.reach || a.at - b.at).slice(0, most).sort((a, b) => a.at - b.at);
}

/** The woods made, by world and tier. */
const woods = new WeakMap<World, { high?: Wood; low?: Wood }>();

/** The wood of a world: its cells, in order of `cx` then `cz`, each holding what stands in it. Made once for each tier (the floor's shadows and the drawn wood read the same one). */
export function woodOf(world: World, low: boolean): Wood {
  const known = woods.get(world) ?? {};
  woods.set(world, known);
  const kept = low ? known.low : known.high;
  if (kept !== undefined) return kept;
  const made = makeWood(world, low);
  if (low) known.low = made;
  else known.high = made;
  return made;
}

function makeWood(world: World, low: boolean): Wood {
  const caps = woodCaps(low);
  const cells = new Map<number, WoodCell>();
  const cellOf = (x: number, z: number): WoodCell => {
    const cx = Math.floor(x / WOOD_CELL), cz = Math.floor(z / WOOD_CELL);
    const k = (cx + 4096) * 8192 + (cz + 4096);
    let c = cells.get(k);
    if (c === undefined) {
      c = { cx, cz, firs: [], ferns: [], stones: [], young: [], edge: [], huts: [] };
      cells.set(k, c);
    }
    return c;
  };
  const edge = edgeOf(world, low, (p) => groundReach(world, p));
  const pads=world.half<4?[]:world.areas.flatMap(a=>vergesOf(world,low?"low":"high",a.index));
  const occupied=(p:{x:number;z:number},r=3)=>pads.some(q=>(p.x-q.x)**2+(p.z-q.z)**2<r*r);
  // No fir of the wood stands in a hut (the glade's own are the world's, and no hut is near them).
  for (const f of scatterFirs(world, low)) if (!occupied(f) && !edge.huts.some((h) => inHut(h, f, f.r + 0.4))) cellOf(f.x, f.z).firs.push(f);
  for (const f of edge.young) if(!occupied(f)) cellOf(f.x, f.z).young.push(f);
  // A ruined wall is its fallen stones: boulders of the wood's own rock, lit and mossed as the ground is, two courses of them along the edge.
  const rubble: Loose[] = [];
  for (const p of edge.pieces) {
    if(occupied(p))continue;
    if (p.kind !== "wall") { cellOf(p.x, p.z).edge.push(p); continue; }
    for (const [k, out] of [[0, 0.75], [1, 1.25]] as const) {
      const size = 0.42 + 0.3 * (k === 0 ? p.a : p.b);
      const at = { x: p.x + p.nx * out - p.nz * (k - 0.5) * 0.5, z: p.z + p.nz * out + p.nx * (k - 0.5) * 0.5 };
      if (offGround(world, at, size)) rubble.push({ x: at.x, z: at.z, size, turn: (p.a + k * p.b) * Math.PI * 2, flat: 0.8 + 0.15 * p.b, reach: 0, at: 0 });
    }
  }
  for (const h of edge.huts) if(!occupied(h,5.5)) cellOf(h.x, h.z).huts.push(h);
  const reach = world.radius + 10;
  const i0 = Math.floor((world.tower.x - reach) / WOOD_CELL), i1 = Math.floor((world.tower.x + reach) / WOOD_CELL);
  const j0 = Math.floor((world.tower.z - reach) / WOOD_CELL), j1 = Math.floor((world.tower.z + reach) / WOOD_CELL);
  const ferns: Loose[] = [], stones: Loose[] = [];
  const seq = { n: 0 };
  for (let i = i0; i <= i1; i++) {
    for (let j = j0; j <= j1; j++) {
      const nx = Math.max(i * WOOD_CELL, Math.min(world.tower.x, (i + 1) * WOOD_CELL));
      const nz = Math.max(j * WOOD_CELL, Math.min(world.tower.z, (j + 1) * WOOD_CELL));
      if (Math.hypot(nx - world.tower.x, nz - world.tower.z) > reach) continue;
      scatterLoose(world, i, j, ferns, stones, seq);
    }
  }
  for (const f of edge.ferns) ferns.push({ ...f, reach: 0, at: seq.n++ });
  for (const r of rubble) stones.push({ ...r, at: seq.n++ });
  for (const f of nearest(ferns, caps.ferns)) cellOf(f.x, f.z).ferns.push({ x: f.x, z: f.z, size: f.size, turn: f.turn, flat: f.flat });
  for (const s of nearest(stones, caps.stones)) cellOf(s.x, s.z).stones.push({ x: s.x, z: s.z, size: s.size, turn: s.turn, flat: s.flat });
  return { cells: [...cells.values()].sort((a, b) => a.cx - b.cx || a.cz - b.cz) };
}

// ---- what is drawn ----

/** A cell farther than this from the player is not drawn, metres: the fog has taken it. 40 on Low. */
export const WOOD_SHOWN = 66;
export const WOOD_SHOWN_LOW = 40;
/** The player must move this far before which cells are drawn is worked out again, metres. */
export const WOOD_CROSS = 4;

/** Whether a cell is drawn for a player at `p`: its centre is within the shown range (the live game's rule, and what bounds the draw's cost). */
export function woodShown(cell: { cx: number; cz: number }, p: Point, low: boolean): boolean {
  const x = (cell.cx + 0.5) * WOOD_CELL, z = (cell.cz + 0.5) * WOOD_CELL;
  return Math.hypot(x - p.x, z - p.z) <= (low ? WOOD_SHOWN_LOW : WOOD_SHOWN);
}
