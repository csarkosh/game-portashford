/**
 * A village on the coast highway, as a record (the valleys' villages' own, `record.ts`): made once for (seed, window) and kept by `lookup.ts`, a pure function of the seed, the window and the stops' table of the window (read, never made).
 *
 * The frame is the highway's own, as the stops': z along, `u` metres inland of the centre line `roadCenterX(z)` (across in x, as the engine measures its bed). The highway is cut into windows of `VH_WINDOW` (8,192) m of z, the far windows' lattice
 * (`roadside/farLattice.ts`), over the whole coast including the home stretch; a window has a village when a hash is under `VH_SHARE` and a site fits.
 *
 * - **Where.** `VH_CANDIDATES` hashed starts `VH_EDGE` m or more from the window's edges, a length of `VH_LEN0` to `VH_LEN0 + VH_LEN_D` each. A candidate is dropped, cheapest test first, by: the town's reach or the cove, a bridge or a valley road's join
 *   (`clearZones`); a stop's pad, mouths or sign ahead within `VH_CLEAR_STOP` m (`stopsClear`: the window's own table, held, never made); the highway's grade or bend (`VH_GRADE`, `VH_CURVE`); the ground, every `VH_STEP` m along and
 *   at `VH_US` m inland, not within `-VH_FILL` to `VH_CUT` m of the grade or wet. Of those that stand, the least mean cut is taken whose back face closes (`face`: at every `VH_NODE` m of z the land behind the flat's edge, read every
 *   `VH_BLEND_STEP` m, must come back to within `VH_BLEND_K` x its cut inside `VH_BLEND_MAX` m: no village against a hill steeper than about 42 degrees over more than 12 m of height). None: no village.
 * - **The terrace** (`ground.ts`): the highway's grade plane, level across, from the bed's edge to `VH_FLAT` m inland over the length, easing to the land at each end over `weA`, `weB` m and behind over the table `hw`. The tables (`hx`, `hg`,
 *   `hw`: a node a metre of z) are what a ground sample reads: it asks the engine nothing.
 * - **The row.** A gravel frontage lane from `VH_LANE_LO` to `VH_LANE_HI` inland; one row of lots facing the highway, 7 to 11 buildings (one store, one cafe, one bar side by side near the middle, the rest houses), fronts at `VH_FRONT0` to
 *   `VH_FRONT0 + VH_FRONT_D` inland; a path from each door to the lane; a knockable name sign beyond each end and 3 to 5 knockable lamps along the lane's highway side. The record's fields and strides are the valleys' villages'; no junction sign.
 *
 * Making one reads the engine's highway and ground (`elevationSampleAt`, with the stops' ground off and the villages' hooks answering nothing: `villageMaking()`), up to `VH_CANDIDATES` x the fit's samples with an early exit at the first miss;
 * `highwaySamples()` says how many the last making read.
 *
 * Simulation code: `+ - * /`, `floor`, `round`, `abs`, `min`, `max`, `sqrt`, `imul` only.
 */
import { COVE_Z, roadCenterX, roadGradeAt } from "@csarkosh/engine/sim/olympic";
import { ROAD_BED_HALF } from "@csarkosh/engine/sim/road";
import { elevationSampleAt } from "@csarkosh/engine/sim/terrain";
import { spansWithin } from "../town/bridgeDeck.js";
import { townReachOf } from "../town/clearing.js";
import { HULL_RADIUS } from "../town/hull.js";
import { planFor } from "../town/planFor.js";
import { polesIn } from "../town/powerLine.js";
import { readingSite } from "../town/reading.js";
import { COVE_CLEAR, GAS, SIGN_AHEAD } from "../town/roadsideTuning.js";
import type { Bar } from "../town/steps/field.js";
import {
  VG_ID_BASE, VG_K_BIAS, VG_LAMP_R, VG_PATH_W, VG_SIDE_GAP, VG_SIGN_HU, VG_SIGN_HV, VG_BAR_DL, VG_BAR_DW, VG_BAR_L0, VG_BAR_W0, VG_HOUSE_DL, VG_HOUSE_DW, VG_HOUSE_L0, VG_HOUSE_W0, VG_SHOP_DL, VG_SHOP_DW, VG_SHOP_L0, VG_SHOP_W0,
  VH_BACK_CLEAR, VH_BLEND_K, VH_BLEND_MAX, VH_BLEND_MIN, VH_BLEND_STEP, VH_BUILDINGS0, VH_BUILDINGS_D, VH_CANDIDATES, VH_CLEAR_BRIDGE, VH_CLEAR_JOIN, VH_CLEAR_STOP, VH_CLEAR_TOWN, VH_CURVE, VH_CUT, VH_EDGE, VH_END, VH_FILL,
  VH_FLAT, VH_FRONT0, VH_FRONT_D, VH_GRADE, VH_ID_CODE, VH_K0, VH_LAMPS0, VH_LAMP_U, VH_LANE_HI, VH_LANE_LO, VH_LEN0, VH_LEN_D, VH_LOT_DW, VH_LOT_W0, VH_NODE, VH_POLE_LAMP, VH_POLE_SIGN, VH_SALT_LAYOUT, VH_SALT_NAME, VH_SALT_PLACE,
  VH_SALT_SITE, VH_SHARE, VH_SIGN_IN, VH_SIGN_OUT, VH_STEP, VH_STRIP, VH_US, VH_WET, VH_WINDOW, VH_FACE_MARGIN,
} from "../town/villageTuning.js";
import { FAR_LENGTH, farKey, farWindowEmpty } from "../roadside/farLattice.js";
import { farHash } from "../roadside/farWalk.js";
import { mouthSpansOfWindow } from "../roadside/mouth.js";
import { whileReadingWithoutStops } from "../roadside/reading.js";
import { stationName } from "../roadside/names.js";
import { homeWindow, windowsOf, type StopWindow } from "../roadside/windows.js";
import { villageEnter, villageLeave, villageMaking } from "./guard.js";
import { villageName, villageNameFor } from "./names.js";
import {
  B_ERA, B_HU, B_HV, B_ID, B_KIND, B_LOT, B_NX, B_NZ, B_ROOF, B_SEED, B_SIDE, B_STOREYS, B_UX, B_UZ, B_X, B_Z, BUILDING_STRIDE, ERAS, ITEM_LAMP0, ITEM_SIGN_HIGH, ITEM_SIGN_LOW, ITEM_STRIDE, KIND_BAR, KIND_CAFE, KIND_HOUSE, KIND_STORE,
  LOT_STRIDE, PARK_STRIDE, PATH_STRIDE, RECT_BUILDING, RECT_PARKING, RECT_PATH, RECT_STRIDE, ROOF_GABLE, ROOF_HIP, SITE_HIGHWAY, Village, villageHash,
} from "./record.js";

