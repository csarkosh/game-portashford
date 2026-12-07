/**
 * The villages' stream (`game/town/villageParts.ts`), with no GPU: the engine's mesh calls are stood in for and the scheduler runs a job to its end where it is begun. A village's records are asked for by a warm-up job, never by a frame; the buildings
 * near the camera are built (the nearest at the full level, the rest of the village at the low one), those at a distance are the far form, a second pass builds nothing, a camera that leaves lets them go, and the steady frame makes nothing of its own.
 * The vertex counts of ELKHORN FORD at each level are printed.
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
import { FAR_FROM_FULL, FAR_FULL, VILLAGE_FULL, VILLAGE_LOW, createVillageStream, itemsOf } from "../../src/game/town/villageParts.js";
import { forgetWarmed, warmedOf } from "../../src/game/town/villageWarm.js";
import { villageArrays } from "../../src/game/town/villageGeometry.js";
import { BUILDING_STRIDE, B_X, B_Z } from "../../src/sim/villages/record.js";
import { dropVillages, MADE } from "../../src/sim/villages/lookup.js";
import { SEED, elkhorn } from "./drawn.js";

v8.setFlagsFromString("--expose_gc");
const gcNow = vm.runInNewContext("gc") as () => void;
const NONE: readonly never[] = [];

type Host = { host: RenderHost; counts: { begun: number; warm: number; jobNames: string[]; madeInJobs: number } };
function fakeHost(at: { x: number; z: number }): Host {
  const counts = { begun: 0, warm: 0, jobNames: [] as string[], madeInJobs: 0 };
  const host = {
    pose: at,
    jobs: {
      begin(_owner: object, slices: Slices, _bool: boolean, name?: string): void {
        counts.begun++;
        if (name === "villages") counts.warm++;
        counts.jobNames.push(name ?? "");
        const made = MADE[0] as number;
        for (;;) if (slices.next().done === true) break;
        counts.madeInJobs += (MADE[0] as number) - made;
      },
      cancel(): void {},
    },
    uploads: { *hold(): Slices { return; }, stream(): void {}, made(): void {}, dropped(): void {} },
  } as unknown as RenderHost;
  return { host, counts };
}
const draw = { engine: {}, scene: {}, materials: { flat: {}, solid: {} }, orders: { flat: 0, solid: 0 }, textured: false } as unknown as RailDraw;

/** The camera at a place of ELKHORN FORD: on its road, at the building `i`'s door. */
function at(i: number): { x: number; z: number } {
  const v = elkhorn();
  return { x: v.buildings[i * BUILDING_STRIDE + B_X] as number, z: v.buildings[i * BUILDING_STRIDE + B_Z] as number };
}

