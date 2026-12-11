/**
 * A trailhead (stage 14a): at each usable land-side pull-off, a foot trail round the pad's bank to a shelter 150 to 300 m in. The record is a pure function of the world's seed, the held stop table's row and the land: the search is
 * `trailSearch.ts`, this file smooths its node chain into a route, keeps the record, and answers the ask a feature mask or a solid makes (`trailNear`).
 *
 * **Reads of the roadside table are held ones only**: `windowFor` with the z in `ASK[0]`, `padAt`, a held window's table arrays and `centreOf` / `padX` of `frame.ts`. Nothing here makes a table, a window or a lookup (`roadsideAt`, `stopsFor`, `use`,
 * `loadPad` and `stopKind` are never called: `trailheadTable.test.ts` reads this folder's source for them).
 *
 * **The route**: the search's node chain, corners cut by Chaikin's rule twice (both ends kept), then resampled to stations 2 m apart along the polyline, the last station the site itself. `exit` is the first station the roadside lookup no longer holds (the end of the
 * graded reach), `leave` the pad's edge the route starts from (0 the back edge, 1 the +z end, 2 the -z end) and `postX`, `postZ` the marker post, 1.5 m to the side of the route where it leaves the flat.
 *
 * **Made once, never per sample.** `trailheadOf` makes a stop's record the first time it is asked and keeps it with its window (forgotten when the window is let go). Made in a different order, or again after being forgotten, a record is the same to the bit.
 * While one is being made `trailNear` answers null (`trailMaking`). `trailNear` itself allocates nothing once the window's records are made; the first ask of a window makes its small tables, and the first ask that meets an unmade record makes it.
 *
 * **Windows.** The search never leaves the window the stop's table belongs to (nodes outside its z range are closed), so a record does not depend on which neighbouring window a thread holds; the cost is that a trail beside a window's edge is cut short there.
 *
 * Simulation code: `+ - * /`, `floor`, `abs`, `min`, `max`, `sqrt` only.
 */
import { elevationSampleAt } from "@csarkosh/engine/sim/terrain";
import { centreOf } from "../roadside/frame.js";
import { padAt } from "../roadside/lookup.js";
import { SLOT } from "../roadside/tunables.js";
import { ASK, onDrop, stopNumber, windowFor, windowsOf, type StopWindow } from "../roadside/windows.js";
import type { TrailJob } from "./trailSearch.js";
import { beyondTown } from "../town/clearing.js";
import { GRID_BACK, GRID_REACH, WATER_MIN, backX, makingBegin, makingEnd, gridFirstX, gridFirstZ, gridLastX, gridLastZ, trailChain, trailEligible, trailJob, trailMaking, trailNodeInto, trailWork } from "./trailSearch.js";
import { TRAIL_GRID, TRAIL_ROCK } from "./tunables.js";

const { floor, abs, min, max, sqrt } = Math;
/** A local copy of the slot's length: the hot ask reads no imported binding for it. */
const SLOT_M = SLOT;

export { trailEligible, trailMaking, trailWork };
export type { TrailJob };
export { trailJob } from "./trailSearch.js";

/** Metres between a route's stations, and how far out of the pad's edge the marker post stands. */
export const TRAIL_STEP = 2;
export const POST_OUT = 1.5;
/** The post stands beside the first station this far or more outside the flat (the worn strip begins this far out: `FLAT_CLEAR` of `game/forest/trailKit.ts`). */
export const POST_CLEAR = 0.3;
/** The ground cover's band inside the graded reach begins at the first station this far outside the flat: the band's own reach (`PATH_BAND_COVER` and its ramp, 0.75 m) never touches the flat. */
export const REACH_CLEAR = 1;
/** A route's box grows by this much each way. */
export const BOX_MARGIN = 16;
/** The corner cuttings tried first, and the steepest the smoothed route may be between stations. */
export const TRAIL_SMOOTH = 2;
export const STATION_CLIMB = 0.8;
/** A station is nudged by up to `NUDGES` steps of `NUDGE_STEP` metres each side. */
export const NUDGES = 6;
export const NUDGE_PASSES = 3;
/** A nudged station keeps between these from its neighbours. */
export const NUDGE_GAP_MIN = 1.2;
export const NUDGE_GAP_MAX = 2.8;
export const NUDGE_STEP = 0.5;
/** The stations a segment box covers. */
const CHUNK = 16;
/** How far back from the site the arrival direction is taken, in stations. */
const ARRIVE_BACK = 5;
/** Pops a whole record may take in one go (a safety net: the grid has fewer nodes than this). */
const POPS_ALL = 1 << 30;

