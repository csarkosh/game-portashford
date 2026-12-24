import "../../src/assets.js";
import "../../src/terrain.js";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RenderHost, RenderMakeLate } from "@csarkosh/engine/game/lite/renderGame";
import type { Slices } from "@csarkosh/engine/game/syncJobs";
import { createForest } from "@csarkosh/engine/sim/forest";
import { seeNear } from "../../src/game/coldOpen/windowMist.js";
import type { TownBatch } from "../../src/game/town/townGeometry.js";
import { crossingAt, type Crossing, type Trial } from "../../src/game/coldOpen/passage.js";
import { STREET_CODE, streetFields, writeStreet, type StreetLights } from "../../src/game/town/watchLights.js";

/**
 * How the eye trials are drawn, as against how their rules read (`passage.ts`): the picture of each kind must carry what its rule says.
 * Pinned without a GPU: the arithmetic the drawing reads, and the text of what reads it.
 */

// The town's part runs on a host with no device: the town's geometry and the models' files are stood in for, as `noArms.test.ts` does.
vi.mock("../../src/game/town/townGeometry.js", async (original) => ({
  ...(await original<typeof import("../../src/game/town/townGeometry.js")>()),
  *townGeometry(): Slices<TownBatch[]> {
    return [];
  },
}));
vi.mock("@babylonjs/lite", async (original) => ({
  ...(await original<typeof import("@babylonjs/lite")>()),
  addToScene: () => undefined, removeFromScene: () => undefined, disposeMeshGpu: () => undefined, setMeshVisible: () => undefined,
  createMeshFromData: (_engine: unknown, name: string) => ({ name, position: { x: 0, y: 0, z: 0, set() {} }, rotation: { x: 0, y: 0, z: 0 }, scaling: { x: 1, y: 1, z: 1, set() {} } }),
}));
vi.mock("@csarkosh/engine/game/lite/forestModels", async (original) => ({ ...(await original<typeof import("@csarkosh/engine/game/lite/forestModels")>()), loadModel: () => Promise.reject(new Error("no file")) }));
vi.mock("@csarkosh/engine/game/lite/skinnedModels", async (original) => ({ ...(await original<typeof import("@csarkosh/engine/game/lite/skinnedModels")>()), loadSkinnedModel: () => Promise.reject(new Error("no file")) }));
const { townPartsWith } = await import("../../src/game/town/townParts.js");

const SRC = fileURLToPath(new URL("../../src/", import.meta.url));
const read = (name: string): string => readFileSync(SRC + name, "utf8");
const crossing = { x: 3, z: 4, dx: 0, dz: 1, center: 0, spread: 9, half: 2.6, strength: 1, shade: false };
const street = (ink?: number): StreetLights => ({
  windows: [{ x: 0, y: 5, z: 0, nx: 0, nz: 1, width: 2, height: 2, open: 1 }], lamps: [{ x: 1, y: 1, z: 1 }], alarm: 0, warmth: .5, reveal: 1,
  corridor: [{ x: 0, z: 0 }, { x: 0, z: 1 }, { x: 0, z: 2 }, { x: 0, z: 3 }, { x: 0, z: 4 }, { x: 0, z: 5 }, { x: 0, z: 6 }, { x: 0, z: 7 }, { x: 0, z: 8 }, { x: 0, z: 9 }, { x: 0, z: 10 }],
  ...(ink === undefined ? {} : { ink }), crossing: { ...crossing, ...(ink ? { fresh: true } : {}) },
});

