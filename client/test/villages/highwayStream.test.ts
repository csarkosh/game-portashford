/**
 * The highway villages' stream (`game/town/villageParts.ts`), with no GPU, as `stream.test.ts` runs the valleys': the warm-up job asks for the record, the buildings near the camera are built (the nearest full, the rest low), far boxes stand from 1,500 m
 * along the highway, a second pass builds nothing, a camera that leaves lets them go, no junction sign is made, and the steady frame allocates nothing of its own.
 */
import "../../src/terrain.js";
import v8 from "node:v8";
import vm from "node:vm";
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
import { FAR_FULL, createVillageStream, itemsOf } from "../../src/game/town/villageParts.js";
import { forgetWarmed, warmedOf } from "../../src/game/town/villageWarm.js";
import { VH_K0 } from "../../src/sim/town/villageTuning.js";
import { BUILDING_STRIDE, B_X, B_Z, highwayCentreAt, type Village } from "../../src/sim/villages/record.js";
import { fixtures } from "./highwayCensus.js";

v8.setFlagsFromString("--expose_gc");
const gcNow = vm.runInNewContext("gc") as () => void;
const NONE: readonly never[] = [];

function fakeHost(at: { x: number; z: number }): { host: RenderHost; counts: { begun: number; warm: number } } {
  const counts = { begun: 0, warm: 0 };
  const host = {
    pose: at,
    jobs: {
      begin(_owner: object, slices: Slices, _bool: boolean, name?: string): void {
        counts.begun++;
        if (name === "villages") counts.warm++;
        for (;;) if (slices.next().done === true) break;
      },
      cancel(): void {},
    },
    uploads: { *hold(): Slices { return; }, stream(): void {}, made(): void {}, dropped(): void {} },
  } as unknown as RenderHost;
  return { host, counts };
}
const draw = { engine: {}, scene: {}, materials: { flat: {}, solid: {} }, orders: { flat: 0, solid: 0 }, textured: false } as unknown as RailDraw;

/** The highway's own place at z, `u` m inland (the camera on the road is u 0). */
const onHighway = (v: Village, z: number, u = 0): { x: number; z: number } => ({ x: highwayCentreAt(v, Math.min(v.zB, Math.max(v.zA, z))) + u, z });
const first = (): { seed: number; v: Village } => fixtures()[0] as { seed: number; v: Village };

