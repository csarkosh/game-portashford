import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import { seedFromToken } from "@csarkosh/engine/game/seed";
import { nightFor } from "../../src/ascent/nightNet.js";
import { NIGHT_TOWNS } from "../../src/ascent/townList.js";
import { homeFor, standsClear, walkableWay } from "../../src/game/coldOpen/home.js";
import { routePoints, tripsFor, type Trip } from "../../src/game/coldOpen/trips.js";
import { mannerFor, nightCover, PANE_REACH, tripGrounds, tripRows } from "../../src/game/coldOpen/tripContent.js";
import { SHARE, reachOf, rectDistance, type Cover } from "../../src/game/coldOpen/cover.js";
import { memorySpot } from "../../src/game/coldOpen/memories.js";
import { redWindowLights } from "../../src/game/town/airWindows.js";
import { COLD_WINDOWS } from "../../src/game/coldOpen/coldWindows.js";
import { sceneRedFor } from "../../src/game/coldOpen/coldWorld.js";
import type { Watch } from "../../src/game/town/watchLights.js";
import type { Kind } from "../../src/sim/ascent/types.js";

const all = () => true;
/** A straight trip along x, a lantern trip with a ground on the way out and one on the way back. */
const straight = (id: Trip["id"], length: number, grounds: Trip["grounds"], slots: Trip["slots"], z = 0): Trip => ({
  id, route: routePoints([0, z, length, z]), length, turn: -1, loop: false, lights: [], grounds, slots, shared: 0,
});
const slotAt = (path: number, kinds: (Kind | null)[]): Trip["slots"][number] => ({ path, kinds, part: "out" });
const pane = (x: number, z: number, nz = -1): Watch => ({ x, y: 3, z, nx: 0, nz, width: 1.6, height: 1.6, open: 0 });
const dist = (a: { x: number; z: number }, b: { x: number; z: number }): number => Math.hypot(a.x - b.x, a.z - b.z);

describe("mannerFor", () => {
  const ids = [0, 1, 2] as const;
  it("deals the four rules over 500 layouts", () => {
    for (let layout = 0; layout < 500; layout++) {
      for (const id of ids) {
        for (const lit of [0, 1, 2]) {
          const back = mannerFor(layout, id, "back", lit), out = mannerFor(layout, id, "out", lit);
          if (lit >= 1) expect(out).not.toBe(back);
          if (lit < 2) { expect(out).not.toBe("pair"); expect(back).not.toBe("pair"); }
          if (lit === 0) expect(["searcher", "statue"]).toContain(back);
          expect(mannerFor(layout, id, "back", lit)).toBe(back);
        }
      }
      expect(["pair", "blocker"]).toContain(mannerFor(layout, "home", "home", 3));
    }
  });
  it("deals more than one manner across layouts", () => {
    const seen = new Set<string>();
    for (let layout = 0; layout < 500; layout++) seen.add(mannerFor(layout, 1, "out", 2));
    expect(seen.size).toBe(4);
  });
});

describe("tripGrounds", () => {
  const trip = straight(1, 300, [{ from: 40, to: 90, part: "out" }, { from: 200, to: 250, part: "back" }], []);
  it("has no out ground at lit 0 and one at lit 1", () => {
    expect(tripGrounds(trip, 0, 7, all).map((g) => g.from)).toEqual([200]);
    expect(tripGrounds(trip, 1, 7, all).map((g) => g.from)).toEqual([40, 200]);
  });
  it("numbers grounds by trip and place, unique across the night", () => {
    const seen = new Set<number>();
    for (const id of ["dock", 0, 1, 2, "home"] as const) {
      const t = { ...trip, id, grounds: id === "dock" ? [] : trip.grounds };
      for (const g of tripGrounds(t, 2, 3, all)) { expect(seen.has(g.index)).toBe(false); seen.add(g.index); }
    }
    expect(seen.size).toBe(8);
  });
  it("gives every ground at least 3 spots that stand", () => {
    const stands = (x: number, z: number): boolean => !(x > 100 && x < 110);
    for (const g of tripGrounds(trip, 2, 9, stands)) expect(g.spots.filter((s) => stands(s.x, s.z)).length).toBeGreaterThanOrEqual(3);
  });
  it("uses the leg of its trip and the manner of mannerFor", () => {
    for (const g of tripGrounds(trip, 2, 5, all)) expect(g.leg).toBe(2);
    const [out, back] = tripGrounds(trip, 2, 5, all);
    expect(out!.manner).toBe(mannerFor(5, 1, "out", 2));
    expect(back!.manner).toBe(mannerFor(5, 1, "back", 2));
  });
});

