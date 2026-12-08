/**
 * The hard rule for the villages' hot paths: with the villages made, nothing is allocated per terrain sample (`villageGroundInto`, and the mask where no building is near), per wheel (`villageSurfaceAt`), per car step
 * (`villageKnock`, `villageTouching`, the buildings' wall `constrainVillage`), per walker tick (`villageStepsNear`, the walked ground's door) or per limit ask (`villageLimitAt`), away from a village and inside one. Held as the turnouts' are
 * (`valleyStops/noAlloc.test.ts`): (a) a source test over the hot functions: no object or array literal, no `new`, arrow function, spread, template, collection method, and no call but the ones listed; (b) a heap test: 300,000
 * asks of each at integer places grow the heap by under 0.5 MB and make no minor collection, with call folding off; and the same loop over a function that makes an object fails it (the mutant control).
 */
import "../../src/terrain.js";
import { readFileSync } from "node:fs";
import v8 from "node:v8";
import vm from "node:vm";
import { PerformanceObserver, constants } from "node:perf_hooks";
import { describe, expect, it } from "vitest";
import { CAR_RADIUS } from "../../src/sim/car/body.js";
import type { Car } from "../../src/sim/car/types.js";
import { villageLimitInto } from "../../src/sim/villages/limit.js";
import { VILLAGE_GROUND_R, villageFeatureMask, villageGroundInto, villageSurfaceAt } from "../../src/sim/villages/ground.js";
import { ASK, heldVillage } from "../../src/sim/villages/lookup.js";
import { B_X, B_Z, BUILDING_STRIDE } from "../../src/sim/villages/record.js";
import { constrainVillage, villageKnock, villageStepsNear, villageTouching } from "../../src/sim/villages/things.js";
import { SEEDS, villagesOf } from "./census.js";

const read = (f: string): string => readFileSync(new URL(`../../src/sim/villages/${f}`, import.meta.url), "utf8");
const GROUND = read("ground.ts");
const LOOKUP = read("lookup.ts");
const THINGS = read("things.ts");
const LIMIT = read("limit.ts");

const HOT: readonly [string, string, string][] = [
  [GROUND, "ground.ts", "villageGroundInto"],
  [GROUND, "ground.ts", "villageSurfaceAt"],
  [LOOKUP, "lookup.ts", "heldVillage"],
  [THINGS, "things.ts", "villageKnock"],
  [THINGS, "things.ts", "villageTouching"],
  [THINGS, "things.ts", "constrainVillage"],
  [THINGS, "things.ts", "villageStepsNear"],
  [LIMIT, "limit.ts", "villageLimitInto"],
];
const CALLABLE = new Set(["highwayGroundInto", "highwayBlendShares", "heldHighway", "highwayHold", "floor", "sqrt", "max", "abs", "min", "readingWithoutStops", "readingSite", "heldVillage", "rectDistance", "hold", "round", "touchesItem", "each", "pushOut", "villageMaking"]);

function bodyOf(source: string, name: string): string {
  const start = source.indexOf(`export function ${name}(`);
  expect(start, `${name} is in the source`).toBeGreaterThanOrEqual(0);
  const open = source.indexOf("{\n", start);
  const close = source.indexOf("\n}\n", open);
  return source.slice(open, close + 2).replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
}

