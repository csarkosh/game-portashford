/**
 * The trailheads in the running game (`sim/forest/trailhead.ts` is where they are, `trailKit.ts` what is drawn of each, `shelterGeometry.ts`, `trailPostGeometry.ts` and `pathGeometry.ts` how): four streamed parts, driven as one (`createTrailParts`), whose items are
 * found from the roadside stop tables this thread HOLDS (`heldWindows`; nothing is made of a table, and where none is held nothing is drawn), the eligible stops of each (`trailEligible`: read from the held table's arrays alone; never `stopsFor`, `use` or `roadsideAt`).
 *
 * - **`forest_trail_warm`** makes the records ahead of the eye: an item of an eligible stop is built when the eye comes within `WARM_BUILD` (1,500 m), and its build is the scheduler's job that runs the search in slices of `TRAIL_POPS` pops
 *   (`trailWork`, a slice about a millisecond), finishes the record into the held cache (`trailheadComplete`, so `trailheadOf` and the mask answer it without searching again), and makes its kit (`trailKit.ts`). It draws nothing. When it ends the stop's other items exist.
 * - **`forest_trail_post`**, **`forest_trail_strip`** and **`forest_trail`** (the shelter) stream the post, the strip's chunks and the shelter by the cabins' and the paths' reaches.
 *
 * Each item is made once and kept with its stop (an entry, kept with the window by a weak map: a window let go takes its entries, and an item whose window is no longer held is at an infinite distance, so the stream lets its mesh go; a window held again is a new
 * object with new entries, keyed by the same stop numbers). Listing the items allocates nothing once they are made.
 */
import type { RenderHost } from "@csarkosh/engine/game/lite/renderGame";
import type { Slices } from "@csarkosh/engine/game/syncJobs";
import { centreOf } from "../../sim/roadside/frame.js";
import { heldWindows } from "../../sim/roadside/lookup.js";
import { HOME_KEY, windowsOf, stopNumber, type StopWindow } from "../../sim/roadside/windows.js";
import { trailheadComplete, trailheadHeld, trailEligible, trailJob, trailWork } from "../../sim/forest/trailhead.js";
import { backX } from "../../sim/forest/trailSearch.js";
import { pathSlices } from "./pathGeometry.js";
import { shelterSlices } from "./shelterGeometry.js";
import { trailKitSlices, type TrailKit } from "./trailKit.js";
import { postWithStakesArrays } from "./trailPostGeometry.js";
import type { RailDraw } from "../town/railParts.js";
import { createStreamedPart, type PartArrays, type PartReach, type StreamedPart } from "../town/streamedPart.js";

/** The pops of the search one slice runs: about a millisecond: the search made 124 pops a millisecond on the laptop it was measured on (`trailParts.test.ts` measures it again and writes the figure to the lab). */
export const TRAIL_POPS = 120;

export const KIND_WARM = 0;
export const KIND_POST = 1;
export const KIND_STRIP = 2;
export const KIND_SHELTER = 3;

/** The reaches, metres. The warm part builds (starts a record's making) within 1,500 m and holds past 1,700. */
export const WARM_FULL: PartReach = { build: 1500, release: 1700, near: 0 };
export const WARM_LOW: PartReach = { build: 1500, release: 1700, near: 0 };
/** The ahead part's reach: it has no place, it is wanted wherever the eye is. */
export const AHEAD_REACH: PartReach = { build: 1e12, release: 2e12, near: 0 };
export const POST_FULL: PartReach = { build: 500, release: 600, near: 1e9 };
export const POST_LOW: PartReach = { build: 300, release: 400, near: 1e9 };
export const STRIP_FULL: PartReach = { build: 260, release: 320, near: 260 };
export const STRIP_LOW: PartReach = { build: 160, release: 220, near: 160 };
export const SHELTER_FULL: PartReach = { build: 700, release: 820, near: 160 };
export const SHELTER_LOW: PartReach = { build: 450, release: 570, near: 110 };

/** One stop's items, made once. `state`: 0 not yet made, 1 made (`items` hold its post, strip chunks and shelter), 2 the stop has no trail. */
export type TrailEntry = {
  readonly window: StopWindow;
  readonly stop: number;
  state: 0 | 1 | 2;
  kit: TrailKit | null;
  items: TrailItem[];
  warm: TrailItem;
  /** Whether the record's making has been done or tried (by the ahead job or the start's making, or found held), so the ahead job does not pick the stop again. */
  recorded: boolean;
};

/** An item of the trail streams. A strip chunk covers the strip's stations `from` to `to`. */
export type TrailItem = {
  readonly key: number;
  readonly seed: number;
  readonly kind: number;
  readonly window: StopWindow;
  readonly stop: number;
  /** Where the item stands, for the distance. */
  readonly x: number;
  readonly z: number;
  readonly from: number;
  readonly to: number;
  readonly entry: TrailEntry;
};