describe("the crossing's pool on the road", () => {
  // Root cause: the town writes the street's light from the wildlife's per-frame `look`, which the engine never calls in a world with no wildlife (the Ascent's),
  // so `streetState.x` stayed 0 there and the whole street block of the town's shader, the crossing's pool among it, never ran.
  describe("is written once a frame, by the look where there is wildlife and by the shot where there is none", () => {
    beforeEach(() => void vi.spyOn(console, "warn").mockImplementation(() => undefined));
    afterEach(() => void vi.restoreAllMocks());

    // The part's town made on a host with no device, and a count of the frames' reads of the street's light (each one a write: nothing is written for a street that is not given).
    const stood = (noWildlife: boolean) => {
      let reads = 0;
      const jobs: Slices[] = [];
      const host = {
        tier: "low", chained: true, forest: createForest(20261121), lens: { fov: 1 }, pose: { x: 0, y: 10, z: 0, yaw: 0, pitch: 0, roll: 0 },
        jobs: { begin: (_o: object, slices: Slices, _patient?: boolean, name = "") => void (name === "town" && jobs.push(slices)), cancel: () => undefined, idle: () => undefined },
        uploads: { count: () => undefined, made: () => undefined, dropped: () => undefined, stream: () => undefined, hold: function* () { /* room at once */ } },
      } as unknown as RenderHost;
      const { side } = townPartsWith({ ...(noWildlife ? { noWildlife: true } : {}), street: () => (reads++, undefined) })(host);
      side.late({ engine: {}, scene: {}, shared: {}, skinClock: { folds: 0, seconds: 0 }, air: () => ({ name: "air" }), wetAt: () => ({}), ahead: () => ({ name: "ahead" }), hardCover: undefined } as unknown as RenderMakeLate);
      for (const job of jobs) while (job.next().done !== true);
      const players = new Map([[1, { id: 1, pos: { x: 0, y: 1, z: 0 }, vel: { x: 0, y: 0, z: 0 }, yaw: 0, pitch: 0 }]]);
      const state = { tick: 1, players, cars: [] } as never;
      const local = { id: 1, pos: { x: 0, y: 1, z: 0 }, yaw: 0, pitch: 0 } as never;
      let seconds = 0;
      return {
        reads: () => reads,
        shot: () => void side.shot((seconds += 1 / 60), { x: 0, y: 1.6, z: 0, yaw: 0, pitch: 0, roll: 0 } as never, local, state, 1, 1),
        look: () => void side.wildlife.look(state, 0, 1.6, 0, 0, 0, 1, 1, 22, 0),
      };
    };

    it("with wildlife: the shot alone writes nothing, and the look writes once", () => {
      const town = stood(false);
      for (let i = 0; i < 5; i++) town.shot();
      expect(town.reads()).toBe(0);
      town.look();
      expect(town.reads()).toBe(1);
      // A frame as the engine draws it: the shot, then the look. One write a frame, from the look.
      for (let i = 1; i <= 5; i++) { town.shot(); town.look(); expect(town.reads()).toBe(1 + i); }
      for (let i = 0; i < 5; i++) town.shot();
      expect(town.reads()).toBe(6);
    });

    it("without wildlife (the Ascent's): the shot writes each frame, and the look, were it called, would not write twice", () => {
      const town = stood(true);
      for (let i = 1; i <= 5; i++) { town.shot(); expect(town.reads()).toBe(i); }
      town.look();
      expect(town.reads()).toBe(6);
      town.shot();
      expect(town.reads()).toBe(6);
    });
  });

  it("is the whole of the Ascent's street light: no window panes, lamp pools or warm bounce, but the crossing, the lane and the flag", () => {
    const main = streetFields(), ascent = streetFields();
    expect(writeStreet(main, street())).toBe(true);
    expect(writeStreet(ascent, street(1))).toBe(true);
    expect(main.streetState).toEqual([1, 0, 1, 1]);
    expect(main.safeLamp0![3]).toBe(.5);
    expect(ascent.streetState).toEqual([1, 0, 0, 0]);
    expect(ascent.safeLamp0![3]).toBe(0);
    expect(ascent.safeLamp2![3]).toBe(1);
    // What the pool reads is the same either way.
    expect(ascent.roadFog![0]).toBe(1);
    expect(ascent.roadFog![2]).toBe(1);
    expect(ascent.crossAt).toEqual(main.crossAt);
    expect(ascent.crossShape).toEqual(main.crossShape);
    expect(ascent.crossAt).toEqual([3, 4, 0, 1]);
    expect(ascent.crossShape).toEqual([0, 9, 2.6, 1]);
  });

  it("gives the pool to every kind's footprint, the Ascent's as the main game's (the main game writes it for every kind)", () => {
    const old = streetFields(), fresh = streetFields(), main = streetFields();
    writeStreet(old, { ...street(1), crossing });
    writeStreet(fresh, street(1));
    writeStreet(main, { ...street(), crossing });
    expect([old.roadFog![2], fresh.roadFog![2], main.roadFog![2]]).toEqual([1, 1, 1]);
  });

  it("leaves the dark corridor of the cold open's fog to the cold open: the Ascent's flag takes it out", () => {
    expect(STREET_CODE).toContain("let fog=material.roadFog.x*(1.0-material.safeLamp2.w)*smoothstep(5.4,9.4,gap+veil*1.4)");
  });
});

