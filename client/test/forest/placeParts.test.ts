/**
 * The forest's stream (`game/forest/placeParts.ts`), as pure parts: the cabins of the cells round a place, memoised by cell (the record pool is not asked again for a cell known, and the memo is held to 256 cells), in a fixed order
 * with a stable key, at the plan's distance to the cabin's centre, and the reaches.
 */
import "../../src/terrain.js";
import { describe, expect, it, vi } from "vitest";
import { cabinPlan } from "../../src/sim/forest/cabin.js";
import { campPlan } from "../../src/sim/forest/camp.js";
import { KIND_CABIN, KIND_CAMP, KIND_TABLE } from "../../src/sim/forest/kinds.js";
import { tablePlan } from "../../src/sim/forest/table.js";
import { tableLight } from "../../src/game/forest/lights.js";
import { placesMade } from "../../src/sim/forest/record.js";
import { distanceToForestItem, FOREST_FULL, FOREST_LOW, forestItemsNear, forestMemoSize, MEMO_MOST, type ForestItem } from "../../src/game/forest/placeParts.js";
import { TOWER_FULL, TOWER_LEARN, TOWER_LOW, TOWER_MEMO_MOST, distanceToTowerItem, forestTowerItemsNear, forestTowerMemoSize, type TowerItem } from "../../src/game/forest/placeParts.js";
import { towerPlan } from "../../src/sim/forest/tower.js";
import { TOWER_CELL } from "../../src/sim/forest/towerSite.js";
import { ALL_SEEDS } from "../town/estuaryZones.js";

import type { RenderHost } from "@csarkosh/engine/game/lite/renderGame";
import { LINK_EAST, LINK_NORTH, linkIn } from "../../src/sim/forest/path.js";
import * as route from "../../src/game/forest/pathRoute.js";
import type { RailDraw } from "../../src/game/town/railParts.js";
import { PATH_FULL, PATH_LOW, PATH_MEMO_MOST, createForestStream, distanceToPathItem, forestPathItemsNear, forestPathMemoSize, type PathItem } from "../../src/game/forest/placeParts.js";

// The router is wrapped so that its calls can be counted; it still does its work.
vi.mock("../../src/game/forest/pathRoute.js", async (orig) => {
  const m = await orig<typeof import("../../src/game/forest/pathRoute.js")>();
  return { ...m, routeLink: vi.fn(m.routeLink) };
});

const SEED = 20261121;

/** The first camp found in cells i 0..39, j -40..39. */
function aCamp(): { i: number; j: number; x: number; z: number } {
  for (let i = 0; i < 40; i++) {
    for (let j = -40; j < 40; j++) {
      const p = campPlan(SEED, i, j);
      if (p !== null) return { i, j, x: p.x, z: p.z };
    }
  }
  throw new Error("no camp");
}

/** The first table found in cells i 0..39, j -40..39. */
function aTable(): { i: number; j: number; x: number; z: number } {
  for (let i = 0; i < 40; i++) {
    for (let j = -40; j < 40; j++) {
      const p = tablePlan(SEED, i, j);
      if (p !== null) return { i, j, x: p.x, z: p.z };
    }
  }
  throw new Error("no table");
}

/** The first cabin found in cells i 0..39, j -40..39. */
function aCabin(): { i: number; j: number; x: number; z: number } {
  for (let i = 0; i < 40; i++) {
    for (let j = -40; j < 40; j++) {
      const p = cabinPlan(SEED, i, j);
      if (p !== null) return { i, j, x: p.x, z: p.z };
    }
  }
  throw new Error("no cabin");
}

