/**
 * The mine's lamps in the cave material (`game/forest/caveMaterial.ts`, `shaders/caveLamps.wgsl`): the plugin reads the six lamps' uniforms at the diffuse update, `writeCaveLamps` fills them and allocates nothing (a source test and a heap test, which is proven able to fail).
 */
import { readFileSync } from "node:fs";
import v8 from "node:v8";
import vm from "node:vm";
import { PerformanceObserver, constants } from "node:perf_hooks";
import { idleTwitch } from "../../src/game/forest/mineScare/twitch.js";
import { ShoulderSmoke } from "../../src/game/forest/mineScare/smoke.js";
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

  it("keeps the feet and rock still while the chest and jaw follow the mine clock", () => {
    const vertex = caveDarkPlugin().getCustomCode?.("vertex")?.CUSTOM_VERTEX_UPDATE_WORLDPOS ?? "";
    expect(vertex).toContain("townWear.y >= 13.0");
    expect(vertex).toContain("position.y > 0.97");
    expect(vertex).toContain("material.caveLampTint.w");
    expect(vertex).toContain("brChin * brExhale");
    expect(vertex).not.toContain("//");
  });

  it("seals the roof to torch and lamp light while leaving the eye beam in front of the fog", () => {
    const code = caveDarkPlugin().getCustomCode?.("fragment")?.CUSTOM_FRAGMENT_UPDATE_DIFFUSE ?? "";
    const geometry = readFileSync(new URL("../../src/game/forest/mineInside/geometry.ts", import.meta.url), "utf8");
    expect(geometry).toMatch(/const roofSurface = .*wearKind: "grime".*wearKind2: "rust"/);
    expect(code).toContain("abs(tsSurf.z-4.0)<.01 && abs(tsWearV.y-1.0)<.01");
    expect(code).toContain("1.0,ckRoof)");
    expect(code).toContain("caveVeil=ckKeep*waVeil");
    expect(code.indexOf("let csGlow=")).toBeGreaterThan(code.indexOf("waShown=waShown*ckKeep"));
    expect(code).toContain("waShown=waShown*ckKeep");
    expect(code).toContain("caveHalo=caveHalo*caveVeil+waShown");
  });

  it("clips the ground haze to the visible ray and follows the graded floor and lamp levels", () => {
    const code = caveDarkPlugin().getCustomCode?.("fragment")?.CUSTOM_FRAGMENT_UPDATE_DIFFUSE ?? "";
    expect(code).toContain("material.caveGrade");
    expect(code).toContain("material.caveMist");
    expect(code).toContain("min(waFar,22.0)");
    expect(code).toContain("waScatter=waLamp.w");
    expect(code).toContain("waBounce=waBounce+waScatter");
    expect(code).toContain("mix(waView,waMistLight,waOpacity)");
  });

  it("reflects the actual lamps and damps the wake at the gravel margin", () => {
    const code = caveDarkPlugin().getCustomCode?.("fragment")?.CUSTOM_FRAGMENT_UPDATE_DIFFUSE ?? "";
    expect(code).toContain("material.caveFoot");
    expect(code).toContain("reflect(waDir,waN)");
    expect(code).toContain("waFresnel");
    expect(code).toContain("image*waCover");
  });

  it("holds the pose on pause and lets the shoulders follow each idle snap one beat later", () => {
    const pose = (seconds: number) => {
      const turn = [0, 0, .5, -1];
      idleTwitch(turn, seconds);
      return turn;
    };
    const frames = Array.from({length: 60 * 12}, (_, i) => pose(i / 60));
    // Count bursts, ignoring the one-beat gap inside a double snap.
    let bursts = 0, previous = -60;
    frames.forEach((turn, i) => {
      if (turn[1] === 0) return;
      if (i - previous > 6) bursts++;
      previous = i;
    });
    expect(bursts).toBeGreaterThanOrEqual(10);
    expect(bursts).toBeLessThanOrEqual(12);
    const peak = frames.findIndex(turn => Math.abs(turn[1]!) > .5);
    expect(peak).toBeGreaterThan(0);
    expect(pose(peak / 60)).toEqual(frames[peak]);
    expect(pose(peak / 60 + 1 / 24)[0]).toBeCloseTo(.31 * frames[peak]![1]!);
    expect(frames.some(turn => turn[1]! > .5)).toBe(true);
    expect(frames.some(turn => turn[1]! < -.5)).toBe(true);
    expect(frames.filter(turn => turn[1] === 0).length).toBeGreaterThan(frames.length * .75);
    expect(frames.every(turn => Math.abs(turn[1]!) <= 1 && turn[2] === .5 && turn[3] === -1)).toBe(true);
    const vertex = caveDarkPlugin().getCustomCode?.("vertex")?.CUSTOM_VERTEX_UPDATE_WORLDPOS ?? "";
    expect(vertex).toContain("material.caveTurn.y * brPose.w");
    expect(vertex).toContain("brMove + brLag + brJolt");
  });

  it("clips the rising smoke to cover and masks the skin after rim lighting", () => {
    const fragment = caveDarkPlugin().getCustomCode?.("fragment");
    expect(fragment?.CUSTOM_FRAGMENT_DEFINITIONS).toContain("fn brineMist(");
    const code = fragment?.CUSTOM_FRAGMENT_UPDATE_DIFFUSE ?? "";
    expect(code).toContain("shEnd=min(waFar,");
    expect(code).toContain("if(shEnd>shNear)");
    expect(code).toContain("shH=4.76+1.84*material.cavePose.z");
    const coat = code.indexOf("waView=mix(waView,waTint*");
    const ink = code.indexOf("waView=mix(waView,black,ink*weight)");
    expect(code).toContain("if(shSkin && tsWearV.y<13.38)");
    expect(coat).toBeGreaterThan(code.indexOf("waView=waView+rim"));
    expect(ink).toBeGreaterThan(coat);
    expect(code.indexOf("waView=mix(waView,shSmoke,shVeil)")).toBeGreaterThan(ink);
  });

  it("holds old smoke in world axes through a turn and resets it on flicker relocation", () => {
    const smoke = new ShoulderSmoke();
    const origin: number[] = [], drift: number[] = [], wake: number[] = [];
    const tick = (yaw: number, dt = 1/60, x = 0) => smoke.step(dt, yaw, x, 0, false, origin, drift, wake);
    tick(0);
    const previous = [...wake];
    tick(Math.PI / 2);
    expect(origin[1]).toBeCloseTo(-.49);
    expect(wake).toEqual(previous);
    for (let n = 0; n < 15; n++) tick(Math.PI / 2);
    // The younger puff has started moving but still trails the shoulder.
    expect(drift[0]).toBeLessThan(previous[0]!);
    expect(drift[0]).toBeGreaterThan(origin[0]!);
    expect(drift[1]).toBeLessThan(previous[1]!);
    expect(wake).toEqual(previous);
    const held = [...drift];
    tick(-1, 0);
    expect(drift).toEqual(held);
    for (let n = 0; n < 30; n++) tick(Math.PI / 2);
    expect(wake[0]).toBeCloseTo(.24);
    tick(0, 1/60, 4);
    expect(wake).toEqual(previous);
  });

  it("keeps the same smoke path at 30 and 60 Hz when the heading crosses pi", () => {
    const simulate = (fps: number) => {
      const smoke = new ShoulderSmoke();
      const origin: number[] = [], drift: number[] = [], wake: number[] = [];
      for (let i = 0; i <= fps; i++) {
        const yaw = 2.5 + i / fps;
        smoke.step(1 / fps, yaw > Math.PI ? yaw - 2 * Math.PI : yaw, 0, 0, false, origin, drift, wake);
      }
      return [...origin, ...drift, ...wake];
    };
    const fast = simulate(60);
    simulate(30).forEach((value, i) => expect(value).toBeCloseTo(fast[i]!, 5));
  });

  it("integrates the shaft to the local grade and lights the emitted smoke with the active lamps", () => {
    const code = caveDarkPlugin().getCustomCode?.("fragment")?.CUSTOM_FRAGMENT_UPDATE_DIFFUSE ?? "";
    expect(code).toContain("waLamp.y-waBase");
    expect(code).toContain("waOut=min(waFar,");
    expect(code).toContain("material.caveWake");
    expect(code).toContain("shLight=shLight+lamp.w");
  });

  it("declares lamp and body vec4 fields", () => {
    const ubo = caveDarkPlugin().getUniforms?.().ubo ?? [];
    expect(ubo.map((f) => f.name)).toEqual(["caveLampP0", "caveLampP1", "caveLampP2", "caveLampP3", "caveLampP4", "caveLampP5", "caveLampTint","caveBody","cavePose","caveTurn","caveGrade","caveMist","caveSource","caveDrift","caveWake","caveVent","caveFoot","caveGaze","caveSign","caveNext","caveHell"]);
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