const ENTRIES = new WeakMap<StopWindow, TrailEntry[]>();

const keyOf = (number: number, kind: number, c: number): number => (number * 4 + kind) * 64 + c;

function entryOf(w: StopWindow, i: number): TrailEntry {
  const t = w.table;
  const z = t.z[i] as number;
  const entry: TrailEntry = { window: w, stop: i, state: 0, kit: null, items: [], warm: null as unknown as TrailItem, recorded: false };
  entry.warm = { key: keyOf(stopNumber(w, i), KIND_WARM, 0), seed: w.seed, kind: KIND_WARM, window: w, stop: i, x: centreOf(t, z) + (t.near[i] as number), z, from: 0, to: 0, entry };
  return entry;
}

/** The window's entries (one for each eligible stop), made on the first ask. */
export function trailEntriesOf(w: StopWindow): readonly TrailEntry[] {
  const kept = ENTRIES.get(w);
  if (kept !== undefined) return kept;
  const t = w.table;
  const list: TrailEntry[] = [];
  for (let i = 0; i < t.n; i++) {
    if (!trailEligible(t, i) || !Number.isFinite(backX(t, i))) continue;
    list.push(entryOf(w, i));
  }
  ENTRIES.set(w, list);
  return list;
}

/** Whether the window is held by this thread still. */
export function windowHeld(w: StopWindow): boolean {
  const list = windowsOf(w.seed);
  for (let k = 0; k < list.length; k++) if (list[k] === w) return true;
  return false;
}

/** The distance from (x, z) to the item, infinite where its window has been let go. */
export function distanceToTrailItem(item: TrailItem, x: number, z: number): number {
  if (!windowHeld(item.window)) return Infinity;
  const dx = x - item.x;
  const dz = z - item.z;
  return Math.sqrt(dx * dx + dz * dz);
}

function clear(out: unknown[]): void {
  while (out.length > 0) out.pop();
}

/**
 * The items of `kind` within `reach` of (x, z), from the windows this thread holds, written into `out` in a fixed order (windows as held, stops in table order, a stop's items in the order made). Makes nothing but a window's entries on the first ask of the window.
 * Of the warm kind, only the stops whose records are not yet made. Allocates nothing once the entries are made.
 */
export function trailItemsNear(seed: number, kind: number, x: number, z: number, reach: number, out: TrailItem[]): void {
  clear(out);
  const list = heldWindows(seed);
  const r2 = reach * reach;
  for (let wi = 0; wi < list.length; wi++) {
    const entries = trailEntriesOf(list[wi] as StopWindow);
    for (let e = 0; e < entries.length; e++) {
      const entry = entries[e] as TrailEntry;
      if (kind === KIND_WARM) {
        if (entry.state !== 0) continue;
        const dx = x - entry.warm.x;
        const dz = z - entry.warm.z;
        if (dx * dx + dz * dz <= r2) out.push(entry.warm);
        continue;
      }
      if (entry.state !== 1) continue;
      for (let q = 0; q < entry.items.length; q++) {
        const it = entry.items[q] as TrailItem;
        if (it.kind !== kind) continue;
        const dx = x - it.x;
        const dz = z - it.z;
        if (dx * dx + dz * dz <= r2) out.push(it);
      }
    }
  }
}

/** The items a made kit gives, in the order post, strip chunks, shelter. */
function itemsOf(entry: TrailEntry, kit: TrailKit): TrailItem[] {
  const w = entry.window;
  const rec = kit.rec;
  const base = { seed: w.seed, window: w, stop: entry.stop, entry };
  const out: TrailItem[] = [];
  out.push({ ...base, key: keyOf(rec.number, KIND_POST, 0), kind: KIND_POST, x: rec.postX, z: rec.postZ, from: 0, to: 0 });
  const strip = kit.strip;
  if (strip !== null) {
    for (let c = 0; c + 1 < kit.chunks.length; c++) {
      const from = kit.chunks[c] as number;
      const to = kit.chunks[c + 1] as number;
      const mid = (from + to) >> 1;
      out.push({ ...base, key: keyOf(rec.number, KIND_STRIP, c), kind: KIND_STRIP, x: strip.xs[mid] as number, z: strip.zs[mid] as number, from, to });
    }
  }
  out.push({ ...base, key: keyOf(rec.number, KIND_SHELTER, 0), kind: KIND_SHELTER, x: rec.x, z: rec.z, from: 0, to: 0 });
  return out;
}

