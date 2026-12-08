/**
 * The mines in the forest's stream (`game/forest/placeParts.ts`): the mine items of the cells round a place, learned at most `MINE_LEARN` a call and kept in a memo of at most 256, the reaches (the cabins'), the part's place in
 * the stream, and the mine's voice (kind 5: not a light, so that the light stream names nothing for it, never out, a key of its own).
 */
import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import type { RenderHost } from "@csarkosh/engine/game/lite/renderGame";
import { mineVoice, type ForestLight } from "../../src/game/forest/lights.js";
import { resetLights } from "../../src/game/forest/lightTrip.js";
import { FOREST_FULL, FOREST_LOW, MINE_LEARN, MINE_MEMO_MOST, createForestStream, distanceToMineItem, forestLightsAround, forestMineItemsNear, forestMineMemoSize, forestMineVoicesAround, forestVoicesAround, type ForestItem, type MineItem } from "../../src/game/forest/placeParts.js";
import { MINE_CELL } from "../../src/sim/forest/mineSite.js";
import { minePlan } from "../../src/sim/forest/mine.js";
import type { RailDraw } from "../../src/game/town/railParts.js";
import { ALL_SEEDS } from "../town/estuaryZones.js";
import { manyMines } from "./mines.js";

describe("the forest's mine items", () => {
  const m = manyMines()[0] as ReturnType<typeof manyMines>[number];
  const { seed } = m;

  it("finds a known mine after enough calls, learning at most three cells a call, and names it with its plan, its distance and a stable key", () => {
    const out: MineItem[] = [];
    const before = forestMineMemoSize();
    forestMineItemsNear(seed, m.plan.x, m.plan.z, 1800, out);
    expect(forestMineMemoSize() - before).toBeLessThanOrEqual(MINE_LEARN);
    let calls = 1;
    let last = forestMineMemoSize();
    while (!out.some((o) => o.i === m.i && o.j === m.j && o.seed === seed) && calls < 100) {
      forestMineItemsNear(seed, m.plan.x, m.plan.z, 1800, out);
      calls++;
      expect(forestMineMemoSize() - last).toBeLessThanOrEqual(MINE_LEARN);
      last = forestMineMemoSize();
    }
    const it = out.find((o) => o.i === m.i && o.j === m.j) as MineItem;
    expect(it).toBeDefined();
    expect(it.key).toBe(m.i * 8192 + (m.j + 4096));
    expect(it.plan).toEqual(m.plan);
    expect(distanceToMineItem(it, m.plan.x + 30, m.plan.z - 40)).toBeCloseTo(50, 9);
    const again: MineItem[] = [];
    forestMineItemsNear(seed, m.plan.x, m.plan.z, 1800, again);
    expect(again.find((o) => o.i === m.i && o.j === m.j)).toBe(it);
    // In the memo's order: columns, then rows upward.
    for (let k = 1; k < again.length; k++) expect((again[k - 1] as MineItem).i < (again[k] as MineItem).i || ((again[k - 1] as MineItem).i === (again[k] as MineItem).i && (again[k - 1] as MineItem).j < (again[k] as MineItem).j)).toBe(true);
  });

  it("names only mines (every item's plan is its cell's), within the reach asked", () => {
    const out: MineItem[] = [];
    for (let n = 0; n < 12; n++) forestMineItemsNear(seed, m.plan.x, m.plan.z, 800, out);
    expect(out.length).toBeGreaterThan(0);
    for (const o of out) {
      expect(o.plan).toEqual(minePlan(o.seed, o.i, o.j));
      expect(distanceToMineItem(o, m.plan.x, m.plan.z)).toBeLessThanOrEqual(800);
    }
  });

  it("holds the memo to 256 cells over a walk of 400 cells", () => {
    const out: MineItem[] = [];
    for (let k = 0; k < 400; k++) {
      for (let r = 0; r < 4; r++) forestMineItemsNear(seed, 3000 + MINE_CELL * (k % 20), MINE_CELL * Math.floor(k / 20) - 8000, 1200, out);
      expect(forestMineMemoSize()).toBeLessThanOrEqual(MINE_MEMO_MOST);
    }
    expect(forestMineMemoSize()).toBeGreaterThan(100);
  }, 600_000);

  it("has the cabins' reaches", () => {
    expect(FOREST_FULL).toEqual({ build: 700, release: 820, near: 160 });
    expect(FOREST_LOW).toEqual({ build: 450, release: 570, near: 110 });
  });

  it("is a part of the stream: with a mine within the build reach the stream counts it pending", () => {
    const begun: unknown[] = [];
    const host = {
      pose: { x: m.plan.x, y: 0, z: m.plan.z },
      jobs: { begin: (owner: unknown) => begun.push(owner), cancel: () => undefined },
      uploads: { dropped: () => undefined }, clock: () => 0,
    } as unknown as RenderHost;
    const stream = createForestStream(host, {} as unknown as RailDraw, seed, false);
    for (let k = 0; k < 60; k++) stream.seen([]);
    expect(stream.stats().pending).toBe(begun.length);
    expect(begun.length).toBeGreaterThan(0);
    stream.dispose();
  });
});

