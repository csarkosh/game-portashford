/** The pause map's world-aligned terrain tiles. Geometry, palette and
 * lettering are independent so dragging or changing light never triggers
 * another survey of ground that's already on screen. */
import { fbm2, hash2 } from "@csarkosh/engine/sim/field";
import { riverProfileAt, roadCenterX, valleyGroundAt, valleyZAt } from "@csarkosh/engine/sim/olympic";
import { RAG_HI, RAG_LO, RAG_OCTAVES, RAG_WAVELENGTH, SLOPE_HI, SLOPE_LO, TREELINE_HI, TREELINE_LO } from "@csarkosh/engine/sim/vegetation";
import { VALLEY_SPACING } from "@csarkosh/engine/sim/valleys";
import { PASS, passLakes } from "../../sim/town/passSites.js";
import type { MapCtx, PathLike, Raster } from "./mapCtx.js";
import type { FrameBudget } from "./mapBudget.js";
import { simplify } from "./mapRegion.js";

type Bounds = { x0: number; z0: number; x1: number; z1: number };
type Kind = "forest" | "peak" | "river" | "lake";
export type Landmark = { x: number; z: number; kind: Kind; name: string; height?: number };
type Tile = Raster & Bounds & { step: number; streams: PathLike | null; names: Landmark[] };
type Entry = { tile: Tile; job: Generator<void> | null };
export type Relief = { tiles: Tile[]; names: Landmark[]; pending: boolean };

// One byte per pixel. Zero leaves the shore, the sea and the port alone.
// The other inks are open ground, woodland, dense forest, rock and summit.
export const TERRAIN_DAY = [0, 0xeff4e9, 0xcde8cd, 0xaedcba, 0xe5dfd5, 0xcfc8be];
export const TERRAIN_NIGHT = [0, 0x293d40, 0x25483f, 0x195240, 0x494950, 0x605d63];
const CELLS = 24, SUB = 12, SIDE = CELLS * SUB;
const CACHE_SIZE = 72;
const BELT = 12000;

const roots = [
  "Madrona", "Larch", "Carrick", "Blue Heron", "Fern", "Harrier", "Driftwood", "Wren",
  "Alder", "Holloway", "Rook", "Stillwater", "Camas", "Arden", "Mist", "Loon",
  "Elk", "Morrow", "Hawthorn", "Hart", "Silver Fir", "Siskin", "Raven", "Sable",
  "Kestrel", "Hemlock", "Gull", "Cedar", "Clough", "Wicklow", "Osprey", "Cascade",
];
const suffix = { forest: " Forest", peak: " Peak", river: " River", lake: " Lake" };
const salts = { forest: 3, peak: 11, river: 19, lake: 23 };

/** A permutation along each watershed keeps neighbours from sharing a name. */
function toponym(seed: number, k: number, kind: Kind, belt = 0): string {
  const shift = Math.floor(hash2(0, 1, seed ^ 0x504e57) * roots.length);
  const i = (shift + 13 * k + 7 * belt + salts[kind]) & 31;
  return roots[i]! + suffix[kind];
}

