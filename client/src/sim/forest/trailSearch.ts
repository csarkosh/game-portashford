/**
 * The search that finds a trailhead's shelter site and the way to it (stage 14a): one pull-off's job, made once, run in slices.
 *
 * **The grid.** World-aligned nodes every `TRAIL_GRID` metres over the box x in `[xB - 8, xB + 332]`, z in `[z0 - 332, z0 + 332]` (snapped outward to the grid), `xB` being the x of the pad's back edge at the stop's centre. A node's height
 * is the engine's ground (`elevationSampleAt`), read the first time the search needs it. A node is **closed** if its height is under `WATER_MIN`, if it lies between the road and the pad's near edge, if it lies outside the window the stop's
 * table belongs to (the answer must not depend on which neighbouring window a thread holds), if it is in the town's reach, or if the roadside lookup says another stop's reach holds it (`padAt`: the stop's own reach is open).
 *
 * **The search** is Dijkstra over the eight neighbours, a step costing `run * (1 + TRAIL_STEEP * g * g)` with `g = |dh| / run` (so a steep step costs far more than a level one, and routes traverse and switch back) and allowed where `|dh| / run <= TRAIL_CLIMB`. The sources are the nodes on the pad's flat within one grid step of its back edge or either end, at cost 0.
 * The frontier is a binary heap with a position table (decrease-key) in typed arrays. **The order is total**: the heap's key is the pair (cost, node number) compared as a pair, so two nodes of the same cost pop in the order of their numbers
 * (row-major from the grid's low-z, low-x corner); and a node's parent is the first neighbour, in the order of `STEP_X`, `STEP_Z`, to give it its least cost, a later one of equal cost not replacing it. So the answer is a function of the land and the row,
 * the same on every thread and machine (costs are sums of `+ - * /` and one `sqrt` of 2, all exactly specified: a step's cost is `run * (1 + TRAIL_STEEP * g * g)` with `g = dh / run`), and of no ask order. The search **ends at the first site candidate popped** (a site is judged when its node pops: the same node's judgement
 * is a pure function of the land, so judging late is the same as having judged all in advance).
 *
 * **A site** is a node on the 12 m lattice (every third node, world-aligned) that is `SITE_NEAR` to `SITE_FAR` from the pad's back-edge middle, at least `SITE_BEYOND` farther from the road than the pad's back edge, in the belt,
 * out of every stop's reach, at least `SITE_HIGH` over the sea, with the centre and eight points round it (the compass and the diagonals, 6 m out) within `SITE_SPAN` of height, beyond the town, outside a valley's keep, nearer to this stop than to any other eligible stop of
 * the table (ties to the lower index: so two stops never claim the same site), and clear of every glade centre of the nine cells about it. Towers' and mines' sites are never asked (they read the feature mask, which reads trailheads): the belt keeps clear of them by being nearer the road than they may stand.
 *
 * The job is resumable: `trailWork(job, budget)` does at most `budget` pops and answers whether the search finished.
 *
 * Never inside a terrain sample (it reads the ground). Simulation code: `+ - * /`, `floor`, `abs`, `min`, `max`, `sqrt` only.
 */
import { elevationSampleAt } from "@csarkosh/engine/sim/terrain";
import { beyondTown } from "../town/clearing.js";
import { centreOf, padX } from "../roadside/frame.js";
import { padAt } from "../roadside/lookup.js";
import { PULLOFF, SLOT } from "../roadside/tunables.js";
import type { StopTable } from "../roadside/stops.js";
import type { StopWindow } from "../roadside/windows.js";
import { GLADE_R, cellI, cellJ, gladeInto, inValleyAt } from "./cells.js";
import { GLADE_RADIUS, GLADE_RAMP, TRAIL_BELT_FAR, TRAIL_BELT_NEAR, TRAIL_CLIMB, TRAIL_CUT_MOST, TRAIL_FOOT, TRAIL_GRID, TRAIL_SOIL, TRAIL_STEEP } from "./tunables.js";
import { FOOT_R, foothillInto } from "../town/foothill.js";

const { floor, abs, min, max, sqrt } = Math;

