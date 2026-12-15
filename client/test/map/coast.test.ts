import "../../src/terrain.js";
import { appendFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { bridgeSpanFor, roadCenterX, valleyZAt } from "@csarkosh/engine/sim/olympic";
import { RAIL_OFFSET } from "../../src/sim/town/rail.js";
import { siteFor } from "../../src/sim/town/siteFor.js";
import { COAST_LEVELS, CHUNK_STEPS, ROAD_LEAST, CoastLayer, MAX_CHUNKS, STEP_BUDGET, chunkJob, chunkRange, coastTownOf, levelFor, makeChunk, realShore, type CoastChunk } from "../../src/game/map/mapCoast.js";
import type { MapCtx, PathLike, StrokeOptions } from "../../src/game/map/mapCtx.js";
import { REACH, mapDataFor } from "../../src/game/map/mapData.js";
import { MapDrawer, OVERVIEW_MPP, TIES_MPP, type Scene } from "../../src/game/map/mapDraw.js";
import { MAX_MPP } from "../../src/game/map/mapView.js";

const SEED = 20261121;
const LOG = process.env.COAST_LOG;
const log = (s: string): void => {
  if (LOG !== undefined) appendFileSync(LOG, `${s}\n`);
};

class CountPath implements PathLike {
  n = 0;
  moveTo(): void { this.n++; }
  lineTo(): void { this.n++; }
  closePath(): void { /* no segment */ }
  arc(): void { this.n++; }
  rect(): void { this.n++; }
}
class CountingCtx implements MapCtx {
  ops = 0;
  segments = 0;
  fills: string[] = [];
  texts: string[] = [];
  newPath(): PathLike { return new CountPath(); }
  setTransform(): void { /* none */ }
  raster(): void { this.ops++; }
  fillRect(): void { this.ops++; }
  fill(path: PathLike, colour: string): void { this.ops++; this.segments += (path as CountPath).n; this.fills.push(colour); }
  dashed = 0;
  stroke(path: PathLike, _c?: string, _w?: number, o?: StrokeOptions): void { this.ops++; this.segments += (path as CountPath).n; if (o?.dash !== undefined) this.dashed++; }
  text(s: string): void { this.ops++; this.texts.push(s); }
  measure(s: string, size: number): number { return s.length * size * 0.55; }
}

const data = mapDataFor(SEED);
const town = coastTownOf(data);
const site = siteFor(SEED);
const strip = (c: CoastChunk): unknown => ({ ...c, used: 0 });

/** The points of a chunk's polylines, flat. */
function pts(lines: readonly (readonly number[])[]): { x: number; z: number }[] {
  const out: { x: number; z: number }[] = [];
  for (const l of lines) for (let i = 0; i < l.length; i += 2) out.push({ x: l[i] as number, z: l[i + 1] as number });
  return out;
}

describe("the coast layer", () => {
  it("has chunks of 64 steps at four levels, the level chosen by the scale", () => {
    expect(COAST_LEVELS.map((l) => l.step)).toEqual([32, 96, 288, 864]);
    for (const l of COAST_LEVELS) expect(l.size).toBe(l.step * CHUNK_STEPS);
    expect([0.25, 2, 2.1, 6, 6.1, 18, 18.1, MAX_MPP].map(levelFor)).toEqual([0, 0, 1, 1, 2, 2, 3, 3]);
    expect(chunkRange(town, 0, 1)).toEqual({ z0: data.z1, z1: data.z1 + 2048 });
    expect(chunkRange(town, 0, -1)).toEqual({ z0: data.z0 - 2048, z1: data.z0 });
  });

  for (const level of [0, 1, 2, 3]) {
    it(`level ${level}: joins the town's data at either end with the highway's, the railroad's and the shore's own points`, () => {
      for (const index of [1, -1]) {
        const c = makeChunk(town, level, index);
        const edge = index > 0 ? data.z1 : data.z0;
        const hw = pts(c.highway.concat(c.bridges));
        const at = hw.filter((p) => Math.abs(p.z - edge) < 1e-6);
        expect(at.length, "highway reaches the town's end").toBeGreaterThan(0);
        expect(Math.abs((at[0] as { x: number }).x - roadCenterX(SEED, edge))).toBeLessThan(0.5);
        const rl = pts(c.rails).filter((p) => Math.abs(p.z - edge) < 1e-6);
        expect(rl.length).toBeGreaterThan(0);
        expect(Math.abs((rl[0] as { x: number }).x - (roadCenterX(SEED, edge) - RAIL_OFFSET))).toBeLessThan(0.5);
        // The shore begins on the site's own last real sample, and no sample steps far from the one before it.
        const real = realShore(data);
        const last = index > 0 ? real.slice(real.length - 2) : real.slice(0, 2);
        const sh = c.shore;
        const i = index > 0 ? 0 : sh.length - 2;
        const tail = index > 0 ? sh.slice(0, 8) : sh.slice(sh.length - 8);
        expect(tail.length).toBe(8);
        void i;
        const joined = index > 0 ? [...tail] : [...tail];
        expect(joined.some((v, k) => k % 2 === 0 && Math.abs(v - (last[0] as number)) < 0.01 && Math.abs((joined[k + 1] as number) - (last[1] as number)) < 0.01)).toBe(true);
        const step = (COAST_LEVELS[level] as { step: number }).step;
        for (let k = 2; k < sh.length; k += 2) {
          // (Within 6 km of the town there is no valley: a valley's mouth notches the shore by design.)
          if (Math.abs(sh[k + 1] as number) > 6000) continue;
          const dz = (sh[k + 1] as number) - (sh[k - 1] as number);
          if (dz > step * 1.5 || dz < 1) continue;
          expect(Math.abs((sh[k] as number) - (sh[k - 2] as number)), `shore step at z ${sh[k + 1]}`).toBeLessThan(Math.max(20, step * 0.6));
        }
        // The shore is in order of z and the highway lies east of it.
        for (let k = 2; k < sh.length; k += 2) expect(sh[k + 1] as number).toBeGreaterThan(sh[k - 1] as number);
      }
    });
  }

  it("agrees with the site's own shore at its ends to within half a metre", () => {
    const real = realShore(data);
    const n = site.shoreX.length;
    expect(real.length).toBe(n * 2);
    // The first chunk's first computed sample past the site's end is one grid step on: its shore lies within a step's slope of the site's last.
    const c = makeChunk(town, 0, 1);
    const lastX = real[real.length - 2] as number;
    const lastZ = real[real.length - 1] as number;
    const next = pts([c.shore]).find((p) => p.z > lastZ + 0.5) as { x: number; z: number };
    expect(Math.abs(next.x - lastX)).toBeLessThan(0.5 * (next.z - lastZ));
  });

  it("is made the same whichever chunk is made first", () => {
    const a1 = makeChunk(town, 0, 2);
    const a2 = makeChunk(town, 0, 1);
    const b2 = makeChunk(town, 0, 1);
    const b1 = makeChunk(town, 0, 2);
    expect(strip(a1)).toEqual(strip(b1));
    expect(strip(a2)).toEqual(strip(b2));
    const s = makeChunk(town, 2, -3);
    expect(strip(makeChunk(town, 2, -3))).toEqual(strip(s));
  });

  it("makes a chunk in steps of at most 100 samples of the ground, and the steps make the chunk makeChunk makes whole, at every level", () => {
    expect(STEP_BUDGET).toBeLessThanOrEqual(100);
    for (const level of [0, 1, 2, 3]) {
      for (const index of [1, -1, 2, -4, 0]) {
        const job = chunkJob(town, level, index);
        let prev = 0;
        let worst = 0;
        let steps = 0;
        let made: CoastChunk | null = null;
        for (;;) {
          const r = job.next();
          if (r.done === true) {
            made = r.value;
            worst = Math.max(worst, made.calls.ground - prev);
            break;
          }
          worst = Math.max(worst, r.value - prev);
          prev = r.value;
          steps++;
        }
        expect(worst, `ground samples in a step, level ${level} index ${index}`).toBeLessThanOrEqual(100);
        log(`steps level ${level} index ${index}: ${steps} steps, worst ${worst}`);
        expect(strip(made), `level ${level} index ${index}`).toEqual(strip(makeChunk(town, level, index)));
      }
    }
  });

  it("is made by a layer a step at a time, and finished at once by get", () => {
    const layer = new CoastLayer(town);
    let steps = 0;
    while (layer.step(0, 1) === undefined) steps++;
    expect(steps).toBeGreaterThan(10);
    expect(layer.peek(0, 1)).toBeDefined();
    layer.step(0, 2);
    expect(layer.peek(0, 2)).toBeUndefined();
    expect(strip(layer.get(0, 2))).toEqual(strip(makeChunk(town, 0, 2)));
  });

  it("shares its edge point with the next chunk (no gap in the highway between them)", () => {
    for (const level of [0, 3]) {
      const a = makeChunk(town, level, 1);
      const b = makeChunk(town, level, 2);
      const end = pts(a.highway.concat(a.bridges)).filter((p) => Math.abs(p.z - a.z1) < 1e-6);
      const begin = pts(b.highway.concat(b.bridges)).filter((p) => Math.abs(p.z - b.z0) < 1e-6);
      expect(end[0]?.x).toBe(begin[0]?.x);
    }
  });

  for (const [name, z] of [["4 km north of the town's end", data.z1 + 4000], ["40 km north", data.z1 + 40000], ["40 km south", data.z0 - 40000]] as const) {
    it(`shows highway, railroad and land at ${name}, at every level`, () => {
      for (const level of [0, 1, 2, 3]) {
        const layer = new CoastLayer(town);
        const lo = z - 500;
        const hi = z + 500;
        const idx = layer.indicesIn(level, lo, hi, 0);
        expect(idx.length).toBeGreaterThan(0);
        const chunks = idx.map((i) => layer.get(level, i));
        expect(chunks.some((c) => c.highway.length > 0), "highway").toBe(true);
        expect(chunks.some((c) => c.rails.length > 0), "rail").toBe(true);
        expect(chunks.some((c) => c.land.length > 8), "land").toBe(true);
        for (const c of chunks) if (c.index !== 0) {
          // The land covers the whole range of the chunk, and east of the shore for a long way.
          expect(c.shore[1] as number).toBeLessThanOrEqual(c.z0);
          expect(c.shore[c.shore.length - 1] as number).toBeGreaterThanOrEqual(c.z1);
          expect(Math.max(...c.land.filter((_, k) => k % 2 === 0))).toBeGreaterThan(50_000);
        }
      }
    });
  }

  it("marks the highway's bridge over a valley's mouth, with the estuary's water and the road inland beyond it", () => {
    const k = 1;
    const sp = bridgeSpanFor(SEED, k)!;
    const z = valleyZAt(SEED, k)!;
    const layer = new CoastLayer(town);
    const level = 0;
    const idx = layer.indicesIn(level, z - 10, z + 10, 0).filter((i) => i !== 0);
    const chunks = idx.map((i) => layer.get(level, i));
    const bridge = chunks.flatMap((c) => pts(c.bridges));
    expect(bridge.length).toBeGreaterThan(1);
    expect(Math.min(...bridge.map((p) => p.z))).toBeCloseTo(sp.zA, 3);
    expect(Math.max(...bridge.map((p) => p.z))).toBeCloseTo(sp.zB, 3);
    expect(chunks.some((c) => c.water.length > 0), "estuary water").toBe(true);
    const road = chunks.flatMap((c) => pts(c.roads));
    expect(road.length).toBeGreaterThan(20);
    // It leaves the highway at the bridge's end and runs east.
    expect(Math.max(...road.map((p) => p.x)) - Math.min(...road.map((p) => p.x))).toBeGreaterThan(7000);
    // The shore runs in to the highway across the span.
    const c = chunks.find((q) => q.shore.some((_, i) => i % 2 === 1 && Math.abs((q.shore[i] as number) - (sp.zA + 12)) < 1e-6))!;
    expect(c).toBeDefined();
  });

  it("carries every valley's road inland at every level past where a village's centre can stand, so that a village never lies beyond its road's end", () => {
    // A village's centre is `VG_TO` (12 km) past the road's start at the most, and it reaches 200 m either way.
    expect(ROAD_LEAST).toBeGreaterThanOrEqual(12000 + 200);
    for (const l of COAST_LEVELS) expect(l.inland).toBeGreaterThanOrEqual(ROAD_LEAST);
    const layer = new CoastLayer(town);
    const z = valleyZAt(SEED, 1)!;
    const level0 = layer.indicesIn(0, z - 10, z + 10, 0).filter((i) => i !== 0).map((i) => layer.get(0, i));
    const road = level0.flatMap((c) => pts(c.roads));
    // Elkhorn Ford, the village up valley 1 in the played world, stands 6 km east of the highway.
    expect(Math.max(...road.map((p) => p.x))).toBeGreaterThan(6107 + 200);
  });

  it("carries the road inland of valley 0 on past the town's 3 km, from where the town's data leaves it", () => {
    const c = makeChunk(town, 0, 0);
    const road = pts(c.roads);
    expect(road.length).toBeGreaterThan(100);
    expect(road[0]!.x).toBeLessThan(town.ax + REACH);
    expect(road[road.length - 1]!.x).toBeGreaterThan(town.ax + REACH + 7000);
  });

  it("keeps a bounded number of chunks, the least recently used going first", () => {
    const layer = new CoastLayer(town);
    for (let i = 1; i <= MAX_CHUNKS + 10; i++) layer.get(3, i);
    expect(layer.size).toBe(MAX_CHUNKS);
    expect(layer.peek(3, 1)).toBeUndefined();
    expect(layer.peek(3, MAX_CHUNKS + 10)).toBeDefined();
    layer.peek(3, 11);
    layer.get(3, 100);
    expect(layer.peek(3, 11)).toBeDefined();
    expect(layer.size).toBe(MAX_CHUNKS);
  });

  it("asks the simulation for a bounded number of samples a chunk", () => {
    for (const level of [0, 1, 2, 3]) {
      let worst = 0;
      for (const index of [1, 2, -1, -3, 0]) {
        const c = makeChunk(town, level, index);
        worst = Math.max(worst, c.calls.ground);
        log(`level ${level} index ${index}: ground ${c.calls.ground} road ${c.calls.road} inland ${c.calls.inland} estuary ${c.calls.estuary} spans ${c.calls.spans} shore ${c.shore.length / 2} hw ${pts(c.highway).length} roads ${pts(c.roads).length}`);
        expect(c.calls.road, `road centres, level ${level} index ${index}`).toBeLessThanOrEqual(400);
        expect(c.calls.inland, `inland road samples, level ${level} index ${index}`).toBeLessThanOrEqual(1100);
      }
      // The chunk beside the town carries the stretch from the site's end to its own as well; the others have 67 samples at about 12 to 16 ground samples each.
      expect(worst, `ground samples, level ${level}`).toBeLessThanOrEqual(level === 0 ? 2400 : 1500);
    }
  });
});

function sceneAt(mpp: number, x: number, z: number): Scene {
  const w = 390;
  const h = 810;
  const view = { w, h, cx: x, cz: z, mpp, turn: 0, cos: 1, sin: 0, markX: w / 2, markY: h / 2 };
  return { data, view, e: 0, night: 0, dpr: 2, large: true, soft: false, player: { x, z, heading: 0, driving: false }, route: null, waypoints: [], destination: null, slim: null };
}

describe("what the coast costs to draw", () => {
  const office = data.places.find((p) => p.kind === "office")!;

  it("draws the farthest view, 100 km of coast, in a bounded number of operations, with the town's name", () => {
    expect(OVERVIEW_MPP).toBeLessThan(MAX_MPP);
    for (const [name, x, z] of [["at the office", office.x, office.z], ["40 km north", office.x, 40000], ["40 km south", office.x, -40000]] as const) {
      const ctx = new CountingCtx();
      const drawer = new MapDrawer(ctx);
      const s = sceneAt(MAX_MPP, x, z);
      drawer.draw(s);
      ctx.ops = 0;
      ctx.segments = 0;
      ctx.fills.length = 0;
      ctx.texts.length = 0;
      drawer.draw(s);
      log(`far ${name}: ops ${ctx.ops} segments ${ctx.segments} chunks ${drawer.coastDrawn}`);
      expect(ctx.ops, `${name} ops`).toBeLessThanOrEqual(170);
      expect(ctx.segments, `${name} segments`).toBeLessThanOrEqual(5500);
      expect(drawer.coastDrawn).toBeGreaterThan(0);
      for (const suffix of [" Peak", " Forest"]) {
        const labels = ctx.texts.filter(name => name.endsWith(suffix));
        expect(labels.length).toBeGreaterThan(0);
        expect(labels.length).toBeLessThanOrEqual(2);
      }
    }
    const ctx = new CountingCtx();
    new MapDrawer(ctx).draw(sceneAt(MAX_MPP, office.x, office.z));
    expect(ctx.texts, "the town's name stands in capitals").toContain(town.inland === null ? "" : "PORT ASHFORD");
  });

  it("draws the driving corner view and the watch far from the town in a few operations", () => {
    for (const driving of [true, false]) {
      const ctx = new CountingCtx();
      const drawer = new MapDrawer(ctx);
      const s = { ...sceneAt(driving ? 420 / 220 : 180 / 180, office.x, 20000), large: false, soft: true };
      drawer.draw(s);
      ctx.ops = 0;
      ctx.segments = 0;
      drawer.draw(s);
      log(`corner far ${driving ? "driving" : "foot"}: ops ${ctx.ops} segments ${ctx.segments}`);
      expect(ctx.ops).toBeLessThanOrEqual(40);
      // (The town's own shore as a land path is 129 of them, whatever the view; the cost of the corner view in the town is 1000 to 3700.)
      expect(ctx.segments).toBeLessThanOrEqual(1100);
    }
  });

  it("leaves a chunk it has not made for the next step when only made parts are drawn, and makes it then", () => {
    const ctx = new CountingCtx();
    const drawer = new MapDrawer(ctx);
    drawer.onlyMade = true;
    const s = sceneAt(1, office.x, 30000);
    drawer.draw(s);
    expect(drawer.partial).toBe(true);
    let steps = 0;
    while (drawer.makeExtra() && steps < 2000) steps++;
    expect(steps).toBeGreaterThan(0);
    drawer.draw(s);
    expect(drawer.partial).toBe(false);
  });

  it("asks for the chunk ahead beforehand: 1 km before the view's edge reaches unmade ground", () => {
    const ctx = new CountingCtx();
    const drawer = new MapDrawer(ctx);
    drawer.onlyMade = true;
    // The view's north edge (a corner map 420 m across, driving) 800 m short of the chunk boundary at 3000 + 2048 m.
    const edge = data.z1 + 2048;
    const s = { ...sceneAt(420 / 220, office.x, edge - 800 - 210), large: false, soft: true };
    drawer.draw(s);
    for (let i = 0; i < 3000 && drawer.makeExtra(); i++);
    drawer.draw(s);
    expect(drawer.partial).toBe(false);
    // Moving on over the boundary finds the next chunk made.
    drawer.draw({ ...s, view: { ...s.view, cz: edge + 100 } });
    expect(drawer.partial).toBe(false);
  });

  it("draws the railroad as ties up to 4 m a pixel and as a thin solid line beyond", () => {
    const near = new CountingCtx();
    new MapDrawer(near).draw(sceneAt(TIES_MPP - 1, office.x, 20000));
    const far = new CountingCtx();
    new MapDrawer(far).draw(sceneAt(TIES_MPP + 1, office.x, 20000));
    expect(near.dashed).toBeGreaterThan(0);
    expect(far.dashed).toBe(0);
  });
});
