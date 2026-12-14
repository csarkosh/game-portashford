import { describe, expect, it } from "vitest";
import {
  BLACK_S, CANCEL_S, DROWSE_S, LIE_S, OPEN_S, REFUSED_S, RISE_S, SEND_S,
  cancelSleep, holdsMoves, lidsOf, newSleepScene, sendsPress, startBlack, startSleep, stepSleep, weightOf, type SleepScene,
} from "../../src/game/needs/sleepScene.js";

type In = Parameters<typeof stepSleep>[1];
const still: In = { dt: 0.1, engaged: true, asleep: false, shift: 0 };

/** Runs the scene `seconds` on, in frames of 0.1 s. */
function run(s: SleepScene, seconds: number, over: Partial<In> = {}): void {
  for (let i = 0; i < Math.round(seconds * 10); i++) stepSleep(s, { ...still, ...over });
}

describe("going to sleep", () => {
  it("lies back, drowses and shuts the eyes, then is black", () => {
    const s = newSleepScene();
    expect(s.stage).toBe("idle");
    startSleep(s, 0);
    expect(s.stage).toBe("lying");
    expect(weightOf(s, false)).toBe(0);
    run(s, LIE_S / 2);
    expect(weightOf(s, false)).toBeGreaterThan(0.3);
    expect(weightOf(s, false)).toBeLessThan(0.7);
    run(s, LIE_S / 2);
    expect(s.stage).toBe("drowsing");
    expect(weightOf(s, false)).toBe(1);
    run(s, DROWSE_S);
    expect(s.stage).toBe("black");
    expect(lidsOf(s, false)).toBe(1);
  });

  it("blinks on the way down: the lids shut and open again before they stay shut", () => {
    const s = newSleepScene();
    startSleep(s, 0);
    run(s, LIE_S);
    const seen: number[] = [];
    while (s.stage === "drowsing") {
      seen.push(lidsOf(s, false));
      stepSleep(s, still);
    }
    let turns = 0;
    for (let i = 1; i + 1 < seen.length; i++) if (seen[i]! > seen[i - 1]! && seen[i]! >= seen[i + 1]!) turns++;
    expect(turns).toBeGreaterThanOrEqual(2);
    expect(Math.max(...seen.slice(1).map((v, i) => Math.abs(v - seen[i]!)))).toBeLessThan(0.3);
  });

  it("never pops: lids and camera move a little each frame through the whole night", () => {
    const s = newSleepScene();
    startSleep(s, 0);
    let lids = 0, weight = 0;
    for (let i = 0; i < 200; i++) {
      stepSleep(s, { ...still, shift: s.stage === "black" ? 1 : 0 });
      expect(Math.abs(lidsOf(s, false) - lids)).toBeLessThan(0.3);
      expect(Math.abs(weightOf(s, false) - weight)).toBeLessThan(0.2);
      lids = lidsOf(s, false);
      weight = weightOf(s, false);
    }
    expect(s.stage).toBe("idle");
  });

  it("sends the press for a moment once it is black, then wakes when the night has passed", () => {
    const s = newSleepScene();
    startSleep(s, 0);
    run(s, LIE_S);
    expect(sendsPress(s)).toBe(false);
    run(s, DROWSE_S);
    expect(sendsPress(s)).toBe(true);
    run(s, SEND_S + 0.1, { shift: 100 });
    expect(sendsPress(s)).toBe(false);
    expect(s.stage).toBe("black");
    run(s, BLACK_S, { shift: 100 });
    expect(s.stage).toBe("opening");
    run(s, OPEN_S, { shift: 100 });
    expect(s.stage).toBe("rising");
    expect(lidsOf(s, false)).toBe(0);
    run(s, RISE_S, { shift: 100 });
    expect(s.stage).toBe("idle");
    expect(weightOf(s, false)).toBe(0);
  });

  it("waits in the black while the player sleeps and others do not, and wakes when they get up", () => {
    const s = newSleepScene();
    startSleep(s, 0);
    run(s, LIE_S + DROWSE_S);
    run(s, 30, { asleep: true });
    expect(s.stage).toBe("black");
    expect(holdsMoves(s, true)).toBe(false);
    run(s, 0.2);
    expect(s.stage).toBe("opening");
  });

  it("does not stay black where the press is refused", () => {
    const s = newSleepScene();
    startSleep(s, 0);
    run(s, LIE_S + DROWSE_S);
    run(s, REFUSED_S - 0.2);
    expect(s.stage).toBe("black");
    run(s, 0.4);
    expect(s.stage).toBe("opening");
  });

  it("goes nowhere while play is not engaged, and takes no big step after a stall", () => {
    const s = newSleepScene();
    startSleep(s, 0);
    run(s, 60, { engaged: false });
    expect(s.stage).toBe("lying");
    expect(weightOf(s, false)).toBe(0);
    stepSleep(s, { ...still, dt: 30 });
    expect(s.stage).toBe("lying");
  });

  it("is cancelled while lying down or drowsing: eases back with no press sent", () => {
    const s = newSleepScene();
    startSleep(s, 0);
    run(s, LIE_S + 1);
    const weight = weightOf(s, false), lids = lidsOf(s, false);
    cancelSleep(s, false);
    expect(s.stage).toBe("cancel");
    expect(weightOf(s, false)).toBeCloseTo(weight, 6);
    expect(lidsOf(s, false)).toBeCloseTo(lids, 6);
    expect(sendsPress(s)).toBe(false);
    run(s, CANCEL_S);
    expect(s.stage).toBe("idle");
    expect(lidsOf(s, false)).toBe(0);
  });

  it("is not cancelled once black", () => {
    const s = newSleepScene();
    startSleep(s, 0);
    run(s, LIE_S + DROWSE_S);
    cancelSleep(s, false);
    expect(s.stage).toBe("black");
  });
});

describe("waking a resumed game", () => {
  it("lies on the back with the eyes shut until play is engaged, then opens them and gets up, sending no press", () => {
    const s = newSleepScene();
    startBlack(s, 0, true);
    expect(lidsOf(s, false)).toBe(1);
    expect(weightOf(s, false)).toBe(1);
    run(s, 60, { engaged: false });
    expect(s.stage).toBe("black");
    expect(sendsPress(s)).toBe(false);
    run(s, 0.5);
    expect(s.stage).toBe("opening");
    run(s, OPEN_S + RISE_S);
    expect(s.stage).toBe("idle");
  });
});

describe("with Reduce Motion", () => {
  it("never moves the camera, and fades the eyes out and in with no blink", () => {
    const s = newSleepScene();
    startSleep(s, 0);
    let last = 0;
    while (s.stage === "lying" || s.stage === "drowsing") {
      expect(weightOf(s, true)).toBe(0);
      expect(lidsOf(s, true)).toBeGreaterThanOrEqual(last);
      last = lidsOf(s, true);
      stepSleep(s, still);
    }
    run(s, BLACK_S, { shift: 1 });
    last = 1;
    while (s.stage === "opening") {
      expect(lidsOf(s, true)).toBeLessThanOrEqual(last);
      last = lidsOf(s, true);
      stepSleep(s, { ...still, shift: 1 });
    }
    expect(weightOf(s, true)).toBe(0);
  });
});
