// How many people the town may have walking at an hour: the walkers' ceiling (`walkers.ts`) and the grocery's visits (`room/visits.ts`) both read it.
// It lives apart from `walkers.ts` so that the visits need not import the walkers: `walkers.ts` imports `openDoors.ts`, which imports the visits,
// and a module that imported the walkers back from there met them half made when the doors were loaded first (as the dev server may load them).
import { wrapHour } from "./hours.js";
import { crowdScale } from "./outdoorPeople.js";

/**
 * The most people the town may have walking at `hour`, for a town of `units` open downtown units against `REFERENCE_UNITS`: thirteen from ten to five,
 * seven at eight and at eight at night, and one in the small hours, with ramps between. Never fewer than one.
 */
export function walkCeilingAt(hour: number, units: number): number {
  const h = wrapHour(hour);
  const curve: readonly (readonly [number, number])[] = [[0, 1], [5.5, 1], [7, 4.5], [8, 7], [10, 13], [17, 13], [19, 8], [20, 7], [22, 3], [24, 1]];
  let v = 1;
  for (let i = 1; i < curve.length; i++) {
    const a = curve[i - 1] as readonly [number, number];
    const b = curve[i] as readonly [number, number];
    if (h <= b[0]) {
      v = a[1] + ((b[1] - a[1]) * (h - a[0])) / (b[0] - a[0]);
      break;
    }
  }
  // (By day never more than the curve's own most, thirteen: a downtown built up past `REFERENCE_UNITS` has more to walk to, not more walking at once; after dark the walkers follow its open units up to twice the curve: `crowdScale`.)
  return Math.max(1, Math.floor(v * crowdScale(h, units) + 0.5));
}
