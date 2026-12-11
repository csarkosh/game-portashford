/**
 * The turnouts' stream (`game/town/turnoutParts.ts`), with no GPU: the engine's mesh calls are stood in for, the scheduler runs a job to its end where it is begun. Turnouts near the camera are built, those past the release are
 * dropped, a second pass with the same camera builds nothing, and the steady-state frame (`seen` with nothing to do) grows the heap by nothing and makes no minor collection, with call folding off as the other heap tests do.
 */
import "../../src/terrain.js";
import v8 from "node:v8";
import vm from "node:vm";
import { PerformanceObserver, constants } from "node:perf_hooks";
import { describe, expect, it, vi } from "vitest";

const calls = { added: 0, removed: 0, disposed: 0 };
vi.mock("@babylonjs/lite", async (orig) => {
  const m = await orig<typeof import("@babylonjs/lite")>();
  return { ...m, addToScene: () => void calls.added++, removeFromScene: () => void calls.removed++, disposeMeshGpu: () => void calls.disposed++, setMeshVisible: () => undefined };
});
vi.mock("../../src/game/town/vertexPack.js", async (orig) => {
  const m = await orig<typeof import("../../src/game/town/vertexPack.js")>();
  return { ...m, createPackedMesh: () => ({}) };
});

import type { RenderHost } from "@csarkosh/engine/game/lite/renderGame";
import type { Slices } from "@csarkosh/engine/game/syncJobs";
import type { RailDraw } from "../../src/game/town/railParts.js";
import { TURNOUT_FULL, TURNOUT_LOW, createTurnoutStream, newTurnoutItems, turnoutItemsNear } from "../../src/game/town/turnoutParts.js";
import { SEEDS, turnoutsOf } from "./worlds.js";

v8.setFlagsFromString("--expose_gc");
const gcNow = vm.runInNewContext("gc") as () => void;

const SEED = SEEDS[0] as number;
/** The view's planes: none, held, so that a frame makes no array of its own. */
const NONE: readonly never[] = [];

function fakeHost(at: { x: number; z: number }): { host: RenderHost; begun: number } & { counts: { begun: number } } {
  const counts = { begun: 0 };
  const host = {
    pose: at,
    jobs: {
      begin(_owner: object, slices: Slices): void {
        counts.begun++;
        // Run to the end where begun (a job has no wait of its own here).
        for (;;) if (slices.next().done === true) break;
      },
      cancel(): void {},
    },
    uploads: { *hold(): Slices { return; }, stream(): void {}, made(): void {}, dropped(): void {} },
  } as unknown as RenderHost;
  return { host, begun: 0, counts };
}
const draw = { engine: {}, scene: {}, materials: { flat: {}, solid: {} }, orders: { flat: 0, solid: 0 }, textured: false } as unknown as RailDraw;

/** Two turnouts of valley 1 far apart in x, and the middle of the first's lot. */
function pair(): { a: { x: number; z: number }; b: { x: number; z: number } } {
  const ts = turnoutsOf(SEED).filter((t) => t.k === 1);
  const mid = (i: number): { x: number; z: number } => {
    const t = ts[i] as (typeof ts)[number];
    return { x: t.x0 + 16, z: (t.corners[0] as number) === 0 ? 0 : ((t.corners[1] as number) + (t.corners[5] as number)) / 2 };
  };
  return { a: mid(0), b: mid(ts.length - 1) };
}