/** The grid's box about the back edge: this far toward the road and this far inland, and this far to either side along z. */
export const GRID_BACK = 8;
export const GRID_REACH = 332;
/** A site is this near to this far from the back edge's middle, and this much farther out than it; and it stands in the roadside belt (`TRAIL_BELT_NEAR` to `TRAIL_BELT_FAR` from the highway's centre line), which no glade place, tower or mine can enter (they keep 250 m from the road). */
export const SITE_NEAR = 120;
export const SITE_FAR = 300;
export const SITE_BEYOND = 60;
/** The lowest a site, and any node the trail passes, stands over the sea. */
export const SITE_HIGH = 3;
export const WATER_MIN = 1.0;
/** The most the ground may vary over the site's nine points, and how far out the eight lie (the diagonals at `SITE_DIAG`). */
export const SITE_SPAN = 1.2;
export const SITE_OUT = 6;
export const SITE_DIAG = 4.25;
/** A site keeps this far from a glade's clear radius and ramp. */
export const SITE_GLADE = 30;
/** Other stops whose sites could be nearer than this are weighed against this stop's (their table rows within this many slots). */
const RIVAL_SLOTS = 3;

/** The steepest either half of a step may be (rise over run), judged at its middle; a walker stands on about 1.0. */
export const MID_CLIMB = 0.7;

/** One diagonal step is `TRAIL_GRID` times the root of two. */
const DIAG = TRAIL_GRID * sqrt(2);
/** The eight neighbours: x steps, z steps. */
const STEP_X = Int8Array.of(-1, 0, 1, -1, 1, -1, 0, 1);
const STEP_Z = Int8Array.of(-1, -1, -1, 0, 0, 1, 1, 1);

/** The compass and the diagonals, as multiples of the site's outer reach. */
const RING_X = Float64Array.of(SITE_OUT, -SITE_OUT, 0, 0, SITE_DIAG, -SITE_DIAG, SITE_DIAG, -SITE_DIAG);
const RING_Z = Float64Array.of(0, 0, SITE_OUT, -SITE_OUT, SITE_DIAG, SITE_DIAG, -SITE_DIAG, -SITE_DIAG);

const ground = (seed: number, x: number, z: number): number => elevationSampleAt(seed, x, z).h;

/**
 * Whether trailheads are open (they are; they were parked from 2026-12-09 until the mixed coast gave them gentle ground behind the road). Closed, no stop is eligible, so the game makes no record, mask, solid or part of
 * them. A register (a number read on the hot asks, nothing allocated).
 */
const OPEN = Uint8Array.of(1);
export function trailheadsOpen(on: boolean): void {
  OPEN[0] = on ? 1 : 0;
}

/** Whether the stop is one that has a trail: a pull-off on the land side whose pad needs at most `TRAIL_CUT_MOST` of cut or fill, where the coast behind it is foothills (`TRAIL_FOOT`). */
export function trailEligible(t: StopTable, i: number): boolean {
  if (OPEN[0] !== 1 || t.kind[i] !== PULLOFF || t.side[i] !== 1 || (t.cut[i] as number) > TRAIL_CUT_MOST) return false;
  foothillInto(t.z[i] as number, t.seed);
  return (FOOT_R[0] as number) >= TRAIL_FOOT;
}

/** One stop's search: the frame, the grid and everything the search keeps, made by `trailJob` and let go of with it. */
export type TrailJob = {
  readonly seed: number;
  readonly window: StopWindow;
  readonly stop: number;
  readonly z0: number;
  readonly xB: number;
  readonly uB: number;
  readonly near: number;
  /** The flat's ends in z. */
  readonly zLoFlat: number;
  readonly zHiFlat: number;
  /** The grid: its first node's integer coordinates (world x and z are these times `TRAIL_GRID`) and its width and height in nodes. */
  readonly gx0: number;
  readonly gz0: number;
  readonly nx: number;
  readonly nz: number;
  readonly h: Float64Array;
  /** Per node: the ground's own gradient, read with the height. */
  readonly g: Float64Array;
  readonly dist: Float64Array;
  readonly prev: Int32Array;
  /** Per node: 0 not yet judged, 1 open, 2 closed. */
  readonly open: Uint8Array;
  /** Per node: 0 not yet judged as a site, 1 a site, 2 not. */
  readonly site: Uint8Array;
  readonly heap: Int32Array;
  /** Per node: its place in the heap, -1 not in it, -2 popped. */
  readonly pos: Int32Array;
  /** The other eligible stops' index and back-edge middle (x, z): three numbers each. */
  readonly rivals: Float64Array;
  heapN: number;
  pops: number;
  /** The scan for any site at all, before the search (`trailWork`): the next lattice node's grid coordinates, and whether it is over (a site was met, or none stands in the grid and the job is finished). */
  scanX: number;
  scanZ: number;
  scanned: boolean;
  /** The node the search ended at, or -1 (none yet, or none found). */
  found: number;
  finished: boolean;
};

