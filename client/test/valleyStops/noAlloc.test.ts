/**
 * The hard rule for the turnouts' hot paths: with the cells made, nothing is allocated per terrain sample (`valleyStopGroundInto`, and the mask where no lot is near), per wheel (`valleyStopSurfaceAt`) or per car step
 * (`turnoutKnock`, `turnoutTouching`, the picnic tables' wall `constrainTurnout`, and the mask beside a river trail's path). Held two ways, as `roadside/groundNoAlloc.test.ts` holds the pull-offs':
 *
 * (a) a source test over the hot functions: no object or array literal, no `new`, arrow function, spread, template, collection method, and no call but the ones listed;
 * (b) a heap test: 300,000 asks of each, at integer places (an integer is passed with no box) in the lots, round them, in cells with none and on the highway, grow the heap by under 0.5 MB and make no minor collection,
 *     with call folding off; and the same loop over a function that makes an object fails it.
 */
import "../../src/terrain.js";
import { readFileSync } from "node:fs";
import v8 from "node:v8";
import vm from "node:vm";
import { PerformanceObserver, constants } from "node:perf_hooks";
import { describe, expect, it } from "vitest";
import { CAR_RADIUS } from "../../src/sim/car/body.js";
import type { Car } from "../../src/sim/car/types.js";
import { VALLEY_GROUND_R, valleyStopFeatureMask, valleyStopGroundInto, valleyStopSurfaceAt } from "../../src/sim/valleyStops/ground.js";
import { heldFor, ASK, MADE } from "../../src/sim/valleyStops/lookup.js";
import { constrainTurnout, turnoutKnock, turnoutTouching } from "../../src/sim/valleyStops/things.js";
import { turnoutZ, type Turnout } from "../../src/sim/valleyStops/record.js";
import { SEEDS, turnoutsOf } from "./worlds.js";

const read = (f: string): string => readFileSync(new URL(`../../src/sim/valleyStops/${f}`, import.meta.url), "utf8");
const GROUND = read("ground.ts");
const LOOKUP = read("lookup.ts");
const THINGS = read("things.ts");

const HOT: readonly [string, string, string][] = [
  [GROUND, "ground.ts", "valleyStopGroundInto"],
  [GROUND, "ground.ts", "valleyStopSurfaceAt"],
  [LOOKUP, "lookup.ts", "heldFor"],
  [THINGS, "things.ts", "turnoutKnock"],
  [THINGS, "things.ts", "turnoutTouching"],
  [THINGS, "things.ts", "constrainTurnout"],
];
const CALLABLE = new Set(["floor", "sqrt", "max", "abs", "readingWithoutStops", "readingSite", "heldFor", "frameOf", "distanceOf", "hold", "fill", "making", "round", "touchesItem", "each", "pushOut", "apronOf"]);

function bodyOf(source: string, name: string): string {
  const start = source.indexOf(`export function ${name}(`);
  expect(start, `${name} is in the source`).toBeGreaterThanOrEqual(0);
  const open = source.indexOf("{\n", start);
  const close = source.indexOf("\n}\n", open);
  return source.slice(open, close + 2).replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
}

