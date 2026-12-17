/**
 * Places held in a streamed part (`game/town/streamedPart.ts`'s `hold`), with no GPU: a scripted camera's way (the cold open's sweep) is
 * named under the loading cover, so the items near it are built then, at the level the nearest place wants, and kept while held; and nothing
 * new is begun on the frames the camera then flies that way. The engine's mesh calls are stood in for; a job runs to its end where begun.
 */
import "../../src/terrain.js";
import { describe, expect, it, vi } from "vitest";

vi.mock("@babylonjs/lite", async (orig) => {
  const m = await orig<typeof import("@babylonjs/lite")>();
  return { ...m, addToScene: () => undefined, removeFromScene: () => undefined, disposeMeshGpu: () => undefined, setMeshVisible: () => undefined };
});
/** The road cells' builds made to throw while `FAIL.on` (a cell whose build fails is counted built at that level all the same). */
const FAIL = vi.hoisted(() => ({ on: false }));
vi.mock("../../src/game/town/highwayCells.js", async (orig) => {
  const m = await orig<typeof import("../../src/game/town/highwayCells.js")>();
  return {
    ...m,
    *highwayCellSlices(...args: Parameters<typeof m.highwayCellSlices>): ReturnType<typeof m.highwayCellSlices> {
      if (FAIL.on) throw new Error("a cell's build failed");
      return yield* m.highwayCellSlices(...args);
    },
  };
});
vi.mock("../../src/game/town/inlandRoadCells.js", async (orig) => {
  const m = await orig<typeof import("../../src/game/town/inlandRoadCells.js")>();
  return {
    ...m,
    *inlandCellSlices(...args: Parameters<typeof m.inlandCellSlices>): ReturnType<typeof m.inlandCellSlices> {
      if (FAIL.on) throw new Error("a cell's build failed");
      return yield* m.inlandCellSlices(...args);
    },
  };
});
vi.mock("../../src/game/town/vertexPack.js", async (orig) => {
  const m = await orig<typeof import("../../src/game/town/vertexPack.js")>();
  return { ...m, createPackedMesh: () => ({}) };
});

import type { RenderHost } from "@csarkosh/engine/game/lite/renderGame";
import type { Slices } from "@csarkosh/engine/game/syncJobs";
import type { MeshArrays } from "../../src/game/town/meshBuilder.js";
import type { RailDraw } from "../../src/game/town/railParts.js";
import { createStreamedPart, type PartArrays, type PartLod, type PartReach } from "../../src/game/town/streamedPart.js";
import { HIGHWAY_CELL, cellInStrip, highwayWorld } from "../../src/game/town/highwayCells.js";
import { LOW_BUILD_REACH, createHighwayStream } from "../../src/game/town/highwayParts.js";
import { INLAND_CELL, inlandCentreZ, inlandWorldOf } from "../../src/game/town/inlandRoadCells.js";
import { createInlandStream } from "../../src/game/town/inlandRoadParts.js";

const NONE: readonly never[] = [];
const draw = { engine: {}, scene: {}, materials: { flat: {}, solid: {} }, orders: { flat: 0, solid: 0 }, textured: false } as unknown as RailDraw;
/** The low tier's reaches, as a part on it has them (a pad's). */
const REACH: PartReach = { build: 300, release: 380, near: 120 };

type Item = { x: number; z: number };

/** One small triangle: what a built item is made of here. */
function tri(): MeshArrays {
  return { positions: new Float32Array([0, 0, 0, 1, 0, 0, 0, 0, 1]), normals: new Float32Array(9), colors: new Float32Array(12), uvs: new Float32Array(6), indices: new Uint32Array([0, 1, 2]), surface: new Float32Array(0) } as unknown as MeshArrays;
}

function fakeHost(at: { x: number; z: number }): { host: RenderHost; begun: { item: Item; lod: PartLod }[] } {
  const begun: { item: Item; lod: PartLod }[] = [];
  const host = {
    pose: at,
    jobs: {
      begin(_owner: object, slices: Slices): void {
        for (;;) if (slices.next().done === true) break;
      },
      cancel(): void {},
    },
    uploads: { *hold(): Slices { return; }, stream(): void {}, made(): void {}, dropped(): void {} },
  } as unknown as RenderHost;
  return { host, begun };
}