/** A trailhead's record. */
export type Trailhead = {
  readonly seed: number;
  /** The window's key, the stop's index in its table and its number in the world (`stopNumber`). */
  readonly key: number;
  readonly stop: number;
  readonly number: number;
  readonly hash: number;
  /** The shelter's site: x, z and the ground's height. */
  readonly x: number;
  readonly z: number;
  readonly h: number;
  /** The unit vector a walker arrives by (from the last station but five to the site). */
  readonly fx: number;
  readonly fz: number;
  /** The route's stations, 2 m apart, from the pad's flat to the site. */
  readonly xs: Float64Array;
  readonly zs: Float64Array;
  /** The first station outside the graded reach. */
  readonly exit: number;
  /** The first station `REACH_CLEAR` or more outside the pad's flat: from it to `exit` the route crosses the pad's graded reach, where the mask thins ground cover only (World Building's leave, 2026-12-10). */
  readonly reach: number;
  readonly postX: number;
  readonly postZ: number;
  readonly leave: number;
  /** How many times the corners were cut (2 unless the cut route was too steep on the real ground). */
  readonly passes: number;
  /** x0, z0, x1, z1 of the stations and the site, grown by `BOX_MARGIN`. */
  readonly box: Float64Array;
  /** A box per `CHUNK` segments from `exit` on (x0, z0, x1, z1), for the distance scan. */
  readonly chunks: Float64Array;
};

/** What `trailNear` leaves: the least distance from the point to the route's segments from `exit` on, and the distance to the site. */
export const TRAIL_D = new Float64Array(3);

// ---- making the route ----

/** Chaikin's corner cutting once, both ends kept: `n` points in, `2 n` out (n >= 2). */
function chaikin(xs: Float64Array, zs: Float64Array): [Float64Array, Float64Array] {
  const n = xs.length;
  const ox = new Float64Array(2 * n);
  const oz = new Float64Array(2 * n);
  ox[0] = xs[0] as number;
  oz[0] = zs[0] as number;
  let k = 1;
  for (let i = 0; i + 1 < n; i++) {
    const ax = xs[i] as number;
    const az = zs[i] as number;
    const bx = xs[i + 1] as number;
    const bz = zs[i + 1] as number;
    ox[k] = 0.75 * ax + 0.25 * bx;
    oz[k] = 0.75 * az + 0.25 * bz;
    k++;
    ox[k] = 0.25 * ax + 0.75 * bx;
    oz[k] = 0.25 * az + 0.75 * bz;
    k++;
  }
  ox[k] = xs[n - 1] as number;
  oz[k] = zs[n - 1] as number;
  return [ox, oz];
}

/** The polyline resampled to stations `TRAIL_STEP` apart from its start, its end the last station. */
function resample(px: Float64Array, pz: Float64Array): [Float64Array, Float64Array] {
  const n = px.length;
  let total = 0;
  for (let i = 0; i + 1 < n; i++) {
    const dx = (px[i + 1] as number) - (px[i] as number);
    const dz = (pz[i + 1] as number) - (pz[i] as number);
    total += sqrt(dx * dx + dz * dz);
  }
  const whole = floor(total / TRAIL_STEP);
  // A last stretch under half a step is absorbed into the one before it.
  const count = total - whole * TRAIL_STEP > TRAIL_STEP / 4 ? whole + 2 : whole + 1;
  const xs = new Float64Array(count);
  const zs = new Float64Array(count);
  xs[0] = px[0] as number;
  zs[0] = pz[0] as number;
  let seg = 0;
  let segStart = 0;
  for (let k = 1; k < count - 1; k++) {
    const at = k * TRAIL_STEP;
    for (;;) {
      const dx = (px[seg + 1] as number) - (px[seg] as number);
      const dz = (pz[seg + 1] as number) - (pz[seg] as number);
      const len = sqrt(dx * dx + dz * dz);
      if (segStart + len >= at || seg + 2 >= n) {
        const f = len > 0 ? (at - segStart) / len : 0;
        xs[k] = (px[seg] as number) + dx * f;
        zs[k] = (pz[seg] as number) + dz * f;
        break;
      }
      segStart += len;
      seg++;
    }
  }
  xs[count - 1] = px[n - 1] as number;
  zs[count - 1] = pz[n - 1] as number;
  return [xs, zs];
}