const OFFENDERS: readonly RegExp[] = [/(=|return|\(|,|:|\?)\s*\{/, /(=|return|\(|,|:|\?)\s*\[/, /\bnew\b/, /=>/, /\bfunction\b/, /\.\.\./, /`/, /\.(get|set|has|add|map|filter|slice|concat|push|keys|values|entries|forEach|assign)\(|\b(Map|Set|Object|Array|JSON)\b/];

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
/** Fractions handed to the calls are module constants (a number computed at the call is boxed by the test's own loop, not by what is measured). */
const FX = 0.31;
const FZ = 0.41;
const FHX = 0.6;
const FHZ = 0.8;

/** Integer places: in and round every turnout's lot of valleys -2 to 2, in cells with none, and on the highway and in the town. */
function places(): { xs: Int32Array; zs: Int32Array; lots: number } {
  const xs: number[] = [];
  const zs: number[] = [];
  for (const t of turnoutsOf(SEED)) {
    for (let a = -10; a <= 42; a += 4) for (let b = -3; b <= 24; b += 3) {
      xs.push(Math.round(t.x0 + a));
      zs.push(Math.round(turnoutZ(t, a, b)));
    }
  }
  const lots = xs.length;
  // Beside the river trails' paths: 3 to 5 m off them, inside their boxes and out of their bands, and on them.
  for (const t of turnoutsOf(SEED)) {
    for (let i = 4; i < t.pathN; i += 4) for (const d of [0, 3, 4, 5, -3, -4]) {
      xs.push(Math.round((t.px[i] as number) + d));
      zs.push(Math.round(t.pz[i] as number));
    }
  }
  for (let x = 100; x < 20000; x += 613) for (const z of [-17000, -8650, -300, 9700, 17000, 5000]) {
    xs.push(x);
    zs.push(z);
  }
  for (let z = -3000; z <= 3000; z += 97) {
    xs.push(40 + (z & 63));
    zs.push(z);
  }
  return { xs: Int32Array.from(xs), zs: Int32Array.from(zs), lots };
}

describe("the heap of the turnouts' hot paths, the cells made", () => {
  it("makes no cell and answers the places measured: some are laid, some are gravel", () => {
    const { xs, zs, lots } = places();
    const before = MADE[0] as number;
    let laid = 0;
    let gravel = 0;
    for (let i = 0; i < xs.length; i++) {
      if (valleyStopGroundInto(SEED, xs[i] as number, zs[i] as number, 60, 0, 0)) laid++;
      if (valleyStopSurfaceAt(SEED, xs[i] as number, zs[i] as number)) gravel++;
    }
    expect(laid, "places the stage lays ground at").toBeGreaterThan(lots / 8);
    expect(gravel).toBeGreaterThan(100);
    expect(typeof VALLEY_GROUND_R[0]).toBe("number");
    // The cells those asks made are counted; asking again makes none.
    const once = MADE[0] as number;
    for (let i = 0; i < xs.length; i++) valleyStopSurfaceAt(SEED, xs[i] as number, zs[i] as number);
    expect(MADE[0]).toBe(once);
    expect(once).toBeGreaterThanOrEqual(before);
    ASK[0] = 0;
    expect(heldFor(SEED)).toBeNull();
  });

  it("grows the heap by under 0.5 MB and makes no minor collection in 300,000 asks of each hot path, and the same loop over a function that makes an object fails it", async () => {
    const { xs, zs } = places();
    const m = xs.length;
    const cars: Car[] = [];
    // Cars about the lots that touch nothing (a hit stores a new speed, which is a number on the heap: the cost of a hit is the pull-offs' as well).
    for (let i = 0; cars.length < 64 && i < m; i++) {
      const j = (i * 37) % m;
      const probe = { id: 1, x: (xs[j] as number) + 0.37, y: 0, z: (zs[j] as number) + 0.41, hx: 0.6, hz: 0.8, speed: 8, slip: 0, steer: 0, yaw: 0, gear: 1, rpm: 650, shift: 0, controls: { throttle: 0, turn: 0, handbrake: false, boost: false, horn: false }, lights: false, owed: 0, seats: [0, 0, 0, 0] as [number, number, number, number] };
      if (turnoutKnock(SEED, { ...probe, seats: [0, 0, 0, 0] }, FX, FZ, FHX, FHZ) === 0) cars.push(probe);
    }
    expect(cars.length).toBe(64);
    const each = (): void => {};
    const mask = { tree: 1, clutter: 1, meadow: 1, bare: 0, loose: 1 };
    const ground = (n: number): number => {
      let sink = 0;
      for (let i = 0; i < n; i++) {
        const j = i % m;
        if (valleyStopGroundInto(SEED, xs[j] as number, zs[j] as number, 60, 0, 0)) sink += 1;
      }
      return sink;
    };
    const surface = (n: number): number => {
      let sink = 0;
      for (let i = 0; i < n; i++) {
        const j = i % m;
        if (valleyStopSurfaceAt(SEED, xs[j] as number, zs[j] as number)) sink += 1;
      }
      return sink;
    };
    const knock = (n: number): number => {
      let sink = 0;
      for (let i = 0; i < n; i++) {
        const car = cars[i & 63] as Car;
        car.speed = 8;
        sink += turnoutKnock(SEED, car, FX, FZ, FHX, FHZ);
      }
      return sink + CAR_RADIUS * 0;
    };
    // The mask returns its input where no lot is near; near one it makes a record (as a pull-off's does): measured over the places far from every lot.
    const far: number[] = [];
    for (let i = 0; i < m; i++) if (!valleyStopSurfaceAt(SEED, xs[i] as number, zs[i] as number) && !valleyStopGroundInto(SEED, xs[i] as number, zs[i] as number, 60, 0, 0) && valleyStopFeatureMask(SEED, xs[i] as number, zs[i] as number, mask) === mask) far.push(i);
    // Hulls about the lots and aprons that touch no table: the wall's answer is false and it writes nothing.
    const poses: { x: number; y: number; z: number }[] = [];
    const vel = { x: 1, y: 0, z: 0.5 };
    for (let i = 0; poses.length < 64 && i < m; i++) {
      const j = (i * 29) % m;
      const p = { x: xs[j] as number, y: 0, z: zs[j] as number };
      if (!constrainTurnout(SEED, { ...p }, { ...vel }, CAR_RADIUS)) poses.push(p);
    }
    expect(poses.length).toBe(64);
    const wall = (n: number): number => {
      let sink = 0;
      for (let i = 0; i < n; i++) if (constrainTurnout(SEED, poses[i & 63] as { x: number; y: number; z: number }, vel, CAR_RADIUS)) sink += 1;
      return sink + 1;
    };
    const touchingRun = (n: number): number => {
      let sink = 0;
      for (let i = 0; i < n; i++) {
        const j = far[i % far.length] as number;
        turnoutTouching(SEED, xs[j] as number, zs[j] as number, FHX, FHZ, each);
        sink += 1;
      }
      return sink;
    };
    const maskFar = (n: number): number => {
      let sink = 0;
      for (let i = 0; i < n; i++) {
        const j = far[i % far.length] as number;
        const r = valleyStopFeatureMask(SEED, xs[j] as number, zs[j] as number, mask);
        if (r === mask) sink += 1;
      }
      return sink;
    };
    const made = (n: number): number => {
      let sink = 0;
      for (let i = 0; i < n; i++) {
        const j = i % m;
        if (valleyStopGroundInto(SEED, xs[j] as number, zs[j] as number, 60, 0, 0)) {
          KEEP[i & 63] = { h: (VALLEY_GROUND_R[0] as number) * 1.5, dz: VALLEY_GROUND_R[2] as number };
          sink += 1;
        }
      }
      return sink;
    };
    const runs: [string, (n: number) => number][] = [["valleyStopGroundInto", ground], ["valleyStopSurfaceAt", surface], ["turnoutKnock", knock], ["turnoutTouching where nothing is touched", touchingRun], ["valleyStopFeatureMask far from a lot", maskFar], ["constrainTurnout touching nothing", wall]];
    for (const [, f] of runs) for (let r = 0; r < 3; r++) await cost(f, 100_000);
    for (let r = 0; r < 3; r++) await cost(made, 100_000);
    expect(far.length).toBeGreaterThan(50);
    for (const [name, f] of runs) {
      const got = await cost(f, 300_000);
      expect(got.minors, `${name}: grew ${(got.grew / 1e6).toFixed(3)} MB`).toBe(0);
      expect(got.grew, name).toBeLessThan(0.5e6);
    }
    const o = await cost(made, 300_000);
    expect(o.grew >= 0.5e6 || o.minors > 0, `an object: grew ${(o.grew / 1e6).toFixed(3)} MB, ${o.minors} minors`).toBe(true);
  }, 240_000);
});

void ({} as Turnout);
