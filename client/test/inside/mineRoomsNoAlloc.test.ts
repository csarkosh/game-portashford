/**
 * The hard rule for a mine's door (`mineDoorAt` of `sim/inside/mineRooms.ts`): once the hull's mine cell's room is made, asking allocates nothing, at the door or away from it, in a cell with a mine or with none. Held two ways, as the mine's ask
 * (`forest/mineSiteNoAlloc.test.ts`) is: a source test over the function, and a heap test (300,000 asks over warmed cells, the engine's inlining off so that a fraction handed to a function not folded in would show), proven able to fail by a
 * copy of the function that makes one object a call.
 */
import "../../src/terrain.js";
import { PLAYER_HALF } from "@csarkosh/engine/sim/constants";
import { readFileSync } from "node:fs";
import v8 from "node:v8";
import vm from "node:vm";
import { PerformanceObserver, constants } from "node:perf_hooks";
import { describe, expect, it } from "vitest";
import { minePlan } from "../../src/sim/forest/mine.js";
import { MINE_CELL, MINE_SITE_OK, mineSite } from "../../src/sim/forest/mineSite.js";
import { FOREST_ORIGIN_X } from "../../src/sim/forest/tunables.js";
import { fromRoom, type InsideRoom } from "../../src/sim/inside/rooms.js";
import { minePlaceOf, mineDoorAt, mineRoomOf } from "../../src/sim/inside/mineRooms.js";

const SOURCE = readFileSync(new URL("../../src/sim/inside/mineRooms.ts", import.meta.url), "utf8");

/** The body of `export function name(...)`, with its comments taken out: from its first brace to the closing brace in column 0. */
function bodyOf(source: string, name: string): string {
  const start = source.indexOf(`export function ${name}(`);
  expect(start, `${name} is in the source`).toBeGreaterThanOrEqual(0);
  const open = source.indexOf("{\n", start);
  const close = source.indexOf("\n}\n", open);
  return source.slice(open, close + 2).replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
}