/** Whether a station may stand at `(x, z)` (height `h`): out of the water, on the pad's far side of its near edge, in the town's clear, and in no other stop's reach. */
function standable(job: TrailJob, x: number, z: number, h: number): boolean {
  const t = job.window.table;
  if (h < WATER_MIN) return false;
  if (!(x - centreOf(t, z) >= job.near)) return false;
  if (!beyondTown(job.seed, x, z)) return false;
  const p = padAt(job.seed, x, z);
  return p === -1 || p === job.stop;
}

/** Whether a station at `(cx, cz)` keeps between `NUDGE_GAP_MIN` and `NUDGE_GAP_MAX` from the stations at `(px, pz)` and `(qx, qz)` either side. */
function spaced(px: number, pz: number, cx: number, cz: number, qx: number, qz: number): boolean {
  const a = sqrt((cx - px) * (cx - px) + (cz - pz) * (cz - pz));
  const b = sqrt((qx - cx) * (qx - cx) + (qz - cz) * (qz - cz));
  return a >= NUDGE_GAP_MIN && a <= NUDGE_GAP_MAX && b >= NUDGE_GAP_MIN && b <= NUDGE_GAP_MAX;
}

/** The gradient between stations at `(ax, az)` of height `ha` and `(bx, bz)` of height `hb`. */
function gradient(ax: number, az: number, ha: number, bx: number, bz: number, hb: number): number {
  const dx = bx - ax;
  const dz = bz - az;
  const run = sqrt(dx * dx + dz * dz);
  return run > 0 ? abs(hb - ha) / run : 0;
}

/**
 * Walks the stations from the first to the last, and where a station's stretch before or after it is steeper than `STATION_CLIMB` tries it `NUDGES` sideways (across the route's line, nearest offsets first, either side) and keeps the first place that
 * brings both under, or else the one that leaves the steeper of the two least. The ends stay. Moves `xs` and `zs` in place; answers the steepest gradient between stations in the end, on the engine's ground.
 */
function nudge(job: TrailJob, xs: Float64Array, zs: Float64Array): number {
  const n = xs.length;
  const hs = new Float64Array(n);
  for (let k = 0; k < n; k++) hs[k] = elevationSampleAt(job.seed, xs[k] as number, zs[k] as number).h;
  for (let k = 1; k + 1 < n; k++) {
    const px = xs[k - 1] as number;
    const pz = zs[k - 1] as number;
    const ph = hs[k - 1] as number;
    const qx = xs[k + 1] as number;
    const qz = zs[k + 1] as number;
    const qh = hs[k + 1] as number;
    let x = xs[k] as number;
    let z = zs[k] as number;
    let h = hs[k] as number;
    let cost = max(gradient(px, pz, ph, x, z, h), gradient(x, z, h, qx, qz, qh));
    if (cost <= STATION_CLIMB) continue;
    const dx = qx - px;
    const dz = qz - pz;
    const len = sqrt(dx * dx + dz * dz);
    if (len === 0) continue;
    const ox = -dz / len;
    const oz = dx / len;
    const bx0 = xs[k] as number;
    const bz0 = zs[k] as number;
    for (let m = 1; m <= NUDGES; m++) {
      let done = false;
      for (let side = 0; side < 2; side++) {
        const d = (side === 0 ? m : -m) * NUDGE_STEP;
        const cx = bx0 + ox * d;
        const cz = bz0 + oz * d;
        const ch = elevationSampleAt(job.seed, cx, cz).h;
        const c = max(gradient(px, pz, ph, cx, cz, ch), gradient(cx, cz, ch, qx, qz, qh));
        if (c >= cost || !spaced(px, pz, cx, cz, qx, qz) || !standable(job, cx, cz, ch)) continue;
        x = cx;
        z = cz;
        h = ch;
        cost = c;
        if (c <= STATION_CLIMB) done = true;
      }
      if (done) break;
    }
    xs[k] = x;
    zs[k] = z;
    hs[k] = h;
  }
  let worst = 0;
  for (let k = 1; k < n; k++) worst = max(worst, gradient(xs[k - 1] as number, zs[k - 1] as number, hs[k - 1] as number, xs[k] as number, zs[k] as number, hs[k] as number));
  return worst;
}

