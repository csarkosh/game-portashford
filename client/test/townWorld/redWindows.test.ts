import { describe, expect, it } from "vitest";
import { DARK_BASE, DARK_RANKS, NEVER_CODE, RED_LIT_GROUP, RED_LIT_KEYS, redKeyOf, redPlace } from "../../src/game/town/windowNight.js";
import { NIGHT_BASE, OFF_STEPS, ON_STEPS, nightCode } from "../../src/game/town/hours.js";
import { PLAY_RED, RANKED_SEED, playRedUniform } from "../../src/game/town/playRed.js";
import { autoRank } from "../../src/game/town/buildingKit.js";
import { RED_BACKING_CODE, RED_DEFS_CODE, RED_PANE_CODE, emptyTownReady } from "../../src/game/town/townMaterial.js";
import { SEED_STEPS } from "../../src/game/town/surfacePack.js";

describe("the red windows of play", () => {
  it("keys every never-lit window by its rank and every lit one by its on-step's group, after them", () => {
    for (let r = 0; r < DARK_RANKS; r++) expect(redKeyOf(DARK_BASE + r)).toBe(r);
    expect(redKeyOf(NEVER_CODE)).toBe(-1);
    expect(redKeyOf(0)).toBe(-1);
    for (let on = 0; on < ON_STEPS - 1; on++) {
      const key = redKeyOf(nightCode(on, 0));
      expect(key).toBe(DARK_RANKS + Math.floor(on / RED_LIT_GROUP));
      expect(key).toBeLessThan(DARK_RANKS + RED_LIT_KEYS);
    }
    expect(NIGHT_BASE + ON_STEPS * OFF_STEPS).toBe(DARK_BASE);
  });

  it("places each kind's keys evenly from 0 to 1, so a share of 0.7 is about 70 % of each", () => {
    const dark = Array.from({ length: DARK_RANKS }, (_, k) => redPlace(k));
    const lit = Array.from({ length: RED_LIT_KEYS }, (_, k) => redPlace(DARK_RANKS + k));
    for (const places of [dark, lit]) {
      expect(Math.min(...places)).toBeGreaterThan(0);
      expect(Math.max(...places)).toBeLessThan(1);
      const red = places.filter((p) => p < PLAY_RED.share).length / places.length;
      expect(Math.abs(red - PLAY_RED.share)).toBeLessThan(0.05);
    }
  });

  it("fits every key in a pane's packed seed, under the through panes' 4 and above a plain pane's 0 to 1", () => {
    const top = RANKED_SEED + (DARK_RANKS + RED_LIT_KEYS + 0.5) / SEED_STEPS;
    expect(top).toBeLessThan(1.5);
    expect(RANKED_SEED + 1 / SEED_STEPS).toBeGreaterThan(1);
  });

  it("gives a plain pane with no window's key a dark rank of its own, spread evenly", () => {
    const counts = new Array<number>(DARK_RANKS).fill(0);
    for (let key = 0; key < 20000; key++) {
      const r = autoRank(key);
      expect(r).toBeGreaterThanOrEqual(0);
      expect(r).toBeLessThan(DARK_RANKS);
      counts[r] = (counts[r] as number) + 1;
    }
    const red = counts.filter((_, r) => (r + 0.5) / DARK_RANKS < PLAY_RED.share).reduce((a, b) => a + b, 0) / 20000;
    expect(Math.abs(red - PLAY_RED.share)).toBeLessThan(0.03);
  });

  it("is strong red at a gain that keeps it red through the tone map, and off where a film has its own windows", () => {
    expect(PLAY_RED).toEqual({ share: 0.7, gain: 1 });
    expect(playRedUniform(PLAY_RED)).toEqual([0.7, 1, 0, 1]);
    expect(playRedUniform(null)).toEqual([0, 0, 0, 1]);
    expect(emptyTownReady().townRed).toEqual([0, 0, 0, 0]);
  });

  it("leaves no slot unfilled in its shader code, and breathes by the frame's wing clock alone", () => {
    for (const code of [RED_DEFS_CODE, RED_PANE_CODE, RED_BACKING_CODE]) {
      expect(code).not.toContain("${");
      expect(code).not.toMatch(/__[A-Z_]+__/);
      expect(code).not.toContain("/*");
    }
    expect(RED_DEFS_CODE).toContain("fn townRedBreath(");
    expect(RED_PANE_CODE).toContain("townRedBreath(");
    expect(RED_PANE_CODE).toContain("wingTime");
  });
});
