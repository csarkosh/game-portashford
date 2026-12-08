/**
 * The hard rule for the cabins' doors (`game/forest/doorTrip.ts`, `doorParts.ts`, `doorLeaves.ts`, the creak in `placeSound.ts`): nothing allocated per frame. Held two ways, as `placeSoundNoAlloc.test.ts` holds the lit places' sounds: a
 * source test over every per-frame function (`doorStep`, `doorsAmong`, the leaves' `seen`, the creak's `step`), and a heap test (300,000 frames of the whole path standing in a real forest, once 60 m from a shut door and once at its doorway
 * with the leaf swinging, grow the heap under 0.5 MB with no minor collection) with a mutant that allocates and fails it.
 */
import "../../src/terrain.js";
import { readFileSync } from "node:fs";
import v8 from "node:v8";
import vm from "node:vm";
import { PerformanceObserver, constants } from "node:perf_hooks";
import { describe, expect, it } from "vitest";
import { cabinPlan } from "../../src/sim/forest/cabin.js";
import { doorCount, doorList, doorsAmong, resetDoorParts } from "../../src/game/forest/doorParts.js";
import { newDoorAsk, resetDoors, doorStep } from "../../src/game/forest/doorTrip.js";
import { createDoorSound, createPlaceSound, placeSound } from "../../src/game/forest/placeSound.js";
import { forestItemsAround, type ForestItem } from "../../src/game/forest/placeParts.js";
import { doorMiddle as middleOf } from "../../src/game/forest/cabinGeometry.js";
import { ALL_SEEDS } from "../town/estuaryZones.js";

const read = (f: string): string => readFileSync(new URL(`../../src/game/forest/${f}`, import.meta.url), "utf8");

function strip(s: string): string {
  return s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
}

function bodyOf(source: string, name: string): string {
  const start = source.indexOf(`export function ${name}(`);
  expect(start, `${name} is in the source`).toBeGreaterThanOrEqual(0);
  const open = source.indexOf("{\n", start);
  const close = source.indexOf("\n}\n", open);
  return strip(source.slice(open, close + 2));
}

/** A method's body: from its head to the line that ends it, where `end` is the text that follows it. */
function between(source: string, head: string, end: string): string {
  const at = source.indexOf(head);
  expect(at, `${head} is in the source`).toBeGreaterThanOrEqual(0);
  const start = at + head.length;
  const stop = source.indexOf(end, start);
  expect(stop).toBeGreaterThan(start);
  return strip(source.slice(start, stop));
}