/** How far outside the pad's flat `(x, z)` lies (0 on it). */
function outFlat(job: TrailJob, x: number, z: number): number {
  const u = x - centreOf(job.window.table, z);
  const du = max(job.near - u, u - job.uB, 0);
  const dz = max(job.zLoFlat - z, z - job.zHiFlat, 0);
  return sqrt(du * du + dz * dz);
}

/** What a try's steepness is raised by where it has a station on rock (more than any gradient). */
const ROCKY = 100;

/** Whether any station stands where the ground's own gradient is over `TRAIL_ROCK`. */
function onRock(seed: number, xs: Float64Array, zs: Float64Array): boolean {
  for (let k = 0; k < xs.length; k++) {
    const e = elevationSampleAt(seed, xs[k] as number, zs[k] as number);
    if (e.dx * e.dx + e.dz * e.dz > TRAIL_ROCK * TRAIL_ROCK) return true;
  }
  return false;
}

/** The record of a finished job, or null where the search found no site or every try of the route left a station on rock. */
export function trailFinish(job: TrailJob): Trailhead | null {
  makingBegin();
  try {
    return finish(job);
  } finally {
    makingEnd();
  }
}

function finish(job: TrailJob): Trailhead | null {
  const chain = trailChain(job);
  if (chain.length < 2) return null;
  const w = job.window;
  const t = w.table;
  const i = job.stop;
  const tmp = new Float64Array(3);
  let px: Float64Array = new Float64Array(chain.length);
  let pz: Float64Array = new Float64Array(chain.length);
  for (let k = 0; k < chain.length; k++) {
    trailNodeInto(job, chain[k] as number, tmp, 0);
    px[k] = tmp[0] as number;
    pz[k] = tmp[1] as number;
  }
  trailNodeInto(job, chain[chain.length - 1] as number, tmp, 0);
  const sx = tmp[0] as number;
  const sz = tmp[1] as number;
  const sh = tmp[2] as number;
  // Corner cutting twice; where that leaves a stretch steeper than `STATION_CLIMB` on the real ground (the cut leaves the nodes the search judged, and the ground is rougher than the grid), stations are nudged sideways
  // to the place that makes the stretch easiest; where that still leaves one, the route is tried again with the corners cut once, and then not at all. The least steep of the tries is kept.
  const rawX = px;
  const rawZ = pz;
  let xs: Float64Array = new Float64Array(0);
  let zs: Float64Array = new Float64Array(0);
  let passes = 0;
  let least = Infinity;
  for (let tries = TRAIL_SMOOTH; tries >= 0; tries--) {
    px = rawX;
    pz = rawZ;
    for (let pass = 0; pass < tries; pass++) [px, pz] = chaikin(px, pz);
    const [cx, cz] = resample(px, pz);
    let steep = nudge(job, cx, cz);
    for (let again = 1; again < NUDGE_PASSES && steep > STATION_CLIMB; again++) steep = nudge(job, cx, cz);
    // A try that leaves a station on ground the terrain paints as rock counts as steeper than any that does not.
    if (onRock(job.seed, cx, cz)) steep += ROCKY;
    if (steep < least) {
      least = steep;
      xs = cx;
      zs = cz;
      passes = tries;
    }
    if (steep <= STATION_CLIMB) break;
  }
  if (least >= ROCKY) return null;
  const n = xs.length;
  // The first station the roadside lookup no longer holds.
  let exit = n - 1;
  for (let k = 0; k < n; k++) {
    if (padAt(job.seed, xs[k] as number, zs[k] as number) === -1) {
      exit = k;
      break;
    }
  }
  let reach = exit;
  for (let k = 0; k < exit; k++) {
    if (outFlat(job, xs[k] as number, zs[k] as number) >= REACH_CLEAR) {
      reach = k;
      break;
    }
  }
  // The edge the route leaves by, and the post.
  const x0 = xs[0] as number;
  const z0 = zs[0] as number;
  const uFirst = x0 - centreOf(t, z0);
  const dBack = abs(uFirst - job.uB);
  const dHi = abs(z0 - job.zHiFlat);
  const dLo = abs(z0 - job.zLoFlat);
  let leave = 0;
  let best = dBack;
  if (dHi < best) {
    leave = 1;
    best = dHi;
  }
  if (dLo < best) leave = 2;
  // The post stands beside the route where it leaves the flat: `POST_OUT` to the side of the first station `POST_CLEAR` or more outside the flat, on the side that lies farther from the flat (so it is never on the lot, and the worn strip,
  // which begins between that station and the one before it, begins beside it).
  let kp = 0;
  while (kp < n - 2 && outFlat(job, xs[kp] as number, zs[kp] as number) < POST_CLEAR) kp++;
  const ka = kp > 0 ? kp - 1 : 0;
  let tx = (xs[kp + 1] as number) - (xs[ka] as number);
  let tz = (zs[kp + 1] as number) - (zs[ka] as number);
  const tl = sqrt(tx * tx + tz * tz);
  tx = tl > 0 ? tx / tl : 1;
  tz = tl > 0 ? tz / tl : 0;
  const lx = (xs[kp] as number) - tz * POST_OUT;
  const lz = (zs[kp] as number) + tx * POST_OUT;
  const rx = (xs[kp] as number) + tz * POST_OUT;
  const rz = (zs[kp] as number) - tx * POST_OUT;
  const left = outFlat(job, lx, lz) >= outFlat(job, rx, rz);
  const postX = left ? lx : rx;
  const postZ = left ? lz : rz;
  // The way a walker arrives.
  const a = max(0, n - 1 - ARRIVE_BACK);
  let fx = sx - (xs[a] as number);
  let fz = sz - (zs[a] as number);
  const fl = sqrt(fx * fx + fz * fz);
  if (fl > 0) {
    fx /= fl;
    fz /= fl;
  } else {
    fx = 1;
    fz = 0;
  }
  // The box, and the boxes of the distance scan.
  let bx0 = Infinity;
  let bz0 = Infinity;
  let bx1 = -Infinity;
  let bz1 = -Infinity;
  for (let k = 0; k < n; k++) {
    bx0 = min(bx0, xs[k] as number);
    bx1 = max(bx1, xs[k] as number);
    bz0 = min(bz0, zs[k] as number);
    bz1 = max(bz1, zs[k] as number);
  }
  const box = Float64Array.of(bx0 - BOX_MARGIN, bz0 - BOX_MARGIN, bx1 + BOX_MARGIN, bz1 + BOX_MARGIN);
  const segs = n - 1 - exit;
  const nc = segs > 0 ? floor((segs + CHUNK - 1) / CHUNK) : 0;
  const chunks = new Float64Array(nc * 4);
  for (let c = 0; c < nc; c++) {
    const k0 = exit + c * CHUNK;
    const k1 = min(k0 + CHUNK, n - 1);
    let cx0 = Infinity;
    let cz0 = Infinity;
    let cx1 = -Infinity;
    let cz1 = -Infinity;
    for (let k = k0; k <= k1; k++) {
      cx0 = min(cx0, xs[k] as number);
      cx1 = max(cx1, xs[k] as number);
      cz0 = min(cz0, zs[k] as number);
      cz1 = max(cz1, zs[k] as number);
    }
    chunks[c * 4] = cx0;
    chunks[c * 4 + 1] = cz0;
    chunks[c * 4 + 2] = cx1;
    chunks[c * 4 + 3] = cz1;
  }
  return {
    seed: job.seed,
    key: w.key,
    stop: i,
    number: stopNumber(w, i),
    hash: t.hash[i] as number,
    x: sx,
    z: sz,
    h: sh,
    fx,
    fz,
    xs,
    zs,
    exit,
    reach,
    postX,
    postZ,
    leave,
    passes,
    box,
    chunks,
  };
}

