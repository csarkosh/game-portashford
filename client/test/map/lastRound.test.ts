/**
 * The last round of the map's fixes, with the real records of seed 20261121 (PARKER MEADOWS, a highway village in window -1; ELKHORN FORD, valley 1):
 * every graph search the map makes runs in slices under the frame's budget, one search a frame; a village's name stands clear of its pins and buildings and
 * its pins that would meet are one pin; the phone's village rows are always whole; a flag at a village is called by its name; the route band is thin at wide
 * scales; the corner map draws a village's buildings; a village shop's pin is chosen by a click on the large map.
 */
import "../../src/terrain.js";
import { StandInElement, installStandInDom } from "@csarkosh/engine/testing/standInDom";
import { afterEach, describe, expect, it } from "vitest";
import { roadCenterX } from "@csarkosh/engine/sim/olympic";
import { adoptNearest, forgetWarmed, warmedNear } from "../../src/game/town/villageWarm.js";
import type { Village } from "../../src/sim/villages/record.js";
import { UNITS_MAX } from "../../src/game/map/mapBudget.js";
import { mapDataFor } from "../../src/game/map/mapData.js";
import { MapDrawer, OVERVIEW_MPP, routeBand, type Scene } from "../../src/game/map/mapDraw.js";
import { VILLAGE_FLAG_NEAR, chooseDestination, goalOf, nav, placeWaypoint, resetNav } from "../../src/game/map/mapNav.js";
import { HERE_FRESH, PLANNED, planWorldRoute, planWorldRouteJob, roadTablesFor, type RoadWorld } from "../../src/game/map/mapRoads.js";
import { POPS_A_SLICE, ROUTE_STATS, graphFor, routeLengths, routeLengthsJob } from "../../src/game/map/mapRoute.js";
import { paletteFor } from "../../src/game/map/mapStyle.js";
import { worldToScreen } from "../../src/game/map/mapView.js";
import { villageGeo } from "../../src/game/map/mapVillageGeo.js";
import { PHONE_CSS, createPhone } from "../../src/game/map/phoneScreen.js";
import { phoneLayout } from "../../src/game/map/phoneShape.js";
import { rowOf } from "../../src/game/map/villageRow.js";
import { MAP_WAYPOINT } from "../../src/game/words.js";
import { tr } from "../../src/i18n/tr.js";
import { census } from "../villages/census.js";
import { village } from "../villages/highwayCensus.js";
import { RecordingCtx } from "./fakes.js";
import { SEED, page } from "./pageFake.js";

const data = mapDataFor(SEED);
const graph = graphFor(data);
const elk = census(SEED)[7] as Village;
const parker = village(SEED, -1) as Village;
const CASES = [["PARKER MEADOWS", parker], ["ELKHORN FORD", elk]] as const;

afterEach(() => resetNav());

