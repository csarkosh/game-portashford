/**
 * Where the turnouts are held and asked for. A valley's turnouts are a row of cells of `VS_CELL` m of x, each made when first asked (`record.ts`) and kept: a cell with none is kept as null. There is no table over the
 * valleys or the road: the world is endless, and a question about a place is answered by arithmetic on z (the valley whose road is nearest) and on x (the cell).
 *
 * The hot asks (a terrain sample's ground and mask, a wheel's surface, a car's knock) all go through `heldFor`: the place asked is written into `ASK` first (a fraction is not handed to a call V8 does not fold
 * into its caller), the valley and cell are read from it, and the valley asked of last is held in a register, so that the common ask looks nothing up and makes nothing. A cell not made is made on its first ask, outside any
 * making already under way (`making()` is then true and the ask answers none): an ask that arrives while the town's site is being read answers none and makes nothing.
 *
 * Simulation code: `+ - * /`, `floor`, `round`, `abs`, `min`, `max`, `sqrt` only, and the cache is only a lookup.
 */
import { inlandRoadValley } from "@csarkosh/engine/sim/olympic";
import { VALLEY_SPACING } from "@csarkosh/engine/sim/valleys";
import { INLAND_FAR } from "../town/valleyRoad.js";
import { VS_CELL, VS_K_BIAS } from "../town/valleyStopTuning.js";
import { making, makeTurnout, type Turnout } from "./record.js";

const floor = Math.floor;
const round = Math.round;

/** The place `heldFor` is asked about: x, z. */
export const ASK = new Float64Array(2);

/** The cells of each valley made, by seed and valley (`seed * 2048 + k + 1024`): a row of cells, undefined where not made. Looked up by key, never walked. */
const VALLEYS = new Map<number, (Turnout | null | undefined)[]>();

/** The rows held, direct-mapped by valley (`k & 7`): each slot's seed and valley, and its row. A car or a ring of terrain samples stays within a few valleys, so asking another of them looks nothing up. */
const SLOT_KEY = new Float64Array(16).fill(NaN);
const NO_ROW: (Turnout | null | undefined)[] = [];
const SLOT_ROW: (Turnout | null | undefined)[][] = [NO_ROW, NO_ROW, NO_ROW, NO_ROW, NO_ROW, NO_ROW, NO_ROW, NO_ROW];

/** How many asks found a cell not made and made it (a counter for tests and tools). */
export const MADE = new Float64Array(1);

/** The row of valley `k`'s cells for `seed`, made empty on first asking. */
function rowOf(seed: number, k: number): (Turnout | null | undefined)[] {
  const key = seed * 2048 + k + VS_K_BIAS;
  let r = VALLEYS.get(key);
  if (r === undefined) {
    r = new Array<Turnout | null | undefined>(floor(INLAND_FAR / VS_CELL) + 2).fill(undefined);
    VALLEYS.set(key, r);
  }
  return r;
}

/** Forgets every turnout made (a test: what a second making gives must be the first's). */
export function dropTurnouts(): void {
  VALLEYS.clear();
  SLOT_KEY.fill(NaN);
  for (let i = 0; i < 8; i++) SLOT_ROW[i] = NO_ROW;
}

/** Out of line: holds valley `k`'s row in its slot. */
function hold(seed: number, k: number): void {
  const slot = k & 7;
  SLOT_KEY[2 * slot] = seed;
  SLOT_KEY[2 * slot + 1] = k;
  SLOT_ROW[slot] = rowOf(seed, k);
}

/** Out of line: makes cell `c` of valley `k`'s held row (`undefined` is kept unset: it could not be made now). */
function fill(seed: number, k: number, c: number): Turnout | null {
  const made = makeTurnout(seed, k, c);
  if (made === undefined) return null;
  (SLOT_ROW[k & 7] as (Turnout | null | undefined)[])[c] = made;
  MADE[0] = (MADE[0] as number) + 1;
  return made;
}

/**
 * The turnout whose cell holds `ASK` (x, z) in the valley whose road is nearest z, or null: none there, past `INLAND_FAR`, or one being made. Makes the cell on its first ask. Allocates nothing once made.
 */
export function heldFor(seed: number): Turnout | null {
  const x = ASK[0] as number;
  if (!(x >= 0) || !(x < INLAND_FAR)) return null;
  // The valley whose road is nearest z: the engine's `inlandRoadValley` (`round(z / spacing)`, the place's valleys at the default spacing), by the same arithmetic here, since a fraction handed to the engine's call is a number on the heap
  // (`test/valleyStops/lookup.test.ts` holds the two equal).
  const k = round((ASK[1] as number) / VALLEY_SPACING) + 0;
  const slot = k & 7;
  if (SLOT_KEY[2 * slot] !== seed || SLOT_KEY[2 * slot + 1] !== k) hold(seed, k);
  const c = floor(x / VS_CELL);
  const t = (SLOT_ROW[slot] as (Turnout | null | undefined)[])[c];
  if (t === undefined) return making() ? null : fill(seed, k, c);
  return t;
}

/** The turnout of valley `k`'s cell `c` of `seed`, or null: for what asks once (a tool, a test, the drawing). Made on first asking. */
export function turnoutAt(seed: number, k: number, c: number): Turnout | null {
  if (c < 0 || c >= floor(INLAND_FAR / VS_CELL) + 2) return null;
  const r = rowOf(seed, k);
  const t = r[c];
  if (t !== undefined) return t;
  const made = makeTurnout(seed, k, c);
  if (made === undefined) return null;
  r[c] = made;
  MADE[0] = (MADE[0] as number) + 1;
  return made;
}

/**
 * Fills `out` (from its start, setting its length) with the turnouts whose reach (the lot and its blend) lies within `reach` metres of (x, z), in valley then cell order, and answers how many. Makes the cells it
 * reads that are not made; allocates nothing but what `out` grows by.
 */
export function turnoutsNear(seed: number, x: number, z: number, reach: number, out: Turnout[]): number {
  let n = 0;
  const k0 = inlandRoadValley(seed, z - reach);
  const k1 = inlandRoadValley(seed, z + reach);
  const c0 = floor((x - reach) / VS_CELL);
  const c1 = floor((x + reach) / VS_CELL);
  for (let k = k0; k <= k1; k++) {
    for (let c = c0 < 0 ? 0 : c0; c <= c1; c++) {
      const t = turnoutAt(seed, k, c);
      if (t === null) continue;
      if (x < t.xLo - reach || x > t.xHi + reach || z < t.zLo - reach || z > t.zHi + reach) continue;
      out[n++] = t;
    }
  }
  out.length = n;
  return n;
}
