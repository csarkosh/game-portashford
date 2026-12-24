import { describe, expect, it } from "vitest";
import { CatchPicture } from "../../src/game/forest/mineScare/caught.js";
import { CAUGHT_S } from "../../src/game/forest/mineInside/stealth.js";
import type { ScareLook } from "../../src/game/scare/score.js";
import type { ClipFrames } from "../../src/game/scare/frames.js";
import type { ScareSurface } from "../../src/game/scare/layers.js";
describe("mine capture", () => {
  for (const calm of [false, true])
    it("replays on each detection and clears before retry, calm=" + calm, () => {
      const seen: ScareLook[] = [];
      let clears = 0;
      const frames = { count: 30, decoded: 30, image: () => null } as unknown as ClipFrames;
      const layer = { show: (look: ScareLook) => seen.push(look), clear: () => clears++, size: () => {} } as unknown as ScareSurface;
      const shot = new CatchPicture(frames, calm, layer);
      shot.step(0);
      expect(seen).toHaveLength(0);
      for (let n = 0; n < 2; n++) {
        seen.length = 0;
        for (let i = 0; i < 80; i++) shot.step(CAUGHT_S - i / 60);
        expect(seen).toHaveLength(32);
        expect(seen.every((v) => v.solid || v.static > 0)).toBe(true);
        expect(seen.some((v) => v.bands !== null)).toBe(!calm);
        expect(new Set(seen.map((v) => v.clip)).size > 1).toBe(!calm);
        expect(shot.frame).toBe(-1);
      }
      expect(clears).toBe(2);
    });

  it("ends the corridor warning after half a second without a checkpoint capture", () => {
    const shown: ScareLook[] = [];
    const layer = { show: (look: ScareLook) => shown.push(look), clear() {}, size() {} } as unknown as ScareSurface;
    const shot = new CatchPicture(null, false, layer);
    for (let i = 0; i <= 36; i++) shot.step(0, -1, i / 60);
    expect(shown).toHaveLength(16);
    // The one who lives sees through it; a death's picture is over dark grain.
    expect(shown.every((v) => !v.solid && v.static === 0)).toBe(true);
    expect(shot.frame).toBe(-1);
    shot.step(CAUGHT_S);
    expect(shot.frame).toBe(0);
  });

  it("plays both capture sequences when a decoder is missing, stalled or late", () => {
    const poster = { naturalWidth: 640 } as HTMLImageElement;
    const decoded = {} as ImageBitmap;
    const frames = { count: 30, decoded: 1, image: () => decoded } as unknown as ClipFrames;
    for (const source of [null, frames]) {
      const images: (CanvasImageSource | null)[] = [];
      const layer = { show: (_look: ScareLook, img: CanvasImageSource | null) => images.push(img),
        clear() {}, size() {} } as unknown as ScareSurface;
      const shot = new CatchPicture(source, false, layer, poster);
      shot.step(CAUGHT_S);
      shot.step(0);
      shot.step(0, .1);
      expect(images).toEqual([poster, poster]);
      if (source) {
        Object.assign(source, { decoded: 30 });
        shot.step(0, .2);
        expect(images.at(-1)).toBe(decoded);
      }
      shot.step(0);
      expect(shot.frame).toBe(-1);
    }
  });
});
