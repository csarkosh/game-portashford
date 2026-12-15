/**
 * The coast layer of the map: what lies along the coast beyond the town's own data, made in chunks as a view asks for them. The town's data (`mapData.ts`) carries the shore, the highway and the
 * railroad to `REACH` metres north and south of the anchor and the road inland of valley 0 to 3 km east; the coast goes on for ever, a highway beside the shore, a railroad beside the highway, and a
 * valley with a road inland every 9 km. Pure: no canvas and no DOM; the drawing is `mapDraw.ts`'s, from the chunks' polylines.
 *
 * A chunk is the coast's features for a stretch of z at one level of detail. A level samples the world's own lines at a step (32, 96, 288 or 864 m) and a chunk holds 64 steps (2048, 6144, 18 432 or
 * 55 296 m), so every chunk costs about the same whatever the scale: the shore found at each sample (a scan seaward of the highway and a bisection on the coast's own ground, as the town's site finds it),
 * the highway's centre by the engine's own line, the railroad beside it, the valleys' roads inland and their estuaries' water. The chunks lie from `REACH` outward either way (`index` 1, 2, 3 north and -1, -2, -3
 * south), and one more, `index` 0, holds the road inland of valley 0 past the town's 3 km. A chunk joins its neighbour at the same z with the same point, and the town's data at `REACH` with the
 * highway's and the railroad's own end points; its land begins on the town's own shore samples at the site's end, so that the shore carried straight on by the town's data is not drawn.
 *
 * The cache is bounded (`MAX_CHUNKS`): a chunk is made on first asking and the least recently used goes when there are more.
 */
import { SEA_LEVEL, bridgeSpanFor, bridgeSpansIn, estuaryProfileAt, inlandRoadAt, roadCenterX, valleyZAt, type BridgeSpan } from "@csarkosh/engine/sim/olympic";
import { VALLEY_SPACING } from "@csarkosh/engine/sim/valleys";
import { SOUND } from "../../sim/town/sound.js";
import { regionJob, roadReach, type Region } from "./mapRegion.js";
import { planFor } from "../../sim/town/planFor.js";
import { RAIL_OFFSET } from "../../sim/town/rail.js";
import { railSpansIn } from "../../sim/town/railSpans.js";
import { siteFor } from "../../sim/town/siteFor.js";
import { siteGround } from "../../sim/town/siteGround.js";
import { VG_HALF, VG_TO } from "../../sim/town/villageTuning.js";
import { COAST_STEP_MS, type FrameBudget } from "./mapBudget.js";
import { AVENUE, CELL, HIGHWAY, MAIN, REACH, ROAD, type MapData, type Poly, type Seg } from "./mapData.js";

/** How many steps of its level's sampling a chunk holds. */
export const CHUNK_STEPS = 64;
/** The most yields of a chunk's job one step runs (the valleys' roads and the estuaries yield without samples of the ground): a ceiling beside `STEP_BUDGET`. */
export const STEP_UNITS = 128;
/** How many chunks the layer keeps half made at once. */
export const MAX_JOBS = 6;
/** How many chunks the layer keeps, of every level together: the one used longest ago goes first. */
export const MAX_CHUNKS = 24;
/** How far east the land is drawn from the shore's easternmost point, metres (the engine's valleys are not asked past 200 km). */
export const LAND_EAST = 100_000;
/** The highway's roadway width and the right of way, as the town's carried highway has them. */
export const HIGHWAY_W = 11;
/** The shore's scan seaward of the highway reaches this far, metres (as the site's does). */
const SHORE_REACH = 400;

/** The least a valley's road is carried inland at any level, metres: past the farthest a village's centre stands from the road's start (`VG_TO`), its half length and a margin, so that a village never lies beyond the end of its road. */
export const ROAD_LEAST = VG_TO + VG_HALF + 2000;

