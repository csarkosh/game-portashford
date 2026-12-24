import { describe, expect, it } from "vitest";
import { Gaze, looksAt, seesIt } from "../../src/game/coldOpen/gaze.js";
import { pinholeView } from "../../src/game/coldOpen/director.js";

const run = (g: Gaze, seconds: number, looking: boolean, gap: number | null, inView = gap !== null) => { for (let t = 0; t < seconds; t += 0.05) g.step(0.05, looking, gap, inView); };

describe("the looking count", () => {
  it("kills at three seconds of looking and not before", () => {
    const g = new Gaze();
    run(g, 2.9, true, 10);
    expect(g.dead).toBe(false);
    run(g, 0.2, true, 10);
    expect(g.dead).toBe(true);
  });
  it("runs down at the pace it ran up", () => {
    const g = new Gaze();
    run(g, 2, true, 10);
    run(g, 1, false, 10);
    expect(g.count).toBeCloseTo(1, 1);
    run(g, 5, false, 10);
    expect(g.count).toBe(0);
  });
  it("does not count beyond 25 m", () => {
    const g = new Gaze();
    run(g, 5, true, 25.5);
    expect(g.count).toBe(0);
  });
  it("shows nearness softly, and always below the first stage of looking", () => {
    const g = new Gaze();
    run(g, 12, false, 1);
    expect(g.level).toBeGreaterThan(0.15);
    expect(g.level).toBeLessThan(0.25);
    run(g, 20, false, 60, false);
    expect(g.level).toBeLessThan(0.001);
    g.step(0.05, true, 10, true);
    expect(g.level).toBeGreaterThan(0);
  });
  it("stands still in a frame of no length, and clears on reset", () => {
    const g = new Gaze();
    run(g, 1, true, 10);
    const before = g.count;
    g.step(0, true, 10, true);
    expect(g.count).toBe(before);
    g.reset();
    expect([g.count, g.near, g.seen, g.level]).toEqual([0, 0, 0, 0]);
  });
  it("eases `seen` up with nearness while in view, down when it is not, and clears on reset", () => {
    const g = new Gaze();
    g.step(0.1, false, 20, true);
    expect(g.seen).toBeGreaterThan(0);
    expect(g.seen).toBeLessThan(0.1);
    run(g, 12, false, 14, true);
    expect(g.seen).toBeGreaterThan(0.99);
    run(g, 12, false, 14, false);
    expect(g.seen).toBeLessThan(0.01);
    run(g, 2, false, 14, true);
    g.reset();
    expect([g.seen, g.near, g.level]).toEqual([0, 0, 0]);
  });
  it("barely shows a monster in view at the far limit, and more as it nears", () => {
    const far = new Gaze();
    run(far, 15, false, 48, true);
    expect(far.level).toBeLessThan(0.01);
    const mid = new Gaze();
    run(mid, 15, false, 32, true);
    const close = new Gaze();
    run(close, 15, false, 14, true);
    expect(mid.level).toBeGreaterThan(far.level);
    expect(close.level).toBeGreaterThan(mid.level);
    expect(close.level).toBeCloseTo(0.22, 2);
  });
  it("comes on over about a second when the monster appears close, and never steps", () => {
    const g = new Gaze();
    let last = 0, worst = 0;
    for (let t = 0; t < 4; t += 1 / 60) {
      g.step(1 / 60, false, 10, true);
      worst = Math.max(worst, g.level - last);
      last = g.level;
      if (Math.abs(t - 1) < 0.01) expect(g.level).toBeGreaterThan(0.05);
    }
    expect(worst).toBeLessThan(0.22 / 60 / 1.3 + 1e-6);
  });
  it("hands over from the soft stage to the looking stage without a snap, then reaches 1 at three seconds", () => {
    const g = new Gaze();
    run(g, 12, false, 20, true);
    const before = g.level;
    g.step(0.05, true, 20, true);
    expect(g.level - before).toBeLessThanOrEqual(0.7 * 0.05 + 1e-9);
    run(g, 0.4, true, 20, true);
    expect(g.level).toBeGreaterThanOrEqual(0.35);
    run(g, 3, true, 20, true);
    expect(g.level).toBe(1);
    expect(g.dead).toBe(true);
  });
  it("falls back to the soft stage, not to nothing, after looking away with the monster still in view", () => {
    const g = new Gaze();
    run(g, 2, true, 14, true);
    run(g, 12, false, 14, true);
    expect(g.count).toBe(0);
    expect(g.level).toBeCloseTo(0.22, 2);
  });
  it("sees the monster out to the distance it is drawn at, on the whole frame, and not through the town", () => {
    const town = { blocked: () => false };
    const centre = pinholeView({ x: 0, y: 1.7, z: 0 }, 0, 0, 1, 16 / 9);
    expect(seesIt(town, centre, 0, 0, 45)).toBe(true);
    expect(seesIt(town, centre, 0, 0, 60)).toBe(false);
    // The outer edge of the frame, which `looksAt` leaves out, still counts.
    const edge = pinholeView({ x: 0, y: 1.7, z: 0 }, 0.72, 0, 1, 16 / 9);
    expect(seesIt(town, edge, 0, 0, 12)).toBe(true);
    expect(seesIt({ blocked: () => true }, centre, 0, 0, 45)).toBe(false);
  });
  it("does not count a figure in the outer edge of the picture", () => {
    const town = { blocked: () => false };
    const centre = pinholeView({ x: 0, y: 1.7, z: 0 }, 0, 0, 1, 16 / 9);
    expect(looksAt(town, centre, 0, 0, 12)).toBe(true);
    // Yaw 0.72 puts the figure at about 0.9 of the half-width: in the frame (1), outside the looked-at 0.7.
    const edge = pinholeView({ x: 0, y: 1.7, z: 0 }, 0.72, 0, 1, 16 / 9);
    expect(looksAt(town, edge, 0, 0, 12)).toBe(false);
    expect(looksAt({ blocked: () => true }, centre, 0, 0, 12)).toBe(false);
  });
});
