/**
 * The hard rule for the cabin's steps' ask (`forestStepsNear` of `sim/forest/cabinSteps.ts`): nothing is allocated per walker step, per terrain sample or per frame by the ask, whether it misses (nearly every ask), finds a glade with no
 * cabin, or finds a cabin already made. Held two ways, as `test/roadside/wayNoAlloc.test.ts` holds the stops' ask:
 * (a) a source test over the function: no object or array literal, no `new`, arrow, spread, template, collection method or `Map`, and no call but the ones listed;
 * (b) a heap test: 300,000 asks (a third far from any glade, a third in glades without a cabin, a third at cabins already made) grow the heap by under 0.5 MB and make no minor collection, and a mutant that allocates per ask fails it.
 */
import "../../src/terrain.js";
import { readFileSync } from "node:fs";
import v8 from "node:v8";
import vm from "node:vm";
import { PerformanceObserver, constants } from "node:perf_hooks";
import { describe, expect, it } from "vitest";
import { cabinPlan } from "../../src/sim/forest/cabin.js";
import { campPlan } from "../../src/sim/forest/camp.js";
import { tablePlan } from "../../src/sim/forest/table.js";
import { towerPlan, type TowerPlan } from "../../src/sim/forest/tower.js";
import { sixteenTowers } from "./towers.js";
import { roomPlan } from "../../src/sim/forest/cabinRoom.js";
import { forestStepsNear } from "../../src/sim/forest/cabinSteps.js";
import { constrainSteps } from "../../src/sim/town/steps/field.js";
import { GLADE_R, gladeInto } from "../../src/sim/forest/cells.js";
import { forestPlace } from "../../src/sim/forest/record.js";

const SOURCE = readFileSync(new URL("../../src/sim/forest/cabinSteps.ts", import.meta.url), "utf8");
const ROOM_SOURCE = readFileSync(new URL("../../src/sim/forest/cabinRoom.ts", import.meta.url), "utf8");

/** The body of `export function name(...)`, with its comments taken out. */
function bodyOf(source: string, name: string): string {
  const start = source.indexOf(`export function ${name}(`);
  expect(start, `${name} is in the source`).toBeGreaterThanOrEqual(0);
  const open = source.indexOf("{\n", start);
  const close = source.indexOf("\n}\n", open);
  return source.slice(open, close + 2).replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
}

