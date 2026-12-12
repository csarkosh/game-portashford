/** The town's pointer at the view's border: left out where the player stands in the place. */
import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { mapDataFor } from "../../src/game/map/mapData.js";
import { MapDrawer, type Scene } from "../../src/game/map/mapDraw.js";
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
});
