/**
 * The hard rule for the mine's drawer (`game/forest/mineInside/parts.ts`): while a mine is built and the player stands in it, a frame allocates nothing. Held two ways, as the mine's door (`inside/mineRoomsNoAlloc.test.ts`) is: a source test over the
 * frame's function, and a heap test (300,000 frames over a built mine, the engine's inlining off), proven able to fail by a copy that makes one object a frame. The engine is a stub (the mesh is made by a mocked `createMeshFromData`): what is measured is the part.
 */
import "../../src/terrain.js";
import { readFileSync } from "node:fs";
import v8 from "node:v8";
import vm from "node:vm";
import { PerformanceObserver, constants } from "node:perf_hooks";
import { describe, expect, it, vi } from "vitest";

const made: { name: string; pluginVertexData?: unknown; renderOrder?: number; material?: unknown }[] = [];
const removed: unknown[] = [];

vi.mock("@babylonjs/lite", async (original) => ({
  ...(await original<Record<string, unknown>>()),
  createMeshFromData: (_engine: unknown, name: string) => {
    const m = { name };
    made.push(m);
    return m;
  },
  addToScene: () => undefined,
  removeFromScene: (_scene: unknown, m: unknown) => {
    removed.push(m);
  },
  disposeMeshGpu: () => undefined,
}));

import { minePlan } from "../../src/sim/forest/mine.js";
import { MINE_SITE_OK, mineSite } from "../../src/sim/forest/mineSite.js";
import { DOOR_TICKS, GOING_IN, INSIDE, OUTSIDE, type Inside } from "../../src/sim/inside/rooms.js";
import { minePlaceOf } from "../../src/sim/inside/mineRooms.js";
import { roomDrawn, setRoomDrawn } from "../../src/game/insideReady.js";
import { createMineInsideParts } from "../../src/game/forest/mineInside/parts.js";

const SOURCE = readFileSync(new URL("../../src/game/forest/mineInside/parts.ts", import.meta.url), "utf8");

/** The body of the part's `frame(inside) {` method, with its comments taken out. */
function frameBody(): string {
  const start = SOURCE.indexOf("frame(inside) {");
  expect(start, "frame is in the source").toBeGreaterThanOrEqual(0);
  const close = SOURCE.indexOf("\n    },", start);
  return SOURCE.slice(start, close + 7).replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
}

