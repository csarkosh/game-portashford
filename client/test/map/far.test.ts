import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { formatDistance } from "../../src/game/map/mapNav.js";
import { areasOf } from "../../src/game/map/mapAreas.js";
import { mapDataFor } from "../../src/game/map/mapData.js";
import { MapDrawer, MERGE_PX, OVERVIEW_MPP, type Scene } from "../../src/game/map/mapDraw.js";
import { paletteFor } from "../../src/game/map/mapStyle.js";
import { worldToScreen } from "../../src/game/map/mapView.js";
import { RecordingCtx } from "./fakes.js";

const SEED = 20261121;
const data = mapDataFor(SEED);
const office = data.places.find((p) => p.kind === "office")!;
const town = areasOf(data)[0]!;

function scene(mpp: number, x: number, z: number, o: Partial<Scene> = {}): Scene {
  const w = 390;
  const h = 810;
  const view = { w, h, cx: x, cz: z, mpp, turn: 0, cos: 1, sin: 0, markX: w / 2, markY: h / 2 };
  return { data, view, e: 0, night: 0, dpr: 2, large: true, soft: false, player: { x, z, heading: 0, driving: false }, route: null, waypoints: [], destination: null, slim: null, ...o };
}
function draw(s: Scene): RecordingCtx {
  const ctx = new RecordingCtx();
  new MapDrawer(ctx).draw(s);
  return ctx;
}

describe("the town at a scale where it is a few pixels", () => {
  const mpp = OVERVIEW_MPP * 2;

  it("names no place and draws no pin, but the town's name, centred on the town", () => {
    // (The player is elsewhere, so that nothing of theirs stands over the town.)
    const away = { x: town.x, z: town.z + 30000, heading: 0, driving: false };
    const ctx = draw(scene(mpp, town.x, town.z + 200, { player: away }));
    for (const p of data.places) expect(ctx.rec.texts, p.name).not.toContain(p.name);
    expect(ctx.rec.texts.filter((t) => t === "PORT ASHFORD")).toHaveLength(1);
    const at = worldToScreen(scene(mpp, town.x, town.z + 200, { player: away }).view, town.x, town.z, { x: 0, y: 0 });
    const word = ctx.rec.words.find((q) => q.s === "PORT ASHFORD")!;
    expect(Math.abs(word.x - at.x)).toBeLessThan(1);
    // At the town's own place, not 24 pixels above it, where nothing hides it.
    expect(Math.abs(word.y - at.y)).toBeLessThan(2);
  });

  it("draws only the destination's pin, and the label keeps clear of it", () => {
    const base = draw(scene(mpp, town.x, town.z + 300));
    const withDest = draw(scene(mpp, town.x, town.z + 300, { destination: { kind: "place", id: office.id } }));
    // A pin is 3 operations; nothing of the other four places is drawn.
    expect(withDest.ops - base.ops).toBe(3);
    for (const p of data.places) expect(withDest.rec.texts).not.toContain(p.name);
    const v = scene(mpp, town.x, town.z + 300).view;
    const pin = worldToScreen(v, office.x, office.z, { x: 0, y: 0 });
    const word = withDest.rec.words.find((q) => q.s === "PORT ASHFORD")!;
    const half = (word.s.length * word.o.size * 0.55) / 2;
    const clear = Math.abs(word.x - pin.x) > half + 12 || word.y + word.o.size / 2 < pin.y - 30 || word.y - word.o.size / 2 > pin.y + 6;
    expect(clear).toBe(true);
  });

  it("is as it was at the overview's own scale and nearer: the places named", () => {
    for (const mpp2 of [OVERVIEW_MPP, 4]) {
      const ctx = draw(scene(mpp2, office.x, office.z));
      expect(data.places.some((p) => ctx.rec.texts.includes(p.name)), `${mpp2} m a pixel`).toBe(true);
    }
  });
});

describe("the border pins far from the town", () => {
  for (const [name, watch, mpp, large] of [["the large map", false, 2, true], ["the corner map", false, 2, false], ["the watch", true, 1, false]] as const) {
    it(`${name}: five pins that would crowd one place are one marker with the town's name and the nearest distance`, () => {
      const x = office.x;
      const z = office.z + 6000;
      const s = scene(mpp, x, z, { large, soft: !large && !watch, watch, view: { ...scene(mpp, x, z).view, w: watch ? 180 : 220, h: watch ? 180 : 220, markX: watch ? 90 : 110, markY: watch ? 99 : 110 } });
      const ctx = draw(s);
      const nearest = Math.min(...data.places.map((p) => Math.hypot(p.x - x, p.z - z)));
      const merged = `PORT ASHFORD ${formatDistance(nearest)}`;
      expect(ctx.rec.texts.filter((t) => t === merged)).toHaveLength(1);
      expect(ctx.rec.texts.filter((t) => /\d (m|km)$/.test(t))).toHaveLength(1);
    });
  }

  it("keeps the destination's own pin and distance, and the one marker covers the rest", () => {
    const x = office.x;
    const z = office.z - 6000;
    const dest = data.places.find((p) => p.kind === "bar")!;
    const ctx = draw(scene(2, x, z, { destination: { kind: "place", id: dest.id } }));
    const own = formatDistance(Math.hypot(dest.x - x, dest.z - z));
    const rest = data.places.filter((p) => p !== dest);
    const nearest = Math.min(...rest.map((p) => Math.hypot(p.x - x, p.z - z)));
    expect(ctx.rec.texts).toContain(own);
    expect(ctx.rec.texts).toContain(`PORT ASHFORD ${formatDistance(nearest)}`);
    expect(ctx.rec.texts.filter((t) => /\d (m|km)$/.test(t))).toHaveLength(2);
  });

  it("does not merge pins that are far apart on the border", () => {
    expect(MERGE_PX).toBe(40);
    // From inside the town the places that lie off a small view stand in different directions.
    const ctx = draw(scene(0.5, office.x, office.z));
    expect(ctx.rec.texts.some((t) => t.startsWith("PORT ASHFORD "))).toBe(false);
  });
});

describe("the highway and the roads at a wide scale", () => {
  for (const e of [0, 1]) {
    for (const night of [0, 1]) {
      for (const mpp of [32, 128]) {
        it(`reads as the strongest line at ${mpp} m a pixel, ${e === 1 ? "driving" : "on foot"} look, ${night === 1 ? "night" : "day"}`, () => {
          const pal = paletteFor(1, night, false);
          const z = mpp === 128 ? 30000 : 12000;
          const ctx = draw(scene(mpp, office.x, mpp === 128 ? office.z : office.z + 4000, { e, night }));
          void z;
          const strokes = ctx.rec.drawn.filter((d) => d.kind === "stroke");
          const hw = strokes.filter((d) => d.colour === pal.major && d.width >= 3 * mpp - 1e-6);
          expect(hw.length, "the highway in the driving look's yellow, 3 px at least").toBeGreaterThan(0);
          const casing = strokes.filter((d) => d.colour === pal.majorCasing && d.width >= 5 * mpp - 1e-6);
          expect(casing.length).toBeGreaterThan(0);
          // The other ways are a thinner line in the casing's colour; none is wider than the highway.
          const thin = strokes.filter((d) => d.colour === pal.majorCasing && d.width < 3 * mpp);
          expect(thin.length, "valley roads").toBeGreaterThan(0);
          for (const d of thin) expect(d.width).toBeGreaterThanOrEqual(1.5 * mpp);
        });
      }
    }
  }
});