describe("the forest's items", () => {
  it("names the cabin at a known one, with a stable key, and the plan's distance to its centre", () => {
    const c = aCabin();
    const out: ForestItem[] = [];
    forestItemsNear(SEED, c.x + 30, c.z - 20, 100, out);
    const it = out.find((o) => o.i === c.i && o.j === c.j);
    expect(it).toBeDefined();
    const again: ForestItem[] = [];
    forestItemsNear(SEED, c.x, c.z, 50, again);
    expect(again.find((o) => o.i === c.i && o.j === c.j)).toBe(it);
    expect((it as ForestItem).key).toBe(c.i * 8192 + (c.j + 4096));
    expect(distanceToForestItem(it as ForestItem, c.x + 30, c.z - 20)).toBeCloseTo(Math.hypot(30, 20), 9);
    // Beyond the reach it is not named.
    const far: ForestItem[] = [];
    forestItemsNear(SEED, c.x + 300, c.z, 100, far);
    expect(far.find((o) => o.i === c.i && o.j === c.j)).toBeUndefined();
  });

  it("names a known camp with kind camp and its plan, a cabin with kind cabin, and keys that differ", () => {
    const k = aCamp();
    const c = aCabin();
    const out: ForestItem[] = [];
    forestItemsNear(SEED, k.x + 20, k.z, 100, out);
    const camp = out.find((o) => o.i === k.i && o.j === k.j) as ForestItem;
    expect(camp).toBeDefined();
    expect(camp.kind).toBe(KIND_CAMP);
    expect(camp.camp).toEqual(campPlan(SEED, k.i, k.j));
    expect(camp.cabin).toBeNull();
    expect(camp.key).toBe(k.i * 8192 + (k.j + 4096));
    const cabinOut: ForestItem[] = [];
    forestItemsNear(SEED, c.x + 20, c.z, 100, cabinOut);
    const cabin = cabinOut.find((o) => o.i === c.i && o.j === c.j) as ForestItem;
    expect(cabin.kind).toBe(KIND_CABIN);
    expect(cabin.cabin).toEqual(cabinPlan(SEED, c.i, c.j));
    expect(cabin.camp).toBeNull();
    expect(cabin.key).not.toBe(camp.key);
    // Over a wide sweep every key is unique, whatever the kind, and a cell with a lookout or nothing is not an item.
    const wide: ForestItem[] = [];
    forestItemsNear(SEED, 9000, 400, 3000, wide);
    expect(new Set(wide.map((o) => o.key)).size).toBe(wide.length);
    expect(wide.some((o) => o.kind === KIND_CABIN)).toBe(true);
    expect(wide.some((o) => o.kind === KIND_CAMP)).toBe(true);
    expect(wide.some((o) => o.kind === KIND_TABLE)).toBe(true);
    for (const o of wide) {
      const plans = [o.cabin, o.camp, o.table].filter((q) => q !== null).length;
      expect(plans, `cell ${o.i},${o.j} holds exactly one plan`).toBe(1);
      expect(o.kind === KIND_CABIN ? o.cabin !== null : o.kind === KIND_CAMP ? o.camp !== null : o.table !== null).toBe(true);
    }
  });

  it("names a known table with kind table, its plan (the same object the plan cache holds) and its lamp's light, and a table's light is in the lights' lists", () => {
    const t = aTable();
    const out: ForestItem[] = [];
    forestItemsNear(SEED, t.x + 20, t.z, 100, out);
    const item = out.find((o) => o.i === t.i && o.j === t.j) as ForestItem;
    expect(item).toBeDefined();
    expect(item.kind).toBe(KIND_TABLE);
    expect(item.table).toBe(tablePlan(SEED, t.i, t.j));
    expect(item.cabin).toBeNull();
    expect(item.camp).toBeNull();
    expect(item.key).toBe(t.i * 8192 + (t.j + 4096));
    expect(item.light).toEqual(tableLight(item.table as NonNullable<typeof item.table>, SEED, t.i, t.j));
    expect(item.light?.kind).toBe(4);
    const lights: ForestLight[] = [];
    forestLightsNear(SEED, t.x + 60, t.z, 400, [], [], lights);
    expect(lights.some((l) => l.key === item.light?.key)).toBe(true);
    // Within its trip distance it is out of the list, and beyond its back distance it is lit again.
    const inside: ForestLight[] = [];
    forestLightsNear(SEED, (item.light as ForestLight).x + 10, (item.light as ForestLight).z, 400, [], [], inside);
    expect(inside.some((l) => l.key === item.light?.key)).toBe(false);
    resetLights();
  });

  it("names a table's light to the light stream from 40 m, and not from 20 m, where it has tripped (the stream's own ask: forestLightsNear and lightStreamDistance)", () => {
    resetLights();
    const t = aTable();
    const item = (() => {
      const out: ForestItem[] = [];
      forestItemsNear(SEED, t.x, t.z, 50, out);
      return out.find((o) => o.i === t.i && o.j === t.j) as ForestItem;
    })();
    const l = item.light as ForestLight;
    const at = (d: number): { x: number; z: number } => ({ x: l.x + d, z: l.z });
    const named = (d: number): boolean => {
      const lights: ForestLight[] = [];
      forestLightsNear(SEED, at(d).x, at(d).z, 1600, [], [], lights);
      return lights.some((q) => q.key === l.key);
    };
    expect(l.kind).toBe(4);
    expect(named(40)).toBe(true);
    expect(Number.isFinite(lightStreamDistance(l, at(40).x, at(40).z))).toBe(true);
    expect(named(20)).toBe(false);
    expect(lightStreamDistance(l, at(20).x, at(20).z)).toBe(Infinity);
    // Out once tripped: still out at 40 m, back past 200 m.
    expect(named(40)).toBe(false);
    expect(named(210)).toBe(true);
    resetLights();
  });

  it("does not ask the record pool again for a place asked 1,000 times", () => {
    const c = aCabin();
    const out: ForestItem[] = [];
    forestItemsNear(SEED, c.x, c.z, FOREST_FULL.release, out);
    const made = placesMade();
    for (let k = 0; k < 1000; k++) forestItemsNear(SEED, c.x, c.z, FOREST_FULL.release, out);
    expect(placesMade()).toBe(made);
  });

  it("keeps the memo at 256 cells or fewer over a sweep of 400 places 300 m apart, and does not ask again for a cell it still holds", () => {
    const out: ForestItem[] = [];
    for (let k = 0; k < 400; k++) {
      forestItemsNear(SEED, 4000 + 300 * (k % 20), 300 * Math.floor(k / 20) - 3000, 400, out);
      expect(forestMemoSize()).toBeLessThanOrEqual(MEMO_MOST);
    }
    const made = placesMade();
    forestItemsNear(SEED, 4000 + 300 * 19, 300 * 19 - 3000, 400, out);
    expect(placesMade()).toBe(made);
    expect(forestMemoSize()).toBeLessThanOrEqual(MEMO_MOST);
  });

  it("comes in the same order for the same place, columns then rows upward", () => {
    const a: ForestItem[] = [];
    const b: ForestItem[] = [];
    forestItemsNear(SEED, 9000, 400, 3000, a);
    for (let k = 0; k < 600; k++) forestItemsNear(SEED, 20000 + 700 * k, 100000, 900, b);
    forestItemsNear(SEED, 9000, 400, 3000, b);
    expect(a.length).toBeGreaterThan(3);
    expect(b.map((o) => o.key)).toEqual(a.map((o) => o.key));
    for (let k = 1; k < a.length; k++) {
      const p = a[k - 1] as ForestItem;
      const q = a[k] as ForestItem;
      expect(q.i > p.i || (q.i === p.i && q.j > p.j)).toBe(true);
    }
  });

  it("has the low tier's reaches inside the full tier's and the near level inside the build", () => {
    for (const r of [FOREST_FULL, FOREST_LOW]) {
      expect(r.near).toBeLessThan(r.build);
      expect(r.release).toBeGreaterThan(r.build);
    }
    expect(FOREST_FULL).toEqual({ build: 700, release: 820, near: 160 });
    expect(FOREST_LOW).toEqual({ build: 450, release: 570, near: 110 });
  });
});

