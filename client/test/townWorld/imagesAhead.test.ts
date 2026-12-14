// The town's first files named for the shell to fetch at Play, and its images decoded ahead into the keep (`townAhead.ts`, `keptTown.ts`,
// `townTextures.ts`): the cold open's renderer claims them, waits for a decode still under way rather than decoding beside it, and keeps them
// again; every road away lets them go. The GPU's calls and the decoder are replaced by recorders.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const rec = vi.hoisted(() => ({
  decoded: [] as string[],
  uploads: [] as Uint8Array[],
  /** Where set, each decode waits for the test to let it through. */
  gate: null as Promise<void> | null,
}));

vi.mock("@babylonjs/lite", async (original) => ({
  ...(await original<object>()),
  createTexture2DArray: vi.fn(() => ({})),
  updateTexture2DArrayFromPixels: vi.fn((_engine: unknown, _texture: unknown, pixels: Uint8Array) => {
    rec.uploads.push(pixels);
  }),
}));

vi.mock("@csarkosh/engine/game/assetUrls", async (original) => ({
  ...(await original<object>()),
  textureUrl: (file: string) => file,
  modelUrl: (file: string) => file,
}));

vi.mock("@csarkosh/engine/game/forestFiles", async (original) => ({
  ...(await original<object>()),
  forestFilesAhead: () => ["ground.a.webp", "models/tree.giant_fir.glb"],
}));

vi.mock("@csarkosh/engine/game/groundLayers", async (original) => ({
  ...(await original<object>()),
  decodeGroundLayer: vi.fn(async (url: string, size: number, signal?: AbortSignal) => {
    if (rec.gate !== null) await rec.gate;
    signal?.throwIfAborted();
    rec.decoded.push(url);
    return new Uint8Array(size * size * 4);
  }),
}));

const { AWAY_TIMES } = await import("../../src/game/town/away.js");
const { claimImages, dropImagesAhead, dropKeptTown, imagesComing, imagesKeptOrComing } = await import("../../src/game/town/keptTown.js");
const { decodeTownAhead, townAheadWhere, townFilesAhead, townImageUrls } = await import("../../src/game/town/townAhead.js");
const { createTownTextures, townTextureSize, TOWN_IMAGES } = await import("../../src/game/town/townTextures.js");
const { CAR_MODEL } = await import("../../src/game/car/carParts.js");

const engine = {} as never;
const settle = async (): Promise<void> => {
  for (let i = 0; i < 200; i++) await Promise.resolve();
};
/** A gate every decode waits at until `open` is called. */
const gated = (): (() => void) => {
  let open: () => void = () => undefined;
  rec.gate = new Promise<void>((resolve) => (open = resolve));
  return () => {
    rec.gate = null;
    open();
  };
};

beforeEach(() => {
  rec.decoded.length = 0;
  rec.uploads.length = 0;
  rec.gate = null;
  for (const name of Object.keys(AWAY_TIMES)) delete AWAY_TIMES[name];
});
afterEach(() => {
  dropKeptTown();
});

describe("the session's first files", () => {
  it("are the forest's, the town's 46 images and the car's model, in that order, marked as asked", () => {
    const urls = townFilesAhead();
    expect(townImageUrls().length).toBe(TOWN_IMAGES);
    expect(urls).toEqual(["ground.a.webp", "models/tree.giant_fir.glb", ...townImageUrls(), `models/${CAR_MODEL}.glb`]);
    expect(AWAY_TIMES.filesAheadAsked).toBeDefined();
  });

  it("leave the images out where they are kept, or on their way to the keep", async () => {
    const open = gated();
    decodeTownAhead(false);
    expect(townFilesAhead()).toEqual(["ground.a.webp", "models/tree.giant_fir.glb", `models/${CAR_MODEL}.glb`]);
    open();
    await settle();
    expect(imagesComing(townTextureSize(false))).toBeNull();
    expect(imagesKeptOrComing()).toBe(true);
    expect(townFilesAhead()).not.toContain(townImageUrls()[0]);
    dropKeptTown();
    expect(townFilesAhead()).toContain(townImageUrls()[0]);
  });
});

