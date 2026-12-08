/**
 * The highway villages' fixtures and census, shared by the tests (`highway*.test.ts`): the stops' tables held first (the home table and the far windows a village's making reads: a village is never made without them), the villages of seeds 20261121, 1 and
 * 7 for windows -6 to 6 (`census`), and the fixtures the heavier tests stand on, the played world's two nearest the town (windows 0 and -1) and two with 9 and 10 buildings (the empty lot's rule).
 */
import "../../src/terrain.js";
import { holdFarWindow } from "../../src/sim/roadside/farWalk.js";
import { stopsFor } from "../../src/sim/roadside/lookup.js";
import { highwayReasons } from "../../src/sim/villages/highway.js";
import { highwayVillageOf } from "../../src/sim/villages/lookup.js";
import type { Village } from "../../src/sim/villages/record.js";
import { Fold } from "./pins.js";

export const SEEDS: readonly number[] = [20261121, 1, 7];
export const WINDOWS: readonly number[] = [-6, -5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 6];

/** Villages found over windows -40 to 40 of the three seeds (`hv1/census.mts`): the fixtures. */
export const FIXTURES: readonly (readonly [number, number])[] = [[20261121, 0], [20261121, -1], [1, -2], [7, -10]];

const HELD = new Set<string>();

/** Holds the home table of `seed` and far windows `lo` to `hi` (once). */
export function hold(seed: number, lo: number, hi: number): void {
  stopsFor(seed);
  for (let w = lo; w <= hi; w++) {
    const key = `${seed}:${w}`;
    if (HELD.has(key)) continue;
    HELD.add(key);
    holdFarWindow(seed, w);
  }
}

/** The village (or null) of window `w`, the tables held first. */
export function village(seed: number, w: number): Village | null {
  hold(seed, w - 1, w + 1);
  return highwayVillageOf(seed, w);
}

export function fixtures(): { seed: number; w: number; v: Village }[] {
  return FIXTURES.map(([seed, w]) => ({ seed, w, v: village(seed, w) as Village }));
}

/** The census: [seed, window, village or null, reasons]. */
export function census(): { seed: number; w: number; v: Village | null; why: Float64Array | undefined }[] {
  const out: { seed: number; w: number; v: Village | null; why: Float64Array | undefined }[] = [];
  for (const seed of SEEDS) {
    hold(seed, -7, 7);
    for (const w of WINDOWS) out.push({ seed, w, v: highwayVillageOf(seed, w), why: highwayReasons(seed, w) });
  }
  return out;
}

/** A highway village's record folded into 64 bits by the bits of every number it holds. */
export function digestHighway(v: Village): string {
  const f = new Fold();
  for (const n of [v.k, v.window, v.site, v.zA, v.zB, v.weA, v.weB, v.hn0, v.hnCount, v.wMax, v.cutMean, v.fill, v.polesAlong, v.xLo, v.xHi, v.zLo, v.zHi, v.buildingCount, v.lotCount, v.parkingCount, v.pathCount, v.rectCount, v.itemCount, v.worst, ...v.kinds]) f.add(n);
  for (let i = 0; i < v.name.length; i++) f.add(v.name.charCodeAt(i));
  for (const arr of [v.hx, v.hg, v.hw, v.buildings, v.lots, v.parking, v.paths, v.rects, v.items]) f.arr(arr);
  return f.hex;
}
