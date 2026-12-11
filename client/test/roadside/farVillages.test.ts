/**
 * The far channel's `villages` op (`farVillages.ts`): what a world's worker answers for a window is the rows `rowOf` makes of the villages made in a second copy of the modules (a page's), in the played world and in two others; the
 * window the walk held is let go (the worker's holder defers it while a request in hand reads it); a window with no village answers an empty list; a village that cannot be made now answers `later`.
 */
import "../../src/terrain.js";
import { describe, expect, it, vi } from "vitest";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import { createFarHolder } from "../../src/farWorker.js";
import { valleysOfWindow } from "../../src/farVillages.js";
import { rowFrom, type VillageRow } from "../../src/game/map/villageRow.js";

const SEED = 20261121;

/** A row as text, NaN included, so that two are compared whole. */
const text = (rows: readonly VillageRow[]): string => JSON.stringify(rows, (_k, v) => (typeof v === "number" && Number.isNaN(v) ? "NaN" : v));

/** A second copy of the modules, with its own registries: a page's, which makes the villages and their rows by itself. */
async function page() {
  vi.resetModules();
  await import("../../src/terrain.js");
  const walk = await import("../../src/sim/roadside/farWalk.js");
  const lookup = await import("../../src/sim/roadside/lookup.js");
  const villages = await import("../../src/sim/villages/lookup.js");
  const record = await import("../../src/sim/villages/record.js");
  const far = await import("../../src/farVillages.js");
  const row = await import("../../src/game/map/villageRow.js");
  return { walk, lookup, villages, record, far, row };
}

/** The rows of a window made the long way in the second copy: the stops held, every village asked for by itself. */
async function pageRows(seed: number, windows: readonly number[]): Promise<Map<number, VillageRow[]>> {
  const p = await page();
  p.lookup.stopsFor(seed);
  const out = new Map<number, VillageRow[]>();
  for (const w of windows) {
    p.walk.holdFarWindow(seed, w);
    p.lookup.stopsFor(seed);
    const rows: VillageRow[] = [];
    const hw = p.villages.highwayVillageOf(seed, w);
    if (hw !== null) rows.push(p.row.rowOf(hw));
    for (const k of p.far.valleysOfWindow(seed, w)) {
      if (!p.record.wantsVillage(seed, k)) continue;
      const v = p.villages.villageOf(seed, k);
      if (v !== null) rows.push(p.row.rowOf(v));
    }
    out.set(w, rows);
  }
  return out;
}