/** The record of stop `i` of the window made from scratch, to the end: null where the stop has no trail (not eligible, or no site reachable). Never inside a terrain sample. */
export function trailheadFor(w: StopWindow, i: number): Trailhead | null {
  const job = trailJob(w, i);
  if (job === null) return null;
  trailWork(job, POPS_ALL);
  return trailFinish(job);
}

// ---- the held records ----

type Held = {
  readonly window: StopWindow;
  /** Per stop: whether it is eligible, whether its record is made, the record, and the box of its grid (x0, z0, x1, z1: where a point may be in its reach). */
  readonly ok: Uint8Array;
  readonly made: Uint8Array;
  readonly recs: (Trailhead | null)[];
  readonly grid: Float64Array;
  /** The x range every eligible stop's grid covers, grown by a node: a point outside it is in no trailhead's reach (a quick reject). */
  readonly xLo: number;
  readonly xHi: number;
  /** Per slot of the table's index: 1 where an eligible stop stands within two slots (the slots `trailNear` looks at), else 0: a z away from every eligible stop is rejected by one read. */
  readonly near: Uint8Array;
};

/** The last window `trailNear` was answered from, with its seed and held records (the window stays the first that holds its z range until it is dropped, which forgets it here): a sample in it asks no registry. */
let lastSeed = NaN;
let lastWindow: StopWindow | null = null;
let lastHeld: Held | null = null;

