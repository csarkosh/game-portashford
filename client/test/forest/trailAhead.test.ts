/**
 * The records made ahead (stage 14a): every eligible stop of every held window gets its record through the ahead queue (`trailAhead`, the generator the ahead part runs, driven here to its end), so that no ask of `trailNear` (the mask's, inside a terrain sample on the
 * main thread) ever reaches `trailheadOf`'s search: `trailSyncMakes` stays where it was. A window let go and held again is warmed again. The start's making (`makeStartRecords`) makes the home window's near records at once and is not counted as a fallback.
 * The no-site cut of the search (`trailWork` judges the lattice for any site before it searches) changes no record: the pinned digest in `trailhead.test.ts` holds, and the saving is written to the lab by `trailNoSite.test.ts`.
 */
import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { START_REACH, makeStartRecords, nextRecord, trailAhead, trailEntriesOf, windowHeld } from "../../src/game/forest/trailParts.js";
import { heldWindows } from "../../src/sim/roadside/lookup.js";
import { installStops } from "../../src/sim/roadside/prepare.js";
import { StopWindow, addWindow, dropWindow } from "../../src/sim/roadside/windows.js";
import { type Trailhead, trailNear, trailSyncMakes, trailheadHeld, trailheadOf, trailheadsForget } from "../../src/sim/forest/trailhead.js";
import { walked } from "../roadside/worlds.js";
import { TRAIL_SEEDS } from "./trails.js";

/** Forgets every record, and the entries' note that theirs were made (the entries are kept with their windows). */
function forget(seed: number): void {
  trailheadsForget();
  for (const w of heldWindows(seed)) for (const e of trailEntriesOf(w)) e.recorded = false;
}

/** Runs the queue to its end, counting its yields. */
function drive(seed: number, x: number, z: number): number {
  const g = trailAhead(seed, { x, z });
  let slices = 0;
  for (;;) {
    const r = g.next();
    if (r.done === true) return slices;
    slices++;
  }
}

describe("the records made ahead", () => {
  it("makes every eligible stop's record through the queue; then no ask of the mask's reaches a search (the counter stays put)", () => {
    for (const seed of TRAIL_SEEDS) {
      installStops(seed, walked(seed).table);
      forget(seed);
      const w = heldWindows(seed)[0]!;
      const entries = trailEntriesOf(w);
      expect(entries.length).toBeGreaterThan(0);
      expect(nextRecord(seed, 0, 0), "every record waits").not.toBeNull();
      for (const e of entries) expect(trailheadHeld(w, e.stop)).toBeUndefined();
      const before = trailSyncMakes();
      expect(drive(seed, 0, 0)).toBeGreaterThan(entries.length);
      expect(nextRecord(seed, 0, 0), "none waits once the queue is done").toBeNull();
      let made = 0;
      for (const e of entries) {
        const r = trailheadHeld(w, e.stop);
        expect(r, `stop ${e.stop} has been made`).not.toBeUndefined();
        if (r === null || r === undefined) continue;
        made++;
        // The mask's own ask: at the site, at every station, and by the post.
        expect(trailNear(seed, r.x, r.z)).toBe(r);
        for (let k = r.exit; k < r.xs.length; k += 3) expect(trailNear(seed, r.xs[k] as number, r.zs[k] as number)).toBe(r);
        trailNear(seed, r.postX, r.postZ);
        expect(trailheadOf(w, r.stop)).toBe(r);
      }
      expect(made).toBeGreaterThan(0);
      expect(trailSyncMakes() - before, `seed ${seed}: searches made inside an ask`).toBe(0);
      // The counter can count: with the records forgotten, the same ask at a site has to search, and is counted.
      const first = entries.map((e) => trailheadHeld(w, e.stop)).find((r) => r !== null && r !== undefined) as Trailhead;
      forget(seed);
      const again = trailSyncMakes();
      expect(trailNear(seed, first.x, first.z)).not.toBeNull();
      expect(trailSyncMakes() - again).toBeGreaterThanOrEqual(1);
    }
  }, 300_000);

  it("is the nearest first, and a window let go and held again is warmed again", () => {
    const seed = TRAIL_SEEDS[1]!;
    installStops(seed, walked(seed).table);
    forget(seed);
    const home = heldWindows(seed)[0]!;
    const list = trailEntriesOf(home);
    const far = list[list.length - 1]!;
    // The eye at the last stop: it is the one chosen first.
    expect(nextRecord(seed, far.warm.x, far.warm.z)).toBe(far);
    const lattice = new Uint8Array(home.table.n);
    for (let k = 0; k < lattice.length; k++) lattice[k] = k;
    const make = (): StopWindow => new StopWindow(seed, 72, home.table, 2000, { zLo: home.zLo, zHi: home.zHi, lattice });
    const a = make();
    expect(addWindow(a)).toBe(true);
    // Seen the first time: its stops wait with the home's, and are made (the sync counter does not move).
    const before = trailSyncMakes();
    drive(seed, 0, 0);
    for (const e of trailEntriesOf(a)) expect(trailheadHeld(a, e.stop)).not.toBeUndefined();
    expect(nextRecord(seed, 0, 0)).toBeNull();
    expect(dropWindow(seed, 72)).toBe(true);
    expect(windowHeld(a)).toBe(false);
    // Held again, a new object: it waits again and is warmed again.
    const b = make();
    expect(addWindow(b)).toBe(true);
    const next = nextRecord(seed, 0, 0);
    expect(next, "a window held again waits again").not.toBeNull();
    expect(next!.window).toBe(b);
    drive(seed, 0, 0);
    for (const e of trailEntriesOf(b)) expect(trailheadHeld(b, e.stop)).not.toBeUndefined();
    expect(nextRecord(seed, 0, 0)).toBeNull();
    expect(trailSyncMakes() - before).toBe(0);
    expect(dropWindow(seed, 72)).toBe(true);
  }, 300_000);

  it("makes at once, at the start, the home window's records within 4,000 m of the eye, and no others, and not as a fallback", () => {
    const seed = TRAIL_SEEDS[2]!;
    installStops(seed, walked(seed).table);
    forget(seed);
    const w = heldWindows(seed)[0]!;
    const entries = trailEntriesOf(w);
    const eye = entries[0]!.warm;
    const before = trailSyncMakes();
    makeStartRecords(seed, eye.x, eye.z);
    expect(trailSyncMakes() - before).toBe(0);
    let near = 0;
    for (const e of entries) {
      const d = Math.sqrt((e.warm.x - eye.x) ** 2 + (e.warm.z - eye.z) ** 2);
      const made = trailheadHeld(w, e.stop) !== undefined;
      if (d <= START_REACH) {
        near++;
        expect(made, `stop ${e.stop} at ${d.toFixed(0)} m`).toBe(true);
      } else expect(made, `stop ${e.stop} at ${d.toFixed(0)} m`).toBe(false);
    }
    expect(near).toBeGreaterThan(0);
    // A non-finite eye makes nothing.
    forget(seed);
    makeStartRecords(seed, NaN, 0);
    for (const e of entries) expect(trailheadHeld(w, e.stop)).toBeUndefined();
  }, 300_000);
});
