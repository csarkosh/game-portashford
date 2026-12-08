/**
 * The hard rule for the mine's ask (`mineNear` of `sim/forest/mineSite.ts` and the `mineStepsNear` / `forestStepsNear` chain of `cabinSteps.ts`): once a cell's site is made, asking nothing allocates, hit or miss, per walker step or terrain
 * sample. Held two ways, as `towerSiteNoAlloc.test.ts` holds the tower's: a source test over the functions, and a heap test (300,000 asks over warmed cells, with the engine's own inlining off so that a fraction handed to a
 * function that is not folded in would show) with mutants that allocate and fail it.
 */
import "../../src/terrain.js";
import { readFileSync } from "node:fs";
import v8 from "node:v8";
import vm from "node:vm";
import { PerformanceObserver, constants } from "node:perf_hooks";
import { describe, expect, it } from "vitest";
import { forestStepsNear, mineStepsNear } from "../../src/sim/forest/cabinSteps.js";
import { MINE_SITE_OK, MINE_SITE_X, MINE_SITE_Z, mineNear, mineSite } from "../../src/sim/forest/mineSite.js";
import { ALL_SEEDS } from "../town/estuaryZones.js";

const SOURCE = readFileSync(new URL("../../src/sim/forest/mineSite.ts", import.meta.url), "utf8");
const STEPS = readFileSync(new URL("../../src/sim/forest/cabinSteps.ts", import.meta.url), "utf8");

function bodyOf(source: string, name: string): string {
  const start = source.indexOf(`export function ${name}(`);
  expect(start, `${name} is in the source`).toBeGreaterThanOrEqual(0);
  const open = source.indexOf("{\n", start);
  const close = source.indexOf("\n}\n", open);
  return source.slice(open, close + 2).replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
}