const abs = Math.abs;
const ceil = (v: number): number => -Math.floor(-v);
const floor = Math.floor;
const max = Math.max;
const min = Math.min;
const sqrt = Math.sqrt;

/** The id of a highway village's thing with this code (0 and 1 the end signs, 2 to 6 the lamps): in the codes `VH_ID_CODE` and up of the block a valley of the same index would have (a valley's are 0 to 8), so no valley's id is one. */
export function highwayVillageId(w: number, code: number): number {
  return VG_ID_BASE + 64 * (w + VG_K_BIAS) + VH_ID_CODE + code;
}

/** The hash of (seed, window, salt, n), 32 bits. */
function hash(seed: number, w: number, salt: number, n: number): number {
  return villageHash(seed, VH_K0 + w, salt, n);
}

/** Whether window `w` has a village at all (its draw), before the ground is read. */
export function wantsHighway(seed: number, w: number): boolean {
  return hash(seed, w, VH_SALT_PLACE, 0) / 4294967296 < VH_SHARE;
}

/** Why a candidate was dropped (the census's), and how many samples a making read: the last making's, by `highwayReasons`. */
export const R_ZONE = 0;
export const R_STOP = 1;
export const R_SLOPE = 2;
export const R_CUT = 3;
export const R_WET = 4;
export const R_FACE = 5;
export const R_FIT = 6;
export const R_SAMPLES = 7;
export const REASONS = 8;
const WHY = new Map<number, Float64Array>();
const SAMPLES = new Float64Array(2);

/** The highway villages made, and the reasons a window had none, by key. */
export function highwayReasons(seed: number, w: number): Float64Array | undefined {
  return WHY.get(seed * 65536 + w + 32768);
}

/** Forgets the reasons (a test's). */
export function dropHighwayReasons(): void {
  WHY.clear();
}

/** How many ground samples the most recent making read, and the most any making read. */
export function highwaySamples(): { last: number; most: number } {
  return { last: SAMPLES[0] as number, most: SAMPLES[1] as number };
}

/** The window's stops' window (the home one where the window meets the home stretch), or null where this thread does not hold it. */
function stopsWindowOf(seed: number, w: number): StopWindow | null {
  if (farWindowEmpty(w)) return homeWindow(seed);
  const key = farKey(w);
  const list = windowsOf(seed);
  for (let i = 0; i < list.length; i++) if ((list[i] as StopWindow).key === key) return list[i] as StopWindow;
  return null;
}

/** The intervals of z (pairs) no village stands in: the town's reach and the cove (as the stops' walk keeps clear of them), every bridge's span and `VH_CLEAR_BRIDGE` past each end, every valley road's join `VH_CLEAR_JOIN` m about. */
function clearZones(seed: number, lo: number, hi: number): number[] {
  const out: number[] = [];
  const reach = townReachOf(planFor(seed));
  if (Number.isFinite(reach.z0) && Number.isFinite(reach.z1)) out.push(COVE_Z + reach.z0, COVE_Z + reach.z1);
  out.push(COVE_Z - COVE_CLEAR, COVE_Z + COVE_CLEAR);
  const spans = spansWithin(seed, lo - 1200, hi + 1200);
  for (let i = 0; i < spans.length; i++) {
    const b = spans[i] as (typeof spans)[number];
    out.push(b.zA - VH_CLEAR_BRIDGE, b.zB + VH_CLEAR_BRIDGE);
    if (b.cross !== undefined) out.push(b.cross[0] - VH_CLEAR_JOIN, b.cross[1] + VH_CLEAR_JOIN);
    else out.push(b.zA - VH_CLEAR_JOIN, b.zB + VH_CLEAR_JOIN);
  }
  return out;
}

/** A land-side sign ahead keeps this far (less `VH_CLEAR_STOP` taken off, plus its own) from the village's ends: only its post, not the stop's lot. */
const SIGN_MARGIN = 2 - VH_CLEAR_STOP + 8;