describe("the villages' stream", () => {
  it("never makes a village in a frame: the warm-up job asks for it, and every village made while the frames ran was made inside a job", () => {
    forgetWarmed();
    const v = elkhorn();
    dropVillages();
    const here = { x: v.cx - 2500, z: v.cz[200] as number };
    const { host, counts } = fakeHost(here);
    const stream = createVillageStream(host, draw, SEED, false, "km");
    const made0 = MADE[0] as number;
    stream.seen(NONE);
    expect(counts.warm, "the first frame begins a warm-up").toBe(1);
    expect(warmedOf(SEED, 1)).not.toBeUndefined();
    expect((MADE[0] as number) - made0, "every village made was made in a job").toBe(counts.madeInJobs);
    expect(counts.madeInJobs).toBeGreaterThanOrEqual(1);
    // 2.5 km away: the village is warmed (within 4 km) and nothing of it is built (its far form needs 1.5 km).
    expect(stream.stats().items).toBe(0);
    // Moving 100 m begins no new warm-up; 600 m begins one.
    here.x += 100;
    stream.seen(NONE);
    expect(counts.warm).toBe(1);
    here.x += 600;
    stream.seen(NONE);
    expect(counts.warm).toBe(2);
    stream.dispose();
  });

  it("builds near the camera, the nearest buildings full and the rest low, the far ones as boxes, builds nothing on a second pass and lets go when the camera leaves", () => {
    forgetWarmed();
    const v = elkhorn();
    const { host, counts } = fakeHost({ x: v.cx - 330, z: v.cz[200] as number });
    const stream = createVillageStream(host, draw, SEED, false, "km");
    stream.seen(NONE);
    const s = stream.stats();
    // The whole village is within 700 m: every building, the ground and the junction sign (the sign is 3 to 12 km off: not within reach) built; the far parts hold nothing inside 660 m.
    const detail = itemsOf(v).detail.filter((it) => it.kind !== "junction");
    expect(s.items).toBe(detail.length);
    expect(s.byLod[0], "some at the full level").toBeGreaterThanOrEqual(1);
    expect(s.byLod[0], "not all of them").toBeLessThan(s.items);
    expect(s.byLod[1], "the rest low").toBeGreaterThanOrEqual(1);
    // Only the buildings within 250 m of the camera are full.
    const begun = counts.begun;
    const added = calls.added;
    for (let i = 0; i < 5; i++) stream.seen(NONE);
    expect(counts.begun).toBe(begun);
    expect(calls.added).toBe(added);
    // A camera 1.2 km out: the buildings are far boxes (one mesh each), the detail dropped.
    const here = host.pose as { x: number; z: number };
    const removed = calls.removed;
    here.x = v.cx - 1300;
    stream.seen(NONE);
    expect(calls.removed).toBeGreaterThan(removed);
    const far = stream.stats();
    expect(far.items).toBe(v.buildingCount);
    expect(far.byLod).toEqual([0, v.buildingCount]);
    expect(far.vertices).toBeLessThanOrEqual(1500);
    // Past the release of every part: nothing.
    here.x = v.cx - (FAR_FULL.release + 400);
    stream.seen(NONE);
    expect(stream.stats().items).toBe(0);
    stream.dispose();
  });

  it("streams the junction sign by its own distance: a camera on the highway near it builds it (and warms its village, kilometres off), a camera that leaves lets it go", () => {
    forgetWarmed();
    const v = elkhorn();
    // On the highway 80 m before the valley road's start (x about -516), at the road's z: the village (6.5 km up the road) is warmed by the job, and the sign, 125 m from the camera, is built.
    const here = { x: v.junctionX - 125, z: v.junctionZ };
    const { host } = fakeHost(here);
    const stream = createVillageStream(host, draw, SEED, false, "km");
    stream.seen(NONE);
    expect(warmedOf(SEED, 1), "the village's record is warmed from the junction").toBe(v);
    const s = stream.stats();
    expect(s.items, "the junction sign and nothing of the village (6.5 km off)").toBe(1);
    expect(s.meshes).toBeGreaterThanOrEqual(1);
    // Up the valley road, 300 m on: still within 700 m of the sign.
    here.x = v.junctionX + 300;
    stream.seen(NONE);
    expect(stream.stats().items).toBe(1);
    // Past its release (760 m): none.
    here.x = v.junctionX + 900;
    stream.seen(NONE);
    expect(stream.stats().items).toBe(0);
    stream.dispose();
  });

  it("holds each building to one level: the far boxes are let go inside the far part's inner distance, where the detail part has them", () => {
    forgetWarmed();
    const v = elkhorn();
    const { host } = fakeHost({ x: v.cx - 400, z: v.cz[200] as number });
    const stream = createVillageStream(host, draw, SEED, false, "km");
    stream.seen(NONE);
    // Every building is within 660 m of a camera 400 m west of the centre, so no far box is held: every held item is the detail part's, no building full (the nearest is 270 m off).
    const s = stream.stats();
    expect(s.items).toBeGreaterThan(0);
    expect(s.byLod[0], "only the ground (its edge is 210 m off) is full").toBeLessThanOrEqual(1);
    expect(FAR_FROM_FULL).toBe(660);
    expect(s.items).toBeLessThanOrEqual(itemsOf(v).detail.length);
    expect(VILLAGE_LOW.build).toBeLessThan(VILLAGE_FULL.build);
    stream.dispose();
  });

  it("gives the vertex counts of ELKHORN FORD at each level", () => {
    const v = elkhorn();
    const count = (level: "full" | "low" | "far"): number => villageArrays(SEED, v, level).reduce((n, a) => n + (a.flat?.positions.length ?? 0) / 3 + (a.solid?.positions.length ?? 0) / 3, 0);
    const full = count("full");
    const low = count("low");
    const far = count("far");
    console.log(`ELKHORN FORD vertices: near ${full}, low ${low}, far ${far}`);
    expect(full).toBeLessThanOrEqual(40000);
    expect(far).toBeLessThanOrEqual(1500);
    expect(low).toBeLessThan(full);
    expect(far).toBeLessThan(low);
  });

  it("makes nothing of its own in a steady frame: the frame grows the heap by the shared stream's boxing alone, and the lists are refilled only when the camera moves", async () => {
    forgetWarmed();
    const v = elkhorn();
    const camera = at(0);
    const live = createVillageStream(fakeHost(camera).host, draw, SEED, false, "km");
    live.seen(NONE);
    expect(live.stats().items).toBeGreaterThanOrEqual(1);
    const away = { x: camera.x, z: camera.z + 400000 };
    const empty = createVillageStream(fakeHost(away).host, draw, SEED, false, "km");
    empty.seen(NONE);
    expect(empty.stats().items).toBe(0);
    for (let i = 0; i < 50000; i++) {
      live.seen(NONE);
      empty.seen(NONE);
    }
    const cost = async (stream: { seen(p: readonly never[]): void }, n = 20000): Promise<{ grew: number; minors: number }> => {
      let minors = 0;
      const watch = new PerformanceObserver((list) => {
        for (const e of list.getEntries()) if ((e as unknown as { detail?: { kind?: number } }).detail?.kind === constants.NODE_PERFORMANCE_GC_MINOR) minors++;
      });
      watch.observe({ entryTypes: ["gc"] });
      gcNow();
      await new Promise((r) => setImmediate(r));
      watch.takeRecords();
      const before = v8.getHeapStatistics().used_heap_size;
      for (let i = 0; i < n; i++) stream.seen(NONE);
      const grew = v8.getHeapStatistics().used_heap_size - before;
      await new Promise((r) => setImmediate(r));
      for (const e of watch.takeRecords()) if ((e as unknown as { detail?: { kind?: number } }).detail?.kind === constants.NODE_PERFORMANCE_GC_MINOR) minors++;
      watch.disconnect();
      return { grew, minors };
    };
    const some = await cost(live);
    const none = await cost(empty);
    const held = live.stats().items;
    // The shared stream's own frame boxes the distance it is handed for each held item (a call not folded into its caller): about 16 bytes an item a frame, as the turnouts' stream does; the villages add nothing beyond.
    expect((some.grew - none.grew) / 20000, "bytes a frame").toBeLessThan(32 * held);
    live.dispose();
    empty.dispose();
    void v;
  });
});
