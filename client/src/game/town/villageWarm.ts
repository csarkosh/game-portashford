/**
 * The villages the page has asked for (`sim/villages/`), made ahead of the camera. Making a village's record costs more than a turnout's (the engine's road and ground over a few hundred points, 12 candidate centres), and it is made by
 * whatever first asks (`lookup.ts`): a terrain sample, a wheel, the drawing. So that no frame's hot path is the first to ask, `warmSlices` is a job of the scheduler (`villageParts.ts` begins one when the camera has moved 500 m, or at the start): it
 * asks the villages of the valleys within the warm reach of the camera, nearest valley first, one record in each slice, and keeps those that exist in a list the drawing reads (`warmedNear`) and the lamp list reads (`villageLamps.ts`). A frame
 * reads that list and never makes a record.
 */
import { VALLEY_SPACING } from "@csarkosh/engine/sim/valleys";
import { VG_FROM, VH_WINDOW, villageBeachEnabled } from "../../sim/town/villageTuning.js";
import type { Slices } from "@csarkosh/engine/game/syncJobs";
import { INLAND_FAR } from "../../sim/town/valleyRoad.js";
import { highwayHeld, highwayVillageOf, villageOf } from "../../sim/villages/lookup.js";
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

const key = (seed: number, k: number): number => seed * 4194304 + k + 1024;

/** A highway window's place among the valleys' keys: the villages' `VH_K0`, far from any valley's. */
const HIGHWAY_BASE = 1 << 20;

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
  // The coast highway's villages of the windows within the reach of the camera's z (whatever its x: the highway is the camera's road), one record in each slice. A window whose stops' table this thread does not hold yet answers none, and is asked again at the next pass.
  const w0 = Math.floor((z - WARM_REACH) / VH_WINDOW);
  const w1 = Math.floor((z + WARM_REACH) / VH_WINDOW);
  for (let w = w0; w <= w1; w++) {
    const hk = HIGHWAY_BASE + w;
    let known = KNOWN.get(key(seed, hk));
    if (known === undefined) {
      known = { seed, k: hk, village: null, tries: 0 };
      KNOWN.set(key(seed, hk), known);
    }
    if (known.village !== null || known.tries > RETRIES) continue;
    const v = highwayVillageOf(seed, w);
    // A missing table can arrive after several passes. Only a completed
    // negative result can retire a highway request.
    if (v === null) {
      if (!villageBeachEnabled()) known.tries++;
      else if (highwayHeld(seed, w)) known.tries = RETRIES + 1;
    } else {
      known.village = v;
      FOUND.push({ seed, village: v });
      WARM_VERSION.n++;
    }
    yield;
  }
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

/**
 * Takes into the warmed list the village of the valley whose road is nearest `z`, when the eye stands where a village can (inland, past `VG_FROM` less the road's start and a margin), and the village is made or can be (a lookup: a terrain
 * sample over the valley asks for it by the same route, `sim/villages/lookup.ts` `heldVillage`, so it costs nothing a frame has not paid). The warm job is ahead of a driver by kilometres, but a camera put down at a village (a respawn, a resume, a
 * teleport) is there before the job's first slice: the lamp list (`villageLamps.ts`), which a frame fills only when the eye or the hour has moved (`townParts.ts`), was filled once with no village in it and never again. Answers whether it added one. Allocates nothing unless it adds.
 */
export function adoptNearest(seed: number, x: number, z: number): boolean {
  const h = adoptHighway(seed, x, z);
  return adoptValley(seed, x, z) || h;
}

/** The highway village of the window the eye's z is in, taken into the warmed list when the eye is within `ADOPT_REACH` of its box (a lookup of what a terrain sample over the highway has made, or makes it by the same route). Allocates nothing unless it adds. */
function adoptHighway(seed: number, x: number, z: number): boolean {
  const w = Math.floor(z / VH_WINDOW);
  const hk = HIGHWAY_BASE + w;
  const kept = KNOWN.get(key(seed, hk));
  if (kept !== undefined && kept.village !== null) return false;
  const v = highwayVillageOf(seed, w);
  if (v === null) return false;
  if (x < v.xLo - ADOPT_REACH || x > v.xHi + ADOPT_REACH || z < v.zLo - ADOPT_REACH || z > v.zHi + ADOPT_REACH) return false;
  let known = kept;
  if (known === undefined) {
    known = { seed, k: hk, village: null, tries: 0 };
    KNOWN.set(key(seed, hk), known);
  }
  known.village = v;
  FOUND.push({ seed, village: v });
  WARM_VERSION.n++;
  return true;
}

/** How far from a highway village's box an eye is taken to stand in it (the lamp list's reach and a margin), metres. */
const ADOPT_REACH = 300;

function adoptValley(seed: number, x: number, z: number): boolean {
  if (x < VG_FROM - ADOPT_MARGIN || x > INLAND_FAR) return false;
  const k = Math.round(z / VALLEY_SPACING);
  if (k === 0 || !wantsVillage(seed, k)) return false;
  const kept = KNOWN.get(key(seed, k));
  if (kept !== undefined && kept.village !== null) return false;
  const v = villageOf(seed, k);
  if (v === null) return false;
  let known = kept;
  if (known === undefined) {
    known = { seed, k, village: null, tries: 0 };
    KNOWN.set(key(seed, k), known);
  }
  known.village = v;
  FOUND.push({ seed, village: v });
  WARM_VERSION.n++;
  return true;
}

/** How far short of `VG_FROM` an eye may stand and still be asked: the road's start is a few hundred metres either side of the highway. */
const ADOPT_MARGIN = 1500;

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

/**
 * Fills `out` with the warmed villages of `seed` whose junction sign stands within `reach` of (x, z), and answers how many. The sign stands at the road's start, kilometres from the village's box (`warmedNear` knows the box alone), and is its own
 * item of the stream by its own distance. Allocates nothing.
 */
export function warmedJunctionNear(seed: number, x: number, z: number, reach: number, out: Village[]): number {
  let n = 0;
  for (let i = 0; i < FOUND.length; i++) {
    const f = FOUND[i] as { seed: number; village: Village };
    if (f.seed !== seed || !f.village.junction) continue;
    const dx = x - f.village.junctionX;
    const dz = z - f.village.junctionZ;
    if (dx * dx + dz * dz > reach * reach) continue;
    out[n++] = f.village;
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
