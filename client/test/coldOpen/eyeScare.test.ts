import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import {
  BLACKS, CALM_STILL_FRAMES, EYE_ANCHOR, EYE_SECONDS, EYE_SOUNDS, FINISH_AT, FINISH_FRAMES, HIT_FRAME, MIRRORED, SILENCE_FRAMES, TOTAL_FRAMES, WARN_FRAMES, checkEyeScore, eyeScore,
} from "../../src/game/coldOpen/eyeScore.js";
import { EYE_CLIP_FRAMES, EYE_COUNT, EYE_STILLS, EYE_BUDGET, createEyeFrames, eyeIndex } from "../../src/game/coldOpen/eyeFrames.js";
import { EyeDeath, showsEyes, type EyeOut } from "../../src/game/coldOpen/eyeScare.js";
import { lockLook } from "../../src/game/coldOpen/lockLook.js";
import { eyeFiles } from "../../src/game/coldOpen/eyeClipFiles.js";
import { SCARE_FPS, type ScareLook } from "../../src/game/scare/score.js";
import { frameSize, type ClipFrames } from "../../src/game/scare/frames.js";
import type { ScareSurface } from "../../src/game/scare/layers.js";

const src = (name: string): string => readFileSync(new URL(`../../src/game/coldOpen/${name}`, import.meta.url), "utf8");

const full = eyeScore().full[0]!, calm = eyeScore().calm[0]!;
const at = (part: typeof full, f: number): ScareLook | null => (f >= part.end ? part.held : (part.looks[f - part.from] ?? null));
const range = (a: number, b: number): number[] => Array.from({ length: b - a }, (_, k) => a + k);
const looks = (part: typeof full, a: number, b: number): (ScareLook | null)[] => range(a, b).map((f) => at(part, f));
/** The index in the eye's list a look shows. */
const pos = (l: ScareLook): number => Math.round(l.clip * (EYE_COUNT - 1));

describe("the death's files hold no drawing and no chance", () => {
  it("is the same every time, with no randomness or clock", () => {
    for (const f of ["lockLook.ts", "eyeScore.ts", "eyeScare.ts", "eyeFrames.ts"]) expect(src(f)).not.toMatch(/Math\.random|Date\.now|performance\.now/);
  });
  it("has no drawn death left: no SVG pictures made for the scare", () => {
    for (const f of ["eyeScore.ts", "eyeScare.ts", "eyeFrames.ts"]) expect(src(f)).not.toMatch(/svg|rasterize|eyeMarkup|ASCENT_RENDERS/i);
  });
});