/** The stack of makings in progress (a count) and the glade register as it stood when the first began. */
const MAKING = new Float64Array(1);
const SAVED = new Float64Array(3);

/** Whether a trailhead is being made on this thread right now: the hooks that would ask for a record answer nothing then (a record is made from the ground, whose samples read the feature mask, which asks for records). */
export function trailMaking(): boolean {
  return (MAKING[0] as number) > 0;
}

/** Starts a making: the glade register (`GLADE_R`) is shared with the mask that may have asked, so it is kept and given back. */
export function makingBegin(): void {
  if (MAKING[0] === 0) {
    SAVED[0] = GLADE_R[0] as number;
    SAVED[1] = GLADE_R[1] as number;
    SAVED[2] = GLADE_R[2] as number;
  }
  MAKING[0] = (MAKING[0] as number) + 1;
}

/** Ends a making. */
export function makingEnd(): void {
  MAKING[0] = (MAKING[0] as number) - 1;
  if (MAKING[0] === 0) {
    GLADE_R[0] = SAVED[0] as number;
    GLADE_R[1] = SAVED[1] as number;
    GLADE_R[2] = SAVED[2] as number;
  }
}

/** The x of the pad's back edge at the stop's centre. */
export function backX(t: StopTable, i: number): number {
  return padX(t, (t.near[i] as number) + (t.depth[i] as number), t.z[i] as number);
}

/** The grid's box for a stop whose back-edge middle is `(xB, z0)`: first and last node numbers in x and z, `TRAIL_GRID` times which are the world's. */
export function gridFirstX(xB: number): number {
  return floor((xB - GRID_BACK) / TRAIL_GRID);
}
export function gridLastX(xB: number): number {
  return floor((xB + GRID_REACH) / TRAIL_GRID) + 1;
}
export function gridFirstZ(z0: number): number {
  return floor((z0 - GRID_REACH) / TRAIL_GRID);
}
export function gridLastZ(z0: number): number {
  return floor((z0 + GRID_REACH) / TRAIL_GRID) + 1;
}

/** The job for stop `i` of the window, or null where the stop is not eligible or the table's centre line does not reach it. Makes the grid's arrays and the rivals' list; reads no ground yet. */
export function trailJob(w: StopWindow, i: number): TrailJob | null {
  const t = w.table;
  if (!trailEligible(t, i)) return null;
  const z0 = t.z[i] as number;
  const near = t.near[i] as number;
  const uB = near + (t.depth[i] as number);
  const xB = padX(t, uB, z0);
  if (!(xB === xB)) return null;
  const gx0 = gridFirstX(xB);
  const gz0 = gridFirstZ(z0);
  const nx = gridLastX(xB) - gx0 + 1;
  const nz = gridLastZ(z0) - gz0 + 1;
  const n = nx * nz;
  // The rivals: eligible stops of the same table in the slots about this one's, in index order.
  const first = t.firstSlot - 1;
  const s0 = floor(z0 / SLOT) - first;
  let rc = 0;
  for (let k = s0 - RIVAL_SLOTS; k <= s0 + RIVAL_SLOTS; k++) {
    if (k < 0 || k >= t.index.length) continue;
    const j = t.index[k] as number;
    if (j >= 0 && j !== i && trailEligible(t, j)) rc++;
  }
  const rivals = new Float64Array(rc * 3);
  rc = 0;
  for (let k = s0 - RIVAL_SLOTS; k <= s0 + RIVAL_SLOTS; k++) {
    if (k < 0 || k >= t.index.length) continue;
    const j = t.index[k] as number;
    if (j < 0 || j === i || !trailEligible(t, j)) continue;
    rivals[rc * 3] = j;
    rivals[rc * 3 + 1] = backX(t, j);
    rivals[rc * 3 + 2] = t.z[j] as number;
    rc++;
  }
  const job: TrailJob = {
    seed: w.seed,
    window: w,
    stop: i,
    z0,
    xB,
    uB,
    near,
    zLoFlat: z0 - (t.length[i] as number) / 2,
    zHiFlat: z0 + (t.length[i] as number) / 2,
    gx0,
    gz0,
    nx,
    nz,
    h: new Float64Array(n).fill(NaN),
    g: new Float64Array(n),
    dist: new Float64Array(n).fill(Infinity),
    prev: new Int32Array(n).fill(-1),
    open: new Uint8Array(n),
    site: new Uint8Array(n),
    heap: new Int32Array(n),
    pos: new Int32Array(n).fill(-1),
    rivals,
    heapN: 0,
    pops: 0,
    scanX: 3 * floor((gx0 + 2) / 3),
    scanZ: 3 * floor((gz0 + 2) / 3),
    scanned: false,
    found: -1,
    finished: false,
  };
  seed(job);
  return job;
}