describe("every graph search is in slices, and one a frame", () => {
  it("settles at most a slice's nodes at a time (64), and a unit budget's worth a frame", () => {
    expect(POPS_A_SLICE).toBe(64);
    const world: RoadWorld = { data, graph, villages: [] };
    const south = data.z0 - 1100;
    const from = [roadCenterX(SEED, south), south] as const;
    const place = data.places[0] as { x: number; z: number };
    for (const profile of ["drive", "foot"] as const) {
      const job = planWorldRouteJob(world, profile, from[0], from[1], place.x, place.z);
      let slices = 0;
      let route = null;
      for (;;) {
        const before = ROUTE_STATS.pops;
        const r = job.next();
        expect(ROUTE_STATS.pops - before, "a slice").toBeLessThanOrEqual(POPS_A_SLICE);
        slices++;
        if (r.done === true) {
          route = r.value;
          break;
        }
        expect(slices).toBeLessThan(20000);
      }
      expect(slices, "in more than one slice").toBeGreaterThan(2);
      expect(Math.abs(route.length - planWorldRoute(world, profile, from[0], from[1], place.x, place.z).length)).toBeLessThan(1e-6);
    }
  });

  it("makes a table's distances from the town's port in slices, and says nothing until they are made", () => {
    const fresh = mapDataFor(SEED + 1);
    const g = graphFor(fresh);
    const tables = roadTablesFor(fresh);
    const south = fresh.z0 - 1100;
    const x = roadCenterX(SEED + 1, south);
    tables.need(south);
    let got: number[] | null = null;
    let worst = 0;
    for (let i = 0; i < 20000 && got === null; i++) {
      const before = ROUTE_STATS.pops;
      tables.step();
      worst = Math.max(worst, ROUTE_STATS.pops - before);
      got = tables.places(g, "drive", x, south);
    }
    expect(got).not.toBeNull();
    expect(worst).toBeLessThanOrEqual(POPS_A_SLICE);
    expect(tables.pending).toBe(0);
    // The town's own distances from a point are searched in slices too, and agree with the whole search.
    const here = data.places[1] as { x: number; z: number };
    const tw = roadTablesFor(data);
    let lens: number[] | null = null;
    for (let i = 0; i < 20000 && lens === null; i++) {
      tw.step();
      lens = tw.places(graph, "foot", here.x, here.z);
    }
    expect(lens).toEqual(routeLengths(graph, "foot", here.x, here.z, data.places));
    expect(HERE_FRESH).toBeLessThan(60);
    // A job of the lengths gives what the whole one does.
    const job = routeLengthsJob(graph, "drive", here.x, here.z, data.places);
    let r = job.next();
    while (r.done !== true) r = job.next();
    expect(r.value).toEqual(routeLengths(graph, "drive", here.x, here.z, data.places));
  });

  it("hand-over: the map first shown with a destination asked and the car 1.1 km south of the town: no frame settles more than a unit budget's slices or runs two searches, in 600 frames", () => {
    resetNav(SEED);
    chooseDestination("place", (data.places[0] as { id: number }).id);
    const p = page(1440, 900, 2, false);
    const z = data.z0 - 1100;
    const f = p.frame({ x: roadCenterX(SEED, z), z, driving: true });
    const routes = PLANNED.routes;
    let worstPops = 0;
    let most = 0;
    let searched = 0;
    for (let i = 0; i < 600; i++) {
      p.tick(0.1);
      const pops = ROUTE_STATS.pops;
      const searches = ROUTE_STATS.searches;
      p.map.frame(f);
      worstPops = Math.max(worstPops, ROUTE_STATS.pops - pops);
      most = Math.max(most, ROUTE_STATS.searches - searches);
      searched += ROUTE_STATS.searches - searches;
    }
    expect(worstPops).toBeLessThanOrEqual(UNITS_MAX * POPS_A_SLICE);
    expect(most, "searches begun in one frame").toBeLessThanOrEqual(1);
    expect(searched, "the searches were made").toBeGreaterThan(0);
    expect(PLANNED.routes - routes, "one route, planned in slices").toBeLessThanOrEqual(1);
    expect(p.logs).toHaveLength(0);
    expect(p.map.info().broken).toBe(false);
  }, 120_000);
});

