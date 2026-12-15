import { describe, expect, it } from "vitest";
import { DARK_BASE, DARK_RANKS, NEVER_CODE, RED_LIT_GROUP, RED_LIT_KEYS, redKeyOf, redPlace } from "../../src/game/town/windowNight.js";
import { NIGHT_BASE, OFF_STEPS, ON_STEPS, nightCode } from "../../src/game/town/hours.js";
import { RANKED_SEED } from "../../src/game/town/playRed.js";
import { autoRank } from "../../src/game/town/buildingKit.js";
import { RED_PANE_CODE, HOURS_CODE, hoursCodeFor, emptyTownReady } from "../../src/game/town/townMaterial.js";
import { SEED_STEPS } from "../../src/game/town/surfacePack.js";

describe("the cold open’s window glass", () => {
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
      const red = places.filter((p) => p < 0.7).length / places.length;
      expect(Math.abs(red - 0.7)).toBeLessThan(0.05);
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
    const red = counts.filter((_, r) => (r + 0.5) / DARK_RANKS < 0.7).reduce((a, b) => a + b, 0) / 20000;
    expect(Math.abs(red - 0.7)).toBeLessThan(0.03);
  });

  it("uses warm light at both ends of the tint range and leaves walk-in rooms alone", () => {
    const endpoints = [...HOURS_CODE.matchAll(/let bulb=mix\(vec3f\((.*?)\),vec3f\((.*?)\),/g)];
    expect(endpoints).toHaveLength(2);
    for (const match of endpoints) for (const rgb of match.slice(1)) {
      const [r, g, b] = rgb.split(",").map(Number) as [number, number, number];
      expect(g / r).toBeGreaterThan(0.55);
      expect(g).toBeLessThan(r);
      expect(b).toBeLessThan(g);
      expect(b / r).toBeGreaterThan(0.25);
    }
    expect(hoursCodeFor(false, true)).not.toContain("let luminance=dot(townGlowC");
  });

  it("requires a scripted window light and never pulses in ordinary play", () => {
    expect(emptyTownReady().townWindowLight).toEqual([0, 0, 0, 0]);
    expect(RED_PANE_CODE).toMatch(/^if\(material.townWindowLight.w>0.0&&tsSeed/);
    expect(RED_PANE_CODE).toContain("material.townWindowLight.xyz");
    expect(RED_PANE_CODE).not.toMatch(/__|wingTime|townRedBreath/);
    expect(HOURS_CODE).not.toContain("TOWN_RED_COLOUR");
  });
});
