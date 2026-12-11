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
export type WindowVillages = { readonly rows: readonly VillageRow[] | null; readonly held: boolean };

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
 * Window `w`'s villages as rows, or null rows (`later`) where one could not be made now. `held` says whether this call held the window's table (and so should let it go: `dropFar` through the worker's holder). Makes the home stops where the window
 * needs them and this thread has none.
 */
export function villagesOfWindow(seed: number, w: number): WindowVillages {
  if (villageMaking()) return { rows: null, held: false };
  const wasHeld = farIsEmpty(w) || farHeld(seed, w);
  let held = false;
  if (!wasHeld) {
    holdFarWindow(seed, w);
    held = true;
  }
  if ((farIsEmpty(w - 1) || farIsEmpty(w) || farIsEmpty(w + 1)) && homeWindow(seed) === null) stopsFor(seed);
  const rows: VillageRow[] = [];
  for (let attempt = 0; attempt < 2; attempt++) {
    rows.length = 0;
    let again = false;
    const hw = highwayVillageOf(seed, w);
    if (hw !== null) rows.push(rowOf(hw));
    else if (!highwayHeld(seed, w)) again = true;
    for (const k of valleysOfWindow(seed, w)) {
      if (!wantsVillage(seed, k)) continue;
      const v = villageOf(seed, k);
      if (v !== null) rows.push(rowOf(v));
      else if (!villageHeld(seed, k)) again = true;
    }
    if (!again) return { rows: rows.slice(), held };
  }
  return { rows: null, held };
}
