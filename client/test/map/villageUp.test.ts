/** A village up close on the map (`mapVillageGeo.ts`, the drawer's village layers, the shops' pins): its geometry, its steps, its cache, its pins at the rooms' doors and the choosing of a shop. */
import "../../src/terrain.js";
import { afterEach, describe, expect, it } from "vitest";
import { ROAD_BED_HALF } from "@csarkosh/engine/sim/road";
import { parseSave, saveOf, type SaveFrame } from "../../src/game/save/saveData.js";
import { newCar } from "../../src/sim/car/start.js";
import { FOOT } from "../../src/sim/car/types.js";
import { newNeeds } from "../../src/sim/needs/needs.js";
import { OUTSIDE, arriveOut } from "../../src/sim/inside/rooms.js";
import { villageRoomOf } from "../../src/sim/inside/villageRooms.js";
import { B_ID, B_KIND, BUILDING_STRIDE, highwayCentreAt, villageCentreAt, type Village } from "../../src/sim/villages/record.js";
import { ALLEY, STREET, mapDataFor } from "../../src/game/map/mapData.js";
import { MAX_VILLAGE_LAYERS, MapDrawer, OPS_PER_VILLAGE, type Scene } from "../../src/game/map/mapDraw.js";
import { chooseDestination, goalOf, nav, resetNav } from "../../src/game/map/mapNav.js";
import { paletteFor } from "../../src/game/map/mapStyle.js";
import { largeView, worldToScreen } from "../../src/game/map/mapView.js";
import { shopsOf, villageGeo, villageJob, VILLAGE_STEP } from "../../src/game/map/mapVillageGeo.js";
import { phoneLayout } from "../../src/game/map/phoneShape.js";
import { MAP_BAR_NAME, MAP_CAFE_NAME, MAP_STORE_NAME } from "../../src/game/words.js";
import { census } from "../villages/census.js";
import { village } from "../villages/highwayCensus.js";
import { RecordingCtx } from "./fakes.js";
import { SEED, page } from "./pageFake.js";

const data = mapDataFor(SEED);
const elk = census(SEED)[7] as Village;
const parker = village(SEED, -1) as Village;
const kinds = (v: Village): number[] => v.kinds as number[];
const POLY = (v: Village): number => kinds(v).reduce((a, b) => a + b, 0);

afterEach(() => resetNav());

function scene(v: Village | null, mpp: number, near: readonly Village[], o: Partial<Scene> = {}, w = 390, h = 810): Scene {
  const x = v === null ? 0 : (v.xLo + v.xHi) / 2;
  const z = v === null ? 0 : (v.zLo + v.zHi) / 2;
  const view = { w, h, cx: x, cz: z, mpp, turn: 0, cos: 1, sin: 0, markX: w / 2, markY: h / 2 };
  return { data, view, e: 0, night: 0, dpr: 2, large: true, soft: false, player: { x, z, heading: 0, driving: false }, route: null, waypoints: [], destination: null, slim: null, villages: [], nearVillages: near, ...o };
}

