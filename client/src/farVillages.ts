/**
 * The villages of a far window, for the map (`game/map/mapVillages.ts`): what a world worker answers to the far channel's `villages` op. The window is the highway's window of `VH_WINDOW` (8,192) m of z, `w = floor(z / 8192)`:
 * its highway village (`highwayVillageOf`) and the village of every valley whose mouth lies in it (`villageOf`, where the valley `wantsVillage`). A village is made as the terrain's hooks make it (and kept by `sim/villages/lookup.ts`, so
 * the walk costs nothing twice); the answer is its row (`rowOf`).
 *
 * A highway village is made from its window's stops' table, which this thread may not hold: the window is held for the walk (and the home window, where it or a neighbour meets the home stretch), and let go again after it unless
 * it was held before (so that nothing the keeper holds is disturbed and nothing is kept for the map alone). `lookup.ts` answers null both for "none" and for "not now" (a village is being made, the site is being read, a table is not
 * held); the two are told apart by whether the lookup kept its answer (`highwayHeld`, `villageHeld`), and a "not now" is asked once more and then answered as `later`.
 */
import { valleyZAt } from "@csarkosh/engine/sim/olympic";
import { VALLEY_SPACING } from "@csarkosh/engine/sim/valleys";
import { VH_WINDOW } from "./sim/town/villageTuning.js";
import { farHeld, holdFarWindow } from "./sim/roadside/farWalk.js";
import { farIsEmpty } from "./sim/roadside/farWalk.js";
import { stopsFor } from "./sim/roadside/lookup.js";
import { homeWindow } from "./sim/roadside/windows.js";
import { villageMaking } from "./sim/villages/guard.js";
import { highwayHeld, highwayVillageOf, villageHeld, villageOf } from "./sim/villages/lookup.js";
import { wantsVillage } from "./sim/villages/record.js";
import { rowOf, type VillageRow } from "./game/map/villageRow.js";

/** The rows (null where a village could not be made now: `later`), and whether the call held the window's table and so should let it go. */
export type WindowVillages = { readonly rows: readonly VillageRow[] | null; readonly held: boolean; /** The answer is `later` because the window needs the home stops' table and this thread has none (and was not told to make it). */ readonly home?: boolean };

/** The valleys whose mouth lies in window `w`, nearest the window's start first. */
export function valleysOfWindow(seed: number, w: number): number[] {
  const lo = w * VH_WINDOW;
  const hi = lo + VH_WINDOW;
  const out: number[] = [];
  for (let k = Math.floor(lo / VALLEY_SPACING) - 1; k <= Math.ceil(hi / VALLEY_SPACING) + 1; k++) {
    if (k === 0) continue;
    const z = valleyZAt(seed, k);
    if (z !== null && z >= lo && z < hi) out.push(k);
  }
  return out;
}

/**
 * Window `w`'s villages as rows, or null rows (`later`) where one could not be made now, in turns: a generator that yields between the window's walk, the highway village and each valley village, so that a worker can run its other work (the engine's requests, the far keeper's `make`)
 * between them (`farWorker.ts`). `held` says whether this call held the window's table (and so should let it go: `dropFar` through the worker's holder). The home stops' table is made only where `build` is set: a thread that lacks it and is not told to make it answers `later` with
 * `home` (the index asks another worker, and tells one to build it after a few such answers).
 */
export function* villagesTurns(seed: number, w: number, build: boolean): Generator<string, WindowVillages, void> {
  if (villageMaking()) return { rows: null, held: false };
  const needsHome = (farIsEmpty(w - 1) || farIsEmpty(w) || farIsEmpty(w + 1)) && homeWindow(seed) === null;
  if (needsHome && !build) return { rows: null, held: false, home: true };
  const wasHeld = farIsEmpty(w) || farHeld(seed, w);
  let held = false;
  // The first turn: the window's walk, and the home stops' table where it is wanted and was asked for.
  if (!wasHeld) {
    holdFarWindow(seed, w);
    held = true;
  }
  if (needsHome) stopsFor(seed);
  // Each turn is named by what it did, so that the page's counters say which one was the slow one (`turnKinds` of the answer).
  yield needsHome ? "walk+home" : "walk";
  const rows: VillageRow[] = [];
  for (let attempt = 0; attempt < 2; attempt++) {
    rows.length = 0;
    let again = false;
    const hw = highwayVillageOf(seed, w);
    if (hw !== null) rows.push(rowOf(hw));
    else if (!highwayHeld(seed, w)) again = true;
    yield attempt === 0 ? "highway" : "highway again";
    for (const k of valleysOfWindow(seed, w)) {
      if (!wantsVillage(seed, k)) continue;
      const v = villageOf(seed, k);
      if (v !== null) rows.push(rowOf(v));
      else if (!villageHeld(seed, k)) again = true;
      yield `valley ${k}`;
    }
    if (!again) return { rows: rows.slice(), held };
  }
  return { rows: null, held };
}

/** The same, made at once (the page's check, a test's): the home stops' table is made where it is wanted. */
export function villagesOfWindow(seed: number, w: number, build = true): WindowVillages {
  const job = villagesTurns(seed, w, build);
  for (;;) {
    const r = job.next();
    if (r.done === true) return r.value;
  }
}