describe("how much of a beam shows in the air", () => {
  const pane = { x: 5, y: 8, z: 5, nx: 0, nz: -1, width: 2, height: 2, open: 1 };
  const row = (kind: Trial): Crossing => ({ x: 0, z: 0, path: 20, dx: 0, dz: 1, window: pane, leg: 0, offset: 0, kind });
  const KINDS = ["watch", "duck", "crawl", "search", "listen", "crowd", "wave", "follow", "shadow", "tower", "cross"] as const;

  it("is one value of the sweep, 1 for every kind but the shadow's, whose lane is read on the road", () => {
    for (const kind of KINDS) {
      const air = (crossingAt(row(kind as Trial), 3) as { air: number }).air;
      if (kind === "shadow") { expect(air).toBeGreaterThan(0); expect(air).toBeLessThan(.5); } else expect(air).toBe(1);
    }
  });

  it("leaves the shadow's footprint (its pool, its lane, its patches) exactly as the rule has it", () => {
    const s = crossingAt(row("shadow"), 3);
    expect([s.center, s.twin, s.spread, s.half, s.strength]).toEqual([-4.55, 4.55, 3.6, 5.5, .92]);
  });

  it("is read by the beam's drawing from the sweep, with no kind named in the shader", () => {
    const mist = read("game/coldOpen/windowMist.ts");
    expect(mist).toContain("air=inkFlag>0 ? street?.crossing?.air ?? 1 : 1;");
    expect(mist).toContain("()=>strength*air");
    expect(read("game/coldOpen/shaders/windowMistInk.wgsl")).not.toMatch(/shadow|wave|follow|tower/);
    expect(mist).not.toMatch(/"shadow"|"wave"|"follow"/);
  });

  it("is read by the mist's red footprint too, so the lane is not buried in red cloud", () => {
    expect(read("ascent/fog.ts")).toContain("(cross?.strength??0)*(cross?.air??1)");
  });

  it("never lets mist hide a new kind's near beam below three fifths, and hides a far one as the town is hidden", () => {
    const ink = read("game/coldOpen/shaders/windowMistInk.wgsl");
    expect(ink).toContain("max(1.0-mix(wmMistTake*wmFrontC,smoothstep(0.16,0.55,wmFrontC),wmFar),0.6*material.windowSee)");
    const mist = read("game/coldOpen/windowMist.ts");
    expect(mist).toContain("seeFlag=own && fresh ? seeNear(");
    expect(seeNear(0)).toBe(1);
    expect(seeNear(30)).toBe(1);
    expect(seeNear(37.5)).toBe(.5);
    expect(seeNear(45)).toBe(0);
    expect(seeNear(200)).toBe(0);
    expect(mist).toContain("see:()=>seeFlag");
  });
});