/** A level of detail: the sampling step along z, the metres a pixel up to which it is used, the shore's scan step and bisection, how far inland the valleys' roads run, and their sampling along x. */
export type CoastLevel = {
  readonly step: number;
  readonly size: number;
  readonly maxMpp: number;
  readonly scan: number;
  readonly bisect: number;
  readonly inland: number;
  readonly roadStep: number;
  /** The railroad's trestles: from the world's own spans (0), from the highway's bridges (1), or none (2). */
  readonly trestles: 0 | 1 | 2;
};
export const COAST_LEVELS: readonly CoastLevel[] = [
  { step: 32, size: 32 * CHUNK_STEPS, maxMpp: 2, scan: 16, bisect: 9, inland: Math.max(8000, ROAD_LEAST), roadStep: 64, trestles: 0 },
  { step: 96, size: 96 * CHUNK_STEPS, maxMpp: 6, scan: 24, bisect: 8, inland: Math.max(16000, ROAD_LEAST), roadStep: 128, trestles: 1 },
  { step: 288, size: 288 * CHUNK_STEPS, maxMpp: 18, scan: 32, bisect: 7, inland: 32000, roadStep: 512, trestles: 2 },
  { step: 864, size: 864 * CHUNK_STEPS, maxMpp: Infinity, scan: 32, bisect: 7, inland: 28000, roadStep: 1024, trestles: 2 },
];

/** The level a view of `mpp` metres a pixel draws from. */
export function levelFor(mpp: number): number {
  for (let i = 0; i < COAST_LEVELS.length; i++) if (mpp <= (COAST_LEVELS[i] as CoastLevel).maxMpp) return i;
  return COAST_LEVELS.length - 1;
}

/** What making a chunk asked of the simulation: ground samples, road centres, inland road samples, and the valleys' and the railroad's records. */
export type CoastCalls = { ground: number; road: number; inland: number; estuary: number; spans: number };

export type CoastChunk = Region & {
  readonly level: number;
  readonly index: number;
  /** The z the chunk covers, south to north. */
  readonly z0: number;
  readonly z1: number;
  /** The shore as x, z pairs, south to north (a sample before and after the chunk's own, so that neighbours overlap). */
  readonly shore: readonly number[];
  /** The land: the shore and the far edge east. */
  readonly land: Poly;
  /** The highway's centre line and the railroad's, as polylines (x, z pairs): the plain stretches, the highway's bridges, the railroad's trestles. */
  readonly highway: readonly (readonly number[])[];
  readonly bridges: readonly (readonly number[])[];
  readonly rails: readonly (readonly number[])[];
  readonly trestles: readonly (readonly number[])[];
  /** The valleys' roads inland. */
  readonly roads: readonly (readonly number[])[];
  /** The valleys' estuaries' water. */
  readonly water: readonly Poly[];
  readonly calls: CoastCalls;
  /** The order of last use, for the cache. */
  used: number;
};

/** What the layer needs of the town: the widths the town draws with, and where its real samples and its carried lines end. */
export type CoastTown = {
  readonly seed: number;
  readonly ax: number;
  readonly z0: number;
  readonly z1: number;
  /** The shore's real samples from the site, south to north (x, z pairs), before the town's data carries it straight on. */
  readonly real: readonly number[];
  readonly inland: { readonly w: number; readonly cls: number } | null;
};

const TOWNS = new WeakMap<MapData, CoastLayer>();

/** The coast layer of a map's data: made on first asking and kept with it. */
export function coastFor(data: MapData): CoastLayer {
  let layer = TOWNS.get(data);
  if (layer === undefined) {
    layer = new CoastLayer(coastTownOf(data));
    TOWNS.set(data, layer);
  }
  return layer;
}

/** What the layer takes from a map's data and the town's site and plan. */
export function coastTownOf(data: MapData): CoastTown {
  const site = siteFor(data.seed);
  const plan = planFor(data.seed);
  const route = plan.streets.find((s) => s.kind === "route");
  return { seed: data.seed, ax: site.anchor.x, z0: data.z0, z1: data.z1, real: realShore(data), inland: route === undefined ? null : { w: route.roadway, cls: AVENUE } };
}

/** The shore's samples of the site, without the two points the town's data carries it straight on to: x, z pairs from south to north. */
export function realShore(data: Pick<MapData, "shore">): number[] {
  return data.shore.slice(2, data.shore.length - 2);
}