describe("tripRows", () => {
  const slots = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => slotAt(30 + i * 30, ["watch", "duck", "crawl"]));
  const trip = straight(2, 300, [{ from: 100, to: 130, part: "out" }], slots);
  // Panes face the street on one side along the first 160 m only, and one faces away at 200 m.
  const glass: Watch[] = [...[0, 1, 2, 3, 4, 5, 6, 7].map((i) => pane(i * 22, 9)), pane(200, 9, 1)];
  const grounds = tripGrounds(trip, 1, 4, all);
  it("keeps the kind of the lit count and drops slots with no pane within reach", () => {
    const rows = tripRows(1, trip, glass, 2, grounds);
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.length).toBeLessThan(slots.length);
    for (const r of rows) expect(r.kind).toBe("crawl");
    expect(tripRows(1, trip, glass, 0, grounds).every((r) => r.kind === "watch")).toBe(true);
  });
  it("never returns a row inside a ground or without a pane that faces the street within reach", () => {
    for (const lit of [0, 1, 2]) for (const r of tripRows(1, trip, glass, lit, grounds)) {
      expect(dist(r, r.window)).toBeLessThanOrEqual(PANE_REACH);
      expect((r.x - r.window.x) * r.window.nx + (r.z - r.window.z) * r.window.nz).toBeGreaterThanOrEqual(0);
      for (const g of grounds) expect(r.path < g.from - 6 || r.path > g.to + 6).toBe(true);
    }
  });
  it("is empty with no glass, and skips a slot whose kind for the lit count is null", () => {
    expect(tripRows(1, trip, [], 1, grounds)).toEqual([]);
    const dark = straight(2, 300, [], [slotAt(40, ["watch", null, null])]);
    expect(tripRows(1, dark, glass, 1, [])).toEqual([]);
    expect(tripRows(1, dark, glass, 0, [])).toHaveLength(1);
  });
  it("reads the single kind of the dock's and the road home's slots", () => {
    const home = straight("home", 200, [], [slotAt(40, ["crawl"])]);
    expect(tripRows(1, home, glass, 3, []).map((r) => r.kind)).toEqual(["crawl"]);
    const dock = straight("dock", 200, [], [slotAt(40, ["duck"])]);
    expect(tripRows(1, dock, glass, 0, []).map((r) => r.kind)).toEqual(["duck"]);
  });
});