const OFFENDERS: readonly RegExp[] = [/(=|return|\(|,|:|\?)\s*\{/, /(=|return|\(|,|:|\?)\s*\[/, /\bnew\b/, /=>/, /\bfunction\b/, /\.\.\./, /`/, /\.(get|set|has|add|map|filter|slice|concat|push|keys|values|entries|forEach|assign|delete)\(|\b(Map|Set|Object|Array|JSON)\b/];

describe("the mine drawer's frame, in source", () => {
  it("makes no object, array, closure, spread or collection and calls only what is listed", () => {
    const body = frameBody();
    expect(body.length).toBeGreaterThan(100);
    for (const re of OFFENDERS) expect(body, String(re)).not.toMatch(re);
    for (const m of body.matchAll(/\b([A-Za-z_][\w.]*)\(/g)) {
      const callee = m[1] as string;
      if (callee === "if" || callee === "for" || callee === "while" || callee === "frame") continue;
      expect(["wantedOf", "isMinePlace", "change", "setRoomDrawn", "lamp", "air.frame"].includes(callee), `frame calls ${callee}`).toBe(true);
    }
  });
});

v8.setFlagsFromString("--expose_gc");
v8.setFlagsFromString("--max-inlined-bytecode-size=0");
const gcNow = vm.runInNewContext("gc") as () => void;

/** What `n` calls of `run` cost the heap: the bytes it grew by from a collected heap and the minor collections it made. */
async function cost(run: (n: number) => number, n: number): Promise<{ grew: number; minors: number }> {
  let minors = 0;
  const watch = new PerformanceObserver((list) => {
    for (const e of list.getEntries()) if ((e as unknown as { detail?: { kind?: number } }).detail?.kind === constants.NODE_PERFORMANCE_GC_MINOR) minors++;
  });
  watch.observe({ entryTypes: ["gc"] });
  gcNow();
  await new Promise((r) => setImmediate(r));
  watch.takeRecords();
  minors = 0;
  const before = v8.getHeapStatistics().used_heap_size;
  const sink = run(n);
  const grew = v8.getHeapStatistics().used_heap_size - before;
  await new Promise((r) => setImmediate(r));
  for (const e of watch.takeRecords()) if ((e as unknown as { detail?: { kind?: number } }).detail?.kind === constants.NODE_PERFORMANCE_GC_MINOR) minors++;
  watch.disconnect();
  if (sink === 0.123) throw new Error("unreachable");
  return { grew, minors };
}

const SEED = 7;
const KEEP: unknown[] = new Array(64).fill(null);

function aMine(): number {
  for (let mj = -8; mj < 8; mj++) {
    for (let mi = 0; mi < 16; mi++) {
      if (MINE_SITE_OK[mineSite(SEED, mi, mj)] !== 1) continue;
      const plan = minePlan(SEED, mi, mj);
      if (plan !== null && plan.closure === 0) return minePlaceOf(mi, mj);
    }
  }
  throw new Error("no open mine on the seed");
}

const noop = (): void => undefined;
const host = (): Parameters<typeof createMineInsideParts>[0] => ({ engine: {} as never, scene: {} as never, material: {} as never, order: 7, seed: SEED, uploads: { count: noop, made: noop, dropped: noop } as never, through: null, outside: null });

describe("the mine drawer", () => {
  it("builds the mine the player stands in once, says it is drawn, and lets it go when they are out", () => {
    const place = aMine();
    made.length = 0;
    removed.length = 0;
    const parts = createMineInsideParts(host());
    const inside: Inside = { place, phase: INSIDE, ticks: 0, spot: 0 };
    setRoomDrawn(true);
    parts.frame({ place, phase: GOING_IN, ticks: DOOR_TICKS, spot: 0 });
    expect(made.length).toBe(0);
    expect(parts.built()).toBe(0);
    parts.frame({ place, phase: GOING_IN, ticks: DOOR_TICKS - 12, spot: 0 });
    expect(made.length).toBe(1);
    expect(parts.built()).toBe(place);
    expect(roomDrawn()).toBe(true);
    for (let i = 0; i < 5; i++) parts.frame(inside);
    expect(made.length).toBe(1);
    parts.frame({ place: 0, phase: OUTSIDE, ticks: 0, spot: 0 });
    expect(parts.built()).toBe(0);
    expect(removed.length).toBe(1);
    parts.dispose();
  });

  it("keeps a player whose mine has no room from being held: it is drawn at once", () => {
    made.length = 0;
    const parts = createMineInsideParts(host());
    const nothing = minePlaceOf(5000, 5000);
    parts.frame({ place: nothing, phase: INSIDE, ticks: 0, spot: 0 });
    expect(made.length).toBe(0);
    expect(roomDrawn()).toBe(true);
    parts.dispose();
  });

  it("allocates nothing in a frame of a built mine: under 0.5 MB and no minor collection in 300,000 frames, as a copy that makes an object a frame fails", async () => {
    const place = aMine();
    const parts = createMineInsideParts(host());
    const inside: Inside = { place, phase: INSIDE, ticks: 0, spot: 0 };
    parts.frame(inside);
    expect(parts.built()).toBe(place);
    const frames = (n: number): number => {
      let sink = 0;
      for (let i = 0; i < n; i++) {
        parts.frame(inside);
        sink += 1;
      }
      return sink;
    };
    const loopOnly = (n: number): number => {
      let sink = 0;
      for (let i = 0; i < n; i++) sink += inside.ticks > i ? -1 : 0;
      return sink;
    };
    const objects = (n: number): number => {
      let sink = 0;
      for (let i = 0; i < n; i++) {
        parts.frame(inside);
        KEEP[i & 63] = { at: i * 1.5, parts };
        sink += 1;
      }
      return sink;
    };
    for (let r = 0; r < 6; r++) {
      await cost(frames, 100_000);
      await cost(loopOnly, 100_000);
    }
    const bare = await cost(loopOnly, 300_000);
    const framed = await cost(frames, 300_000);
    expect(bare.minors, `the loop alone: grew ${(bare.grew / 1e6).toFixed(3)} MB`).toBe(0);
    expect(framed.minors, `frame: grew ${(framed.grew / 1e6).toFixed(3)} MB`).toBe(0);
    expect(framed.grew, `frame (the loop alone grew ${(bare.grew / 1e6).toFixed(3)} MB)`).toBeLessThan(0.5e6);
    for (let r = 0; r < 4; r++) await cost(objects, 100_000);
    const o = await cost(objects, 300_000);
    expect(o.grew >= 0.5e6 || o.minors > 0, `an object a frame: grew ${(o.grew / 1e6).toFixed(3)} MB, ${o.minors} minors`).toBe(true);
    parts.dispose();
  }, 120_000);
});
