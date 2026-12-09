import { describe, expect, it } from "vitest";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import { CLIP_FLOATS, writeClipParams, type BakedClip } from "@csarkosh/engine/game/skinInstances";
import { FADE_S, changeClip, fadeShare, fading, heldRow, newFades, stepFade, stepFades } from "../../src/game/town/clipFade.js";

const walk: BakedClip = { fromRow: 0, frames: 31, fps: 30, seconds: 1, mixed: true };
const wait: BakedClip = { fromRow: 40, frames: 49, fps: 30, seconds: 1.6, mixed: true };
const fall: BakedClip = { fromRow: 100, frames: 193, fps: 60, seconds: 3.2 };
const second = (p: Float32Array, i: number): number[] => Array.from(p.slice(i * CLIP_FLOATS + 4, i * CLIP_FLOATS + 8));

describe("a clip change fades from the pose the body was in", () => {
  it("holds the row the body showed when its clip changed, at full share, whatever the clock does after", () => {
    const p = new Float32Array(2 * CLIP_FLOATS);
    writeClipParams(p, 1, walk, 0.5, 1, 10, true);
    const row = heldRow(p, 1, 10.1); // 0.6 s into the walk: row 18
    expect(row).toBe(18);
    writeClipParams(p, 1, wait, 0, 0.4, 10.1, true);
    expect(stepFade(p, 1, row, 0, true)).toBe(true);
    expect(second(p, 1)).toEqual([18, 18, -2, 0]);
  }, timeLimit(10_000));

  it("lowers the share smoothly from 1 to 0 over FADE_S and then gives the body its own clip alone", () => {
    expect(FADE_S).toBe(0.25);
    expect(fadeShare(0)).toBe(1);
    expect(fadeShare(FADE_S)).toBe(0);
    let last = 1;
    for (let t = 0.01; t < FADE_S; t += 0.01) {
      const s = fadeShare(t);
      expect(s).toBeLessThanOrEqual(last);
      last = s;
    }
    const p = new Float32Array(CLIP_FLOATS);
    writeClipParams(p, 0, wait, 0, 0.4, 3, true);
    expect(stepFade(p, 0, 18, FADE_S + 0.01, true)).toBe(false);
    expect(second(p, 0)).toEqual([40, Math.fround(40 + 48 - 1), -1, p[3] as number]);
  }, timeLimit(10_000));

  it("keeps the hold through a rewrite of the body's own clip (a new rate, or the clock folded back)", () => {
    const p = new Float32Array(CLIP_FLOATS);
    writeClipParams(p, 0, wait, 0, 0.4, 3, true);
    stepFade(p, 0, 18, 0.1, true);
    writeClipParams(p, 0, wait, 0.3, 0.5, 0, true);
    expect(stepFade(p, 0, 18, 0.12, true)).toBe(true);
    const s = second(p, 0);
    expect(s.slice(0, 2)).toEqual([18, 18]);
    expect(s[2] as number).toBeCloseTo(-1 - fadeShare(0.12), 6);
  }, timeLimit(10_000));

  it("holds the nearer of the two rows a mixed body stands between", () => {
    const p = new Float32Array(CLIP_FLOATS);
    writeClipParams(p, 0, walk, 0, 1, 0, true);
    expect(heldRow(p, 0, 0.6 / 30)).toBe(1);
    expect(heldRow(p, 0, 0.4 / 30)).toBe(0);
  }, timeLimit(10_000));

  it("holds the row an unmixed clip shows, the nearest, which its offset's half frame already makes the row it stands on", () => {
    const p = new Float32Array(CLIP_FLOATS);
    writeClipParams(p, 0, fall, 0, 1, 0, true);
    expect(heldRow(p, 0, 0.7 / 60)).toBe(101);
    expect(heldRow(p, 0, 0.3 / 60)).toBe(100);
  }, timeLimit(10_000));

  it("keeps a body's fade by the body, not its slot: when the set shown changes it goes on in the body's new slot, from the same row", () => {
    const p = new Float32Array(4 * CLIP_FLOATS);
    const f = newFades(5);
    writeClipParams(p, 0, walk, 0.5, 1, 10, true);
    changeClip(f, 2, p, 0, 10.1, 100, () => writeClipParams(p, 0, wait, 0, 0.4, 10.1, true), true);
    expect(fading(f, 2)).toBe(true);
    // The next frame the body is drawn in slot 3, its own clip written there afresh (a set change, or the clock folded back).
    writeClipParams(p, 3, wait, 0.04, 0.4, 0, true);
    expect(stepFades(f, [[3, 2]], p, 100.1)).toBe(true);
    expect(second(p, 3).slice(0, 2)).toEqual([18, 18]);
    expect(stepFades(f, [[3, 2]], p, 100.3)).toBe(true);
    expect(fading(f, 2)).toBe(false);
    expect(stepFades(f, [[3, 2]], p, 100.4)).toBe(false);
  }, timeLimit(10_000));

  it("writes a clip with no fade where none is asked (the set written afresh, re-giving a body the clip it already played), and remembers how its rows are drawn", () => {
    const p = new Float32Array(CLIP_FLOATS);
    const f = newFades(1);
    writeClipParams(p, 0, walk, 0.5, 1, 10, true);
    changeClip(f, 0, p, 0, 10.1, 100, () => writeClipParams(p, 0, fall, 0, 1, 10.1, true), false);
    expect(fading(f, 0)).toBe(false);
    expect(f.mixed[0]).toBe(0);
    expect(second(p, 0)).toEqual([100, p[1] as number, 0, p[3] as number]);
    changeClip(f, 0, p, 0, 10.2, 100.1, () => writeClipParams(p, 0, wait, 0, 0.4, 10.2, true), false);
    expect(f.mixed[0]).toBe(1);
  }, timeLimit(10_000));
});