describe("a mine's voice", () => {
  const m = manyMines()[1] as ReturnType<typeof manyMines>[number];
  const seed = m.seed;

  it("is a record of kind 5 at the opening, with a negative key of its own, and never a light's", () => {
    const keys = new Set<number>();
    for (const f of manyMines()) {
      const v = mineVoice(f.plan, f.i, f.j);
      expect(v.kind).toBe(5);
      expect(v.key).toBeLessThan(-1);
      keys.add(v.key);
      expect([v.x, v.z]).toEqual([f.plan.portal.x, f.plan.portal.z]);
      expect(v.y).toBeCloseTo(f.plan.sill + 1, 9);
      expect([v.cabin, v.camp, v.tower, v.table]).toEqual([null, null, null, null]);
    }
    expect(keys.size, "unique to its cell (in a world)").toBeGreaterThan(5);
  });

  it("is heard by `forestMineVoicesAround` only once the mine part has learned the cell, added to the list and never emptying it", () => {
    const out: ForestLight[] = [];
    const eye = { x: m.plan.x + 10, z: m.plan.z };
    const items: MineItem[] = [];
    forestMineItemsNear(seed, eye.x, eye.z, 800, items);
    forestMineVoicesAround(seed, eye, 50, out);
    expect(out.length).toBe(1);
    expect(out[0]?.x).toBe(m.plan.portal.x);
    const mark = { key: 7 } as ForestLight;
    const list: ForestLight[] = [mark];
    forestMineVoicesAround(seed, eye, 50, list);
    expect(list[0]).toBe(mark);
    expect(list.length).toBe(2);
    out.length = 0;
    forestMineVoicesAround(seed, { x: eye.x + 200, z: eye.z }, 50, out);
    expect(out.length).toBe(0);
  });

  it("is heard at any hour, and the light stream's list never holds it, however near the eye", () => {
    const eye = { x: m.plan.x + 5, z: m.plan.z };
    const items: ForestItem[] = [];
    const towers: ForestLight[] = [];
    const lit: ForestLight[] = [];
    const out: ForestLight[] = [];
    resetLights();
    forestVoicesAround(seed, eye, 220, false, items, towers, out);
    expect(out.filter((l) => l.kind === 5).length).toBe(1);
    expect(out.every((l) => l.kind === 5), "by day only the mine's").toBe(true);
    forestVoicesAround(seed, eye, 220, true, items, towers, out);
    expect(out.filter((l) => l.kind === 5).length).toBe(1);
    forestLightsAround(seed, eye, 1800, items, towers, lit);
    expect(lit.some((l) => l.kind === 5)).toBe(false);
    // Nothing puts it out: with the eye on the sill, and a metre off it, it is still named.
    for (const dx of [0, 1, 4]) {
      forestVoicesAround(seed, { x: m.plan.x + dx, z: m.plan.z }, 220, false, items, towers, out);
      expect(out.filter((l) => l.kind === 5).length, `${dx} m from the sill`).toBe(1);
    }
    resetLights();
  });

  it("is in no world's lights by cell: over the first three worlds no light the stream could name is kind 5", () => {
    for (const s of ALL_SEEDS.slice(0, 3)) {
      const items: ForestItem[] = [];
      const towers: ForestLight[] = [];
      const lit: ForestLight[] = [];
      for (const [x, z] of [[3000, 0], [6000, -3000], [9000, 2000]] as const) {
        resetLights();
        forestLightsAround(s, { x, z }, 1600, items, towers, lit);
        expect(lit.some((l) => l.kind === 5)).toBe(false);
      }
    }
    resetLights();
  }, 300_000);
});
