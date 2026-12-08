/**
 * The hard rule for the highway villages' hot paths, as the valleys' (`noAlloc.test.ts`): with the village made, nothing is allocated per terrain sample (the ground, the mask, the cliff keep), per wheel, per car step, per walker tick, away from a
 * village on the highway and inside one. (a) a source test over the new hot functions; (b) a heap test of 300,000 asks of each at integer places, call folding off, with the mutant control.
 */
import "../../src/terrain.js";
import { readFileSync } from "node:fs";
import v8 from "node:v8";
import vm from "node:vm";
import { PerformanceObserver, constants } from "node:perf_hooks";
import { describe, expect, it } from "vitest";
import { CAR_RADIUS } from "../../src/sim/car/body.js";
import type { Car } from "../../src/sim/car/types.js";
import { VILLAGE_GROUND_R, villageFeatureMask, villageGroundInto, villageSurfaceAt } from "../../src/sim/villages/ground.js";
import { villageKeepD } from "../../src/sim/villages/keep.js";
import { ASK, heldHighway, heldVillage } from "../../src/sim/villages/lookup.js";
import { highwayCentreAt } from "../../src/sim/villages/record.js";
import { constrainVillage, villageKnock, villageStepsNear, villageTouching } from "../../src/sim/villages/things.js";
import { fixtures } from "./highwayCensus.js";

const read = (f: string): string => readFileSync(new URL(`../../src/sim/villages/${f}`, import.meta.url), "utf8");
const GROUND = read("ground.ts");
const LOOKUP = read("lookup.ts");
const KEEP = read("keep.ts");

const HOT: readonly [string, string, string][] = [
  [GROUND, "ground.ts", "highwayGroundInto"],
  [GROUND, "ground.ts", "highwayBlendShares"],
  [LOOKUP, "lookup.ts", "heldHighway"],
  [KEEP, "keep.ts", "villageKeepD"],
];
const CALLABLE = new Set(["highwayHold", "floor", "sqrt", "max", "abs", "min", "smootherstepInto", "heldHighway", "villageMaking", "readingSite", "readingWithoutStops", "ease"]);

function bodyOf(source: string, name: string): string {
  const start = source.indexOf(`function ${name}(`);
  expect(start, `${name} is in the source`).toBeGreaterThanOrEqual(0);
  const open = source.indexOf("{\n", start);
  const close = source.indexOf("\n}\n", open);
  return source.slice(open, close + 2).replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
}