/** The stops' stretches in z (pairs, already widened by nothing): each pad's length about its station, each mouth's span, and the land-side sign ahead's place (a point as a pair). */
function stopZones(win: StopWindow, pads: number[]): number[] {
  const t = win.table;
  const out: number[] = [];
  for (let i = 0; i < t.n; i++) {
    const half = (t.length[i] as number) / 2;
    out.push((t.z[i] as number) - half, (t.z[i] as number) + half);
    pads.push((t.z[i] as number) - half, (t.z[i] as number) + half);
  }
  const spans = mouthSpansOfWindow(win);
  for (let i = 0; i < spans.length; i += 3) {
    out.push(spans[i] as number, spans[i + 1] as number);
    // A land-side mouth has its sign ahead on the land side, `SIGN_AHEAD` m before it (`roadside/pad.ts`).
    if ((spans[i + 2] as number) > 0) {
      const c = ((spans[i] as number) + (spans[i + 1] as number)) / 2 - SIGN_AHEAD;
      out.push(c - SIGN_MARGIN, c + SIGN_MARGIN);
    }
  }
  return out;
}

/**
 * Takes the stretches `cuts` (pairs, each widened by `margin`) out of the free intervals `free` (pairs, in order of z, edited in place): answers how many metres of them it took.
 */
function cutOut(free: number[], cuts: number[], margin: number): number {
  let took = 0;
  for (let c = 0; c < cuts.length; c += 2) {
    const lo = (cuts[c] as number) - margin;
    const hi = (cuts[c + 1] as number) + margin;
    for (let k = 0; k < free.length; k += 2) {
      const a = free[k] as number;
      const b = free[k + 1] as number;
      if (hi <= a || lo >= b) continue;
      took += min(b, hi) - max(a, lo);
      const parts: number[] = [];
      if (lo > a) parts.push(a, lo);
      if (hi < b) parts.push(hi, b);
      free.splice(k, 2, ...parts);
      k += parts.length - 2;
    }
  }
  return took;
}

/** The metres a building's back is kept in beyond `VH_BACK_CLEAR`: the highway bends under a building's length, so a corner's offset from the centre line is not quite its middle's. */
const BEND_ALLOW = 0.25;

/** How far a pad's own ground reaches past its length, metres (`roadside/tunables.ts` `REACH`). */
const STOP_REACH = 30;

/** What a search reads: the highway's centre x, its grade and its slope along z, every `VH_STEP` m from `zA - VH_STEP`, for the candidate's rows. */
type Rows = { n: number; z: Float64Array; cx: Float64Array; g: Float64Array; gd: Float64Array };

function rowsOf(seed: number, zA: number, zB: number): Rows {
  const n = ceil((zB - zA) / VH_STEP) + 1;
  const z = new Float64Array(n + 2);
  const cx = new Float64Array(n + 2);
  const g = new Float64Array(n + 2);
  const gd = new Float64Array(n + 2);
  for (let j = 0; j < n + 2; j++) {
    const zz = min(zB, zA + (j - 1) * VH_STEP);
    z[j] = j === 0 ? zA - VH_STEP : j === n + 1 ? zB + VH_STEP : zz;
    cx[j] = roadCenterX(seed, z[j] as number);
    const gr = roadGradeAt(seed, z[j] as number);
    g[j] = gr.h;
    gd[j] = gr.dz;
  }
  return { n, z, cx, g, gd };
}

/** Whether the highway's grade and bend along the rows are within `VH_GRADE` and `VH_CURVE`. */
function bendsOk(r: Rows): boolean {
  for (let j = 1; j <= r.n; j++) {
    if (abs(r.gd[j] as number) > VH_GRADE) return false;
    const a = (r.z[j] as number) - (r.z[j - 1] as number);
    const b = (r.z[j + 1] as number) - (r.z[j] as number);
    if (a <= 0 || b <= 0) continue;
    const s0 = ((r.cx[j] as number) - (r.cx[j - 1] as number)) / a;
    const s1 = ((r.cx[j + 1] as number) - (r.cx[j] as number)) / b;
    const q = 1 + ((s0 + s1) / 2) * ((s0 + s1) / 2);
    if (abs(s1 - s0) / ((a + b) / 2) / (q * sqrt(q)) > VH_CURVE) return false;
  }
  return true;
}

/** The fit's tallies: the mean and the most cut, and whether it fits. */
const FIT = new Float64Array(3);
/** FIT: the mean cut, the most cut and the least (a negative one is fill). */

/** Reads the ground at the rows: the cut (ground less the grade) at each `VH_US` is from `-VH_FILL` to `VH_CUT` and dry. Leaves the mean cut and the worst in `FIT`; answers 0 fits, else the reason (`R_CUT`, `R_WET`). */
function groundOk(seed: number, r: Rows): number {
  let sum = 0;
  let worst = -Infinity;
  let least = Infinity;
  let m = 0;
  for (let j = 1; j <= r.n; j++) {
    const z = r.z[j] as number;
    for (let q = 0; q < VH_US.length; q++) {
      const h = elevationSampleAt(seed, (r.cx[j] as number) + (VH_US[q] as number), z).h;
      SAMPLES[0] = (SAMPLES[0] as number) + 1;
      if (h < VH_WET) return R_WET;
      const cut = h - (r.g[j] as number);
      if (cut > VH_CUT || cut < -VH_FILL) return R_CUT;
      sum += cut;
      if (cut > worst) worst = cut;
      if (cut < least) least = cut;
      m++;
    }
  }
  FIT[0] = sum / m;
  FIT[1] = worst;
  FIT[2] = least;
  return 0;
}

