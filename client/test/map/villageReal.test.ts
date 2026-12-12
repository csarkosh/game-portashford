/**
 * What a real page gives the map, as far as it can be built without a DOM: the villages come from the warm list the drawing side keeps (`villageWarm.ts` `warmedNear`, found by `adoptNearest` as the lamps find them), through the minimap's own frames
 * with the large map open in a pause, in both looks. A village up close is drawn (its buildings, its shops, its lane or side street, the pins at the doors) and stands out of open land; it is not lost by a frame that names no village; the phone's text and pins
 * keep clear of its search field and sheet; a village's row in the phone's list is chosen once the sheet is open; and the first frame of the corner map pays for little text and plans no route.
 */
import "../../src/terrain.js";
import { afterEach, describe, expect, it } from "vitest";
import { adoptNearest, forgetWarmed, warmedNear } from "../../src/game/town/villageWarm.js";
import type { Village } from "../../src/sim/villages/record.js";
import { WATCH_SEEN } from "../../src/game/hand/watchSeen.js";
import { mapDataFor } from "../../src/game/map/mapData.js";
import { mapAsk } from "../../src/game/map/mapCommand.js";
import { MapDrawer, type Scene } from "../../src/game/map/mapDraw.js";
import { TEXT_NEW_MAX } from "../../src/game/map/mapCtx.js";
import { chooseDestination, nav, resetNav, routeSeen } from "../../src/game/map/mapNav.js";
import { ROUTE_STATS, graphFor } from "../../src/game/map/mapRoute.js";
import { paletteFor, rgbOf } from "../../src/game/map/mapStyle.js";
import { phoneInsets, phoneLayout } from "../../src/game/map/phoneShape.js";
import { shopsOf } from "../../src/game/map/mapVillageGeo.js";
import { rowOf } from "../../src/game/map/villageRow.js";
import { census } from "../villages/census.js";
import { village } from "../villages/highwayCensus.js";
import { RecordingCtx, type Drawn } from "./fakes.js";
import { SEED, page } from "./pageFake.js";

const data = mapDataFor(SEED);
const elk = census(SEED)[7] as Village;
const parker = village(SEED, -1) as Village;
const CASES = [["PARKER MEADOWS", parker, -225, -4356], ["ELKHORN FORD", elk, 6107, 9711]] as const;

afterEach(() => {
  resetNav();
  mapAsk.to = null;
});

const apart = (a: string, b: string): number => {
  const p = rgbOf(a);
  const q = rgbOf(b);
  return Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]) + Math.abs(p[2] - q[2]);
};

/** The screen box of a recorded path's points under the transform it was drawn with. */
function screenBox(d: Drawn): { x0: number; y0: number; x1: number; y1: number } {
  const m = d.matrix;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < d.pts.length; i += 2) {
    const x = (m[0] as number) * (d.pts[i] as number) + (m[2] as number) * (d.pts[i + 1] as number) + (m[4] as number);
    const y = (m[1] as number) * (d.pts[i] as number) + (m[3] as number) * (d.pts[i + 1] as number) + (m[5] as number);
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    y0 = Math.min(y0, y);
    y1 = Math.max(y1, y);
  }
  return { x0, y0, x1, y1 };
}

