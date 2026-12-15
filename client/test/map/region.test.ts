import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { inlandRoadAt, roadCenterX, valleyZAt } from "@csarkosh/engine/sim/olympic";
import { terrainVariant } from "@csarkosh/engine/sim/terrain";
import { surfaceAt } from "../../src/sim/car/surface.js";
import { GRAVEL } from "../../src/sim/car/types.js";
import { bridgeTopAt } from "../../src/sim/town/bridgeDeck.js";
import { passDistance } from "../../src/sim/town/passGround.js";
import { passOf, passRow } from "../../src/sim/town/passRoad.js";
import { hasPass, passJunction, passLake, passLakes, PASS } from "../../src/sim/town/passSites.js";
import { constrainPass } from "../../src/sim/town/solid.js";
import { TERRAIN_DAY, TERRAIN_NIGHT, TerrainSurvey } from "../../src/game/map/mapTerrain.js";
import { RecordingCtx } from "./fakes.js";
import { ridgeAt } from "../../src/sim/town/sound.js";
import { villageOf } from "../../src/sim/villages/lookup.js";
import { passSlices } from "../../src/game/town/passParts.js";
import { coastFor } from "../../src/game/map/mapCoast.js";
import { mapDataFor } from "../../src/game/map/mapData.js";
import { planWorldRoute } from "../../src/game/map/mapRoads.js";
import { graphFor } from "../../src/game/map/mapRoute.js";

const world = terrainVariant("olympic")!;
const seeds = [7, 1, 20261121];

describe("the outer coast and the inland network", () => {
  it("alternates open water, points and island channels within a short drive of the port", () => {
    for (const seed of seeds) {
      let open = 0, point = 0, channels = 0;
      for (let z = -11500; z <= 11500; z += 70) {
        const x = roadCenterX(seed, z);
        let wet = false, islands = 0;
        for (let d = 100; d < 4750; d += 100) {
          if (world.sample(seed, x - d, z).h <= 0) wet = true;
          else if (wet) { islands++; wet = false; }
          else if (d === 600 && !islands) point++;
        }
        if (islands > 1) channels++;
        if (!islands && wet) open++;
      }
      expect(Math.min(open, point, channels)).toBeGreaterThan(0);
      for (let k = -2; k <= 2; k++) for (let band = 0; band < 3; band++) {
        const [a, b] = ridgeAt(seed, valleyZAt(seed, k)!, band);
        expect(a).toBeGreaterThan(b);
      }
    }
  });

  it("varies the coast, junctions and lakes by seed while retaining exact repeated samples", () => {
    function layout(seed: number): number[] {
      return [passJunction(seed, 0), ...ridgeAt(seed, 3670, 0), ...passLakes(seed).map(l => l.x)];
    }
    const a = layout(7), b = layout(1);
    expect(a).toEqual(layout(7));
    expect(a[0]).not.toBe(b[0]);
    expect(a.slice(1, 5)).not.toEqual(b.slice(1, 5));
    expect(a.slice(5)).not.toEqual(b.slice(5));
  });

  it("bounds the water grids prepared before the first frame on phones", () => {
    for (const seed of [...seeds, 6]) {
      const lakes = passLakes(seed);
      expect(lakes).toHaveLength(2);
      // The renderer samples a two-metre grid over the bounding square
      // plus five metres on each side for the shoreline.
      const samples = lakes.reduce((sum, lake) => sum + (Math.ceil(lake.shape.shoreMax + 5) + 1) ** 2, 0);
      expect(samples).toBeLessThan(50000);
    }
  });

  it("connects the paved roads exactly and grades a continuous tree-free drive around the lakes", () => {
    let count = 0, bridges = 0;
    const kinds = new Set<string>();
    for (const seed of seeds) {
      expect(passOf(seed, -1) ?? passOf(seed, 0)).not.toBeNull();
      for (const lake of passLakes(seed)) {
        expect(world.waterBodies!(seed)).toContain(lake);
        expect(world.sample(seed, lake.x, lake.z).h).toBeLessThan(lake.level);
      }
      for (let k = -3; k <= 2; k++) {
        const p = passOf(seed, k);
        expect(!!p).toBe(hasPass(seed, k));
        if (!p) continue;
        count++;
        for (const [z, index] of [[p.z0, k], [p.z1, k + 1]] as const) {
          const [x, , , h] = passRow(p, z);
          const road = inlandRoadAt(seed, index, x)!;
          expect(road.centreZ).toBeCloseTo(z, 6);
          expect(road.grade).toBeCloseTo(h, 6);
          const village = villageOf(seed, index);
          if (village) expect(Math.abs(village.cx - x)).toBeGreaterThanOrEqual(PASS.PASS_JUNCTION_CLEAR);
        }
        const lake = passLake(seed, k);
        let grade = 0, worst = 0, clear = Infinity, deviation = 0;
        for (let z = p.z0; z < p.z1; z += 17) {
          const [x, , , h, dy] = passRow(p, z);
          const y = Math.max(bridgeTopAt(seed, x, z) ?? -Infinity, world.sample(seed, x, z).h);
          const t = (z - p.z0) / (p.z1 - p.z0);
          const straight = p.xs[0]! * (1 - t) + p.xs[p.xs.length - 1]! * t;
          grade = Math.max(grade, Math.abs(dy));
          worst = Math.max(worst, Math.abs(h - y), passDistance(seed, x, z));
          deviation = Math.max(deviation, Math.abs(straight - x));
          if (lake) clear = Math.min(clear, Math.hypot(x - lake.x, z - lake.z) - lake.bound);
        }
        expect(grade).toBeLessThanOrEqual(PASS.PASS_GRADE + 1e-9);
        expect(worst).toBeLessThan(0.02);
        expect(clear).toBeGreaterThan(PASS.PASS_LAKE_CLEAR);
        expect(deviation).toBeGreaterThan(100);
        for (const c of p.crossings) {
          const [x, , , h] = passRow(p, c.z);
          expect(bridgeTopAt(seed, x, c.z)).toBe(h);
          for (let z = c.z - c.half; z <= c.z + c.half; z++) {
            expect(world.sample(seed, x, z).h).toBeLessThanOrEqual(passRow(p, z)[3] + 0.02);
          }
          bridges++;
        }
        expect(p.stops.length).toBeGreaterThan(0);
        for (const s of p.stops) {
          kinds.add(s.kind);
          const [x, , , h] = passRow(p, s.z);
          expect(surfaceAt(seed, x, s.z)).toBe(GRAVEL);
          expect(world.featureMask!(seed, x, s.z, h).tree).toBe(0);
          const pos = { x: s.rects[0]!, y: h + 1, z: s.rects[1]! };
          expect(constrainPass(seed, pos, { x: 0, y: 0, z: 0 }, 0.4)).toBe(true);
        }
      }
    }
    expect(count).toBeGreaterThan(8);
    expect(bridges).toBeGreaterThan(0);
    expect(kinds).toEqual(new Set(["lake", "picnic", "shelter", "vista"]));
  });

  it("uses the pass for driving directions between inland main streets and draws its stops", () => {
    const seed = 7, data = mapDataFor(seed);
    const a = villageOf(seed, 1)!, b = villageOf(seed, 2)!, pass = passOf(seed, 1)!;
    const route = planWorldRoute({ data, graph: graphFor(data), villages: [a, b] }, "drive",
      a.cx, inlandRoadAt(seed, 1, a.cx)!.centreZ, b.cx, inlandRoadAt(seed, 2, b.cx)!.centreZ);
    expect(route.straight).toBe(false);
    expect(route.names).toContain(pass.name);
    const chunk = coastFor(data).get(3, 1);
    expect(chunk.passes.some(line => line[1] === pass.z0 && line[line.length - 1] === pass.z1)).toBe(true);
    for (const stop of pass.stops) expect(chunk.stops.some(m => m.x === stop.rects[0] && m.z === stop.rects[1])).toBe(true);
    expect(chunk.lakes.length).toBeGreaterThan(0);
    expect(chunk.islands.length).toBeGreaterThan(0);
    for (const lod of [0, 1] as const) {
      const z = pass.stops[0]!.z;
      const job = passSlices({ p: pass, a: z - 80, b: z + 80, x: passRow(pass, z)[0] }, lod);
      let result = job.next();
      while (!result.done) result = job.next();
      for (const mesh of [result.value.flat!, result.value.solid!]) {
        expect(mesh.positions.length).toBeGreaterThan(0);
        expect(mesh.positions.every(Number.isFinite)).toBe(true);
        expect(mesh.indices.every(i => i * 3 < mesh.positions.length)).toBe(true);
      }
    }
  });
});

