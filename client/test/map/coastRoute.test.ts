/**
 * Routes outside the town (`mapRoads.ts`): a car four kilometres south of the town to a place in it, the town to a village twenty kilometres north, a highway village to a valley village (shop door to shop door), and a waypoint dropped off every road. Each is held to the length of
 * a polyline summed here, apart, to within 2 percent, to lie wholly on land, and to cost the world a bounded number of calls; the route is kept, remade and dropped behind as the town's was; the distances the map's texts say are the roads'; and the slim line names the highway,
 * a valley's road and a village off the town's streets.
 */
import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { bridgeSpanFor, bridgeSpansIn, inlandRoadAt, roadCenterX } from "@csarkosh/engine/sim/olympic";
import { siteFor } from "../../src/sim/town/siteFor.js";
import { planFor } from "../../src/sim/town/planFor.js";
import type { Village } from "../../src/sim/villages/record.js";
import { HIGHWAY, mapDataFor, type MapData } from "../../src/game/map/mapData.js";
import { COAST_LEVELS, coastFor } from "../../src/game/map/mapCoast.js";
import { OFF_ROUTE, REMAKE_EVERY, newTracker, updateTracker } from "../../src/game/map/mapNav.js";
import { CALLS_MAX, DOOR_NEAR, HW_STEP, LAST_CALLS, SAMPLES_MAX, coastStreetName, highwayNameOf, planWorldRoute, roadLengths, townSide, type RoadWorld } from "../../src/game/map/mapRoads.js";
import { graphFor, planRoute, routeLengths, type Profile, type Route } from "../../src/game/map/mapRoute.js";
import { shopsOf } from "../../src/game/map/mapVillageGeo.js";
import { rowOf } from "../../src/game/map/villageRow.js";
import { census } from "../villages/census.js";
import { village } from "../villages/highwayCensus.js";
import { SEED, page } from "./pageFake.js";

const data = mapDataFor(SEED);
const graph = graphFor(data);
const site = siteFor(SEED);
const az = site.anchor.z;
const elk = census(SEED)[7] as Village;
const parker = village(SEED, -1) as Village;
const world = (villages: readonly Village[] = [elk, parker]): RoadWorld => ({ data, graph, villages });
const hw = (z: number): [number, number] => [roadCenterX(SEED, z), z];

/** The highway's length from z `a` to z `b` summed at 4 m. */
function hwLen(seed: number, a: number, b: number): number {
  const n = Math.max(1, Math.ceil(Math.abs(b - a) / 4));
  let len = 0;
  let px = roadCenterX(seed, a);
  let pz = a;
  for (let i = 1; i <= n; i++) {
    const z = a + ((b - a) * i) / n;
    const x = roadCenterX(seed, z);
    len += Math.hypot(x - px, z - pz);
    px = x;
    pz = z;
  }
  return len;
}

/** Valley `k`'s road from x `a` to x `b` summed at 4 m. */
function valleyLen(k: number, a: number, b: number): number {
  const n = Math.max(1, Math.ceil(Math.abs(b - a) / 4));
  let len = 0;
  let px = a;
  let pz = (inlandRoadAt(SEED, k, a) as { centreZ: number }).centreZ;
  for (let i = 1; i <= n; i++) {
    const x = a + ((b - a) * i) / n;
    const z = (inlandRoadAt(SEED, k, x) as { centreZ: number }).centreZ;
    len += Math.hypot(x - px, z - pz);
    px = x;
    pz = z;
  }
  return len;
}

const pathLen = (p: readonly number[]): number => {
  let len = 0;
  for (let i = 2; i < p.length; i += 2) len += Math.hypot((p[i] as number) - (p[i - 2] as number), (p[i + 1] as number) - (p[i - 1] as number));
  return len;
};

