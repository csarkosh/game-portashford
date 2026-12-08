/**
 * Where the villages are held and asked for. A valley has at most one village, made when first asked (`record.ts`) and kept, null where it has none. There is no table over the valleys: the world is endless, and a question about a
 * place is answered by arithmetic on z (the valley whose road is nearest) and on x.
 *
 * The hot asks (a terrain sample's ground and mask, a wheel's surface, a car's walls and knocks, a walker's walls) all go through `heldVillage`: the place asked is written into `ASK` first, the valley is read from it, and the
 * valleys asked of last are held in registers (direct-mapped by `k & 7`), so that the common ask, a place far from any village, looks nothing up, makes nothing and costs a few comparisons. A village not made is made on its first ask,
 * outside any making already under way (`villageMaking()` and the town's site being read answer none and make nothing).
 *
 * Simulation code: `+ - * /`, `floor`, `round`, `abs`, `min`, `max`, `sqrt` only, and the cache is only a lookup.
 */
import { VALLEY_SPACING } from "@csarkosh/engine/sim/valleys";
import { readingSite } from "../town/reading.js";
import { INLAND_FAR } from "../town/valleyRoad.js";
import { VG_K_BIAS, VH_WINDOW } from "../town/villageTuning.js";
import { highwayReady, makeHighway } from "./highway.js";
import { villageMaking } from "./guard.js";
import { makeVillage, type Village } from "./record.js";

const round = Math.round;

/** The place `heldVillage` is asked about: x, z. */
export const ASK = new Float64Array(2);

/** The villages made, by seed and valley (`seed * 2048 + k + VG_K_BIAS`): looked up by key, never walked. */
const VILLAGES = new Map<number, Village | null>();

/** The valleys held, direct-mapped by `k & 7`: each slot's seed and valley, and its village (or null). */
const SLOT_KEY = new Float64Array(16).fill(NaN);
const SLOT_V: (Village | null)[] = [null, null, null, null, null, null, null, null];

/** The highway villages made, by seed and window (`seed * 65536 + w + 32768`): null where the window has none. Never holds an undefined (not now). */
const HIGHWAY = new Map<number, Village | null>();

/** Registers of the hot ask by z: [seed, low, high] of the stretch last found clear of any highway village, and [seed, low, high] of the village last found (its reach in z). */
const HW = new Float64Array(6).fill(NaN);
let HW_V: Village | null = null;
/** The window last found not to be makeable now (its stops' table not held): seed, window. Asked again only once its table is held, so that an ask over a window that cannot be made yet costs a scan of the held windows and makes nothing. */
const PEND = new Float64Array(16).fill(NaN);
/** The windows held, direct-mapped by `w & 7`: seed and window, and the village (or null): so that an ask over a window already made looks nothing up in a map. */
const WKEY = new Float64Array(16).fill(NaN);
const WV: (Village | null)[] = [null, null, null, null, null, null, null, null];

/** How many villages were made (a counter for tests and tools). */
export const MADE = new Float64Array(1);

/** Forgets every village made (a test: what a second making gives must be the first's). */
export function dropVillages(): void {
  VILLAGES.clear();
  HIGHWAY.clear();
  HW.fill(NaN);
  PEND.fill(NaN);
  WKEY.fill(NaN);
  for (let i = 0; i < 8; i++) WV[i] = null;
  HW_V = null;
  SLOT_KEY.fill(NaN);
  for (let i = 0; i < 8; i++) SLOT_V[i] = null;
}

/** Out of line: the village of valley `k`, made if need be: undefined where it cannot be made now. */
function lookup(seed: number, k: number): Village | null | undefined {
  const key = seed * 2048 + k + VG_K_BIAS;
  const kept = VILLAGES.get(key);
  if (kept !== undefined) return kept;
  const made = makeVillage(seed, k);
  if (made === undefined) return undefined;
  VILLAGES.set(key, made);
  if (made !== null) MADE[0] = (MADE[0] as number) + 1;
  return made;
}

/** Out of line: holds valley `k`'s village in its slot, answering whether it could (not while one is being made or the site is read). */
function hold(seed: number, k: number): boolean {
  if (k === 0) {
    const slot0 = k & 7;
    SLOT_KEY[2 * slot0] = seed;
    SLOT_KEY[2 * slot0 + 1] = k;
    SLOT_V[slot0] = null;
    return true;
  }
  if (villageMaking() || readingSite()) return false;
  const v = lookup(seed, k);
  if (v === undefined) return false;
  const slot = k & 7;
  SLOT_KEY[2 * slot] = seed;
  SLOT_KEY[2 * slot + 1] = k;
  SLOT_V[slot] = v;
  return true;
}

/** Out of line: window `w`'s highway village, made if need be: undefined where it cannot be made now. */
function highwayLookup(seed: number, w: number): Village | null | undefined {
  const key = seed * 65536 + w + 32768;
  const kept = HIGHWAY.get(key);
  if (kept !== undefined) return kept;
  const made = makeHighway(seed, w);
  if (made === undefined) return undefined;
  HIGHWAY.set(key, made);
  if (made !== null) MADE[0] = (MADE[0] as number) + 1;
  return made;
}