describe("the score as data", () => {
  it("is sound for the scene and has its calm list", () => {
    expect(checkEyeScore(eyeScore().score)).toEqual([]);
    expect(full.anchor).toBe(EYE_ANCHOR);
    expect(calm.anchor).toBe(EYE_ANCHOR);
    expect(full.from).toBe(0);
  });
  it("is 2.3 s or less from the death to black, and ends on black held", () => {
    expect(EYE_SECONDS).toBeLessThanOrEqual(2.3);
    expect(EYE_SECONDS).toBeGreaterThan(1.8);
    expect(full.end).toBe(TOTAL_FRAMES);
    expect(full.held?.black).toBe(true);
    expect(at(full, TOTAL_FRAMES - 1)?.clip).toBeGreaterThanOrEqual(0);
    expect(at(full, TOTAL_FRAMES - 1)?.solid).toBe(true);
  });
  it("warns for 0.6 to 0.9 s over the live picture: stills screened, the game never replaced", () => {
    expect(WARN_FRAMES / SCARE_FPS).toBeGreaterThanOrEqual(0.6);
    expect(WARN_FRAMES / SCARE_FPS).toBeLessThanOrEqual(0.9);
    const w = looks(full, 0, WARN_FRAMES);
    const shown = w.filter((l): l is ScareLook => l !== null && l.clip >= 0);
    expect(shown.length).toBeGreaterThanOrEqual(7);
    for (const l of shown) {
      expect(l.solid).toBe(false);
      expect(l.static).toBe(0);
      expect(l.black).toBe(false);
      // The sheet's two floating-eye stills, on true black: positions 79 and 80.
      expect([EYE_CLIP_FRAMES, EYE_CLIP_FRAMES + 1]).toContain(pos(l));
    }
    // A single frame, then one three later after another, then a burst of four in a row, each brighter and larger than the last.
    const frames = w.map((l, f) => (l !== null && l.clip >= 0 ? f : -1)).filter((f) => f >= 0);
    expect(frames[0]).toBe(0);
    expect(frames.slice(0, 3)).toEqual([0, 6, 9]);
    expect(frames.slice(3)).toEqual([12, 13, 14, 15]);
    const burst = range(12, 16).map((f) => at(full, f)!);
    for (let k = 1; k < burst.length; k++) {
      expect(burst[k]!.bright).toBeGreaterThan(burst[k - 1]!.bright);
      expect(burst[k]!.scale).toBeGreaterThan(burst[k - 1]!.scale);
    }
    expect(burst.some((l) => l.bands !== null)).toBe(true);
  });
  it("has black single frames 0.2 to 0.3 s apart, silent, the game going on between", () => {
    const blacks = range(0, HIT_FRAME).filter((f) => at(full, f)?.black === true);
    expect(blacks).toEqual([...BLACKS]);
    for (let k = 1; k < blacks.length; k++) {
      const gap = (blacks[k]! - blacks[k - 1]!) / SCARE_FPS;
      expect(gap).toBeGreaterThanOrEqual(0.2 - 1e-9);
      expect(gap).toBeLessThanOrEqual(0.3);
    }
    for (const f of blacks) expect(at(full, f)!.sounds).toEqual([]);
    // Between them the game's picture, not black (a frame with no look is the game as it is).
    expect(at(full, blacks[0]! + 1)).toBeNull();
  });
  it("holds a silence of 0.3 to 0.45 s straight before the hit: the scene's sound ducked, nothing sounding", () => {
    expect(SILENCE_FRAMES / SCARE_FPS).toBeGreaterThanOrEqual(0.3);
    expect(SILENCE_FRAMES / SCARE_FPS).toBeLessThanOrEqual(0.45);
    for (const l of looks(full, WARN_FRAMES, HIT_FRAME)) {
      expect(l).not.toBeNull();
      expect(l!.duck).toBe(0);
      expect(l!.sounds).toEqual([]);
    }
    expect(at(full, HIT_FRAME)!.duck).toBe(-1);
    // The warnings' sounds stop before it begins.
    expect(looks(full, 0, WARN_FRAMES).some((l) => l !== null && l.sounds.length > 0)).toBe(true);
    // The hit is the capture's own, on the first frame of the finish.
    expect(at(full, HIT_FRAME)!.sounds.map((s) => s.name)).toEqual(["impact"]);
  });
  it("finishes in about a second, full frame, never played straight: runs of 5 to 7, gaps of static, a mirrored frame, black at the end", () => {
    expect(FINISH_FRAMES / SCARE_FPS).toBeGreaterThanOrEqual(0.9);
    expect(FINISH_FRAMES / SCARE_FPS).toBeLessThanOrEqual(1.2);
    const f = looks(full, HIT_FRAME, TOTAL_FRAMES);
    expect(f.every((l) => l !== null)).toBe(true);
    // Every frame is either the footage on black (the game not seen) or the patterned static, none of the game.
    for (const l of f as ScareLook[]) expect(l.solid || l.pattern >= 0).toBe(true);
    // Runs of footage between gaps.
    const runs: number[] = [];
    let n = 0;
    for (const l of f as ScareLook[]) {
      if (l.solid && !l.mirror) n++;
      else { if (n > 0) runs.push(n); n = 0; }
    }
    if (n > 0) runs.push(n);
    expect(runs).toEqual([5, 6, 6, 6]);
    for (const r of runs) { expect(r).toBeGreaterThanOrEqual(5); expect(r).toBeLessThanOrEqual(7); }
    // The gaps are patterned static: the first six frames, a shorter one.
    const gaps = f.map((l) => l!.pattern >= 0);
    expect(gaps.slice(FINISH_AT.gap1 - HIT_FRAME, FINISH_AT.crowd - HIT_FRAME)).toEqual(new Array(6).fill(true));
    expect(gaps.filter(Boolean).length).toBeGreaterThanOrEqual(8);
    // One mirrored frame.
    const mirrored = (f as ScareLook[]).filter((l) => l.mirror);
    expect(mirrored).toHaveLength(1);
    expect(pos(mirrored[0]!)).toBe(MIRRORED);
    // The dart is jumped between positions (never in order), the crowd and the bark are the sheet's full-frame stills, and every run jumps in scale.
    const dart = looks(full, FINISH_AT.dart, FINISH_AT.gap1) as ScareLook[];
    const dartPos = dart.map(pos);
    expect(dartPos.every((p, k) => k === 0 || p !== dartPos[k - 1])).toBe(true);
    expect([...dartPos].sort((a, b) => a - b)).not.toEqual(dartPos);
    expect(new Set(looks(full, FINISH_AT.crowd, FINISH_AT.mirror).map((l) => pos(l!)))).toEqual(new Set([EYE_CLIP_FRAMES + 2]));
    expect(new Set(looks(full, FINISH_AT.bark, FINISH_AT.gap2).map((l) => pos(l!)))).toEqual(new Set([EYE_CLIP_FRAMES + 3]));
    const crowdScales = looks(full, FINISH_AT.crowd, FINISH_AT.mirror).map((l) => l!.scale);
    expect(Math.max(...crowdScales) - Math.min(...crowdScales)).toBeGreaterThanOrEqual(0.25);
    const crowdLight = looks(full, FINISH_AT.crowd, FINISH_AT.mirror).map((l) => l!.bright);
    expect(Math.max(...crowdLight) - Math.min(...crowdLight)).toBeGreaterThanOrEqual(0.6);
    // It ends on the lunge's last frames, the clip's own (the pupil filling the frame), then a hard cut to black.
    const lunge = looks(full, FINISH_AT.lunge, TOTAL_FRAMES).map((l) => pos(l!));
    expect(lunge[lunge.length - 1]).toBe(EYE_CLIP_FRAMES - 1);
    expect(lunge.every((p) => p >= 60 && p < EYE_CLIP_FRAMES)).toBe(true);
    expect(at(full, TOTAL_FRAMES)!.black).toBe(true);
  });
  it("is silent in the gaps' picture but for the capture's cuts: a crack on each later run's first frame", () => {
    const names = (f: number): string[] => at(full, f)!.sounds.map((s) => s.name);
    for (const f of [FINISH_AT.crowd, FINISH_AT.bark, FINISH_AT.lunge]) expect(names(f)).toEqual(["crack"]);
    expect(Array.from(new Set(looks(full, 0, TOTAL_FRAMES).flatMap((l) => l?.sounds.map((s) => s.name) ?? [])))).toEqual(expect.arrayContaining(["tear", "crackle", "impact", "crack"]));
    for (const l of looks(full, 0, TOTAL_FRAMES)) for (const s of l?.sounds ?? []) expect(EYE_SOUNDS).toContain(s.name);
  });
  it("has a calm variant with no flashing cue: one still, dimmed, held, then black", () => {
    expect(CALM_STILL_FRAMES / SCARE_FPS).toBeGreaterThanOrEqual(0.5);
    const c = looks(calm, 0, CALM_STILL_FRAMES) as ScareLook[];
    expect(new Set(c.map((l) => l.clip)).size).toBe(1);
    for (const l of c) {
      expect(l.solid).toBe(true);
      expect(l.opacity).toBeLessThan(1);
      expect(l.tint).toBeNull();
      expect(l.bands).toBeNull();
      expect(l.static).toBe(0);
      expect(l.pattern).toBe(-1);
      expect(l.split).toBe(0);
      expect(l.snow).toBe(0);
      expect(l.edge).toBe(0);
      expect(l.black).toBe(false);
      expect(l.mirror).toBe(false);
      expect(l.scale).toBe(1);
      expect(l.dx).toBe(0);
    }
    expect(calm.held?.black).toBe(true);
    expect(calm.end).toBe(CALM_STILL_FRAMES);
    // Only the hit, once, whole (the sound takes the calm drop).
    expect(c.flatMap((l) => l.sounds.map((s) => s.name))).toEqual(["impact"]);
    // Smooth: the picture comes in and goes out, and no two neighbouring frames (nor the last and the held black) differ by more than 0.15 of opacity.
    const o = [0, ...c.map((l) => l.opacity), 0];
    for (let i = 1; i < o.length; i++) expect(Math.abs(o[i]! - o[i - 1]!)).toBeLessThanOrEqual(0.15);
    expect(Math.max(...o)).toBeCloseTo(0.7, 6);
    expect(c[0]!.opacity).toBeLessThan(0.15 + 1e-9);
  });
  it("the capture's picture of the figure is the footage: every shown frame has a position in the eye's own list", () => {
    for (const l of looks(full, 0, TOTAL_FRAMES)) if (l !== null && (l.solid || (!l.black && l.pattern < 0 && l.clip >= 0))) {
      expect(pos(l)).toBeGreaterThanOrEqual(0);
      expect(pos(l)).toBeLessThan(EYE_COUNT);
    }
    expect(eyeIndex(0)).toBe(0);
    expect(eyeIndex(EYE_COUNT - 1)).toBe(1);
  });
});