describe("the forest's path items", () => {
  /** A place near the first link found. */
  function aLink(): { x: number; z: number } {
    for (let i = 0; i < 12; i++) for (let j = -12; j < 12; j++) for (const kind of [LINK_EAST, LINK_NORTH]) {
      if (!linkIn(SEED, i, j, kind)) continue;
      const out: PathItem[] = [];
      const piece = route.routeLink(SEED, i, j, kind).pieces[0];
      if (piece === undefined) continue;
      forestPathItemsNear(SEED, piece.xs[0] as number, piece.zs[0] as number, 100, out);
      if (out.length > 0) return { x: piece.xs[0] as number, z: piece.zs[0] as number };
    }
    throw new Error("no link");
  }

  it("names chunks of the links round a point, in a fixed order, the same objects each time, at their middle's distance", () => {
    const at = aLink();
    const a: PathItem[] = [];
    const b: PathItem[] = [];
    forestPathItemsNear(SEED, at.x, at.z, PATH_FULL.release, a);
    expect(a.length).toBeGreaterThan(2);
    forestPathItemsNear(SEED, at.x, at.z, PATH_FULL.release, b);
    expect(b.length).toBe(a.length);
    for (let k = 0; k < a.length; k++) {
      expect(b[k]).toBe(a[k]);
      expect(distanceToPathItem(a[k] as PathItem, at.x, at.z)).toBeLessThanOrEqual(PATH_FULL.release);
    }
    expect(new Set(a.map((o) => o.key)).size).toBe(a.length);
    const far: PathItem[] = [];
    forestPathItemsNear(SEED, at.x, at.z, 30, far);
    expect(far.length).toBeLessThan(a.length);
  });

  it("routes a link once however often it is asked", () => {
    const at = aLink();
    const out: PathItem[] = [];
    forestPathItemsNear(SEED, at.x, at.z, PATH_FULL.release, out);
    const calls = vi.mocked(route.routeLink).mock.calls.length;
    for (let k = 0; k < 200; k++) forestPathItemsNear(SEED, at.x + (k % 7), at.z, PATH_FULL.release, out);
    expect(vi.mocked(route.routeLink).mock.calls.length).toBe(calls);
  });

  it("keeps the memo at 128 links or fewer over a sweep of 300 places 400 m apart, and has the tiers' reaches", () => {
    const out: PathItem[] = [];
    for (let k = 0; k < 300; k++) {
      forestPathItemsNear(SEED, 3000 + 400 * (k % 20), 400 * Math.floor(k / 20) - 2400, PATH_FULL.release, out);
      expect(forestPathMemoSize()).toBeLessThanOrEqual(PATH_MEMO_MOST);
    }
    expect(forestPathMemoSize()).toBeGreaterThan(20);
    expect(PATH_FULL).toEqual({ build: 260, release: 320, near: 260 });
    expect(PATH_LOW).toEqual({ build: 160, release: 220, near: 160 });
  });

  it("drives both parts as one: its stats are the sum of the two", () => {
    const at = aLink();
    const begun: unknown[] = [];
    const host = {
      pose: { x: at.x, y: 0, z: at.z },
      jobs: { begin: (owner: unknown) => begun.push(owner), cancel: () => undefined },
      uploads: { dropped: () => undefined }, clock: () => 0,
    } as unknown as RenderHost;
    const stream = createForestStream(host, {} as unknown as RailDraw, SEED, false);
    stream.seen([]);
    // Every item named within its build reach was begun, and the stream counts them pending: the paths' and the cabins' together.
    const st = stream.stats();
    expect(begun.length).toBeGreaterThan(0);
    expect(st.pending).toBe(begun.length);
    const near: PathItem[] = [];
    forestPathItemsNear(SEED, at.x, at.z, PATH_FULL.release, near);
    const building = near.filter((o) => distanceToPathItem(o, at.x, at.z) <= PATH_FULL.build).length;
    expect(building).toBeGreaterThan(0);
    expect(st.pending).toBeGreaterThanOrEqual(building);
    stream.dispose();
  });
});

