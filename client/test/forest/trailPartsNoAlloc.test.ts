/**
 * The hard rule for the trail streams' per-frame listing: `trailItemsNear` (all four kinds, over held windows with their items made and with a warm stop waiting) allocates nothing, once the window's entries and the items are made. Held two ways, as
 * `trailMaskNoAlloc.test.ts` holds the mask's:
 *
 * (a) a source test over the listing's body: no `new`, arrow function, `function`, array literal, spread, template, collection call, no object literal, and only the calls listed;
 * (b) a heap test: 300,000 asks at integer places grow the heap by under 0.5 MB and make no minor collection (inlining off, as the others do, so a fraction handed to a function that is not inlined is seen).
 *
 * The heap test is proven able to fail: a mutant that boxes a number per ask in the test's own loop (`KEEP[i & 63] = x + 0.5`) must show a collection or a heap grown past the bound, and so must the same line added in turn to the source of `trailItemsNear` (done by hand
 * and removed: it grew the heap by several MB and made minor collections).
 */
import "../../src/terrain.js";
import { readFileSync } from "node:fs";
import v8 from "node:v8";
import vm from "node:vm";
import { PerformanceObserver, constants } from "node:perf_hooks";
import { describe, expect, it } from "vitest";
import { KIND_POST, KIND_SHELTER, KIND_STRIP, KIND_WARM, nextRecord, trailEntriesOf, trailItemsNear, trailWarm, type TrailItem } from "../../src/game/forest/trailParts.js";
import { heldWindows } from "../../src/sim/roadside/lookup.js";
import { trailheadsForget, trailheadsOfWindow } from "../../src/sim/forest/trailhead.js";
import { trailWorlds } from "./trails.js";

const SOURCE = readFileSync(new URL("../../src/game/forest/trailParts.ts", import.meta.url), "utf8");
const strip = (s: string): string => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

function bodyOf(source: string, name: string): string {
  const m = new RegExp(`(?:export )?function ${name}\\(`).exec(source);
  expect(m, `${name} is in the source`).not.toBeNull();
  const open = source.indexOf("{\n", (m as RegExpExecArray).index);
  const close = source.indexOf("\n}\n", open);
  return strip(source.slice(open, close + 2));
}