const OFFENDERS: readonly RegExp[] = [/(=|return|\(|,|:|\?)\s*\{/, /(=|return|\(|,|:|\?)\s*\[/, /\bnew\b/, /=>/, /\bfunction\b/, /\.\.\./, /`/, /\.(get|set|has|add|map|filter|slice|concat|push|keys|values|entries|forEach|assign)\(|\b(Map|Set)\b/];

describe("the highway villages' hot functions' source", () => {
  for (const [source, file, name] of HOT) {
    it(`${name} (${file}) makes no object, array, closure, spread or collection and calls only what is listed`, () => {
      const body = bodyOf(source, name);
      expect(body.length).toBeGreaterThan(10);
      for (const re of OFFENDERS) expect(body, String(re)).not.toMatch(re);
      for (const m of body.matchAll(/\b([A-Za-z_][\w.]*)\(/g)) {
        const callee = m[1] as string;
        if (callee === "if" || callee === "for" || callee === "while") continue;
        if (name === "villageKeepD" && callee === "Object.freeze") continue;
        expect(CALLABLE.has(callee), `${name} calls ${callee}`).toBe(true);
      }
    });
  }
});

v8.setFlagsFromString("--expose_gc");
v8.setFlagsFromString("--max-inlined-bytecode-size=0");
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

const KEEP_ALIVE: unknown[] = new Array(64).fill(null);
const FHX = 0.6;
const FHZ = 0.8;

/** Integer places in and round the fixture village (its buildings, terrace, face and ends), and away from it on the highway and inland. */
function places(): { seed: number; xs: Int32Array; zs: Int32Array; inVillage: number } {
  const f = fixtures()[0] as ReturnType<typeof fixtures>[number];
  const v = f.v;
  const xs: number[] = [];
  const zs: number[] = [];
  for (let z = Math.floor(v.zA) - 30; z <= v.zB + 30; z += 3) for (let u = -8; u <= 60; u += 4) {
    xs.push(Math.round(highwayCentreAt(v, z) + u));
    zs.push(z);
  }
  const inVillage = xs.length;
  for (let z = v.zA - 4000; z <= v.zB + 4000; z += 97) for (const u of [-30, 0, 14, 80]) {
    if (z > v.zA - 80 && z < v.zB + 80) continue;
    xs.push(Math.round(highwayCentreAt(v, v.zA) + u));
    zs.push(z);
  }
  return { seed: f.seed, xs: Int32Array.from(xs), zs: Int32Array.from(zs), inVillage };
}

describe("the heap of the highway villages' hot paths, the village made", () => {
  it("answers the places measured: some are laid, some are gravel, some are walls", () => {
    const { seed, xs, zs, inVillage } = places();
    let laid = 0;
    let gravel = 0;
    let wall = 0;
    for (let i = 0; i < xs.length; i++) {
      if (villageGroundInto(seed, xs[i] as number, zs[i] as number, 60, 0, 0)) laid++;
      if (villageSurfaceAt(seed, xs[i] as number, zs[i] as number)) gravel++;
      if (villageStepsNear(seed, xs[i] as number, zs[i] as number) !== null) wall++;
    }
    expect(laid).toBeGreaterThan(inVillage / 4);
    expect(gravel).toBeGreaterThan(5);
    expect(wall).toBeGreaterThan(5);
    expect(typeof VILLAGE_GROUND_R[0]).toBe("number");
    ASK[0] = 0;
    ASK[1] = 5000;
    expect(heldVillage(seed)).toBeNull();
    expect(heldHighway(seed)).toBeNull();
  });

  it("grows the heap by under 0.5 MB and makes no minor collection in 300,000 asks of each hot path, and the same loop over a function that makes an object fails it", async () => {
    const { seed, xs, zs } = places();
    const m = xs.length;
    const each = (): void => {};
    const mask = { tree: 1, clutter: 1, meadow: 1, bare: 0, loose: 1 };
    const loop = (f: (x: number, z: number) => number): ((n: number) => number) => (n) => {
      let sink = 0;
      for (let i = 0; i < n; i++) sink += f(xs[i % m] as number, zs[i % m] as number);
      return sink;
    };
    const ground = loop((x, z) => (villageGroundInto(seed, x, z, 60, 0.1, 0.2) ? 1 : 0));
    const surface = loop((x, z) => (villageSurfaceAt(seed, x, z) ? 1 : 0));
    const steps = loop((x, z) => (villageStepsNear(seed, x, z) === null ? 0 : 1));
    const keep = loop((x, z) => (villageKeepD(seed, x - 5200, 0, z) === null ? 0 : 1));
    const touchingAll = loop((x, z) => {
      villageTouching(seed, x, z, FHX, FHZ, each);
      return 1;
    });
    const held = loop((x, z) => {
      ASK[0] = x;
      ASK[1] = z;
      return heldVillage(seed) === null ? 0 : 1;
    });
    const cars: Car[] = [];
    for (let i = 0; cars.length < 64 && i < m; i++) {
      const j = (i * 37) % m;
      cars.push({ id: 1, x: (xs[j] as number) + 0.37, y: 0, z: (zs[j] as number) + 0.41, hx: 0.6, hz: 0.8, speed: 8, slip: 0, steer: 0, yaw: 0, gear: 1, rpm: 650, shift: 0, controls: { throttle: 0, turn: 0, handbrake: false, boost: false, horn: false }, lights: false, owed: 0, seats: [0, 0, 0, 0] } as unknown as Car);
    }
    const knock = (n: number): number => {
      let sink = 0;
      for (let i = 0; i < n; i++) {
        const car = cars[i & 63] as Car;
        car.speed = 8;
        sink += villageKnock(seed, car, 0.31, 0.31, FHX, FHZ);
      }
      return sink + CAR_RADIUS * 0;
    };
    const poses: { x: number; y: number; z: number }[] = [];
    const vel = { x: 1, y: 0, z: 0.5 };
    for (let i = 0; poses.length < 64 && i < m; i++) {
      const j = (i * 29) % m;
      const p = { x: xs[j] as number, y: 0, z: zs[j] as number };
      if (!constrainVillage(seed, { ...p }, { ...vel }, CAR_RADIUS)) poses.push(p);
    }
    const wall = (n: number): number => {
      let sink = 1;
      for (let i = 0; i < n; i++) if (constrainVillage(seed, poses[i & 63] as { x: number; y: number; z: number }, vel, CAR_RADIUS)) sink += 1;
      return sink;
    };
    const made = (n: number): number => {
      let sink = 0;
      for (let i = 0; i < n; i++) {
        const j = i % m;
        if (villageGroundInto(seed, xs[j] as number, zs[j] as number, 60, 0, 0)) {
          KEEP_ALIVE[i & 63] = { h: (VILLAGE_GROUND_R[0] as number) * 1.5, dz: VILLAGE_GROUND_R[2] as number };
          sink += 1;
        }
      }
      return sink;
    };
    // The mask makes a record where it shuts something: measured over the places it returns its input at.
    const maskFar: number[] = [];
    for (let i = 0; i < m; i++) if (villageFeatureMask(seed, xs[i] as number, zs[i] as number, mask) === mask) maskFar.push(i);
    expect(maskFar.length).toBeGreaterThan(100);
    const maskOpen = (n: number): number => {
      let sink = 0;
      for (let i = 0; i < n; i++) {
        const j = maskFar[i % maskFar.length] as number;
        if (villageFeatureMask(seed, xs[j] as number, zs[j] as number, mask) === mask) sink += 1;
      }
      return sink;
    };
    const runs: [string, (n: number) => number][] = [
      ["villageGroundInto", ground], ["villageSurfaceAt", surface], ["villageStepsNear", steps], ["villageTouching", touchingAll], ["villageKnock", knock], ["constrainVillage", wall], ["heldVillage", held], ["villageKeepD", keep],
      ["villageFeatureMask where it shuts nothing", maskOpen],
    ];
    for (const [, f] of runs) for (let r = 0; r < 3; r++) await cost(f, 100_000);
    for (let r = 0; r < 3; r++) await cost(made, 100_000);
    for (const [name, f] of runs) {
      const got = await cost(f, 300_000);
      expect(got.minors, `${name}: grew ${(got.grew / 1e6).toFixed(3)} MB`).toBe(0);
      expect(got.grew, name).toBeLessThan(0.5e6);
    }
    const o = await cost(made, 300_000);
    expect(o.grew >= 0.5e6 || o.minors > 0, `an object: grew ${(o.grew / 1e6).toFixed(3)} MB, ${o.minors} minors`).toBe(true);
  }, 240_000);
});