/** Items every 50 m along +z from the dock (0, 0) to 900 m out, and a part over them that writes down each build it begins. */
function partOver(host: RenderHost, begun: { item: Item; lod: PartLod }[], named = false, fails: (it: Item) => boolean = () => false) {
  const items: Item[] = Array.from({ length: 19 }, (_, i) => ({ x: 0, z: i * 50 }));
  const part = createStreamedPart<Item>(host, draw, {
    name: "test",
    items: named ? [] : items,
    ...(named ? { near: (x: number, z: number, reach: number) => items.filter((it) => Math.hypot(it.x - x, it.z - z) <= reach) } : {}),
    distance: (it, x, z) => Math.hypot(it.x - x, it.z - z),
    *build(it, lod): Slices<PartArrays> {
      begun.push({ item: it, lod });
      if (fails(it)) throw new Error("this item's build failed");
      return { solid: tri() };
    },
    full: REACH,
    low: REACH,
  }, true);
  return { part, items };
}

/** The sweep's way here: out along +z to home at 700 m and back, a place every 16 m. */
const WAY: Item[] = Array.from({ length: Math.floor(700 / 16) + 1 }, (_, i) => ({ x: 0, z: i * 16 }));

describe("places held in a streamed part", () => {
  it("builds every item within build reach of a held place under the cover, at the level its nearest place wants, and begins nothing as the camera then flies the way", () => {
    for (const named of [false, true]) {
      const at = { x: 0, z: 0 };
      const { host, begun } = fakeHost(at);
      const { part, items } = partOver(host, begun, named);
      // Unheld, from the dock: only what is within build reach of it, the far ones at the far level.
      part.seen(NONE);
      expect(begun.map((b) => b.item.z).sort((a, b) => a - b), `named ${named}`).toEqual(items.filter((it) => it.z <= REACH.build).map((it) => it.z));
      begun.length = 0;
      part.hold(WAY);
      // Held: begun at once, each at the level its nearest place wants (near along the way, far past home's end of it).
      const want = items.filter((it) => WAY.some((p) => Math.hypot(p.x - it.x, p.z - it.z) <= REACH.build));
      expect(want.length).toBeGreaterThan(items.filter((it) => it.z <= REACH.build).length);
      for (let i = 0; i < 4; i++) part.seen(NONE);
      const now = part.stats();
      expect(now.items, `named ${named}`).toBe(want.length);
      const nearest = (it: Item): number => Math.min(...WAY.map((p) => Math.hypot(p.x - it.x, p.z - it.z)));
      expect(now.byLod, `named ${named}`).toEqual([want.filter((it) => nearest(it) < REACH.near).length, want.filter((it) => nearest(it) >= REACH.near).length]);
      expect(now.byLod[1], `named ${named}`).toBeGreaterThan(0);
      expect(part.holding(), `named ${named}`).toBe(0);
      // The flight: the camera along the way to home and back, frame after frame. Nothing new is begun, nothing let go.
      begun.length = 0;
      for (const p of [...WAY, ...[...WAY].reverse()]) {
        at.x = p.x;
        at.z = p.z;
        part.seen(NONE);
      }
      expect(begun, `named ${named}`).toEqual([]);
      expect(part.stats().items, `named ${named}`).toBe(want.length);
      // Let go: back to the camera's own streaming, which lets the far ones go.
      part.hold(null);
      part.seen(NONE);
      expect(part.stats().items, `named ${named}`).toBe(items.filter((it) => it.z <= REACH.release).length);
      part.dispose();
    }
  });

  it("counts what the held places still want until it is built", () => {
    const at = { x: 0, z: 0 };
    const begun: { item: Item; lod: PartLod }[] = [];
    // A scheduler that holds its jobs until told: a held item is wanted, not yet built.
    const jobs: Slices[] = [];
    const host = {
      pose: at,
      jobs: { begin: (_o: object, s: Slices) => void jobs.push(s), cancel: () => undefined },
      uploads: { *hold(): Slices { return; }, stream(): void {}, made(): void {}, dropped(): void {} },
    } as unknown as RenderHost;
    const { part, items } = partOver(host, begun);
    expect(part.holding()).toBe(0);
    part.hold(WAY);
    const want = items.filter((it) => WAY.some((p) => Math.hypot(p.x - it.x, p.z - it.z) <= REACH.build)).length;
    expect(part.holding()).toBe(want);
    for (const s of jobs.splice(0)) for (;;) if (s.next().done === true) break;
    part.seen(NONE);
    for (const s of jobs.splice(0)) for (;;) if (s.next().done === true) break;
    expect(part.holding()).toBe(0);
    part.dispose();
  });

  it("holds the highway's cells along a way too: built under the cover, nothing begun as the camera flies it", () => {
    const seed = 20261121;
    const world = highwayWorld(seed);
    // A stretch of road out of the town's strip: 1 km of cells none of which is in it.
    let k0 = 20;
    while ([0, 1, 2, 3, 4, 5, 6, 7, 8].some((i) => cellInStrip(world, k0 + i))) k0++;
    const z0 = k0 * HIGHWAY_CELL;
    const way = Array.from({ length: Math.floor(700 / 16) + 1 }, (_, i) => ({ x: world.ground.roadX(z0 + i * 16), z: z0 + i * 16 }));
    const at = { x: way[0]!.x, z: way[0]!.z };
    let begun = 0;
    const running: Slices[] = [];
    const host = {
      pose: at,
      jobs: { begin: (_o: object, sl: Slices) => void (begun++, running.push(sl)), cancel: () => undefined },
      uploads: { *hold(): Slices { return; }, stream(): void {}, made(): void {}, dropped(): void {} },
    } as unknown as RenderHost;
    const run = (): void => {
      for (const sl of running.splice(0)) for (;;) if (sl.next().done === true) break;
    };
    const road = createHighwayStream(host, draw, seed, true);
    road.seen(NONE);
    run();
    const fromDock = road.stats().cells;
    expect(road.holding()).toBe(0);
    road.hold(way);
    expect(road.holding()).toBeGreaterThan(0);
    // The cover's frames: a few cells begun a frame, until none is wanted.
    for (let f = 0; f < 100 && road.holding() > 0; f++) {
      road.seen(NONE);
      run();
    }
    expect(road.holding()).toBe(0);
    const held = road.stats().cells;
    expect(held).toBeGreaterThan(fromDock);
    // Every cell within the build reach of the way stands.
    const want = new Set<number>();
    for (const p of way) for (let k = Math.floor((p.z - LOW_BUILD_REACH) / HIGHWAY_CELL); k <= Math.floor((p.z + LOW_BUILD_REACH) / HIGHWAY_CELL); k++) {
      const zc = (k + 0.5) * HIGHWAY_CELL;
      if (!cellInStrip(world, k) && Math.hypot(world.ground.roadX(zc) - p.x, zc - p.z) <= LOW_BUILD_REACH) want.add(k);
    }
    expect(road.stats().cells + road.stats().pending).toBeGreaterThanOrEqual(want.size);
    // The flight out and back: nothing begun, nothing let go.
    begun = 0;
    for (const p of [...way, ...[...way].reverse()]) {
      at.x = p.x;
      at.z = p.z;
      road.seen(NONE);
      run();
    }
    expect(begun).toBe(0);
    expect(road.stats().cells).toBe(held);
    road.dispose();
  });

  it("holds the inland road's cells along a way as the highway's: built under the cover, kept as the camera flies it", () => {
    const seed = 20261121;
    const world = inlandWorldOf(seed, 0)!;
    // 700 m of the town's road inland, past where its last stretch begins (it runs on without end there).
    const x0 = Math.max(...world.stretches.map((st) => st.x0)) + 1000;
    const way = Array.from({ length: Math.floor(700 / 16) + 1 }, (_, i) => ({ x: x0 + i * 16, z: inlandCentreZ(seed, x0 + i * 16) }));
    const at = { x: way[0]!.x, z: way[0]!.z };
    const roads: string[] = [];
    const running: Slices[] = [];
    const host = {
      pose: at,
      jobs: { begin: (_o: object, sl: Slices, _w: boolean, name: string) => void (roads.push(name), running.push(sl)), cancel: () => undefined },
      uploads: { *hold(): Slices { return; }, stream(): void {}, made(): void {}, dropped(): void {} },
    } as unknown as RenderHost;
    const run = (): void => {
      for (const sl of running.splice(0)) for (;;) if (sl.next().done === true) break;
    };
    const road = createInlandStream(host, draw, seed, true);
    road.seen(NONE);
    run();
    const fromStart = road.stats().cells;
    road.hold(way);
    expect(road.holding()).toBeGreaterThan(0);
    for (let f = 0; f < 100 && road.holding() > 0; f++) {
      road.seen(NONE);
      run();
    }
    expect(road.holding()).toBe(0);
    const held = road.stats().cells;
    // 700 m of road and the build reach at each end: more cells than from its start alone.
    expect(held).toBeGreaterThanOrEqual(fromStart + Math.floor(700 / INLAND_CELL));
    roads.length = 0;
    for (const p of [...way, ...[...way].reverse()]) {
      at.x = p.x;
      at.z = p.z;
      road.seen(NONE);
      run();
    }
    // No cell of the road begun on the flight (the villages' record is asked for as the camera moves, as ever), none let go.
    expect(roads.filter((n) => n === "highway")).toEqual([]);
    expect(road.stats().cells).toBe(held);
    road.dispose();
  });

  it("counts an item whose build fails as built: the loading never waits on it, and it is not begun again", () => {
    const at = { x: 0, z: 0 };
    const begun: { item: Item; lod: PartLod }[] = [];
    const jobs: Slices[] = [];
    const host = {
      pose: at,
      jobs: { begin: (_o: object, sl: Slices) => void jobs.push(sl), cancel: () => undefined },
      uploads: { *hold(): Slices { return; }, stream(): void {}, made(): void {}, dropped(): void {} },
    } as unknown as RenderHost;
    // Every other item's build throws, as a slice of the engine's scheduler would; the scheduler takes the job out and the error goes on.
    const { part } = partOver(host, begun, false, (it) => (it.z / 50) % 2 === 1);
    const run = (): number => {
      let failed = 0;
      for (const sl of jobs.splice(0)) {
        try {
          for (;;) if (sl.next().done === true) break;
        } catch {
          failed++;
        }
      }
      return failed;
    };
    part.hold(WAY);
    let failed = 0;
    for (let f = 0; f < 20 && part.holding() > 0; f++) {
      failed += run();
      part.seen(NONE);
    }
    expect(failed).toBeGreaterThan(0);
    expect(part.holding()).toBe(0);
    // Not begun again on the frames after.
    const before = begun.length;
    for (let f = 0; f < 5; f++) {
      part.seen(NONE);
      run();
    }
    expect(begun.length).toBe(before);
    part.dispose();
  });

  it("counts a road cell whose build fails as built, on the highway and the road inland", () => {
    const seed = 20261121;
    const world = highwayWorld(seed);
    let k0 = 20;
    while ([0, 1, 2, 3, 4, 5, 6, 7, 8].some((i) => cellInStrip(world, k0 + i))) k0++;
    const z0 = k0 * HIGHWAY_CELL;
    const inland = inlandWorldOf(seed, 0)!;
    const x0 = Math.max(...inland.stretches.map((st) => st.x0)) + 1000;
    const ways = {
      highway: Array.from({ length: 44 }, (_, i) => ({ x: world.ground.roadX(z0 + i * 16), z: z0 + i * 16 })),
      inland: Array.from({ length: 44 }, (_, i) => ({ x: x0 + i * 16, z: inlandCentreZ(seed, x0 + i * 16) })),
    };
    for (const name of ["highway", "inland"] as const) {
      const way = ways[name];
      const jobs: Slices[] = [];
      const host = {
        pose: { x: way[0]!.x, z: way[0]!.z },
        jobs: { begin: (_o: object, sl: Slices) => void jobs.push(sl), cancel: () => undefined },
        uploads: { *hold(): Slices { return; }, stream(): void {}, made(): void {}, dropped(): void {} },
      } as unknown as RenderHost;
      const road = name === "highway" ? createHighwayStream(host, draw, seed, true) : createInlandStream(host, draw, seed, true);
      FAIL.on = true;
      try {
        road.hold(way);
        expect(road.holding(), name).toBeGreaterThan(0);
        let failed = 0;
        for (let f = 0; f < 100 && road.holding() > 0; f++) {
          for (const sl of jobs.splice(0)) {
            try {
              for (;;) if (sl.next().done === true) break;
            } catch {
              failed++;
            }
          }
          road.seen(NONE);
        }
        expect(failed, name).toBeGreaterThan(0);
        expect(road.holding(), name).toBe(0);
      } finally {
        FAIL.on = false;
        road.dispose();
      }
    }
  });
});