/** Out of line: the highway village whose reach in z holds `ASK` z (or null), leaving the registers set so that the next ask near is two comparisons. Nothing is kept while a making is under way or the village cannot be made now. */
function highwayHold(seed: number): Village | null {
  const z = ASK[1] as number;
  if (!(z > -1e9 && z < 1e9)) return null;
  if (villageMaking() || readingSite()) return null;
  const w = Math.floor(z / VH_WINDOW);
  const slot = w & 7;
  let v: Village | null;
  if (WKEY[2 * slot] === seed && WKEY[2 * slot + 1] === w) v = WV[slot] as Village | null;
  else {
    if (PEND[2 * slot] === seed && PEND[2 * slot + 1] === w && !highwayReady(seed, w)) return null;
    const made = highwayLookup(seed, w);
    if (made === undefined) {
      PEND[2 * slot] = seed;
      PEND[2 * slot + 1] = w;
      return null;
    }
    WKEY[2 * slot] = seed;
    WKEY[2 * slot + 1] = w;
    WV[slot] = made;
    v = made;
  }
  const lo = w * VH_WINDOW;
  const hi = lo + VH_WINDOW;
  if (v === null) {
    HW[0] = seed;
    HW[1] = lo;
    HW[2] = hi;
    return null;
  }
  if (z >= v.zLo && z <= v.zHi) {
    HW[3] = seed;
    HW[4] = v.zLo;
    HW[5] = v.zHi;
    HW_V = v;
    return v;
  }
  HW[0] = seed;
  HW[1] = z < v.zLo ? lo : v.zHi;
  HW[2] = z < v.zLo ? v.zLo : hi;
  return null;
}

/** The highway village whose reach in z holds `ASK` z (whatever the x), or null: two comparisons away from one. Makes it on the first ask. */
export function heldHighway(seed: number): Village | null {
  const z = ASK[1] as number;
  if (HW[3] === seed && z >= (HW[4] as number) && z <= (HW[5] as number)) return HW_V;
  if (HW[0] === seed && z > (HW[1] as number) && z < (HW[2] as number)) return null;
  return highwayHold(seed);
}

/** The village of the valley whose road is nearest `ASK` z, whatever the x, or null: none, or not now. Makes it on the first ask; allocates nothing once made. */
export function heldVillage(seed: number): Village | null {
  const x = ASK[0] as number;
  const h = heldHighway(seed);
  if (h !== null && x >= h.xLo && x <= h.xHi) return h;
  if (!(x >= 0) || !(x < INLAND_FAR)) return null;
  const k = round((ASK[1] as number) / VALLEY_SPACING) + 0;
  const slot = k & 7;
  if (SLOT_KEY[2 * slot] !== seed || SLOT_KEY[2 * slot + 1] !== k) {
    if (!hold(seed, k)) return null;
  }
  return SLOT_V[slot] as Village | null;
}

/** Window `w`'s highway village of `seed`, or null (none, or not now: this thread does not hold the stops' table it reads). For what asks once (a tool, a test, the furniture, the drawing). */
export function highwayVillageOf(seed: number, w: number): Village | null {
  const v = highwayLookup(seed, w);
  return v === undefined ? null : v;
}

/** The highway village whose reach in z holds `z`, or null. */
export function highwayVillageAt(seed: number, z: number): Village | null {
  const v = highwayVillageOf(seed, Math.floor(z / VH_WINDOW));
  return v !== null && z >= v.zLo && z <= v.zHi ? v : null;
}

/** Whether a highway village's length (its lane and row, `zA` to `zB`) covers z: the stretch the furniture's land side is left open over. */
export function highwayVillageCovers(seed: number, z: number): boolean {
  const v = highwayVillageOf(seed, Math.floor(z / VH_WINDOW));
  return v !== null && z >= v.zA && z <= v.zB;
}

/** Valley `k`'s village of `seed`, or null: for what asks once (a tool, a test, the drawing). Made on first asking. */
export function villageOf(seed: number, k: number): Village | null {
  const v = lookup(seed, k);
  return v === undefined ? null : v;
}

/** Whether valley `k`'s village (or its having none) is already made: asks nothing of the world, makes nothing. */
export function villageHeld(seed: number, k: number): boolean {
  return VILLAGES.has(seed * 2048 + k + VG_K_BIAS);
}

/** Whether window `w`'s highway village (or its having none) is already made: makes nothing. */
export function highwayHeld(seed: number, w: number): boolean {
  return HIGHWAY.has(seed * 65536 + w + 32768);
}

/** How many villages (and records of none) are held in all: a tool's and a test's count, which a flood of asks must not grow past what the world has. */
export function heldCount(): number {
  return VILLAGES.size + HIGHWAY.size;
}

/** Whether a village of valley `k` covers turnout cell `c` (so that its turnout is not made). */
export function villageCovers(seed: number, k: number, c: number): boolean {
  const v = lookup(seed, k);
  return v !== undefined && v !== null && c >= v.cellLo && c <= v.cellHi;
}

/**
 * Fills `out` (from its start, setting its length) with the villages whose reach box lies within `reach` metres of (x, z), in valley order, and answers how many. Makes the villages it reads that are not made.
 */
export function villagesNear(seed: number, x: number, z: number, reach: number, out: Village[]): number {
  let n = 0;
  const k0 = round((z - reach) / VALLEY_SPACING);
  const k1 = round((z + reach) / VALLEY_SPACING);
  for (let k = k0; k <= k1; k++) {
    const v = villageOf(seed, k);
    if (v === null) continue;
    if (x < v.xLo - reach || x > v.xHi + reach || z < v.zLo - reach || z > v.zHi + reach) continue;
    out[n++] = v;
  }
  const w0 = Math.floor((z - reach) / VH_WINDOW);
  const w1 = Math.floor((z + reach) / VH_WINDOW);
  for (let w = w0; w <= w1; w++) {
    const v = highwayVillageOf(seed, w);
    if (v === null) continue;
    if (x < v.xLo - reach || x > v.xHi + reach || z < v.zLo - reach || z > v.zHi + reach) continue;
    out[n++] = v;
  }
  out.length = n;
  return n;
}