const OFFENDERS: readonly RegExp[] = [/(=|return|\(|,|:|\?)\s*\{/, /(=|return|\(|,|:|\?)\s*\[/, /\bnew\b/, /=>/, /\bfunction\b/, /\.\.\./, /`/, /\.(set|has|add|map|filter|slice|concat|push|keys|values|entries|forEach|assign|delete)\(|\b(Map|Set|Object|Array|JSON)\b/];

function clean(body: string, callable: ReadonlySet<string>, what: string, least = 100): void {
  expect(body.length).toBeGreaterThan(least);
  for (const re of OFFENDERS) expect(body, `${what}: ${String(re)}`).not.toMatch(re);
  for (const m of body.matchAll(/\b([A-Za-z_][\w.]*)\(/g)) {
    const callee = m[1] as string;
    if (callee === "if" || callee === "for" || callee === "while") continue;
    expect(callable.has(callee), `${what} calls ${callee}`).toBe(true);
  }
}

describe("the mine ask, in source", () => {
  it("mineNear makes no object, array, closure, spread or collection and calls only floor and mineSite", () => {
    clean(bodyOf(SOURCE, "mineNear"), new Set(["floor", "mineSite"]), "mineNear");
  });

  it("mineSite (the pool's hit) calls only heldSite and the cold makeSite", () => {
    clean(bodyOf(SOURCE, "mineSite"), new Set(["heldSite", "makeSite"]), "mineSite", 40);
  });

  it("mineStepsNear makes no object, array, closure, spread or collection and calls only what is listed", () => {
    clean(bodyOf(STEPS, "mineStepsNear"), new Set(["mineNear", "floor", "MINES.get", "entryForMine"]), "mineStepsNear");
  });

  it("forestStepsNear's chain: the glade's miss goes to the tower's ask and then the mine's, and nothing else", () => {
    const body = bodyOf(STEPS, "forestStepsNear");
    expect(body).toMatch(/towerStepsNear\(seed, x, z\) \?\? mineStepsNear\(seed, x, z\)/);
  });

  it("is sound about what it rejects: each offender is found in a sample of source", () => {
    const samples = ["const o = { u };", "const a = [u, z];", "return { u };", "const f = (a) => a;", "const g = new Float64Array(2);", "f(...a);", "m.set(seed);", "const h = function () {};", "const s = `${u}`;"];
    const hits = samples.filter((src) => OFFENDERS.some((re) => re.test(`{\n  ${src}\n}\n`)));
    expect(hits).toEqual(samples);
  });
});

v8.setFlagsFromString("--expose_gc");
// With the optimising compiler's inlining off, a fraction handed to a function, or back by one, is boxed wherever the call is not folded in; what passes here passes whatever the engine decides.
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
const SEED = ALL_SEEDS[1] as number;

/** Whole-number places in a few warmed cells: at mines (hits: the apron, its steps and the cart) and well off them (misses). */
function places(): { xs: Int32Array; zs: Int32Array; hits: number } {
  const xs: number[] = [];
  const zs: number[] = [];
  let hits = 0;
  let mines = 0;
  for (let mi = 0; mi < 12 && mines < 8; mi++) {
    for (let mj = -6; mj < 6 && mines < 8; mj++) {
      const s = mineSite(SEED, mi, mj);
      if (MINE_SITE_OK[s] === 1) mines++;
      const x = MINE_SITE_X[s] as number;
      const z = MINE_SITE_Z[s] as number;
      if (MINE_SITE_OK[s] === 1) {
        for (const [dx, dz] of [[0, 0], [2, 1], [-3, 2], [4, -4], [0, 6], [-5, -5]] as const) {
          xs.push(Math.round(x + dx));
          zs.push(Math.round(z + dz));
          hits++;
        }
      }
      xs.push(Math.round(x + 100), Math.round(x - 300), Math.round(x + 25));
      zs.push(Math.round(z - 80), Math.round(z + 200), Math.round(z));
    }
  }
  return { xs: Int32Array.from(xs), zs: Int32Array.from(zs), hits };
}

describe("the mine ask's heap", () => {
  it("answers hits and misses in the places measured", () => {
    const { xs, zs, hits } = places();
    expect(hits).toBeGreaterThan(10);
    let hit = 0;
    let steps = 0;
    for (let i = 0; i < xs.length; i++) {
      if (mineNear(SEED, xs[i] as number, zs[i] as number)) hit++;
      if (mineStepsNear(SEED, xs[i] as number, zs[i] as number) !== null) steps++;
    }
    expect(hit).toBeGreaterThan(0);
    expect(hit).toBeLessThan(xs.length);
    expect(steps).toBeGreaterThan(0);
  }, 120_000);

  it("grows the heap by under 0.5 MB and makes no minor collection in 300,000 asks of mineNear and 300,000 of forestStepsNear (the cache holds eight)", async () => {
    const { xs, zs } = places();
    const m = xs.length;
    for (let i = 0; i < m; i++) forestStepsNear(SEED, xs[i] as number, zs[i] as number);
    const near = (n: number): number => {
      let sink = 0;
      for (let i = 0; i < n; i++) {
        const j = i % m;
        if (mineNear(SEED, xs[j] as number, zs[j] as number)) sink += 1;
      }
      return sink;
    };
    // Eight mines at most are kept: the asks go to mines of the first eight cells that hold one, so that the steps' cache is not refilled.
    const eight: number[] = [];
    for (let i = 0; i < m && eight.length < 48; i++) if (mineNear(SEED, xs[i] as number, zs[i] as number)) eight.push(i);
    const mm = eight.length;
    expect(mm).toBeGreaterThan(5);
    const chain = (n: number): number => {
      let sink = 0;
      for (let i = 0; i < n; i++) {
        const j = eight[i % mm] as number;
        if (forestStepsNear(SEED, xs[j] as number, zs[j] as number) !== null) sink += 1;
      }
      return sink;
    };
    for (let r = 0; r < 6; r++) {
      await cost(near, 100_000);
      await cost(chain, 100_000);
    }
    const a = await cost(near, 300_000);
    const b = await cost(chain, 300_000);
    process.stderr.write(`mine ask heap: mineNear grew ${(a.grew / 1e6).toFixed(3)} MB, ${a.minors} minors; forestStepsNear at mines grew ${(b.grew / 1e6).toFixed(3)} MB, ${b.minors} minors\n`);
    expect(a.minors, `mineNear grew ${(a.grew / 1e6).toFixed(3)} MB`).toBe(0);
    expect(a.grew).toBeLessThan(0.5e6);
    expect(b.minors, `forestStepsNear grew ${(b.grew / 1e6).toFixed(3)} MB`).toBe(0);
    expect(b.grew).toBeLessThan(0.5e6);
  }, 240_000);

  it("would see an allocation: the same loops over an ask that makes an object or an array fail them", async () => {
    const { xs, zs } = places();
    const m = xs.length;
    for (let i = 0; i < m; i++) forestStepsNear(SEED, xs[i] as number, zs[i] as number);
    const made = (n: number): number => {
      let sink = 0;
      for (let i = 0; i < n; i++) {
        const j = i % m;
        const r = mineNear(SEED, xs[j] as number, zs[j] as number);
        KEEP[i & 63] = { r, at: j * 1.5 };
        sink += r ? 1 : 0;
      }
      return sink;
    };
    const arr = (n: number): number => {
      let sink = 0;
      for (let i = 0; i < n; i++) {
        const j = i % m;
        const s = forestStepsNear(SEED, xs[j] as number, zs[j] as number);
        KEEP[i & 63] = [s, j * 1.5];
        sink += s !== null ? 1 : 0;
      }
      return sink;
    };
    for (let r = 0; r < 4; r++) {
      await cost(made, 100_000);
      await cost(arr, 100_000);
    }
    const o = await cost(made, 300_000);
    const a = await cost(arr, 300_000);
    expect(o.grew >= 0.5e6 || o.minors > 0, `an object: grew ${(o.grew / 1e6).toFixed(3)} MB, ${o.minors} minors`).toBe(true);
    expect(a.grew >= 0.5e6 || a.minors > 0, `an array: grew ${(a.grew / 1e6).toFixed(3)} MB, ${a.minors} minors`).toBe(true);
  }, 240_000);
});
