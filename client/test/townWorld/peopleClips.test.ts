import { describe, expect, it } from "vitest";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import { WHOLE_CLIPS, bakedRows, clipBake, walkRate } from "../../src/game/town/peopleClips.js";
import manifest from "../../assets/models/people.json" with { type: "json" };

describe("how the people's clips are baked", () => {
  it("bakes what people do standing and sitting, and the arms put up over it, at half the rate and mixes their rows", () => {
    for (const name of ["idle", "sit_table", "wait", "shield", "cover", "cover_left", "nose", "walk", "run"]) expect(clipBake(name), name).toEqual({ fps: 30, mixed: true });
    expect(manifest.clips.filter((name) => clipBake(name)?.mixed === true).length).toBe(27);
  }, timeLimit(30_000));

  it("bakes the dive at the rate of its own keys and never mixes it, and leaves the falls and the shove as they were", () => {
    expect(clipBake("dive")).toEqual({ fps: 30, mixed: false });
    expect([...WHOLE_CLIPS].sort()).toEqual(["fall_back", "fall_front", "fall_left", "fall_right", "shove"]);
    for (const name of WHOLE_CLIPS) {
      expect(manifest.clips, name).toContain(name);
      expect(clipBake(name), name).toBeUndefined();
    }
  }, timeLimit(30_000));

  it("counts a clip's rows as the bake makes them", () => {
    expect(bakedRows("idle", 3.2)).toBe(97);
    expect(bakedRows("walk", 1)).toBe(31);
    expect(bakedRows("fall_back", 1)).toBe(61);
    expect(bakedRows("dive", 2)).toBe(61);
  }, timeLimit(30_000));

  it("plays the walk at the rate that keeps the feet on the ground: one cycle of the clip covers its stride at the body's size", () => {
    for (const p of manifest.people) {
      const walk = { stride: p.walk.stride_m, cycle: p.walk.cycle_s, stored: p.walk.stored };
      for (const [speed, scale] of [[1.3, 1], [0.95, 0.92], [1.7, 1.08]] as const) {
        const rate = walkRate(speed, walk, scale);
        // Metres a second the feet cover: a cycle's stride at this size, cycles a second at this rate.
        expect((walk.stride * scale * rate) / walk.cycle, p.id).toBeCloseTo(speed, 9);
      }
    }
    expect(walkRate(1.25, { stride: 1.25, cycle: 1, stored: 1 }, 1)).toBe(1);
  }, timeLimit(30_000));
});