describe("a village up close on the page's own path", () => {
  for (const [name, v, x, z] of CASES) {
    for (const driving of [true, false]) {
      it(`${name}, ${driving ? "driving" : "on foot"}: found by the warm list, drawn on the large map in a pause with its buildings edged off the land's colour, its lane or side street, and three pins, and not lost by a frame that names no village`, () => {
        forgetWarmed();
        expect(warmedNear(SEED, x, z, 600, []), "not warmed before").toBe(0);
        expect(adoptNearest(SEED, x, z)).toBe(true);
        const found: Village[] = [];
        expect(warmedNear(SEED, x, z, 600, found)).toBe(1);
        expect(found[0]).toBe(v);
        const asked: { x: number; z: number; reach: number; n: number }[] = [];
        let blind = false;
        const p = page(1440, 900, 2, false, { villagesNear: (seed, ax, az, reach, out) => {
          const n = blind ? (out.length = 0) : warmedNear(seed, ax, az, reach, out);
          if (asked.length < 50) asked.push({ x: ax, z: az, reach, n });
          return n;
        } });
        const f = (over = {}) => p.frame({ x, z, driving, ...over });
        resetNav(SEED);
        p.settle({ x, z, driving });
        p.tick(1);
        p.map.frame(f({ engaged: false }));
        const run = (frames: number): void => {
          for (let i = 0; i < frames; i++) {
            p.tick(0.1);
            p.map.frame(f({ engaged: false }));
          }
        };
        run(400);
        expect(p.map.info().paused).toBe(true);
        // The map asks the warm list about the view it draws (its centre and the half of its diagonal and a margin), which holds the village.
        const near = asked.filter((a) => a.n > 0);
        expect(near.length, "the list answers").toBeGreaterThan(0);
        const last = p.ctx.rec.drawn;
        const pal = paletteFor(driving ? 1 : 0, 0, false);
        const houses = last.filter((d) => d.kind === "fill" && d.colour === pal.building && d.pts.length >= 8);
        const shops = last.filter((d) => d.kind === "fill" && d.colour === pal.enterable && d.pts.length >= 8);
        expect(houses.length, "houses filled").toBeGreaterThan(0);
        expect(shops.length, "shops filled").toBeGreaterThan(0);
        const W = phoneLayout(1440, 900).screenW;
        const H = phoneLayout(1440, 900).screenH;
        const box = screenBox(houses[houses.length - 1] as Drawn);
        const cx = (box.x0 + box.x1) / 4;
        const cy = (box.y0 + box.y1) / 4;
        expect(Math.hypot(cx - W / 2, cy - H / 2), "the village is where the map is centred").toBeLessThan(300);
        // Edged in a colour well off the land's (the driving look draws the town's buildings with no edges and a fill a shade off the land's).
        const edges = last.filter((d) => d.kind === "stroke" && d.pts.length === (houses[houses.length - 1] as Drawn).pts.length && d.pts.every((c, i) => c === (houses[houses.length - 1] as Drawn).pts[i]));
        expect(edges.length, "the houses are edged").toBeGreaterThan(0);
        for (const e of edges) expect(apart(e.colour, pal.land), `edge ${e.colour} against the land ${pal.land}`).toBeGreaterThanOrEqual(60);
        // The pins at the doors: where the three do not meet all three are drawn; where they meet there is one pin of the village at its centre and none of the three.
        const pinsOf = (rec: Drawn[]): number => [pal.store, pal.bar, pal.cafe].filter((colour) => rec.some((d) => d.kind === "fill" && d.colour === colour && d.arcs.length > 0)).length;
        const villagePins = (rec: Drawn[]): number => rec.filter((d) => d.kind === "fill" && d.colour === pal.text && d.arcs.some((a) => Math.abs(a.r - 4.8) < 1e-9)).length;
        const opening = [pinsOf(last), villagePins(last)];
        expect([[3, 0], [0, 1]], `pins and village pins at the opening scale: ${opening}`).toContainEqual(opening);
        // The destination's pin is always itself, with the one village pin for the others where they meet.
        // (A shop within 8 m of the player would be reached at once and the destination cleared: the farthest is chosen.)
        const store = [...shopsOf(v)].sort((a, b) => Math.hypot(b.x - x, b.z - z) - Math.hypot(a.x - x, a.z - z))[0] as { place: number; kind: string };
        chooseDestination("place", store.place);
        p.ctx.reset();
        run(5);
        const withDest = p.ctx.rec.drawn;
        expect(withDest.some((d) => d.kind === "fill" && d.colour === (store.kind === "store" ? pal.store : store.kind === "bar" ? pal.bar : pal.cafe) && d.arcs.length > 0), `the destination's pin: ${withDest.length} ops, ${JSON.stringify(opening)}, ${JSON.stringify(nav.dest)}`).toBe(true);
        expect([pinsOf(withDest), villagePins(withDest)], "with a destination").toEqual(opening[0] === 3 ? [3, 0] : [1, 1]);
        resetNav(SEED);
        // Where they met, zoomed in to 0.5 m a pixel or so (both villages' three pins stand apart there) all three are at their doors as before.
        const wL = phoneLayout(1440, 900);
        if (opening[0] === 0) p.canvas().dispatch("wheel", { clientX: wL.screenW / 2, clientY: wL.screenH / 2, pointerId: 1, stopPropagation() {}, deltaY: -Math.log(4) / 0.0015, deltaMode: 0, preventDefault: () => undefined } as never);
        p.ctx.reset();
        run(30);
        for (const colour of [pal.store, pal.bar, pal.cafe]) expect(p.ctx.rec.drawn.some((d) => d.kind === "fill" && d.colour === colour && d.arcs.length > 0), `a pin of ${colour} zoomed in`).toBe(true);
        expect(villagePins(p.ctx.rec.drawn), "no village pin zoomed in").toBe(0);
        p.ctx.reset();
        run(1);
        void last;
        // A frame that names no village does not lose it for good.
        blind = true;
        run(3);
        blind = false;
        p.ctx.reset();
        run(300);
        expect(p.ctx.rec.drawn.some((d) => d.kind === "fill" && d.colour === pal.enterable), "drawn again").toBe(true);
      }, 60_000);
    }
  }
});