describe("the highway villages' stream", () => {
  it("is warmed by the first frame's job (the highway's windows within 4 km of the camera's z), not by the frame itself, again after 500 m", () => {
    forgetWarmed();
    const { seed, w, v } = fixtures()[0] as { seed: number; w: number; v: Village };
    const here = onHighway(v, v.zA - 2500);
    const { host, counts } = fakeHost(here);
    const stream = createVillageStream(host, draw, seed, false, "km");
    stream.seen(NONE);
    expect(counts.warm).toBe(1);
    expect(warmedOf(seed, VH_K0 + w)).toBe(v);
    // 2.5 km away: warmed, nothing built (the far form needs 1.5 km).
    expect(stream.stats().items).toBe(0);
    here.z += 100;
    stream.seen(NONE);
    expect(counts.warm).toBe(1);
    here.z += 600;
    stream.seen(NONE);
    expect(counts.warm).toBe(2);
    stream.dispose();
  });

  it("builds near the camera (the nearest buildings full, the rest low), builds nothing on a second pass, has no junction sign, far boxes from 1,500 m along the highway, and lets go when the camera leaves", () => {
    for (const { seed, w, v } of fixtures()) {
      forgetWarmed();
      const items = itemsOf(v);
      expect(items.detail.some((it) => it.kind === "junction"), `${v.name} has no junction sign`).toBe(false);
      expect(items.detail.length).toBe(v.buildingCount + 1);
      // On the highway 200 m short of the village's first end: every building and the ground within 700 m.
      const here = onHighway(v, v.zA - 200);
      const { host, counts } = fakeHost(here);
      const stream = createVillageStream(host, draw, seed, false, "km");
      stream.seen(NONE);
      const s = stream.stats();
      expect(warmedOf(seed, VH_K0 + w)).toBe(v);
      expect(s.items, `${v.name} built`).toBe(v.buildingCount + 1);
      expect(s.byLod[0], "some at the full level").toBeGreaterThanOrEqual(1);
      expect(s.byLod[1], "the rest low").toBeGreaterThanOrEqual(1);
      const begun = counts.begun;
      const added = calls.added;
      for (let i = 0; i < 5; i++) stream.seen(NONE);
      expect(counts.begun).toBe(begun);
      expect(calls.added).toBe(added);
      // 1,400 m along the highway from the village's near end: the far form of each building within 1,500 m of the camera is built (a driver sees the row ahead), the detail part holds nothing.
      let nearest = Infinity;
      for (let i = 0; i < v.buildingCount; i++) nearest = Math.min(nearest, Math.abs((v.buildings[i * BUILDING_STRIDE + B_Z] as number) - (v.zA - 1400)));
      const removed = calls.removed;
      here.x = onHighway(v, v.zA - 1400).x;
      here.z = v.zA - 1400;
      stream.seen(NONE);
      expect(calls.removed).toBeGreaterThan(removed);
      const far = stream.stats();
      expect(far.items, `${v.name} far boxes at 1.4 km`).toBeGreaterThanOrEqual(1);
      expect(far.items).toBeLessThanOrEqual(v.buildingCount);
      expect(far.byLod).toEqual([0, far.items]);
      expect(far.vertices).toBeLessThanOrEqual(1000);
      void nearest;
      // From the other end too (the row ahead, whichever way the driver goes).
      here.x = onHighway(v, v.zB + 1400).x;
      here.z = v.zB + 1400;
      stream.seen(NONE);
      expect(stream.stats().items).toBeGreaterThanOrEqual(1);
      // Past every release: nothing.
      here.z = v.zA - (FAR_FULL.release + 400);
      here.x = onHighway(v, v.zA).x;
      stream.seen(NONE);
      expect(stream.stats().items).toBe(0);
      stream.dispose();
    }
  });

  it("has the whole row within the ground item's circle and the reach box: bounds cover a curved row (every building's corners and every item are inside)", () => {
    for (const { v } of fixtures()) {
      const ground = itemsOf(v).detail[v.buildingCount] as { x: number; z: number; r: number };
      for (let i = 0; i < v.buildingCount; i++) {
        const x = v.buildings[i * BUILDING_STRIDE + B_X] as number;
        const z = v.buildings[i * BUILDING_STRIDE + B_Z] as number;
        expect(Math.hypot(x - ground.x, z - ground.z), `${v.name} building ${i}`).toBeLessThanOrEqual(ground.r);
      }
      for (let n = 0; n < v.itemCount; n++) expect(Math.hypot((v.items[n * 10 + 2] as number) - ground.x, (v.items[n * 10 + 3] as number) - ground.z), `${v.name} item ${n}`).toBeLessThanOrEqual(ground.r);
    }
  });

  it("makes nothing of its own in a steady frame (the shared stream's boxing alone, as the valleys' stream), near the village and far from it", async () => {
    forgetWarmed();
    const { seed, v } = first();
    const live = createVillageStream(fakeHost(onHighway(v, v.zA - 100)).host, draw, seed, false, "km");
    live.seen(NONE);
    expect(live.stats().items).toBeGreaterThanOrEqual(1);
    const away = createVillageStream(fakeHost({ x: 0, z: v.zA + 400000 }).host, draw, seed, false, "km");
    away.seen(NONE);
    expect(away.stats().items).toBe(0);
    for (let i = 0; i < 50000; i++) {
      live.seen(NONE);
      away.seen(NONE);
    }
    const cost = async (stream: { seen(p: readonly never[]): void }, n = 20000): Promise<number> => {
      gcNow();
      await new Promise((r) => setImmediate(r));
      const before = v8.getHeapStatistics().used_heap_size;
      for (let i = 0; i < n; i++) stream.seen(NONE);
      return v8.getHeapStatistics().used_heap_size - before;
    };
    const some = await cost(live);
    const none = await cost(away);
    expect((some - none) / 20000, "bytes a frame").toBeLessThan(32 * live.stats().items);
    live.dispose();
    away.dispose();
  });
});