describe("the walk's blackout holds the scare", () => {
  it("is longer than the scare and the return falls inside the finish", async () => {
    const { EYE_BLACKOUT, DEATH_BLACKOUT } = await import("../../src/game/coldOpen/walkHome.js");
    expect(EYE_BLACKOUT).toBeGreaterThan(EYE_SECONDS);
    const returnAt = EYE_BLACKOUT - 0.75;
    expect(returnAt * SCARE_FPS).toBeGreaterThanOrEqual(HIT_FRAME);
    expect(returnAt * SCARE_FPS).toBeLessThan(TOTAL_FRAMES);
    expect(DEATH_BLACKOUT).toBe(1.85);
  });
  it("is the eyes' only", () => {
    const s = src("walkHome.ts");
    expect(s).toContain('killer === "eyes" ? EYE_BLACKOUT : DEATH_BLACKOUT');
  });
});

describe("which death it is", () => {
  it("is for the lock's death in the Ascent only", () => {
    expect(showsEyes(true, "eyes")).toBe(true);
    expect(showsEyes(true, "stare")).toBe(false);
    expect(showsEyes(true, null)).toBe(false);
    expect(showsEyes(false, "eyes")).toBe(false);
  });
  it("is made only in the Ascent (with no footage where the files do not ship); the stare's death keeps their path", () => {
    const side = src("coldSide.ts");
    expect(side).toContain("if (!hooks.journey) return null;");
    expect(side).toContain("files === null ? noFootage()");
    expect(side).toContain("eyes !== null && eyes.plays && showsEyes(true, walk.killer)");
    expect(side).toContain("sound?.coldImpact(walk.calm)");
    expect(side).toContain("(eyes === null || eyes.ready)");
    expect(side).not.toMatch(/ASCENT_RENDERS|EyePicture|coldEyes/);
  });
  it("finds both files in the repository, and nothing where either is absent", () => {
    const files = eyeFiles();
    expect(files).not.toBeNull();
    expect(files!.clip).toMatch(/ascent\.eye/);
    expect(files!.sheet).toMatch(/ascent\.eyes/);
  });
});