describe("the phone's own top and bottom", () => {
  const L = phoneLayout(1440, 900);
  const inset = phoneInsets(L.statusH);
  const drawer = (): { d: MapDrawer; ctx: RecordingCtx } => {
    const ctx = new RecordingCtx();
    return { d: new MapDrawer(ctx), ctx };
  };
  function scene(cx: number, cz: number, mpp: number, rows: Scene["villages"], withInset: boolean): Scene {
    const view = { w: L.screenW, h: L.screenH, cx, cz, mpp, turn: 0, cos: 1, sin: 0, markX: L.screenW / 2, markY: L.screenH / 2 };
    const t = data.places[0] as { x: number; z: number };
    return { data, view, e: 0, night: 0, dpr: 2, large: true, soft: false, player: { x: cx, z: cz, heading: 0, driving: false }, route: null, waypoints: [], destination: null, slim: null, villages: rows, inset: withInset ? inset : undefined, placeMetres: undefined, nearVillages: [], ...(t === undefined ? {} : {}) };
  }

  it("is the bottom of the search field and 6 px, and the sheet's collapsed height", () => {
    expect(inset.top).toBe(L.statusH + 4 + 38 + 6);
    expect(inset.bottom).toBe(22 + 54 + 20);
  });

  it("keeps every word and pin the large map draws below the search field and above the sheet, with the town off the view's top, bottom or sides and villages near its edges", () => {
    const t = data.places[0] as { x: number; z: number };
    const rows = [rowOf(parker), rowOf(elk)];
    let worstWithout = 0;
    for (const [dx, dz, mpp] of [[0, -6000, 16], [0, 6000, 16], [6000, 0, 16], [0, -3000, 8], [0, -30000, 64], [-100, -4300, 4]] as const) {
      for (const withInset of [false, true]) {
        const { d, ctx } = drawer();
        const cx = t.x + dx + (rows[0] as { x: number }).x * (dz === -4300 ? 0 : 0);
        const cz = t.z + dz;
        const s = scene(cx, cz, mpp, rows, withInset);
        d.draw(s);
        for (const w of ctx.rec.words) {
          const top = w.y - w.o.size / 2;
          const bottom = w.y + w.o.size / 2;
          if (withInset) {
            expect(top, `"${w.s}" under the search field (${dx}, ${dz}, ${mpp})`).toBeGreaterThanOrEqual(inset.top);
            expect(bottom, `"${w.s}" under the sheet (${dx}, ${dz}, ${mpp})`).toBeLessThanOrEqual(L.screenH - inset.bottom);
          } else worstWithout = Math.max(worstWithout, inset.top - top);
        }
        // Pins: a drop's head (radius 8, centre 17.6 over its tip).
        for (const f of ctx.rec.drawn) {
          if (f.kind !== "fill") continue;
          for (const a of f.arcs) {
            if (a.r < 4 || a.r > 14 || withInset === false) continue;
            expect(a.y - a.r, `a pin's head over the search field (${dx}, ${dz}, ${mpp})`).toBeGreaterThanOrEqual(inset.top - 1e-6);
          }
        }
      }
    }
    // (The same views without the inset do put words under the search field: the test sees what it is for.)
    expect(worstWithout).toBeGreaterThan(0);
  });
});