describe("a village's geometry", () => {
  for (const [name, v] of [["PARKER MEADOWS (a highway village)", parker], ["ELKHORN FORD (a valley village)", elk]] as const) {
    describe(name, () => {
      it("is made in steps of at most VILLAGE_STEP units, and the last answers what villageGeo makes whole, the same every time", () => {
        const job = villageJob(v);
        const steps: number[] = [];
        let made = null;
        for (;;) {
          const r = job.next();
          if (r.done === true) {
            made = r.value;
            break;
          }
          steps.push(r.value);
        }
        expect(steps.length).toBeGreaterThan(0);
        expect(VILLAGE_STEP).toBe(100);
        for (const s of steps) expect(s).toBeLessThanOrEqual(VILLAGE_STEP);
        const whole = villageGeo(v);
        expect(JSON.stringify([made.houses, made.shopFootprints, made.ways, made.shops])).toBe(JSON.stringify([whole.houses, whole.shopFootprints, whole.ways, whole.shops]));
        expect(JSON.stringify(villageGeo(v).ways)).toBe(JSON.stringify(whole.ways));
      });

      it("has a footprint of four corners for every building: the shops apart from the houses", () => {
        const g = villageGeo(v);
        expect(g.houses.length + g.shopFootprints.length).toBe(v.buildingCount);
        expect(g.shopFootprints.length).toBe((kinds(v)[1] as number) + (kinds(v)[2] as number) + (kinds(v)[3] as number));
        expect(g.houses.length).toBe(kinds(v)[0]);
        expect(POLY(v)).toBe(v.buildingCount);
        for (const p of [...g.houses, ...g.shopFootprints]) expect(p).toHaveLength(8);
      });
    });
  }

  it("gives a highway village its gravel lane, 6 m wide, a lane's class, 14 m inland of the highway along the whole length", () => {
    const g = villageGeo(parker);
    expect(g.ways.length).toBeGreaterThan(5);
    expect(g.ways[0]?.z0).toBeCloseTo(parker.zA, 6);
    expect(g.ways[g.ways.length - 1]?.z1).toBeCloseTo(parker.zB, 6);
    for (const s of g.ways) {
      expect(s.cls).toBe(ALLEY);
      expect(s.w).toBe(6);
      for (const [x, z] of [[s.x0, s.z0], [s.x1, s.z1]] as const) expect(Math.abs(x - (highwayCentreAt(parker, z) + 14))).toBeLessThan(1e-6);
    }
  });

  it("gives a valley village its side street from the road's edge, across the road and not along it, and no main street (the road is the coast layer's)", () => {
    expect(elk.street).toBe(true);
    const g = villageGeo(elk);
    expect(g.ways).toHaveLength(1);
    const s = g.ways[0]!;
    expect(s.cls).toBe(STREET);
    const mx = elk.streetGeo[1] as number;
    const mz = elk.streetGeo[2] as number;
    expect([s.x0, s.z0]).toEqual([mx, mz]);
    // At the road's edge, a bed's half width from its centre line, and out along the street's own axis.
    expect(Math.abs(mz - villageCentreAt(elk, mx))).toBeGreaterThan(ROAD_BED_HALF - 2);
    expect(Math.abs(mz - villageCentreAt(elk, mx))).toBeLessThan(ROAD_BED_HALF + 4);
    const len = Math.hypot(s.x1 - s.x0, s.z1 - s.z0);
    expect(len).toBeCloseTo(elk.streetGeo[7] as number, 6);
    const dot = ((s.x1 - s.x0) * (elk.streetGeo[5] as number) + (s.z1 - s.z0) * (elk.streetGeo[6] as number)) / len;
    expect(Math.abs(dot), "across the road").toBeLessThan(0.1);
    // Nothing of the layer runs along the road's centre line.
    for (const w of g.ways) for (const [x, z] of [[w.x1, w.z1], [(w.x0 + w.x1) / 2, (w.z0 + w.z1) / 2]] as const) expect(Math.abs(z - villageCentreAt(elk, x))).toBeGreaterThan(ROAD_BED_HALF);
  });
});