/** A clip's frames as the shared decoder would leave them, a unit a step, standing in for the video. */
function fakeClip(opts: { count?: number; width?: number; height?: number; failAt?: number } = {}): ClipFrames & { steps: number } {
  const count = opts.count ?? EYE_CLIP_FRAMES;
  let decoded = 0, steps = 0, failed = false;
  return {
    get steps() { return steps; },
    step() { steps++; if (opts.failAt !== undefined && decoded >= opts.failAt) failed = true; else if (decoded < count) decoded++; },
    image: (i) => (i < decoded ? ({ clip: i } as unknown as CanvasImageSource) : null),
    count, get decoded() { return decoded; }, width: opts.width ?? 560, height: opts.height ?? 316,
    get failed() { return failed; }, dispose() { decoded = 0; },
  };
}

vi.mock("../../src/game/scare/frames.js", async (orig) => {
  const real = await orig<typeof import("../../src/game/scare/frames.js")>();
  return { ...real, createClipFrames: (url: string, deps: { budget?: number }) => (globalThis as { __fakeClip?: (u: string, d: { budget?: number }) => ClipFrames }).__fakeClip!(url, deps) };
});

const sheetOf = (w = 1920, h = 1072) => async () => ({ width: w, height: h }) as unknown as CanvasImageSource & { width: number; height: number };
function fakeCanvas() {
  const draws: number[][] = [];
  const canvas = (w: number, h: number) => ({ canvas: { w, h } as unknown as CanvasImageSource, ctx: { drawImage: (...a: unknown[]) => draws.push(a.slice(1) as number[]) } as unknown as CanvasRenderingContext2D });
  return { canvas, draws };
}

