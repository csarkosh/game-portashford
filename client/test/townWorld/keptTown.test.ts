/**
 * The town one session built, kept for the next session of the page (`keptTown.ts`): the session with the same key builds none of it and has the
 * same arrays a build from its own start would make, a key that differs builds and drops the entry, the entry is had once, the arrays the first
 * session drew are left as they were, and the lettering's pixels are laid in place of painting. A town part let go before its build has looked lets
 * the entry go, one that has looked leaves it, and a measuring tool reads how the last build found it.
 */
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import "./world.js";
import { finish, type Slices } from "@csarkosh/engine/game/syncJobs";
import type { RenderHost, RenderMakeLate } from "@csarkosh/engine/game/lite/renderGame";
import { createForest } from "@csarkosh/engine/sim/forest";
import {
  claimTown,
  dropKeptTown,
  KEEP_BUDGET,
  keepPlan,
  keepRow,
  keepsHere,
  keepDeviceAsked,
  keepSwitchOff,
  keepsTown,
  keepTown,
  keptOverBudget,
  keptTownBytes,
  lastTownLook,
  letteringPixels,
  pageKeepEnv,
  townBytes,
  townFor,
  type BuiltTown,
  type KeepEnv,
  type LetteringPainter,
  type TownDebug,
  type TownKey,
} from "../../src/game/town/keptTown.js";
import { TOWN_LAYERS } from "../../src/game/town/townLayers.js";
import { townTextureSize } from "../../src/game/town/townTextures.js";
import { SignAtlas, type SignRequest } from "../../src/game/town/signAtlas.js";
import { townGeometry, townGround, type TownBatch } from "../../src/game/town/townGeometry.js";
import { boundsOf, townPartsWith } from "../../src/game/town/townParts.js";
import { packSurface } from "../../src/game/town/surfacePack.js";
import { packVertices } from "../../src/game/town/vertexPack.js";
import { townStart } from "../../src/sim/town/start.js";

const SEED = 20261121;
const KEY: TownKey = { seed: SEED, detail: "full", through: false };

/** The atlas a session at full detail places its signs on (`townParts.ts`). */
const fullAtlas = (): SignAtlas => new SignAtlas(4096, 2048, 56);

/** A builder that counts its calls and makes a single small batch. */
function smallBuilder(): { build: () => Slices<TownBatch[]>; calls: () => number } {
  let calls = 0;
  return {
    build: function* () {
      calls++;
      yield;
      return [{ cx: 0, cz: 0, layer: "flat", arrays: { positions: new Float32Array(9), normals: new Float32Array(9), colors: new Float32Array(12), uvs: new Float32Array(6), surface: new Float32Array(36), indices: new Uint32Array([0, 1, 2]) } }];
    },
    calls: () => calls,
  };
}

const SMALL: BuiltTown = {
  batches: [{ cx: 1, cz: 1, layer: "solid", arrays: { positions: new Float32Array(9), normals: new Float32Array(9), colors: new Float32Array(12), uvs: new Float32Array(6), surface: new Float32Array(36), indices: new Uint32Array([0, 1, 2]) } }],
  lettering: { width: 64, fittedHeight: 64, requests: [] },
  pixels: new Uint8Array(64 * 64 * 4),
};

/** Whether two typed arrays hold the same bits. */
const sameBits = (a: ArrayBufferView, b: ArrayBufferView): boolean => Buffer.from(a.buffer, a.byteOffset, a.byteLength).equals(Buffer.from(b.buffer, b.byteOffset, b.byteLength));

const ARRAYS = ["positions", "normals", "colors", "uvs", "surface", "indices"] as const;

afterEach(() => {
  dropKeptTown();
});

