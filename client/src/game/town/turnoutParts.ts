/**
 * The valleys' turnouts (`turnoutGeometry.ts`), streamed by the camera's place as the pull-offs are (`padParts.ts`, `streamedPart.ts`): the items are the turnouts of `sim/valleyStops/` whose lot lies within the
 * stream's reach of the camera, each built as a job of the engine's scheduler when the camera comes within `build` of it and let go past `release`, the near level (the bench's and the sign's parts, the plate's letters)
 * within `near` of it and the far one beyond. Made by `inlandRoadParts.ts` with the road inland, and seen and disposed with it.
 *
 * The items are found each frame (`turnoutItemsNear`) from the simulation's cells (`turnoutsNear`, which makes a cell the first time it is asked and allocates nothing after), into a list the stream owns and reuses: an item is
 * made once for its record and kept (keyed by the record, which `valleyStops/lookup.ts` keeps), so a frame that names no new turnout makes nothing, and a camera that has not moved out of its reach builds nothing.
 *
 * `__portAshtonTurnouts.stats()` in the page's console gives what stands.
 */
import type { RenderHost } from "@csarkosh/engine/game/lite/renderGame";
import { VS_LEN } from "../../sim/town/valleyStopTuning.js";
import { turnoutsNear } from "../../sim/valleyStops/lookup.js";
import { turnoutCentreAt, type Turnout } from "../../sim/valleyStops/record.js";
import type { RailDraw } from "./railParts.js";
import { turnoutSlices } from "./turnoutGeometry.js";
import { createStreamedPart, type PartReach, type StreamedPart } from "./streamedPart.js";

/**
 * The reaches, metres. A turnout is built within 1,500 m (its far form is a few dozen vertices of gravel, a box, a can and a post, a speck at that distance), let go past 1,620 m, and the near level within 380 m, where
 * the bench's parts and the plate's letters (6 cm and more) come to two pixels on a 1,080-pixel frame at the game's field of view, the pull-offs' own figure. The low tier's are half and 250.
 */
export const TURNOUT_FULL: PartReach = { build: 1500, release: 1620, near: 380 };
export const TURNOUT_LOW: PartReach = { build: 750, release: 870, near: 250 };

/** An item of the stream: a turnout, with the middle of its lot (the point its distance is taken from). */
export type TurnoutItem = { readonly turnout: Turnout; readonly x: number; readonly z: number };

export type TurnoutStream = StreamedPart;

/**
 * The distance from (x, z) to an item, metres, rounded up to a whole metre: a small integer is no object on the heap, so a frame's ask of each held item makes nothing (a fraction returned from a call the engine does not fold
 * into its caller is boxed). The reaches are hundreds of metres and the stream's hysteresis 40, so a metre moves nothing.
 */
export function distanceToTurnout(item: TurnoutItem, x: number, z: number): number {
  const dx = x - item.x;
  const dz = z - item.z;
  return Math.ceil(Math.sqrt(dx * dx + dz * dz)) | 0;
}

/** The most items kept by record before the ones past the stream's release are forgotten. */
const KEEP_MOST = 128;

/** What `turnoutItemsNear` finds the simulation's records in: held by the module, so that a frame makes no list. */
const FOUND: Turnout[] = [];

/** The items of one stream: the made ones by record, and the list a frame is answered with. */
export type TurnoutItems = {
  readonly made: Map<Turnout, TurnoutItem>;
  readonly out: TurnoutItem[];
  count: number;
  /** Where and with what reach `out` was last filled (reach NaN: never). */
  x: number;
  z: number;
  reach: number;
};

/** The list is refilled with this much more reach than asked, and kept while the camera stays within half of it of where it was filled: the cells are not walked again each frame. */
export const NEAR_SLACK = 32;

export function newTurnoutItems(): TurnoutItems {
  return { made: new Map(), out: [], count: 0, x: 0, z: 0, reach: Number.NaN };
}

/**
 * The items of the turnouts whose lot lies within `reach` (and up to `NEAR_SLACK` more) of (x, z), in valley then cell order, as the list `items.out`, which is refilled only when the camera has moved `NEAR_SLACK / 2` m or the reach changed. An item is made the first time its turnout is named; `items.count` says how many have
 * been made. Allocates nothing for a turnout it has made.
 */
export function turnoutItemsNear(seed: number, items: TurnoutItems, x: number, z: number, reach: number): readonly TurnoutItem[] {
  const out = items.out;
  const half = NEAR_SLACK / 2;
  if (items.reach === reach && x - items.x < half && items.x - x < half && z - items.z < half && items.z - z < half) return out;
  items.x = x;
  items.z = z;
  items.reach = reach;
  const n = turnoutsNear(seed, x, z, reach + NEAR_SLACK, FOUND);
  out.length = 0;
  for (let i = 0; i < n; i++) {
    const t = FOUND[i] as Turnout;
    let item = items.made.get(t);
    if (item === undefined) {
      const mx = t.x0 + VS_LEN / 2;
      item = { turnout: t, x: mx, z: turnoutCentreAt(t, mx) };
      items.made.set(t, item);
      items.count++;
    }
    out.push(item);
  }
  if (items.made.size > KEEP_MOST) {
    // Forget what is no longer near (its mesh is let go by the stream past its release, which this list is cut at).
    const keep = new Set<Turnout>();
    for (const it of out) keep.add(it.turnout);
    for (const t of items.made.keys()) if (!keep.has(t)) items.made.delete(t);
  }
  return out;
}

export function createTurnoutStream(host: RenderHost, draw: RailDraw, seed: number, low: boolean): TurnoutStream {
  const items = newTurnoutItems();
  const part = createStreamedPart<TurnoutItem>(host, draw, {
    name: "turnouts",
    items: [],
    near: (x, z, within) => turnoutItemsNear(seed, items, x, z, within),
    distance: distanceToTurnout,
    *build(it, lod) {
      return yield* turnoutSlices(seed, it.turnout, lod);
    },
    full: TURNOUT_FULL,
    low: TURNOUT_LOW,
  }, low);
  (globalThis as { __portAshtonTurnouts?: TurnoutStream }).__portAshtonTurnouts = part;
  return part;
}