/** The warm item's build: the record's search in slices, its finishing, its kit; draws nothing. */
export function* trailWarm(it: TrailItem): Slices<PartArrays> {
  const entry = it.entry;
  const w = entry.window;
  if (entry.state !== 0 || !windowHeld(w)) return {};
  let rec = trailheadHeld(w, entry.stop);
  if (rec === undefined) {
    const job = trailJob(w, entry.stop);
    if (job === null) {
      entry.state = 2;
      return {};
    }
    while (!trailWork(job, TRAIL_POPS)) {
      yield;
      if (!windowHeld(w)) return {};
    }
    yield;
    rec = trailheadComplete(job);
  }
  if (rec === null) {
    entry.state = 2;
    return {};
  }
  yield;
  const kit = yield* trailKitSlices(rec, w);
  if (!windowHeld(w)) return {};
  entry.kit = kit;
  entry.items = itemsOf(entry, kit);
  entry.state = 1;
  return {};
}

/** The reach of the start's making: the home window's records of stops this near the eye at the part's creation are made then, behind the loading screen, metres. */
export const START_REACH = 4000;
const NO_BUDGET = 1 << 30;

/** The one item of the ahead part: the making of every held window's records, one stop at a time, nearest the eye first. */
export type AheadItem = { readonly seed: number; done: boolean };

/** Whether the entry's record is yet to be made (not held, not tried). Allocates nothing. */
function pending(e: TrailEntry): boolean {
  return !e.recorded && trailheadHeld(e.window, e.stop) === undefined;
}

/** The entry of the held windows, of those whose record is not made, nearest (x, z); null where there is none. Allocates nothing. */
export function nextRecord(seed: number, x: number, z: number): TrailEntry | null {
  const list = heldWindows(seed);
  let best: TrailEntry | null = null;
  let bestD = Infinity;
  for (let wi = 0; wi < list.length; wi++) {
    const entries = trailEntriesOf(list[wi] as StopWindow);
    for (let k = 0; k < entries.length; k++) {
      const e = entries[k] as TrailEntry;
      if (!pending(e)) continue;
      const dx = x - e.warm.x;
      const dz = z - e.warm.z;
      const d = dx * dx + dz * dz;
      if (d < bestD) {
        bestD = d;
        best = e;
      }
    }
  }
  return best;
}

/**
 * Makes every record of every held window that is not yet made, one stop at a time, nearest the eye (`pose`, read afresh for each stop) first, the search in slices of `TRAIL_POPS` pops with a yield between, as `trailWarm` makes one. A window let go
 * meanwhile is left; a window held later is met on the next stop's choice. So that the main thread's terrain samples (the feature mask reads `trailNear`) never meet a record not made, and `trailheadOf` never searches for one.
 */
export function* trailAhead(seed: number, pose: { readonly x: number; readonly z: number }): Slices<PartArrays> {
  for (;;) {
    const e = nextRecord(seed, pose.x, pose.z);
    if (e === null) return {};
    const w = e.window;
    const job = trailJob(w, e.stop);
    if (job === null) {
      e.recorded = true;
      continue;
    }
    let held = true;
    while (!trailWork(job, TRAIL_POPS)) {
      yield;
      if (!windowHeld(w)) {
        held = false;
        break;
      }
    }
    if (!held) {
      e.recorded = true;
      continue;
    }
    yield;
    if (!windowHeld(w)) {
      e.recorded = true;
      continue;
    }
    const rec = trailheadComplete(job);
    e.recorded = true;
    if (rec === null) e.state = 2;
    yield;
  }
}

/**
 * Behind the loading screen: the home window's records of the stops within `START_REACH` of (x, z), made at once (this is loading time; the part is made before the world is shown). Made as the slices make them (a job to its end and `trailheadComplete`), so
 * `trailSyncMakes` does not count them. The rest are the ahead job's.
 */
export function makeStartRecords(seed: number, x: number, z: number): void {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return;
  const list = heldWindows(seed);
  for (let wi = 0; wi < list.length; wi++) {
    const w = list[wi] as StopWindow;
    if (w.key !== HOME_KEY) continue;
    const entries = trailEntriesOf(w);
    for (let k = 0; k < entries.length; k++) {
      const e = entries[k] as TrailEntry;
      const dx = x - e.warm.x;
      const dz = z - e.warm.z;
      if (dx * dx + dz * dz > START_REACH * START_REACH || !pending(e)) continue;
      const job = trailJob(w, e.stop);
      e.recorded = true;
      if (job === null) continue;
      trailWork(job, NO_BUDGET);
      if (trailheadComplete(job) === null) e.state = 2;
    }
  }
}

const NO_POSE: { readonly x: number; readonly z: number } = { x: 0, z: 0 };