describe("the footage's frames", () => {
  const make = (clip: ClipFrames, sheet = sheetOf(), cv = fakeCanvas()) => {
    // The real clip keeps its frames at the size the budget it is given allows: the fake is sized the same way from the 560 x 316 file.
    (globalThis as { __fakeClip?: unknown }).__fakeClip = (_u: string, deps: { budget?: number }) => {
      if (clip.width === 560 && clip.height === 316) Object.assign(clip, frameSize(560, 316, EYE_CLIP_FRAMES, deps.budget));
      return clip;
    };
    return { frames: createEyeFrames({ clip: "c", sheet: "s" }, { doc: {} as Document, sheet, canvas: cv.canvas }), cv };
  };
  const settle = async (): Promise<void> => { for (let i = 0; i < 6; i++) await Promise.resolve(); };

  it("is one list of 83: the clip's 79 frames, then the sheet's four stills cut to the clip's size", async () => {
    const clip = fakeClip();
    const { frames, cv } = make(clip);
    expect(frames.count).toBe(EYE_COUNT);
    expect(EYE_COUNT).toBe(EYE_CLIP_FRAMES + EYE_STILLS);
    for (let i = 0; i < 100; i++) { frames.step(); await settle(); }
    expect(frames.decoded).toBe(EYE_COUNT);
    expect(frames.failed).toBe(false);
    expect(frames.image(0)).not.toBeNull();
    expect(frames.image(EYE_CLIP_FRAMES + 3)).not.toBeNull();
    expect(frames.image(EYE_COUNT)).toBeNull();
    expect(cv.draws).toHaveLength(4);
    // The cells of a 1920 x 1072 sheet, each cut to the clip's shape and drawn at its size.
    expect(cv.draws.map((d) => [d[0]! > 900 ? 1 : 0, d[1]! > 500 ? 1 : 0, d[4], d[5], d[6], d[7]])).toEqual([[0, 0, 0, 0, 420, 238], [1, 0, 0, 0, 420, 238], [0, 1, 0, 0, 420, 238], [1, 1, 0, 0, 420, 238]]);
    expect(frames.width).toBe(420);
    expect(frames.height).toBe(238);
    frames.dispose();
    expect(frames.image(0)).toBeNull();
  });
  it("is kept at three quarters of the file's size, 420 x 238, on every tier: 79 frames are 31.6 MB and all 83 are 33.2 MB, under 35 MB (full size was 55.9 MB and 58.7 MB)", () => {
    const kept = frameSize(560, 316, EYE_COUNT, EYE_BUDGET);
    expect(kept).toEqual({ width: 420, height: 238 });
    expect(kept.width * kept.height * 4 * EYE_CLIP_FRAMES).toBeLessThan(60e6);
    expect(kept.width * kept.height * 4 * EYE_COUNT).toBeLessThan(35e6);
    expect(560 * 316 * 4 * EYE_COUNT).toBeGreaterThan(EYE_BUDGET);
  });
  it("fails where the clip is not 79 frames long, or the sheet is not the sheet", async () => {
    const wrong = make(fakeClip({ count: 78 }));
    wrong.frames.step();
    expect(wrong.frames.failed).toBe(true);
    const bad = make(fakeClip(), sheetOf(1000, 500));
    for (let i = 0; i < 5; i++) { bad.frames.step(); await settle(); }
    expect(bad.frames.failed).toBe(true);
    const broken = make(fakeClip({ failAt: 3 }));
    for (let i = 0; i < 6; i++) broken.frames.step();
    expect(broken.frames.failed).toBe(true);
  });
});