const OFFENDERS: readonly RegExp[] = [/(=|return|\(|,|:|\?)\s*\{/, /(=|return|\(|,|:|\?)\s*\[/, /\bnew\b/, /=>/, /\bfunction\b/, /\.\.\./, /`/, /\.(get|set|has|add|map|filter|slice|concat|push|keys|values|entries|forEach|assign)\(|\b(Map|Set)\b/];

describe("the hot functions' source", () => {
  for (const [source, file, name] of HOT) {
    it(`${name} (${file}) makes no object, array, closure, spread or collection and calls only what is listed`, () => {
      const body = bodyOf(source, name);
      expect(body.length).toBeGreaterThan(10);
      for (const re of OFFENDERS) expect(body, String(re)).not.toMatch(re);
      for (const m of body.matchAll(/\b([A-Za-z_][\w.]*)\(/g)) {
        const callee = m[1] as string;
        if (callee === "if" || callee === "for" || callee === "while") continue;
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

const SEED = SEEDS[0] as number;
const KEEP: unknown[] = new Array(64).fill(null);
const FX = 0.31;
const FHX = 0.6;
const FHZ = 0.8;

/** Integer places: in and round every village of the three seeds' first, beside the road, and away: other valleys' ground, the highway, the town. */
function places(): { xs: Int32Array; zs: Int32Array; inVillage: number } {
  const xs: number[] = [];
  const zs: number[] = [];
  for (const v of villagesOf(SEED)) {
    for (let i = 0; i < v.buildingCount; i++) {
      const cx = v.buildings[i * BUILDING_STRIDE + B_X] as number;
      const cz = v.buildings[i * BUILDING_STRIDE + B_Z] as number;
      for (let dx = -16; dx <= 16; dx += 4) for (let dz = -16; dz <= 16; dz += 4) {
        xs.push(Math.round(cx + dx));
        zs.push(Math.round(cz + dz));
      }
    }
  }
  const inVillage = xs.length;
  for (let x = 100; x < 20000; x += 613) for (const z of [-17000, -8650, -300, 9700, 17000, 5000]) {
    xs.push(x);
    zs.push(z);
  }
  for (let z = -3000; z <= 3000; z += 97) {
    xs.push(40 + (z & 63));
    zs.push(z);
  }
  return { xs: Int32Array.from(xs), zs: Int32Array.from(zs), inVillage };
}

describe("the heap of the villages' hot paths, the villages made", () => {
  it("answers the places measured: some are laid, some are gravel, some are walls", () => {
    const { xs, zs, inVillage } = places();
    let laid = 0;
    let gravel = 0;
    let wall = 0;
    for (let i = 0; i < xs.length; i++) {
      if (villageGroundInto(SEED, xs[i] as number, zs[i] as number, 60, 0, 0)) laid++;
      if (villageSurfaceAt(SEED, xs[i] as number, zs[i] as number)) gravel++;
      if (villageStepsNear(SEED, xs[i] as number, zs[i] as number) !== null) wall++;
    }
    expect(laid).toBeGreaterThan(inVillage / 8);
    expect(gravel).toBeGreaterThan(5);
    expect(wall).toBeGreaterThan(inVillage / 2);
    expect(typeof VILLAGE_GROUND_R[0]).toBe("number");
    ASK[0] = 0;
    ASK[1] = 0;
    expect(heldVillage(SEED)).toBeNull();
  });

  it("grows the heap by under 0.5 MB and makes no minor collection in 300,000 asks of each hot path, and the same loop over a function that makes an object fails it", async () => {
    const { xs, zs } = places();
    const m = xs.length;
    const cars: Car[] = [];
    for (let i = 0; cars.length < 64 && i < m; i++) {
      const j = (i * 37) % m;
      const probe = { id: 1, x: (xs[j] as number) + 0.37, y: 0, z: (zs[j] as number) + 0.41, hx: 0.6, hz: 0.8, speed: 8, slip: 0, steer: 0, yaw: 0, gear: 1, rpm: 650, shift: 0, controls: { throttle: 0, turn: 0, handbrake: false, boost: false, horn: false }, lights: false, owed: 0 } as unknown as Car;
      if (villageKnock(SEED, { ...probe, seats: [0, 0, 0, 0] } as Car, FX, FX, FHX, FHZ) === 0) cars.push(probe);
    }
    expect(cars.length).toBe(64);
    const each = (): void => {};
    const mask = { tree: 1, clutter: 1, meadow: 1, bare: 0, loose: 1 };
    const loop = (f: (x: number, z: number) => number): ((n: number) => number) => (n) => {
      let sink = 0;
      for (let i = 0; i < n; i++) sink += f(xs[i % m] as number, zs[i % m] as number);
      return sink;
    };
    const ground = loop((x, z) => (villageGroundInto(SEED, x, z, 60, 0, 0) ? 1 : 0));
    const surface = loop((x, z) => (villageSurfaceAt(SEED, x, z) ? 1 : 0));
    const steps = loop((x, z) => (villageStepsNear(SEED, x, z) === null ? 0 : 1));
    const limit = loop((x, z) => {
      villageLimitInto(SEED, x, z, 30);
      return 1;
    });
    const maskAll = loop((x, z) => (villageFeatureMask(SEED, x, z, mask) === mask ? 1 : 0));
    const touchingAll = loop((x, z) => {
      villageTouching(SEED, x, z, FHX, FHZ, each);
      return 1;
    });
    const knock = (n: number): number => {
      let sink = 0;
      for (let i = 0; i < n; i++) {
        const car = cars[i & 63] as Car;
        car.speed = 8;
        sink += villageKnock(SEED, car, FX, FX, FHX, FHZ);
      }
      return sink + CAR_RADIUS * 0;
    };
    // Hulls about the buildings that touch none: the wall's answer is false and it writes nothing; and inside a village's box.
    const poses: { x: number; y: number; z: number }[] = [];
    const vel = { x: 1, y: 0, z: 0.5 };
    for (let i = 0; poses.length < 64 && i < m; i++) {
      const j = (i * 29) % m;
      const p = { x: xs[j] as number, y: 0, z: zs[j] as number };
      if (!constrainVillage(SEED, { ...p }, { ...vel }, CAR_RADIUS)) poses.push(p);
    }
    expect(poses.length).toBe(64);
    const wall = (n: number): number => {
      let sink = 1;
      for (let i = 0; i < n; i++) if (constrainVillage(SEED, poses[i & 63] as { x: number; y: number; z: number }, vel, CAR_RADIUS)) sink += 1;
      return sink;
    };
    const made = (n: number): number => {
      let sink = 0;
      for (let i = 0; i < n; i++) {
        const j = i % m;
        if (villageGroundInto(SEED, xs[j] as number, zs[j] as number, 60, 0, 0)) {
          KEEP[i & 63] = { h: (VILLAGE_GROUND_R[0] as number) * 1.5, dz: VILLAGE_GROUND_R[2] as number };
          sink += 1;
        }
      }
      return sink;
    };
    // The mask makes a record where it shuts something (as the turnouts' does): measured over the places it returns its input at.
    const maskFar: number[] = [];
    for (let i = 0; i < m; i++) if (villageFeatureMask(SEED, xs[i] as number, zs[i] as number, mask) === mask) maskFar.push(i);
    expect(maskFar.length).toBeGreaterThan(100);
    const maskOpen = (n: number): number => {
      let sink = 0;
      for (let i = 0; i < n; i++) {
        const j = maskFar[i % maskFar.length] as number;
        if (villageFeatureMask(SEED, xs[j] as number, zs[j] as number, mask) === mask) sink += 1;
      }
      return sink;
    };
    void maskAll;
    const runs: [string, (n: number) => number][] = [
      ["villageGroundInto", ground], ["villageSurfaceAt", surface], ["villageStepsNear", steps], ["villageLimitInto", limit], ["villageTouching", touchingAll], ["villageKnock", knock], ["constrainVillage", wall], ["villageFeatureMask where it shuts nothing", maskOpen],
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