/** The shore's x at z beyond the town's data, from the coast layer's finest level (the town's own where z is in it). */
const SHORES = new Map<string, readonly number[]>();
function shoreAt(d: MapData, z: number): number {
  let line: readonly number[] = d.shore;
  if (z < d.z0 || z > d.z1) {
    const layer = coastFor(d);
    const index = layer.indicesIn(0, z, z, Infinity).find((i) => i !== 0) as number;
    const key = `${d.seed}:${index}`;
    let s = SHORES.get(key);
    if (s === undefined) {
      s = layer.get(0, index).shore;
      SHORES.set(key, s);
    }
    line = s;
  }
  for (let i = 2; i < line.length; i += 2) {
    const z0 = line[i - 1] as number;
    const z1 = line[i + 1] as number;
    if (z >= Math.min(z0, z1) && z <= Math.max(z0, z1) && z1 !== z0) return (line[i - 2] as number) + (((line[i] as number) - (line[i - 2] as number)) * (z - z0)) / (z1 - z0);
  }
  return -Infinity;
}

/** The most a point of a route outside the town's data may lie seaward of the shore, metres: none, a bridge's deck and a surveyed shore's few metres apart. */
const WET = 3;

/** Every sample of the route's stretches outside the town's data (a tenth of a stretch apart) is on land. */
function onLand(r: Route, d: MapData, from = 0, to = r.pts.length / 2): void {
  for (let i = from + 1; i < to; i++) {
    const ax = r.pts[(i - 1) * 2] as number, az0 = r.pts[(i - 1) * 2 + 1] as number, bx = r.pts[i * 2] as number, bz = r.pts[i * 2 + 1] as number;
    for (let k = 0; k <= 10; k++) {
      const x = ax + ((bx - ax) * k) / 10;
      const z = az0 + ((bz - az0) * k) / 10;
      if (z >= d.z0 && z <= d.z1) continue;
      // On a bridge over a valley's mouth the highway crosses the estuary by its deck, as the world has it.
      if (bridgeSpansIn(d.seed, z - 1, z + 1).length > 0) continue;
      expect(x - shoreAt(d, z), `at z ${z.toFixed(0)}`).toBeGreaterThanOrEqual(-WET);
    }
  }
}

/** The route's points that lie over the coast's roads: all but the tail the route's ends may have straight to a road, of at most `tail` metres each end. */
function roadPart(r: Route, tail: number): [number, number] {
  let a = 0;
  let b = r.pts.length / 2;
  let run = 0;
  for (let i = 1; i < r.pts.length / 2 && run < tail; i++) {
    run += Math.hypot((r.pts[i * 2] as number) - (r.pts[i * 2 - 2] as number), (r.pts[i * 2 + 1] as number) - (r.pts[i * 2 - 1] as number));
    a = i;
  }
  run = 0;
  for (let i = r.pts.length / 2 - 1; i > a && run < tail; i--) {
    run += Math.hypot((r.pts[i * 2] as number) - (r.pts[i * 2 - 2] as number), (r.pts[i * 2 + 1] as number) - (r.pts[i * 2 - 1] as number));
    b = i;
  }
  return [a, b];
}

const within = (got: number, want: number, k = 0.02): void => {
  expect(Math.abs(got - want) / want, `${got.toFixed(1)} against ${want.toFixed(1)}`).toBeLessThan(k);
};

describe("the town's data and the coast", () => {
  it("is the town's where a point is in its z and west of valley 0's port, and the coast's elsewhere", () => {
    expect(townSide(data, ...hw(az))).toBe(true);
    expect(townSide(data, ...hw(data.z0 + 1))).toBe(true);
    expect(townSide(data, ...hw(data.z0 - 1))).toBe(false);
    expect(townSide(data, ...hw(data.z1 + 1))).toBe(false);
    expect(townSide(data, site.anchor.x + 5000, az)).toBe(false);
    expect(highwayNameOf(data)).toBe(data.segments.find((s) => s.cls === HIGHWAY && s.name !== "")?.name);
    expect(highwayNameOf(data)).not.toBe("");
  });

  it("makes the town's own route where both ends are in it, as it always did", () => {
    const [a, b] = [data.places[0] as { x: number; z: number }, data.places[2] as { x: number; z: number }];
    for (const profile of ["foot", "drive"] as Profile[]) {
      const r = planWorldRoute(world(), profile, a.x, a.z, b.x, b.z);
      expect(r.pts).toEqual(planRoute(graph, profile, a.x, a.z, b.x, b.z).pts);
      expect(LAST_CALLS).toEqual({ hw: 0, valley: 0 });
    }
  });
});

