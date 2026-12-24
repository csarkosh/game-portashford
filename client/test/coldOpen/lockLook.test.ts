import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  EDGE_HIGH, EDGE_LOW, GLIMPSE_AT, GLIMPSE_BRIGHT, GLIMPSE_OPACITY, HELD_BRIGHT, GLIMPSE_SCALE, GLIMPSE_SNOW, LOCK_TINT, TEAR_FROM, glimpseOn, glimpseWidth, lockEdge, lockLook,
} from "../../src/game/coldOpen/lockLook.js";
import { DUB_AT, FADE_IN, FADE_OUT, LockBeat, beatRate } from "../../src/game/coldOpen/lockPulse.js";
import { EYE_COUNT, eyeIndex } from "../../src/game/coldOpen/eyeFrames.js";
import { CALM_CLIP } from "../../src/game/coldOpen/eyeScore.js";
import { checkScore, type ScareLook, type ScareState } from "../../src/game/scare/score.js";

const on = (o: Partial<Parameters<typeof lockLook>[0]> = {}): ScareLook | null => lockLook({ stress: 0.5, phase: 0.5, level: 1, whole: true, calm: false, ...o });
const glimpsed = (l: ScareLook | null): boolean => l !== null && l.clip >= 0;

/** A lock held at (or ramped through) a stress, stepped at `fps`, giving each screen frame's look and the beat's phase. */
function run(seconds: number, fps: number, stressAt: (t: number) => number, calm = false, whole = true): { t: number; look: ScareLook | null; phase: number }[] {
  const beat = new LockBeat(), out: { t: number; look: ScareLook | null; phase: number }[] = [];
  const dt = 1 / fps;
  for (let k = 0; k < Math.round(seconds * fps); k++) {
    const stress = stressAt(k * dt);
    beat.step(stress, dt, calm);
    out.push({ t: (k + 1) * dt, look: lockLook({ stress, phase: beat.phase, level: beat.level, whole, calm, dt }), phase: beat.phase });
  }
  return out;
}
const lookAt = (stress: number, phase: number, extra: Partial<Parameters<typeof lockLook>[0]> = {}): ScareLook | null => on({ stress, phase, ...extra });

describe("the lock's held look", () => {
  it("is the picture turned a deep red with its edges darkened, on every frame of the lock, off a glimpse too", () => {
    expect(LOCK_TINT).toBe("#b0101c");
    for (const s of [0.05, 0.3, 0.7, 1]) for (const p of [0.1, 0.5, 0.9, 3.6]) {
      const l = lookAt(s, p)!;
      expect(l.tint).toBe(LOCK_TINT);
      expect(l.edge).toBeGreaterThan(0);
    }
  });
  it("narrows with stress: the edge rises smoothly from 0.2 to 0.9", () => {
    expect(lockEdge(0)).toBeCloseTo(0.2);
    expect(lockEdge(1)).toBeCloseTo(0.9);
    expect([EDGE_LOW, EDGE_HIGH]).toEqual([0.2, 0.9]);
    let prev = -1;
    for (let k = 0; k <= 100; k++) {
      const e = lockEdge(k / 100);
      expect(e).toBeGreaterThan(prev);
      if (prev >= 0) expect(e - prev).toBeLessThan(0.0071 + 1e-9);
      prev = e;
    }
    expect(lookAt(1, 0.6)!.edge).toBeCloseTo(0.9, 2);
  });
  it("never switches on and off with the beat: the tint is on every frame of a run from 0 to death, at 60, 30 and 20 frames a second", () => {
    for (const fps of [60, 30, 20]) {
      const frames = run(2, fps, (t) => Math.min(1, 0.01 + t / 2));
      const shown = frames.filter((f) => f.t > FADE_IN + 0.05);
      expect(shown.length).toBeGreaterThan(10);
      for (const f of shown) expect(f.look?.tint).toBe(LOCK_TINT);
      // And the edge moves only with the stress: no frame differs from its neighbour by more than the stress's own step.
      for (let i = 1; i < shown.length; i++) expect(Math.abs(shown[i]!.look!.edge - shown[i - 1]!.look!.edge)).toBeLessThan(0.03);
    }
  });
  it("is nothing before the lock and after its fade", () => {
    expect(on({ level: 0 })).toBeNull();
    expect(on({ level: 0, stress: 0 })).toBeNull();
  });
});

