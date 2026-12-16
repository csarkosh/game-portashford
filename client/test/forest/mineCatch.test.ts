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
      shot.step(CAUGHT_S, false);
      expect(seen).toHaveLength(0);
      for (let n = 0; n < 2; n++) {
        seen.length = 0;
        for (let i = 0; i < 80; i++) shot.step(CAUGHT_S - i / 60, true);
        expect(seen).toHaveLength(32);
        expect(seen.every((v) => v.solid || v.static > 0)).toBe(true);
        expect(seen.some((v) => v.bands !== null)).toBe(!calm);
        expect(new Set(seen.map((v) => v.clip)).size > 1).toBe(!calm);
        expect(shot.frame).toBe(-1);
      }
      expect(clears).toBe(2);
    });
});