// ---- the heap: ordered by (cost, node number) ----

function less(job: TrailJob, a: number, b: number): boolean {
  const da = job.dist[a] as number;
  const db = job.dist[b] as number;
  return da < db || (da === db && a < b);
}

function swap(job: TrailJob, p: number, q: number): void {
  const a = job.heap[p] as number;
  const b = job.heap[q] as number;
  job.heap[p] = b;
  job.heap[q] = a;
  job.pos[b] = p;
  job.pos[a] = q;
}

function up(job: TrailJob, p0: number): void {
  let p = p0;
  while (p > 0) {
    const parent = (p - 1) >> 1;
    if (!less(job, job.heap[p] as number, job.heap[parent] as number)) break;
    swap(job, p, parent);
    p = parent;
  }
}

function down(job: TrailJob, p0: number): void {
  let p = p0;
  for (;;) {
    const l = 2 * p + 1;
    if (l >= job.heapN) break;
    const r = l + 1;
    const c = r < job.heapN && less(job, job.heap[r] as number, job.heap[l] as number) ? r : l;
    if (!less(job, job.heap[c] as number, job.heap[p] as number)) break;
    swap(job, p, c);
    p = c;
  }
}

/** Puts node `n` in the heap, or moves it up where it is in already (its cost has just gone down). */
function push(job: TrailJob, n: number): void {
  let p = job.pos[n] as number;
  if (p < 0) {
    p = job.heapN;
    job.heapN = p + 1;
    job.heap[p] = n;
    job.pos[n] = p;
  }
  up(job, p);
}

function pop(job: TrailJob): number {
  const n = job.heap[0] as number;
  job.heapN--;
  if (job.heapN > 0) {
    const last = job.heap[job.heapN] as number;
    job.heap[0] = last;
    job.pos[last] = 0;
    down(job, 0);
  }
  job.pos[n] = -2;
  return n;
}

// ---- the grid ----

const nodeX = (job: TrailJob, n: number): number => (job.gx0 + (n % job.nx)) * TRAIL_GRID;
const nodeZ = (job: TrailJob, n: number): number => (job.gz0 + floor(n / job.nx)) * TRAIL_GRID;

/** The height of node `n`, read from the ground the first time. */
function heightOf(job: TrailJob, n: number): number {
  let v = job.h[n] as number;
  if (v !== v) {
    const e = elevationSampleAt(job.seed, nodeX(job, n), nodeZ(job, n));
    v = e.h;
    job.h[n] = v;
    job.g[n] = sqrt(e.dx * e.dx + e.dz * e.dz);
  }
  return v;
}

/** Whether node `n` is open to the search (judged once). */
function isOpen(job: TrailJob, n: number): boolean {
  const s = job.open[n] as number;
  if (s !== 0) return s === 1;
  const w = job.window;
  const x = nodeX(job, n);
  const z = nodeZ(job, n);
  let ok = z >= w.zLo && z < w.zHi;
  if (ok) {
    const u = x - centreOf(w.table, z);
    ok = u >= job.near;
  }
  if (ok) ok = heightOf(job, n) >= WATER_MIN && (job.g[n] as number) <= TRAIL_SOIL;
  if (ok) ok = beyondTown(job.seed, x, z);
  if (ok) {
    const p = padAt(job.seed, x, z);
    ok = p === -1 || p === job.stop;
  }
  job.open[n] = ok ? 1 : 2;
  return ok;
}