const HELD: Held[] = [];

/** How many records `trailheadOf` has had to search for itself (not found made, by the scheduler's slices or by the start's making) since the thread began: a register, so that counting allocates nothing. The game's main thread keeps it at 0 once its stops are warmed ahead. */
const SYNC_MAKES = new Float64Array(1);
export function trailSyncMakes(): number {
  return SYNC_MAKES[0] as number;
}

onDrop((w) => {
  if (lastWindow === w) {
    lastSeed = NaN;
    lastWindow = null;
    lastHeld = null;
  }
  for (let k = 0; k < HELD.length; k++) {
    if ((HELD[k] as Held).window === w) {
      HELD.splice(k, 1);
      return;
    }
  }
});

/** Forgets every record this thread has made (for a test that makes them again). */
export function trailheadsForget(): void {
  HELD.length = 0;
  lastSeed = NaN;
  lastWindow = null;
  lastHeld = null;
}

function heldOf(w: StopWindow): Held {
  for (let k = 0; k < HELD.length; k++) if ((HELD[k] as Held).window === w) return HELD[k] as Held;
  const t = w.table;
  const ok = new Uint8Array(t.n);
  const grid = new Float64Array(t.n * 4);
  let xLo = Infinity;
  let xHi = -Infinity;
  for (let i = 0; i < t.n; i++) {
    if (!trailEligible(t, i)) continue;
    const z0 = t.z[i] as number;
    const xB = backX(t, i);
    if (!(xB === xB)) continue;
    ok[i] = 1;
    grid[i * 4] = gridFirstX(xB) * TRAIL_GRID;
    grid[i * 4 + 1] = gridFirstZ(z0) * TRAIL_GRID;
    grid[i * 4 + 2] = gridLastX(xB) * TRAIL_GRID;
    grid[i * 4 + 3] = gridLastZ(z0) * TRAIL_GRID;
    xLo = min(xLo, grid[i * 4] as number);
    xHi = max(xHi, grid[i * 4 + 2] as number);
  }
  const near = new Uint8Array(t.index.length);
  for (let k = 0; k < t.index.length; k++) {
    const i = t.index[k] as number;
    if (i < 0 || ok[i] !== 1) continue;
    for (let q = max(0, k - 2); q <= min(t.index.length - 1, k + 2); q++) near[q] = 1;
  }
  const h: Held = { window: w, near, ok, made: new Uint8Array(t.n), recs: new Array<Trailhead | null>(t.n).fill(null), grid, xLo: xLo - TRAIL_GRID, xHi: xHi + TRAIL_GRID };
  HELD.push(h);
  return h;
}

/** The record of stop `i` of the window, made the first time it is asked and kept with the window; null where the stop has none. Never inside a terrain sample. */
export function trailheadOf(w: StopWindow, i: number): Trailhead | null {
  const h = heldOf(w);
  if (h.ok[i] !== 1) return null;
  if (h.made[i] === 1) return h.recs[i] as Trailhead | null;
  SYNC_MAKES[0] = (SYNC_MAKES[0] as number) + 1;
  const rec = trailheadFor(w, i);
  h.recs[i] = rec;
  h.made[i] = 1;
  return rec;
}

/**
 * The record of stop `i` if it has been made (a record, or null where the stop has none), and `undefined` where it has not: asks nothing of the land and makes nothing (the drawing's per-frame look at what the scheduler has made). Makes
 * the window's small tables the first time it is asked of a window.
 */
export function trailheadHeld(w: StopWindow, i: number): Trailhead | null | undefined {
  const h = heldOf(w);
  if (h.ok[i] !== 1) return null;
  return h.made[i] === 1 ? (h.recs[i] as Trailhead | null) : undefined;
}