describe("the held frames are light enough to see the street", () => {
  it("raises the picture's own light by 1.04 (stress 0) to 1.1 (stress 1), steady across the beat, so the red is not darker than the night it covers", () => {
    expect(HELD_BRIGHT).toEqual([1.04, 1.1]);
    for (const p of [0.6, 0.9, 3.7]) {
      expect(lookAt(0.001, p)!.bright).toBeCloseTo(1.04, 2);
      expect(lookAt(1, p)!.bright).toBeCloseTo(1.1, 2);
      expect(lookAt(0.5, p)!.light).not.toBeNull();
    }
    for (const p of [0.6, 0.9, 3.7]) expect(lookAt(0.5, p)!.bright).toBe(lookAt(0.5, 0.6)!.bright);
  });
  it("is the same off a glimpse whether or not the footage is whole (the red and edge alone)", () => {
    expect(lookAt(0.5, 0.6, { whole: false })!.bright).toBe(lookAt(0.5, 0.6)!.bright);
  });
});

describe("the glimpse on each lub", () => {
  it("is the eye's footage screened over the picture, with snow, its position one that stares at the viewer", () => {
    const l = lookAt(0.5, 0.01)!;
    expect(glimpsed(l)).toBe(true);
    expect(l.solid).toBe(false);
    expect(l.black).toBe(false);
    expect(l.static).toBe(0);
    expect(l.snow).toBeGreaterThan(0);
    // Dimmed so the game is seen under it, the less the lower the stress.
    expect(l.bright).toBeGreaterThan(GLIMPSE_BRIGHT[0]);
    expect(l.bright).toBeLessThan(GLIMPSE_BRIGHT[1]);
    expect(lookAt(0.001, 0.001)!.bright).toBeCloseTo(GLIMPSE_BRIGHT[0], 2);
    expect(lookAt(1, 0.001)!.bright).toBeCloseTo(GLIMPSE_BRIGHT[1], 6);
    expect(GLIMPSE_AT).toContain(CALM_CLIP);
    expect(GLIMPSE_AT.length).toBeGreaterThanOrEqual(3);
    expect(Math.round(l.clip * (EYE_COUNT - 1))).toBeLessThan(79);
  });
  it("steps through the stares beat by beat, so it is never the same picture twice running", () => {
    const seen = [0, 1, 2, 3, 4, 5, 6, 7].map((lub) => lookAt(0.5, lub + 0.01)!.clip);
    for (let i = 1; i < seen.length; i++) expect(seen[i]).not.toBe(seen[i - 1]);
    expect(new Set(seen).size).toBe(GLIMPSE_AT.length);
    expect(seen.slice(0, 4)).toEqual(GLIMPSE_AT.map(eyeIndex));
  });
  it("is dearer with stress: opacity 0.25 to 0.7, scale 1 to 1.6, snow 0.1 to 0.35", () => {
    const lo = lookAt(0, 0.001, {})!, hi = lookAt(1, 0.001)!;
    // At stress 0 the lock is not on (no glimpse); the least a lock has is the first sliver of stress.
    expect(lo.clip).toBe(-1);
    const a = lookAt(0.001, 0.001)!, b = lookAt(0.5, 0.001)!;
    expect(a.opacity).toBeCloseTo(GLIMPSE_OPACITY[0], 2);
    expect(a.scale).toBeCloseTo(GLIMPSE_SCALE[0], 2);
    expect(a.snow).toBeCloseTo(GLIMPSE_SNOW[0], 2);
    expect(hi.opacity).toBeCloseTo(GLIMPSE_OPACITY[1], 6);
    expect(hi.scale).toBeCloseTo(GLIMPSE_SCALE[1], 6);
    expect(hi.snow).toBeCloseTo(GLIMPSE_SNOW[1], 6);
    expect(b.opacity).toBeGreaterThan(a.opacity);
    expect(hi.opacity).toBeGreaterThan(b.opacity);
    expect(b.scale).toBeGreaterThan(a.scale);
    expect(hi.scale).toBeGreaterThan(b.scale);
    expect(hi.snow).toBeGreaterThan(b.snow);
  });
  it("is torn only past stress 0.7", () => {
    expect(TEAR_FROM).toBe(0.7);
    expect(lookAt(0.7, 0.001)!.bands).toBeNull();
    expect(lookAt(0.71, 0.001)!.bands).not.toBeNull();
    expect(lookAt(1, 0.001)!.bands).not.toBeNull();
    expect(lookAt(0.5, 0.7)!.bands).toBeNull();
  });
  it("is a cut in and a cut out: the opacity is the stress's own, never eased within the glimpse, and the next frame has none", () => {
    const frames = run(3, 60, () => 0.6);
    const ops = frames.filter((f) => glimpsed(f.look)).map((f) => f.look!.opacity);
    expect(ops.length).toBeGreaterThan(0);
    for (const o of ops) expect(o).toBeCloseTo(GLIMPSE_OPACITY[0] + (GLIMPSE_OPACITY[1] - GLIMPSE_OPACITY[0]) * 0.6, 6);
    for (const f of frames) if (!glimpsed(f.look)) expect(f.look?.clip ?? -1).toBe(-1);
  });
  it("lasts one frame at the lowest stress and more as it rises, at 30 frames a second, and never into the dub", () => {
    const len = (s: number): number => {
      let longest = 0, now = 0;
      for (const f of run(4, 30, () => s, false)) { now = glimpsed(f.look) ? now + 1 : 0; longest = Math.max(longest, now); }
      return longest;
    };
    expect(len(0.001)).toBe(1);
    expect(len(0.3)).toBe(2);
    expect(len(0.5)).toBe(3);
    expect(len(0.5)).toBeGreaterThan(len(0.001));
    for (const s of [0.001, 0.25, 0.5, 0.75, 1]) expect(len(s)).toBeLessThanOrEqual(4);
    // The room before the dub holds it to under 3 score frames at death.
    expect(len(1)).toBeLessThanOrEqual(3);
    expect(glimpseWidth(1)).toBeLessThan(DUB_AT);
  });
  it("is never on the dub (the second beat), at any stress and 60, 30 and 20 frames a second", () => {
    for (const fps of [60, 30, 20]) for (const s of [0.001, 0.2, 0.5, 0.8, 1]) {
      for (const f of run(5, fps, () => s)) {
        const p = f.phase - Math.floor(f.phase);
        if (glimpsed(f.look)) expect(p).toBeLessThan(DUB_AT);
      }
    }
    expect(glimpseOn(1, 0.3)).toBe(false);
    expect(glimpseOn(0.5, DUB_AT + 0.01)).toBe(false);
    expect(glimpseOn(0.5, 0.02)).toBe(true);
  });
  it("never has more than three onsets in any one second, at any stress, at 60, 30 and 20 frames a second", () => {
    const stresses: ((t: number) => number)[] = [0.001, 0.1, 0.3, 0.5, 0.7, 0.9, 1].map((s) => () => s);
    stresses.push((t) => Math.min(1, t / 2), (t) => Math.min(1, 0.2 + t / 3));
    for (const fps of [60, 30, 20]) for (const stressAt of stresses) {
      const frames = run(8, fps, stressAt);
      const onsets: number[] = [];
      let was = false;
      for (const f of frames) {
        const now = glimpsed(f.look);
        if (now && !was) onsets.push(f.t);
        was = now;
      }
      expect(onsets.length).toBeGreaterThan(5);
      for (let i = 0; i + 3 < onsets.length; i++) expect(onsets[i + 3]! - onsets[i]!).toBeGreaterThanOrEqual(1);
    }
    // The most there can be: 170 a minute is 2.83 lubs a second.
    expect(beatRate(1) / 60).toBeLessThan(3);
  });
  it("has one glimpse a lub at every frame rate: never missed at 20 frames a second", () => {
    const frames = run(6, 20, () => 0.001);
    let was = false, onsets = 0;
    for (const f of frames) { const now = glimpsed(f.look); if (now && !was) onsets++; was = now; }
    // Lubs from the 2nd to the 6th second at 60 a minute; the first beat is the frame coming up.
    expect(onsets).toBeGreaterThanOrEqual(5);
  });
  it("is left out while the frame comes up or goes: the first beat of the fade in and the whole fade out show the red alone", () => {
    expect(glimpsed(on({ level: 0.5, phase: 0.01 }))).toBe(false);
    expect(on({ level: 0.5, phase: 0.01 })?.tint).toBe(LOCK_TINT);
    const frames = run(1, 60, (t) => (t < 0.2 ? 0.5 : 0));
    for (const f of frames.filter((x) => x.t > 0.2)) expect(glimpsed(f.look)).toBe(false);
  });
});