const OFFENDERS: readonly RegExp[] = [/(=|return|\(|,|:|\?)\s*\{/, /(=|return|\(|,|:|\?)\s*\[/, /\bnew\b/, /=>/, /\bfunction\b/, /\.\.\./, /`/, /\.(set|has|add|map|filter|slice|concat|push|keys|values|entries|forEach|assign|delete|splice|includes)\(|\b(Map|Set|Object|Array|JSON)\b/];

function clean(body: string, callable: ReadonlySet<string>, what: string): void {
  expect(body.length, `${what} has a body`).toBeGreaterThan(60);
  for (const re of OFFENDERS) expect(body, `${what}: ${String(re)}`).not.toMatch(re);
  for (const m of body.matchAll(/\b([A-Za-z_][\w.]*)\(/g)) {
    const callee = m[1] as string;
    if (callee === "if" || callee === "for" || callee === "while") continue;
    expect(callable.has(callee), `${what} calls ${callee}`).toBe(true);
  }
}

describe("the doors, in source", () => {
  it("doorStep makes nothing and calls only the map's get and meet", () => {
    clean(bodyOf(read("doorTrip.ts"), "doorStep"), new Set(["SLOT.get", "meet"]), "doorStep");
    clean(bodyOf(read("doorTrip.ts"), "doorCreaked"), new Set(["SLOT.get"]), "doorCreaked");
  });

  it("doorsAmong makes nothing and calls only the geometry's get, its out-of-line make, doorStep and the sines", () => {
    clean(bodyOf(read("doorParts.ts"), "doorsAmong"), new Set(["GEOM.get", "geomOf", "Math.sqrt", "doorStep", "Math.sin", "Math.cos"]), "doorsAmong");
  });

  it("the leaves' seen makes nothing and calls only what is listed", () => {
    const body = between(read("doorLeaves.ts"), "seen(planes: readonly ViewFrustumPlane[]) {", "\n    stats() {");
    clean(body, new Set(["performance.now", "near", "doorsAmong", "doorList", "byKey.get", "begin", "drop", "setMeshVisible", "forget"]), "seen");
  });

  it("the creak's step makes nothing and calls only the door list, the take and the player", () => {
    const body = between(read("placeSound.ts"), "    step() {", "\n    },\n  };\n}");
    clean(body, new Set(["doorCount", "doorList", "doorCreaked", "audio.creak"]), "step");
  });
});

v8.setFlagsFromString("--expose_gc");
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
  // The collection just asked for is not this run's: its records are taken out before the count starts.
  watch.takeRecords();
  minors = 0;
  const before = v8.getHeapStatistics().used_heap_size;
  const sink = run(n);
  const grew = v8.getHeapStatistics().used_heap_size - before;
  await new Promise((r) => setImmediate(r));
  // An observer is told of its records a turn of the loop after they are queued, which is after this: the ones still queued are counted here, or a collection made by the run would never be.
  for (const e of watch.takeRecords()) if ((e as unknown as { detail?: { kind?: number } }).detail?.kind === constants.NODE_PERFORMANCE_GC_MINOR) minors++;
  watch.disconnect();
  if (sink === 0.123) throw new Error("unreachable");
  return { grew, minors };
}

/**
 * The least of up to five measurements: what the code itself makes shows in every one, whereas the engine's own one-off work (an optimising compile that lands late on a busy machine, numbers boxed until it does) shows in some
 * and not in others. Stops at the first clean one.
 */
async function least(run: (n: number) => number, n: number): Promise<{ grew: number; minors: number }> {
  let best = await cost(run, n);
  for (let again = 0; again < 4 && (best.grew >= 0.5e6 || best.minors > 0); again++) {
    const next = await cost(run, n);
    best = { grew: Math.min(best.grew, next.grew), minors: Math.min(best.minors, next.minors) };
  }
  return best;
}

const KEEP: unknown[] = new Array(64).fill(null);

/** A seed and the doorway's middle of a cabin with a shut door, and the way out of its front, found by scanning cells. */
function standing(): { seed: number; x: number; z: number; ox: number; oz: number } {
  for (const seed of ALL_SEEDS) {
    for (let i = 0; i < 16; i++) {
      for (let j = -16; j < 16; j++) {
        const plan = cabinPlan(seed, i, j);
        if (plan === null || plan.door !== 0) continue;
        const m = middleOf(plan);
        return { seed, x: m.x, z: m.z, ox: plan.fx, oz: plan.fz };
      }
    }
  }
  throw new Error("no shut-door cabin found");
}

/** A host the creak can stand on: nodes that do nothing. */
function sideHost(x: number, z: number): never {
  const param = (): object => ({ value: 0, setTargetAtTime(): void {} });
  const node = (): object => ({ gain: param(), frequency: param(), Q: param(), positionX: param(), positionY: param(), positionZ: param(), connect(): void {}, disconnect(): void {}, start(): void {}, stop(): void {} });
  const ctx = { currentTime: 0, sampleRate: 8000, createGain: node, createPanner: node, createOscillator: node, createBiquadFilter: node, createBufferSource: node, createBuffer: (_c: number, n: number): object => ({ getChannelData: () => new Float32Array(n) }) };
  return { ctx, world: {}, ear: { x, y: 0, z: -z, fx: 0, fy: 0, fz: -1, ux: 0, uy: 1, uz: 0 } } as never;
}

describe("the doors' heap", () => {
  const items: ForestItem[] = [];

  /** The whole per-frame path: the items near, the doors stepped, the creak's step. */
  function frames(seed: number, eye: { x: number; z: number }, clock: { t: number }, creaks: { n: number }, mutate: boolean): (n: number) => number {
    const door = createDoorSound({ creak: () => { creaks.n++; } });
    return (n: number): number => {
      let sink = 0;
      for (let i = 0; i < n; i++) {
        clock.t += 1e-5;
        forestItemsAround(seed, eye, 230, items);
        sink += doorsAmong(items, eye, clock);
        door.step();
        if (mutate) KEEP[i & 63] = { i, t: clock.t };
      }
      return sink;
    };
  }

  it("creaks once as the door trips and plays no more", () => {
    resetDoors();
    resetDoorParts();
    const at = standing();
    const eye = { x: at.x + at.ox * 3, z: at.z + at.oz * 3 };
    const clock = { t: 50 };
    const creaks = { n: 0 };
    const run = frames(at.seed, eye, clock, creaks, false);
    run(50);
    expect(creaks.n).toBe(1);
    clock.t += 1;
    run(50);
    expect(creaks.n, "once").toBe(1);
    expect(doorCount()).toBeGreaterThan(0);
    expect(doorList().some((r) => r.open)).toBe(true);
  });

  it("grows the heap by under 0.5 MB and makes no minor collection in 300,000 frames, far from a door and at it with the leaf swinging", async () => {
    resetDoors();
    resetDoorParts();
    const at = standing();
    const far = { x: at.x + 60, z: at.z };
    const near = { x: at.x + at.ox * 3, z: at.z + at.oz * 3 };
    const clock = { t: 100 };
    const creaks = { n: 0 };
    const shut = frames(at.seed, far, clock, creaks, false);
    const swing = frames(at.seed, near, clock, creaks, false);
    for (let r = 0; r < 6; r++) {
      await cost(shut, 100_000);
      await cost(swing, 100_000);
    }
    const a = await least(shut, 300_000);
    process.stderr.write(`door heap, far: grew ${(a.grew / 1e6).toFixed(3)} MB, ${a.minors} minors\n`);
    expect(a.minors, `far grew ${(a.grew / 1e6).toFixed(3)} MB`).toBe(0);
    expect(a.grew).toBeLessThan(0.5e6);
    // At the door: the clock runs on from a fresh trip, so the share goes from 0 to 1 within the run.
    resetDoors();
    clock.t = 1000;
    const b = await least((n) => swing(n), 300_000);
    process.stderr.write(`door heap, swinging: grew ${(b.grew / 1e6).toFixed(3)} MB, ${b.minors} minors\n`);
    expect(b.minors, `swinging grew ${(b.grew / 1e6).toFixed(3)} MB`).toBe(0);
    expect(b.grew).toBeLessThan(0.5e6);
  }, 240_000);

  it("the ask alone, a record and an integer key, allocates nothing", async () => {
    resetDoors();
    const ask = newDoorAsk();
    const run = (n: number): number => {
      let sink = 0;
      for (let i = 0; i < n; i++) {
        ask.key = 7 + (i & 3);
        ask.d = (i & 7) * 0.5;
        ask.now = 5 + i * 1e-5;
        ask.allow = true;
        if (doorStep(ask)) sink++;
      }
      return sink;
    };
    for (let r = 0; r < 6; r++) await cost(run, 100_000);
    const c = await least(run, 300_000);
    expect(c.minors, `grew ${(c.grew / 1e6).toFixed(3)} MB`).toBe(0);
    expect(c.grew).toBeLessThan(0.5e6);
  }, 240_000);

  it("would see an allocation: the same frames with an object made each fail it", async () => {
    resetDoors();
    resetDoorParts();
    const at = standing();
    const eye = { x: at.x + 60, z: at.z };
    const clock = { t: 100 };
    const made = frames(at.seed, eye, clock, { n: 0 }, true);
    for (let r = 0; r < 4; r++) await cost(made, 100_000);
    const o = await cost(made, 300_000);
    expect(o.grew >= 0.5e6 || o.minors > 0, `an object: grew ${(o.grew / 1e6).toFixed(3)} MB, ${o.minors} minors`).toBe(true);
  }, 240_000);

  it("the place sound's own frame is still free with a door in the list", async () => {
    resetDoors();
    resetDoorParts();
    const at = standing();
    const side = placeSound();
    side.side.unlocked(sideHost(at.x, at.z));
    void createPlaceSound;
    const eye = { x: at.x + 60, z: at.z };
    const clock = { t: 100 };
    const run = (n: number): number => {
      let sink = 0;
      for (let i = 0; i < n; i++) {
        clock.t += 1e-5;
        forestItemsAround(at.seed, eye, 230, items);
        sink += doorsAmong(items, eye, clock);
        side.api.places(at.seed, 12);
      }
      return sink;
    };
    for (let r = 0; r < 6; r++) await cost(run, 100_000);
    const c = await least(run, 300_000);
    expect(c.minors, `grew ${(c.grew / 1e6).toFixed(3)} MB`).toBe(0);
    expect(c.grew).toBeLessThan(0.5e6);
  }, 240_000);
});
