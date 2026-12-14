/**
 * The map's background work held to the clock (`mapBudget.ts`): a step of a coast chunk runs until `COAST_STEP_MS` have passed by the injected clock (the sample count only a ceiling) and makes the chunk `makeChunk` makes; a frame's units (the view's far parts, the tiles, the graph,
 * the phone, the tables, the route's search) stop when the frame's one budget is spent, a unit over at the most; and a village's layer is made in steps by the same clock.
 */
import "../../src/terrain.js";
import { describe, expect, it, vi } from "vitest";
import { roadCenterX } from "@csarkosh/engine/sim/olympic";
import { siteFor } from "../../src/sim/town/siteFor.js";
import type { Village } from "../../src/sim/villages/record.js";
import { COAST_STEP_MS, FRAME_BUDGET_MS, FrameBudget, UNITS_MAX } from "../../src/game/map/mapBudget.js";
import { CoastLayer, coastTownOf, makeChunk, type CoastChunk } from "../../src/game/map/mapCoast.js";
import { mapDataFor } from "../../src/game/map/mapData.js";
import { MapDrawer, type Scene } from "../../src/game/map/mapDraw.js";
import { createMapReady } from "../../src/game/map/mapReady.js";
import { PLANNED, roadTablesFor } from "../../src/game/map/mapRoads.js";
import { graphFor } from "../../src/game/map/mapRoute.js";
import { census } from "../villages/census.js";
import { RecordingCtx } from "./fakes.js";

const GROUND = vi.hoisted(() => ({ n: 0 }));
vi.mock("../../src/sim/town/siteGround.js", async (original) => {
  const m = await original<typeof import("../../src/sim/town/siteGround.js")>();
  return { ...m, siteGround: (...a: Parameters<typeof m.siteGround>) => (GROUND.n++, m.siteGround(...a)) };
});

const SEED = 20261121;
const data = mapDataFor(SEED);
const town = coastTownOf(data);
const strip = (c: CoastChunk): string => JSON.stringify({ ...c, used: 0 });

/** A clock that reads 0.5 ms later each time it is read: a ground sample of 0.5 ms, as the sample is the one thing the job's steps are timed by. */
const slow = (): (() => number) => {
  let t = 0;
  return () => (t += 0.5);
};

describe("a chunk's step by the clock", () => {
  it("does at most 2 samples of the ground in a step where each costs 0.5 ms, and the steps make the chunk makeChunk makes whole", () => {
    expect(COAST_STEP_MS).toBe(0.6);
    expect(FRAME_BUDGET_MS).toBe(1.0);
    for (const [level, index] of [[0, 1], [0, -1], [2, 2]] as const) {
      const layer = new CoastLayer(town);
      // A frame budget that never ends: only the step's own time holds it.
      const budget = new FrameBudget(slow(), 1e12);
      budget.begin();
      let worst = 0;
      let steps = 0;
      let made: CoastChunk | undefined;
      for (; made === undefined && steps < 20000; steps++) {
        const before = GROUND.n;
        made = layer.step(level, index, budget);
        worst = Math.max(worst, GROUND.n - before);
      }
      expect(made, `level ${level} index ${index} is made`).toBeDefined();
      expect(worst, `samples in a step, level ${level} index ${index}`).toBeLessThanOrEqual(2);
      expect(steps).toBeGreaterThan(50);
      expect(strip(made as CoastChunk), `level ${level} index ${index}`).toBe(strip(makeChunk(town, level, index)));
    }
  });

  it("stops at the frame's budget as well: a spent frame lets a step do one unit and no more", () => {
    const layer = new CoastLayer(town);
    const clock = slow();
    const budget = new FrameBudget(clock, 1.0);
    budget.begin();
    // The frame is spent before the step begins.
    clock();
    clock();
    clock();
    const before = GROUND.n;
    layer.step(0, 1, budget);
    expect(GROUND.n - before).toBeLessThanOrEqual(2);
  });

  it("is a ceiling of STEP_BUDGET samples without a budget, as it was", () => {
    const layer = new CoastLayer(town);
    const before = GROUND.n;
    layer.step(0, 1);
    expect(GROUND.n - before).toBeLessThanOrEqual(101);
    expect(GROUND.n - before).toBeGreaterThan(50);
  });
});

describe("a frame's whole background work", () => {
  it("ends when the frame's budget is spent, a unit over at the most: units of 0.4 ms against 1.0 ms are three", () => {
    graphFor(data);
    let t = 0;
    let made = 0;
    const budget = new FrameBudget(() => t, 1.0);
    const drawer = { makeNext: () => ((t += 0.4), ++made < 1000), makeExtra: () => false };
    const ready = createMapReady(data, drawer, () => undefined);
    budget.begin();
    ready.step([], 0, 0, budget);
    expect(made).toBe(3);
    expect(budget.units).toBe(3);
    expect(budget.spent()).toBeLessThanOrEqual(1.0 + 0.4 + 1e-9);
    // And a clock that does not move does not make a frame do it all: UNITS_MAX units.
    made = 0;
    const still = new FrameBudget(() => 0, 1.0);
    const quick = { makeNext: () => ++made < 1000, makeExtra: () => false };
    still.begin();
    createMapReady(data, quick, () => undefined).step([], 0, 0, still);
    expect(made).toBeLessThanOrEqual(UNITS_MAX);
  });

  it("gives the road tables nothing of a spent frame, and at most their own ceiling of a fresh one", () => {
    const tables = roadTablesFor(mapDataFor(6));
    const az = siteFor(6).anchor.z;
    tables.need(az + 40000);
    void roadCenterX;
    const spent = new FrameBudget(() => 0, 1.0);
    spent.begin();
    spent.units = UNITS_MAX;
    const before = PLANNED.tableCalls;
    tables.step(spent);
    expect(PLANNED.tableCalls - before).toBe(0);
    const fresh = new FrameBudget(() => 0, 1.0);
    fresh.begin();
    tables.step(fresh);
    expect(PLANNED.tableCalls - before).toBeGreaterThan(0);
    expect(PLANNED.tableCalls - before).toBeLessThanOrEqual(16);
  });

  it("makes a village's layer in steps by the clock: more calls of makeExtra than without a budget, the same layer", () => {
    const v = census(SEED)[7] as Village;
    const scene = (): Scene => {
      const view = { w: 390, h: 810, cx: (v.xLo + v.xHi) / 2, cz: (v.zLo + v.zHi) / 2, mpp: 1, turn: 0, cos: 1, sin: 0, markX: 195, markY: 405 };
      return { data, view, e: 0, night: 0, dpr: 2, large: true, soft: false, player: { x: view.cx, z: view.cz, heading: 0, driving: false }, route: null, waypoints: [], destination: null, slim: null, villages: [], nearVillages: [v] };
    };
    const calls = (budget: () => FrameBudget | undefined): { n: number; pins: number } => {
      const d = new MapDrawer(new RecordingCtx());
      d.onlyMade = true;
      const s = scene();
      d.draw(s);
      let n = 0;
      for (; n < 20000; n++) {
        const b = budget();
        b?.begin();
        if (!d.makeExtra(b)) break;
        d.draw(s);
      }
      d.draw(s);
      return { n, pins: d.shopPins.length };
    };
    // (The view's coast chunks are kept with the data: made by a first run, so that what is counted is the village's own steps.)
    calls(() => undefined);
    const plain = calls(() => undefined);
    const clocked = calls(() => new FrameBudget(slow(), 1e12));
    expect(clocked.pins).toBe(plain.pins);
    expect(plain.pins).toBe(3);
    expect(clocked.n).toBeGreaterThan(plain.n);
  }, 120_000);
});