describe("the drawer's village layers", () => {
  const drawerFor = (): { d: MapDrawer; ctx: RecordingCtx } => {
    const ctx = new RecordingCtx();
    const d = new MapDrawer(ctx);
    d.onlyMade = true;
    return { d, ctx };
  };

  it("makes a village in a few steps of makeExtra (one a frame), draws nothing of it before, and keeps it while it is asked for", () => {
    const { d } = drawerFor();
    const s = scene(elk, 1, [elk]);
    d.draw(s);
    expect(d.pending).toBe(true);
    expect(d.villageLayers()).toEqual({ kept: 1, made: 0 });
    expect(d.shopPins).toHaveLength(0);
    // (The view's coast chunks are made in steps too: the village's are the few of them that make it.)
    let steps = 0;
    let at = 0;
    while (d.makeExtra()) {
      steps++;
      if (at === 0 && d.villageLayers().made === 1) at = steps;
      expect(steps).toBeLessThan(400);
    }
    expect(steps).toBeGreaterThan(0);
    expect(d.villageLayers().made).toBe(1);
    d.draw(s);
    expect(d.pending).toBe(false);
    expect(d.villageLayers()).toEqual({ kept: 1, made: 1 });
    expect(d.shopPins.map((p) => p.shop.kind).sort()).toEqual(["bar", "cafe", "store"]);
    // (A frame that asks for it again does not make it again.)
    expect(d.makeExtra()).toBe(false);
  });

  it("drops it as soon as a frame does not ask for it, and when the view is past the streets' scale, and makes the same one again", () => {
    const { d } = drawerFor();
    const draw = (s: Scene): void => {
      d.draw(s);
      while (d.makeExtra()) d.draw(s);
    };
    draw(scene(elk, 1, [elk]));
    const first = d.shopPins.map((p) => [p.shop.place, p.shop.x, p.shop.z]);
    expect(d.villageLayers().made).toBe(1);
    d.draw(scene(elk, 1, []));
    expect(d.villageLayers()).toEqual({ kept: 0, made: 0 });
    draw(scene(elk, 1, [elk]));
    expect(d.shopPins.map((p) => [p.shop.place, p.shop.x, p.shop.z])).toEqual(first);
    d.draw(scene(elk, 16, [elk]));
    expect(d.villageLayers().kept, "far: none").toBe(0);
    expect(d.shopPins).toHaveLength(0);
    d.draw(scene(elk, 8, [elk]));
    expect(d.villageLayers().kept, "8 m a pixel is still the streets' scale").toBe(1);
  });

  it("keeps at most MAX_VILLAGE_LAYERS villages", () => {
    const all: Village[] = [...census(SEED), ...[-6, -5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 6].map((w) => village(SEED, w))].filter((v): v is Village => v !== null);
    expect(all.length).toBeGreaterThan(MAX_VILLAGE_LAYERS);
    const { d } = drawerFor();
    const s = scene(elk, 1, all);
    d.draw(s);
    while (d.makeExtra()) d.draw(s);
    expect(d.villageLayers().kept).toBe(MAX_VILLAGE_LAYERS);
    expect(d.villageLayers().made).toBe(MAX_VILLAGE_LAYERS);
  });

  it("costs a frame at most OPS_PER_VILLAGE operations more than the same view without it", () => {
    const a = drawerFor();
    // Compare steady frames with terrain tiles ready in both views.
    const empty = scene(elk, 1, []);
    a.d.draw(empty);
    while (a.d.makeExtra()) a.d.draw(empty);
    a.ctx.reset();
    a.d.draw(empty);
    const base = a.ctx.ops;
    const b = drawerFor();
    const s = scene(elk, 1, [elk]);
    b.d.draw(s);
    while (b.d.makeExtra()) b.d.draw(s);
    b.ctx.reset();
    b.d.draw(s);
    expect(b.ctx.ops - base).toBeGreaterThan(0);
    expect(b.ctx.ops - base).toBeLessThanOrEqual(OPS_PER_VILLAGE);
  });

  it("draws the village the same wherever the player is and in both looks, a village's streets in the town's street classes", () => {
    const { d, ctx } = drawerFor();
    const s = scene(parker, 0.5, [parker], { e: 1 });
    d.draw(s);
    while (d.makeExtra()) d.draw(s);
    ctx.reset();
    d.draw(s);
    // The lane is stroked as an alley of the driving look, its casing first.
    const pal = paletteFor(1, 0, false);
    expect(ctx.rec.drawn.filter((x) => x.kind === "stroke" && x.colour === pal.street).length).toBeGreaterThan(0);
  });
});