describe("a village's name and its pins", () => {
  const scene = (v: Village, mpp: number, o: Partial<Scene> = {}, w = 390, h = 810): Scene => {
    const x = (v.xLo + v.xHi) / 2;
    const z = (v.zLo + v.zHi) / 2;
    const view = { w, h, cx: x, cz: z, mpp, turn: 0, cos: 1, sin: 0, markX: w / 2, markY: h / 2 };
    return { data, view, e: 0, night: 0, dpr: 2, large: true, soft: false, player: { x, z, heading: 0, driving: false }, route: null, waypoints: [], destination: null, slim: null, villages: [rowOf(v)], nearVillages: [v], ...o };
  };
  const meets = (a: { x0: number; y0: number; x1: number; y1: number }, b: { x0: number; y0: number; x1: number; y1: number }): boolean => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;

  for (const [name, v] of CASES) {
    for (const mpp of [0.5, 1, 2, 3, 4, 8]) {
      it(`${name} at ${mpp} m a pixel: the name is clear of the pins and the buildings (or dropped), and no two pins drawn meet`, () => {
        const ctx = new RecordingCtx();
        const d = new MapDrawer(ctx);
        const s = scene(v, mpp);
        d.draw(s);
        ctx.reset();
        d.draw(s);
        const drawn = d.shopPins.filter((pin) => pin.drawn);
        const boxes = drawn.map((pin) => ({ x0: pin.x - 12, x1: pin.x + 12, y0: pin.y - 30, y1: pin.y + 6 }));
        for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) expect(meets(boxes[i]!, boxes[j]!), `pins ${i} and ${j}`).toBe(false);
        const geo = villageGeo(v);
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        for (const poly of [...geo.houses, ...geo.shopFootprints]) {
          for (let i = 0; i < poly.length; i += 2) {
            const q = worldToScreen(s.view, poly[i]!, poly[i + 1]!, { x: 0, y: 0 });
            x0 = Math.min(x0, q.x);
            x1 = Math.max(x1, q.x);
            y0 = Math.min(y0, q.y);
            y1 = Math.max(y1, q.y);
          }
        }
        const word = ctx.rec.words.find((w) => w.s === v.name.toUpperCase());
        if (word !== undefined) {
          const tw = word.s.length * word.o.size * 0.55;
          const b = { x0: word.x - tw / 2, x1: word.x + tw / 2, y0: word.y - word.o.size / 2, y1: word.y + word.o.size / 2 };
          for (const pb of boxes) expect(meets(b, pb), "the name over a pin").toBe(false);
          expect(meets(b, { x0, y0, x1, y1 }), "the name over the buildings").toBe(false);
        }
        if (mpp <= 2) expect(word, "named where there is room").toBeDefined();
      });
    }

    it(`${name}: pins that meet are one pin of the village at its centre, the destination's is drawn itself, and at 2 m a pixel or nearer they are fanned apart`, () => {
      const ctx = new RecordingCtx();
      const d = new MapDrawer(ctx);
      d.draw(scene(v, 4));
      const near = d.shopPins.filter((pin) => pin.drawn).length;
      expect(near, "some of the three are merged at 4 m a pixel").toBeLessThan(3);
      const pal = paletteFor(0, 0, false);
      ctx.reset();
      d.draw(scene(v, 4));
      const row = rowOf(v);
      const at = worldToScreen(scene(v, 4).view, row.x, row.z, { x: 0, y: 0 });
      expect(ctx.rec.drawn.some((f) => f.kind === "fill" && f.colour === pal.text && f.arcs.some((a) => Math.abs(a.x - at.x) < 1e-6 && Math.abs(a.r - 4.8) < 1e-9)), "the village's one pin").toBe(true);
      // The destination's pin is always itself.
      const shop = d.shopPins[0]!.shop;
      d.draw(scene(v, 4, { destination: { kind: "place", id: shop.place } }));
      expect(d.shopPins.find((pin) => pin.shop.place === shop.place)!.drawn).toBe(true);
      // Far enough in, every pin is its own: 0.5 m a pixel for both villages (their pins first meet at 0.8 m a pixel for PARKER MEADOWS and at 1 for ELKHORN FORD, probed).
      d.draw(scene(v, 0.5));
      expect(d.shopPins.filter((pin) => pin.drawn)).toHaveLength(3);
      // Where they would meet (0.8 m a pixel for PARKER MEADOWS and 1 for ELKHORN FORD) they are fanned apart, all three drawn: at 2 m a pixel or nearer there is no one pin.
      d.draw(scene(v, v === parker ? 0.8 : 1));
      expect(d.shopPins.filter((pin) => pin.drawn)).toHaveLength(3);
      expect(d.shopPins.some((pin) => pin.fanned), "fanned apart").toBe(true);
    });
  }

  it("the town's merged marker's words are left off where they would lie over a village's pin", () => {
    const ctx = new RecordingCtx();
    const d = new MapDrawer(ctx);
    // A view of Parker Meadows whose edge is where the town's marker stands: 4.4 km north of the town is far outside, so the marker's words stand on the border.
    const s = scene(parker, 2);
    d.draw(s);
    ctx.reset();
    d.draw(s);
    const drawn = d.shopPins.filter((pin) => pin.drawn);
    for (const w of ctx.rec.words) {
      if (!/ \d/.test(w.s)) continue;
      const tw = w.s.length * w.o.size * 0.55;
      for (const pin of drawn) expect(meets({ x0: w.x - tw / 2, x1: w.x + tw / 2, y0: w.y - w.o.size / 2, y1: w.y + w.o.size / 2 }, { x0: pin.x - 12, x1: pin.x + 12, y0: pin.y - 30, y1: pin.y + 6 }), w.s).toBe(false);
    }
  });
});