/**
 * The face behind the flat: at every `VH_NODE` m of z from `zA` to `zB` the land from `VH_FLAT` out, read every `VH_BLEND_STEP` m, and the blend width that closes it: the least d (from `VH_BLEND_MIN` to `VH_BLEND_MAX`) with d at least
 * `VH_BLEND_K` x the most the land stands off the plane from the flat's edge out to d. Fills `widths` (one per node, dilated by the neighbours so that a blend between two nodes is no narrower than either) and answers whether every node closes.
 */
function face(seed: number, zA: number, zB: number, widths: Float64Array): boolean {
  const nodes = widths.length;
  for (let i = 0; i < nodes; i++) {
    const z = min(zB, zA + i * VH_NODE);
    const cx = roadCenterX(seed, z);
    const g = roadGradeAt(seed, z).h;
    let cmax = 0;
    let found = 0;
    for (let d = 0; d <= VH_BLEND_MAX; d += VH_BLEND_STEP) {
      const h = elevationSampleAt(seed, cx + VH_FLAT + d, z).h;
      SAMPLES[0] = (SAMPLES[0] as number) + 1;
      const m = abs(h - g);
      if (m > cmax) cmax = m;
      if (d >= VH_BLEND_MIN && d >= VH_BLEND_K * cmax) {
        found = d;
        break;
      }
    }
    if (found === 0) return false;
    widths[i] = found;
  }
  const raw = widths.slice();
  for (let i = 0; i < nodes; i++) widths[i] = max(raw[max(0, i - 1)] as number, raw[i] as number, raw[min(nodes - 1, i + 1)] as number);
  return true;
}

/** One lot while the layout is made. */
type Lot = { a0: number; a1: number; ac: number; w: number; kind: number; building: number };

/** The layout's stream: one counter, each draw a fraction of 1. */
function stream(seed: number, w: number): () => number {
  let n = 0;
  return () => hash(seed, w, VH_SALT_LAYOUT, n++) / 4294967296;
}

/** The names a village of window `w` must not take: the two nearest valleys' villages' (a name is a function of the valley alone) and the gas stations' within 5 km (every far window's potential station, and the home table's). */
function neighbourNames(seed: number, w: number, zc: number): string[] {
  const out: string[] = [];
  const k1 = Math.round(zc / 9000);
  const k2 = zc > k1 * 9000 ? k1 + 1 : k1 - 1;
  out.push(villageNameFor(seed, k1), villageNameFor(seed, k2));
  for (let q = w - 1; q <= w + 1; q++) {
    if (farWindowEmpty(q)) continue;
    // The gas range of window q (`farLattice.ts`: offsets 2,560 to 5,632 with the wide pass), whether or not a lot passes in it.
    const lo = q * FAR_LENGTH + 2560;
    const hi = q * FAR_LENGTH + 5632;
    if (zc > lo - 5000 && zc < hi + 5000) out.push(stationName(farHash(seed, q, 3)));
  }
  const home = homeWindow(seed);
  if (home !== null) {
    const t = home.table;
    for (let i = 0; i < t.n; i++) if (t.kind[i] === GAS && abs((t.z[i] as number) - zc) < 5000) out.push(stationName(t.hash[i] as number));
  }
  return out;
}

