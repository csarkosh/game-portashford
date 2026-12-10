/**
 * The hard rule for the trailhead's hot asks: nothing is allocated by `trailNear` (a hit and a miss), by the feature mask's trail stage (`gladeFeatureMask` at a place of a route's or a shelter's reach and at a place its box holds but its reach does not),
 * or by `shelterStepsNear` (a hit and a miss), once the window's records and the shelters' steps are made. Held two ways, as `gladeMaskNoAlloc.test.ts` holds the glade's:
 *
 * (a) a source test over each hot function: no `new`, arrow function, `function`, array literal, spread, template, collection call, and no object literal in its body, and no call but the ones listed;
 * (b) a heap test: 300,000 asks at integer places grow the heap by under 0.5 MB and make no minor collection. Measured with the optimising compiler's inlining off (`--no-turbo-inlining`, as `placeSoundNoAlloc.test.ts` does): a fraction handed to a
 *     function that is not inlined, or back by one, is boxed there, so with inlining off every such call shows, and what passes passes whatever the engine decides.
 *
 * Each heap test is proven able to fail: it fails on a mutant that makes a number box per ask, in the test's own loop (the `mutant` runs below) and with the same one added to the source in turn (`HOLD[(x | 0) & 63] = x + 0.5` at the end of `trailNear`; the
 * same in the mask's trail stage; the same in `shelterStepsNear`), which was done by hand and removed: the report says what each failed with. The places are integers so that the test's own calls pass no box.
 */
import "../../src/terrain.js";
import { readFileSync } from "node:fs";
import v8 from "node:v8";
import vm from "node:vm";
import { PerformanceObserver, constants } from "node:perf_hooks";
import { describe, expect, it } from "vitest";
import type { FeatureMask } from "@csarkosh/engine/sim/features";
import { gladeNear } from "../../src/sim/forest/cells.js";
import { gladeFeatureMask } from "../../src/sim/forest/gladeMask.js";
import { pathNear } from "../../src/sim/forest/pathMask.js";
import { shelterStepsNear } from "../../src/sim/forest/shelterSteps.js";
import { trailNear } from "../../src/sim/forest/trailhead.js";
import { beyondTown } from "../../src/sim/town/clearing.js";
import { trailWorlds } from "./trails.js";

const TRAILHEAD = readFileSync(new URL("../../src/sim/forest/trailhead.ts", import.meta.url), "utf8");
const MASK = readFileSync(new URL("../../src/sim/forest/gladeMask.ts", import.meta.url), "utf8");
const STEPS = readFileSync(new URL("../../src/sim/forest/shelterSteps.ts", import.meta.url), "utf8");

const strip = (s: string): string => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

/** The body of `[export ]function name(` to its closing brace at the start of a line. */
function bodyOf(source: string, name: string): string {
  const m = new RegExp(`(?:export )?function ${name}\\(`).exec(source);
  expect(m, `${name} is in the source`).not.toBeNull();
  const open = source.indexOf("{\n", (m as RegExpExecArray).index);
  const close = source.indexOf("\n}\n", open);
  return strip(source.slice(open, close + 2));
}