describe("the forest's tower items", () => {
  /** A tower of some world, found by scanning: its seed and tower cell. */
  function aTower(): { seed: number; i: number; j: number; x: number; z: number } {
    for (const seed of ALL_SEEDS) {
      for (let i = 0; i < 12; i++) {
        for (let j = -6; j < 6; j++) {
          const p = towerPlan(seed, i, j);
          if (p !== null) return { seed, i, j, x: p.x, z: p.z };
        }
      }
    }
    throw new Error("no tower");
  }

  it("finds a known tower after enough calls, never before one call per six unseen cells allows, and learns at most six cells a call", () => {
    const t = aTower();
    // A big reach over many cells: the first ask learns six and no more.
    const out: TowerItem[] = [];
    const before = forestTowerMemoSize();
    forestTowerItemsNear(t.seed, t.x, t.z, 1800, out);
    expect(forestTowerMemoSize() - before).toBeLessThanOrEqual(TOWER_LEARN);
    const cells = (Math.floor((t.x + 1800 - 128) / TOWER_CELL) - Math.max(0, Math.floor((t.x - 1800 - 128) / TOWER_CELL)) + 1) * (Math.floor((t.z + 1800) / TOWER_CELL) - Math.floor((t.z - 1800) / TOWER_CELL) + 1);
    let calls = 1;
    let found = out.some((o) => o.i === t.i && o.j === t.j && o.seed === t.seed);
    let last = forestTowerMemoSize();
    while (!found && calls < 200) {
      forestTowerItemsNear(t.seed, t.x, t.z, 1800, out);
      calls++;
      expect(forestTowerMemoSize() - last, "a call's learning").toBeLessThanOrEqual(TOWER_LEARN);
      last = forestTowerMemoSize();
      found = out.some((o) => o.i === t.i && o.j === t.j && o.seed === t.seed);
    }
    expect(found).toBe(true);
    // The nearest column first, upward within it: the tower's own cell is in the camera's column, so it is learned within the first calls.
    expect(calls).toBeLessThanOrEqual(Math.ceil(cells / TOWER_LEARN));
    const it = out.find((o) => o.i === t.i && o.j === t.j) as TowerItem;
    expect(it.key).toBe(t.i * 8192 + (t.j + 4096));
    expect([it.x, it.z]).toEqual([towerPlan(t.seed, t.i, t.j)?.x, towerPlan(t.seed, t.i, t.j)?.z]);
    expect(distanceToTowerItem(it, t.x + 30, t.z - 40)).toBeCloseTo(50, 9);
    // And asked again it is the same object.
    const again: TowerItem[] = [];
    forestTowerItemsNear(t.seed, t.x, t.z, 1800, again);
    expect(again.find((o) => o.i === t.i && o.j === t.j)).toBe(it);
  });

  it("names only towers (every item's plan is its cell's tower), and the cabins' and camps' stream is unchanged by them", () => {
    const k = aCamp();
    const c = aCabin();
    for (let n = 0; n < 40; n++) {
      const out: TowerItem[] = [];
      for (const q of [k, c]) forestTowerItemsNear(SEED, q.x, q.z, 1800, out);
      for (const o of out) expect(o.plan).toEqual(towerPlan(o.seed, o.i, o.j));
    }
    const items: ForestItem[] = [];
    forestItemsNear(SEED, c.x, c.z, 1500, items);
    expect(items.length).toBeGreaterThan(3);
    for (const o of items) expect(o.kind === KIND_CABIN || o.kind === KIND_CAMP || o.kind === KIND_TABLE).toBe(true);
  });

  it("holds the memo to 256 cells over a walk of 400 cells", () => {
    const out: TowerItem[] = [];
    for (let k = 0; k < 400; k++) {
      // Each step to the next cell eastward and northward; enough calls at each to learn what is near.
      for (let r = 0; r < 4; r++) forestTowerItemsNear(SEED, 3000 + 1024 * (k % 20), 1024 * Math.floor(k / 20) - 8000, 1200, out);
      expect(forestTowerMemoSize()).toBeLessThanOrEqual(TOWER_MEMO_MOST);
    }
    expect(forestTowerMemoSize()).toBeGreaterThan(100);
  });

  it("has the reaches, the low tier's inside the full tier's", () => {
    expect(TOWER_FULL).toEqual({ build: 1600, release: 1800, near: 220 });
    expect(TOWER_LOW).toEqual({ build: 1000, release: 1200, near: 150 });
    for (const r of [TOWER_FULL, TOWER_LOW]) {
      expect(r.near).toBeLessThan(r.build);
      expect(r.release).toBeGreaterThan(r.build);
    }
  });

  it("is a part of the stream: with a tower within its build reach the stream counts it pending, and with none near it does not", () => {
    const t = aTower();
    const begun: unknown[] = [];
    const host = {
      pose: { x: t.x, y: 0, z: t.z },
      jobs: { begin: (owner: unknown) => begun.push(owner), cancel: () => undefined },
      uploads: { dropped: () => undefined }, clock: () => 0,
    } as unknown as RenderHost;
    const stream = createForestStream(host, {} as unknown as RailDraw, t.seed, false);
    for (let k = 0; k < 60; k++) stream.seen([]);
    const st = stream.stats();
    expect(st.pending).toBe(begun.length);
    expect(begun.length).toBeGreaterThan(0);
    stream.dispose();
  });
});