/** A layer that records what it is shown. */
function fakeLayer(): ScareSurface & { shown: (readonly [ScareLook, CanvasImageSource | null])[]; cleared: number; warms: boolean[]; disposed: boolean } {
  const l = {
    shown: [] as (readonly [ScareLook, CanvasImageSource | null])[], cleared: 0, warms: [] as boolean[], disposed: false,
    show(look: ScareLook, img: CanvasImageSource | null) { l.shown.push([look, img]); },
    clear() { l.cleared++; },
    size() {}, fit() {}, warm(on: boolean) { l.warms.push(on); }, composite() {},
    dispose() { l.disposed = true; },
  };
  return l as unknown as ReturnType<typeof fakeLayer>;
}
function fakeOut() {
  const played: [string, number, boolean][] = [];
  const ducks: [number, number | undefined][] = [];
  const out: EyeOut = {
    sounds: Object.fromEntries(EYE_SOUNDS.map((n) => [n, (level: number, calm: boolean) => played.push([n, level, calm])])),
    duck: (share, holdFor) => ducks.push([share, holdFor]),
  };
  return { out, played, ducks };
}
/** The footage whole, standing in. */
function wholeFrames(): ClipFrames {
  let decoded = 0;
  return {
    step() { if (decoded < EYE_COUNT) decoded++; }, image: (i) => ({ i }) as unknown as CanvasImageSource,
    count: EYE_COUNT, get decoded() { return decoded; }, width: 560, height: 316, failed: false, dispose() {},
  };
}