/** Whether the window is still one this thread holds (a window let go is not kept in the records' registry). */
function holds(w: StopWindow): boolean {
  const list = windowsOf(w.seed);
  for (let k = 0; k < list.length; k++) if (list[k] === w) return true;
  return false;
}

/**
 * Finishes a job that `trailWork` has run to its end (in slices, by the scheduler) and keeps the record as `trailheadOf` would have: `trailheadOf` then answers it without searching again. The record is the same to the bit as the one `trailheadFor` makes
 * at once (the search's order is total and does not depend on how its pops were divided between calls). Where the record is already made (something asked for it meanwhile) the one held is returned; where the window has been let go meanwhile the record is
 * returned and kept nowhere.
 */
export function trailheadComplete(job: TrailJob): Trailhead | null {
  const w = job.window;
  if (!holds(w)) return trailFinish(job);
  const h = heldOf(w);
  if (h.made[job.stop] === 1) return h.recs[job.stop] as Trailhead | null;
  const rec = trailFinish(job);
  h.recs[job.stop] = rec;
  h.made[job.stop] = 1;
  return rec;
}

/** Every record of the window that exists, in stop order (made now where not yet made). For tests and tools: it makes an array. */
export function trailheadsOfWindow(w: StopWindow): Trailhead[] {
  const out: Trailhead[] = [];
  for (let i = 0; i < w.table.n; i++) {
    const r = trailheadOf(w, i);
    if (r !== null) out.push(r);
  }
  return out;
}

/** How many of the window's stops are eligible for a trail. */
export function trailEligibleCount(w: StopWindow): number {
  const h = heldOf(w);
  let n = 0;
  for (let i = 0; i < w.table.n; i++) n += h.ok[i] as number;
  return n;
}

/** Whether the point is within the stop's grid grown by one node. */
function inGrid(g: Float64Array, i: number, x: number, z: number): boolean {
  return x >= (g[i * 4] as number) - TRAIL_GRID && x <= (g[i * 4 + 2] as number) + TRAIL_GRID && z >= (g[i * 4 + 1] as number) - TRAIL_GRID && z <= (g[i * 4 + 3] as number) + TRAIL_GRID;
}

/** Out of line: the held records of the window of `seed` that holds `z`, remembered as the last asked (`windowFor` with the z in `ASK[0]`; where there is none, the empty one, which no point is in). */
const NONE_HELD: Held = { window: null as unknown as StopWindow, ok: new Uint8Array(0), made: new Uint8Array(0), recs: [], grid: new Float64Array(0), xLo: Infinity, xHi: -Infinity, near: new Uint8Array(0) };
function taken(seed: number, z: number): Held {
  ASK[0] = z;
  const w = windowFor(seed);
  if (w === null) return NONE_HELD;
  const h = heldOf(w);
  lastSeed = seed;
  lastWindow = w;
  lastHeld = h;
  return h;
}

/**
 * The trailhead whose box holds `(x, z)`, or null; where several do, the one whose route (from `exit` on) or site is nearest the point (the lowest slot and then index on a tie). The window holding `z` is the one asked (`windowFor`; null where this thread holds none: nothing is made of a table), and its stops standing
 * within two slots of `z` are looked at. A record not yet made is made now (slow: a search; the scheduler should have made it first), except while another is being made, when the answer is null. Leaves `TRAIL_D`: the least distance to the route's
 * segments from `exit` on (1e9 where it has none), and the distance to the site. Allocates nothing once the window's records are made.
 */