export class CoastLayer {
  private readonly chunks = new Map<number, CoastChunk>();
  private clock = 0;
  /** How many chunks have been made, in all. */
  made = 0;

  constructor(readonly town: CoastTown) {}

  private static key(level: number, index: number): number {
    return level * 8192 + (index + 4096);
  }

  get size(): number {
    return this.chunks.size;
  }

  /** The chunk, if it is made (and so used now). */
  peek(level: number, index: number): CoastChunk | undefined {
    const c = this.chunks.get(CoastLayer.key(level, index));
    if (c !== undefined) c.used = ++this.clock;
    return c;
  }

  private readonly jobs = new Map<number, Generator<number, CoastChunk, void>>();

  /**
   * Does one step of making a chunk that is not made (begun if it is not begun): answers the chunk when that step finished it, or undefined while there is more to do. A step runs the chunk's job until `COAST_STEP_MS` have passed by the budget's clock (or the
   * frame's budget is spent), or, with no budget, until it has made `STEP_BUDGET` samples of the ground: the sample count is a ceiling either way, and the job yields after every sample, so a step is never more than one sample over its time. At most `MAX_JOBS`
   * chunks are kept half made (the oldest begun goes).
   */
  step(level: number, index: number, budget?: FrameBudget): CoastChunk | undefined {
    const have = this.peek(level, index);
    if (have !== undefined) return have;
    const key = CoastLayer.key(level, index);
    let job = this.jobs.get(key);
    if (job === undefined) {
      job = chunkJob(this.town, level, index);
      this.jobs.set(key, job);
      while (this.jobs.size > MAX_JOBS) {
        const first = this.jobs.keys().next().value as number;
        this.jobs.delete(first);
      }
    }
    const t0 = budget?.clock();
    let base = -1;
    let yields = 0;
    for (;;) {
      const r = job.next();
      if (r.done === true) {
        this.jobs.delete(key);
        return this.install(level, index, r.value);
      }
      if (base < 0) base = r.value;
      yields++;
      if (r.value - base >= STEP_BUDGET || yields >= STEP_UNITS) return undefined;
      if (budget !== undefined) {
        const now = budget.clock();
        if (now - (t0 as number) >= COAST_STEP_MS || budget.over(now)) return undefined;
      }
    }
  }

  /** The chunk, made at once if it is not. */
  get(level: number, index: number): CoastChunk {
    const have = this.peek(level, index);
    if (have !== undefined) return have;
    this.jobs.delete(CoastLayer.key(level, index));
    return this.install(level, index, makeChunk(this.town, level, index));
  }

  private install(level: number, index: number, c: CoastChunk): CoastChunk {
    c.used = ++this.clock;
    this.chunks.set(CoastLayer.key(level, index), c);
    this.made++;
    while (this.chunks.size > MAX_CHUNKS) {
      let oldest: number | null = null;
      let at = Infinity;
      for (const [k, v] of this.chunks) if (v.used < at && v !== c) {
        at = v.used;
        oldest = k;
      }
      if (oldest === null) break;
      this.chunks.delete(oldest);
    }
    return c;
  }

  /**
   * The indices of the chunks of a level whose z meets `lo` to `hi`: the centre one (index 0) when the range meets the town's own z and `xHi` is past where the town's road inland ends, and the ones north and south.
   * Appended to `out`, nearest the town first.
   */
  indicesIn(level: number, lo: number, hi: number, xHi: number, out: number[] = []): number[] {
    const { z0, z1, ax } = this.town;
    const size = (COAST_LEVELS[level] as CoastLevel).size;
    if (hi > z0 && lo < z1 && (xHi > ax + z1 - 100 || lo < -SOUND.SOUND_TOWN || hi > SOUND.SOUND_TOWN)) out.push(0);
    if (hi > z1) {
      const first = Math.floor((Math.max(lo, z1) - z1) / size) + 1;
      const last = Math.max(first, Math.ceil((hi - z1) / size));
      for (let i = first; i <= last; i++) out.push(i);
    }
    if (lo < z0) {
      const first = Math.floor((z0 - Math.min(hi, z0)) / size) + 1;
      const last = Math.max(first, Math.ceil((z0 - lo) / size));
      for (let i = first; i <= last; i++) out.push(-i);
    }
    return out;
  }
}

