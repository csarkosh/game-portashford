/**
 * The light a village's lamps throw, as records of the town's lamp list (`lampLight.ts`): a sodium lens under each lamp's shade, by the night code its geometry glows by (`villageGeometry.ts`: the same `lampNightCode`). They are not in the
 * plan: the town's list of 24 is the town's, so a village's lamps enter it as the gas stations' and the bridges' do (`bridgeLamps.ts`), by the nearest of them to the eye and only in the dark; past `LAMP_REACH` of the eye a lamp is its glow alone.
 *
 * Read from the villages the warm-up has made (`villageWarm.ts`), and the eye's own valley's (`adoptNearest`: a lookup of a village a terrain sample has made, or makes it by the route the terrain's asks make it). Made once for a village and kept (a list of its lamps), so the common eye, far from every village, costs one pass over a short list and allocates nothing.
 */
import { elevationSampleAt } from "@csarkosh/engine/sim/terrain";
import { ITEM_LAMP0, ITEM_STRIDE, type Village } from "../../sim/villages/record.js";
import { LAMP_REACH, type Lamp } from "./lampLight.js";
import { LAMP_COLOUR, STREET_RANGE } from "./props/lamps.js";
import { LAMP_LENS_Y, lampNightCode } from "./villageGeometry.js";
import { adoptNearest, warmedNear } from "./villageWarm.js";

/** How far from the eye a village's box may lie and still be asked: the reach, and a lamp's room. */
const ASK = LAMP_REACH + 20;

const MADE = new WeakMap<Village, readonly Lamp[]>();
const NEAR: Lamp[] = [];
const VILLAGES: Village[] = [];
const NONE: readonly Lamp[] = [];

/** The lamps of one village: the sodium lens of each of its lamp items, where the geometry hangs it. */
export function villageLamps(seed: number, v: Village): readonly Lamp[] {
  let made = MADE.get(v);
  if (made === undefined) {
    const out: Lamp[] = [];
    const c = LAMP_COLOUR.sodium;
    for (let n = 0; n < v.itemCount; n++) {
      const o = n * ITEM_STRIDE;
      if ((v.items[o + 1] as number) < ITEM_LAMP0) continue;
      const x = v.items[o + 2] as number;
      const z = v.items[o + 3] as number;
      out.push({ x, y: elevationSampleAt(seed, x, z).h + LAMP_LENS_Y, z, r: c[0], g: c[1], b: c[2], range: STREET_RANGE, strength: 1, code: lampNightCode(v, n - ITEM_LAMP0), kind: "street" });
    }
    made = out;
    MADE.set(v, made);
  }
  return made;
}

/**
 * The lamps of the warmed villages whose box is within reach of the eye: the module's own list (the shared empty one at once for the common eye), read before the next call. The village of the valley the eye is in is taken into the
 * warmed list first if it is not there (`adoptNearest`): the town fills its lamp list only when the eye or the hour moves, so a list filled before the warm-up reached a village the eye stands in had no village's lamps and kept none.
 */
export function villageLampsNear(seed: number, ex: number, ez: number): readonly Lamp[] {
  adoptNearest(seed, ex, ez);
  if (warmedNear(seed, ex, ez, ASK, VILLAGES) === 0) return NONE;
  NEAR.length = 0;
  for (let i = 0; i < VILLAGES.length; i++) for (const l of villageLamps(seed, VILLAGES[i] as Village)) NEAR.push(l);
  return NEAR;
}
