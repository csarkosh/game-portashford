import { describe, expect, it } from "vitest";
import { gazeState } from "../../src/game/coldOpen/gazeLook.js";
import { gazeGrade } from "../../src/game/coldOpen/walkView.js";

/** The picture's distortion for the looking count: soft from nearness, harder the longer the monster is looked at. */
describe("the looking count on the screen", () => {
  it("shows nothing at zero", () => {
    expect(gazeState(0, 0, false)).toBeNull();
    expect(gazeState(-1, 0, false)).toBeNull();
    expect(gazeState(0, 0, true)).toBeNull();
  });

  it("grows with the count", () => {
    const at = (i: number) => gazeState(i, 0, false)!;
    const levels = [0.1, 0.4, 0.7, 1];
    for (const k of ["edge", "snow", "split"] as const) {
      for (let j = 1; j < levels.length; j++) expect(at(levels[j]!)[k] ?? 0).toBeGreaterThan(at(levels[j - 1]!)[k] ?? 0);
    }
    const top = at(1);
    expect([top.edge, top.snow, top.split]).toEqual([0.55, 0.18, 0.0125]);
  });

  it("shows the soft stage as visible snow, with no split or tear", () => {
    const soft = gazeState(0.22, 0, false)!;
    expect(soft.snow).toBeCloseTo(0.0864, 4);
    expect(soft.split).toBeUndefined();
    expect(soft.tear).toBeUndefined();
  });

  it("tears only past half way", () => {
    const frames = Array.from({ length: 300 }, (_, f) => f);
    expect(frames.some((f) => gazeState(0.5, f, false)!.tear === true)).toBe(false);
    expect(frames.some((f) => gazeState(0.9, f, false)!.tear === true)).toBe(true);
  });

  it("is the same for the same frame", () => {
    for (let f = 0; f < 60; f++) expect(gazeState(0.9, f, false)).toEqual(gazeState(0.9, f, false));
  });

  it("under reduced flashing only darkens the edges", () => {
    for (let f = 0; f < 300; f++) {
      const s = gazeState(1, f, true)!;
      expect(s.edge).toBe(0.7);
      expect(s.snow ?? 0).toBe(0);
      expect(s.split ?? 0).toBe(0);
      expect(s.tear).toBeUndefined();
    }
  });

  it("splits and tears nothing while the monster is only near (seen 0), and splits a little when it is in view (seen 1)", () => {
    for (const level of [0.05, 0.15, 0.22]) {
      for (let f = 0; f < 300; f++) {
        for (const extra of [undefined, { seen: 0 }]) {
          const s = gazeState(level, f, false, extra)!;
          expect(s.split).toBeUndefined();
          expect(s.tear).toBeUndefined();
          expect(s.edge!).toBeGreaterThan(0);
          expect(s.snow!).toBeGreaterThan(0);
        }
      }
    }
    for (let f = 0; f < 300; f++) expect(gazeState(0.22, f, false, { seen: 1 })!.split).toBeCloseTo(2 / 960, 3);
    const tears = Array.from({ length: 600 }, (_, f) => gazeState(0.22, f, false, { seen: 1 })!.tear === true).filter(Boolean).length;
    expect(tears).toBeGreaterThan(0);
    expect(tears).toBeLessThan(150);
    expect(gazeState(0.25, 0, false)!.split!).toBeGreaterThan(0);
  });

  it("has no floor: every part starts at 0 and grows continuously through the soft stage", () => {
    const parts = (l: number, calm = false) => {
      const s = gazeState(l, 7, calm, { seen: 1 }) ?? {};
      return [s.edge ?? 0, s.snow ?? 0, s.split ?? 0];
    };
    for (const calm of [false, true]) {
      expect(parts(0, calm)).toEqual([0, 0, 0]);
      for (const v of parts(0.005, calm)) expect(v).toBeLessThan(0.004);
      for (let l = 0; l < 0.22; l += 0.005) {
        const a = parts(l, calm), b = parts(l + 0.005, calm);
        for (let k = 0; k < 3; k++) {
          expect(b[k]! - a[k]!).toBeGreaterThanOrEqual(-1e-9);
          expect(b[k]! - a[k]!).toBeLessThan(0.006);
        }
      }
    }
  });

  it("a burst alone splits, snows and tears, with no edge, and rises with the burst", () => {
    const at = (b: number, f = 0) => gazeState(0, f, false, { burst: b })!;
    expect(at(1)).not.toBeNull();
    expect(at(1).edge ?? 0).toBe(0);
    expect(at(1).split!).toBeCloseTo(14 / 960, 3);
    expect(at(0.2).split!).toBeLessThan(at(0.6).split!);
    expect(at(0.2).snow!).toBeLessThan(at(0.6).snow!);
    expect(at(1).snow!).toBeCloseTo(0.6 * 0.5, 9);
    const n = (b: number) => Array.from({ length: 300 }, (_, f) => at(b, f).tear === true).filter(Boolean).length;
    expect(n(0.1)).toBeGreaterThan(0);
    expect(n(1)).toBe(300);
    expect(n(0.1)).toBeLessThan(n(0.6));
    expect(gazeState(0, 0, false, { burst: 0 })).toBeNull();
  });

  it("a burst on top of the count keeps the count's edge and never lowers its split or snow", () => {
    const base = gazeState(1, 0, false)!, b = gazeState(1, 0, false, { burst: 0.5 })!;
    expect(b.edge).toBe(base.edge);
    expect(b.split!).toBeGreaterThanOrEqual(base.split!);
    expect(b.snow!).toBeGreaterThanOrEqual(base.snow!);
    expect([base.edge, base.snow, base.split]).toEqual([0.55, 0.18, 0.0125]);
  });

  it("a burst adds nothing under reduced flashing", () => {
    expect(gazeState(0, 0, true, { burst: 1, seen: 1 })).toBeNull();
    for (let f = 0; f < 60; f++) expect(gazeState(0.5, f, true, { burst: 1, seen: 1 })).toEqual(gazeState(0.5, f, true));
  });

});

describe("the reduced-flashing grade", () => {
  const walk = (o: { gaze?: number; calm?: boolean; frozen?: boolean; won?: boolean }) => ({
    gaze: o.gaze === undefined ? undefined : { level: o.gaze },
    calm: o.calm ?? true,
    frozen: o.frozen ?? false,
    won: o.won ?? false,
  }) as never;

  it("dims and drains the picture with the count", () => {
    const nums = (g: string): number[] => (g.match(/[\d.]+(?=\))/g) ?? []).map(Number);
    expect(nums(gazeGrade(walk({ gaze: 1 })))).toEqual([0.65, expect.closeTo(0.2, 9)]);
    expect(nums(gazeGrade(walk({ gaze: 0.5 })))).toEqual([0.825, expect.closeTo(0.6, 9)]);
    expect(gazeGrade(walk({ gaze: 1 }))).toMatch(/^ brightness\(.+\) saturate\(.+\)$/);
  });

  it("is nothing without a count, in the full variant, at zero, or once the walk is frozen or won", () => {
    expect(gazeGrade(walk({}))).toBe("");
    expect(gazeGrade(walk({ gaze: 0 }))).toBe("");
    expect(gazeGrade(walk({ gaze: 1, calm: false }))).toBe("");
    expect(gazeGrade(walk({ gaze: 1, frozen: true }))).toBe("");
    expect(gazeGrade(walk({ gaze: 1, won: true }))).toBe("");
  });
});