describe("the kept town", () => {
  // The cold open's session builds from one place, the session after it from another (the drive in's start up the highway).
  const first = townStart(SEED);
  const second = { x: first.x + 900, z: first.z - 1400 };
  let kept: BuiltTown & { readonly batches: TownBatch[] };
  let fresh: TownBatch[];

  beforeAll(() => {
    const atlas = fullAtlas();
    kept = finish(townFor(KEY, first, () => townGeometry(townGround(SEED), "full", first, atlas), atlas));
    fresh = finish(townGeometry(townGround(SEED), "full", second, fullAtlas()));
  });

  it("is not built again by a session of the same key, which has a fresh build's arrays from its own start, batch for batch", () => {
    keepTown(KEY, { batches: kept.batches, lettering: kept.lettering, pixels: null });
    const held = keptTownBytes();
    // The size held at full detail on the played seed: the arrays here, and the pixels of the atlas (four bytes a texel) where it was painted.
    const pixels = kept.lettering.width * kept.lettering.fittedHeight * 4;
    console.log(`kept town, seed ${SEED} at full detail: ${kept.batches.length} batches, ${(held / 2 ** 20).toFixed(1)} MiB of arrays, ${(pixels / 2 ** 20).toFixed(1)} MiB of lettering pixels (${kept.lettering.width} x ${kept.lettering.fittedHeight}), ${((held + pixels) / 2 ** 20).toFixed(1)} MiB in all`);
    expect(held).toBe(townBytes(kept));
    expect(held).toBeGreaterThan(0);
    const builder = smallBuilder();
    const had = finish(townFor(KEY, second, builder.build, fullAtlas()));
    expect(builder.calls()).toBe(0);
    expect(keptTownBytes()).toBe(0);
    expect(had.lettering).toBe(kept.lettering);
    // Ordered from its own start: not the order the keeping session had.
    expect(had.batches.some((b, k) => b !== kept.batches[k])).toBe(true);
    expect(had.batches.length).toBe(fresh.length);
    for (let k = 0; k < fresh.length; k++) {
      const a = had.batches[k] as TownBatch;
      const b = fresh[k] as TownBatch;
      expect([a.cx, a.cz, a.layer, a.model]).toEqual([b.cx, b.cz, b.layer, b.model]);
      for (const name of ARRAYS) expect(sameBits(a.arrays[name], b.arrays[name]), `${k} ${a.layer} ${a.cx},${a.cz} ${name}`).toBe(true);
    }
  });

  it("leaves the arrays the keeping session drew as they were when the next session makes its meshes of them (they are shared, not copied)", () => {
    const before = kept.batches.map((b) => ARRAYS.map((name) => b.arrays[name].slice()));
    keepTown(KEY, { batches: kept.batches, lettering: kept.lettering, pixels: null });
    const had = finish(townFor(KEY, second, smallBuilder().build, fullAtlas()));
    // What a session does with a batch's arrays short of the device: the packed normals, colours and indices, the packed surface, the bounds.
    for (const b of had.batches) {
      const a = b.arrays;
      const packed = packVertices(a.positions.length / 3, a.normals, a.colors, a.indices);
      expect(packed.normals).not.toBe(a.normals);
      expect(packed.colors).not.toBe(a.colors);
      expect(packSurface(a.surface)).not.toBe(a.surface);
      boundsOf(a.positions);
    }
    const mine = new Set(kept.batches.map((b) => b.arrays));
    for (const b of had.batches) expect(mine.has(b.arrays)).toBe(true);
    kept.batches.forEach((b, k) => {
      ARRAYS.forEach((name, n) => expect(sameBits(b.arrays[name], (before[k] as Float32Array[])[n] as Float32Array)).toBe(true));
    });
  });

  it("is not had by a session of another seed, detail or way through the glass, which builds and drops it", () => {
    for (const other of [{ ...KEY, seed: 1 }, { ...KEY, detail: "low" as const }, { ...KEY, through: true }]) {
      keepTown(KEY, SMALL);
      const builder = smallBuilder();
      const built = finish(townFor(other, second, builder.build, fullAtlas()));
      expect(builder.calls()).toBe(1);
      expect(built.pixels).toBeNull();
      expect(keptTownBytes()).toBe(0);
      // Dropped: the session of the key it was kept for builds too.
      const again = smallBuilder();
      finish(townFor(KEY, second, again.build, fullAtlas()));
      expect(again.calls()).toBe(1);
    }
  });

  it("is had once: the build after the one that had it builds again", () => {
    keepTown(KEY, SMALL);
    const one = smallBuilder();
    const had = finish(townFor(KEY, second, one.build, fullAtlas()));
    expect(one.calls()).toBe(0);
    expect(had.pixels).toBe(SMALL.pixels);
    const two = smallBuilder();
    finish(townFor(KEY, second, two.build, fullAtlas()));
    expect(two.calls()).toBe(1);
    expect(claimTown(KEY)).toBeNull();
  });

  it("keeps one entry: a new keep replaces the old, and letting it go leaves nothing", () => {
    keepTown({ ...KEY, seed: 1 }, SMALL);
    keepTown(KEY, SMALL);
    expect(claimTown({ ...KEY, seed: 1 })).toBeNull();
    keepTown(KEY, SMALL);
    dropKeptTown();
    expect(keptTownBytes()).toBe(0);
    expect(claimTown(KEY)).toBeNull();
  });

  it("lays the kept pixels into the lettering's atlas and paints no text; with none, paints every rectangle", () => {
    const painted: SignRequest[] = [];
    let surfaces = 0;
    const painter: LetteringPainter = {
      surface: (width, height) => {
        surfaces++;
        return { width, height, ctx: { getImageData: (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }) } as unknown as CanvasRenderingContext2D };
      },
      paint: (_surface, request) => void painted.push(request),
    };
    const plan = kept.lettering;
    const pixels = new Uint8Array(plan.width * plan.fittedHeight * 4).fill(7);
    keepTown(KEY, { batches: kept.batches, lettering: plan, pixels });
    const had = finish(townFor(KEY, second, smallBuilder().build, fullAtlas()));
    expect(had.pixels).toBe(pixels);
    const laid = finish(letteringPixels(had.lettering, had.pixels, painter));
    expect(laid).toBe(pixels);
    expect(surfaces).toBe(0);
    expect(painted.length).toBe(0);
    // A session with no kept pixels paints its own.
    expect(plan.requests.length).toBeGreaterThan(0);
    const own = finish(letteringPixels(plan, null, painter));
    expect(surfaces).toBe(1);
    expect(painted).toEqual(plan.requests);
    expect(own?.byteLength).toBe(plan.width * plan.fittedHeight * 4);
    // Where there is no canvas, nothing.
    expect(finish(letteringPixels(plan, null, { surface: () => null, paint: vi.fn() }))).toBeNull();
  });
});