describe("a shop's pin", () => {
  it("is at the door the room's `arriveOut` puts a player at, for every shop that has a room, and only those", () => {
    for (const v of [parker, elk]) {
      const shops = shopsOf(v);
      let withRooms = 0;
      for (let i = 0; i < v.buildingCount; i++) {
        const kind = v.buildings[i * BUILDING_STRIDE + B_KIND] as number;
        if (kind < 1 || kind > 3) continue;
        const place = 256 + (v.buildings[i * BUILDING_STRIDE + B_ID] as number);
        const room = villageRoomOf(SEED, place);
        const shop = shops.find((s) => s.place === place);
        if (room === undefined) {
          expect(shop, `building ${i} has no room and no pin`).toBeUndefined();
          continue;
        }
        withRooms++;
        expect(shop, `building ${i} has a room and a pin`).toBeDefined();
        const out = arriveOut(room);
        expect(Math.hypot((shop as { x: number }).x - out.x, (shop as { z: number }).z - out.z)).toBeLessThan(0.01);
      }
      expect(withRooms).toBe(shops.length);
      expect(shops.length).toBeGreaterThan(0);
    }
  });

  it("is drawn at the door's place on the screen in the town's colours for a bar and a cafe and a colour of its own for a store, with the shop's name", () => {
    const ctx = new RecordingCtx();
    const d = new MapDrawer(ctx);
    const s = scene(elk, 0.6, [elk], {}, 1000, 600);
    d.draw(s);
    ctx.reset();
    d.draw(s);
    const pal = paletteFor(0, 0, false);
    expect(d.shopPins).toHaveLength(3);
    for (const pin of d.shopPins) {
      const at = worldToScreen(s.view, pin.shop.x, pin.shop.z, { x: 0, y: 0 });
      expect([pin.x, pin.y]).toEqual([at.x, at.y]);
      const colour = pin.shop.kind === "store" ? pal.store : pin.shop.kind === "bar" ? pal.bar : pal.cafe;
      const fill = ctx.rec.drawn.find((f) => f.kind === "fill" && f.colour === colour && f.arcs.some((a) => Math.abs(a.x - at.x) < 1e-6));
      expect(fill, `${pin.shop.kind}'s pin is at its door`).toBeDefined();
    }
    for (const word of [MAP_STORE_NAME, MAP_CAFE_NAME, MAP_BAR_NAME]) expect(ctx.rec.texts).toContain(word);
    expect(pal.store).not.toBe(pal.bar);
    expect(pal.store).not.toBe(pal.cafe);
    expect(paletteFor(0, 1, false).store).not.toBe(pal.store);
  });
});

