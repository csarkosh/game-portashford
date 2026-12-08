/**
 * When a forest light is out (`game/forest/lightTrip.ts`): out once the eye is within its trip distance, and lit again only beyond its back distance; one never met is lit unless the eye is already inside the trip; at most 512 keys held;
 * nothing allocated by asking about a key already known (a heap test, with a mutant that does allocate to prove it can fail).
 */
import "../../src/terrain.js";
import { readFileSync } from "node:fs";
import v8 from "node:v8";
import vm from "node:vm";
import { PerformanceObserver, constants } from "node:perf_hooks";
import { beforeEach, describe, expect, it } from "vitest";
import { LIGHTS_MOST, lightOut, lightsHeld, resetLights } from "../../src/game/forest/lightTrip.js";

const TRIP = 60;
const BACK = 220;

describe("a light's trip", () => {
  beforeEach(resetLights);

  it("is lit far away, lit just outside the trip, out just inside it", () => {
    expect(lightOut(1, 500, TRIP, BACK)).toBe(false);
    expect(lightOut(1, TRIP + 1, TRIP, BACK)).toBe(false);
    expect(lightOut(1, TRIP - 1, TRIP, BACK)).toBe(true);
  });

  it("stays out as the eye goes away, until it is beyond back, and then is lit again", () => {
    lightOut(2, TRIP - 1, TRIP, BACK);
    expect(lightOut(2, TRIP + 50, TRIP, BACK)).toBe(true);
    expect(lightOut(2, 150, TRIP, BACK)).toBe(true);
    expect(lightOut(2, BACK - 1, TRIP, BACK)).toBe(true);
    expect(lightOut(2, BACK, TRIP, BACK)).toBe(true);
    expect(lightOut(2, BACK + 1, TRIP, BACK)).toBe(false);
    // Lit again: it stays lit as the eye comes back in to just outside the trip, and goes out inside it.
    expect(lightOut(2, 100, TRIP, BACK)).toBe(false);
    expect(lightOut(2, TRIP + 1, TRIP, BACK)).toBe(false);
    expect(lightOut(2, TRIP - 1, TRIP, BACK)).toBe(true);
  });

  it("does not flicker at the boundary: an eye going back and forth across the trip distance is out the whole time", () => {
    lightOut(3, 80, TRIP, BACK);
    let flips = 0;
    let last = lightOut(3, 59, TRIP, BACK);
    for (let k = 0; k < 200; k++) {
      const now = lightOut(3, 59 + (k % 7) * 3, TRIP, BACK);
      if (now !== last) flips++;
      last = now;
    }
    expect(flips).toBe(0);
    expect(last).toBe(true);
  });

  it("puts out a light never met if the eye is already inside the trip (a game begun near a lit place), and lights one never met outside it", () => {
    expect(lightOut(4, 10, TRIP, BACK)).toBe(true);
    expect(lightOut(5, 100, TRIP, BACK)).toBe(false);
    expect(lightOut(6, TRIP, TRIP, BACK)).toBe(false);
  });

  it("keeps its keys apart", () => {
    lightOut(7, 10, TRIP, BACK);
    expect(lightOut(8, 100, TRIP, BACK)).toBe(false);
    expect(lightOut(7, 100, TRIP, BACK)).toBe(true);
  });

  it("holds at most 512 keys, the oldest dropped (a dropped one is met afresh)", () => {
    expect(LIGHTS_MOST).toBe(512);
    for (let k = 0; k < 600; k++) lightOut(1000 + k, 10, TRIP, BACK);
    expect(lightsHeld()).toBe(512);
    // The newest are still out, even far away; the oldest were dropped and are lit when met outside the trip.
    expect(lightOut(1599, 100, TRIP, BACK)).toBe(true);
    expect(lightOut(1000, 100, TRIP, BACK)).toBe(false);
    expect(lightsHeld()).toBe(512);
  });

  it("is cleared by resetLights", () => {
    lightOut(9, 10, TRIP, BACK);
    resetLights();
    expect(lightsHeld()).toBe(0);
    expect(lightOut(9, 100, TRIP, BACK)).toBe(false);
  });
});