/** A host with only what the town's side reads of it (as `parts.test.ts` has it), and a scheduler that keeps the jobs it is handed. */
function fakeHost(forest: RenderHost["forest"]): { host: RenderHost; begun: Slices[] } {
  const begun: Slices[] = [];
  const host = {
    tier: "medium",
    chained: true,
    forest,
    jobs: { begin: (_o: object, slices: Slices) => begun.push(slices), cancel: () => undefined, idle: () => undefined },
    uploads: { count: () => undefined, made: () => undefined, dropped: () => undefined },
  } as unknown as RenderHost;
  return { host, begun };
}

const fakeMake = { engine: {}, scene: {}, shared: {}, air: () => ({ name: "air" }), wetAt: () => ({}), ahead: () => ({ name: "ahead" }), hardCover: undefined } as unknown as RenderMakeLate;

describe("the kept town and the town's part", () => {
  // The drive in's part waits for the road before its build looks; a part whose job is begun and not yet run stands for it here.
  it("is let go when a part is let go before its build has looked (the drive in's, still waiting for the road)", () => {
    const { host, begun } = fakeHost(createForest(SEED));
    const { side } = townPartsWith({})(host);
    // The fake engine has no device for the texture arrays: the town says so once.
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    side.late(fakeMake);
    warn.mockRestore();
    expect(begun.length).toBe(1);
    keepTown(KEY, SMALL);
    side.releaseBodies();
    side.release();
    expect(keptTownBytes()).toBe(0);
    expect(claimTown(KEY)).toBeNull();
  });

  it("is left alone when a part whose build has looked is let go (the cold open's, which kept it)", () => {
    const { host, begun } = fakeHost(createForest(SEED));
    const { side } = townPartsWith({ keep: true })(host);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    side.late(fakeMake);
    warn.mockRestore();
    // The build's first slice looks at the keep, then builds the first of the town.
    expect((begun[0] as Slices).next().done).toBe(false);
    keepTown(KEY, SMALL);
    side.releaseBodies();
    side.release();
    expect(keptTownBytes()).toBe(townBytes(SMALL));
  });

  it("says how the last build found it, and what it holds, to a measuring tool", () => {
    const seen = (): TownDebug => (globalThis as { __portAshtonTown?: TownDebug }).__portAshtonTown as TownDebug;
    keepTown(KEY, SMALL);
    expect(seen().held()).toEqual({ key: KEY, bytes: townBytes(SMALL) });
    finish(townFor(KEY, { x: 0, z: 0 }, smallBuilder().build, fullAtlas()));
    expect(seen().last()).toEqual({ outcome: "hit", key: KEY, bytes: townBytes(SMALL) });
    // And to the page's rows, as the outcome alone.
    expect(lastTownLook()).toEqual({ outcome: "hit" });
    expect(seen().held()).toBeNull();
    keepTown(KEY, SMALL);
    const other = { ...KEY, seed: 1 };
    finish(townFor(other, { x: 0, z: 0 }, smallBuilder().build, fullAtlas()));
    expect(seen().last()).toEqual({ outcome: "miss", key: other, bytes: townBytes(SMALL) });
    const built = finish(townFor(KEY, { x: 0, z: 0 }, smallBuilder().build, fullAtlas()));
    expect(seen().last()).toEqual({ outcome: "built", key: KEY, bytes: townBytes(built) });
    expect(lastTownLook()).toEqual({ outcome: "built" });
  });
});