/** The z range an index of a level covers (the centre's is the town's own), south to north. */
export function chunkRange(town: Pick<CoastTown, "z0" | "z1">, level: number, index: number): { z0: number; z1: number } {
  const size = (COAST_LEVELS[level] as CoastLevel).size;
  if (index === 0) return { z0: town.z0, z1: town.z1 };
  if (index > 0) return { z0: town.z1 + (index - 1) * size, z1: town.z1 + index * size };
  return { z0: town.z0 - -index * size, z1: town.z0 - (-index - 1) * size };
}

/**
 * The shore at a z: the first ground at or under the sea going seaward from the highway's centre, found by a scan and a fixed number of bisection steps (the site's own search, at a coarser step). A generator: it yields after every sample of the ground, so that a step
 * of a chunk can stop on the clock (`CoastLayer.step`); it answers the shore's x.
 */
function* shoreSteps(town: CoastTown, lv: CoastLevel, z: number, calls: CoastCalls): Generator<number, number, void> {
  const from = roadCenterX(town.seed, z);
  calls.road++;
  let land = from;
  let sea = from - SHORE_REACH;
  for (let k = 1; k * lv.scan <= SHORE_REACH; k++) {
    const x = from - k * lv.scan;
    calls.ground++;
    const wet = siteGround(town.seed, x, z).h <= SEA_LEVEL;
    yield calls.ground;
    if (wet) {
      sea = x;
      break;
    }
    land = x;
  }
  for (let i = 0; i < lv.bisect; i++) {
    const mid = (land + sea) / 2;
    calls.ground++;
    if (siteGround(town.seed, mid, z).h > SEA_LEVEL) land = mid;
    else sea = mid;
    yield calls.ground;
  }
  return (land + sea) / 2;
}

/** Cuts a z-ordered list of samples into runs by whether their middle lies in one of the (sorted, disjoint) `spans`. */
function runs(pts: readonly number[], spans: readonly { a: number; b: number }[]): { plain: number[][]; inside: number[][] } {
  const plain: number[][] = [];
  const inside: number[][] = [];
  let cur: number[] = [];
  let curIn = false;
  for (let i = 2; i < pts.length; i += 2) {
    const zm = ((pts[i - 1] as number) + (pts[i + 1] as number)) / 2;
    const isIn = spans.some((s) => zm > s.a && zm < s.b);
    if (cur.length === 0 || isIn !== curIn) {
      if (cur.length > 0) (curIn ? inside : plain).push(cur);
      cur = [pts[i - 2] as number, pts[i - 1] as number];
      curIn = isIn;
    }
    cur.push(pts[i] as number, pts[i + 1] as number);
  }
  if (cur.length > 0) (curIn ? inside : plain).push(cur);
  return { plain, inside };
}

/** The z samples of a level between `a` and `b` (the grid anchored at the town's edge `anchor`), the ends included, and the exact `cuts` that lie between them. */
function zGrid(anchor: number, step: number, a: number, b: number, cuts: readonly number[]): number[] {
  const out: number[] = [a];
  for (let m = Math.floor((a - anchor) / step) + 1; anchor + m * step < b - 1e-6; m++) {
    const z = anchor + m * step;
    if (z > a + 1e-6) out.push(z);
  }
  out.push(b);
  for (const c of cuts) if (c > a + 1e-6 && c < b - 1e-6) out.push(c);
  out.sort((p, q) => p - q);
  return out;
}

/** How many samples of the ground one step of a chunk's making takes at the most (`chunkJob` yields before it would go over). */
export const STEP_BUDGET = 100;

/** Makes the chunk of a level and index at once. */
export function makeChunk(town: CoastTown, level: number, index: number): CoastChunk {
  const job = chunkJob(town, level, index);
  for (;;) {
    const r = job.next();
    if (r.done === true) return r.value;
  }
}

/**
 * The making of a chunk as steps: each `next()` does a bounded piece (at most `STEP_BUDGET` samples of the ground, and a phase's other work: the valleys' records, the highway's line, the railroad's spans, one valley's road and water)
 * and each yields the ground samples made so far, and the last answers the chunk, bit for bit the one `makeChunk` makes whole.
 */