const OFFENDERS: readonly RegExp[] = [/(=|return|\(|,|:|\?)\s*\{/, /(=|return|\(|,|:|\?)\s*\[/, /\bnew\b/, /=>/, /\bfunction\b/, /\.\.\./, /`/, /\.(set|has|add|map|filter|slice|concat|push|keys|values|entries|forEach|assign|delete)\(|\b(Map|Set|Object|Array|JSON)\b/];
const CALLABLE = new Set(["gladeNear", "floor", "ENTRIES.get", "entryFor", "towerStepsNear", "mineStepsNear", "shelterStepsNear"]);
const TOWER_CALLABLE = new Set(["towerNear", "floor", "TOWERS.get", "entryForTower"]);

describe("the cabin steps' ask, in source", () => {
  it("makes no object, array, closure, spread or collection and calls only what is listed", () => {
    const body = bodyOf(SOURCE, "forestStepsNear");
    expect(body.length).toBeGreaterThan(100);
    for (const re of OFFENDERS) expect(body, String(re)).not.toMatch(re);
    for (const m of body.matchAll(/\b([A-Za-z_][\w.]*)\(/g)) {
      const callee = m[1] as string;
      if (callee === "if" || callee === "for" || callee === "while") continue;
      expect(CALLABLE.has(callee), `forestStepsNear calls ${callee}`).toBe(true);
    }
  });

  it("has a tower branch that makes no object, array, closure, spread or collection and calls only what is listed", () => {
    const body = bodyOf(SOURCE, "towerStepsNear");
    expect(body.length).toBeGreaterThan(100);
    for (const re of OFFENDERS) expect(body, String(re)).not.toMatch(re);
    for (const m of body.matchAll(/\b([A-Za-z_][\w.]*)\(/g)) {
      const callee = m[1] as string;
      if (callee === "if" || callee === "for" || callee === "while") continue;
      expect(TOWER_CALLABLE.has(callee), `towerStepsNear calls ${callee}`).toBe(true);
    }
  });

  it("has a room's ask (`roomPlan`'s hit) that makes no object, array, closure, spread or collection and calls only what is listed", () => {
    const body = bodyOf(ROOM_SOURCE, "roomPlan");
    expect(body.length).toBeGreaterThan(100);
    for (const re of OFFENDERS) expect(body, String(re)).not.toMatch(re);
    for (const m of body.matchAll(/\b([A-Za-z_][\w.]*)\(/g)) {
      const callee = m[1] as string;
      if (callee === "if" || callee === "for" || callee === "while") continue;
      expect(["ROOMS.get", "roomMiss"].includes(callee), `roomPlan calls ${callee}`).toBe(true);
    }
  });

  it("is sound about what it rejects: each offender is found in a sample of source", () => {
    const samples = ["const o = { u };", "const a = [u, z];", "return { u };", "const f = (a) => a;", "const g = new Float64Array(2);", "f(...a);", "m.set(seed);", "const h = function () {};", "const s = `${u}`;"];
    const hits = samples.filter((src) => OFFENDERS.some((re) => re.test(`{\n  ${src}\n}\n`)));
    expect(hits).toEqual(samples);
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

const SEED = 20261121;
const KEEP: unknown[] = new Array(64).fill(null);

/** Integer places: far from any glade, in glades with no cabin (camps, empty glades), and at cabins (made on the first ask here). */
function places(): { xs: Int32Array; zs: Int32Array; far: number; empty: number; cabin: number } {
  const far: number[] = [];
  const none: number[] = [];
  const cabin: number[] = [];
  for (let i = 1; i < 8; i++) {
    for (let j = -6; j < 6; j++) {
      const plan = cabinPlan(SEED, i, j);
      if (plan !== null) {
        for (const [dx, dz] of [[0, 0], [2, 1], [-3, 2], [4, -4], [6, 0], [0, 7], [-5, -5]] as const) cabin.push(Math.round(plan.x + dx), Math.round(plan.z + dz));
        far.push(Math.round(plan.x + 80), Math.round(plan.z), Math.round(plan.x), Math.round(plan.z - 90));
        continue;
      }
      forestPlace(SEED, i, j);
      if (!gladeInto(SEED, i, j)) continue;
      const x = GLADE_R[0] as number;
      const z = GLADE_R[1] as number;
      for (const [dx, dz] of [[0, 0], [3, 3], [-6, 2], [9, -9], [12, 12]] as const) none.push(Math.round(x + dx), Math.round(z + dz));
    }
  }
  const take = (a: number[], n: number): number[] => {
    const out: number[] = [];
    for (let k = 0; k < n; k++) out.push(a[(k * 2) % a.length] as number, a[((k * 2) % a.length) + 1] as number);
    return out;
  };
  const m = Math.min(cabin.length, none.length, far.length) / 2 > 60 ? 300 : 60;
  const all = [...take(far, m), ...take(none, m), ...take(cabin, m)];
  const xs: number[] = [];
  const zs: number[] = [];
  for (let k = 0; k < all.length; k += 2) {
    xs.push(all[k] as number);
    zs.push(all[k + 1] as number);
  }
  return { xs: Int32Array.from(xs), zs: Int32Array.from(zs), far: m, empty: m, cabin: m };
}

describe("the cabin steps' heap", () => {
  it("answers in the places measured: some far (null), some in a glade with no cabin (null), some at a cabin made", () => {
    const p = places();
    let hit = 0;
    for (let i = 0; i < p.xs.length; i++) if (forestStepsNear(SEED, p.xs[i] as number, p.zs[i] as number) !== null) hit++;
    expect(p.xs.length).toBe(3 * p.far);
    expect(hit).toBeGreaterThan(p.cabin / 2);
    expect(hit).toBeLessThan(p.xs.length - p.far);
    for (let i = 0; i < p.far; i++) expect(forestStepsNear(SEED, p.xs[i] as number, p.zs[i] as number)).toBeNull();
  });

  it("grows the heap by under 0.5 MB and makes no minor collection in 300,000 asks", async () => {
    const { xs, zs } = places();
    const m = xs.length;
    for (let i = 0; i < m; i++) forestStepsNear(SEED, xs[i] as number, zs[i] as number);
    const ask = (n: number): number => {
      let sink = 0;
      for (let i = 0; i < n; i++) {
        const j = i % m;
        if (forestStepsNear(SEED, xs[j] as number, zs[j] as number) !== null) sink += 1;
      }
      return sink;
    };
    const loopOnly = (n: number): number => {
      let sink = 0;
      for (let i = 0; i < n; i++) {
        const j = i % m;
        sink += (xs[j] as number) > (zs[j] as number) ? -1 : 0;
      }
      return sink;
    };
    for (let r = 0; r < 6; r++) {
      await cost(ask, 100_000);
      await cost(loopOnly, 100_000);
    }
    const bare = await cost(loopOnly, 300_000);
    const asked = await cost(ask, 300_000);
    console.log(`cabin steps heap: asks grew ${(asked.grew / 1e6).toFixed(3)} MB, ${asked.minors} minors; loop alone ${(bare.grew / 1e6).toFixed(3)} MB, ${bare.minors} minors`);
    expect(bare.minors, `the loop alone: grew ${(bare.grew / 1e6).toFixed(3)} MB`).toBe(0);
    expect(asked.minors, `the asks: grew ${(asked.grew / 1e6).toFixed(3)} MB`).toBe(0);
    expect(asked.grew, `the asks (the loop alone grew ${(bare.grew / 1e6).toFixed(3)} MB)`).toBeLessThan(0.5e6);
  }, 120_000);

  it("would see an allocation: the same loop over an ask that makes an object or an array fails it", async () => {
    const { xs, zs } = places();
    const m = xs.length;
    for (let i = 0; i < m; i++) forestStepsNear(SEED, xs[i] as number, zs[i] as number);
    const made = (n: number): number => {
      let sink = 0;
      for (let i = 0; i < n; i++) {
        const j = i % m;
        const s = forestStepsNear(SEED, xs[j] as number, zs[j] as number);
        KEEP[i & 63] = { s, at: j * 1.5 };
        sink += s !== null ? 1 : 0;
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
  }, 120_000);
});

/** Integer places inside the glades of camps (made on the first ask here): at the centre and out to 9 m, where the camp's steps answer, and 12 m, beyond its reach. */
function campPlaces(): { xs: Int32Array; zs: Int32Array; near: number } {
  const xs: number[] = [];
  const zs: number[] = [];
  // The first sixteen camps (the steps cache holds 32 cells): one in four of the cells that were camps is a table now, so a smaller window held too few.
  let found = 0;
  for (let i = 1; i < 40 && found < 16; i++) {
    for (let j = -20; j < 20 && found < 16; j++) {
      const plan = campPlan(SEED, i, j);
      if (plan === null) continue;
      found++;
      for (const [dx, dz] of [[0, 0], [2, 1], [-3, 2], [4, -4], [6, 0], [0, 7], [-5, -5], [12, 12]] as const) {
        xs.push(Math.round(plan.x + dx));
        zs.push(Math.round(plan.z + dz));
      }
    }
  }
  return { xs: Int32Array.from(xs), zs: Int32Array.from(zs), near: xs.length };
}

describe("the camp steps' heap (the same ask, in a warmed camp's glade)", () => {
  it("answers with a camp's steps at the camp and null past its reach", () => {
    const { xs, zs } = campPlaces();
    expect(xs.length).toBeGreaterThan(40);
    let hit = 0;
    for (let i = 0; i < xs.length; i++) if (forestStepsNear(SEED, xs[i] as number, zs[i] as number) !== null) hit++;
    expect(hit).toBeGreaterThan(xs.length / 2);
    expect(hit).toBeLessThan(xs.length);
  });

  it("grows the heap by under 0.5 MB and makes no minor collection in 300,000 asks", async () => {
    const { xs, zs } = campPlaces();
    const m = xs.length;
    for (let i = 0; i < m; i++) forestStepsNear(SEED, xs[i] as number, zs[i] as number);
    const ask = (n: number): number => {
      let sink = 0;
      for (let i = 0; i < n; i++) {
        const j = i % m;
        if (forestStepsNear(SEED, xs[j] as number, zs[j] as number) !== null) sink += 1;
      }
      return sink;
    };
    for (let r = 0; r < 6; r++) await cost(ask, 100_000);
    const asked = await cost(ask, 300_000);
    console.log(`camp steps heap: asks grew ${(asked.grew / 1e6).toFixed(3)} MB, ${asked.minors} minors`);
    expect(asked.minors, `the asks: grew ${(asked.grew / 1e6).toFixed(3)} MB`).toBe(0);
    expect(asked.grew, "the asks").toBeLessThan(0.5e6);
  }, 120_000);
});

/** Integer places inside the glades of tables (made on the first ask here): at the centre and out to 5 m, where the table's bar answers, and 12 m, beyond its reach. */
function tablePlaces(): { xs: Int32Array; zs: Int32Array } {
  const xs: number[] = [];
  const zs: number[] = [];
  let found = 0;
  for (let i = 1; i < 40 && found < 16; i++) {
    for (let j = -20; j < 20 && found < 16; j++) {
      const plan = tablePlan(SEED, i, j);
      if (plan === null) continue;
      found++;
      for (const [dx, dz] of [[0, 0], [1, 1], [-2, 1], [3, -2], [5, 0], [0, -5], [-4, 4], [12, 12]] as const) {
        xs.push(Math.round(plan.x + dx));
        zs.push(Math.round(plan.z + dz));
      }
    }
  }
  return { xs: Int32Array.from(xs), zs: Int32Array.from(zs) };
}

describe("the table steps' heap (the same ask, in a warmed table's glade)", () => {
  it("answers with a table's steps at the table and null past its reach", () => {
    const { xs, zs } = tablePlaces();
    expect(xs.length).toBeGreaterThan(40);
    let hit = 0;
    for (let i = 0; i < xs.length; i++) if (forestStepsNear(SEED, xs[i] as number, zs[i] as number) !== null) hit++;
    expect(hit).toBeGreaterThan(xs.length / 2);
    expect(hit).toBeLessThan(xs.length);
  });

  it("grows the heap by under 0.5 MB and makes no minor collection in 300,000 asks", async () => {
    const { xs, zs } = tablePlaces();
    const m = xs.length;
    for (let i = 0; i < m; i++) forestStepsNear(SEED, xs[i] as number, zs[i] as number);
    const ask = (n: number): number => {
      let sink = 0;
      for (let i = 0; i < n; i++) {
        const j = i % m;
        if (forestStepsNear(SEED, xs[j] as number, zs[j] as number) !== null) sink += 1;
      }
      return sink;
    };
    for (let r = 0; r < 6; r++) await cost(ask, 100_000);
    const asked = await cost(ask, 300_000);
    console.log(`table steps heap: asks grew ${(asked.grew / 1e6).toFixed(3)} MB, ${asked.minors} minors`);
    expect(asked.minors, `the asks: grew ${(asked.grew / 1e6).toFixed(3)} MB`).toBe(0);
    expect(asked.grew, "the asks").toBeLessThan(0.5e6);
  }, 120_000);

  it("would see an allocation: the same loop over an ask that makes an object or an array in a table's glade fails it", async () => {
    const { xs, zs } = tablePlaces();
    const m = xs.length;
    for (let i = 0; i < m; i++) forestStepsNear(SEED, xs[i] as number, zs[i] as number);
    const made = (n: number): number => {
      let sink = 0;
      for (let i = 0; i < n; i++) {
        const j = i % m;
        const s = forestStepsNear(SEED, xs[j] as number, zs[j] as number);
        KEEP[i & 63] = { s, at: j * 1.5 };
        sink += s !== null ? 1 : 0;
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
  }, 120_000);

  it("is held by a hull pushed by the table's bar at 300,000 pushes with no allocation", async () => {
    const plans: NonNullable<ReturnType<typeof tablePlan>>[] = [];
    for (let i = 1; i < 40 && plans.length < 12; i++) for (let j = -20; j < 20 && plans.length < 12; j++) {
      const t = tablePlan(SEED, i, j);
      if (t !== null) plans.push(t);
    }
    const m = plans.length;
    expect(m).toBe(12);
    const pos = { x: 0.5, y: 0.5, z: 0.5 };
    const vel = { x: 0.5, y: 0.5, z: 0.5 };
    for (const t of plans) forestStepsNear(SEED, t.x, t.z);
    const push = (n: number): number => {
      let sink = 0;
      for (let k = 0; k < n; k++) {
        const t = plans[k % m] as NonNullable<ReturnType<typeof tablePlan>>;
        // Whole metres, within 2 m of the glade's centre, over the table.
        pos.x = Math.round(t.x) + ((k >> 3) % 5) - 2;
        pos.z = Math.round(t.z) + ((k >> 5) % 5) - 2;
        pos.y = t.top + 0.8;
        constrainSteps(SEED, null, pos, vel);
        sink += pos.x > pos.z ? 1 : 0;
      }
      return sink;
    };
    for (let r = 0; r < 6; r++) await cost(push, 100_000);
    const pushed = await cost(push, 300_000);
    process.stderr.write(`table push heap: pushes grew ${(pushed.grew / 1e6).toFixed(3)} MB, ${pushed.minors} minors\n`);
    expect(pushed.minors, `the pushes: grew ${(pushed.grew / 1e6).toFixed(3)} MB`).toBe(0);
    expect(pushed.grew, "the pushes").toBeLessThan(0.5e6);
  }, 120_000);
});

/** Integer places in the glades of towers, over the deck, a flight, the ring and out to 12 m (beyond the tower's reach). */
function towerPlaces(): { xs: Int32Array; zs: Int32Array; seeds: Int32Array } {
  const xs: number[] = [];
  const zs: number[] = [];
  const seeds: number[] = [];
  const at = (p: TowerPlan, a: number, b: number): [number, number] => [p.x + p.fx * a - p.fz * b, p.z + p.fz * a + p.fx * b];
  for (const t of sixteenTowers().found.slice(0, 6)) {
    for (const [a, b] of [[0, 0], [2.2, 0], [3.4, 0], [3.4, 3.4], [0, -3.4], [-3.4, 1], [6, 6], [12, 12]] as const) {
      const [x, z] = at(t.plan, a, b);
      xs.push(Math.round(x));
      zs.push(Math.round(z));
      seeds.push(t.seed);
    }
  }
  return { xs: Int32Array.from(xs), zs: Int32Array.from(zs), seeds: Int32Array.from(seeds) };
}

describe("the tower steps' heap (the same ask, in a warmed tower's glade)", () => {
  it("answers with a tower's steps on the deck and the flights and null past its reach", () => {
    const { xs, zs, seeds } = towerPlaces();
    let hit = 0;
    for (let i = 0; i < xs.length; i++) if (forestStepsNear(seeds[i] as number, xs[i] as number, zs[i] as number) !== null) hit++;
    expect(towerPlan).toBeDefined();
    expect(hit).toBeGreaterThan(xs.length / 2);
    expect(hit).toBeLessThan(xs.length);
  });

  it("grows the heap by under 0.5 MB and makes no minor collection in 300,000 asks", async () => {
    const { xs, zs, seeds } = towerPlaces();
    const m = xs.length;
    for (let i = 0; i < m; i++) forestStepsNear(seeds[i] as number, xs[i] as number, zs[i] as number);
    const ask = (n: number): number => {
      let sink = 0;
      for (let i = 0; i < n; i++) {
        const j = i % m;
        if (forestStepsNear(seeds[j] as number, xs[j] as number, zs[j] as number) !== null) sink += 1;
      }
      return sink;
    };
    for (let r = 0; r < 6; r++) await cost(ask, 100_000);
    const asked = await cost(ask, 300_000);
    process.stderr.write(`tower steps heap: asks grew ${(asked.grew / 1e6).toFixed(3)} MB, ${asked.minors} minors\n`);
    expect(asked.minors, `the asks: grew ${(asked.grew / 1e6).toFixed(3)} MB`).toBe(0);
    expect(asked.grew, "the asks").toBeLessThan(0.5e6);
  }, 120_000);

  it("would see an allocation: the same loop over an ask that makes an object fails it", async () => {
    const { xs, zs, seeds } = towerPlaces();
    const m = xs.length;
    for (let i = 0; i < m; i++) forestStepsNear(seeds[i] as number, xs[i] as number, zs[i] as number);
    const made = (n: number): number => {
      let sink = 0;
      for (let i = 0; i < n; i++) {
        const j = i % m;
        const s = forestStepsNear(seeds[j] as number, xs[j] as number, zs[j] as number);
        KEEP[i & 63] = { s, at: j * 1.5 };
        sink += s !== null ? 1 : 0;
      }
      return sink;
    };
    for (let r = 0; r < 4; r++) await cost(made, 100_000);
    const o = await cost(made, 300_000);
    expect(o.grew >= 0.5e6 || o.minors > 0, `an object: grew ${(o.grew / 1e6).toFixed(3)} MB, ${o.minors} minors`).toBe(true);
  }, 120_000);
});

/** The cabins of cells i 1..7, j -6..5 of the played world, with their rooms made (and so kept: a cache of 256 rooms holds them). */
function roomCabins(): { cabins: ReturnType<typeof cabinPlan>[]; i: Int32Array; j: Int32Array } {
  const cabins: ReturnType<typeof cabinPlan>[] = [];
  const is: number[] = [];
  const js: number[] = [];
  for (let i = 1; i < 8; i++) {
    for (let j = -6; j < 6; j++) {
      const plan = cabinPlan(SEED, i, j);
      if (plan === null) continue;
      cabins.push(plan);
      is.push(i);
      js.push(j);
      roomPlan(SEED, i, j, plan);
    }
  }
  return { cabins, i: Int32Array.from(is), j: Int32Array.from(js) };
}

describe("the room's heap (a kept room's ask, and a hull pushed by the room's bars)", () => {
  it("grows the heap by under 0.5 MB and makes no minor collection in 300,000 asks of kept rooms", async () => {
    const { cabins, i: is, j: js } = roomCabins();
    const m = cabins.length;
    expect(m).toBeGreaterThan(10);
    const ask = (n: number): number => {
      let sink = 0;
      for (let k = 0; k < n; k++) {
        const c = k % m;
        sink += roomPlan(SEED, is[c] as number, js[c] as number, cabins[c] as NonNullable<(typeof cabins)[number]>).story;
      }
      return sink;
    };
    for (let r = 0; r < 6; r++) await cost(ask, 100_000);
    const asked = await cost(ask, 300_000);
    process.stderr.write(`room plan heap: asks grew ${(asked.grew / 1e6).toFixed(3)} MB, ${asked.minors} minors\n`);
    expect(asked.minors, `the asks: grew ${(asked.grew / 1e6).toFixed(3)} MB`).toBe(0);
    expect(asked.grew, "the asks").toBeLessThan(0.5e6);
  }, 120_000);

  it("grows the heap by under 0.5 MB and makes no minor collection in 300,000 pushes of a hull walking about in the rooms", async () => {
    const { cabins } = roomCabins();
    const m = cabins.length;
    const pos = { x: 0.5, y: 0.5, z: 0.5 };
    const vel = { x: 0.5, y: 0.5, z: 0.5 };
    for (const c of cabins) forestStepsNear(SEED, (c as NonNullable<typeof c>).x, (c as NonNullable<typeof c>).z);
    const push = (n: number): number => {
      let sink = 0;
      for (let k = 0; k < n; k++) {
        const c = cabins[k % m] as NonNullable<(typeof cabins)[number]>;
        const t = ((k >> 4) % 40) * 0.1 - 2;
        // Whole metres (a whole number is a small integer to a call, a fraction would be boxed by the call and not by the function: see `places`): across the room's 6 m by 7 m.
        pos.x = Math.round(c.x - c.fz * t * 1.5 + c.fx * (((k * 7) % 40) * 0.1 - 2));
        pos.z = Math.round(c.z + c.fx * t * 1.5 + c.fz * (((k * 7) % 40) * 0.1 - 2));
        pos.y = c.floor + 0.8;
        constrainSteps(SEED, null, pos, vel);
        sink += pos.x > pos.z ? 1 : 0;
      }
      return sink;
    };
    for (let r = 0; r < 6; r++) await cost(push, 100_000);
    const pushed = await cost(push, 300_000);
    process.stderr.write(`room push heap: pushes grew ${(pushed.grew / 1e6).toFixed(3)} MB, ${pushed.minors} minors\n`);
    expect(pushed.minors, `the pushes: grew ${(pushed.grew / 1e6).toFixed(3)} MB`).toBe(0);
    expect(pushed.grew, "the pushes").toBeLessThan(0.5e6);
  }, 120_000);

  it("would see an allocation: the same loops over an ask or a push that makes an object fail them", async () => {
    const { cabins, i: is, j: js } = roomCabins();
    const m = cabins.length;
    const pos = { x: 0.5, y: 0.5, z: 0.5 };
    const vel = { x: 0.5, y: 0.5, z: 0.5 };
    const ask = (n: number): number => {
      let sink = 0;
      for (let k = 0; k < n; k++) {
        const c = k % m;
        const r = roomPlan(SEED, is[c] as number, js[c] as number, cabins[c] as NonNullable<(typeof cabins)[number]>);
        KEEP[k & 63] = { r, at: c * 1.5 };
        sink += r.story;
      }
      return sink;
    };
    const push = (n: number): number => {
      let sink = 0;
      for (let k = 0; k < n; k++) {
        const c = cabins[k % m] as NonNullable<(typeof cabins)[number]>;
        pos.x = Math.round(c.x) + (k % 7);
        pos.z = Math.round(c.z);
        pos.y = c.floor + 0.8;
        constrainSteps(SEED, null, pos, vel);
        KEEP[k & 63] = { x: pos.x, k };
        sink += 1;
      }
      return sink;
    };
    for (let r = 0; r < 4; r++) {
      await cost(ask, 100_000);
      await cost(push, 100_000);
    }
    const a = await cost(ask, 300_000);
    const p = await cost(push, 300_000);
    expect(a.grew >= 0.5e6 || a.minors > 0, `an ask: grew ${(a.grew / 1e6).toFixed(3)} MB, ${a.minors} minors`).toBe(true);
    expect(p.grew >= 0.5e6 || p.minors > 0, `a push: grew ${(p.grew / 1e6).toFixed(3)} MB, ${p.minors} minors`).toBe(true);
  }, 120_000);
});