describe("the death as it plays", () => {
  it("is ready only once all the footage is decoded and the layers are warmed: nothing is left for the moment of death", () => {
    const layer = fakeLayer(), { out } = fakeOut();
    const d = new EyeDeath(wholeFrames(), out, layer);
    expect(d.ready).toBe(false);
    expect(d.plays).toBe(false);
    let steps = 0;
    while (!d.ready && steps < 500) { d.load(); steps++; }
    expect(d.ready).toBe(true);
    expect(d.plays).toBe(true);
    expect(steps).toBeGreaterThanOrEqual(EYE_COUNT);
    // The layers were shown once, then hidden again, before any death.
    expect(layer.warms).toEqual([true, false]);
    expect(layer.shown).toHaveLength(0);
  });
  it("gives up, ready and not playing, where the footage fails: the death is the black it was", () => {
    const frames = wholeFrames();
    (frames as { failed: boolean }).failed = true;
    const layer = fakeLayer();
    const d = new EyeDeath(frames, fakeOut().out, layer);
    // Warmed all the same: the lock's red and edges are drawn on the layers.
    for (let k = 0; k < 5; k++) d.load();
    expect(d.ready).toBe(true);
    expect(d.plays).toBe(false);
    expect(layer.warms).toEqual([true, false]);
  });
  it("draws each frame's look with the footage it names, once, and plays the sounds of the frames passed", () => {
    const layer = fakeLayer(), { out, played, ducks } = fakeOut();
    const d = new EyeDeath(wholeFrames(), out, layer);
    for (let k = 0; k < 400 && !d.ready; k++) d.load();
    for (let f = 0; f <= TOTAL_FRAMES + 3; f++) d.step((f + 0.2) / SCARE_FPS);
    // One drawing a frame (the looks with nothing show nothing: the layer is cleared there).
    expect(layer.shown.length + layer.cleared).toBe(TOTAL_FRAMES + 4);
    // The hit once, whole; the warnings' tears; the cracks of the runs.
    const names = played.map((p) => p[0]);
    expect(names.filter((n) => n === "impact")).toHaveLength(1);
    expect(names.filter((n) => n === "crack")).toHaveLength(3);
    expect(names.filter((n) => n === "tear")).toHaveLength(7);
    expect(played.find((p) => p[0] === "impact")![2]).toBe(false);
    // The scene's sound is held down for the silence, and given back whole at once at the hit.
    expect(ducks[0]![0]).toBe(0);
    expect(ducks[0]![1]).toBeGreaterThan(SILENCE_FRAMES / SCARE_FPS - 0.01);
    expect(ducks[0]![1]).toBeLessThan(SILENCE_FRAMES / SCARE_FPS + 0.2);
    expect(ducks[1]).toEqual([1, 0]);
    expect(ducks).toHaveLength(2);
    // The footage a look names is the one handed to the layer.
    const dart = layer.shown.find(([l]) => l.solid && l.clip >= 0)!;
    expect((dart[1] as unknown as { i: number }).i).toBe(pos(dart[0]));
    // Ended on black held.
    expect(layer.shown.at(-1)![0].black).toBe(true);
  });
  it("loses no sound to a slow frame, and plays a name once a frame at its loudest", () => {
    const layer = fakeLayer(), { out, played } = fakeOut();
    const d = new EyeDeath(wholeFrames(), out, layer);
    for (let k = 0; k < 400 && !d.ready; k++) d.load();
    // Ten frames a second: every third score frame is landed on.
    for (let t = 0; t < EYE_SECONDS + 0.5; t += 0.1) d.step(t);
    const names = played.map((p) => p[0]);
    expect(names.filter((n) => n === "impact")).toHaveLength(1);
    expect(names.filter((n) => n === "crack")).toHaveLength(3);
    // The burst's four tears and crackles fall in two screen frames at most: a name once a screen frame.
    expect(names.filter((n) => n === "tear").length).toBeLessThanOrEqual(7);
    expect(names.filter((n) => n === "tear").length).toBeGreaterThanOrEqual(5);
  });
  it("plays the calm part, chosen as the death begins and kept, with the hit marked calm", () => {
    const layer = fakeLayer(), { out, played } = fakeOut();
    const d = new EyeDeath(wholeFrames(), out, layer);
    for (let k = 0; k < 400 && !d.ready; k++) d.load();
    d.step(0, true);
    d.step(0.4, false);
    for (let t = 0.5; t < 1.2; t += 1 / 30) d.step(t, false);
    expect(played).toEqual([["impact", 1, true]]);
    expect(layer.shown.every(([l]) => l.static === 0 && l.pattern < 0 && l.bands === null)).toBe(true);
    expect(layer.shown.at(-1)![0].black).toBe(true);
  });
  it("gives the scene's sound back and clears the layer when the death ends or the session goes, and plays again whole on the next death", () => {
    const layer = fakeLayer(), { out, played, ducks } = fakeOut();
    const d = new EyeDeath(wholeFrames(), out, layer);
    for (let k = 0; k < 400 && !d.ready; k++) d.load();
    d.step(20.5 / SCARE_FPS);
    expect(ducks).toEqual([[0, expect.any(Number)]]);
    d.step(-1);
    expect(ducks.at(-1)).toEqual([1, 0]);
    expect(layer.cleared).toBeGreaterThan(0);
    const before = played.length;
    for (let f = 0; f <= HIT_FRAME; f++) d.step((f + 0.2) / SCARE_FPS);
    expect(played.length).toBeGreaterThan(before);
    expect(played.filter((p) => p[0] === "impact")).toHaveLength(1);
    d.step(25 / SCARE_FPS);
    d.dispose();
    expect(ducks.at(-1)).toEqual([1, 0]);
    expect(layer.disposed).toBe(true);
    const n = layer.shown.length;
    d.step(1);
    expect(layer.shown.length).toBe(n);
  });
});