describe("the town's images decoded ahead", () => {
  it("are decoded only where the keep is in force and the cold open is played alone: on the low tier and a finger too, but for keep=0 and too little memory", () => {
    const cases: [boolean, boolean, boolean, number | undefined, boolean, boolean][] = [
      // low, wanted (the cold open, alone), a finger, the memory said, the address's keep=0, decoded
      [false, true, false, undefined, false, true],
      [true, true, false, undefined, false, true],
      [false, true, true, 8, false, true],
      [true, true, true, 4, false, true],
      [true, true, true, 2, false, false],
      [true, true, true, undefined, true, false],
      [false, false, false, undefined, false, false],
    ];
    for (const [low, wanted, finger, memory, off, decoded] of cases) {
      dropKeptTown();
      expect(townAheadWhere(low, wanted, { finger, memory, off }), JSON.stringify({ low, wanted, finger, memory, off })).toBe(decoded);
      expect(imagesKeptOrComing()).toBe(decoded);
    }
  });

  it("are all 46 decoded at the tier's size into the keep, marked, and claimed by the cold open's renderer, which decodes none and keeps them again", async () => {
    decodeTownAhead(false);
    await settle();
    expect(rec.decoded.length).toBe(TOWN_IMAGES);
    expect([AWAY_TIMES.imagesAheadBegun, AWAY_TIMES.imagesAheadFirst, AWAY_TIMES.imagesAheadIn].every((t) => t !== undefined)).toBe(true);
    rec.decoded.length = 0;
    const landed = vi.fn();
    const set = createTownTextures(engine, false, new AbortController().signal, landed, true);
    expect(await set.done).toBe(true);
    expect(rec.decoded).toEqual([]);
    expect(rec.uploads.length).toBe(2);
    // Claimed from the keep: marked as the decode ahead's.
    expect(AWAY_TIMES.imagesAheadClaimed).toBeDefined();
    // Kept again for the drive in, which uploads the same pixels.
    const drive = createTownTextures(engine, false, new AbortController().signal, () => undefined, false);
    expect(await drive.done).toBe(true);
    expect(rec.decoded).toEqual([]);
    expect(rec.uploads[2]).toBe(rec.uploads[0]);
  });

  it("are not decoded twice when the cold open's renderer claims them while the decode is under way: it waits for it, counting them as loading", async () => {
    const open = gated();
    decodeTownAhead(false);
    await settle();
    const set = createTownTextures(engine, false, new AbortController().signal, () => undefined, true);
    await settle();
    expect(set.pending()).toBe(TOWN_IMAGES);
    expect(rec.decoded).toEqual([]);
    open();
    expect(await set.done).toBe(true);
    // The ahead's 46, and none of the renderer's own.
    expect(rec.decoded.length).toBe(TOWN_IMAGES);
    expect(set.pending()).toBe(0);
    expect(AWAY_TIMES.imagesAheadClaimed).toBeDefined();
  });

  it("are left in the keep by a renderer let go while it waited for them, for the next to claim", async () => {
    const open = gated();
    decodeTownAhead(false);
    const gone = new AbortController();
    const set = createTownTextures(engine, false, gone.signal, () => undefined, true);
    gone.abort();
    open();
    expect(await set.done).toBe(false);
    await settle();
    expect(claimImages(townTextureSize(false))).not.toBeNull();
  });

  it("are stopped and let go by every road away: the kept town dropped (leaving, a failed start), or the images alone (a party, a replay)", async () => {
    for (const drop of [dropKeptTown, dropImagesAhead]) {
      for (const name of Object.keys(AWAY_TIMES)) delete AWAY_TIMES[name];
      const open = gated();
      decodeTownAhead(false);
      await settle();
      drop();
      expect(imagesKeptOrComing()).toBe(false);
      open();
      await settle();
      // What was under way comes to nothing: no keep, and the renderer decodes its own.
      expect(imagesKeptOrComing()).toBe(false);
      expect(AWAY_TIMES.imagesAheadIn).toBeUndefined();
      expect(AWAY_TIMES.imagesAheadFailed).toBeUndefined();
      rec.decoded.length = 0;
      expect(await createTownTextures(engine, false, new AbortController().signal, () => undefined, false).done).toBe(true);
      expect(rec.decoded.length).toBe(TOWN_IMAGES);
      // And what was decoded and kept is let go as well.
      decodeTownAhead(false);
      await settle();
      expect(imagesKeptOrComing()).toBe(true);
      drop();
      expect(claimImages(townTextureSize(false))).toBeNull();
    }
  });

  it("is stopped by a renderer of another size (the tier fell back), which decodes its own and is not overwritten by it", async () => {
    const open = gated();
    decodeTownAhead(false);
    const set = createTownTextures(engine, true, new AbortController().signal, () => undefined, true);
    expect(imagesComing(townTextureSize(false))).toBeNull();
    open();
    expect(await set.done).toBe(true);
    await settle();
    // Its own 46 at the low size, and what is kept is its own, at its size.
    expect(rec.decoded.length).toBe(TOWN_IMAGES);
    expect(claimImages(townTextureSize(true))).not.toBeNull();
  });

  it("is a decode at the size asked: one of another size under way is stopped, and one of the same size is not begun again", async () => {
    const open = gated();
    decodeTownAhead(true);
    decodeTownAhead(false);
    decodeTownAhead(false);
    expect(imagesComing(townTextureSize(true))).toBeNull();
    expect(imagesComing(townTextureSize(false))).not.toBeNull();
    open();
    await settle();
    expect(rec.decoded.length).toBe(TOWN_IMAGES);
    expect(claimImages(townTextureSize(false))).not.toBeNull();
  });
});
