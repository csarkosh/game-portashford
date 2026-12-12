import "../../src/terrain.js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { StandInElement, installStandInDom } from "@csarkosh/engine/testing/standInDom";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import { arriveOut, roomOf } from "../../src/sim/inside/rooms.js";
import { townShopsOf } from "../../src/sim/inside/townShops.js";
import { planFor } from "../../src/sim/town/planFor.js";
import { mapDataFor, type PlaceKind } from "../../src/game/map/mapData.js";
import { askMap, mapAsk } from "../../src/game/map/mapCommand.js";
import { drawPin, placeColour } from "../../src/game/map/mapMarks.js";
import { paletteFor } from "../../src/game/map/mapStyle.js";
import { createPhone } from "../../src/game/map/phoneScreen.js";
import { MAP_GROCERY } from "../../src/game/words.js";
import { RecordingCtx } from "./fakes.js";
import { MAP_SEEDS } from "./seeds.js";

afterEach(() => vi.unstubAllGlobals());

describe("a grocery on the map", () => {
  it("lists every grocery after the five, with the room's id, its tenant's name and the door point a player arrives out at, to a centimetre", () => {
    let seen = 0;
    for (const seed of MAP_SEEDS) {
      const data = mapDataFor(seed);
      const shops = data.places.filter((p) => p.kind === "grocery");
      expect(shops.map((p) => p.id)).toEqual(townShopsOf(planFor(seed)).map((s) => s.id));
      expect(data.places.slice(0, 5).every((p) => p.kind !== "grocery")).toBe(true);
      for (const p of shops) {
        seen++;
        const room = roomOf(seed, p.id)!;
        const out = arriveOut(room);
        expect(Math.hypot(p.x - out.x, p.z - out.z)).toBeLessThan(0.01);
        expect(p.name.length).toBeGreaterThan(0);
        expect(p.building).toBe(room.building);
      }
    }
    expect(seen).toBeGreaterThan(0);
  }, timeLimit(60_000));

  it("draws a pin with its own glyph: white on a green, and a path no other kind draws", () => {
    const p = paletteFor(0, 0);
    expect(placeColour(p, "grocery")).toBe("#7a9a1e");
    expect(paletteFor(0, 1).grocery).toBe("#98b83a");
    const glyphOf = (kind: PlaceKind | "store"): { colour: string; pts: string } => {
      const ctx = new RecordingCtx();
      drawPin(ctx, p, kind, 100, 100, 1);
      const last = ctx.rec.drawn[ctx.rec.drawn.length - 1]!;
      return { colour: last.colour, pts: last.pts.map((v) => v.toFixed(3)).join(",") };
    };
    const g = glyphOf("grocery");
    expect(g.colour).toBe("#ffffff");
    expect(g.pts.length).toBeGreaterThan(0);
    for (const k of ["bar", "cafe", "lodging", "office", "restaurant", "store"] as const) expect(glyphOf(k).pts, k).not.toBe(g.pts);
    const colours = new Set(["bar", "cafe", "lodging", "office", "restaurant", "store"].map((k) => placeColour(p, k as PlaceKind)));
    expect(colours.has(placeColour(p, "grocery"))).toBe(false);
  });

  it("shows a row in the phone's list with the kind word Grocery", () => {
    const doc = installStandInDom();
    const phone = createPhone(doc as unknown as Document, [{ id: 6, name: "Fresh Market", kind: "grocery" as const }], { zoomIn: () => undefined, zoomOut: () => undefined, centre: () => undefined, clear: () => undefined, pick: () => undefined, pickVillage: () => undefined }, (fn) => fn);
    const root = phone.root as unknown as StandInElement;
    const kind = root.querySelectorAll("span").find((s) => s.classList.contains("kind")) as StandInElement;
    expect(MAP_GROCERY).toBe("Grocery");
    expect(kind.textContent).toBe("Grocery");
  });

  it("the console's map to grocery asks for the first grocery", () => {
    askMap(["to", "grocery"]);
    expect(mapAsk.to).toBe("grocery");
    mapAsk.to = null;
  });
});