v8.setFlagsFromString("--expose_gc");
const gcNow = vm.runInNewContext("gc") as () => void;

/** What `n` calls of `run` cost the heap: the bytes it grew by from a collected heap and the minor collections it made (as `cabinStepsNoAlloc.test.ts` measures it). */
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

describe("the trip's heap", () => {
  const keys = (): { ks: Int32Array; ds: Float64Array } => {
    const ks: number[] = [];
    const ds: number[] = [];
    for (let k = 0; k < 300; k++) {
      ks.push(5_000_000 + k * 977);
      ds.push(k % 3 === 0 ? 20 : k % 3 === 1 ? 140 : 400);
    }
    return { ks: Int32Array.from(ks), ds: Float64Array.from(ds) };
  };

  it("grows the heap by under 0.5 MB and makes no minor collection in 300,000 asks of known keys", async () => {
    resetLights();
    const { ks, ds } = keys();
    const m = ks.length;
    for (let i = 0; i < m; i++) lightOut(ks[i] as number, ds[i] as number, TRIP, BACK);
    const ask = (n: number): number => {
      let sink = 0;
      for (let i = 0; i < n; i++) {
        const j = i % m;
        if (lightOut(ks[j] as number, (ds[j] as number) + (i & 3), TRIP, BACK)) sink += 1;
      }
      return sink;
    };
    for (let r = 0; r < 6; r++) await cost(ask, 100_000);
    const asked = await cost(ask, 300_000);
    process.stderr.write(`light trip heap: asks grew ${(asked.grew / 1e6).toFixed(3)} MB, ${asked.minors} minors\n`);
    expect(asked.minors, `the asks: grew ${(asked.grew / 1e6).toFixed(3)} MB`).toBe(0);
    expect(asked.grew, "the asks").toBeLessThan(0.5e6);
  }, 120_000);

  it("would see an allocation: the same loop over an ask that makes an object fails it", async () => {
    resetLights();
    const { ks, ds } = keys();
    const m = ks.length;
    for (let i = 0; i < m; i++) lightOut(ks[i] as number, ds[i] as number, TRIP, BACK);
    const made = (n: number): number => {
      let sink = 0;
      for (let i = 0; i < n; i++) {
        const j = i % m;
        const o = lightOut(ks[j] as number, ds[j] as number, TRIP, BACK);
        KEEP[i & 63] = { o, at: j * 1.5 };
        sink += o ? 1 : 0;
      }
      return sink;
    };
    for (let r = 0; r < 4; r++) await cost(made, 100_000);
    const o = await cost(made, 300_000);
    expect(o.grew >= 0.5e6 || o.minors > 0, `an object: grew ${(o.grew / 1e6).toFixed(3)} MB, ${o.minors} minors`).toBe(true);
  }, 120_000);
});

describe("the trip's source", () => {
  const SOURCE = readFileSync(new URL("../../src/game/forest/lightTrip.ts", import.meta.url), "utf8");
  it("says its bound and has no per-ask allocation in `lightOut` beyond the first meeting of a key", () => {
    expect(SOURCE).toContain("LIGHTS_MOST");
    // `lightOut` and `lightOutFrom` both end in `turned`, which holds the state's step: all three are looked at.
    for (const [head, least] of [["export function lightOut(", 20], ["export function lightOutFrom(", 100], ["function turned(", 100]] as const) {
      const start = SOURCE.indexOf(head);
      expect(start, head).toBeGreaterThanOrEqual(0);
      const open = SOURCE.indexOf("{\n", start);
      const body = SOURCE.slice(open, SOURCE.indexOf("\n}\n", open));
      expect(body.length, head).toBeGreaterThan(least);
      expect(body, head).not.toMatch(/=>|\bfunction\b|\.\.\.|`/);
    }
  });
});