describe("the fade out", () => {
  it("takes the edge away over FADE_OUT with the lock gone, no pop, and the red until it is done", () => {
    const beat = new LockBeat();
    for (let i = 0; i < 120; i++) beat.step(0.5, 1 / 60, false);
    const dt = 1 / 60;
    let prev = lockLook({ stress: 0, phase: beat.phase, level: beat.level, whole: true, calm: false, dt })!.edge, steps = 0, last: ScareLook | null = null;
    for (; steps < 200; steps++) {
      beat.step(0, dt, false);
      const l = lockLook({ stress: 0, phase: beat.phase, level: beat.level, whole: true, calm: false, dt });
      if (l === null) break;
      expect(l.tint).toBe(LOCK_TINT);
      expect(prev - l.edge).toBeLessThan(0.05);
      prev = l.edge;
      last = l;
    }
    expect(steps * dt).toBeGreaterThan(FADE_OUT - 0.05);
    expect(steps * dt).toBeLessThan(FADE_OUT + 0.05);
    expect(last!.edge).toBeLessThan(0.05);
  });
});

describe("the calm variant", () => {
  it("is the red and the edge alone, with no clip, snow, tear, split, static or pattern", () => {
    for (const s of [0.001, 0.3, 0.7, 1]) for (const p of [0.001, 0.02, 0.1, 0.5, 4.01]) {
      const l = lookAt(s, p, { calm: true })!;
      expect(l.tint).toBe(LOCK_TINT);
      expect(l.clip).toBe(-1);
      expect([l.snow, l.split, l.static]).toEqual([0, 0, 0]);
      expect([l.bands, l.pattern, l.solid, l.black, l.mirror]).toEqual([null, -1, false, false, false]);
      expect([l.opacity, l.scale, l.dx, l.dy]).toEqual([1, 1, 0, 0]);
    }
  });
  it("changes with nothing of the beat: the same stress at any phase is the same look, and only the stress moves the edge", () => {
    for (const s of [0.2, 0.6, 1]) {
      const looks = [0, 0.01, 0.1, 0.28, 0.5, 0.99, 7.3].map((p) => lookAt(s, p, { calm: true })!);
      for (const l of looks) expect([l.tint, l.edge, l.clip, l.snow, l.bright, l.light]).toEqual([looks[0]!.tint, looks[0]!.edge, looks[0]!.clip, looks[0]!.snow, looks[0]!.bright, looks[0]!.light]);
    }
    const frames = run(4, 60, () => 0.5, true).filter((f) => f.t > 0.3);
    expect(new Set(frames.map((f) => f.look!.edge)).size).toBe(1);
    const rise = run(2, 60, (t) => Math.min(1, 0.01 + t / 2), true).filter((f) => f.t > 0.3).map((f) => f.look!.edge);
    for (let i = 1; i < rise.length; i++) expect(rise[i]!).toBeGreaterThanOrEqual(rise[i - 1]!);
  });
});