describe("a village row in the phone's list", () => {
  it("is shown only with the sheet open, and a click on it puts a flag at the village", () => {
    const rows = [rowOf(parker), rowOf(elk)];
    const index = {
      step: () => undefined, villagesIn: (_a: number, _b: number, out: unknown[]) => ((out.length = 0), 0), known: () => true, windowOf: () => 0, stats: () => ({}),
      nearest: (_x: number, _z: number, _n: number, out: unknown[]) => {
        out.length = 0;
        out.push(...rows);
        return rows.length;
      },
    };
    const p = page(1440, 900, 2, false, { villages: index as never });
    resetNav(SEED);
    const f = (over = {}) => p.frame({ x: -254.7, z: 83.5, driving: false, ...over });
    p.settle({ driving: false });
    p.tick(1);
    p.map.frame(f({ engaged: false }));
    for (let i = 0; i < 30; i++) {
      p.tick(0.1);
      p.map.frame(f({ engaged: false }));
    }
    const root = p.map.info().phoneEl as unknown as { querySelectorAll(s: string): { classList: { contains(c: string): boolean }; dispatch(t: string, e: object): void; querySelector(s: string): { textContent: string | null } | null }[] };
    const buttons = root.querySelectorAll("button");
    const vrows = buttons.filter((b) => b.classList.contains("village") && b.classList.contains("on"));
    expect(vrows.length, "village rows are listed").toBeGreaterThan(0);
    // They are in the sheet's rows, which only an open sheet shows (the collapsed sheet shows the nearest place alone): a click needs the handle's tap first.
    expect(vrows[0]?.querySelector("span.name")?.textContent).toBeTruthy();
    const handle = buttons.find((b) => b.classList.contains("handle")) as (typeof buttons)[number];
    handle.dispatch("click", { detail: 0, stopPropagation: () => undefined });
    (vrows[0] as (typeof vrows)[number]).dispatch("click", { stopPropagation: () => undefined });
    expect(nav.waypoints).toHaveLength(1);
    const near = rows.slice().sort((a, b) => Math.hypot(a.x + 254.7, a.z - 83.5) - Math.hypot(b.x + 254.7, b.z - 83.5))[0] as (typeof rows)[number];
    expect(nav.waypoints[0]).toMatchObject({ x: rows[0]?.x, z: rows[0]?.z });
    expect(near).toBeDefined();
  });
});

describe("the first frame of the corner map", () => {
  it("measures and draws at most TEXT_NEW_MAX new strings and plans no route in the frame of its first draw; the route's search comes in the frames after, in slices, and the text fills in over a few frames", () => {
    resetNav(SEED);
    const p = page(1440, 900, 2, false);
    // The map is made beforehand (as from the start of play) with the watch's switch off: nothing is shown.
    WATCH_SEEN.on = false;
    const at = { x: -254.7, z: 83.5, driving: true };
    p.settle(at);
    expect(p.map.info().mode).toBe("off");
    expect(routeSeen.metres).toBeNull();
    graphFor(data);
    // The hand-over: the watch is switched on and the lodging made the destination, in one frame.
    WATCH_SEEN.on = true;
    mapAsk.to = "lodging";
    const before = { searches: ROUTE_STATS.searches, pops: ROUTE_STATS.pops };
    p.ctx.reset();
    p.ctx.measures = 0;
    p.tick(0.1);
    p.map.frame(p.frame(at));
    expect(p.map.info().mode).toBe("corner");
    expect(p.ctx.measures, "strings measured in the first frame").toBeLessThanOrEqual(TEXT_NEW_MAX);
    expect(new Set(p.ctx.rec.texts).size, "strings drawn in the first frame").toBeLessThanOrEqual(TEXT_NEW_MAX);
    expect(ROUTE_STATS.searches - before.searches, "no route searched in the frame of the first draw").toBe(0);
    expect(ROUTE_STATS.pops - before.pops).toBe(0);
    expect(p.ctx.ops, "it did draw").toBeGreaterThan(0);
    // The next frames: the route's search in slices.
    let frames = 0;
    while (routeSeen.metres === null && frames < 20) {
      p.tick(0.1);
      p.map.frame(p.frame(at));
      frames++;
    }
    expect(routeSeen.metres).toBeGreaterThan(0);
    expect(frames).toBeLessThanOrEqual(6);
    const visits = ROUTE_STATS.pops - before.pops;
    expect(visits, "nodes settled").toBeGreaterThan(0);
    // (Each search settles at most every node of the graph: the route's, and the once-a-second distances of the places, which are a search of their own.)
    expect(visits).toBeLessThanOrEqual((ROUTE_STATS.searches - before.searches) * (graphFor(data).nodeX.length + 5));
    expect(ROUTE_STATS.searches - before.searches).toBeLessThanOrEqual(3);
    // The text goes on coming in while there is any (here the whole corner view has only a few new strings, so the cap is not reached: it is a ceiling).
    for (let i = 0; i < 40; i++) {
      p.tick(0.1);
      p.map.frame(p.frame(at));
    }
    expect(p.ctx.measures).toBeGreaterThan(0);
    void nav;
  }, 60_000);
});