export function trailNear(seed: number, x: number, z: number): Trailhead | null {
  // The quick rejects come first (a sample far from every pull-off answers null after a few comparisons and one read); the making flag is looked at only where an answer could be given.
  let h: Held;
  if (lastWindow !== null && seed === lastSeed && z >= lastWindow.zLo && z < lastWindow.zHi) h = lastHeld as Held;
  else if (trailMaking()) return null;
  else h = taken(seed, z);
  if (x < h.xLo || x > h.xHi) return null;
  const w = h.window;
  const t = w.table;
  const s0 = floor(z / SLOT_M) - (t.firstSlot - 1);
  if (s0 < 0 || s0 >= h.near.length || h.near[s0] !== 1 || trailMaking()) return null;
  let best: Trailhead | null = null;
  let bestD = 1e18;
  let last: Trailhead | null = null;
  for (let k = s0 - 2; k <= s0 + 2; k++) {
    if (k < 0 || k >= t.index.length) continue;
    const i = t.index[k] as number;
    if (i < 0 || h.ok[i] !== 1 || !inGrid(h.grid, i, x, z)) continue;
    const rec = h.made[i] === 1 ? (h.recs[i] as Trailhead | null) : trailheadOf(w, i);
    if (rec === null) continue;
    const b = rec.box;
    if (x < (b[0] as number) || x > (b[2] as number) || z < (b[1] as number) || z > (b[3] as number)) continue;
    measure(rec, x, z);
    last = rec;
    // Where two boxes hold the point, the record whose route or site is nearer the point is the one answered.
    const d = min(min(TRAIL_D[0] as number, TRAIL_D[1] as number), TRAIL_D[2] as number);
    if (best === null || d < bestD) {
      best = rec;
      bestD = d;
    }
  }
  if (best !== null && best !== last) measure(best, x, z);
  return best;
}

/** Leaves `TRAIL_D` for the point and the record: a box per `CHUNK` segments is looked at only where it could hold something nearer than what has been found. */
function measure(rec: Trailhead, x: number, z: number): void {
  const dxs = x - rec.x;
  const dzs = z - rec.z;
  TRAIL_D[1] = sqrt(dxs * dxs + dzs * dzs);
  const xs = rec.xs;
  const zs = rec.zs;
  const n = xs.length;
  const chunks = rec.chunks;
  let best2 = 1e18;
  for (let c = 0; c * 4 < chunks.length; c++) {
    const ex = max(max((chunks[c * 4] as number) - x, x - (chunks[c * 4 + 2] as number)), 0);
    const ez = max(max((chunks[c * 4 + 1] as number) - z, z - (chunks[c * 4 + 3] as number)), 0);
    if (ex * ex + ez * ez >= best2) continue;
    const k0 = rec.exit + c * CHUNK;
    const k1 = min(k0 + CHUNK, n - 1);
    for (let k = k0; k < k1; k++) {
      const ax = xs[k] as number;
      const az = zs[k] as number;
      const bx = (xs[k + 1] as number) - ax;
      const bz = (zs[k + 1] as number) - az;
      const px = x - ax;
      const pz = z - az;
      const l2 = bx * bx + bz * bz;
      let f = l2 > 0 ? (px * bx + pz * bz) / l2 : 0;
      f = f < 0 ? 0 : f > 1 ? 1 : f;
      const qx = px - bx * f;
      const qz = pz - bz * f;
      const d2 = qx * qx + qz * qz;
      if (d2 < best2) best2 = d2;
    }
  }
  TRAIL_D[0] = best2 < 1e18 ? sqrt(best2) : 1e9;
  // The stretch across the graded reach (a few segments): looked at only by a point within `BOX_MARGIN` of its two ends' box.
  let best3 = 1e18;
  const r0 = rec.reach;
  const r1 = rec.exit;
  if (r0 < r1) {
    const ax0 = xs[r0] as number;
    const az0 = zs[r0] as number;
    const ax1 = xs[r1] as number;
    const az1 = zs[r1] as number;
    if (x >= min(ax0, ax1) - BOX_MARGIN && x <= max(ax0, ax1) + BOX_MARGIN && z >= min(az0, az1) - BOX_MARGIN && z <= max(az0, az1) + BOX_MARGIN) {
      for (let k = r0; k < r1; k++) {
        const ax = xs[k] as number;
        const az = zs[k] as number;
        const bx = (xs[k + 1] as number) - ax;
        const bz = (zs[k + 1] as number) - az;
        const px = x - ax;
        const pz = z - az;
        const l2 = bx * bx + bz * bz;
        let f = l2 > 0 ? (px * bx + pz * bz) / l2 : 0;
        f = f < 0 ? 0 : f > 1 ? 1 : f;
        const qx = px - bx * f;
        const qz = pz - bz * f;
        const d2 = qx * qx + qz * qz;
        if (d2 < best3) best3 = d2;
      }
    }
  }
  TRAIL_D[2] = best3 < 1e18 ? sqrt(best3) : 1e9;
}

export { GRID_BACK, GRID_REACH };