const OFFENDERS: readonly RegExp[] = [/\bnew\b/, /=>/, /\bfunction\b/, /\.\.\./, /`/, /(=|return|\(|,|:|\?)\s*\[/, /\.(get|set|has|add|map|filter|slice|concat|keys|values|entries|forEach|assign|delete)\(|\b(Map|Set|Object|Array|JSON)\b/];

describe("the trail listing, in source", () => {
  it("trailItemsNear, clear, trailEntriesOf's lookup and windowHeld's loop make nothing and call only what is listed", () => {
    const body = bodyOf(SOURCE, "trailItemsNear");
    expect(body.length).toBeGreaterThan(200);
    for (const re of OFFENDERS) expect(body, String(re)).not.toMatch(re);
    expect((body.match(/(=|return|\(|,|:|\?)\s*\{/g) ?? []).length, "an object literal").toBe(0);
    const allowed = new Set(["clear", "heldWindows", "trailEntriesOf", "out.push", "if", "for"]);
    for (const m of body.matchAll(/\b([A-Za-z_][\w.]*)\(/g)) expect(allowed.has(m[1] as string), `trailItemsNear calls ${m[1]}`).toBe(true);
    const clear = bodyOf(SOURCE, "clear");
    for (const re of OFFENDERS) expect(clear, String(re)).not.toMatch(re);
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
const W = trailWorlds()[2]!;
const WIN = heldWindows(W.seed)[0]!;
trailheadsOfWindow(WIN);
// All but the first stop made to the end; the first left waiting (a warm item listed).
const ENTRIES = trailEntriesOf(WIN);
for (let k = 1; k < ENTRIES.length; k++) {
  const g = trailWarm((ENTRIES[k] as (typeof ENTRIES)[number]).warm);
  while (g.next().done !== true) {
    /* to the end */
  }
}
const OUT: TrailItem[] = [];
const spots: [number, number][] = [];
for (const r of W.recs) {
  spots.push([Math.round(r.x), Math.round(r.z)], [Math.round(r.postX), Math.round(r.postZ)], [Math.round(r.x) + 900, Math.round(r.z)], [Math.round(r.x) + 3000, Math.round(r.z)]);
}
const px = Int32Array.from(spots.map((s) => s[0]));
const pz = Int32Array.from(spots.map((s) => s[1]));

function loop(kind: number, reach: number, mutant: boolean): (n: number) => number {
  const m = px.length;
  return (n) => {
    let sink = 0;
    for (let i = 0; i < n; i++) {
      const j = i % m;
      const x = px[j] as number;
      trailItemsNear(W.seed, kind, x, pz[j] as number, reach, OUT);
      sink += OUT.length;
      if (mutant) KEEP[i & 63] = x + 0.5;
    }
    return sink;
  };
}

describe("the trail listing, in the heap", () => {
  it("has items of every kind to list", () => {
    for (const [kind, reach] of [[KIND_WARM, 1e9], [KIND_POST, 1e9], [KIND_STRIP, 1e9], [KIND_SHELTER, 1e9]] as const) {
      trailItemsNear(W.seed, kind, 0, 0, reach, OUT);
      expect(OUT.length, `kind ${kind}`).toBeGreaterThan(0);
    }
  });

  it("allocates nothing in 300,000 asks of each kind, at the sites, at the posts, 900 m off and 3 km off", async () => {
    for (const [kind, reach] of [[KIND_WARM, 1700], [KIND_POST, 600], [KIND_STRIP, 320], [KIND_SHELTER, 820]] as const) {
      const run = loop(kind, reach, false);
      for (let r = 0; r < 12; r++) await cost(run, 100_000);
      const o = await cost(run, 300_000);
      process.stderr.write(`trail kind ${kind}: grew ${(o.grew / 1e6).toFixed(3)} MB, ${o.minors} minors\n`);
      expect(o.minors, `kind ${kind}: grew ${(o.grew / 1e6).toFixed(3)} MB`).toBe(0);
      expect(o.grew, `kind ${kind}`).toBeLessThan(0.5e6);
    }
  }, 600_000);

  it("would see an allocation (a mutant that boxes a number per ask fails)", async () => {
    const run = loop(KIND_SHELTER, 820, true);
    for (let r = 0; r < 4; r++) await cost(run, 100_000);
    const o = await cost(run, 300_000);
    process.stderr.write(`mutant: grew ${(o.grew / 1e6).toFixed(3)} MB, ${o.minors} minors\n`);
    expect(o.grew >= 0.5e6 || o.minors > 0).toBe(true);
  }, 120_000);
});

describe("the ahead queue's per-frame look (`nextRecord`), in source and in the heap", () => {
  it("nextRecord and pending make nothing and call only what is listed", () => {
    for (const name of ["nextRecord", "pending"]) {
      const body = bodyOf(SOURCE, name);
      expect(body.length, name).toBeGreaterThan(60);
      for (const re of OFFENDERS) expect(body, `${name} ${String(re)}`).not.toMatch(re);
      expect((body.match(/(=|return|\(|,|:|\?)\s*\{/g) ?? []).length, `${name}: an object literal`).toBe(0);
      const allowed = new Set(["heldWindows", "trailEntriesOf", "pending", "trailheadHeld", "if", "for"]);
      for (const m of body.matchAll(/\b([A-Za-z_][\w.]*)\(/g)) expect(allowed.has(m[1] as string), `${name} calls ${m[1]}`).toBe(true);
    }
  });

  // With every record forgotten, each ask meets stops waiting and picks the nearest. Proven able to fail by the mutant below (a number boxed per ask in the loop), and by the same line added by hand to `nextRecord`'s source (it grew the heap by MB and made minor collections).
  const ahead = (mutant: boolean) => (n: number): number => {
    let sink = 0;
    const m = px.length;
    for (let i = 0; i < n; i++) {
      const j = i % m;
      const x = px[j] as number;
      if (nextRecord(W.seed, x, pz[j] as number) !== null) sink++;
      if (mutant) KEEP[i & 63] = x + 0.5;
    }
    return sink;
  };

  it("allocates nothing in 300,000 looks while stops wait, and a mutant is seen", async () => {
    trailheadsForget();
    for (const e of trailEntriesOf(WIN)) e.recorded = false;
    expect(nextRecord(W.seed, 0, 0)).not.toBeNull();
    const run = ahead(false);
    for (let r = 0; r < 12; r++) await cost(run, 100_000);
    const o = await cost(run, 300_000);
    process.stderr.write(`nextRecord: grew ${(o.grew / 1e6).toFixed(3)} MB, ${o.minors} minors\n`);
    expect(o.minors, `grew ${(o.grew / 1e6).toFixed(3)} MB`).toBe(0);
    expect(o.grew).toBeLessThan(0.5e6);
    const bad = ahead(true);
    for (let r = 0; r < 4; r++) await cost(bad, 100_000);
    const m = await cost(bad, 300_000);
    process.stderr.write(`nextRecord mutant: grew ${(m.grew / 1e6).toFixed(3)} MB, ${m.minors} minors\n`);
    expect(m.grew >= 0.5e6 || m.minors > 0).toBe(true);
  }, 600_000);
});
