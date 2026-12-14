/**
 * The mine's lamps in the cave material (`game/forest/caveMaterial.ts`, `shaders/caveLamps.wgsl`): the plugin reads the six lamps' uniforms at the diffuse update, `writeCaveLamps` fills them and allocates nothing (a source test and a heap test, which is proven able to fail).
 */
import { readFileSync } from "node:fs";
import v8 from "node:v8";
import vm from "node:vm";
import { PerformanceObserver, constants } from "node:perf_hooks";
import { describe, expect, it } from "vitest";
import { CAVE_LAMPS_MOST, caveDarkPlugin, caveLampsOf, writeCaveLamps } from "../../src/game/forest/caveMaterial.js";

const SOURCE = readFileSync(new URL("../../src/game/forest/caveMaterial.ts", import.meta.url), "utf8");
const strip = (s: string): string => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

function bodyOf(source: string, name: string): string {
  const m = new RegExp(`(?:export )?function ${name}\\(`).exec(source);
  expect(m, `${name} is in the source`).not.toBeNull();
  const open = source.indexOf("{\n", (m as RegExpExecArray).index);
  const close = source.indexOf("\n}\n", open);
  return strip(source.slice(open, close + 2));
}

describe("the cave plugin's lamps", () => {
  it("reads every lamp's uniform and the tint at the diffuse update, in one line", () => {
    const code = caveDarkPlugin().getCustomCode?.("fragment")?.CUSTOM_FRAGMENT_UPDATE_DIFFUSE ?? "";
    for (let i = 0; i < CAVE_LAMPS_MOST; i++) expect(code).toContain(`material.caveLampP${i}`);
    expect(code).toContain("material.caveLampTint");
    expect(code).not.toContain("//");
    expect(code).not.toContain("\n");
    expect(code).toContain("caveHalo=caveHalo+");
  });

  it("declares seven vec4 fields", () => {
    const ubo = caveDarkPlugin().getUniforms?.().ubo ?? [];
    expect(ubo.map((f) => f.name)).toEqual(["caveLampP0", "caveLampP1", "caveLampP2", "caveLampP3", "caveLampP4", "caveLampP5", "caveLampTint"]);
    for (const f of ubo) expect(f.type).toBe("vec4<f32>");
  });

  it("writes its record where the buffer lays the fields out", () => {
    const p = caveDarkPlugin();
    const names = (p.getUniforms?.().ubo ?? []).map((f) => f.name);
    const offsets = new Map(names.map((n, i) => [n, i * 16] as [string, number]));
    const data = new Float32Array(names.length * 4);
    writeCaveLamps(p.lamps, Float32Array.of(1, 2, 3, 0.5), 1);
    p.writeUbo?.(data, offsets);
    expect(Array.from(data.slice(0, 4))).toEqual([1, 2, 3, 0.5]);
    expect(data[24]).toBeCloseTo(0.5);
    expect(data[27]).toBe(1);
  });

  it("is found on a material by its name", () => {
    const p = caveDarkPlugin();
    expect(caveLampsOf({ plugins: [{ name: "x" }, p] })).toBe(p.lamps);
    expect(caveLampsOf({ plugins: [{ name: "x" }] })).toBeNull();
    expect(caveLampsOf({})).toBeNull();
  });

  it("writes the lamps it is given and puts out the rest of the six", () => {
    const p = caveDarkPlugin();
    const six = new Float32Array(24);
    for (let i = 0; i < 6; i++) six.set([i, i + 10, i + 20, 1], i * 4);
    writeCaveLamps(p.lamps, six, 6);
    expect(p.lamps.rows.map((r) => r[3])).toEqual([1, 1, 1, 1, 1, 1]);
    writeCaveLamps(p.lamps, six, 2);
    expect(p.lamps.rows[1]).toEqual([1, 11, 21, 1]);
    expect(p.lamps.rows.map((r) => r[3])).toEqual([1, 1, 0, 0, 0, 0]);
    writeCaveLamps(p.lamps, six, 0);
    expect(p.lamps.rows.map((r) => r[3])).toEqual([0, 0, 0, 0, 0, 0]);
  });
});

describe("writeCaveLamps, in source", () => {
  it("makes no object, array or collection", () => {
    const body = bodyOf(SOURCE, "writeCaveLamps");
    expect(body.length).toBeGreaterThan(100);
    for (const re of [/\bnew\b/, /\[\]/, /\.map\(/, /\.slice\(/, /\.\.\./, /=>/, /`/]) expect(body, String(re)).not.toMatch(re);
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
const plugin = caveDarkPlugin();
const SIX = new Float32Array(24).fill(1);

function loop(mutant: boolean): (n: number) => number {
  return (n) => {
    let sink = 0;
    for (let i = 0; i < n; i++) {
      writeCaveLamps(plugin.lamps, SIX, i % 7);
      sink += 1;
      if (mutant) KEEP[i & 63] = i + 0.5;
    }
    return sink;
  };
}

describe("writeCaveLamps, in the heap", () => {
  it("allocates nothing in 300,000 calls", async () => {
    const run = loop(false);
    for (let r = 0; r < 8; r++) await cost(run, 100_000);
    const o = await cost(run, 300_000);
    expect(o.minors, `grew ${(o.grew / 1e6).toFixed(3)} MB`).toBe(0);
    expect(o.grew).toBeLessThan(0.5e6);
  }, 120_000);

  it("would see an allocation (a mutant that boxes a number per call fails)", async () => {
    const run = loop(true);
    for (let r = 0; r < 4; r++) await cost(run, 100_000);
    const o = await cost(run, 300_000);
    expect(o.grew >= 0.5e6 || o.minors > 0).toBe(true);
  }, 120_000);
});
