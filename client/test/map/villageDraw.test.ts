import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { areasOf } from "../../src/game/map/mapAreas.js";
import { mapDataFor } from "../../src/game/map/mapData.js";
import { MapDrawer, VILLAGE_DOT_MPP, type Scene } from "../../src/game/map/mapDraw.js";
import { worldToScreen } from "../../src/game/map/mapView.js";
import type { VillageRow } from "../../src/game/map/villageRow.js";
import { RecordingCtx } from "./fakes.js";

const data = mapDataFor(20261121);
const town = areasOf(data)[0]!;

function village(name: string, x: number, z: number): VillageRow {
  return { site: 0, k: 3, name, x, z, zA: z - 100, zB: z + 100, store: 1, cafe: 1, bar: 0, houses: 10, jx: NaN, jz: NaN, jKm: 0 };
}
function scene(mpp: number, x: number, z: number, villages: readonly VillageRow[], o: Partial<Scene> = {}): Scene {
  const w = 390;
  const h = 810;
  const view = { w, h, cx: x, cz: z, mpp, turn: 0, cos: 1, sin: 0, markX: w / 2, markY: h / 2 };
  return { data, view, e: 0, night: 0, dpr: 2, large: true, soft: false, player: { x: town.x, z: town.z + 40000, heading: 0, driving: false }, route: null, waypoints: [], destination: null, slim: null, villages, ...o };
}
function draw(s: Scene): RecordingCtx {
  const ctx = new RecordingCtx();
  new MapDrawer(ctx).draw(s);
  return ctx;
}
/** The box a word takes (the fake context measures a letter as 0.55 of the size). */
function box(w: { s: string; x: number; y: number; o: { size: number } }): { x0: number; y0: number; x1: number; y1: number } {
  const hw = (w.s.length * w.o.size * 0.55) / 2;
  return { x0: w.x - hw, x1: w.x + hw, y0: w.y - w.o.size / 2, y1: w.y + w.o.size / 2 };
}
const overlap = (a: ReturnType<typeof box>, b: ReturnType<typeof box>): boolean => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;

const rows: VillageRow[] = [village("ELKHORN FORD", town.x + 3000, town.z + 9400), village("PARKER MEADOWS", town.x + 80, town.z - 4100), village("COOPER VALLEY", town.x + 90, town.z + 3750), village("NORTH BEND", town.x + 4000, town.z + 18000)];

describe("the villages the map knows, drawn", () => {
  for (const mpp of [16, 64]) {
    it(`names the villages in the view, in capitals, with a dot each, at ${mpp} m a pixel, and none over another or over the town's name`, () => {
      const ctx = draw(scene(mpp, town.x, town.z + 4000, rows));
      const inView = rows.filter((r) => {
        const p = worldToScreen(scene(mpp, town.x, town.z + 4000, rows).view, r.x, r.z, { x: 0, y: 0 });
        return p.x > 4 && p.x < 386 && p.y > 4 && p.y < 806;
      });
      expect(inView.length).toBeGreaterThan(1);
      const words = ctx.rec.words;
      const named = words.filter((w) => rows.some((r) => r.name === w.s));
      expect(named.length).toBeGreaterThan(0);
      for (const w of named) expect(w.s).toBe(w.s.toUpperCase());
      const boxes = words.filter((w) => rows.some((r) => r.name === w.s) || w.s === "PORT ASHFORD").map(box);
      for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) expect(overlap(boxes[i] as ReturnType<typeof box>, boxes[j] as ReturnType<typeof box>), `${i} ${j}`).toBe(false);
      // Adding villages can displace a peak and its marker. Count the
      // two shared dot passes directly, regardless of other label changes.
      const dots = ctx.rec.drawn.filter(p => p.arcs.some(a => a.r === 3.4));
      expect(dots.map(p => p.kind)).toEqual(["stroke", "fill"]);
      for (const p of dots) expect(p.arcs).toHaveLength(inView.length);
      const terrain = words.filter(w => / (Peak|River|Forest|Lake)( · .*m)?$/.test(w.s)).map(box);
      for (const b of boxes) for (const t of terrain) expect(overlap(b, t)).toBe(false);
    });
  }

  it("keeps the town's name where a village's name would lie over it, and leaves the village's out", () => {
    const over = village("OVER THE TOWN", town.x, town.z);
    const ctx = draw(scene(16, town.x, town.z, [over], { player: { x: town.x, z: town.z + 40000, heading: 0, driving: false } }));
    expect(ctx.rec.texts.filter((t) => t === "PORT ASHFORD")).toHaveLength(1);
    expect(ctx.rec.texts).not.toContain("OVER THE TOWN");
  });

  it("names the nearest to the view's middle first where two would lie over each other", () => {
    const a = village("NEAR THE MIDDLE", town.x + 6000, town.z + 8000);
    const b = village("A LITTLE OFF", town.x + 6050, town.z + 8030);
    const ctx = draw(scene(16, town.x + 6000, town.z + 8000, [b, a]));
    expect(ctx.rec.texts).toContain("NEAR THE MIDDLE");
    expect(ctx.rec.texts).not.toContain("A LITTLE OFF");
  });

  it("draws no dot, only the name at the village's centre, on the large map below 4 m a pixel", () => {
    const r = village("ELKHORN FORD", town.x + 3000, town.z + 9400);
    const near = draw(scene(VILLAGE_DOT_MPP - 1, r.x, r.z, [r]));
    const none = draw(scene(VILLAGE_DOT_MPP - 1, r.x, r.z, []));
    expect(near.rec.texts).toContain("ELKHORN FORD");
    expect(near.ops - none.ops).toBe(1);
    const word = near.rec.words.find((w) => w.s === "ELKHORN FORD")!;
    expect(Math.abs(word.x - 195)).toBeLessThan(1);
    expect(Math.abs(word.y - 405)).toBeLessThan(1);
    const far = draw(scene(VILLAGE_DOT_MPP + 1, r.x, r.z, [r]));
    const farNone = draw(scene(VILLAGE_DOT_MPP + 1, r.x, r.z, []));
    expect(far.ops - farNone.ops).toBe(3);
  });

  it("draws the dot and the name on the corner map and the watch for a village in the view, and nothing for one that is not", () => {
    const r = village("ELKHORN FORD", town.x + 3000, town.z + 9400);
    for (const watch of [false, true]) {
      const s = scene(1.5, r.x, r.z, [r], { large: false, soft: !watch, watch, view: { w: 220, h: 220, cx: r.x, cz: r.z + 20, mpp: 1.5, turn: 0, cos: 1, sin: 0, markX: 110, markY: 110 } });
      const ctx = draw(s);
      expect(ctx.rec.texts, watch ? "watch" : "corner").toContain("ELKHORN FORD");
      const away = draw({ ...s, villages: [village("ELSEWHERE", r.x + 5000, r.z)] });
      expect(away.rec.texts).not.toContain("ELSEWHERE");
    }
  });
});