/** Fills `v`: its tables, layout, strips, paths, items, name and reach, from the chosen site. */
function build(v: Village, widths: Float64Array, seed: number, w: number): void {
  const zA = v.zA;
  const zB = v.zB;
  const len = zB - zA;
  // The tables: a node a metre from 40 m before the length to 40 m past it.
  v.hn0 = floor(zA) - VH_FACE_MARGIN;
  v.hnCount = floor(zB) + VH_FACE_MARGIN - v.hn0 + 2;
  v.hx = new Float64Array(v.hnCount);
  v.hg = new Float64Array(v.hnCount);
  v.hw = new Float64Array(v.hnCount);
  for (let j = 0; j < v.hnCount; j++) {
    const z = v.hn0 + j;
    v.hx[j] = roadCenterX(seed, z);
    v.hg[j] = roadGradeAt(seed, z).h;
    // The back blend's width: the nodes' (every `VH_NODE` m from zA), linear between them and held past the ends.
    const f = min(widths.length - 1, max(0, (z - zA) / VH_NODE));
    const i = min(widths.length - 2, floor(f));
    v.hw[j] = widths.length === 1 ? (widths[0] as number) : (widths[i] as number) + ((widths[i + 1] as number) - (widths[i] as number)) * (f - i);
  }
  let wMax = 0;
  for (let i = 0; i < widths.length; i++) wMax = max(wMax, widths[i] as number);
  v.wMax = wMax;
  v.weA = max(VH_END, widths[0] as number);
  v.weB = max(VH_END, widths[widths.length - 1] as number);
  const cxAt = (z: number): number => {
    const s = z - v.hn0;
    const i = min(v.hnCount - 2, max(0, floor(s)));
    return (v.hx[i] as number) + ((v.hx[i + 1] as number) - (v.hx[i] as number)) * (s - i);
  };
  /** The highway's slope in x per z at z (the table's, a metre either side). */
  const slopeAt = (z: number): number => (cxAt(z + 2) - cxAt(z - 2)) / 4;

  const rnd = stream(seed, w);
  // How many buildings, and the lots (a lot more than there are buildings when 9 or more: one is left empty).
  let nb = VH_BUILDINGS0 + floor(rnd() * VH_BUILDINGS_D);
  const lotsFor = (b: number): number => b + (b >= 9 ? 1 : 0);
  const nMax = floor(len / VH_LOT_W0);
  while (nb > 5 && lotsFor(nb) > nMax) nb--;
  const n = lotsFor(nb);
  const us: number[] = [];
  let usSum = 0;
  for (let i = 0; i < n; i++) {
    const x = rnd();
    us.push(x);
    usSum += x;
  }
  const extra = len - VH_LOT_W0 * n;
  const scale = usSum === 0 ? 0 : min(1, extra / (VH_LOT_DW * usSum));
  const widthsOfLots: number[] = us.map((x) => VH_LOT_W0 + VH_LOT_DW * x * scale);
  let wSum = 0;
  for (const x of widthsOfLots) wSum += x;
  const gaps: number[] = [];
  let gSum = 0;
  for (let i = 0; i <= n; i++) {
    const x = 0.2 + rnd();
    gaps.push(x);
    gSum += x;
  }
  const spare = len - wSum;
  const lots: Lot[] = [];
  let a = 0;
  for (let i = 0; i < n; i++) {
    a += (spare * (gaps[i] as number)) / gSum;
    const wi = widthsOfLots[i] as number;
    lots.push({ a0: a, a1: a + wi, ac: a + wi / 2, w: wi, kind: KIND_HOUSE, building: -1 });
    a += wi;
  }
  // The store, the cafe and the bar side by side near the middle, in a hashed order; one lot of the rest empty when there are more lots than buildings.
  const first = min(max(0, floor((n - 3) / 2)), n - 3);
  const order = floor(rnd() * 6);
  const trio = order === 0 ? [KIND_STORE, KIND_CAFE, KIND_BAR] : order === 1 ? [KIND_STORE, KIND_BAR, KIND_CAFE] : order === 2 ? [KIND_CAFE, KIND_STORE, KIND_BAR] : order === 3 ? [KIND_CAFE, KIND_BAR, KIND_STORE] : order === 4 ? [KIND_BAR, KIND_STORE, KIND_CAFE] : [KIND_BAR, KIND_CAFE, KIND_STORE];
  for (let i = 0; i < 3; i++) (lots[first + i] as Lot).kind = trio[i] as number;
  if (n > nb) {
    const rest: number[] = [];
    for (let i = 0; i < n; i++) if (i < first || i >= first + 3) rest.push(i);
    (lots[rest[floor(rnd() * rest.length)] as number] as Lot).kind = -2;
  }
  const built = lots.filter((l) => l.kind >= 0).length;
  const shops = 3;
  v.lotCount = n;
  v.buildingCount = built;
  v.buildings = new Float64Array(built * BUILDING_STRIDE);
  v.lots = new Float64Array(n * LOT_STRIDE);
  v.paths = new Float64Array(built * PATH_STRIDE);
  const strips = max(1, ceil(len / VH_STRIP));
  v.parking = new Float64Array(strips * PARK_STRIDE);
  v.rects = new Float64Array((built * 2 + strips) * RECT_STRIDE);
  v.rectCount = 0;
  v.parkingCount = 0;
  v.pathCount = 0;
  void shops;
  const bars: Bar[] = [];
  const pushRect = (cx: number, cz: number, ux: number, uz: number, hu: number, hv: number, kind: number): void => {
    const o = v.rectCount * RECT_STRIDE;
    v.rects[o] = cx;
    v.rects[o + 1] = cz;
    v.rects[o + 2] = ux;
    v.rects[o + 3] = uz;
    v.rects[o + 4] = hu;
    v.rects[o + 5] = hv;
    v.rects[o + 6] = kind;
    v.rects[o + 7] = sqrt(hu * hu + hv * hv) + 12.5;
    v.rectCount++;
  };
  let bi = 0;
  for (let li = 0; li < n; li++) {
    const l = lots[li] as Lot;
    const lo = li * LOT_STRIDE;
    v.lots[lo] = 1;
    v.lots[lo + 1] = l.a0;
    v.lots[lo + 2] = l.a1;
    v.lots[lo + 3] = l.kind >= 0 ? bi : -1;
    const corner = (c: number, za: number, u: number): void => {
      const z = zA + za;
      v.lots[lo + 4 + 2 * c] = cxAt(z) + u;
      v.lots[lo + 5 + 2 * c] = z;
    };
    corner(0, l.a0, VH_LANE_HI);
    corner(1, l.a1, VH_LANE_HI);
    corner(2, l.a1, VH_FLAT - VH_BACK_CLEAR);
    corner(3, l.a0, VH_FLAT - VH_BACK_CLEAR);
    if (l.kind < 0) continue;
    const house = l.kind === KIND_HOUSE;
    const bar = l.kind === KIND_BAR;
    let length: number;
    let depth: number;
    if (house) {
      length = VG_HOUSE_L0 + rnd() * VG_HOUSE_DL;
      depth = VG_HOUSE_W0 + rnd() * VG_HOUSE_DW;
    } else if (bar) {
      length = VG_BAR_L0 + rnd() * VG_BAR_DL;
      depth = VG_BAR_W0 + rnd() * VG_BAR_DW;
    } else {
      length = VG_SHOP_L0 + rnd() * VG_SHOP_DL;
      depth = VG_SHOP_W0 + rnd() * VG_SHOP_DW;
    }
    length = min(length, l.w - 2 * VG_SIDE_GAP);
    // The back stays `VH_BACK_CLEAR` m inside the terrace with the front at `VH_FRONT0` or more: a shop is no deeper than that leaves.
    const room = max(0, (l.w - length) / 2 - VG_SIDE_GAP);
    const za = l.ac + (2 * rnd() - 1) * room;
    const z = zA + za;
    const s = slopeAt(z);
    const tl = sqrt(1 + s * s);
    depth = min(depth, (VH_FLAT - VH_BACK_CLEAR - BEND_ALLOW - VH_FRONT0) / tl);
    // The axis along the highway, the normal toward it (the way the front looks): the highway is on the -x side of the row.
    const ux = s / tl;
    const uz = 1 / tl;
    const nx = -1 / tl;
    const nz = s / tl;
    // A corner's offset from the centre line is the centre's plus `tl` x its distance along the inland normal: the front stands at `uf`, the back at most `VH_BACK_CLEAR` m from the terrace's edge.
    let uf = VH_FRONT0 + rnd() * VH_FRONT_D;
    uf = min(uf, VH_FLAT - VH_BACK_CLEAR - BEND_ALLOW - depth * tl);
    const uc = uf + (depth / 2) * tl;
    const x = cxAt(z) + uc;
    const storeys = house ? 1 + floor(rnd() * 2) : bar ? 1 + floor(rnd() * 2) : 1;
    const roof = rnd() < 0.5 ? ROOF_GABLE : ROOF_HIP;
    const era = floor(rnd() * ERAS);
    const seed32 = villageHash(seed, VH_K0 + w, VH_SALT_LAYOUT, 4096 + bi);
    const o = bi * BUILDING_STRIDE;
    v.buildings[o + B_ID] = (VH_K0 + w + VG_K_BIAS) * 32 + bi;
    v.buildings[o + B_KIND] = l.kind;
    v.buildings[o + B_X] = x;
    v.buildings[o + B_Z] = z;
    v.buildings[o + B_UX] = ux;
    v.buildings[o + B_UZ] = uz;
    v.buildings[o + B_NX] = nx;
    v.buildings[o + B_NZ] = nz;
    v.buildings[o + B_HU] = length / 2;
    v.buildings[o + B_HV] = depth / 2;
    v.buildings[o + B_STOREYS] = storeys;
    v.buildings[o + B_SEED] = seed32;
    v.buildings[o + B_ROOF] = roof;
    v.buildings[o + B_ERA] = era;
    v.buildings[o + B_SIDE] = 1;
    v.buildings[o + B_LOT] = li;
    l.building = bi;
    v.kinds[l.kind] = (v.kinds[l.kind] as number) + 1;
    bars.push({ cx: x, cz: z, ux, uz, hu: length / 2, hv: depth / 2, radius: HULL_RADIUS });
    pushRect(x, z, ux, uz, length / 2, depth / 2, RECT_BUILDING);
    // The path: from the door (the front wall's middle) straight toward the highway to the lane's inland edge.
    const dx = x + nx * (depth / 2);
    const dz = z + nz * (depth / 2);
    const run = max(0.5, (uf - VH_LANE_HI) / tl);
    const po = v.pathCount * PATH_STRIDE;
    v.paths[po] = bi;
    v.paths[po + 1] = dx;
    v.paths[po + 2] = dz;
    v.paths[po + 3] = dx + nx * run;
    v.paths[po + 4] = dz + nz * run;
    v.pathCount++;
    pushRect(dx + nx * (run / 2), dz + nz * (run / 2), ux, uz, VG_PATH_W / 2, run / 2, RECT_PATH);
    bi++;
  }
  // The lane: equal strips along the whole length, each on the tangent at its middle, from `VH_LANE_LO` to `VH_LANE_HI` inland.
  const stripLen = len / strips;
  for (let j = 0; j < strips; j++) {
    const z = zA + (j + 0.5) * stripLen;
    const s = slopeAt(z);
    const tl = sqrt(1 + s * s);
    const pux = s / tl;
    const puz = 1 / tl;
    // `stripLen` is the strip's length in z: along the tangent it is longer by the tangent's z share; a quarter metre more closes the wedge a bend opens between two strips.
    const hu = stripLen / 2 / puz + 0.5;
    const hv = (VH_LANE_HI - VH_LANE_LO) / 2 / tl;
    const px = cxAt(z) + (VH_LANE_LO + VH_LANE_HI) / 2;
    const ko = v.parkingCount * PARK_STRIDE;
    // The lot nearest the strip's middle.
    let near = 0;
    let nearD = Infinity;
    for (let li = 0; li < n; li++) {
      const d = abs((lots[li] as Lot).ac - (z - zA));
      if (d < nearD) {
        nearD = d;
        near = li;
      }
    }
    v.parking[ko] = near;
    v.parking[ko + 1] = px;
    v.parking[ko + 2] = z;
    v.parking[ko + 3] = pux;
    v.parking[ko + 4] = puz;
    v.parking[ko + 5] = hu;
    v.parking[ko + 6] = hv;
    // The normal toward the highway is (-1, s) / tl; the corners as the valleys' strips lay them (`su` along, `sv` across).
    for (let c = 0; c < 4; c++) {
      const su = c === 0 || c === 3 ? -1 : 1;
      const sv = c < 2 ? -1 : 1;
      v.parking[ko + 7 + 2 * c] = px + su * hu * pux + sv * hv * puz;
      v.parking[ko + 8 + 2 * c] = z + su * hu * puz - sv * hv * pux;
    }
    v.parkingCount++;
    pushRect(px, z, pux, puz, hu, hv, RECT_PARKING);
  }
  v.steps = { stands: [], bars };

  // The signs and lamps.
  const poles = polesIn(seed, zA - VH_SIGN_OUT - 30, zB + VH_SIGN_OUT + 30);
  const clearOfPoles = (x: number, z: number, d: number): boolean => {
    for (const p of poles) if ((p.x - x) * (p.x - x) + (p.z - z) * (p.z - z) < d * d) return false;
    return true;
  };
  v.polesAlong = poles.filter((p) => p.z >= zA && p.z <= zB).length;
  const lampCount = VH_LAMPS0 + floor(rnd() * 3);
  v.itemCount = 2 + lampCount;
  v.items = new Float64Array(v.itemCount * ITEM_STRIDE);
  const setItem = (idx: number, code: number, x: number, z: number, face: number, hu: number, hv: number): void => {
    const s = slopeAt(z);
    const tl = sqrt(1 + s * s);
    const o = idx * ITEM_STRIDE;
    v.items[o] = highwayVillageId(w, code);
    v.items[o + 1] = code;
    v.items[o + 2] = x;
    v.items[o + 3] = z;
    v.items[o + 4] = (face * s) / tl;
    v.items[o + 5] = face / tl;
    v.items[o + 6] = s / tl;
    v.items[o + 7] = 1 / tl;
    v.items[o + 8] = hu;
    v.items[o + 9] = hv;
  };
  const signU = ROAD_BED_HALF + VH_SIGN_IN;
  for (let end = 0; end < 2; end++) {
    const dir = end === 0 ? -1 : 1;
    let z = end === 0 ? zA - VH_SIGN_OUT : zB + VH_SIGN_OUT;
    for (let step = 0; step < 40 && !clearOfPoles(cxAt(z) + signU, z, VH_POLE_SIGN); step++) z += dir;
    // Read by the traffic that comes to the village: the one at the low end faces down the road, the one at the high end up it.
    setItem(end, end === 0 ? ITEM_SIGN_LOW : ITEM_SIGN_HIGH, cxAt(z) + signU, z, dir, VG_SIGN_HU, VG_SIGN_HV);
  }
  for (let i = 0; i < lampCount; i++) {
    let z = zA + 12 + ((len - 24) * i) / (lampCount - 1) + (rnd() - 0.5) * 6;
    for (let step = 0; step < 40 && !clearOfPoles(cxAt(z) + VH_LAMP_U, z, VH_POLE_LAMP); step++) z += step % 2 === 0 ? step + 1 : -(step + 1);
    setItem(2 + i, ITEM_LAMP0 + i, cxAt(z) + VH_LAMP_U, z, 1, VG_LAMP_R, VG_LAMP_R);
  }

  // The reach: the terrace, its blends and the items.
  let xLo = Infinity;
  let xHi = -Infinity;
  for (let z = zA - v.weA; z <= zB + v.weB; z += 1) {
    const c = cxAt(z);
    xLo = min(xLo, c + ROAD_BED_HALF - 1);
    xHi = max(xHi, c + VH_FLAT + wMax + 2);
  }
  let zLo = zA - v.weA - 2;
  let zHi = zB + v.weB + 2;
  for (let i = 0; i < v.itemCount; i++) {
    zLo = min(zLo, (v.items[i * ITEM_STRIDE + 3] as number) - 3);
    zHi = max(zHi, (v.items[i * ITEM_STRIDE + 3] as number) + 3);
  }
  for (let i = 0; i < v.itemCount; i++) {
    xLo = min(xLo, (v.items[i * ITEM_STRIDE + 2] as number) - 3);
    xHi = max(xHi, (v.items[i * ITEM_STRIDE + 2] as number) + 3);
  }
  v.xLo = xLo;
  v.xHi = xHi;
  v.zLo = zLo;
  v.zHi = zHi;
}