describe("the lock's look on the death's surface", () => {
  const ready = (): { d: EyeDeath; layer: ReturnType<typeof fakeLayer> } => {
    const layer = fakeLayer();
    const d = new EyeDeath(wholeFrames(), fakeOut().out, layer);
    for (let k = 0; k < 400 && !d.ready; k++) d.load();
    return { d, layer };
  };
  const held = (clip = -1, edge = 0.5, snow = 0): ScareLook => lockLook({ stress: 0.5, phase: clip >= 0 ? 0.01 : 0.6, level: 1, whole: true, calm: false }) ?? ({ edge, snow } as ScareLook);

  it("draws the look it is handed with the footage frame it names, and nothing for none", () => {
    const { d, layer } = ready();
    const glimpse = held(1);
    expect(glimpse.clip).toBeGreaterThanOrEqual(0);
    d.hold(glimpse);
    expect(layer.shown).toHaveLength(1);
    expect((layer.shown[0]![1] as unknown as { i: number }).i).toBe(Math.round(glimpse.clip * (EYE_COUNT - 1)));
    d.hold(null);
    expect(layer.cleared).toBe(1);
    d.hold(null);
    expect(layer.cleared).toBe(1);
  });
  it("draws a steady look once and not again until it changes, and every glimpse frame (its snow is new each frame)", () => {
    const { d, layer } = ready();
    const steady = held();
    d.hold(steady);
    d.hold(steady);
    d.hold(steady);
    expect(layer.shown).toHaveLength(1);
    d.hold(held(1));
    d.hold(held(1));
    expect(layer.shown).toHaveLength(3);
  });
  it("draws nothing before the layers are warmed", () => {
    const layer = fakeLayer();
    const d = new EyeDeath(wholeFrames(), fakeOut().out, layer);
    d.hold(held());
    expect(layer.shown).toHaveLength(0);
  });
  it("is taken over by the death at its first frame: the lock's last look, then the death's, and the lock's look is ignored while the death is on", () => {
    const { d, layer } = ready();
    const last = lockLook({ stress: 1, phase: 5.5, level: 1, whole: true, calm: false })!;
    d.hold(last);
    expect(layer.shown.at(-1)![0]).toBe(last);
    d.step(0.2 / SCARE_FPS);
    const first = eyeScore().full[0]!.looks[0]!;
    expect(layer.shown.at(-1)![0]).toBe(first);
    const n = layer.shown.length, c = layer.cleared;
    d.hold(last);
    d.hold(null);
    expect([layer.shown.length, layer.cleared]).toEqual([n, c]);
  });
  it("starts clean on a retry: the death's end clears the surface, and the next lock draws its own look from nothing", () => {
    const { d, layer } = ready();
    d.step(0.2 / SCARE_FPS);
    d.step(-1);
    expect(layer.cleared).toBeGreaterThan(0);
    const n = layer.shown.length;
    const look = held();
    d.hold(look);
    expect(layer.shown).toHaveLength(n + 1);
    expect(layer.shown.at(-1)![0]).toBe(look);
    // A death that follows begins from its own first frame, and the same hold is ignored once more.
    d.step(0.2 / SCARE_FPS);
    expect(layer.shown.at(-1)![0]).toBe(eyeScore().full[0]!.looks[0]);
  });
  it("shows a lock with no footage (tint and edge alone) all the same", () => {
    const frames = wholeFrames();
    (frames as { failed: boolean }).failed = true;
    const layer = fakeLayer();
    const d = new EyeDeath(frames, fakeOut().out, layer);
    for (let k = 0; k < 5; k++) d.load();
    d.hold(lockLook({ stress: 0.6, phase: 0.02, level: 1, whole: d.plays, calm: false }));
    expect(layer.shown).toHaveLength(1);
    expect(layer.shown[0]![0].clip).toBe(-1);
    expect(layer.shown[0]![1]).toBeNull();
    expect(layer.shown[0]![0].tint).not.toBeNull();
  });
  it("is wired: the walk view hands the lock's look to the death's surface, and the scene gives it the death", () => {
    expect(src("coldSide.ts")).toContain("hooks.journey?.score(), !!hooks.journey, eyes ?? undefined)");
    expect(src("walkView.ts")).toContain("this.lockScreen?.hold(");
    expect(src("walkView.ts")).not.toMatch(/lockFrame|LockFrame|frameScale/);
  });
});
