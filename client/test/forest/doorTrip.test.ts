/**
 * A cabin door's trip (`game/forest/doorTrip.ts`): opens by itself once the eye is within 4.5 m, stays open while the eye is near, is shut again past 200 m; its turn is eased and monotonic over 2.2 s; its ring of keys is its own
 * (a light's key cannot meet a door's); the creak is owed once.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { DOORS_HELD, DOORS_MOST, DOOR_BACK, DOOR_STALE_S, DOOR_SWING_S, DOOR_TRIP, doorCreaked, doorIsOpen, doorStep, doorTurn, doorsHeld, newDoorAsk, resetDoors } from "../../src/game/forest/doorTrip.js";
import { LIGHTS_MOST, lightOut, lightsHeld, resetLights } from "../../src/game/forest/lightTrip.js";

const ask = newDoorAsk();
function step(key: number, d: number, now: number, allow = true): typeof ask {
  ask.key = key;
  ask.d = d;
  ask.now = now;
  ask.allow = allow;
  doorStep(ask);
  return ask;
}

describe("a door's trip", () => {
  beforeEach(() => {
    resetDoors();
    resetLights();
  });

  it("is shut far away and just outside 4.5 m, and opens inside it", () => {
    expect(DOOR_TRIP).toBe(4.5);
    expect(step(1, 500, 0).open).toBe(false);
    expect(step(1, 4.6, 1).open).toBe(false);
    expect(step(1, 4.4, 2).open).toBe(true);
  });

  it("stays open as the eye goes away and comes back, until it is beyond 200 m, and is then shut again", () => {
    step(2, 4, 0);
    for (const [d, t] of [[10, 1], [60, 2], [150, 3], [DOOR_BACK, 4]] as const) expect(step(2, d, t).open, `d ${d}`).toBe(true);
    expect(step(2, DOOR_BACK + 1, 5).open).toBe(false);
    expect(doorIsOpen(2)).toBe(false);
    // Shut again: it trips afresh inside 4.5 m.
    expect(step(2, 100, 6).open).toBe(false);
    expect(step(2, 4, 7).open).toBe(true);
  });

  it("swings over 2.2 s, eased and monotonic, from 0 to 1", () => {
    expect(DOOR_SWING_S).toBe(2.2);
    step(3, 3, 10);
    let last = -1;
    const shares: number[] = [];
    for (let k = 0; k <= 30; k++) {
      const s = step(3, 3, 10 + (k * DOOR_SWING_S) / 25).share;
      shares.push(s);
      expect(s).toBeGreaterThanOrEqual(last);
      last = s;
    }
    expect(shares[0]).toBe(0);
    expect(shares[25]).toBeCloseTo(1, 12);
    expect(shares[30]).toBe(1);
    // Slow start, slow end: the first and last tenths of the time cover under a tenth each of the turn.
    expect(step(3, 3, 10 + 0.1 * DOOR_SWING_S).share).toBeLessThan(0.03);
    expect(1 - step(3, 3, 10 + 0.9 * DOOR_SWING_S).share).toBeLessThan(0.03);
    expect(step(3, 3, 10 + 0.5 * DOOR_SWING_S).share).toBeCloseTo(0.5, 12);
    expect(doorTurn(3, 10 + 0.5 * DOOR_SWING_S)).toBeCloseTo(0.5, 12);
    expect(doorTurn(99, 5)).toBe(0);
  });

  it("owes its creak once, as it trips, and not after it is taken or too late", () => {
    expect(step(4, 3, 0).owed).toBe(true);
    expect(step(4, 3, 0.1).owed).toBe(true);
    doorCreaked(4);
    expect(step(4, 3, 0.2).owed).toBe(false);
    step(5, 3, 0);
    expect(step(5, 3, 2).owed, "past the window, let go").toBe(false);
  });

  it("holds a door that is not asked about for a while as shut", () => {
    step(6, 3, 0);
    expect(step(6, 3, DOOR_STALE_S + 1).share).toBe(0);
    // A fresh trip: it opens again from the start.
    expect(step(6, 3, DOOR_STALE_S + 1).open).toBe(true);
  });

  it("opens at most a few doors at once: a further one that is not allowed stays shut", () => {
    for (let k = 0; k < DOORS_MOST; k++) expect(step(10 + k, 3, 0).open).toBe(true);
    expect(step(20, 3, 0, false).open).toBe(false);
    expect(step(20, 3, 0.1, true).open).toBe(true);
  });

  it("holds at most DOORS_HELD keys, the oldest dropped, and its ring is not the lights'", () => {
    for (let k = 0; k < DOORS_HELD + 40; k++) step(1000 + k, 100, 0);
    expect(doorsHeld()).toBe(DOORS_HELD);
    // The first keys are gone: met afresh, shut unless the eye is inside the trip.
    expect(step(1000, 100, 1).open).toBe(false);
    // A light and a door of one key do not meet.
    resetDoors();
    resetLights();
    step(7, 3, 0);
    expect(lightsHeld()).toBe(0);
    expect(lightOut(7, 500, 40, 200)).toBe(false);
    expect(doorIsOpen(7)).toBe(true);
    for (let k = 0; k < LIGHTS_MOST + 10; k++) lightOut(5000 + k, 500, 40, 200);
    expect(doorIsOpen(7)).toBe(true);
    expect(doorsHeld()).toBe(1);
  });
});