const OFFENDERS: readonly RegExp[] = [/\bnew\b/, /=>/, /\bfunction\b/, /\.\.\./, /`/, /(=|return|\(|,|:|\?)\s*\[/, /\.(get|set|has|add|map|filter|slice|concat|push|keys|values|entries|forEach|assign|delete)\(|\b(Map|Set|Object|Array|JSON)\b/];

function clean(body: string, callable: ReadonlySet<string>, what: string): void {
  expect(body.length, what).toBeGreaterThan(50);
  for (const re of OFFENDERS) expect(body, `${what}: ${String(re)}`).not.toMatch(re);
  expect((body.match(/(=|return|\(|,|:|\?)\s*\{/g) ?? []).length, `${what}: an object literal`).toBe(0);
  for (const m of body.matchAll(/\b([A-Za-z_][\w.]*)\(/g)) {
    const callee = m[1] as string;
    if (callee === "if" || callee === "for" || callee === "while") continue;
    expect(callable.has(callee), `${what} calls ${callee}`).toBe(true);
  }
}

describe("the trailhead's hot asks, in source", () => {
  it("trailNear, inGrid and measure make nothing and call only what is listed", () => {
    clean(bodyOf(TRAILHEAD, "trailNear"), new Set(["trailMaking", "taken", "inGrid", "trailheadOf", "measure", "floor", "min"]), "trailNear");
    clean(bodyOf(TRAILHEAD, "inGrid"), new Set([]), "inGrid");
    clean(bodyOf(TRAILHEAD, "measure"), new Set(["sqrt", "max", "min"]), "measure");
  });

  it("shelterStepsNear makes nothing but on a miss of its kept ring", () => {
    clean(bodyOf(STEPS, "shelterStepsNear"), new Set(["trailNear", "keep"]), "shelterStepsNear");
  });

  it("the mask's trail stage (in gladeFeatureMask's body) makes nothing", () => {
    const body = bodyOf(MASK, "gladeFeatureMask");
    const at = body.indexOf("trailNear(");
    expect(at).toBeGreaterThan(0);
    const stage = body.slice(at);
    for (const re of OFFENDERS) expect(stage, String(re)).not.toMatch(re);
    expect((stage.match(/(=|return|\(|,|:|\?)\s*\{/g) ?? []).length).toBe(0);
  });
});

v8.setFlagsFromString("--expose_gc");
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

const KEEP: unknown[] = new Array(64).fill(null);
const INPUT: FeatureMask = { tree: 1, clutter: 1, meadow: 0, bare: 0 };
const W = trailWorlds()[1]!;
const SEED = W.seed;

const alone = (x: number, z: number): boolean => !gladeNear(SEED, x, z) && !pathNear(SEED, x, z) && beyondTown(SEED, x, z);

type Pts = { x: Int32Array; z: Int32Array };
const pts = (list: [number, number][]): Pts => ({ x: Int32Array.from(list.map((p) => p[0])), z: Int32Array.from(list.map((p) => p[1])) });

/** Places on the routes (from the exit on) and about the sites, all in reach; places in a record's box and out of its reach; and places far from every record. */
function places(): { hit: Pts; site: Pts; boxed: Pts; far: Pts; grid: Pts } {
  const hit: [number, number][] = [];
  const site: [number, number][] = [];
  const boxed: [number, number][] = [];
  const far: [number, number][] = [];
  const grid: [number, number][] = [];
  for (const r of W.recs) {
    for (let k = r.exit; k < r.xs.length; k += 3) {
      const x = Math.round(r.xs[k] as number);
      const z = Math.round(r.zs[k] as number);
      if (alone(x, z)) hit.push([x, z]);
    }
    for (const [dx, dz] of [[0, 0], [2, 1], [-3, 2], [4, -4], [0, 5], [-5, 0], [6, 2], [-5, -4]] as const) {
      const x = Math.round(r.x) + dx;
      const z = Math.round(r.z) + dz;
      if (alone(x, z)) site.push([x, z]);
    }
    // In the box (16 m beyond the stations), out of the route's reach and the site's: 8 m to the side of a station, kept if no station is near.
    for (let k = r.exit; k < r.xs.length; k += 7) {
      const x = Math.round((r.xs[k] as number) + 8);
      const z = Math.round((r.zs[k] as number) + 8);
      let least = Math.hypot(x - r.x, z - r.z);
      for (let j = r.exit; j < r.xs.length; j++) least = Math.min(least, Math.hypot(x - (r.xs[j] as number), z - (r.zs[j] as number)));
      if (least > 6 && Math.hypot(x - r.x, z - r.z) > 16 && alone(x, z) && trailNear(SEED, x, z) !== null) boxed.push([x, z]);
    }
    // Inside the grid of the stop and off every box.
    for (const [dx, dz] of [[-20, 0], [0, 150], [0, -150], [250, 100]] as const) {
      const x = Math.round((r.box[0] as number)) + dx;
      const z = Math.round(r.z) + dz;
      if (alone(x, z) && trailNear(SEED, x, z) === null) grid.push([x, z]);
    }
    for (const [dx, dz] of [[900, 0], [1500, 700], [-1200, -300]] as const) far.push([Math.round(r.x) + dx, Math.round(r.z) + dz]);
  }
  return { hit: pts(hit), site: pts(site), boxed: pts(boxed), far: pts(far), grid: pts(grid) };
}

type Fn = (x: number, z: number) => number;
function loop(p: Pts, f: Fn, mutant: boolean): (n: number) => number {
  const m = p.x.length;
  return (n) => {
    let sink = 0;
    for (let i = 0; i < n; i++) {
      const j = i % m;
      const x = p.x[j] as number;
      const z = p.z[j] as number;
      sink += f(x, z);
      if (mutant) KEEP[i & 63] = x + 0.5;
    }
    return sink;
  };
}

const trailF: Fn = (x, z) => (trailNear(SEED, x, z) === null ? 0 : 1);
const maskF: Fn = (x, z) => gladeFeatureMask(SEED, x, z, INPUT).tree;
const stepsF: Fn = (x, z) => (shelterStepsNear(SEED, x, z) === null ? 0 : 1);

/** Warm the code, then measure 300,000 asks: no minor collection and under `limit` MB. */
async function held(run: (n: number) => number, what: string, limit: number): Promise<void> {
  for (let r = 0; r < 12; r++) await cost(run, 100_000);
  const o = await cost(run, 300_000);
  process.stderr.write(`${what}: grew ${(o.grew / 1e6).toFixed(3)} MB, ${o.minors} minors\n`);
  expect(o.minors, `${what}: grew ${(o.grew / 1e6).toFixed(3)} MB`).toBe(0);
  expect(o.grew, what).toBeLessThan(limit);
}

/** The mutant must show: a collection, or the heap grown past the bound. */
async function shows(run: (n: number) => number, what: string): Promise<void> {
  for (let r = 0; r < 4; r++) await cost(run, 100_000);
  const o = await cost(run, 300_000);
  process.stderr.write(`${what} mutant: grew ${(o.grew / 1e6).toFixed(3)} MB, ${o.minors} minors\n`);
  expect(o.grew >= 0.5e6 || o.minors > 0, `${what}: grew ${(o.grew / 1e6).toFixed(3)} MB, ${o.minors} minors`).toBe(true);
}

describe("the trailhead's hot asks, in the heap", () => {
  const p = places();

  it("has places of every kind, and each kind answers as it should", () => {
    for (const [name, q] of [["hit", p.hit], ["site", p.site], ["boxed", p.boxed], ["far", p.far], ["grid", p.grid]] as const) expect(q.x.length, name).toBeGreaterThan(name === "boxed" ? 3 : 10); // History: more than 20 of each until trailheads reopened on the foothill ground (`FOREST_GEN` 9), which leaves 5 boxed, 15 far and 19 grid places in this world
    for (let i = 0; i < p.hit.x.length; i++) expect(trailNear(SEED, p.hit.x[i] as number, p.hit.z[i] as number)).not.toBeNull();
    for (let i = 0; i < p.far.x.length; i++) expect(trailNear(SEED, p.far.x[i] as number, p.far.z[i] as number)).toBeNull();
    for (let i = 0; i < p.boxed.x.length; i++) expect(gladeFeatureMask(SEED, p.boxed.x[i] as number, p.boxed.z[i] as number, INPUT)).toBe(INPUT);
    for (let i = 0; i < p.hit.x.length; i++) expect(gladeFeatureMask(SEED, p.hit.x[i] as number, p.hit.z[i] as number, INPUT)).not.toBe(INPUT);
    for (let i = 0; i < p.site.x.length; i++) expect(shelterStepsNear(SEED, p.site.x[i] as number, p.site.z[i] as number), "a place at the site").not.toBeNull();
    for (let i = 0; i < p.far.x.length; i++) expect(shelterStepsNear(SEED, p.far.x[i] as number, p.far.z[i] as number)).toBeNull();
  });

  it("trailNear: no minor collection in 300,000 hits, 300,000 misses far from every stop and 300,000 in a grid off every box", async () => {
    await held(loop(p.hit, trailF, false), "trailNear hit", 0.5e6);
    await held(loop(p.site, trailF, false), "trailNear site hit", 0.5e6);
    await held(loop(p.boxed, trailF, false), "trailNear boxed", 0.5e6);
    await held(loop(p.far, trailF, false), "trailNear far miss", 0.05e6);
    await held(loop(p.grid, trailF, false), "trailNear grid miss", 0.05e6);
  }, 600_000);

  it("trailNear: would see an allocation (a mutant that boxes a number per ask fails every one of them)", async () => {
    await shows(loop(p.hit, trailF, true), "trailNear hit");
    await shows(loop(p.far, trailF, true), "trailNear far miss");
  }, 120_000);

  it("the mask: no minor collection in 300,000 asks on routes, at sites, in a box out of reach, and far", async () => {
    await held(loop(p.hit, maskF, false), "mask route hit", 0.5e6);
    await held(loop(p.site, maskF, false), "mask site hit", 0.5e6);
    await held(loop(p.boxed, maskF, false), "mask boxed miss", 0.05e6);
    await held(loop(p.far, maskF, false), "mask far miss", 0.05e6);
  }, 600_000);

  it("the mask: would see an allocation", async () => {
    await shows(loop(p.hit, maskF, true), "mask route hit");
    await shows(loop(p.far, maskF, true), "mask far miss");
  }, 120_000);

  it("shelterStepsNear: no minor collection in 300,000 hits at sites and 300,000 misses beside the road and far", async () => {
    await held(loop(p.site, stepsF, false), "steps hit", 0.5e6);
    await held(loop(p.hit, stepsF, false), "steps route miss", 0.5e6);
    await held(loop(p.far, stepsF, false), "steps far miss", 0.05e6);
  }, 600_000);

  it("shelterStepsNear: would see an allocation", async () => {
    await shows(loop(p.site, stepsF, true), "steps hit");
    await shows(loop(p.far, stepsF, true), "steps far miss");
  }, 120_000);
});