/** The trail parts as one: the ahead part first (it makes every record), then the warm part (the kit, near) that makes what the others name. */
export function createTrailParts(host: RenderHost, draw: RailDraw, seed: number, low: boolean): StreamedPart {
  // A test's stand-in host may have no pose (other parts' tests build the whole stream on a bare host): the eye is then the origin.
  const eye = (): { readonly x: number; readonly z: number } => (host as { pose?: { readonly x: number; readonly z: number } }).pose ?? NO_POSE;
  makeStartRecords(seed, eye().x, eye().z);
  let aheadItem: AheadItem | null = null;
  const aheadNear: AheadItem[] = [];
  const ahead = createStreamedPart<AheadItem>(host, draw, {
    name: "forest_trail_ahead",
    items: [],
    // Named while a held window has a record to make: one item for each run of the job (made once a run, not a frame), at no distance; let go (infinitely far) when its run has ended, and named anew if more work stands by then.
    near: () => {
      aheadNear.length = 0;
      if (nextRecord(seed, eye().x, eye().z) !== null) {
        if (aheadItem === null || aheadItem.done) aheadItem = { seed, done: false };
        aheadNear.push(aheadItem);
      }
      return aheadNear;
    },
    distance: (item) => (item.done ? Infinity : 0),
    *build(item) {
      const made = yield* trailAhead(seed, eye());
      item.done = true;
      return made;
    },
    full: AHEAD_REACH,
    low: AHEAD_REACH,
  }, low);
  const warmNear: TrailItem[] = [];
  const warm = createStreamedPart<TrailItem>(host, draw, {
    name: "forest_trail_warm",
    items: [],
    near: (x, z, reach) => {
      trailItemsNear(seed, KIND_WARM, x, z, reach, warmNear);
      return warmNear;
    },
    distance: distanceToTrailItem,
    *build(it) {
      return yield* trailWarm(it);
    },
    full: WARM_FULL,
    low: WARM_LOW,
  }, low);
  const postNear: TrailItem[] = [];
  const posts = createStreamedPart<TrailItem>(host, draw, {
    name: "forest_trail_post",
    items: [],
    near: (x, z, reach) => {
      trailItemsNear(seed, KIND_POST, x, z, reach, postNear);
      return postNear;
    },
    distance: distanceToTrailItem,
    *build(it) {
      const kit = it.entry.kit as TrailKit;
      return postWithStakesArrays(kit.post, kit.stakes);
    },
    full: POST_FULL,
    low: POST_LOW,
  }, low);
  const stripNear: TrailItem[] = [];
  const strips = createStreamedPart<TrailItem>(host, draw, {
    name: "forest_trail_strip",
    items: [],
    near: (x, z, reach) => {
      trailItemsNear(seed, KIND_STRIP, x, z, reach, stripNear);
      return stripNear;
    },
    distance: distanceToTrailItem,
    *build(it) {
      const kit = it.entry.kit as TrailKit;
      return yield* pathSlices(it.seed, kit.strip as NonNullable<TrailKit["strip"]>, it.from, it.to, kit.markFrom, low ? 2 : 1);
    },
    full: STRIP_FULL,
    low: STRIP_LOW,
  }, low);
  const shelterNear: TrailItem[] = [];
  const shelters = createStreamedPart<TrailItem>(host, draw, {
    name: "forest_trail",
    items: [],
    near: (x, z, reach) => {
      trailItemsNear(seed, KIND_SHELTER, x, z, reach, shelterNear);
      return shelterNear;
    },
    distance: distanceToTrailItem,
    *build(it, lod) {
      return yield* shelterSlices((it.entry.kit as TrailKit).plan, lod);
    },
    full: SHELTER_FULL,
    low: SHELTER_LOW,
  }, low);
  return {
    seen(planes) {
      ahead.seen(planes);
      warm.seen(planes);
      posts.seen(planes);
      strips.seen(planes);
      shelters.seen(planes);
    },
    hold(places) {
      for (const part of [ahead, warm, posts, strips, shelters]) part.hold(places);
    },
    holding: () => ahead.holding() + warm.holding() + posts.holding() + strips.holding() + shelters.holding(),
    stats() {
      const parts = [ahead.stats(), warm.stats(), posts.stats(), strips.stats(), shelters.stats()];
      const sum = { items: 0, meshes: 0, vertices: 0, triangles: 0, bytes: 0, pending: 0, byLod: [0, 0] as [number, number] };
      for (const s of parts) {
        sum.items += s.items;
        sum.meshes += s.meshes;
        sum.vertices += s.vertices;
        sum.triangles += s.triangles;
        sum.bytes += s.bytes;
        sum.pending += s.pending;
        sum.byLod[0] += s.byLod[0];
        sum.byLod[1] += s.byLod[1];
      }
      return sum;
    },
    dispose() {
      ahead.dispose();
      warm.dispose();
      posts.dispose();
      strips.dispose();
      shelters.dispose();
    },
  };
}