// ---------------------------------------------------------------------------------------------------------------- the night lights

import { resetLights } from "../../src/game/forest/lightTrip.js";
import { CABIN_BACK, CABIN_TRIP, type ForestLight } from "../../src/game/forest/lights.js";
import { LIGHT_FULL, LIGHT_LOW, LIGHT_NEAR_MOST, forestLightsNear, forestTowerLightsNear, lightStreamDistance } from "../../src/game/forest/placeParts.js";

describe("the forest's light items", () => {
  /** A cabin with a light, found by scanning. */
  function aLitCabin(): { i: number; j: number; x: number; z: number; light: ForestLight } {
    for (let i = 0; i < 40; i++) {
      for (let j = -40; j < 40; j++) {
        const p = cabinPlan(SEED, i, j);
        if (p === null) continue;
        const out: ForestItem[] = [];
        forestItemsNear(SEED, p.x, p.z, 1, out);
        const it = out.find((o) => o.i === i && o.j === j);
        if (it !== undefined && it.light !== null) return { i, j, x: p.x, z: p.z, light: it.light };
      }
    }
    throw new Error("no lit cabin");
  }
  function aLitCamp(): { i: number; j: number; x: number; z: number; light: ForestLight } {
    for (let i = 0; i < 40; i++) {
      for (let j = -40; j < 40; j++) {
        const p = campPlan(SEED, i, j);
        if (p === null) continue;
        const out: ForestItem[] = [];
        forestItemsNear(SEED, p.x, p.z, 1, out);
        const it = out.find((o) => o.i === i && o.j === j);
        if (it !== undefined && it.light !== null) return { i, j, x: p.x, z: p.z, light: it.light };
      }
    }
    throw new Error("no lit camp");
  }
  /** A world and a lit tower (variant 0). */
  function aLitTower(): { seed: number; i: number; j: number; x: number; z: number } {
    for (const seed of ALL_SEEDS) {
      for (let i = 0; i < 12; i++) {
        for (let j = -6; j < 6; j++) {
          const p = towerPlan(seed, i, j);
          if (p !== null && p.variant === 0) return { seed, i, j, x: p.x, z: p.z };
        }
      }
    }
    throw new Error("no lit tower");
  }
  const items: ForestItem[] = [];
  const towers: ForestLight[] = [];
  const lights: ForestLight[] = [];
  const near = (seed: number, x: number, z: number): ForestLight[] => {
    forestLightsNear(seed, x, z, LIGHT_FULL.release, items, towers, lights);
    return lights;
  };

  it("has a light made once with its place: the same object each time the place is named, and none on a place with none", () => {
    resetLights();
    const c = aLitCabin();
    const a: ForestItem[] = [];
    const b: ForestItem[] = [];
    forestItemsNear(SEED, c.x, c.z, 2500, a);
    forestItemsNear(SEED, c.x + 5, c.z, 2500, b);
    expect((a.find((o) => o.i === c.i && o.j === c.j) as ForestItem).light).toBe((b.find((o) => o.i === c.i && o.j === c.j) as ForestItem).light);
    expect((a.find((o) => o.i === c.i && o.j === c.j) as ForestItem).light).toBe(c.light);
    let none = 0;
    for (const o of a) if (o.light === null) none++;
    expect(none).toBeGreaterThan(0);
  });

  it("lists a lit cabin's light from afar with a finite distance, and not inside its trip (where its distance is infinite), until the eye is past back", () => {
    resetLights();
    const c = aLitCabin();
    const l = c.light;
    const at = (d: number): number => l.x + d;
    expect(near(SEED, at(300), l.z)).toContain(l);
    expect(lightStreamDistance(l, at(300), l.z)).toBeCloseTo(300, 6);
    // The eye comes in to inside the trip: the light is not named, and its distance is infinite.
    expect(near(SEED, at(l.trip - 5), l.z)).not.toContain(l);
    expect(lightStreamDistance(l, at(l.trip - 5), l.z)).toBe(Infinity);
    // Going back out it stays out, past the trip and to just inside back.
    expect(near(SEED, at(l.trip + 20), l.z)).not.toContain(l);
    expect(lightStreamDistance(l, at(l.trip + 20), l.z)).toBe(Infinity);
    expect(lightStreamDistance(l, at(l.back - 10), l.z)).toBe(Infinity);
    // Past `back` it is lit again, listed, with a finite distance.
    expect(near(SEED, at(l.back + 10), l.z)).toContain(l);
    expect(lightStreamDistance(l, at(l.back + 10), l.z)).toBeCloseTo(l.back + 10, 6);
    // Not named beyond 820 m (a window's pane is a pixel there).
    expect(near(SEED, c.x + LIGHT_NEAR_MOST + 50, c.z)).not.toContain(l);
  });

  it("lists a lit camp's light and puts it out when the eye is near, as a cabin's", () => {
    resetLights();
    const c = aLitCamp();
    const l = c.light;
    const at = (d: number): number => l.x + d;
    expect(near(SEED, at(l.back + 100), l.z)).toContain(l);
    expect(near(SEED, at(l.trip - 5), l.z)).not.toContain(l);
    expect(lightStreamDistance(l, at(l.trip - 5), l.z)).toBe(Infinity);
    expect(near(SEED, at(l.trip + 20), l.z)).not.toContain(l);
    expect(near(SEED, at(l.back + 10), l.z)).toContain(l);
  });

  it("never lights a light for a game begun near it: its first pass names nothing, and its distance is infinite", () => {
    resetLights();
    const l = aLitCabin().light;
    expect(near(SEED, l.x + l.trip / 2, l.z)).not.toContain(l);
    expect(lightStreamDistance(l, l.x + l.trip / 2, l.z)).toBe(Infinity);
  });

  it("names a tower's light only once the tower is held by the memo, and with its own distances", () => {
    resetLights();
    const t = aLitTower();
    // Learn the tower's cell (the tower part's own ask does it).
    const out: TowerItem[] = [];
    for (let k = 0; k < 40; k++) forestTowerItemsNear(t.seed, t.x + 1000, t.z, 1800, out);
    const held = out.find((o) => o.i === t.i && o.j === t.j) as TowerItem;
    expect(held).toBeDefined();
    expect(held.light).not.toBeNull();
    const l = held.light as ForestLight;
    const at = (d: number): number => l.x + d;
    expect(near(t.seed, at(1000), l.z)).toContain(l);
    expect(Number.isFinite(lightStreamDistance(l, at(1000), l.z))).toBe(true);
    expect(near(t.seed, at(l.trip - 5), l.z)).not.toContain(l);
    expect(lightStreamDistance(l, at(l.trip - 5), l.z)).toBe(Infinity);
    expect(near(t.seed, at(l.trip + 20), l.z)).not.toContain(l);
    expect(lightStreamDistance(l, at(l.back - 10), l.z)).toBe(Infinity);
    expect(near(t.seed, at(l.back + 10), l.z)).toContain(l);
    // It reads the memo and learns nothing.
    const before = forestTowerMemoSize();
    const scratch: ForestLight[] = [];
    forestTowerLightsNear(t.seed, t.x + 5000, t.z + 5000, 1800, scratch);
    expect(forestTowerMemoSize()).toBe(before);
  });

  it("has reaches inside the stream's (a light is one mesh), and the trip distances' order", () => {
    expect(LIGHT_FULL).toEqual({ build: 1600, release: 1800, near: 1800 });
    expect(LIGHT_LOW).toEqual({ build: 1000, release: 1200, near: 1200 });
    expect(CABIN_TRIP).toBeLessThan(CABIN_BACK);
  });

  it("leaves the other parts as they were: the cabins' and the towers' items are the same objects with the same plans", () => {
    resetLights();
    const c = aCabin();
    const a: ForestItem[] = [];
    forestItemsNear(SEED, c.x, c.z, 700, a);
    for (const o of a) {
      expect(o.kind === KIND_CABIN ? o.cabin : o.camp).not.toBeNull();
      expect(o.key).toBe(o.i * 8192 + (o.j + 4096));
    }
  });

  it("is a part of the stream: the lights begun as 'forest_light' are those named within the build reach, and a lit cabin 300 m off has its own begun while with the eye inside its trip it has not", () => {
    const c = aLitCabin();
    const run = (px: number): { begun: number; expected: number; listed: boolean } => {
      resetLights();
      const names: string[] = [];
      const host = {
        pose: { x: px, y: 0, z: c.light.z },
        jobs: { begin: (_owner: unknown, _job: unknown, _a: unknown, name: string) => names.push(name), cancel: () => undefined },
        uploads: { dropped: () => undefined }, clock: () => 0,
      } as unknown as RenderHost;
      const stream = createForestStream(host, {} as unknown as RailDraw, SEED, false);
      stream.seen([]);
      stream.dispose();
      // What the pass should have begun: the lights named at that place (the trip state fresh, as at a first pass) within the build reach.
      resetLights();
      const named: ForestLight[] = [];
      forestLightsNear(SEED, px, c.light.z, LIGHT_FULL.release, items, towers, named);
      resetLights();
      return { begun: names.filter((n) => n === "forest_light").length, expected: named.filter((l) => Math.hypot(px - l.x, c.light.z - l.z) <= LIGHT_FULL.build).length, listed: named.includes(c.light) };
    };
    const far = run(c.light.x + 300);
    expect(far.listed).toBe(true);
    expect(far.begun).toBe(far.expected);
    expect(far.begun).toBeGreaterThanOrEqual(1);
    const close = run(c.light.x + c.light.trip - 5);
    expect(close.listed).toBe(false);
    expect(close.begun).toBe(close.expected);
  });
});
