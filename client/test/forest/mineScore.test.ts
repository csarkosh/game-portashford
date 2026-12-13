/**
 * The mine's hit as the scare system plays it (`game/forest/mineScare/mineScore.ts`): a sound score, 16 frames from the sting, and a calm score with none
 * of the flicker.
 */
import { describe, expect, it } from "vitest";
import { checkScore } from "../../src/game/scare/score.js";
import { MINE_HIT, MINE_HIT_FRAMES, MINE_SCORE, MINE_STING, mineScore } from "../../src/game/forest/mineScare/mineScore.js";

describe("the mine's hit score", () => {
  it("is sound, waits on the sting alone and names no sound or gain", () => {
    expect(checkScore(MINE_SCORE, { anchors: [MINE_STING], sounds: [], gains: [] })).toEqual([]);
    expect(() => mineScore()).not.toThrow();
    expect(MINE_SCORE.sections.map((s) => [s.name, s.anchor])).toEqual([[MINE_HIT, MINE_STING]]);
    expect(MINE_SCORE.calm.map((s) => [s.name, s.anchor])).toEqual([[MINE_HIT, MINE_STING]]);
  });

  it("runs 16 frames from the sting, the clip moving on and closing in, torn every second frame", () => {
    const states = MINE_SCORE.sections[0]!.cues[0]!.states;
    expect(MINE_SCORE.sections[0]!.cues[0]!.at).toBe(0);
    expect(states).toHaveLength(MINE_HIT_FRAMES);
    for (let j = 1; j < states.length; j++) {
      expect(states[j]!.clip!).toBeGreaterThan(states[j - 1]!.clip!);
      expect(states[j]!.scale!).toBeGreaterThan(states[j - 1]!.scale!);
    }
    expect(states.filter((s) => s.tear === true)).toHaveLength(MINE_HIT_FRAMES / 2);
  });

  it("is calm under reduced motion: one still, none of the flicker", () => {
    const calm = MINE_SCORE.calm.flatMap((s) => s.cues.flatMap((c) => c.states));
    expect(calm.length).toBeGreaterThan(0);
    for (const st of calm) {
      for (const key of ["tint", "tear", "static", "pattern", "split", "snow", "edge", "black"] as const) expect(st[key], key).toBeUndefined();
      expect(st.clip).toBe(calm[0]!.clip);
    }
  });
});