describe("choosing a village shop", () => {
  const store = shopsOf(elk).find((s) => s.kind === "store")!;

  it("is a place of the shop's room id: the goal is the door's point and the shop's name", () => {
    resetNav(SEED);
    chooseDestination("place", store.place);
    expect(nav.dest).toEqual({ kind: "place", id: store.place });
    expect(goalOf(data)).toEqual({ x: store.x, z: store.z, name: MAP_STORE_NAME });
    // A town place is as it was.
    chooseDestination("place", data.places[0]!.id);
    expect(goalOf(data)?.name).toBe(data.places[0]!.name);
  });

  it("is kept by the save as it keeps a destination: the same fields, read back as written", () => {
    resetNav(SEED);
    chooseDestination("place", store.place);
    const frame: SaveFrame = {
      tick: 0, hour: 12, car: newCar(SEED, 1), torch: false, watch: false, sport: false, map: { waypoints: [], dest: nav.dest, next: 1 },
      player: { pos: { x: 0, y: 80, z: 0 }, yaw: 0, pitch: 0, inside: { place: 0, phase: OUTSIDE, ticks: 0, spot: 0 }, ride: { phase: FOOT, seat: 0, car: 0 }, needs: newNeeds(), key: false },
    };
    const saved = saveOf(frame, { stamp: "s", levelId: "l", token: "t", seed: SEED }, 0);
    expect(Object.keys(saved.map).sort()).toEqual(["dest", "next", "waypoints"]);
    const back = parseSave(JSON.stringify(saved));
    expect(back).not.toBeNull();
    expect(back?.map.dest).toEqual({ kind: "place", id: store.place });
  });

  it("is chosen by a click on its pin on the large map, and the slim line says its name", () => {
    const store2 = store;
    const p = page(1440, 900, 2, false, {
      villagesNear: (_seed, x, z, reach, out) => {
        out.length = 0;
        if (x >= elk.xLo - reach && x <= elk.xHi + reach && z >= elk.zLo - reach && z <= elk.zHi + reach) out.push(elk);
        return out.length;
      },
    });
    const f = (over = {}) => p.frame({ x: store2.x, z: store2.z, driving: false, ...over });
    p.map.frame(f());
    p.tick(1);
    p.map.frame(f({ engaged: false }));
    resetNav(SEED);
    const L = phoneLayout(1440, 900);
    const ptr = (x: number, y: number): Record<string, unknown> => ({ clientX: x, clientY: y, pointerId: 1, stopPropagation() {} });
    p.canvas().dispatch("wheel", { ...ptr(L.screenW / 2, L.screenH / 2), deltaY: -Math.log(6) / 0.0015, deltaMode: 0, preventDefault: () => undefined } as never);
    for (let i = 0; i < 12; i++) {
      p.tick(0.1);
      p.map.frame(f({ engaged: false }));
    }
    const view = largeView({ look: 0, lookGoal: 0, night: 0, nightGoal: 0, lcx: store2.x, lcz: store2.z, lmpp: 420 / 220 / 6 }, L.screenW, L.screenH);
    const at = worldToScreen(view, store2.x, store2.z, { x: 0, y: 0 });
    const c = p.canvas();
    c.dispatch("pointerdown", ptr(at.x, at.y - 8) as never);
    c.dispatch("pointerup", ptr(at.x, at.y - 8) as never);
    expect(nav.dest).toEqual({ kind: "place", id: store2.place });
    expect(nav.waypoints).toHaveLength(0);
  });
});

describe("shop pins that meet", () => {
  const NAMES = [MAP_STORE_NAME, MAP_CAFE_NAME, MAP_BAR_NAME];
  const meets = (a: { x0: number; y0: number; x1: number; y1: number }, b: { x0: number; y0: number; x1: number; y1: number }): boolean => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;
  for (const [name, v] of [["PARKER MEADOWS", parker], ["ELKHORN FORD", elk]] as const) {
    for (const mpp of [1, 2, 4]) {
      it(`${name} at ${mpp} m a pixel: the names of pins whose boxes meet are dropped but the destination's, and no name is drawn over another pin`, () => {
        for (const chosen of [null, shopsOf(v)[0]!.place]) {
          const ctx = new RecordingCtx();
          const d = new MapDrawer(ctx);
          const s = scene(v, mpp, [v], { destination: chosen === null ? null : { kind: "place", id: chosen } }, 1000, 800);
          d.draw(s);
          ctx.reset();
          d.draw(s);
          const boxes = d.shopPins.map((p) => ({ place: p.shop.place, name: p.shop.name, drawn: p.drawn, x0: p.x - 12 * (p.shop.place === chosen ? 1 : 1), x1: p.x + 12, y0: p.y - 30, y1: p.y + 6 }));
          const crowded = boxes.filter((b, i) => boxes.some((o, j) => j !== i && meets(o, b)));
          for (const b of crowded) if (b.place !== chosen) expect(ctx.rec.texts, `${b.name} of a crowded pin`).not.toContain(b.name);
          const words = ctx.rec.words.filter((w) => NAMES.includes(w.s));
          for (const w of words) {
            const box = { x0: w.x, x1: w.x + w.s.length * w.o.size * 0.55, y0: w.y - w.o.size / 2, y1: w.y + w.o.size / 2 };
            const own = boxes.find((b) => b.name === w.s);
            // (A pin merged into its village's one pin is not drawn, and there is nothing of it to be drawn over.)
            for (const b of boxes) if (b !== own && b.drawn) expect(meets(box, b), `${w.s} over ${b.name}'s pin`).toBe(false);
          }
          if (mpp === 4) expect(crowded.length, "the pins meet at 4 m a pixel").toBeGreaterThan(1);
        }
      });
    }
  }
});
