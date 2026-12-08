/**
 * The hard rule for the lit places' sounds (`game/forest/placeSound.ts`): nothing allocated per frame. Held two ways, as `towerSiteNoAlloc.test.ts` holds the tower's ask: a source test over `heardLights`, `lightsLit` and the per-frame
 * `hear`, and a heap test (300,000 frames of `hear` standing in a real forest at night, its emitters already started, grow the heap under 0.5 MB with no minor collection) with a mutant that allocates and fails it.
 */
import "../../src/terrain.js";
import { readFileSync } from "node:fs";
import v8 from "node:v8";
import vm from "node:vm";
import { PerformanceObserver, constants } from "node:perf_hooks";
import { describe, expect, it } from "vitest";
import { cabinPlan } from "../../src/sim/forest/cabin.js";
import { cabinLight, tableLight } from "../../src/game/forest/lights.js";
import { tablePlan } from "../../src/sim/forest/table.js";
import { createPlaceSound, heardLights, placeSound } from "../../src/game/forest/placeSound.js";
import { forestLightsAround, forestMineItemsNear, type ForestItem, type MineItem } from "../../src/game/forest/placeParts.js";
import { manyMines } from "./mines.js";
import { resetLights } from "../../src/game/forest/lightTrip.js";
import type { ForestLight } from "../../src/game/forest/lights.js";
import { ALL_SEEDS } from "../town/estuaryZones.js";

const SOURCE = readFileSync(new URL("../../src/game/forest/placeSound.ts", import.meta.url), "utf8");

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

/** The per-frame method of the side's api. */
function placesBody(source: string): string {
  const head = source.indexOf("places(seed, hour) {");
  expect(head, "places is in the source").toBeGreaterThanOrEqual(0);
  const start = head + "places(seed, hour) {".length;
  const end = source.indexOf("\n      },", start);
  expect(end).toBeGreaterThan(start);
  return strip(source.slice(start, end));
}

/** The per-frame method inside `createPlaceSound` (`listen`; `hear` hands it a scratch record). */
function hearBody(source: string): string {
  const head = source.indexOf("listen(seed, ear, hour) {");
  expect(head, "hear is in the source").toBeGreaterThanOrEqual(0);
  const start = head + "listen(seed, ear, hour) {".length;
  const end = source.indexOf("\n    },\n    dispose", start);
  expect(end).toBeGreaterThan(start);
  return strip(source.slice(start, end));
}