export function* chunkJob(town: CoastTown, level: number, index: number): Generator<number, CoastChunk, void> {
  const lv = COAST_LEVELS[level] as CoastLevel;
  const calls: CoastCalls = { ground: 0, road: 0, inland: 0, estuary: 0, spans: 0 };
  const { z0, z1 } = chunkRange(town, level, index);
  const seed = town.seed;
  const anchor = index > 0 ? town.z1 : town.z0;
  const centre = index === 0;
  const region = yield* regionJob(seed, z0, z1, level, calls.ground);
  const empty: number[][] = [];
  if (centre) {
    const roads: number[][] = [];
    const road = yield* valleyRoadSteps(town, lv, 0, calls, z0, z1, true);
    if (road !== null) roads.push(road);
    return { ...region, level, index, z0, z1, shore: [], land: [], highway: empty, bridges: empty, rails: empty, trestles: empty, roads, water: [], calls, used: 0 };
  }

  const spans = bridgeSpansIn(seed, z0 - lv.step, z1 + lv.step);
  calls.spans++;
  yield calls.ground;

  // The shore: a sample before and after the chunk's own range, the town's real samples before the first chunk's (where the site ends), the bridges' notches where a valley's mouth is.
  const zs = zGrid(anchor, lv.step, z0 - lv.step, z1 + lv.step, []);
  const real = town.real;
  const realEnd = index > 0 ? (real[real.length - 1] as number) : (real[1] as number);
  const inside = (z: number): BridgeSpan | undefined => spans.find((s) => z > s.zA && z < s.zB);
  const shore: number[] = [];
  let list = zs;
  if (index === 1) {
    // From the site's last real sample on: the grid points between it and the first chunk, then the chunk's.
    const first = zGrid(anchor, lv.step, realEnd, z0, []);
    list = [...first.slice(1, -1), ...zs];
    const n = real.length;
    for (let i = Math.max(0, n - 8); i < n; i += 2) shore.push(real[i] as number, real[i + 1] as number);
  }
  if (index === -1) {
    const last = zGrid(anchor, lv.step, z1, realEnd, []);
    list = [...zs, ...last.slice(1, -1)];
  }
  for (const z of list) {
    if (inside(z) !== undefined) continue;
    shore.push(yield* shoreSteps(town, lv, z, calls), z);
  }
  if (index === -1) {
    for (let i = 0; i < Math.min(real.length, 8); i += 2) shore.push(real[i] as number, real[i + 1] as number);
  }
  // A valley's mouth: the shore runs in to the highway across the bridge's span and out again.
  for (const s of spans) {
    if (s.zB < z0 - lv.step || s.zA > z1 + lv.step) continue;
    const a = yield* shoreSteps(town, lv, s.zA, calls);
    const b = yield* shoreSteps(town, lv, s.zB, calls);
    const ra = roadCenterX(seed, s.zA + 12);
    const rb = roadCenterX(seed, s.zB - 12);
    calls.road += 2;
    shore.push(a, s.zA, ra, s.zA + 12, rb, s.zB - 12, b, s.zB);
  }
  // In order of z (the pairs are a flat list).
  const pairs: { x: number; z: number }[] = [];
  for (let i = 0; i < shore.length; i += 2) pairs.push({ x: shore[i] as number, z: shore[i + 1] as number });
  pairs.sort((p, q) => p.z - q.z);
  const sh: number[] = [];
  let lastZ = -Infinity;
  for (const p of pairs) {
    if (p.z - lastZ < 1e-6) continue;
    lastZ = p.z;
    sh.push(p.x, p.z);
  }
  let maxX = -Infinity;
  for (let i = 0; i < sh.length; i += 2) maxX = Math.max(maxX, sh[i] as number);
  const east = maxX + LAND_EAST;
  const land: Poly = [...sh, east, sh[sh.length - 1] as number, east, sh[1] as number];

  yield calls.ground;
  // The highway and the railroad by the world's own line for them.
  const cuts: number[] = [];
  for (const s of spans) cuts.push(s.zA, s.zB);
  const hz = zGrid(anchor, lv.step, z0, z1, cuts);
  const hw: number[] = [];
  const rl: number[] = [];
  for (const z of hz) {
    const x = roadCenterX(seed, z);
    calls.road++;
    hw.push(x, z);
    rl.push(x - RAIL_OFFSET, z);
  }
  const bridgeSpans = spans.filter((s) => s.zB > z0 && s.zA < z1).map((s) => ({ a: s.zA, b: s.zB }));
  const hr = runs(hw, bridgeSpans);
  let railSpans: { a: number; b: number }[] = [];
  if (lv.trestles === 0) {
    for (const sp of railSpansIn(seed, z0, z1)) if (sp.kind === "trestle") railSpans.push({ a: sp.a, b: sp.b });
    calls.spans++;
    // The span's ends are on the grid, so that a trestle begins and ends at a vertex.
    const rz = zGrid(anchor, lv.step, z0, z1, railSpans.flatMap((s) => [s.a, s.b]));
    rl.length = 0;
    for (const z of rz) {
      rl.push(roadCenterX(seed, z) - RAIL_OFFSET, z);
      calls.road++;
    }
  } else if (lv.trestles === 1) railSpans = bridgeSpans.map((s) => ({ a: s.a - 4, b: s.b + 4 }));
  const rr = runs(rl, railSpans);
  yield calls.ground;

  // The valleys' roads inland and their estuaries' water.
  const roads: number[][] = [];
  const water: Poly[] = [];
  const kLo = Math.round((z0 - 2500) / VALLEY_SPACING);
  const kHi = Math.round((z1 + 2500) / VALLEY_SPACING);
  for (let k = kLo; k <= kHi; k++) {
    const mouth = valleyZAt(seed, k);
    if (mouth === null || k === 0 || mouth < z0 - 2500 || mouth > z1 + 2500) continue;
    const road = yield* valleyRoadSteps(town, lv, k, calls, z0 - 2 * lv.step, z1 + 2 * lv.step, false);
    if (road !== null) for (const run of clipRuns(road, z0 - 2 * lv.step, z1 + 2 * lv.step)) roads.push(run);
    const w = yield* estuaryWaterSteps(seed, k, lv, calls);
    if (w !== null) water.push(w);
    yield calls.ground;
  }

  return { ...region, level, index, z0, z1, shore: sh, land, highway: hr.plain, bridges: hr.inside, rails: rr.plain.concat(rr.inside), trestles: rr.inside, roads, water, calls, used: 0 };
}

