/**
 * The hard rule for the tower's ask (`towerNear` of `sim/forest/towerSite.ts`): once a cell's site is made, asking nothing allocates, hit or miss. Held two ways, as `cabinStepsNoAlloc.test.ts` holds the glade's: a source test
 * over the function, and a heap test (300,000 asks over warmed cells grow the heap under 0.5 MB with no minor collection) with a mutant that allocates and fails it.
 */
import "../../src/terrain.js";
import { readFileSync } from "node:fs";
import v8 from "node:v8";
import vm from "node:vm";
import { PerformanceObserver, constants } from "node:perf_hooks";
import { describe, expect, it } from "vitest";
import { SITE_OK, SITE_X, SITE_Z, towerNear, towerSite } from "../../src/sim/forest/towerSite.js";
import { ALL_SEEDS } from "../town/estuaryZones.js";

const SOURCE = readFileSync(new URL("../../src/sim/forest/towerSite.ts", import.meta.url), "utf8");

function bodyOf(source: string, name: string): string {
  const start = source.indexOf(`export function ${name}(`);
  expect(start, `${name} is in the source`).toBeGreaterThanOrEqual(0);
  const open = source.indexOf("{\n", start);
  const close = source.indexOf("\n}\n", open);
  return source.slice(open, close + 2).replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
}

const OFFENDERS: readonly RegExp[] = [/(=|return|\(|,|:|\?)\s*\{/, /(=|return|\(|,|:|\?)\s*\[/, /\bnew\b/, /=>/, /\bfunction\b/, /\.\.\./, /`/, /\.(set|has|add|map|filter|slice|concat|push|keys|values|entries|forEach|assign|delete)\(|\b(Map|Set|Object|Array|JSON)\b/];
const CALLABLE = new Set(["floor", "towerSite"]);

describe("the tower ask, in source", () => {
  it("makes no object, array, closure, spread or collection and calls only what is listed", () => {
    const body = bodyOf(SOURCE, "towerNear");
    expect(body.length).toBeGreaterThan(100);
    for (const re of OFFENDERS) expect(body, String(re)).not.toMatch(re);
    for (const m of body.matchAll(/\b([A-Za-z_][\w.]*)\(/g)) {
      const callee = m[1] as string;
      if (callee === "if" || callee === "for" || callee === "while") continue;
      expect(CALLABLE.has(callee), `towerNear calls ${callee}`).toBe(true);
    }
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
const SEED = ALL_SEEDS[1] as number;

/** Places in a few warmed cells: at towers (hits) and 100 m off them (misses). */
function places(): { xs: Float64Array; zs: Float64Array } {
  const xs: number[] = [];
  const zs: number[] = [];
  for (let ti = 0; ti < 4; ti++) for (let tj = -2; tj < 1; tj++) {
    const s = towerSite(SEED, ti, tj);
    const x = SITE_X[s] as number;
    const z = SITE_Z[s] as number;
    if (SITE_OK[s] === 1) {
      xs.push(x + 2, x - 6, x);
      zs.push(z, z + 5, z + 1);
    }
    xs.push(x + 100, x - 300);
    zs.push(z - 80, z + 200);
  }
  return { xs: Float64Array.from(xs), zs: Float64Array.from(zs) };
}

describe("the tower ask's heap", () => {
  it("answers hits and misses in the places measured", () => {
    const { xs, zs } = places();
    let hit = 0;
    for (let i = 0; i < xs.length; i++) if (towerNear(SEED, xs[i] as number, zs[i] as number)) hit++;
    expect(hit).toBeGreaterThan(0);
    expect(hit).toBeLessThan(xs.length);
  }, 120_000);

  it("grows the heap by under 0.5 MB and makes no minor collection in 300,000 asks", async () => {
    const { xs, zs } = places();
    const m = xs.length;
    for (let i = 0; i < m; i++) towerNear(SEED, xs[i] as number, zs[i] as number);
    const ask = (n: number): number => {
      let sink = 0;
      for (let i = 0; i < n; i++) {
        const j = i % m;
        if (towerNear(SEED, xs[j] as number, zs[j] as number)) sink += 1;
      }
      return sink;
    };
    for (let r = 0; r < 6; r++) await cost(ask, 100_000);
    const asked = await cost(ask, 300_000);
    process.stderr.write(`tower ask heap: grew ${(asked.grew / 1e6).toFixed(3)} MB, ${asked.minors} minors\n`);
    expect(asked.minors, `grew ${(asked.grew / 1e6).toFixed(3)} MB`).toBe(0);
    expect(asked.grew).toBeLessThan(0.5e6);
  }, 120_000);

  it("would see an allocation: the same loop over an ask that makes an object fails it", async () => {
    const { xs, zs } = places();
    const m = xs.length;
    for (let i = 0; i < m; i++) towerNear(SEED, xs[i] as number, zs[i] as number);
    const made = (n: number): number => {
      let sink = 0;
      for (let i = 0; i < n; i++) {
        const j = i % m;
        const r = towerNear(SEED, xs[j] as number, zs[j] as number);
        KEEP[i & 63] = { r, at: j * 1.5 };
        sink += r ? 1 : 0;
      }
      return sink;
    };
    for (let r = 0; r < 4; r++) await cost(made, 100_000);
    const o = await cost(made, 300_000);
    expect(o.grew >= 0.5e6 || o.minors > 0, `an object: grew ${(o.grew / 1e6).toFixed(3)} MB, ${o.minors} minors`).toBe(true);
  }, 120_000);
});
