// The town's decoded images kept for the next session (`keptTown.ts`, `townTextures.ts`): the session after the cold open uploads the
// cold open's pixels at once and fetches and decodes nothing. The GPU's calls and the decoder are replaced by recorders.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  decoded: [] as string[],
  uploads: [] as Uint8Array[],
}));

vi.mock("@babylonjs/lite", async (original) => ({
  ...(await original<object>()),
  createTexture2DArray: vi.fn(() => ({})),
  updateTexture2DArrayFromPixels: vi.fn((_engine: unknown, _texture: unknown, pixels: Uint8Array) => {
    mocks.uploads.push(pixels);
  }),
}));

vi.mock("@csarkosh/engine/game/assetUrls", async (original) => ({
  ...(await original<object>()),
  textureUrl: (file: string) => file,
}));

vi.mock("@csarkosh/engine/game/groundLayers", async (original) => ({
  ...(await original<object>()),
  decodeGroundLayer: vi.fn(async (url: string, size: number) => {
    mocks.decoded.push(url);
    return new Uint8Array(size * size * 4);
  }),
}));

const { claimImages, dropKeptTown, keepImages } = await import("../../src/game/town/keptTown.js");
const { createTownTextures, townTextureSize, TOWN_IMAGES } = await import("../../src/game/town/townTextures.js");

const engine = {} as never;
const load = (keep: boolean) => {
  const landed = vi.fn();
  // The low tier's size (256): a quarter of the bytes of the others', which are decoded the same way.
  const set = createTownTextures(engine, true, new AbortController().signal, landed, keep);
  return { set, landed };
};

beforeEach(() => {
  mocks.decoded.length = 0;
  mocks.uploads.length = 0;
});
afterEach(() => {
  mocks.uploads.length = 0;
  dropKeptTown();
});


describe("the town's kept images", () => {
  it("are decoded once by the session that keeps them, and uploaded at once by the next, which fetches and decodes nothing", async () => {
    const first = load(true);
    expect(await first.set.done).toBe(true);
    expect(mocks.decoded.length).toBe(TOWN_IMAGES);
    const [color, data] = mocks.uploads;
    mocks.decoded.length = 0;
    mocks.uploads.length = 0;
    const next = load(false);
    // Nothing is waited for: the count is none from the start.
    expect(await next.set.done).toBe(true);
    expect(next.set.pending()).toBe(0);
    expect(mocks.decoded).toEqual([]);
    expect(mocks.uploads.length).toBe(2);
    expect(mocks.uploads[0]).toBe(color);
    expect(mocks.uploads[1]).toBe(data);
    expect(next.landed).toHaveBeenCalledWith(true);
  });

  it("are had once: the session after the one that had them decodes them again", async () => {
    await load(true).set.done;
    await load(false).set.done;
    mocks.decoded.length = 0;
    await load(false).set.done;
    expect(mocks.decoded.length).toBe(TOWN_IMAGES);
  });

  it("are not kept by a session not asked to keep", async () => {
    await load(false).set.done;
    mocks.decoded.length = 0;
    await load(false).set.done;
    expect(mocks.decoded.length).toBe(TOWN_IMAGES);
  });

  it("are not had at another size, and are dropped all the same", () => {
    const size = townTextureSize(true);
    keepImages({ size, color: new Uint8Array(4), data: new Uint8Array(4) });
    expect(claimImages(townTextureSize(false))).toBeNull();
    expect(claimImages(size)).toBeNull();
  });

  it("are let go with the kept town", () => {
    const size = townTextureSize(true);
    keepImages({ size, color: new Uint8Array(4), data: new Uint8Array(4) });
    dropKeptTown();
    expect(claimImages(size)).toBeNull();
  });

  it("are decoded again where what was kept is not every layer at this size", async () => {
    const size = townTextureSize(true);
    keepImages({ size, color: new Uint8Array(4), data: new Uint8Array(4) });
    await load(false).set.done;
    expect(mocks.decoded.length).toBe(TOWN_IMAGES);
  });

  it("are kept again by a session that keeps and had them (the cold open's renderer made again), for the session after it", async () => {
    await load(true).set.done;
    const [color, data] = mocks.uploads;
    await load(true).set.done;
    mocks.decoded.length = 0;
    mocks.uploads.length = 0;
    await load(false).set.done;
    expect(mocks.decoded).toEqual([]);
    expect(mocks.uploads[0]).toBe(color);
    expect(mocks.uploads[1]).toBe(data);
  });

  it("are left for the next by a renderer already let go", async () => {
    await load(true).set.done;
    const gone = new AbortController();
    gone.abort();
    await createTownTextures(engine, true, gone.signal, () => undefined, false).done;
    mocks.decoded.length = 0;
    await load(false).set.done;
    expect(mocks.decoded).toEqual([]);
  });
});