/** The parts of a polyline (x, z pairs) whose points lie in z from `lo` to `hi`, each with one point beyond at either end. */
function clipRuns(line: readonly number[], lo: number, hi: number): number[][] {
  const out: number[][] = [];
  let cur: number[] = [];
  const n = line.length / 2;
  for (let i = 0; i < n; i++) {
    const z = line[i * 2 + 1] as number;
    const near = z >= lo && z <= hi;
    const nextIn = i + 1 < n && (line[i * 2 + 3] as number) >= lo && (line[i * 2 + 3] as number) <= hi;
    if (near || (cur.length === 0 && nextIn)) cur.push(line[i * 2] as number, z);
    else if (cur.length > 0) {
      cur.push(line[i * 2] as number, z);
      out.push(cur);
      cur = [];
    }
  }
  if (cur.length >= 4) out.push(cur);
  return out;
}

/**
 * Valley `k`'s road inland as a polyline from where it leaves the highway (the bridge's end on its bank) to `lv.inland` metres east of it, sampled every `lv.roadStep` along x. Valley 0's begins 40 m short of where the town's data
 * ends it (3 km east of the anchor) and runs on from there.
 */
function* valleyRoadSteps(town: CoastTown, lv: CoastLevel, k: number, calls: CoastCalls, zLo: number, zHi: number, past: boolean): Generator<number, number[] | null, void> {
  const seed = town.seed;
  let x0: number;
  if (past) x0 = town.ax + REACH - 40;
  else {
    const sp = bridgeSpanFor(seed, k);
    calls.spans++;
    if (sp === null) return null;
    const r0 = inlandRoadAt(seed, k, Math.max(sp.xA, sp.xB));
    calls.inland++;
    if (r0 === null) return null;
    x0 = r0.startX;
  }
  const out: number[] = [];
  const end = x0 + (past ? 40 : 0) + lv.inland;
  const gate = roadReach(seed, k);
  if (!past) {
    const r0 = inlandRoadAt(seed, k, x0);
    calls.inland++;
    if (r0 !== null) out.push(x0, r0.startZ);
  }
  for (const x of zGrid(x0, lv.roadStep, x0, end, [gate])) {
    if (x === x0 && !past) continue;
    const r = inlandRoadAt(seed, k, x);
    calls.inland++;
    if ((calls.inland & 3) === 0) yield calls.ground;
    if (r === null) {
      if (past) continue;
      break;
    }
    out.push(x, r.centreZ);
  }
  void zLo;
  void zHi;
  return out.length >= 4 ? out : null;
}