describe("routes outside the town", () => {
  const place = data.places[0] as { x: number; z: number };
  const townLeg = (profile: Profile, fromZ: number, toX: number, toZ: number): number => planRoute(graph, profile, ...hw(fromZ), toX, toZ).length;

  for (const profile of ["drive", "foot"] as Profile[]) {
    it(`${profile}: from the highway four kilometres south of the town to a place in it, by the highway to the town's south end and then its streets`, () => {
      const zs = az - 4000;
      const r = planWorldRoute(world(), profile, ...hw(zs), place.x, place.z);
      expect(r.straight).toBe(false);
      expect(r.offStreet).toBe(false);
      expect(r.pts.slice(0, 2)).toEqual(hw(zs));
      expect(r.pts.slice(-2)).toEqual([place.x, place.z]);
      within(r.length, hwLen(SEED, zs, data.z0) + townLeg(profile, data.z0, place.x, place.z));
      within(r.length, pathLen(r.pts), 1e-9);
      expect(r.length).toBeGreaterThan(Math.hypot(place.x - hw(zs)[0], place.z - zs));
      onLand(r, data);
      expect(LAST_CALLS.hw).toBeLessThanOrEqual(CALLS_MAX);
      expect(LAST_CALLS.valley).toBeLessThanOrEqual(CALLS_MAX);
      // The coast's part is on the highway, the town's streets named as they are.
      expect(r.names).toHaveLength(r.pts.length / 2 - 1);
      expect(r.names.filter((n) => n === highwayNameOf(data)).length).toBeGreaterThan(30);
    });
  }

  it("from the town to a village's waypoint twenty kilometres north, by the town's streets, its north end and the highway", () => {
    const north = [1, 2, 3, 4].map((w) => village(SEED, w)).find((v) => v !== null && (rowOf(v).z as number) > az + 15000) as Village;
    const row = rowOf(north);
    const r = planWorldRoute(world(), "drive", place.x, place.z, row.x, row.z);
    expect(r.straight).toBe(false);
    // The waypoint's nearest highway point, found apart by a metre's scan.
    let best = Infinity;
    let zb = row.z;
    for (let z = row.z - 300; z <= row.z + 300; z++) {
      const d = Math.hypot(roadCenterX(SEED, z) - row.x, z - row.z);
      if (d < best) {
        best = d;
        zb = z;
      }
    }
    within(r.length, planRoute(graph, "drive", place.x, place.z, ...hw(data.z1)).length + hwLen(SEED, data.z1, zb) + best);
    expect(row.z - az).toBeGreaterThan(15000);
    onLand(r, data);
    expect(LAST_CALLS.hw).toBeLessThanOrEqual(CALLS_MAX);
    // The other way is as long.
    const back = planWorldRoute(world(), "drive", row.x, row.z, place.x, place.z);
    within(back.length, r.length, 0.005);
  });

  it("from a highway village's shop door to a valley village's, by the lane's path, the highway and the valley's road", () => {
    const a = shopsOf(parker).find((s) => s.kind === "store") as ReturnType<typeof shopsOf>[number];
    const b = shopsOf(elk).find((s) => s.kind === "store") as ReturnType<typeof shopsOf>[number];
    const r = planWorldRoute(world(), "drive", a.x, a.z, b.x, b.z);
    expect(r.straight).toBe(false);
    expect(r.pts.slice(0, 2)).toEqual([a.x, a.z]);
    expect(r.pts.slice(-2)).toEqual([b.x, b.z]);
    const span = bridgeSpanFor(SEED, 1) as { zA: number; zB: number; xA: number; xB: number };
    const start = inlandRoadAt(SEED, 1, Math.max(span.xA, span.xB)) as { startX: number; startZ: number };
    expect(a.joint.kind).toBe("hw");
    expect(b.joint.kind).toBe("valley");
    const jz = (a.joint as { z: number }).z;
    const jx = (b.joint as { x: number }).x;
    within(r.length, pathLen(a.tail) + hwLen(SEED, jz, start.startZ) + valleyLen(1, start.startX, jx) + pathLen(b.tail));
    onLand(r, data);
    // It goes through the village's own ways: the lane's path to the highway at the shop's, the valley's road to the door's path.
    expect(r.pts.some((_, i) => i % 2 === 0 && Math.hypot((r.pts[i] as number) - (a.tail[2] as number), (r.pts[i + 1] as number) - (a.tail[3] as number)) < 0.5)).toBe(true);
    expect(LAST_CALLS.hw).toBeLessThanOrEqual(CALLS_MAX);
    expect(LAST_CALLS.valley).toBeLessThanOrEqual(CALLS_MAX);
    // The shop's door is the door's, whichever side the route is made from.
    expect(Math.hypot(a.x - r.pts[0]!, a.z - r.pts[1]!)).toBeLessThan(DOOR_NEAR);
  });

  it("a waypoint dropped in a field goes by road to the nearest point of the highway and straight from there", () => {
    const zw = az + 12000;
    const goal = { x: roadCenterX(SEED, zw) + 900, z: zw };
    const r = planWorldRoute(world(), "foot", place.x, place.z, goal.x, goal.z);
    expect(r.straight).toBe(false);
    let best = Infinity;
    let zb = zw;
    for (let z = zw - 1400; z <= zw + 1400; z++) {
      const d = Math.hypot(roadCenterX(SEED, z) - goal.x, z - goal.z);
      if (d < best) {
        best = d;
        zb = z;
      }
    }
    within(r.length, planRoute(graph, "foot", place.x, place.z, ...hw(data.z1)).length + hwLen(SEED, data.z1, zb) + best);
    // The last leg is the straight one: the last two points are the road's and the goal's.
    expect(r.pts.slice(-2)).toEqual([goal.x, goal.z]);
    const [a, b] = roadPart(r, best + 1);
    onLand(r, data, 0, b);
    expect(a).toBeLessThan(b);
  });

  it("is made of the same roads on other seeds: from the highway's south and north to the town, no stretch over water, within 2 percent", () => {
    for (const seed of [1, 6]) {
      const d = mapDataFor(seed);
      const g = graphFor(d);
      const w: RoadWorld = { data: d, graph: g, villages: [] };
      const s = siteFor(seed);
      const o = d.places[1] as { x: number; z: number };
      for (const dz of [-4000, 7000, 21000]) {
        const z = s.anchor.z + dz;
        const r = planWorldRoute(w, "drive", roadCenterX(seed, z), z, o.x, o.z);
        expect(r.straight, `${seed} ${dz}`).toBe(false);
        const edge = dz < 0 ? d.z0 : d.z1;
        within(r.length, hwLen(seed, z, edge) + planRoute(g, "drive", roadCenterX(seed, edge), edge, o.x, o.z).length);
        onLand(r, d);
      }
    }
  });

  it("costs the world at most CALLS_MAX of each call, a hundred kilometres away included, and makes a stretch of more than SAMPLES_MAX steps with wider ones", () => {
    const far = az + 90000;
    const r = planWorldRoute(world([]), "drive", place.x, place.z, roadCenterX(SEED, far), far);
    expect(r.straight).toBe(false);
    expect(LAST_CALLS.hw).toBeLessThanOrEqual(CALLS_MAX);
    expect(LAST_CALLS.hw).toBeGreaterThan(1000);
    expect(r.pts.length / 2).toBeLessThanOrEqual(SAMPLES_MAX + 400);
    within(r.length, hwLen(SEED, data.z1, far) + planRoute(graph, "drive", place.x, place.z, ...hw(data.z1)).length);
    expect(HW_STEP).toBe(64);
    expect(COAST_LEVELS.length).toBe(4);
  });

  it("is the same route every time", () => {
    const zs = az - 9000;
    const a = planWorldRoute(world(), "drive", ...hw(zs), place.x, place.z);
    const b = planWorldRoute(world(), "drive", ...hw(zs), place.x, place.z);
    expect(a.pts).toEqual(b.pts);
  });
});

