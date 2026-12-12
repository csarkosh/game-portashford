/**
 * A village's shop pins that would meet: at 2 m a pixel or nearer each is drawn by itself, moved only as far as keeps the boxes from meeting, with a leader to the shop's true place; farther out they are one pin of the village.
 */
import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import type { Village } from "../../src/sim/villages/record.js";
import { mapDataFor } from "../../src/game/map/mapData.js";
import { MapDrawer, OPS_FIXED, OPS_PER_TILE, type Scene } from "../../src/game/map/mapDraw.js";
import { worldToScreen } from "../../src/game/map/mapView.js";
import { rowOf } from "../../src/game/map/villageRow.js";
import { census } from "../villages/census.js";
import { village } from "../villages/highwayCensus.js";
import { RecordingCtx } from "./fakes.js";
import { SEED } from "./pageFake.js";

const data = mapDataFor(SEED);
const elk = census(SEED)[7] as Village;
const parker = village(SEED, -1) as Village;
const CASES = [["PARKER MEADOWS", parker], ["ELKHORN FORD", elk]] as const;

const scene = (v: Village, mpp: number, w = 390, h = 810): Scene => {
  const x = (v.xLo + v.xHi) / 2;
  const z = (v.zLo + v.zHi) / 2;
  const view = { w, h, cx: x, cz: z, mpp, turn: 0, cos: 1, sin: 0, markX: w / 2, markY: h / 2 };
  return { data, view, e: 0, night: 0, dpr: 2, large: true, soft: false, player: { x, z, heading: 0, driving: false }, route: null, waypoints: [], destination: null, slim: null, villages: [rowOf(v)], nearVillages: [v] };
};
const meets = (a: { x0: number; y0: number; x1: number; y1: number }, b: { x0: number; y0: number; x1: number; y1: number }): boolean => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;

/** The farthest a fanned pin may stand from its shop's true place on the screen, pixels (a pin's box is 36 px tall and 24 wide, and there are three). */
const FAN_MOST = 40;

describe("the pin fan", () => {
  for (const [name, v] of CASES) {
    it(`${name}: at 3 m a pixel pins that meet are one pin of the village`, () => {
      const d = new MapDrawer(new RecordingCtx());
      d.draw(scene(v, 3));
      expect(d.shopPins.filter((p) => p.drawn)).toHaveLength(0);
    });

    it(`${name}: at 1 m a pixel all three are drawn, none meets another, each is near its true place`, () => {
      const ctx = new RecordingCtx();
      const d = new MapDrawer(ctx);
      const s = scene(v, 1);
      d.draw(s);
      const drawn = d.shopPins.filter((p) => p.drawn);
      expect(drawn).toHaveLength(3);
      const boxes = drawn.map((p) => ({ x0: p.x - 12, x1: p.x + 12, y0: p.y - 30, y1: p.y + 6 }));
      for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) expect(meets(boxes[i]!, boxes[j]!), `pins ${i} and ${j}`).toBe(false);
      let moved = 0;
      for (const p of drawn) {
        const at = worldToScreen(s.view, p.shop.x, p.shop.z, { x: 0, y: 0 });
        const off = Math.hypot(p.x - at.x, p.y - at.y);
        expect(off, "from its true place").toBeLessThanOrEqual(FAN_MOST);
        if (off > 0.01) moved++;
      }
      expect(moved, "some were moved").toBeGreaterThan(0);
      expect(d.ops).toBeLessThanOrEqual(OPS_PER_TILE * d.tiles.length + OPS_FIXED);
    });

    it(`${name}: beyond 2 m a pixel the pins merge`, () => {
      const d = new MapDrawer(new RecordingCtx());
      d.draw(scene(v, 4));
      expect(d.shopPins.filter((p) => p.drawn).length).toBeLessThan(3);
      for (const p of d.shopPins) expect(p.drawn).toBe(false);
    });

    it(`${name}: a pin that does not meet another stays at its true place (0.5 m a pixel)`, () => {
      const s = scene(v, 0.5);
      const d = new MapDrawer(new RecordingCtx());
      d.draw(s);
      for (const p of d.shopPins) {
        const at = worldToScreen(s.view, p.shop.x, p.shop.z, { x: 0, y: 0 });
        expect([p.x, p.y]).toEqual([at.x, at.y]);
      }
    });
  }

  for (const [name, v] of CASES) {
    it(`${name}: a shop chosen as the destination is drawn fanned at 1 m a pixel, and each pin's box is where a click is looked for`, () => {
      const s0 = scene(v, 1);
      const d = new MapDrawer(new RecordingCtx());
      d.draw(s0);
      const shop = d.shopPins[0]!.shop;
      d.draw({ ...s0, destination: { kind: "place", id: shop.place } });
      const drawn = d.shopPins.filter((p) => p.drawn);
      expect(drawn).toHaveLength(3);
      expect(drawn.find((p) => p.shop.place === shop.place)).toBeDefined();
      // The click code looks for a pin within 13 px across and from 36 px above to 5 px below its tip: each pin's own tip finds only itself.
      const hit = (x: number, y: number) => drawn.filter((p) => Math.abs(x - p.x) <= 13 && y >= p.y - 36 && y <= p.y + 5);
      for (const p of drawn) expect(hit(p.x, p.y - 10).map((q) => q.shop.place)).toEqual([p.shop.place]);
    });
  }
});
