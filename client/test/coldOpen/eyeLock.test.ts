import { describe, it, expect } from "vitest";
import { EyeLock, ESCAPE, LOCK_SECONDS, LOSE } from "../../src/game/coldOpen/eyeLock.js";

const base = { at: { x: 0, z: 0 }, red: false, eye: { x: 5, z: 5 }, covered: false, clear: false };
const run = (l: EyeLock, secs: number, over: object = {}, dt = 0.05) => {
  for (let t = 0; t < secs - 1e-9; t += dt) l.step(dt, { ...base, ...over });
};

describe("EyeLock", () => {
  it("locks the moment the player is in red, and not before", () => {
    const l = new EyeLock();
    l.step(0.1, base);
    expect(l.locked).toBe(false);
    l.step(0.1, { ...base, red: true });
    expect(l.locked && l.seeing).toBe(true);
    expect(l.from).toEqual({ x: 0, z: 0 });
  });
  it("dies at exactly two seconds of unbroken sight", () => {
    const l = new EyeLock();
    l.step(0.05, { ...base, red: true });
    run(l, 1.9);
    expect(l.dead).toBe(false);
    expect(l.count).toBeCloseTo(1.95, 6);
    run(l, 0.05);
    expect(l.dead).toBe(true);
    expect(l.count).toBe(LOCK_SECONDS);
    expect(l.stress).toBe(1);
  });
  it("cover at 1.5 s, held, ends the lock after 0.6 s and the count drains at half pace", () => {
    const l = new EyeLock();
    l.step(0.05, { ...base, red: true });
    run(l, 1.45);
    expect(l.count).toBeCloseTo(1.5, 6);
    run(l, 0.55, { covered: true });
    expect(l.locked).toBe(true);
    run(l, 0.1, { covered: true });
    expect(l.locked).toBe(false);
    expect(l.lost).toBeGreaterThan(1.9);
    const c = l.count;
    expect(c).toBeCloseTo(1.5 - LOSE / 2 - 0.025, 6);
    run(l, 1, { covered: true });
    expect(l.count).toBeCloseTo(c - 0.5, 6);
    expect(l.dead).toBe(false);
  });
  it("10 m from the lock point breaks sight; 9.9 m does not, and it is 10 m, not 12 (a sprint from standing leaves about half a second to react)", () => {
    const a = new EyeLock(); a.step(0.05, { ...base, red: true });
    a.step(0.05, { ...base, at: { x: ESCAPE - 0.1, z: 0 } });
    expect(a.seeing).toBe(true);
    const b = new EyeLock(); b.step(0.05, { ...base, red: true });
    b.step(0.05, { ...base, at: { x: ESCAPE, z: 0 } });
    expect(b.seeing).toBe(false);
    expect(ESCAPE).toBe(10);
  });
  it("re-entering red with 1.2 s on the count dies 0.8 s later", () => {
    const l = new EyeLock();
    l.step(0.05, { ...base, red: true });
    run(l, 1.15);
    expect(l.count).toBeCloseTo(1.2, 6);
    run(l, 1.2, { covered: true });
    expect(l.locked).toBe(false);
    const c = l.count;
    l.step(0.05, { ...base, red: true });
    run(l, 2 - c - 0.05 - 0.1);
    expect(l.dead).toBe(false);
    run(l, 0.2);
    expect(l.dead).toBe(true);
  });
  it("a lantern clears everything", () => {
    const l = new EyeLock();
    l.step(0.05, { ...base, red: true });
    run(l, 1);
    l.step(0.05, { ...base, clear: true });
    expect([l.locked, l.count, l.dead, l.lost]).toEqual([false, 0, false, 0]);
  });
  it("a step of 0 changes nothing", () => {
    const l = new EyeLock();
    l.step(0.05, { ...base, red: true });
    run(l, 0.5);
    const before = JSON.stringify(l);
    l.step(0, { ...base, covered: true });
    l.step(0, { ...base, clear: true });
    expect(JSON.stringify(l)).toBe(before);
  });
  it("a long step cannot skip the lock's end or over-count", () => {
    const l = new EyeLock();
    l.step(0.5, { ...base, red: true });
    expect(l.count).toBeCloseTo(0.5, 6);
    l.step(0.7, { ...base, covered: true });
    expect(l.locked).toBe(false);
    expect(l.count).toBeCloseTo(0.5 - 0.35, 6);
    const m = new EyeLock();
    m.step(5, { ...base, red: true });
    expect(m.dead).toBe(true);
    expect(m.count).toBe(LOCK_SECONDS);
  });
});