describe("the distances the map says", () => {
  it("are by road for a start outside the town and for goals in it, in the town and outside it, and the town's own where all are in it", () => {
    const places = data.places;
    const zs = az - 4000;
    const lens = roadLengths(world(), "drive", ...hw(zs), places);
    expect(lens).toHaveLength(places.length);
    lens.forEach((l, i) => {
      const p = places[i] as { x: number; z: number };
      within(l, planWorldRoute(world(), "drive", ...hw(zs), p.x, p.z).length, 1e-9);
      expect(l).toBeGreaterThan(Math.hypot(p.x - hw(zs)[0], p.z - zs));
    });
    // From the town, a village's place is by the roads, not by the straight line.
    const row = rowOf(parker);
    const [d] = roadLengths(world(), "foot", places[0]!.x, places[0]!.z, [row]);
    expect(d).toBeGreaterThan(Math.hypot(row.x - places[0]!.x, row.z - places[0]!.z) * 0.99);
    expect(roadLengths(world(), "foot", places[0]!.x, places[0]!.z, [places[1]!])).toEqual(routeLengths(graph, "foot", places[0]!.x, places[0]!.z, [places[1]!]));
  });
});

describe("the route kept as the player goes (the coast's part)", () => {
  const goal = data.places[0] as { x: number; z: number };
  const zs = az - 4000;
  const start = hw(zs);
  const make = () => ({ t: newTracker(), w: () => world(), g: () => graph });

  it("is made at once, kept (the part travelled dropped) while the player is within OFF_ROUTE of it, remade when they are more than OFF_ROUTE off it but not within REMAKE_EVERY of the last, and remade at once when the goal or the profile or the sig changes", () => {
    const { t, w, g } = make();
    const r0 = updateTracker(t, g, 0, start[0], start[1], "drive", goal, w, "0") as Route;
    expect(r0.straight).toBe(false);
    const len0 = r0.length;
    // 200 m along the highway: the same route, shorter by what was travelled.
    const z1 = zs + 200;
    const r1 = updateTracker(t, g, 0.5, ...hw(z1), "drive", goal, w, "0") as Route;
    expect(r1).toBe(r0);
    within(r1.length, len0 - 200, 0.005);
    // Off it by more than OFF_ROUTE, too soon: kept; later: remade from where the player is.
    const off = [hw(z1 + 100)[0] + OFF_ROUTE + 25, z1 + 100] as const;
    expect(OFF_ROUTE).toBe(15);
    expect(updateTracker(t, g, REMAKE_EVERY - 0.1, off[0], off[1], "drive", goal, w, "0")).toBe(r0);
    const r2 = updateTracker(t, g, REMAKE_EVERY + 0.1, off[0], off[1], "drive", goal, w, "0") as Route;
    expect(r2).not.toBe(r0);
    expect(r2.pts.slice(0, 2)).toEqual([off[0], off[1]]);
    expect(r2.offStreet).toBe(false);
    // Within OFF_ROUTE of the highway on the route (a 64 m chord is under 2 m from the highway): kept.
    const near = [hw(z1 + 300)[0] + 10, z1 + 300] as const;
    expect(updateTracker(t, g, 5, near[0], near[1], "drive", goal, w, "0")).toBe(r2);
    expect(r2.length).toBeLessThan(r0.length);
    // A new goal, a new profile, a new sig: at once.
    const other = data.places[1] as { x: number; z: number };
    const r3 = updateTracker(t, g, 5.01, near[0], near[1], "drive", other, w, "0");
    expect(r3).not.toBe(r2);
    const r4 = updateTracker(t, g, 5.02, near[0], near[1], "foot", other, w, "0");
    expect(r4).not.toBe(r3);
    expect(updateTracker(t, g, 5.03, near[0], near[1], "foot", other, w, "1")).not.toBe(r4);
  });

  it("falls back to the town's streets alone where no roads are given (the old behaviour), and a straight line where there is no way", () => {
    const t = newTracker();
    const r = updateTracker(t, () => graph, 0, start[0], start[1], "drive", goal) as Route;
    expect(r.pts).toEqual(planRoute(graph, "drive", start[0], start[1], goal.x, goal.z).pts);
  });
});