describe("the phone's village rows", () => {
  const places = [1, 2, 3, 4, 5].map((id) => ({ id, name: `P${id}`, kind: "bar" as const }));
  it("are on only for known villages, each with its name and distance, whatever the room and the order of the calls", () => {
    const doc = installStandInDom();
    const phone = createPhone(doc as unknown as Document, places, { zoomIn: () => undefined, zoomOut: () => undefined, centre: () => undefined, clear: () => undefined, pick: () => undefined, pickVillage: () => undefined }, (fn) => fn);
    const root = phone.root as unknown as StandInElement;
    const rows = (): StandInElement[] => root.querySelectorAll("button").filter((b) => b.classList.contains("village"));
    const list = [{ name: "PARKER MEADOWS", distance: "240 m" }, { name: "COOPER VALLEY", distance: "8.7 km" }];
    const check = (label: string): void => {
      const on = rows().filter((r) => r.classList.contains("on"));
      expect(on.length, label).toBeLessThanOrEqual(list.length);
      for (const r of on) {
        expect(r.querySelector("span.name")?.textContent, label).not.toBe("");
        expect(r.querySelector("span.dist")?.textContent, label).not.toBe("");
      }
      for (const r of rows().filter((q) => !q.classList.contains("on"))) expect(r.querySelector("span.name")?.textContent, label).toBe("");
    };
    phone.setVillages(list);
    for (const [w, h] of [[1440, 900], [1440, 500], [1440, 1200], [390, 844], [1440, 900]] as const) {
      phone.place(phoneLayout(w, h));
      check(`${w}x${h}`);
      phone.setVillages(list);
      check(`${w}x${h} after`);
      expect(rows().filter((r) => r.classList.contains("on"))).toHaveLength(Math.min(list.length, phone.villageRoom()));
    }
    phone.setVillages([]);
    expect(rows().filter((r) => r.classList.contains("on"))).toHaveLength(0);
    expect(PHONE_CSS).toContain(".row.village.on");
  });
});

describe("a flag at a village", () => {
  it("is called by the village's name, worked out from its place and the index's rows, and nothing is stored but the flag", () => {
    resetNav(SEED);
    const row = rowOf(parker);
    const w = placeWaypoint(row.x, row.z);
    expect(Object.keys(w).sort()).toEqual(["id", "x", "z"]);
    const at = (x: number, z: number): string | null => (Math.hypot(x - row.x, z - row.z) <= VILLAGE_FLAG_NEAR ? row.name : null);
    expect(goalOf(data, at)?.name).toBe(row.name);
    expect(goalOf(data)?.name).toBe(tr(MAP_WAYPOINT));
    expect(nav.dest).toEqual({ kind: "waypoint", id: w.id });
    resetNav(SEED);
    placeWaypoint(row.x + VILLAGE_FLAG_NEAR + 5, row.z);
    expect(goalOf(data, at)?.name).toBe(tr(MAP_WAYPOINT));
  });
});

describe("the route band", () => {
  it("is the same up to the overview's scale, at most 4 px beyond it and 3 px from 64 m a pixel, the fill thinner than its casing", () => {
    expect(routeBand(OVERVIEW_MPP)).toEqual([10, 6.5]);
    for (const mpp of [8.1, 16, 32, 63]) expect(routeBand(mpp)[0], `${mpp}`).toBeLessThanOrEqual(4);
    for (const mpp of [64, 100, 128]) expect(routeBand(mpp)[0], `${mpp}`).toBeLessThanOrEqual(3);
    for (const mpp of [8.1, 32, 128]) expect(routeBand(mpp)[1]).toBeLessThan(routeBand(mpp)[0]);
  });
});