function gate(a: number, b: number, v: number): number {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/** The stand, slope and treeline gates of the forest field. Roads and
 * built-up land are drawn on top at their own, much finer resolution. */
function canopy(seed: number, x: number, z: number, h: number, slope: number): number {
  const stand = fbm2(x / RAG_WAVELENGTH, z / RAG_WAVELENGTH, seed ^ PASS.PASS_RAG, RAG_OCTAVES);
  return gate(RAG_LO, RAG_HI, stand) * (1 - gate(SLOPE_LO, SLOPE_HI, slope)) * (1 - gate(TREELINE_LO, TREELINE_HI, h));
}

/** Survey a divide once, at a resolution independent of the map zoom. */
function* divide(seed: number, k: number, belt: number, a: number, b: number): Generator<void, Landmark[]> {
  const names: Landmark[] = [];
  let high = -Infinity, wood = 0;
  let px = 0, pz = 0, fx = 0, fz = 0;
  for (let i = 0; i < 48; i++) {
    const x = belt * BELT + 820 + 10300 * hash2(i, k, seed ^ (belt + 719));
    const z = a + (b - a) * (0.15 + 0.7 * hash2(i, k, seed ^ (belt + 871)));
    const g = valleyGroundAt(seed, x, z);
    if (g.h > high) { high = g.h; px = x; pz = z; }
    const score = canopy(seed, x, z, g.h, Math.hypot(g.dx, g.dz)) * (1 - x % BELT / 15000);
    if (score > wood) { wood = score; fx = x; fz = z; }
    if ((i & 7) === 7) yield;
  }
  // Refine the summit locally, independent of the tile's resolution.
  for (let d = 270; d >= 10; d /= 2) {
    const cx = px, cz = pz;
    for (let i = 0; i < 8; i++) {
      const x = cx + d * Math.cos(i * Math.PI / 4), z = cz + d * Math.sin(i * Math.PI / 4);
      const h = valleyGroundAt(seed, x, z).h;
      if (h > high) { high = h; px = x; pz = z; }
    }
    yield;
  }
  if (wood > 0) names.push({ kind: "forest", name: toponym(seed, k, "forest", belt), x: fx, z: fz });
  if (high >= TREELINE_LO) names.push({ kind: "peak", name: toponym(seed, k, "peak", belt), x: px, z: pz, height: Math.round(high) });
  return names;
}

/** One sample of overlap on either side gives neighbouring tiles exactly
 * the same boundary. Generalise the fields first, then draw each contour
 * with a single solid ink. No hill shading or averaging of map colours. */
function* colours(seed: number, tile: Tile): Generator<void> {
  const { x0, z0, step, pixels } = tile;
  const stride = CELLS + 3;
  const height = new Float32Array(stride * stride);
  const trees = new Float32Array(height.length);
  const shore = new Float32Array(stride);
  for (let j = 0; j < stride; j++) {
    const z = z0 + (j - 1) * step;
    shore[j] = roadCenterX(seed, z) + 16;
    for (let i = 0; i < stride; i++) {
      const x = x0 + (i - 1) * step;
      if (x < shore[j]! - 2 * step) continue;
      const g = valleyGroundAt(seed, x, z);
      height[j * stride + i] = g.h;
      trees[j * stride + i] = canopy(seed, x, z, g.h, Math.hypot(g.dx, g.dz));
      if (i === 12) yield;
    }
    yield;
  }
  const generalise = (a: Float32Array): Float32Array => {
    const out = new Float32Array(a.length);
    for (let j = 1; j <= CELLS + 1; j++) for (let i = 1; i <= CELLS + 1; i++) {
      const c = j * stride + i, lo = c - stride, hi = c + stride;
      out[c] = (4 * a[c]! + 2 * (a[c - 1]! + a[c + 1]! + a[lo]! + a[hi]!) +
        a[lo - 1]! + a[lo + 1]! + a[hi - 1]! + a[hi + 1]!) / 16;
    }
    return out;
  };
  const h = generalise(height), t = generalise(trees);
  const broad = step >= 512;
  // At regional scale reserve the darker inks for substantial stands and
  // high ridges. At street scale reveal individual clearings.
  for (let y = 0; y < SIDE; y++) {
    const j = Math.floor(y / SUB) + 1, v = (y % SUB + 0.5) / SUB;
    const coast = (shore[j]! * (1 - v) + shore[j + 1]! * v - x0) * SUB / step;
    for (let i = 0; i < CELLS; i++) {
      const p = j * stride + i + 1, q = p + stride;
      const h0 = h[p]! * (1 - v) + h[q]! * v, h1 = h[p + 1]! * (1 - v) + h[q + 1]! * v;
      const t0 = t[p]! * (1 - v) + t[q]! * v, t1 = t[p + 1]! * (1 - v) + t[q + 1]! * v;
      for (let dx = 0; dx < SUB; dx++) {
        const x = i * SUB + dx;
        if (x + 0.5 < coast) continue;
        const u = (dx + 0.5) / SUB;
        const elevation = h0 + u * (h1 - h0), stand = t0 + u * (t1 - t0);
        pixels[y * SIDE + x] = elevation > (broad ? 266 : 224) ? 5 : elevation > (broad ? 214 : 182) ? 4
          : stand > (broad ? 0.75 : 0.74) ? 3 : stand > (broad ? 0.38 : 0.47) && elevation > 40 ? 2 : 1;
      }
    }
    if ((y & 7) === 7) yield;
  }
}

function* features(ctx: MapCtx, seed: number, tile: Tile, sites: Map<string, Landmark[]>): Generator<void> {
  const { x0, z0, x1, z1, step, names } = tile;
  for (let k = Math.floor(z0 / VALLEY_SPACING) - 1; k <= Math.ceil(z1 / VALLEY_SPACING) + 1; k++) {
    const a = valleyZAt(seed, k), b = valleyZAt(seed, k + 1);
    if (a === null || b === null) continue;
    if (a >= z0 - 700 && a < z1 + 700) {
      const line: number[] = [];
      const stride = Math.max(16, step * 0.5);
      for (let x = Math.max(0, x0); x <= x1; x += stride) {
        const river = riverProfileAt(seed, k, x);
        if (river) line.push(x, river.zc);
        if (((x - x0) / stride & 15) === 0) yield;
      }
      // Split the river at tile boundaries so the same section is never
      // stroked twice, including on a meander across a horizontal seam.
      const l = simplify(line, step * 0.18);
      for (let i = 2; i < l.length; i += 2) {
        const x = l[i - 2]!, z = l[i - 1]!, dx = l[i]! - x, dz = l[i + 1]! - z;
        if (Math.min(z, z + dz) >= z1 || Math.max(z, z + dz) < z0) continue;
        const lo = dz ? Math.max(0, Math.min((z0 - z) / dz, (z1 - z) / dz)) : 0;
        const hi = dz ? Math.min(1, Math.max((z0 - z) / dz, (z1 - z) / dz)) : 1;
        const path = tile.streams ??= ctx.newPath();
        path.moveTo(x + lo * dx, z + lo * dz);
        path.lineTo(x + hi * dx, z + hi * dz);
      }
      for (let x = 3450; x < x1; x += 13500) {
        if (x < x0) continue;
        const river = riverProfileAt(seed, k, x);
        if (river && river.zc >= z0 && river.zc < z1) names.push({ kind: "river", name: toponym(seed, k, "river"), x, z: river.zc });
      }
    }
    if (b <= z0 || a >= z1) continue;
    for (let belt = Math.max(0, Math.floor(x0 / BELT)); belt * BELT < x1; belt++) {
      const key = k + "/" + belt;
      let marks = sites.get(key);
      if (!marks) {
        marks = yield* divide(seed, k, belt, a, b);
        if (sites.size >= 256) sites.delete(sites.keys().next().value!);
        sites.set(key, marks);
      }
      for (const f of marks) if (f.x >= x0 && f.x < x1 && f.z >= z0 && f.z < z1) names.push(f);
    }
  }
}

function* build(ctx: MapCtx, seed: number, tile: Tile, sites: Map<string, Landmark[]>): Generator<void> {
  yield* colours(seed, tile);
  yield* features(ctx, seed, tile, sites);
}

export class TerrainSurvey {
  private readonly tiles = new Map<string, Entry>();
  private readonly sites = new Map<string, Landmark[]>();
  private readonly queue: Entry[] = [];
  private onScreen = 0;
  private seed = NaN;
  private readonly lakes: Landmark[] = [];

  /** Prioritise visible tiles nearest the eye, then a fringe on all sides.
   * Only the work list changes on a pan. Half-built tiles remain resumable. */
  request(ctx: MapCtx, seed: number, box: Bounds, mpp: number, deferred: boolean): Relief {
    if (seed !== this.seed) {
      this.tiles.clear();
      this.sites.clear();
      this.seed = seed;
      this.lakes.length = 0;
      for (const [i, l] of passLakes(seed).entries()) this.lakes.push({ kind: "lake", name: toponym(seed, i - 1, "lake"), x: l.x, z: l.z });
    }
    const step = 2 ** Math.ceil(Math.log2(Math.max(4, 5 * mpp, (box.x1 - box.x0) / 120, (box.z1 - box.z0) / 120)));
    const span = CELLS * step;
    const cx = (box.x0 + box.x1) / 2, cz = (box.z0 + box.z1) / 2;
    const ring = deferred ? 1 : 0;
    this.queue.length = this.onScreen = 0;
    const relief: Relief = { tiles: [], names: [...this.lakes], pending: false };
    for (let j = Math.floor(box.z0 / span) - ring; j < Math.ceil(box.z1 / span) + ring; j++) {
      for (let i = Math.floor(box.x0 / span) - ring; i < Math.ceil(box.x1 / span) + ring; i++) {
        const x0 = i * span, z0 = j * span, x1 = x0 + span, z1 = z0 + span;
        if (x1 < -500) continue;
        const visible = x1 > box.x0 && z1 > box.z0 && x0 < box.x1 && z0 < box.z1;
        const key = step + "/" + i + "/" + j;
        let entry = this.tiles.get(key);
        if (entry) this.tiles.delete(key);
        else {
          const tile: Tile = { x0, z0, x1, z1, step, width: SIDE, height: SIDE, pixels: new Uint8Array(SIDE * SIDE), streams: null, names: [] };
          entry = { tile, job: build(ctx, seed, tile, this.sites) };
        }
        this.tiles.set(key, entry);
        if (!deferred && entry.job) {
          while (!entry.job.next().done) { /* synchronous map export */ }
          entry.job = null;
        }
        if (entry.job) {
          this.queue.push(entry);
          if (visible) { relief.pending = true; this.onScreen++; }
        } else if (visible) {
          relief.tiles.push(entry.tile);
          relief.names.push(...entry.tile.names);
        }
      }
    }
    const priority = ({ tile: t }: Entry): number => {
      const fringe = t.x1 <= box.x0 || t.z1 <= box.z0 || t.x0 >= box.x1 || t.z0 >= box.z1;
      return (fringe ? 100 : 0) + Math.hypot(t.x0 + span / 2 - cx, t.z0 + span / 2 - cz) / span;
    };
    this.queue.sort((a, b) => priority(a) - priority(b));
    while (this.tiles.size > CACHE_SIZE) this.tiles.delete(this.tiles.keys().next().value!);
    return relief;
  }

  pause(): void {
    this.queue.length = this.onScreen = 0;
  }

  advance(budget?: FrameBudget, visibleOnly = false): boolean {
    if (visibleOnly && !this.onScreen) return false;
    const entry = this.queue[0];
    if (!entry?.job) return false;
    for (let i = 0; i < 24; i++) {
      if (entry.job.next().done) {
        entry.job = null;
        this.queue.shift();
        if (this.onScreen) this.onScreen--;
        break;
      }
      if (budget?.exhausted()) break;
    }
    return true;
  }
}