describe("nightCover", () => {
  // Two lantern trips along x that cross each other's road at the origin: one runs along x, the other along z.
  const a = straight(0, 200, [{ from: 30, to: 90, part: "out" }, { from: 120, to: 180, part: "back" }], []);
  const b: Trip = { ...straight(1, 200, [{ from: 30, to: 90, part: "out" }], []), route: routePoints([100, -100, 100, 100]) };
  const trips = [a, b];
  const pieces = nightCover(5, 5, trips, all, []);
  const near = (c: Cover, t: Trip): number => Math.min(...t.route.map((p) => rectDistance(c, p.x, p.z)));
  const overlaps = (p: Cover, o: Cover): boolean => {
    const axes = [[p.ux, p.uz], [-p.uz, p.ux], [o.ux, o.uz], [-o.uz, o.ux]] as const;
    for (const [ax, az] of axes) {
      const ra = p.halfLong * Math.abs(p.ux * ax + p.uz * az) + p.halfWide * Math.abs(-p.uz * ax + p.ux * az);
      const rb = o.halfLong * Math.abs(o.ux * ax + o.uz * az) + o.halfWide * Math.abs(-o.uz * ax + o.ux * az);
      if (Math.abs((o.x - p.x) * ax + (o.z - p.z) * az) > ra + rb) return false;
    }
    return true;
  };
  it("makes cover, none within 1.5 m of any route", () => {
    expect(pieces.length).toBeGreaterThan(8);
    for (const c of pieces) for (const t of trips) expect(near(c, t)).toBeGreaterThanOrEqual(1.5);
  });
  it("has no two pieces of different groups overlapping", () => {
    for (let i = 0; i < pieces.length; i++) for (let j = i + 1; j < pieces.length; j++) {
      if (pieces[i]!.group === pieces[j]!.group && pieces[i]!.ground === pieces[j]!.ground) continue;
      expect(overlaps(pieces[i]!, pieces[j]!)).toBe(false);
    }
  });
  it("is the same twice and has no piece for the dock", () => {
    expect(nightCover(5, 5, trips, all, [])).toEqual(pieces);
    expect(nightCover(5, 5, [straight("dock", 200, [], [])], all, [])).toEqual([]);
  });
});

describe("a real town, night005 run 0", () => {
  const token = "night005";
  const run = NIGHT_TOWNS.find((t) => t.token === token)!.runs[0]!;
  const seed = seedFromToken(token);
  const load = () => {
    const night = nightFor(seed, run)!;
    const trips = tripsFor(night, (pts) => walkableWay(seed, pts).pts);
    const stands = (x: number, z: number): boolean => standsClear(seed, x, z);
    const glass = redWindowLights(seed, COLD_WINDOWS, sceneRedFor(seed).keep, homeFor(seed).building)
      .map((l): Watch => ({ x: l.x, y: l.y, z: l.z, nx: l.nx, nz: l.nz, width: l.width ?? 1.6, height: l.height ?? 1.6, open: 0 }));
    const memories = trips.flatMap((t) => t.lights.map((l) => memorySpot(seed, t.route, l)));
    return { trips, stands, glass, memories };
  };
  it("keeps every ground's cover reach at SHARE or more, with at least 3 spots that stand", () => {
    const { trips, stands, memories } = load();
    const cover = nightCover(seed, run, trips, stands, memories);
    expect(cover.length).toBeGreaterThan(0);
    let count = 0;
    for (const t of trips) for (const lit of t.id === "dock" ? [0] : t.id === "home" ? [3] : [1, 2]) for (const g of tripGrounds(t, lit, run, stands)) {
      count++;
      expect(g.spots.filter((s) => stands(s.x, s.z)).length).toBeGreaterThanOrEqual(3);
      expect(reachOf(cover, g).share, `trip ${t.id} ground ${g.index} lit ${lit}`).toBeGreaterThanOrEqual(SHARE);
    }
    expect(count).toBeGreaterThan(4);
  }, timeLimit(300_000));
  it("gives rows that are each on a facing pane within reach and outside every ground", () => {
    const { trips, stands, glass } = load();
    let rows = 0;
    for (const t of trips) for (const lit of t.id === "dock" ? [0] : t.id === "home" ? [3] : [0, 1, 2]) {
      const grounds = tripGrounds(t, lit, run, stands);
      for (const r of tripRows(seed, t, glass, lit, grounds)) {
        rows++;
        expect(dist(r, r.window)).toBeLessThanOrEqual(PANE_REACH);
        for (const g of grounds) expect(r.path < g.from - 6 || r.path > g.to + 6).toBe(true);
      }
    }
    expect(rows).toBeGreaterThan(10);
  }, timeLimit(300_000));
});