const OFFENDERS: readonly RegExp[] = [/(=|return|\(|,|:|\?)\s*\{/, /(=|return|\(|,|:|\?)\s*\[/, /\bnew\b/, /=>/, /\bfunction\b/, /\.\.\./, /`/, /\.(get|set|has|add|map|filter|slice|concat|push|keys|values|entries|forEach|assign|delete)\(|\b(Map|Set|Object|Array|JSON)\b/];

describe("the mine's door, in source", () => {
  it("mineDoorAt makes no object, array, closure, spread or collection and calls only floor, abs and mineRoomOf", () => {
    const body = bodyOf(SOURCE, "mineDoorAt");
    expect(body.length).toBeGreaterThan(300);
    for (const re of OFFENDERS) expect(body, String(re)).not.toMatch(re);
    for (const m of body.matchAll(/\b([A-Za-z_][\w.]*)\(/g)) {
      const callee = m[1] as string;
      if (callee === "if" || callee === "for" || callee === "while") continue;
      expect(["floor", "abs", "mineRoomOf"].includes(callee), `mineDoorAt calls ${callee}`).toBe(true);
    }
  });

  it("is sound about what it rejects: each offender is found in a sample of source", () => {
    const samples = ["const o = { u };", "const a = [u, z];", "return { u };", "const f = (a) => a;", "const g = new Float64Array(2);", "f(...a);", "m.set(seed);", "const h = function () {};", "const s = `${u}`;"];
    const hits = samples.filter((src) => OFFENDERS.some((re) => re.test(`{\n  ${src}\n}\n`)));
    expect(hits).toEqual(samples);
  });
});

v8.setFlagsFromString("--expose_gc");
// The engine's inlining off, so that a fraction handed to a function that is not folded in is boxed in every run, not in some.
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
  // The collection just asked for is not this run's: its records are taken out before the count starts.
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

/** Places to ask: at an open mine's boards and a few metres from them, and in cells with no mine (made before the loops). */
function places(): { x: Float64Array; y: Float64Array; z: Float64Array; rooms: InsideRoom[] } {
  const xs: number[] = [];
  const ys: number[] = [];
  const zs: number[] = [];
  const rooms: InsideRoom[] = [];
  let found = 0;
  for (let mj = -8; mj < 8 && found < 4; mj++) {
    for (let mi = 0; mi < 16 && found < 4; mi++) {
      if (MINE_SITE_OK[mineSite(SEED, mi, mj)] !== 1) continue;
      const plan = minePlan(SEED, mi, mj);
      if (plan === null || plan.closure !== 0) continue;
      const room = mineRoomOf(SEED, minePlaceOf(mi, mj));
      if (room === undefined) continue;
      found++;
      rooms.push(room);
      for (const [s, d] of [[room.doorS, -0.46], [room.doorS + 0.3, -1], [room.doorS + 3, -0.46], [room.doorS, -4], [room.doorS - 0.2, 0.2]] as const) {
        const p = fromRoom(room, s, d);
        xs.push(p.x);
        ys.push(room.streetY + PLAYER_HALF.y + 0.2);
        zs.push(p.z);
      }
    }
  }
  // Cells with no mine (or a gated one): asked once to be made known, then asked in the loop.
  for (let mi = 0; mi < 6; mi++) {
    for (const mj of [-20, -19, 30]) {
      if (MINE_SITE_OK[mineSite(SEED, mi, mj)] === 1) continue;
      xs.push(FOREST_ORIGIN_X + MINE_CELL * mi + 500.5);
      ys.push(40.25);
      zs.push(MINE_CELL * mj + 500.5);
    }
  }
  return { x: Float64Array.from(xs), y: Float64Array.from(ys), z: Float64Array.from(zs), rooms };
}

describe("the mine's door, on the heap", () => {
  it("answers at the doors and away from them", () => {
    const { x, y, z, rooms } = places();
    expect(rooms.length).toBe(4);
    const pos = { x: 0, y: 0, z: 0 };
    let at = 0;
    let away = 0;
    for (let i = 0; i < x.length; i++) {
      pos.x = x[i] as number;
      pos.y = y[i] as number;
      pos.z = z[i] as number;
      if (mineDoorAt(SEED, pos) !== undefined) at++;
      else away++;
    }
    expect(at).toBeGreaterThanOrEqual(8);
    expect(away).toBeGreaterThanOrEqual(8);
  });

  it("grows the heap by under 0.5 MB and makes no minor collection in 300,000 asks, as the same loop over a copy that makes an object a call fails", async () => {
    const { x, y, z } = places();
    const m = x.length;
    const ask = (n: number): number => {
      const pos = { x: 0, y: 0, z: 0 };
      let sink = 0;
      for (let i = 0; i < n; i++) {
        const j = i % m;
        pos.x = x[j] as number;
        pos.y = y[j] as number;
        pos.z = z[j] as number;
        if (mineDoorAt(SEED, pos) !== undefined) sink += 1;
      }
      return sink;
    };
    const loopOnly = (n: number): number => {
      const pos = { x: 0, y: 0, z: 0 };
      let sink = 0;
      for (let i = 0; i < n; i++) {
        const j = i % m;
        pos.x = x[j] as number;
        pos.y = y[j] as number;
        pos.z = z[j] as number;
        sink += pos.x > pos.z ? -1 : 0;
      }
      return sink;
    };
    // The proof it can fail: the same asks, with an object kept per call.
    const made = (n: number): number => {
      const pos = { x: 0, y: 0, z: 0 };
      let sink = 0;
      for (let i = 0; i < n; i++) {
        const j = i % m;
        pos.x = x[j] as number;
        pos.y = y[j] as number;
        pos.z = z[j] as number;
        const room = mineDoorAt(SEED, pos);
        KEEP[i & 63] = { room, at: pos.x * 1.5, up: pos.y };
        if (room !== undefined) sink += 1;
      }
      return sink;
    };
    for (let r = 0; r < 6; r++) {
      await cost(ask, 100_000);
      await cost(loopOnly, 100_000);
    }
    const bare = await cost(loopOnly, 300_000);
    const asked = await cost(ask, 300_000);
    expect(bare.minors, `the loop alone: grew ${(bare.grew / 1e6).toFixed(3)} MB`).toBe(0);
    expect(asked.minors, `mineDoorAt: grew ${(asked.grew / 1e6).toFixed(3)} MB`).toBe(0);
    expect(asked.grew, `mineDoorAt (the loop alone grew ${(bare.grew / 1e6).toFixed(3)} MB)`).toBeLessThan(0.5e6);
    for (let r = 0; r < 4; r++) await cost(made, 100_000);
    const o = await cost(made, 300_000);
    expect(o.grew >= 0.5e6 || o.minors > 0, `an object a call: grew ${(o.grew / 1e6).toFixed(3)} MB, ${o.minors} minors`).toBe(true);
  }, 120_000);
});