/** Seeds the heap with the flat's nodes within one grid step of its back edge or either end. */
function seed(job: TrailJob): void {
  const t = job.window.table;
  const jz0 = floor(job.zLoFlat / TRAIL_GRID) - job.gz0;
  const jz1 = floor(job.zHiFlat / TRAIL_GRID) + 1 - job.gz0;
  for (let jz = max(0, jz0); jz <= min(job.nz - 1, jz1); jz++) {
    const z = (job.gz0 + jz) * TRAIL_GRID;
    if (z < job.zLoFlat || z > job.zHiFlat) continue;
    const c = centreOf(t, z);
    for (let ix = 0; ix < job.nx; ix++) {
      const x = (job.gx0 + ix) * TRAIL_GRID;
      const u = x - c;
      if (u < job.near) continue;
      if (u > job.uB) break;
      if (u >= job.uB - TRAIL_GRID || z >= job.zHiFlat - TRAIL_GRID || z <= job.zLoFlat + TRAIL_GRID) {
        const n = jz * job.nx + ix;
        if (!isOpen(job, n)) continue;
        job.dist[n] = 0;
        push(job, n);
      }
    }
  }
}

// ---- the site's rules ----

/** Whether the lattice node `n` is the shelter's site. Judged once; the rules run cheapest first, the ground reads last. */
function isSite(job: TrailJob, n: number): boolean {
  const s = job.site[n] as number;
  if (s !== 0) return s === 1;
  const ok = siteRules(job, n);
  job.site[n] = ok ? 1 : 2;
  return ok;
}

function siteRules(job: TrailJob, n: number): boolean {
  const gx = job.gx0 + (n % job.nx);
  const gz = job.gz0 + floor(n / job.nx);
  if (gx - 3 * floor(gx / 3) !== 0 || gz - 3 * floor(gz / 3) !== 0) return false;
  const x = gx * TRAIL_GRID;
  const z = gz * TRAIL_GRID;
  const dx = x - job.xB;
  const dz = z - job.z0;
  const d2 = dx * dx + dz * dz;
  if (d2 < SITE_NEAR * SITE_NEAR || d2 > SITE_FAR * SITE_FAR) return false;
  if (x < job.xB + SITE_BEYOND) return false;
  const t = job.window.table;
  const belt = x - centreOf(t, z);
  if (belt < TRAIL_BELT_NEAR || belt > TRAIL_BELT_FAR) return false;
  if (padAt(job.seed, x, z) !== -1) return false;
  const h = heightOf(job, n);
  if (h < SITE_HIGH) return false;
  if (!beyondTown(job.seed, x, z)) return false;
  // Nearer to this stop than to any other: two stops never claim one site.
  for (let k = 0; k < job.rivals.length; k += 3) {
    const rx = x - (job.rivals[k + 1] as number);
    const rz = z - (job.rivals[k + 2] as number);
    const r2 = rx * rx + rz * rz;
    if (r2 < d2 || (r2 === d2 && (job.rivals[k] as number) < job.stop)) return false;
  }
  if (inValleyAt(job.seed, z)) return false;
  // Level: the centre and the eight points round it within `SITE_SPAN` of height.
  let lo = h;
  let hi = h;
  for (let k = 0; k < 8; k++) {
    const g = ground(job.seed, x + (RING_X[k] as number), z + (RING_Z[k] as number));
    lo = min(lo, g);
    hi = max(hi, g);
  }
  if (hi - lo > SITE_SPAN) return false;
  // Glades of the nine cells about it.
  const gi = cellI(x);
  const gj = cellJ(z);
  const gKeep = GLADE_RADIUS + GLADE_RAMP + SITE_GLADE;
  for (let i = gi - 1; i <= gi + 1; i++) {
    for (let j = gj - 1; j <= gj + 1; j++) {
      if (!gladeInto(job.seed, i, j)) continue;
      const ex = x - (GLADE_R[0] as number);
      const ez = z - (GLADE_R[1] as number);
      if (ex * ex + ez * ez < gKeep * gKeep) return false;
    }
  }
  return true;
}