/** A page's keep inputs: a finger, the memory the browser says (GiB, or undefined where it says none), and the address's switch. */
const env = (finger: boolean, memory: number | undefined = undefined, off = false): KeepEnv => ({ finger, memory, off });

describe("where a town is kept", () => {
  it("is everywhere the browser says 4 GiB or more, or says nothing: the low tier and a finger keep at the tier's own detail", () => {
    for (const low of [false, true])
      for (const finger of [false, true])
        for (const memory of [undefined, 4, 8]) expect(keepsHere(low, env(finger, memory)), JSON.stringify({ low, finger, memory })).toBe(true);
    expect(keepPlan(false, env(false))).toEqual({ keeps: true, phone: false, off: null });
    expect(keepPlan(true, env(false))).toEqual({ keeps: true, phone: true, off: null });
    expect(keepPlan(false, env(true, 8))).toEqual({ keeps: true, phone: true, off: null });
  });

  it("is not on the low tier or a finger where the browser says less than 4 GiB, nor where the address says keep=0", () => {
    expect(keepPlan(true, env(true, 2))).toEqual({ keeps: false, phone: false, off: "memory" });
    expect(keepPlan(false, env(true, 0.5))).toEqual({ keeps: false, phone: false, off: "memory" });
    expect(keepPlan(true, env(false, 8, true))).toEqual({ keeps: false, phone: false, off: "switch" });
    expect(keepPlan(false, env(true, undefined, true))).toEqual({ keeps: false, phone: false, off: "switch" });
    // The desktop's keep is as it was: the switch and the memory are the phone's alone.
    expect(keepPlan(false, env(false, 2, true))).toEqual({ keeps: true, phone: false, off: null });
  });

  it("reads the switch from the address's query, and only keep=0 turns it off", () => {
    expect(keepSwitchOff("?keep=0")).toBe(true);
    expect(keepSwitchOff("?seed=4&keep=0")).toBe(true);
    for (const search of ["", "?keep=1", "?keep=", "?keeps=0", "?tier=low"]) expect(keepSwitchOff(search), search).toBe(false);
    // The device's switch is its own, and on only at 1.
    expect(keepDeviceAsked("?keepdevice=1")).toBe(true);
    expect(keepDeviceAsked("?keep=0&keepdevice=1")).toBe(true);
    for (const search of ["", "?keepdevice=0", "?keepdevice=", "?keep=1", "?keepdevices=1"]) expect(keepDeviceAsked(search), search).toBe(false);
  });

  it("reads the page's inputs without throwing where there is no page: no finger, no memory said, no switch", () => {
    expect(pageKeepEnv()).toEqual({ finger: false, memory: undefined, off: false });
    vi.stubGlobal("location", { search: "?keep=0" });
    vi.stubGlobal("navigator", { deviceMemory: 2 });
    try {
      expect(pageKeepEnv()).toEqual({ finger: false, memory: 2, off: true });
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("keeps a phone's town only within the budget, its images whatever the size, and says so to the rows", () => {
    expect(keepsTown(true, KEEP_BUDGET, env(true))).toBe(true);
    expect(keptOverBudget()).toBe(false);
    expect(keepRow(true, false, true, env(true))).toEqual({ keepPhone: true, keepOff: "none" });
    expect(keepsTown(false, KEEP_BUDGET + 1, env(true))).toBe(false);
    expect(keptOverBudget()).toBe(true);
    // The images are still kept: the textures ask `keepsHere`, which knows no budget.
    expect(keepsHere(false, env(true))).toBe(true);
    expect(keepRow(false, false, true, env(true))).toEqual({ keepPhone: true, keepOff: "budget" });
    // Not before a town was offered (the cold open's start).
    expect(keepRow(false, false, false, env(true))).toEqual({ keepPhone: true, keepOff: "none" });
    // A desktop keeps its town whatever its size, as it did.
    expect(keepsTown(false, 284 * 2 ** 20, env(false))).toBe(true);
    expect(keptOverBudget()).toBe(false);
    expect(keepsTown(true, 1, env(true, 2))).toBe(false);
    expect(keptOverBudget()).toBe(false);
  });

  it("says in the rows which keep was in force and what turned it off", () => {
    expect(keepRow(false, false, true, env(false))).toEqual({ keepPhone: false, keepOff: "none" });
    expect(keepRow(true, false, true, env(false, 2))).toEqual({ keepPhone: false, keepOff: "memory" });
    expect(keepRow(true, false, true, env(true, 8, true))).toEqual({ keepPhone: false, keepOff: "switch" });
    expect(keepRow(true, true, true, env(true))).toEqual({ keepPhone: false, keepOff: "party" });
  });
});

describe("what the low tier keeps", () => {
  it("is the low detail's town within the phone's budget, and its images at the low tier's size", () => {
    // The low tier's session (`townParts.ts`): the low detail, and the atlas it places its signs on.
    const atlas = new SignAtlas(2048, 1152, 36);
    const start = townStart(SEED);
    const built = finish(townFor({ seed: SEED, detail: "low", through: false }, start, () => townGeometry(townGround(SEED), "low", start, atlas), atlas));
    const arrays = townBytes(built);
    const pixels = built.lettering.width * built.lettering.fittedHeight * 4;
    const size = townTextureSize(true);
    const images = size * size * 4 * TOWN_LAYERS.length * 2;
    const mib = (n: number): string => (n / 2 ** 20).toFixed(1);
    console.log(
      `kept town, seed ${SEED} at low detail: ${built.batches.length} batches, ${mib(arrays)} MiB of arrays, ${mib(pixels)} MiB of lettering pixels ` +
        `(${built.lettering.width} x ${built.lettering.fittedHeight}), ${mib(arrays + pixels)} MiB in all; images at ${size}: ${TOWN_LAYERS.length} layers, colour and data, ${mib(images)} MiB; ` +
        `budget ${mib(KEEP_BUDGET)} MiB`,
    );
    expect(arrays + pixels).toBeLessThanOrEqual(KEEP_BUDGET);
    expect(keepsTown(true, arrays + pixels, env(true))).toBe(true);
  });
});