describe("the villages of a far window", () => {
  const WINDOWS: Record<number, readonly number[]> = { [SEED]: [-3, -2, -1, 0, 1, 2], 1: [-1, 0, 1, 2], 7: [-1, 0, 1, 2] };

  for (const seed of [SEED, 1, 7]) {
    it(`seed ${seed}: the rows a worker answers are the rows the page makes of the villages it makes itself`, async () => {
      const theirs = await pageRows(seed, WINDOWS[seed] as readonly number[]);
      // This copy is the worker's.
      vi.resetModules();
      const far = await import("../../src/farVillages.js");
      await import("../../src/terrain.js");
      let villages = 0;
      for (const w of WINDOWS[seed] as readonly number[]) {
        const answer = far.villagesOfWindow(seed, w);
        expect(answer.rows, `window ${w}`).not.toBeNull();
        const rows = answer.rows as readonly VillageRow[];
        expect(text(rows), `window ${w}`).toBe(text(theirs.get(w) as VillageRow[]));
        // A row crosses the channel and the storage as it is: structured clone, and text.
        for (const r of rows) {
          expect(text([rowFrom(structuredClone(r)) as VillageRow])).toBe(text([r]));
          expect(text([rowFrom(JSON.parse(JSON.stringify(r)) as unknown) as VillageRow])).toBe(text([r]));
        }
        villages += rows.length;
      }
      expect(villages).toBeGreaterThan(0);
    }, timeLimit(120_000));
  }

  it("knows the played world's villages: Parker Meadows and Cooper Valley on the highway, Elkhorn Ford up its valley", async () => {
    vi.resetModules();
    await import("../../src/terrain.js");
    const far = await import("../../src/farVillages.js");
    const all: VillageRow[] = [];
    for (const w of [-1, 0, 1]) all.push(...((far.villagesOfWindow(SEED, w).rows as readonly VillageRow[] | null) ?? []));
    const by = (n: string): VillageRow => all.find((r) => r.name.toLowerCase() === n.toLowerCase()) as VillageRow;
    const parker = by("Parker Meadows");
    const cooper = by("Cooper Valley");
    const elk = by("Elkhorn Ford");
    expect([parker, cooper, elk].every((r) => r !== undefined), all.map((r) => r.name).join(", ")).toBe(true);
    // Highway villages, each in its own window (the world's first ones either side of the town); a highway village is 150 to 200 m long.
    expect(parker.site).toBe(1);
    expect(Math.floor(parker.z / 8192)).toBe(-1);
    expect(parker.zB - parker.zA).toBeGreaterThan(100);
    expect(parker.zB - parker.zA).toBeLessThan(260);
    expect(cooper.site).toBe(1);
    expect(Math.floor(cooper.z / 8192)).toBe(0);
    expect(cooper.zB - cooper.zA).toBeLessThan(260);
    // A valley village, up the road of valley 1, with its junction on the highway.
    expect(elk.site).toBe(0);
    expect(elk.k).toBe(1);
    expect(Math.abs(elk.x - 6067)).toBeLessThan(400);
    expect(Math.abs(elk.z - 9724)).toBeLessThan(400);
    expect(Number.isFinite(elk.jx)).toBe(true);
  }, timeLimit(120_000));

  it("answers an empty list for a window with no village (a lookup that kept its answer of none), and `later` for one that did not keep it", async () => {
    // The played world has a village in every highway window, so the answer of none is the lookup's, put in its place for the test.
    for (const kept of [true, false]) {
      vi.resetModules();
      vi.doMock("../../src/sim/villages/lookup.js", async (original) => ({ ...(await original<object>()), highwayVillageOf: () => null, highwayHeld: () => kept, villageOf: () => null, villageHeld: () => kept }));
      await import("../../src/terrain.js");
      const far = await import("../../src/farVillages.js");
      const hold = await import("../../src/sim/roadside/farHold.js");
      const a = far.villagesOfWindow(SEED, 4);
      if (kept) expect(a.rows).toEqual([]);
      else expect(a.rows, "a null the lookup did not keep is not now, not none").toBeNull();
      // Either way the window the walk held is let go by the worker, and is not held after.
      expect(a.held).toBe(true);
      hold.dropFar(SEED, 4);
      vi.doUnmock("../../src/sim/villages/lookup.js");
    }
  }, timeLimit(120_000));

  it("holds the window for the walk, says so, and leaves a window held before as it was", async () => {
    vi.resetModules();
    await import("../../src/terrain.js");
    const far = await import("../../src/farVillages.js");
    const walk = await import("../../src/sim/roadside/farWalk.js");
    const hold = await import("../../src/sim/roadside/farHold.js");
    expect(walk.farHeld(SEED, 4)).toBe(false);
    const first = far.villagesOfWindow(SEED, 4);
    expect(first.held).toBe(true);
    expect(walk.farHeld(SEED, 4), "held by the walk").toBe(true);
    // The worker lets it go through its holder; a second ask finds it held by no one and holds it again.
    hold.dropFar(SEED, 4);
    expect(walk.farHeld(SEED, 4)).toBe(false);
    walk.holdFarWindow(SEED, 5);
    const kept = far.villagesOfWindow(SEED, 5);
    expect(kept.held, "held before: not the op's to drop").toBe(false);
    expect(walk.farHeld(SEED, 5)).toBe(true);
  }, timeLimit(120_000));

  it("lets the window go through the worker's holder, but not while a request in hand reads it", () => {
    const dropped: [number, number][] = [];
    const holder = createFarHolder(() => undefined, (seed, w) => void dropped.push([seed, w]));
    // A request in hand reads window 2 (z from 16384 to 24576).
    holder.request("rings", SEED, { lo: 17000, hi: 18000 });
    holder.drop(SEED, 2);
    expect(dropped).toEqual([]);
    expect(holder.held()).toBe(1);
    // Another request, elsewhere, takes the need away: the drop goes.
    holder.request("rings", SEED, { lo: 0, hi: 1000 });
    expect(dropped).toEqual([[SEED, 2]]);
    // With no request reading it, a drop is at once.
    holder.drop(SEED, 5);
    expect(dropped).toEqual([[SEED, 2], [SEED, 5]]);
  });

  it("answers `later` while a village is being made, and asks again to the answer after", async () => {
    vi.resetModules();
    await import("../../src/terrain.js");
    const far = await import("../../src/farVillages.js");
    const guard = await import("../../src/sim/villages/guard.js");
    guard.villageEnter();
    try {
      expect(far.villagesOfWindow(SEED, 1).rows).toBeNull();
    } finally {
      guard.villageLeave();
    }
    expect(far.villagesOfWindow(SEED, 1).rows).not.toBeNull();
  }, timeLimit(120_000));

  it("finds each valley of a window by its own mouth, once", () => {
    const seen = new Set<number>();
    for (let w = -6; w <= 6; w++) for (const k of valleysOfWindow(SEED, w)) {
      expect(seen.has(k), `valley ${k}`).toBe(false);
      seen.add(k);
    }
    expect(seen.size).toBeGreaterThan(5);
    expect(seen.has(0)).toBe(false);
  });
});