// ---- the search ----

/**
 * Runs at most `budget` pops of the search and answers whether it finished (a site found, or none reachable). A finished job stays finished. Never inside a terrain sample: while it runs `trailMaking` is true.
 */
export function trailWork(job: TrailJob, budget: number): boolean {
  if (job.finished) return true;
  makingBegin();
  try {
    let left = budget;
    // A stop with no site in its grid is finished at once (its search would visit every node it can reach, and end with nothing): the lattice is judged first, to the first site, each judgement costing a pop of the budget. The judgement is
    // the same one the search makes at a node (kept in `site`), so a stop with a site loses nothing but the nodes judged ahead, and no record changes.
    while (!job.scanned) {
      if (left <= 0) return false;
      if (job.scanZ - job.gz0 >= job.nz) {
        job.scanned = true;
        job.finished = true;
        return true;
      }
      left--;
      const n = (job.scanZ - job.gz0) * job.nx + (job.scanX - job.gx0);
      if (isSite(job, n)) job.scanned = true;
      job.scanX += 3;
      if (job.scanX - job.gx0 >= job.nx) {
        job.scanX = 3 * floor((job.gx0 + 2) / 3);
        job.scanZ += 3;
      }
    }
    while (left > 0) {
      if (job.heapN === 0) {
        job.finished = true;
        return true;
      }
      left--;
      job.pops++;
      const n = pop(job);
      if (isSite(job, n)) {
        job.found = n;
        job.finished = true;
        return true;
      }
      const hn = heightOf(job, n);
      const ix = n % job.nx;
      const jz = floor(n / job.nx);
      const dn = job.dist[n] as number;
      for (let k = 0; k < 8; k++) {
        const mx = ix + (STEP_X[k] as number);
        const mz = jz + (STEP_Z[k] as number);
        if (mx < 0 || mx >= job.nx || mz < 0 || mz >= job.nz) continue;
        const m = mz * job.nx + mx;
        if (job.pos[m] === -2) continue;
        if (!isOpen(job, m)) continue;
        const run = (STEP_X[k] as number) !== 0 && (STEP_Z[k] as number) !== 0 ? DIAG : TRAIL_GRID;
        const dh = abs(heightOf(job, m) - hn);
        if (dh / run > TRAIL_CLIMB) continue;
        // The ground between two nodes is not a line: the middle of the step must not make either half steeper than `MID_CLIMB`.
        const half = run / 2;
        const em = elevationSampleAt(job.seed, (nodeX(job, n) + nodeX(job, m)) / 2, (nodeZ(job, n) + nodeZ(job, m)) / 2);
        if (em.dx * em.dx + em.dz * em.dz > TRAIL_SOIL * TRAIL_SOIL) continue;
        const gm = em.h;
        if (abs(gm - hn) / half > MID_CLIMB || abs(gm - heightOf(job, m)) / half > MID_CLIMB) continue;
        const g = dh / run;
        const nd = dn + run * (1 + TRAIL_STEEP * g * g);
        if (nd < (job.dist[m] as number)) {
          job.dist[m] = nd;
          job.prev[m] = n;
          push(job, m);
        }
      }
    }
    return false;
  } finally {
    makingEnd();
  }
}

/** The node chain of a finished job, from its source to the site, as node numbers; empty where no site was found. */
export function trailChain(job: TrailJob): Int32Array {
  if (job.found < 0) return new Int32Array(0);
  let len = 0;
  for (let n = job.found; n >= 0; n = job.prev[n] as number) len++;
  const out = new Int32Array(len);
  let k = len - 1;
  for (let n = job.found; n >= 0; n = job.prev[n] as number) out[k--] = n;
  return out;
}

/** The world x and z of node `n`, and its height, written into `out` (3 numbers from `at`). */
export function trailNodeInto(job: TrailJob, n: number, out: Float64Array, at: number): void {
  out[at] = nodeX(job, n);
  out[at + 1] = nodeZ(job, n);
  out[at + 2] = heightOf(job, n);
}
