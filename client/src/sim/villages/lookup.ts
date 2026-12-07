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
import { VG_K_BIAS } from "../town/villageTuning.js";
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

/** How many villages were made (a counter for tests and tools). */
export const MADE = new Float64Array(1);

/** Forgets every village made (a test: what a second making gives must be the first's). */
export function dropVillages(): void {
  VILLAGES.clear();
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

/** The village of the valley whose road is nearest `ASK` z, whatever the x, or null: none, or not now. Makes it on the first ask; allocates nothing once made. */
export function heldVillage(seed: number): Village | null {
  const x = ASK[0] as number;
  if (!(x >= 0) || !(x < INLAND_FAR)) return null;
  const k = round((ASK[1] as number) / VALLEY_SPACING) + 0;
  const slot = k & 7;
  if (SLOT_KEY[2 * slot] !== seed || SLOT_KEY[2 * slot + 1] !== k) {
    if (!hold(seed, k)) return null;
  }
  return SLOT_V[slot] as Village | null;
}

/** Valley `k`'s village of `seed`, or null: for what asks once (a tool, a test, the drawing). Made on first asking. */
export function villageOf(seed: number, k: number): Village | null {
  const v = lookup(seed, k);
  return v === undefined ? null : v;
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
  out.length = n;
  return n;
}