describe("geography on the pause map", () => {
  it("surveys named waters, forests and peaks in slices, with the same places by night", () => {
    const ctx = new RecordingCtx(), survey = new TerrainSurvey();
    const bounds = { x0: -12000, z0: -12500, x1: 14000, z1: 12500 };
    expect(survey.request(ctx, 7, bounds, 64, true).pending).toBe(true);
    let steps = 0;
    while (survey.advance() && steps < 1000) steps++;
    expect(steps).toBeGreaterThan(1);
    const done = survey.request(ctx, 7, bounds, 64, true);
    expect(done.pending).toBe(false);
    for (const kind of ["lake", "peak", "forest", "river"]) {
      expect(done.names.some(f => f.kind === kind)).toBe(true);
    }
    for (const lake of passLakes(7)) {
      expect(done.names.some(f => f.kind === "lake" && f.x === lake.x && f.z === lake.z)).toBe(true);
    }
    const inks = new Set<number>();
    for (const tile of done.tiles) for (const ink of tile.pixels) inks.add(ink);
    expect(inks.has(2) && inks.has(4)).toBe(true);
    for (const ink of inks) if (ink) {
      expect(TERRAIN_DAY[ink]).toBeDefined();
      expect(TERRAIN_NIGHT[ink]).toBeDefined();
      expect(TERRAIN_DAY[ink]).not.toBe(TERRAIN_NIGHT[ink]);
    }
  });

  it("retains overlapping terrain on a pan and warms the next row ahead of time", () => {
    const ctx = new RecordingCtx(), survey = new TerrainSurvey();
    const box = { x0: 1200, z0: 100, x1: 4500, z1: 5800 };
    const first = survey.request(ctx, 7, box, 16, false);
    const next = { ...box, z0: box.z0 + 1500, z1: box.z1 + 1500 };
    const moving = survey.request(ctx, 7, next, 16, true);
    expect(moving.pending).toBe(true);
    expect(moving.tiles.some(t => first.tiles.includes(t))).toBe(true);
    for (let i = 0; i < 1000 && survey.advance(); i++);
    expect(survey.request(ctx, 7, { ...next, z0: next.z0 + 2400, z1: next.z1 + 2400 }, 16, true).pending).toBe(false);
    expect(survey.request(ctx, 6, box, 16, true).tiles).toHaveLength(0);
  });
});
