/**
 * Which of a mine's lamps light the rock (`game/forest/mineInside/lampLight.ts`): the nearest six in order, the steady lamps at exactly 1, a failing one that blinks no more than three times in any second; and that neither `nearestLamps` nor `failingLevel` allocates (a source test and a heap test, proven able to fail).
 */
import { readFileSync } from "node:fs";
import v8 from "node:v8";
import vm from "node:vm";
import { PerformanceObserver, constants } from "node:perf_hooks";
import { describe, expect, it } from "vitest";
import { LAMP_FLOATS, failingCent, failingLevel, nearestLamps } from "../../src/game/forest/mineInside/lampLight.js";

/** An eye for `nearestLamps`: x, y, z and the time. */
const eyeAt = (x: number, y: number, z: number, seconds: number): Float64Array => Float64Array.of(x, y, z, seconds);

const SOURCE = readFileSync(new URL("../../src/game/forest/mineInside/lampLight.ts", import.meta.url), "utf8");
const strip = (s: string): string => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

function bodyOf(source: string, name: string): string {
  const m = new RegExp(`(?:export )?function ${name}\\(`).exec(source);
  expect(m, `${name} is in the source`).not.toBeNull();
  const open = source.indexOf("{\n", (m as RegExpExecArray).index);
  const close = source.indexOf("\n}\n", open);
  return strip(source.slice(open, close + 2));
}

/** Lit lamps at these places along x, each followed by a dead one far off, as every second lamp of a mine is dead. */
const DEAD = { x: 1000, y: 3, z: 0 };
const lit = <T,>(lamps: readonly T[]): (T | typeof DEAD)[] => lamps.flatMap((l) => [l, DEAD]);
const lampsAt = (xs: readonly number[]): { x: number; y: number; z: number }[] => lit(xs.map((x) => ({ x, y: 3, z: 0 })));

describe("the nearest lamps", () => {
  it("lists the six nearest of ten, nearest first, with their levels", () => {
    const list = lampsAt([9, 2, 7, 1, 8, 4, 10, 3, 6, 5]);
    const out = new Float32Array(6 * LAMP_FLOATS);
    const n = nearestLamps(list, eyeAt(0, 3, 0, 1.25), out, 6);
    expect(n).toBe(6);
    const xs: number[] = [];
    for (let i = 0; i < n; i++) xs.push(out[i * LAMP_FLOATS] as number);
    expect(xs).toEqual([1, 2, 3, 4, 5, 6]);
    // The lamp at x = 7 is the third lit one (index 4): a failing one; x = 1 is index 6 and x = 2 index 2: steady.
    expect(out[3]).toBe(1);
    expect(out[LAMP_FLOATS + 3]).toBe(1);
    const seventh = nearestLamps(list, eyeAt(7, 3, 0, 1.25), out, 1);
    expect(seventh).toBe(1);
    expect(out[3]).toBeCloseTo(failingLevel(4, 1.25), 6);
    nearestLamps(list, eyeAt(0, 3, 0, 1.25), out, 6);
    expect(out[2]).toBe(0);
    expect(out[1]).toBe(3);
  });

  it("lists what there is when there are fewer than asked, and respects a smaller ask", () => {
    const out = new Float32Array(24);
    expect(nearestLamps(lampsAt([5, 1, 3]), eyeAt(0, 3, 0, 0), out, 6)).toBe(3);
    expect([out[0], out[4], out[8]]).toEqual([1, 3, 5]);
    expect(nearestLamps(lampsAt([]), eyeAt(0, 0, 0, 0), out, 6)).toBe(0);
    expect(nearestLamps(lampsAt([5, 1, 3, 2]), eyeAt(0, 3, 0, 0), out, 2)).toBe(2);
    expect([out[0], out[4]]).toEqual([1, 2]);
  });

  it("lists the one dead lamp that has come on, burning, among the lit ones", () => {
    const out = new Float32Array(24);
    // Lamps at 0, 1 (dead), 2, 3 (dead) along x from lampsAt's own lit-then-dead pairs: the dead lamp at index 1 is far off, so name a real dead one.
    const list = [{ x: 1, y: 3, z: 0 }, { x: 2, y: 3, z: 0 }, { x: 9, y: 3, z: 0 }, { x: 10, y: 3, z: 0 }];
    expect(nearestLamps(list, eyeAt(0, 3, 0, 0), out, 6)).toBe(2);
    expect(nearestLamps(list, eyeAt(0, 3, 0, 0), out, 6, 1)).toBe(3);
    expect([out[0], out[4], out[8]]).toEqual([1, 2, 9]);
    expect(out[7]).toBe(1);
    // A lit lamp named as the extra one is not listed twice.
    expect(nearestLamps(list, eyeAt(0, 3, 0, 0), out, 6, 2)).toBe(2);
  });

  it("counts height and depth in the distance", () => {
    const out = new Float32Array(24);
    const list = lit([{ x: 0, y: 10, z: 0 }, { x: 0, y: 3, z: 4 }, { x: 5, y: 3, z: 0 }]);
    nearestLamps(list, eyeAt(0, 3, 0, 0), out, 6);
    expect([out[2], out[6], out[10]]).toEqual([4, 0, 0]);
    expect([out[1], out[5], out[9]]).toEqual([3, 3, 10]);
  });
});

