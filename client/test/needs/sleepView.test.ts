import { describe, expect, it } from "vitest";
import { LIE_PITCH, SLEEP_VIEW, sleepPose } from "../../src/game/needs/sleepView.js";

const eye = () => ({ x: 3, y: 61.66, z: 4, yaw: 3.0, pitch: 0.2, roll: 0.05 });
/** A bed whose foot is toward +x. */
const bed = (k: number) => Object.assign(SLEEP_VIEW, { k, x: 0, y: 60, z: 0, fx: 1, fz: 0 });

describe("the sleeper's eye", () => {
  it("is the player's own at no weight", () => {
    bed(0);
    const p = eye();
    sleepPose(p);
    expect(p).toEqual(eye());
  });
  it("sits on the bed half way, looking toward its foot", () => {
    bed(0.5);
    const p = eye();
    sleepPose(p);
    expect(p.x).toBeCloseTo(0, 6);
    expect(p.z).toBeCloseTo(0, 6);
    expect(p.y).toBeGreaterThan(61);
    expect(p.y).toBeLessThan(61.5);
    expect(p.yaw).toBeCloseTo(Math.PI / 2, 6);
    expect(p.roll).toBeCloseTo(0, 6);
  });
  it("lies on the back at full weight: the head at the pillow, low, looking up", () => {
    bed(1);
    const p = eye();
    sleepPose(p);
    expect(p.x).toBeLessThan(-0.5);
    expect(p.y).toBeGreaterThan(60.7);
    expect(p.y).toBeLessThan(61);
    expect(p.pitch).toBe(LIE_PITCH);
    expect(LIE_PITCH).toBeLessThan(-1.2);
  });
  it("turns the short way round", () => {
    bed(0.25);
    const p = { ...eye(), yaw: -3.0 };
    sleepPose(p);
    // From -3.0 to +pi/2 the short way is down through -pi, not up through 0.
    expect(Math.cos(p.yaw)).toBeLessThan(0);
    expect(p.yaw).toBeLessThan(-3.0);
  });
  it("moves a little for a little weight, all the way along", () => {
    let last = eye();
    for (let k = 0; k <= 1.0001; k += 0.02) {
      bed(Math.min(1, k));
      const p = eye();
      sleepPose(p);
      expect(Math.hypot(p.x - last.x, p.y - last.y, p.z - last.z)).toBeLessThan(0.3);
      expect(Math.abs(p.pitch - last.pitch)).toBeLessThan(0.15);
      last = p;
    }
  });
});