/** Whether this thread holds the stops' tables a making in window `w` reads (so that it is not `undefined` for want of them). Allocates nothing. */
export function highwayReady(seed: number, w: number): boolean {
  if (stopsWindowOf(seed, w) === null) return false;
  return !((farWindowEmpty(w - 1) || farWindowEmpty(w) || farWindowEmpty(w + 1)) && homeWindow(seed) === null);
}

/**
 * Window `w`'s village of seed `seed`, or null where it has none; undefined where it cannot be made now: a village is being made, the town's site is being read, or this thread does not hold the stops' table the making reads (the window's own,
 * and the home table too where the window or a neighbour meets the home stretch: the names of the gas stations within 5 km). **Nothing is made of the stops' tables**, and an answer of undefined is never kept, so that the record made after the table is
 * held is the one made on every thread whatever the order.
 */
export function makeHighway(seed: number, w: number): Village | null | undefined {
  if (villageMaking() || readingSite()) return undefined;
  if (!wantsHighway(seed, w)) return null;
  if (!highwayReady(seed, w)) return undefined;
  const win = stopsWindowOf(seed, w) as StopWindow;
  const why = new Float64Array(REASONS);
  SAMPLES[0] = 0;
  villageEnter();
  try {
    return whileReadingWithoutStops(() => {
      const lo = w * VH_WINDOW;
      const hi = lo + VH_WINDOW;
      const zones = clearZones(seed, lo, hi);
      const pads: number[] = [];
      const stops = stopZones(win, pads);
      const found: { zA: number; zB: number; mean: number; worst: number; least: number }[] = [];
      // The room the candidates are drawn from: the window less its edges, less the zones and the stops' stretches (each widened as the rules say), as intervals of z; and what each took away, in metres (the census's).
      const free = [lo + VH_EDGE, hi - VH_EDGE];
      why[R_ZONE] = cutOut(free, zones, VH_CLEAR_TOWN);
      why[R_STOP] = cutOut(free, stops, VH_CLEAR_STOP);
      for (let i = 0; i < VH_CANDIDATES; i++) {
        const len = VH_LEN0 + floor((hash(seed, w, VH_SALT_SITE, 1 + 2 * i) / 4294967296) * (VH_LEN_D + 1));
        // The draw is hashed within the i-th of `VH_CANDIDATES` equal strata of the room that holds a length of `len`, so that the draws tile it.
        let room = 0;
        for (let k = 0; k < free.length; k += 2) room += max(0, (free[k + 1] as number) - (free[k] as number) - len);
        if (room <= 0) continue;
        let at = ((i + hash(seed, w, VH_SALT_SITE, 2 + 2 * i) / 4294967296) * room) / VH_CANDIDATES;
        let zA = NaN;
        for (let k = 0; k < free.length; k += 2) {
          const span = max(0, (free[k + 1] as number) - (free[k] as number) - len);
          if (at < span || k === free.length - 2) {
            zA = floor((free[k] as number) + min(at, span));
            break;
          }
          at -= span;
        }
        const zB = zA + len;
        const rows = rowsOf(seed, zA, zB);
        if (!bendsOk(rows)) {
          why[R_SLOPE] = (why[R_SLOPE] as number) + 1;
          continue;
        }
        const bad = groundOk(seed, rows);
        if (bad !== 0) {
          why[bad] = (why[bad] as number) + 1;
          continue;
        }
        found.push({ zA, zB, mean: FIT[0] as number, worst: FIT[1] as number, least: FIT[2] as number });
      }
      found.sort((a, b) => a.mean - b.mean || a.zA - b.zA);
      let chosen = -1;
      let widths = new Float64Array(0);
      for (let i = 0; i < found.length && chosen < 0; i++) {
        const f = found[i] as (typeof found)[number];
        const ws = new Float64Array(ceil((f.zB - f.zA) / VH_NODE) + 1);
        if (!face(seed, f.zA, f.zB, ws)) {
          why[R_FACE] = (why[R_FACE] as number) + 1;
          continue;
        }
        // The ground a pad lays reaches `REACH` m past its length (its bank), and this village's grading reaches its ends' blends past `zA` and `zB`: the two must not meet, or the pad's ground is no longer its own.
        const eA = max(VH_END, ws[0] as number);
        const eB = max(VH_END, ws[ws.length - 1] as number);
        let meet = false;
        for (let k = 0; k < pads.length; k += 2) if (f.zB + eB + 2 > (pads[k] as number) - STOP_REACH && f.zA - eA - 2 < (pads[k + 1] as number) + STOP_REACH) meet = true;
        if (meet) {
          why[R_STOP] = (why[R_STOP] as number) + 1;
          continue;
        }
        chosen = i;
        widths = ws;
      }
      why[R_FIT] = found.length;
      why[R_SAMPLES] = SAMPLES[0] as number;
      SAMPLES[1] = max(SAMPLES[1] as number, SAMPLES[0] as number);
      WHY.set(seed * 65536 + w + 32768, why);
      if (chosen < 0) return null;
      const site = found[chosen] as (typeof found)[number];
      const v = new Village();
      v.seed = seed;
      v.site = SITE_HIGHWAY;
      v.window = w;
      v.k = VH_K0 + w;
      v.zA = site.zA;
      v.zB = site.zB;
      v.cx = 0;
      v.nx0 = 0;
      v.cellLo = 1;
      v.cellHi = 0;
      v.worst = site.worst;
      v.cut = site.worst;
      v.fill = max(0, -site.least);
      v.cutMean = site.mean;
      build(v, widths, seed, w);
      // The name: the first draw that is neither of the nearest valleys' villages' nor a gas station's within 5 km.
      const avoid = neighbourNames(seed, w, (site.zA + site.zB) / 2);
      let name = villageName(seed, VH_K0 + w, 0);
      for (let n = 0; n < 64; n++) {
        name = villageName(seed, VH_K0 + w, n);
        if (!avoid.includes(name)) break;
      }
      v.name = name;
      void VH_SALT_NAME;
      return v;
    });
  } finally {
    villageLeave();
  }
}