/** The water of valley `k`'s estuary, from the narrows to the head of tide, as a polygon on the middle of each station's wet and dry half widths; null if it has none. */
function* estuaryWaterSteps(seed: number, k: number, lv: CoastLevel, calls: CoastCalls): Generator<number, Poly | null, void> {
  const sp = bridgeSpanFor(seed, k);
  if (sp === null) return null;
  const at = estuaryProfileAt(seed, k, Math.max(sp.xA, sp.xB) + 10);
  calls.estuary++;
  if (at === null) return null;
  const north: number[] = [];
  const south: number[] = [];
  const step = Math.max(32, lv.step);
  for (let x = at.narrowsX; x <= at.headX + step; x += step) {
    const e = estuaryProfileAt(seed, k, x);
    calls.estuary++;
    if ((calls.estuary & 3) === 0) yield calls.ground;
    if (e === null) continue;
    north.push(x, e.axisZ + (e.wetP + e.dryP) / 2);
    south.push(x, e.axisZ - (e.wetM + e.dryM) / 2);
  }
  if (north.length < 4) return null;
  const poly: number[] = [...north];
  for (let i = south.length - 2; i >= 0; i -= 2) poly.push(south[i] as number, south[i + 1] as number);
  return poly;
}

/** The town as a view far away draws it: the water, the built-up ground, the highway, the avenues and the main streets and the roads out, and the railroad. */
export type Overview = {
  readonly water: readonly Poly[];
  readonly built: readonly Poly[];
  readonly segs: readonly Seg[];
  readonly rails: readonly Seg[];
  readonly trestles: readonly Seg[];
};

/** The overview of a map's data: every cell that holds a building as a block of ground (cells in a column joined), and the long streets. Made once, from the data's cells. */
export function overviewOf(data: MapData): Overview {
  const water = new Set<Poly>();
  const cols = new Map<number, number[]>();
  const trestles = new Set<Seg>();
  for (const c of data.cells.values()) {
    for (const p of c.water) water.add(p);
    for (const t of c.trestles) trestles.add(t);
    if (c.building.length + c.landmark.length + c.enterable.length > 0) {
      const col = cols.get(c.cx);
      if (col === undefined) cols.set(c.cx, [c.cz]);
      else col.push(c.cz);
    }
  }
  const built: Poly[] = [];
  const xs = [...cols.keys()].sort((a, b) => a - b);
  for (const cx of xs) {
    const zs = (cols.get(cx) as number[]).sort((a, b) => a - b);
    let from = zs[0] as number;
    let prev = from;
    for (let i = 1; i <= zs.length; i++) {
      const z = zs[i];
      if (z !== undefined && z === prev + 1) {
        prev = z;
        continue;
      }
      built.push([cx * CELL, from * CELL, (cx + 1) * CELL, from * CELL, (cx + 1) * CELL, (prev + 1) * CELL, cx * CELL, (prev + 1) * CELL]);
      if (z !== undefined) {
        from = z;
        prev = z;
      }
    }
  }
  const segs = data.segments.filter((s) => s.cls === HIGHWAY || s.cls === AVENUE || s.cls === MAIN || s.cls === ROAD);
  return { water: [...water], built, segs, rails: data.rails, trestles: [...trestles] };
}