describe("the corner map near a village", () => {
  for (const [name, v] of CASES) {
    it(`${name}: at the driving scale (1.8 m a pixel) the buildings are filled and edged, and the three pins are laid out`, () => {
      const ctx = new RecordingCtx();
      const d = new MapDrawer(ctx);
      const x = (v.xLo + v.xHi) / 2;
      const z = (v.zLo + v.zHi) / 2;
      const view = { w: 220, h: 220, cx: x, cz: z, mpp: 1.8, turn: 0, cos: 1, sin: 0, markX: 110, markY: 150 };
      const s: Scene = { data, view, e: 1, night: 0, dpr: 2, large: false, soft: true, player: { x, z, heading: 0, driving: true }, route: null, waypoints: [], destination: null, slim: null, villages: [rowOf(v)], nearVillages: [v] };
      d.draw(s);
      ctx.reset();
      d.draw(s);
      const pal = paletteFor(1, 0, true);
      expect(d.villageLayers()).toEqual({ kept: 1, made: 1 });
      const houses = ctx.rec.drawn.filter((f) => f.kind === "fill" && f.colour === pal.building && f.pts.length >= 8);
      expect(houses.length, "buildings filled").toBeGreaterThan(0);
      const last = houses[houses.length - 1]!;
      expect(ctx.rec.drawn.some((f) => f.kind === "stroke" && f.pts.length === last.pts.length && f.pts.every((c, i) => c === last.pts[i])), "buildings edged").toBe(true);
      expect(d.shopPins).toHaveLength(3);
    });
  }
});

describe("choosing a village shop's pin on the large map", () => {
  it("PARKER MEADOWS: a click on the store's pin, with the map open in a pause and zoomed in, makes it the destination, and a click is taken by the map and not the game", () => {
    forgetWarmed();
    const x = -225, z = -4356;
    expect(adoptNearest(SEED, x, z)).toBe(true);
    const p = page(1440, 900, 2, false, { villagesNear: (seed, ax, az, reach, out) => warmedNear(seed, ax, az, reach, out) });
    resetNav(SEED);
    const f = (): ReturnType<typeof p.frame> => p.frame({ x, z, driving: true, engaged: false });
    p.settle({ x, z, driving: true });
    p.tick(1);
    p.map.frame(f());
    for (let i = 0; i < 60; i++) {
      p.tick(0.1);
      p.map.frame(f());
    }
    expect(p.map.info().paused).toBe(true);
    const L = phoneLayout(1440, 900);
    const ptr = (px: number, py: number) => ({ clientX: px, clientY: py, pointerId: 1, stopPropagation() {} }) as never;
    // Zoomed in about the middle, where the village is, so that its pins stand apart.
    p.canvas().dispatch("wheel", { ...(ptr(L.screenW / 2, L.screenH / 2) as object), deltaY: -Math.log(8) / 0.0015, deltaMode: 0, preventDefault: () => undefined } as never);
    for (let i = 0; i < 30; i++) {
      p.tick(0.1);
      p.map.frame(f());
    }
    const pal = paletteFor(0, 0, false);
    const heads = p.ctx.rec.drawn.filter((d) => d.kind === "fill" && d.colour === pal.store && d.arcs.length > 0);
    expect(heads.length, "the store's pin is drawn").toBeGreaterThan(0);
    const head = heads[heads.length - 1]!.arcs[0]!;
    p.canvas().dispatch("pointerdown", ptr(head.x, head.y));
    p.canvas().dispatch("pointerup", ptr(head.x, head.y));
    expect(nav.dest?.kind).toBe("place");
    expect(nav.dest?.id).toBeGreaterThanOrEqual(256);
    expect(nav.waypoints).toHaveLength(0);
  }, 60_000);
});
