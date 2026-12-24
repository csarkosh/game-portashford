import { describe, expect, it } from "vitest";
import { BEAT_FAST, BEAT_SLOW, DUB_AT, DUB_PEAK, DUB_STRENGTH, LUB_PEAK, LockBeat, haloOpacity, beatRate, beatSwell } from "../../src/game/coldOpen/lockPulse.js";
import { WalkView } from "../../src/game/coldOpen/walkView.js";
import type { WalkHome } from "../../src/game/coldOpen/walkHome.js";

describe("the lock's heartbeat", () => {
  it("beats 60 a minute at the lock's start and 170 at death, between them in a line", () => {
    expect(beatRate(0)).toBe(60);
    expect(beatRate(1)).toBe(170);
    expect([BEAT_SLOW, BEAT_FAST]).toEqual([60, 170]);
    expect(beatRate(.5)).toBeCloseTo(115);
    expect(beatRate(2)).toBe(170);
    expect(beatRate(-1)).toBe(60);
  });

  it("swells at the lub, then more weakly at the dub 0.28 of a period later, and is still between", () => {
    expect(beatSwell(0, false)).toBe(0);
    expect(beatSwell(LUB_PEAK, false)).toBeCloseTo(1, 5);
    expect(beatSwell(DUB_PEAK, false)).toBeCloseTo(DUB_STRENGTH, 1);
    expect(DUB_PEAK - LUB_PEAK).toBeCloseTo(DUB_AT);
    expect(beatSwell(.2, false)).toBeLessThan(.5 * DUB_STRENGTH);
    expect(beatSwell(.9, false)).toBeLessThan(.01);
    // Whole beats repeat.
    expect(beatSwell(5 + LUB_PEAK, false)).toBeCloseTo(beatSwell(LUB_PEAK, false));
  });

  it("gives reduced flashing no swell at all", () => {
    for (let p = 0; p < 2; p += .01) expect(beatSwell(p, true)).toBe(0);
    const beat = new LockBeat();
    for (let i = 0; i < 100; i++) { beat.step(.7, .016, true); expect(beat.swell).toBe(0); }
  });

  it("integrates the phase, so a change of stress never makes it jump", () => {
    const beat = new LockBeat();
    let last = 0;
    for (let i = 0; i < 400; i++) {
      beat.step(i < 200 ? .1 : 1, .016, false);
      expect(beat.phase - last).toBeLessThan(170 / 60 * .016 + 1e-9);
      expect(beat.phase - last).toBeGreaterThan(0);
      last = beat.phase;
    }
    const slow = new LockBeat(), fast = new LockBeat();
    for (let i = 0; i < 1000; i++) { slow.step(0.001, .01, false); fast.step(1, .01, false); }
    expect(slow.phase).toBeCloseTo(10.0, 0);
    expect(fast.phase).toBeCloseTo(170 / 6, 0);
  });

  it("fires a lub and a dub once each a period, from the same phase as the picture", () => {
    const beat = new LockBeat();
    let lubs = 0, dubs = 0;
    for (let i = 0; i < 1000; i++) { beat.step(.0001, .01, false); lubs += +beat.lub; dubs += +beat.dub; }
    expect(lubs).toBe(10);
    expect(dubs).toBe(10);
  });

  it("fades the last of it over about 0.4 s at stress 0 with no pop, and stays gone", () => {
    const beat = new LockBeat();
    for (let i = 0; i < 60; i++) beat.step(.3, .016, false);
    expect(beat.level).toBe(1);
    let prev = 1, steps = 0;
    while (beat.level > 0 && steps < 100) { beat.step(0, .016, false); expect(prev - beat.level).toBeLessThan(.05); prev = beat.level; steps++; }
    expect(steps * .016).toBeGreaterThan(.35);
    expect(steps * .016).toBeLessThan(.5);
    beat.step(0, .016, false);
    expect([beat.level, beat.swell, beat.lub, beat.dub]).toEqual([0, 0, false, false]);
  });
});

describe("the Ascent's screen", () => {
  const walk = (extra: object) => ({
    opened: true, returned: true, frozen: false, won: false, final: false, calm: false, offPath: false, started: 1, progress: 0.27, lamp: -1,
    checkpoint: { index: 0 }, hunt: { body: { x: 0, z: 1 }, exposure: .9 }, night: {}, fog: 0, lights: { scenes: [] }, stage: { eye: { x: 0, y: 1.6, z: 0 } }, yaw: 0, ...extra,
  }) as unknown as WalkHome;

  it("shows no red at all in the Ascent from the monster's nearness, and the main game's halo as ever", () => {
    expect(haloOpacity(true, 0, .9)).toBe(0);
    expect(haloOpacity(true, .1, 1)).toBe(0);
    expect(haloOpacity(true, .5, .5)).toBe(.5);
    expect(haloOpacity(false, 0, .9)).toBe(.9);
    expect(haloOpacity(false, .05, 0)).toBe(0);
  });

  it("runs the beat with no page and no lock-less frame, whatever the monster's distance", () => {
    const w = walk({ lock: { locked: false, seeing: false, count: 0, stress: 0, lost: 0 } });
    const view = new WalkView(() => undefined, w, false, {} as HTMLCanvasElement, () => true);
    for (let i = 0; i < 20; i++) view.frame(w, .1, null, null);
    // A fake walk of the main game has no lock and no night: nothing to run.
    const main = walk({ night: undefined });
    const other = new WalkView(() => undefined, main, false, {} as HTMLCanvasElement, () => true);
    for (let i = 0; i < 5; i++) other.frame(main, .1, null, null);
    view.stop();
    other.stop();
  });
});
