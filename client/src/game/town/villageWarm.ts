/**
 * The villages the page has asked for (`sim/villages/`), made ahead of the camera. Making a village's record costs more than a turnout's (the engine's road and ground over a few hundred points, 12 candidate centres), and it is made by
 * whatever first asks (`lookup.ts`): a terrain sample, a wheel, the drawing. So that no frame's hot path is the first to ask, `warmSlices` is a job of the scheduler (`villageParts.ts` begins one when the camera has moved 500 m, or at the start): it
 * asks the villages of the valleys within the warm reach of the camera, nearest valley first, one record in each slice, and keeps those that exist in a list the drawing reads (`warmedNear`) and the lamp list reads (`villageLamps.ts`). A frame
 * reads that list and never makes a record.
 */
import { VALLEY_SPACING } from "@csarkosh/engine/sim/valleys";
import type { Slices } from "@csarkosh/engine/game/syncJobs";
import { INLAND_FAR } from "../../sim/town/valleyRoad.js";
import { villageOf } from "../../sim/villages/lookup.js";
import { wantsVillage, type Village } from "../../sim/villages/record.js";

/** How far from the camera the warm-up reaches: the villages of the valleys within this much of the camera's z are made. */
export const WARM_REACH = 4000;
/** How far the camera moves before the warm-up is asked again, metres. */
export const WARM_STEP = 500;

type Known = { readonly seed: number; readonly k: number; village: Village | null; tries: number };

/** What was asked, by (seed, valley); and the villages found, in the order they were found. Module-level: the lists are the page's, shared by the drawing and the lamps. */
const KNOWN = new Map<number, Known>();
const FOUND: { seed: number; village: Village }[] = [];
/** Bumped when a village is added: a list made from the found ones is stale when it differs. */
export const WARM_VERSION = { n: 0 };

const key = (seed: number, k: number): number => seed * 2048 + k + 1024;

/** How many times a village that the simulation answered none to is asked again (an answer of none is also what "not now" gives: a site being read): after this it is taken as none. */
const RETRIES = 2;

/** The valleys whose road is within `reach` of z, nearest first: written to `out`. */
export function valleysWithin(z: number, reach: number, out: number[]): number {
  out.length = 0;
  const k0 = Math.round((z - reach) / VALLEY_SPACING);
  const k1 = Math.round((z + reach) / VALLEY_SPACING);
  for (let k = k0; k <= k1; k++) if (k !== 0) out.push(k);
  out.sort((a, b) => Math.abs(a * VALLEY_SPACING - z) - Math.abs(b * VALLEY_SPACING - z) || a - b);
  return out.length;
}

/** The job: asks the villages of the valleys within `WARM_REACH` of (x, z), nearest first, one in each slice. */
export function* warmSlices(seed: number, x: number, z: number): Slices {
  if (x < -WARM_REACH || x > INLAND_FAR + WARM_REACH) return;
  const ks: number[] = [];
  valleysWithin(z, WARM_REACH, ks);
  for (const k of ks) {
    let known = KNOWN.get(key(seed, k));
    if (known === undefined) {
      known = { seed, k, village: null, tries: 0 };
      KNOWN.set(key(seed, k), known);
    }
    if (known.village !== null || known.tries > RETRIES || !wantsVillage(seed, k)) continue;
    const v = villageOf(seed, k);
    if (v === null) known.tries++;
    else {
      known.village = v;
      FOUND.push({ seed, village: v });
      WARM_VERSION.n++;
    }
    yield;
  }
}

/** Whether the village of valley `k` has been asked for (and what it is): a test's. */
export function warmedOf(seed: number, k: number): Village | null | undefined {
  const known = KNOWN.get(key(seed, k));
  return known === undefined ? undefined : known.village;
}

/** Fills `out` with the warmed villages of `seed` whose box lies within `reach` of (x, z), in the order found, and answers how many. Allocates nothing. */
export function warmedNear(seed: number, x: number, z: number, reach: number, out: Village[]): number {
  let n = 0;
  for (let i = 0; i < FOUND.length; i++) {
    const f = FOUND[i] as { seed: number; village: Village };
    if (f.seed !== seed) continue;
    const v = f.village;
    if (x < v.xLo - reach || x > v.xHi + reach || z < v.zLo - reach || z > v.zHi + reach) continue;
    out[n++] = v;
  }
  out.length = n;
  return n;
}

/** Forgets what was warmed (a test's). */
export function forgetWarmed(): void {
  KNOWN.clear();
  FOUND.length = 0;
  WARM_VERSION.n++;
}