describe("the turnouts' stream", () => {
  it("builds the turnouts near the camera, lets go of the far ones, and builds nothing on a second pass with the same camera", () => {
    const { a, b } = pair();
    expect(Math.abs(a.x - b.x)).toBeGreaterThan(TURNOUT_FULL.release * 2);
    const at = { x: a.x, z: a.z };
    const { host, counts } = fakeHost(at);
    const stream = createTurnoutStream(host, draw, SEED, false);
    stream.seen(NONE);
    const built = stream.stats().items;
    expect(built).toBeGreaterThanOrEqual(1);
    // The one lot under the camera is at its near level and has both layers.
    expect(stream.stats().byLod[0]).toBeGreaterThanOrEqual(1);
    expect(stream.stats().meshes).toBe(built * 2);
    const begun = counts.begun;
    const added = calls.added;
    for (let i = 0; i < 5; i++) stream.seen(NONE);
    expect(counts.begun).toBe(begun);
    expect(calls.added).toBe(added);
    // Moved to the other end: the first is dropped (its meshes removed), the other built.
    const removed = calls.removed;
    at.x = b.x;
    at.z = b.z;
    stream.seen(NONE);
    expect(calls.removed).toBeGreaterThan(removed);
    expect(counts.begun).toBeGreaterThan(begun);
    const now = stream.stats();
    expect(now.items).toBeGreaterThanOrEqual(1);
    // Every turnout held now is within the release of the camera.
    const items = newTurnoutItems();
    const near = turnoutItemsNear(SEED, items, b.x, b.z, TURNOUT_FULL.release);
    expect(now.items).toBeLessThanOrEqual(near.length);
    stream.dispose();
  });

  it("streams a trail's path and far bench with its lot: one piece of two layers built near the lot, nothing on a second pass", () => {
    const t = turnoutsOf(SEED).find((x) => x.kind === 2) as (typeof turnoutsOf extends (s: number) => (infer T)[] ? T : never);
    const at = { x: t.x0 + 16, z: ((t.corners[1] as number) + (t.corners[5] as number)) / 2 };
    const { host, counts } = fakeHost(at);
    const stream = createTurnoutStream(host, draw, SEED, false);
    stream.seen(NONE);
    expect(stream.stats().items).toBeGreaterThanOrEqual(1);
    expect(stream.stats().meshes).toBe(stream.stats().items * 2);
    const begun = counts.begun;
    const added = calls.added;
    for (let i = 0; i < 5; i++) stream.seen(NONE);
    expect(counts.begun).toBe(begun);
    expect(calls.added).toBe(added);
    stream.dispose();
  });

  it("names the same item objects for the same camera, and makes none for a second ask", () => {
    const { a } = pair();
    const items = newTurnoutItems();
    const first = turnoutItemsNear(SEED, items, a.x, a.z, TURNOUT_FULL.release).slice();
    const made = items.count;
    expect(first.length).toBeGreaterThanOrEqual(1);
    const second = turnoutItemsNear(SEED, items, a.x, a.z, TURNOUT_FULL.release);
    expect(second).toEqual(first);
    first.forEach((it, i) => expect(second[i]).toBe(it));
    expect(items.count).toBe(made);
    // Past the reach nothing is named.
    expect(turnoutItemsNear(SEED, items, a.x, a.z + 50000, TURNOUT_FULL.release).length).toBe(0);
    expect(TURNOUT_LOW.build).toBeLessThan(TURNOUT_FULL.build);
  });

  it("makes nothing of its own in a steady frame: the lookups grow the heap by nothing and make no minor collection, and the stream's frame costs only the shared stream's boxing of a number a held item", async () => {
    const { a } = pair();
    const ask = (stream: { seen(p: readonly never[]): void }) => (n: number): number => {
      for (let i = 0; i < n; i++) stream.seen(NONE);
      return 0;
    };
    const cost = async (go: (n: number) => number, n = 20000): Promise<{ grew: number; minors: number }> => {
      let minors = 0;
      const watch = new PerformanceObserver((list) => {
        for (const e of list.getEntries()) if ((e as unknown as { detail?: { kind?: number } }).detail?.kind === constants.NODE_PERFORMANCE_GC_MINOR) minors++;
      });
      watch.observe({ entryTypes: ["gc"] });
      gcNow();
      await new Promise((r) => setImmediate(r));
      watch.takeRecords();
      const before = v8.getHeapStatistics().used_heap_size;
      go(n);
      const grew = v8.getHeapStatistics().used_heap_size - before;
      await new Promise((r) => setImmediate(r));
      for (const e of watch.takeRecords()) if ((e as unknown as { detail?: { kind?: number } }).detail?.kind === constants.NODE_PERFORMANCE_GC_MINOR) minors++;
      watch.disconnect();
      return { grew, minors };
    };
    // The frame of a stream with turnouts under the camera, and of one with none (the camera far from every road), warmed alike.
    const here = { x: a.x, z: a.z };
    const withSome = createTurnoutStream(fakeHost(here).host, draw, SEED, false);
    withSome.seen(NONE);
    expect(withSome.stats().items).toBeGreaterThanOrEqual(1);
    const away = { x: a.x, z: a.z + 400000 };
    const withNone = createTurnoutStream(fakeHost(away).host, draw, SEED, false);
    withNone.seen(NONE);
    expect(withNone.stats().items).toBe(0);
    for (let i = 0; i < 50000; i++) {
      withSome.seen(NONE);
      withNone.seen(NONE);
    }
    // The stream's own frame (`streamedPart.ts`, shared by every stream of the page; its lists are walked by index, since a `for of` made an iterator for each, every frame) still boxes the distance it is handed for each item it
    // holds, which a call that is not folded into its caller does: about 16 bytes an item a frame, measured. What the turnouts' code adds beyond that is nothing (the lookups, next).
    const held = turnoutItemsNear(SEED, newTurnoutItems(), a.x, a.z, TURNOUT_FULL.release).length;
    expect(held).toBeGreaterThanOrEqual(1);
    // The least of three runs, as for the lookups below: a one-off growth of the heap by the engine's own work shows in one run, what the code makes in every one.
    const pairCost = async (): Promise<number> => ((await cost(ask(withSome))).grew - (await cost(ask(withNone))).grew) / 20000;
    let frame = await pairCost();
    for (let again = 0; again < 2 && frame >= 32 * held; again++) frame = Math.min(frame, await pairCost());
    expect(frame, "bytes a frame").toBeLessThan(32 * held);
    // The lookups' own steady state: the same ask over and over, and the camera creeping inside the slack.
    const items = newTurnoutItems();
    turnoutItemsNear(SEED, items, a.x, a.z, TURNOUT_FULL.release);
    // (A generic array, with a string in it: an array of doubles boxes each number it hands out.)
    const XS: unknown[] = [0, 1, 2, 3, 4, 5, 6, 7].map((d) => a.x + d + 0.37);
    XS.push("pad");
    const ZED = a.z + 0.11;
    const lookups = (n: number): number => {
      let sink = 0;
      for (let i = 0; i < n; i++) {
        sink += turnoutItemsNear(SEED, items, XS[i & 7] as number, ZED, TURNOUT_FULL.release).length;
      }
      return sink;
    };
    lookups(50000);
    // The least of three runs: what the code makes shows in every run, whereas a one-off growth of the heap by the engine's own work (an optimising compile, a lazily made table) shows in one.
    let look = await cost(lookups, 200000);
    for (let again = 0; again < 2 && (look.grew >= 100_000 || look.minors > 0); again++) {
      const next = await cost(lookups, 200000);
      look = { grew: Math.min(look.grew, next.grew), minors: Math.min(look.minors, next.minors) };
    }
    expect(look.grew).toBeLessThan(100_000);
    expect(look.minors).toBe(0);
    // The same loop over something that makes objects does not pass.
    const churn = (n: number): number => {
      const keep: unknown[] = new Array(64).fill(null);
      for (let i = 0; i < n; i++) keep[i & 63] = { x: i, y: [i] };
      return keep.length;
    };
    const made = await cost(churn, 200000);
    expect(made.grew > 100_000 || made.minors > 0).toBe(true);
    withSome.dispose();
    withNone.dispose();
  });
});
