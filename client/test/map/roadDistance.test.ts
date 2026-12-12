/**
 * The road distances the map says every second (`RoadTables` in `mapRoads.ts`): none of them makes a route. Driving 5 km along the highway toward the town with the dash map on and the phone closed makes no `planWorldRoute` call without a destination and one with it, and the tables ask
 * the highway for at most `TABLE_CALLS` centres a frame; what they say agrees with a whole route's length to within 2 percent at three places along the coast, for the town's places, a highway village and a valley village.
 */
import "../../src/terrain.js";
import { afterEach, describe, expect, it } from "vitest";
import { roadCenterX } from "@csarkosh/engine/sim/olympic";
import { siteFor } from "../../src/sim/town/siteFor.js";
import type { Village } from "../../src/sim/villages/record.js";
import { mapDataFor } from "../../src/game/map/mapData.js";
import { chooseDestination, resetNav } from "../../src/game/map/mapNav.js";
import { PLANNED, TABLE_CALLS, planWorldRoute, roadTablesFor, type RoadWorld } from "../../src/game/map/mapRoads.js";
import { graphFor, type Profile } from "../../src/game/map/mapRoute.js";
import { rowOf } from "../../src/game/map/villageRow.js";
import { census } from "../villages/census.js";
import { village } from "../villages/highwayCensus.js";
import { SEED, page } from "./pageFake.js";

const data = mapDataFor(SEED);
const graph = graphFor(data);
const az = siteFor(SEED).anchor.z;
const elk = census(SEED)[7] as Village;
const parker = village(SEED, -1) as Village;

afterEach(() => resetNav());

describe("driving down the highway with the dash map on", () => {
  for (const dest of [false, true]) {
    it(`plans ${dest ? "no more than the one route to the destination" : "no route at all"} in 600 frames over 5 km, and the tables ask at most TABLE_CALLS highway centres a frame`, () => {
      resetNav(SEED);
      const p = page(1440, 900, 2, false);
      const at = (z: number) => ({ x: roadCenterX(SEED, z), z, driving: true });
      const c0 = PLANNED.tableCalls;
      p.settle(at(az - 9000));
      const built = PLANNED.tableCalls - c0;
      if (dest) chooseDestination("place", data.places[0]!.id);
      const routes = PLANNED.routes;
      let worst = 0;
      let total = 0;
      for (let i = 0; i < 600; i++) {
        const before = PLANNED.tableCalls;
        p.tick(0.1);
        p.map.frame(p.frame(at(az - 9000 + (5000 * i) / 600)));
        const used = PLANNED.tableCalls - before;
        worst = Math.max(worst, used);
        total += used;
      }
      expect(worst).toBeLessThanOrEqual(TABLE_CALLS);
      // (The tables are kept for the data: the second run finds them made.)
      // (The tables get what the map's other work leaves of the frame's budget: some are made before the loop, the rest in it.)
      if (!dest) expect(built + total, "the tables reached the player").toBeGreaterThan(90);
      expect(p.logs).toHaveLength(0);
      expect(p.map.info().broken).toBe(false);
      expect(PLANNED.routes - routes).toBeLessThanOrEqual(dest ? 1 : 0);
    });
  }
});

describe("what the tables say, against a whole route", () => {
  const world: RoadWorld = { data, graph, villages: [] };
  const profiles: Profile[] = ["drive", "foot"];
  const within = (got: number, want: number): void => expect(Math.abs(got - want) / want, `${got.toFixed(1)} against ${want.toFixed(1)}`).toBeLessThan(0.02);
  const ready = (f: () => unknown): void => {
    const tables = roadTablesFor(data);
    for (let i = 0; i < 4000 && f() === null; i++) tables.step();
    expect(f(), "the tables reach").not.toBeNull();
  };

  for (const dz of [-4000, 9000, -22000]) {
    it(`from the highway at ${dz} m from the anchor: the town's places, the highway village and the valley village`, () => {
      const z = az + dz;
      const x = roadCenterX(SEED, z);
      const tables = roadTablesFor(data);
      for (const profile of profiles) {
        ready(() => tables.places(graph, profile, x, z));
        const lens = tables.places(graph, profile, x, z) as number[];
        data.places.forEach((pl, i) => within(lens[i] as number, planWorldRoute(world, profile, x, z, pl.x, pl.z).length));
        for (const v of [parker, elk]) {
          const row = rowOf(v);
          if (Math.abs(row.z - z) < 3000) continue;
          tables.warm([row]);
          ready(() => tables.village(graph, profile, x, z, row));
          within(tables.village(graph, profile, x, z, row) as number, planWorldRoute(world, profile, x, z, row.x, row.z).length);
        }
      }
    });
  }

  it("says nothing before its table reaches the player, and makes no route to say it", () => {
    const fresh = mapDataFor(1);
    const tables = roadTablesFor(fresh);
    const g = graphFor(fresh);
    const far = siteFor(1).anchor.z + 30000;
    const routes = PLANNED.routes;
    expect(tables.places(g, "drive", roadCenterX(1, far), far)).toBeNull();
    tables.step();
    expect(PLANNED.routes).toBe(routes);
  });
});