describe("the slim line outside the town's streets", () => {
  const row = (v: Village) => rowOf(v);
  const rows = [row(parker), row(elk)];
  const valleyName = planFor(SEED).streets.find((s) => s.kind === "route")?.name as string;

  it("says the highway's name, as the town's data has it, within 18 m of its centre line outside the town's data, and nothing 25 m off it", () => {
    for (const z of [az - 3500, az - 20000, az + 30000]) {
      expect(coastStreetName(data, [], roadCenterX(SEED, z) + 10, z)).toBe(highwayNameOf(data));
      expect(coastStreetName(data, [], roadCenterX(SEED, z) - 17, z)).toBe(highwayNameOf(data));
      expect(coastStreetName(data, [], roadCenterX(SEED, z) + 25, z)).toBe("");
    }
  });

  it("says valley 0's road's name past the town's data (the plan names it) and none for another valley's, which the plan does not name", () => {
    expect(valleyName).not.toBe("");
    const x = site.anchor.x + 5000;
    const z0 = (inlandRoadAt(SEED, 0, x) as { centreZ: number }).centreZ;
    expect(coastStreetName(data, [], x, z0 + 5)).toBe(valleyName);
    expect(coastStreetName(data, [], x, z0 + 60)).toBe("");
    const x1 = (elk.xLo + elk.xHi) / 2 - 1500;
    const r = inlandRoadAt(SEED, 1, x1) as { centreZ: number };
    expect(coastStreetName(data, [], x1, r.centreZ)).toBe("");
  });

  it("says a village's name in its reach instead of nothing: a highway village's length with 40 m more, a valley village's 250 m", () => {
    const pr = row(parker);
    const hx = roadCenterX(SEED, pr.z);
    // In front of the buildings (past the highway's 18 m), along the village's length and 30 m past each end; not 60 m past.
    expect(coastStreetName(data, rows, hx + 25, pr.zA + 5)).toBe("PARKER MEADOWS");
    expect(coastStreetName(data, rows, roadCenterX(SEED, pr.zB + 30) + 30, pr.zB + 30)).toBe("PARKER MEADOWS");
    expect(coastStreetName(data, rows, roadCenterX(SEED, pr.zB + 60) + 30, pr.zB + 60)).toBe("");
    // On the highway itself the highway's name stands; more than 6 m inland of its centre line (the lane is 14 m) the village's.
    expect(coastStreetName(data, rows, hx, pr.z)).toBe(highwayNameOf(data));
    expect(coastStreetName(data, rows, hx + 5.5, pr.z)).toBe(highwayNameOf(data));
    expect(coastStreetName(data, rows, hx - 8, pr.z)).toBe(highwayNameOf(data));
    expect(coastStreetName(data, rows, hx + 6.5, pr.z)).toBe("PARKER MEADOWS");
    expect(coastStreetName(data, rows, hx + 14, pr.z)).toBe("PARKER MEADOWS");
    const er = row(elk);
    expect(coastStreetName(data, rows, er.x + 100, er.z + 60)).toBe("ELKHORN FORD");
    expect(coastStreetName(data, rows, er.x + 240, er.z)).toBe("ELKHORN FORD");
    expect(coastStreetName(data, rows, er.x + 320, er.z + 200)).toBe("");
  });

  it("is what the minimap's line says on the highway and in a village's lane", () => {
    const index = {
      step: () => undefined, villagesIn: (_a: number, _b: number, out: unknown[]) => ((out.length = 0), 0), known: () => true, windowOf: () => 0, stats: () => ({}),
      nearest: (_x: number, _z: number, _n: number, out: unknown[]) => {
        out.length = 0;
        out.push(...rows);
        return rows.length;
      },
    };
    const p = page(1440, 900, 2, false, { villages: index as never });
    const pr = row(parker);
    const lane = [roadCenterX(SEED, pr.z) + 25, pr.z] as const;
    const on = [roadCenterX(SEED, az - 6000), az - 6000] as const;
    for (const [at, want] of [[on, highwayNameOf(data)], [lane, "PARKER MEADOWS"]] as const) {
      p.ctx.reset();
      for (let i = 0; i < 8; i++) {
        p.tick(0.5);
        p.map.frame(p.frame({ x: at[0], z: at[1], driving: true }));
        if (p.ctx.rec.texts.includes(want)) break;
      }
      expect(p.ctx.rec.texts, `at ${at.join(", ")}`).toContain(want);
    }
  });
});