describe("a lamp's level", () => {
  it("is exactly 1 for every lamp but the failing ones", () => {
    for (let i = 0; i < 2000; i++) {
      const t = i * 0.0371;
      for (let index = 0; index < 20; index++) if (index % 10 !== 4) expect(failingLevel(index, t)).toBe(index % 2 === 1 ? 0 : 1);
    }
  });

  it("is a failing lamp's blinking: some below half, mostly 0.9 or more, and three drops a second at the most", () => {
    for (const index of [4, 14, 24, 54]) {
      const v: number[] = [];
      for (let i = 0; i < 120 * 60; i++) v.push(failingLevel(index, i / 60));
      expect(Math.min(...v), `lamp ${index}`).toBeLessThan(0.5);
      expect(v.filter((x) => x >= 0.9).length / v.length, `lamp ${index}`).toBeGreaterThan(0.6);
      for (const x of v) {
        expect(x).toBeGreaterThanOrEqual(0);
        expect(x).toBeLessThanOrEqual(1);
      }
      // Drops (runs below half) in each sliding second: the count of run starts in the window, plus one for a run already under way at its first sample.
      const starts = new Int32Array(v.length + 1);
      for (let i = 0; i < v.length; i++) starts[i + 1] = (starts[i] as number) + ((v[i] as number) < 0.5 && (i === 0 || (v[i - 1] as number) >= 0.5) ? 1 : 0);
      for (let w = 0; w + 60 <= v.length; w++) {
        const inside = (starts[w + 60] as number) - (starts[w + 1] as number);
        const carried = (v[w] as number) < 0.5 ? 1 : 0;
        expect(inside + carried, `lamp ${index} from sample ${w}`).toBeLessThanOrEqual(3);
      }
    }
  });
});

describe("the lamp light, in source", () => {
  it("nearestLamps and failingLevel make nothing", () => {
    for (const name of ["nearestLamps", "failingLevel", "hash2"]) {
      const body = bodyOf(SOURCE, name);
      expect(body.length, name).toBeGreaterThan(60);
      for (const re of [/\bnew\b/, /=>/, /\bfunction\b/, /\.\.\./, /`/, /(=|return|\(|,|:|\?)\s*\[/, /(=|return|\(|,|:|\?)\s*\{/, /\.(map|filter|slice|concat|push|forEach|assign)\(|\b(Math\.random|Date|Map|Set|Object|Array|JSON)\b/]) expect(body, `${name} ${String(re)}`).not.toMatch(re);
    }
  });
});

v8.setFlagsFromString("--expose_gc");
v8.setFlagsFromString("--no-turbo-inlining");
const gcNow = vm.runInNewContext("gc") as () => void;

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
const KEEP: unknown[] = new Array(64).fill(null);
const LIST = lampsAt(Array.from({ length: 40 }, (_, i) => (i * 7) % 40));
const OUT = new Float32Array(24);

const EYE = new Float64Array(4);

function loop(mutant: boolean): (n: number) => number {
  return (n) => {
    let sink = 0;
    for (let i = 0; i < n; i++) {
      EYE[0] = (i % 40) + 0.5;
      EYE[1] = 3;
      EYE[3] = i * 0.01;
      sink += nearestLamps(LIST, EYE, OUT, 6);
      sink += failingCent(i % 20, (i / 100) | 0, (i * 15 / 100) | 0, (i * 23 / 1000) | 0);
      if (mutant) KEEP[i & 63] = i + 0.5;
    }
    return sink;
  };
}

describe("the lamp light, in the heap", () => {
  it("allocates nothing in 300,000 calls of each", async () => {
    const run = loop(false);
    for (let r = 0; r < 8; r++) await cost(run, 100_000);
    const o = await cost(run, 300_000);
    expect(o.minors, `grew ${(o.grew / 1e6).toFixed(3)} MB`).toBe(0);
    expect(o.grew).toBeLessThan(0.5e6);
  }, 300_000);

  it("would see an allocation (a mutant that boxes a number per call fails)", async () => {
    const run = loop(true);
    for (let r = 0; r < 4; r++) await cost(run, 100_000);
    const o = await cost(run, 300_000);
    expect(o.grew >= 0.5e6 || o.minors > 0).toBe(true);
  }, 300_000);
});
