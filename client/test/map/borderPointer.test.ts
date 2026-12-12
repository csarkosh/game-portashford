/** The town's pointer at the view's border: left out where the player stands in the place, and kept wholly inside the round watch face. */
import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { mapDataFor } from "../../src/game/map/mapData.js";
import { MapDrawer, type Scene } from "../../src/game/map/mapDraw.js";
import { watchView } from "../../src/game/map/mapView.js";
import { WATCH_H, WATCH_W } from "../../src/game/map/watchScreen.js";
import { RecordingCtx } from "./fakes.js";
import { SEED } from "./pageFake.js";

const data = mapDataFor(SEED);
const town = data.places[0] as { x: number; z: number };

describe("the town's pointer at the border", () => {
  it("is left out on the large map when the player stands in the town", () => {
    const w = 390, h = 810;
    // The view is moved 3 km away from the town; the player stays in it.
    const view = { w, h, cx: town.x + 3000, cz: town.z, mpp: 8, turn: 0, cos: 1, sin: 0, markX: w / 2, markY: h / 2 };
    const s: Scene = { data, view, e: 0, night: 0, dpr: 2, large: true, soft: false, player: { x: town.x, z: town.z, heading: 0, driving: false }, route: null, waypoints: [], destination: null, slim: null, villages: [], nearVillages: [] };
    const ctx = new RecordingCtx();
    new MapDrawer(ctx).draw(s);
    expect(ctx.rec.texts.filter((t) => /(^| )0 m$/.test(t))).toEqual([]);
  });

  it("stays on the large map for a town the player is away from", () => {
    const w = 390, h = 810;
    const view = { w, h, cx: town.x + 3000, cz: town.z, mpp: 8, turn: 0, cos: 1, sin: 0, markX: w / 2, markY: h / 2 };
    const s: Scene = { data, view, e: 0, night: 0, dpr: 2, large: true, soft: false, player: { x: town.x - 17000, z: town.z, heading: 0, driving: false }, route: null, waypoints: [], destination: null, slim: null, villages: [], nearVillages: [] };
    const ctx = new RecordingCtx();
    new MapDrawer(ctx).draw(s);
    expect(ctx.rec.texts.some((t) => / km$/.test(t) || / m$/.test(t))).toBe(true);
  });

  it("keeps its words wholly inside the round watch face", () => {
    const view = watchView(WATCH_W, WATCH_H, town.x - 17100, town.z, 0.7);
    const s: Scene = { data, view, e: 0, night: 0, dpr: 2, large: false, soft: true, watch: true, player: { x: town.x - 17100, z: town.z, heading: 0.7, driving: false }, route: null, waypoints: [], destination: null, slim: null, villages: [], nearVillages: [] };
    const ctx = new RecordingCtx();
    new MapDrawer(ctx).draw(s);
    const r = WATCH_W / 2, cx = WATCH_W / 2, cy = WATCH_H / 2;
    const border = ctx.rec.words.filter((wd) => / km$| m$/.test(wd.s));
    for (const wd of border) {
      const hw = ctx.measure(wd.s, wd.o.size ?? 10, false) / 2, hh = (wd.o.size ?? 10) / 2;
      for (const [dx, dy] of [[-hw, -hh], [hw, -hh], [-hw, hh], [hw, hh]] as const) expect(Math.hypot(wd.x + dx - cx, wd.y + dy - cy), wd.s).toBeLessThanOrEqual(r);
    }
  });
});