describe("where the footage is absent or failed", () => {
  it("is the full variant without glimpses: the red and the edge alone, and the edge as the full variant has it", () => {
    for (const s of [0.001, 0.5, 1]) for (const p of [0.001, 0.02, 3.01]) {
      const l = lookAt(s, p, { whole: false })!;
      expect(l.tint).toBe(LOCK_TINT);
      expect(l.clip).toBe(-1);
      expect(l.snow).toBe(0);
      expect(l.bands).toBeNull();
      expect(l.edge).toBeCloseTo(lockEdge(s), 2);
    }
  });
});

describe("what the layers accept", () => {
  it("every look it draws is a state the scare's own checks pass (a held red with edges, a glimpse over it)", () => {
    const states = (l: ScareLook): ScareState => ({ tint: l.tint!, edge: l.edge, ...(l.clip >= 0 ? { clip: l.clip, opacity: l.opacity, scale: l.scale, snow: l.snow, ...(l.bands ? { tear: true } : {}) } : {}) });
    const cues = [lookAt(0.5, 0.6)!, lookAt(0.5, 0.01)!, lookAt(0.9, 0.01)!].map((l, k) => ({ at: k, states: [states(l)] }));
    expect(checkScore({ sections: [{ name: "x", anchor: "a", cues }], calm: [{ name: "x", anchor: "a", cues: [{ at: 0, states: [{ tint: LOCK_TINT, edge: 0.5 }] }] }] })).toEqual([]);
  });
  it("is pure: no clock and no chance in the file, and the old drawn frame is gone", () => {
    const text = readFileSync(new URL("../../src/game/coldOpen/lockLook.ts", import.meta.url), "utf8");
    expect(text).not.toMatch(/Math\.random|Date\.now|performance\.now/);
    expect(text).not.toMatch(/svg/i);
  });
});