const OFFENDERS: readonly RegExp[] = [/(=|return|\(|,|:|\?)\s*\{/, /(=|return|\(|,|:|\?)\s*\[/, /\bnew\b/, /=>/, /\bfunction\b/, /\.\.\./, /`/, /\.(set|has|add|map|filter|slice|concat|push|keys|values|entries|forEach|assign|delete)\(|\b(Map|Set|Object|Array|JSON)\b/];

function clean(body: string, callable: ReadonlySet<string>, what: string): void {
  expect(body.length).toBeGreaterThan(100);
  for (const re of OFFENDERS) expect(body, `${what}: ${String(re)}`).not.toMatch(re);
  for (const m of body.matchAll(/\b([A-Za-z_][\w.]*)\(/g)) {
    const callee = m[1] as string;
    if (callee === "if" || callee === "for" || callee === "while") continue;
    expect(callable.has(callee), `${what} calls ${callee}`).toBe(true);
  }
}

describe("the places' sounds, in source", () => {
  it("heardAround makes no object, array, closure, spread or collection and calls only Math.sqrt, and heardLights only it", () => {
    clean(bodyOf(SOURCE, "heardAround"), new Set(["Math.sqrt"]), "heardAround");
    const small = bodyOf(SOURCE, "heardLights");
    for (const re of OFFENDERS) expect(small, String(re)).not.toMatch(re);
    expect(small).toMatch(/heardAround\(/);
  });

  it("lightsLit calls only wrapHour", () => {
    clean(bodyOf(SOURCE, "lightsLit"), new Set(["wrapHour"]), "lightsLit");
  });

  it("places reads the ear and calls only hear", () => {
    const body = placesBody(SOURCE);
    for (const re of OFFENDERS) expect(body, String(re)).not.toMatch(re);
    expect(body).toMatch(/sound\.listen\(/);
  });

  it("hear makes nothing and calls only what is listed", () => {
    clean(hearBody(SOURCE), new Set(["lightsLit", "stopAll", "forestVoicesAround", "heardAround", "free", "begin", "tune"]), "hear");
  });
});

v8.setFlagsFromString("--expose_gc");
// Measured with the optimising compiler's inlining off: a fraction handed to a function, or back by one, is boxed wherever a call is not inlined, and a busy runner inlines less (5.4 MB in 300,000 frames, on a clean main,
// 2026-12-07). With inlining off every such call shows, so what passes here passes whatever the engine decides.
v8.setFlagsFromString("--no-turbo-inlining");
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

/** A seed and a standing place 60 m from a lit cabin's window, found by scanning cells. */
function standing(): { seed: number; x: number; z: number } {
  for (const seed of ALL_SEEDS) {
    for (let i = 0; i < 16; i++) {
      for (let j = -16; j < 16; j++) {
        const plan = cabinPlan(seed, i, j);
        if (plan === null) continue;
        const l = cabinLight(plan, seed, i, j);
        if (l !== null) return { seed, x: l.x + 60, z: l.z };
      }
    }
  }
  throw new Error("no lit cabin found");
}

/** A seed and a standing place 60 m from a table's lamp (lit, the eye out of its trip distance), with no lit cabin or camp within the eye's reach: by scanning cells. */
function standingByATable(): { seed: number; x: number; z: number } {
  for (const seed of ALL_SEEDS) {
    for (let i = 0; i < 16; i++) {
      for (let j = -16; j < 16; j++) {
        const plan = tablePlan(seed, i, j);
        if (plan === null) continue;
        const l = tableLight(plan, seed, i, j);
        const items: ForestItem[] = [];
        const towers: ForestLight[] = [];
        const near: ForestLight[] = [];
        resetLights();
        forestLightsAround(seed, { x: l.x + 60, z: l.z }, 220, items, towers, near);
        resetLights();
        if (near.length === 1 && near[0]?.kind === 4) return { seed, x: l.x + 60, z: l.z };
      }
    }
  }
  throw new Error("no table standing alone found");
}

function fakeBus(): { started: number; stopped: number; loopEmitter: (...a: unknown[]) => unknown } {
  const bus = {
    started: 0,
    stopped: 0,
    loopEmitter: (): unknown => {
      bus.started++;
      return { move: (): void => {}, setGain: (): void => {}, stop: (): void => { bus.stopped++; } };
    },
  };
  return bus;
}

/** A host the side can stand on: nodes that do nothing, an ear set where the test says. */
function sideHost(x: number, z: number): never {
  const param = (): object => ({ value: 0, setTargetAtTime(): void {} });
  const node = (): object => ({ gain: param(), frequency: param(), Q: param(), positionX: param(), positionY: param(), positionZ: param(), connect(): void {}, disconnect(): void {}, start(): void {}, stop(): void {} });
  const ctx = { currentTime: 0, sampleRate: 8000, createGain: node, createPanner: node, createOscillator: node, createBiquadFilter: node, createBufferSource: node, createBuffer: (_c: number, n: number): object => ({ getChannelData: () => new Float32Array(n) }) };
  return { ctx, world: {}, ear: { x, y: 0, z: -z, fx: 0, fy: 0, fz: -1, ux: 0, uy: 1, uz: 0 } } as never;
}

describe("the places' sounds' heap", () => {
  it("hears a lit cabin by night, and nothing by day", () => {
    const at = standing();
    const bus = fakeBus();
    const s = createPlaceSound(bus as never);
    s.hear(at.seed, at.x, 0, at.z, 12);
    expect(bus.started).toBe(0);
    s.hear(at.seed, at.x, 0, at.z, 23);
    expect(bus.started).toBeGreaterThan(0);
    s.dispose();
    expect(bus.stopped).toBe(bus.started);
  });

  it("grows the heap by under 0.5 MB and makes no minor collection in 300,000 frames", async () => {
    const at = standing();
    const bus = fakeBus();
    const s = createPlaceSound(bus as never);
    for (let i = 0; i < 20; i++) s.hear(at.seed, at.x, 0, at.z, 23);
    const startedBefore = bus.started;
    expect(startedBefore).toBeGreaterThan(0);
    const { seed, x, z } = at;
    const side = placeSound();
    side.api.places(seed, 23);
    side.side.unlocked(sideHost(x, z));
    const frame = (n: number): number => {
      let sink = 0;
      for (let i = 0; i < n; i++) {
        // Only the side's own call, as a frame makes it: whole numbers in, the ear read in place. A fraction handed straight to `hear` from here is boxed whenever the engine does not inline it, which a busy runner decides otherwise.
        side.api.places(seed, 23);
        sink += 1;
      }
      return sink;
    };
    for (let r = 0; r < 6; r++) await cost(frame, 100_000);
    const heard = await least(frame, 300_000);
    process.stderr.write(`place sound heap: grew ${(heard.grew / 1e6).toFixed(3)} MB, ${heard.minors} minors\n`);
    expect(bus.started, "no emitter began or ended while standing still").toBe(startedBefore);
    expect(heard.minors, `grew ${(heard.grew / 1e6).toFixed(3)} MB`).toBe(0);
    expect(heard.grew).toBeLessThan(0.5e6);
  }, 240_000);

  it("starts no emitter for a table's lamp, and grows the heap by under 0.5 MB with no minor collection in 300,000 frames standing 60 m from one, lit, at night", async () => {
    const at = standingByATable();
    const bus = fakeBus();
    const s = createPlaceSound(bus as never);
    for (let i = 0; i < 20; i++) s.hear(at.seed, at.x, 0, at.z, 23);
    expect(bus.started, "a table's lamp is never heard").toBe(0);
    const { seed, x, z } = at;
    const side = placeSound();
    side.api.places(seed, 23);
    side.side.unlocked(sideHost(x, z));
    const frame = (n: number): number => {
      let sink = 0;
      for (let i = 0; i < n; i++) {
        side.api.places(seed, 23);
        sink += 1;
      }
      return sink;
    };
    for (let r = 0; r < 6; r++) await cost(frame, 100_000);
    const heard = await least(frame, 300_000);
    process.stderr.write(`table sound heap: grew ${(heard.grew / 1e6).toFixed(3)} MB, ${heard.minors} minors\n`);
    expect(bus.started).toBe(0);
    expect(heard.minors, `grew ${(heard.grew / 1e6).toFixed(3)} MB`).toBe(0);
    expect(heard.grew).toBeLessThan(0.5e6);
    resetLights();
  }, 240_000);

  it("heardLights alone allocates nothing", async () => {
    const out: (import("../../src/game/forest/lights.js").ForestLight | null)[] = [null, null, null];
    const l = (kind: 1 | 2 | 3 | 4 | 5, x: number, key: number) => ({ key, kind, x, y: 0, z: 0, trip: 1, back: 2, cabin: null, camp: null, tower: null, table: null });
    // A table's lamp (kind 4, range 0) is among them: asked every frame and never taken.
    const lights = [l(1, 90, 1), l(2, 20, 2), l(3, 200, 3), l(4, 0, 6), l(1, 50, 4), l(4, 30, 7), l(2, 70, 5), l(5, 10, -2), l(5, 30, -3)];
    const run = (n: number): number => {
      let sink = 0;
      for (let i = 0; i < n; i++) sink += heardLights(lights, 9, i & 3, 0, true, out);
      return sink;
    };
    for (let r = 0; r < 6; r++) await cost(run, 100_000);
    const c = await least(run, 300_000);
    expect(c.minors, `grew ${(c.grew / 1e6).toFixed(3)} MB`).toBe(0);
    expect(c.grew).toBeLessThan(0.5e6);
  }, 120_000);

  it("hears a mine at any hour: by day and by night the same emitter, 20 m from its sill, and begins and ends none while standing still", async () => {
    const m = manyMines()[0] as ReturnType<typeof manyMines>[number];
    const items: MineItem[] = [];
    for (let k = 0; k < 4; k++) forestMineItemsNear(m.seed, m.plan.x + 20, m.plan.z, 800, items);
    for (const hour of [12, 23]) {
      const bus = fakeBus();
      const s = createPlaceSound(bus as never);
      resetLights();
      for (let i = 0; i < 20; i++) s.hear(m.seed, m.plan.x + 20, 0, m.plan.z, hour);
      expect(bus.started, `at ${hour} h`).toBeGreaterThan(0);
      s.dispose();
      expect(bus.stopped).toBe(bus.started);
    }
  });

  it("grows the heap by under 0.5 MB and makes no minor collection in 300,000 frames standing 20 m from a mine, by day and by night", async () => {
    const m = manyMines()[0] as ReturnType<typeof manyMines>[number];
    const items: MineItem[] = [];
    for (let k = 0; k < 4; k++) forestMineItemsNear(m.seed, m.plan.x + 20, m.plan.z, 800, items);
    for (const hour of [12, 23]) {
      const bus = fakeBus();
      resetLights();
      const side = placeSound();
      side.api.places(m.seed, hour);
      side.side.unlocked(sideHost(m.plan.x + 20, m.plan.z));
      const frame = (n: number): number => {
        let sink = 0;
        for (let i = 0; i < n; i++) {
          side.api.places(m.seed, hour);
          sink += 1;
        }
        return sink;
      };
      for (let r = 0; r < 6; r++) await cost(frame, 100_000);
      const heard = await least(frame, 300_000);
      process.stderr.write(`mine sound heap (${hour} h): grew ${(heard.grew / 1e6).toFixed(3)} MB, ${heard.minors} minors\n`);
      expect(heard.minors, `grew ${(heard.grew / 1e6).toFixed(3)} MB`).toBe(0);
      expect(heard.grew).toBeLessThan(0.5e6);
      void bus;
      resetLights();
    }
  }, 480_000);

  it("would see an allocation by a mine: the same frames over a hear that makes an object fail them", async () => {
    const m = manyMines()[0] as ReturnType<typeof manyMines>[number];
    const items: MineItem[] = [];
    for (let k = 0; k < 4; k++) forestMineItemsNear(m.seed, m.plan.x + 20, m.plan.z, 800, items);
    const side = placeSound();
    side.side.unlocked(sideHost(m.plan.x + 20, m.plan.z));
    const made = (n: number): number => {
      let sink = 0;
      for (let i = 0; i < n; i++) {
        side.api.places(m.seed, 12);
        KEEP[i & 63] = { i };
        sink += 1;
      }
      return sink;
    };
    for (let r = 0; r < 4; r++) await cost(made, 100_000);
    const o = await cost(made, 300_000);
    expect(o.grew >= 0.5e6 || o.minors > 0, `an object: grew ${(o.grew / 1e6).toFixed(3)} MB, ${o.minors} minors`).toBe(true);
  }, 240_000);

  it("would see an allocation: the same frames over a hear that makes an object fail it", async () => {
    const at = standing();
    const s = createPlaceSound(fakeBus() as never);
    for (let i = 0; i < 20; i++) s.hear(at.seed, at.x, 0, at.z, 23);
    const { seed, x, z } = at;
    const side = placeSound();
    side.side.unlocked(sideHost(x, z));
    const made = (n: number): number => {
      let sink = 0;
      for (let i = 0; i < n; i++) {
        side.api.places(seed, 23);
        KEEP[i & 63] = { i, x };
        sink += 1;
      }
      return sink;
    };
    for (let r = 0; r < 4; r++) await cost(made, 100_000);
    const o = await cost(made, 300_000);
    expect(o.grew >= 0.5e6 || o.minors > 0, `an object: grew ${(o.grew / 1e6).toFixed(3)} MB, ${o.minors} minors`).toBe(true);
  }, 120_000);
});
