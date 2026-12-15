/**
 * The mine's scare as a machine (`game/forest/mineScare/sequence.ts`): the phases in order, the cues in order (creak, creak, zip, sting), the figure changing only while the lamps are at the dark, FAR timing out, the silence, the hit's length and its one sting at any step size,
 * a reset from any phase, the reduced-motion version falling smoothly, and that `step` makes nothing (a heap test, proven able to fail).
 */
import { readFileSync } from "node:fs";
import v8 from "node:v8";
import vm from "node:vm";
import { PerformanceObserver, constants } from "node:perf_hooks";
import { describe, expect, it } from "vitest";
import { DIM } from "../../src/game/forest/mineScare/failing.js";
import { CUE_CREAK, CUE_STING, CUE_ZIP, FAIL1, FAIL2, FAIL3, FAIL4, FAR, GONE, HIT, HIT_SECONDS, IDLE, NEAR, createSequence, type Sequence } from "../../src/game/forest/mineScare/sequence.js";

type Log = { phases: number[]; cues: number[]; figureChanges: number; badFigure: number; maxT: number; silentFrames: number; levels: number[]; lightFigureChange: boolean };

/** Runs a whole scare at step `dt` with the player walking toward the figure at `speed` m/s from `start` metres (never nearer than 0), until it is idle again or `limit` seconds pass. */
function run(seq: Sequence, dt: number, speed: number, start = 30, limit = 90): Log {
  const log: Log = { phases: [IDLE], cues: [], figureChanges: 0, badFigure: 0, maxT: 0, silentFrames: 0, levels: [], lightFigureChange: false };
  seq.start();
  let dist = start;
  let t = 0;
  let figure = seq.figure();
  while (t < limit) {
    seq.step(dt, dist);
    t += dt;
    dist = Math.max(0, dist - speed * dt);
    if (seq.phase !== log.phases[log.phases.length - 1]) log.phases.push(seq.phase);
    const mask = seq.cues();
    for (const c of [CUE_CREAK, CUE_ZIP, CUE_STING]) if ((mask & (1 << c)) !== 0) log.cues.push(c);
    if (seq.figure() !== figure) {
      log.figureChanges++;
      if (Math.abs(seq.level() - DIM) > 1e-6) log.lightFigureChange = true;
      figure = seq.figure();
    }
    if (seq.silent()) log.silentFrames++;
    log.levels.push(seq.level());
    log.maxT = t;
    if (seq.phase === IDLE) break;
  }
  return log;
}

const ORDER = [IDLE, FAIL1, FAR, FAIL2, NEAR, FAIL3, HIT, FAIL4, GONE, IDLE];

describe("the scare's sequence", () => {
  it("is idle, level 1 and no figure until it is started", () => {
    const s = createSequence(5, false);
    s.step(0.1, 1);
    expect(s.phase).toBe(IDLE);
    expect(s.level()).toBe(1);
    expect(s.figure()).toBe(0);
    expect(s.cue()).toBe(0);
    expect(s.silent()).toBe(false);
  });

  it("walks every phase in order at 60 steps a second with the cues creak, creak, zip, sting, and the figure changes only in the dark", () => {
    for (const seed of [1, 2, 3, 99]) {
      const log = run(createSequence(seed, false), 1 / 60, 1.4);
      expect(log.phases, `seed ${seed}`).toEqual(ORDER);
      expect(log.cues, `seed ${seed}`).toEqual([CUE_CREAK, CUE_CREAK, CUE_ZIP, CUE_STING]);
      expect(log.figureChanges, `seed ${seed}`).toBe(4);
      expect(log.lightFigureChange, `seed ${seed}`).toBe(false);
      expect(log.silentFrames, `seed ${seed}`).toBeGreaterThan(20);
      expect(log.maxT).toBeLessThan(60);
    }
  });

  it("passes through the hit and fires the sting once at 1/15 s and at 0.25 s steps, the figure still changing only in the dark", () => {
    for (const dt of [1 / 15, 0.1, 0.25]) {
      for (const seed of [1, 2, 3]) {
        const log = run(createSequence(seed, false), dt, 1.4);
        expect(log.phases.includes(HIT), `dt ${dt} seed ${seed}`).toBe(true);
        expect(log.cues.filter((c) => c === CUE_STING).length, `dt ${dt} seed ${seed}`).toBe(1);
        expect(log.cues.filter((c) => c === CUE_ZIP).length, `dt ${dt} seed ${seed}`).toBe(1);
        expect(log.cues.filter((c) => c === CUE_CREAK).length, `dt ${dt} seed ${seed}`).toBe(2);
        expect(log.lightFigureChange, `dt ${dt} seed ${seed}`).toBe(false);
        expect(log.phases[log.phases.length - 1], `dt ${dt} seed ${seed}`).toBe(IDLE);
      }
    }
    // Even one enormous step passes through the hit and fires the sting once, and ends idle without a stuck figure.
    const s = createSequence(4, false);
    s.start();
    let stings = 0;
    for (let i = 0; i < 20; i++) {
      s.step(2, 0);
      if ((s.cues() & (1 << CUE_STING)) !== 0) stings++;
    }
    expect(stings).toBe(1);
    expect(s.phase).toBe(IDLE);
    expect(s.figure()).toBe(0);
  });

  it("holds the lamps at 1 and the figure in the light, in FAR, NEAR, HIT and after", () => {
    const s = createSequence(7, false);
    s.start();
    for (let i = 0; i < 6000 && s.phase !== FAR; i++) s.step(1 / 60, 40);
    expect(s.phase).toBe(FAR);
    expect(s.figure()).toBe(1);
    expect(s.level()).toBe(1);
    expect(s.cue()).toBe(CUE_CREAK);
    s.step(1 / 60, 40);
    expect(s.cue()).toBe(0);
    s.step(1 / 60, 7.9);
    expect(s.phase).toBe(FAIL2);
    for (let i = 0; i < 6000 && s.phase !== HIT; i++) s.step(1 / 60, 3);
    expect(s.phase).toBe(HIT);
    expect(s.cue()).toBe(CUE_STING);
    expect(s.level()).toBe(1);
    expect(s.figure()).toBe(3);
    expect(s.silent()).toBe(true);
    s.step(1 / 60, 3);
    expect(s.cue()).toBe(0);
    const before = s.phase;
    let hitTime = 1 / 60;
    while (s.phase === before) {
      s.step(1 / 60, 3);
      hitTime += 1 / 60;
      expect(s.level()).toBe(s.phase === HIT ? 1 : s.level());
    }
    expect(hitTime).toBeGreaterThan(HIT_SECONDS - 0.02);
    expect(hitTime).toBeLessThan(HIT_SECONDS + 0.04);
    expect(s.phase).toBe(FAIL4);
  });

  it("times FAR out at 25 s if the player never approaches, and NEAR at 1.2 s", () => {
    const s = createSequence(8, false);
    s.start();
    for (let i = 0; i < 6000 && s.phase !== FAR; i++) s.step(1 / 60, 40);
    let t = 0;
    while (s.phase === FAR && t < 40) {
      s.step(1 / 60, 40);
      t += 1 / 60;
    }
    expect(t).toBeGreaterThan(24.9);
    expect(t).toBeLessThan(25.1);
    for (let i = 0; i < 6000 && s.phase !== NEAR; i++) s.step(1 / 60, 40);
    expect(s.phase).toBe(NEAR);
    expect(s.figure()).toBe(2);
    t = 0;
    while (s.phase === NEAR && t < 5) {
      s.step(1 / 60, 40);
      t += 1 / 60;
    }
    expect(t).toBeGreaterThan(1.18);
    expect(t).toBeLessThan(1.25);
    expect(s.phase).toBe(FAIL3);
  });

  it("goes from NEAR at once when the player comes within 5 m", () => {
    const s = createSequence(9, false);
    s.start();
    for (let i = 0; i < 6000 && s.phase !== NEAR; i++) s.step(1 / 60, 7);
    s.step(0.01, 4.9);
    expect(s.phase).toBe(FAIL3);
  });

  it("ends FAIL3 with 0.45 s of the dark in full silence, the zip 0.32 s before it", () => {
    const s = createSequence(10, false);
    s.start();
    for (let i = 0; i < 6000 && s.phase !== FAIL3; i++) s.step(1 / 60, 3);
    expect(s.phase).toBe(FAIL3);
    let silentFrom = -1;
    let zipAt = -1;
    let t = 0;
    let silent = 0;
    while (s.phase === FAIL3) {
      s.step(1 / 60, 3);
      t += 1 / 60;
      if ((s.cues() & (1 << CUE_ZIP)) !== 0) zipAt = t;
      if (s.silent() && s.phase === FAIL3) {
        if (silentFrom < 0) silentFrom = t;
        silent++;
        expect(s.level()).toBeCloseTo(DIM, 6);
      }
    }
    expect(silentFrom).toBeGreaterThan(0);
    expect(silent / 60).toBeGreaterThan(0.4);
    expect(silent / 60).toBeLessThan(0.5);
    expect(silentFrom - zipAt).toBeGreaterThan(0.29);
    expect(silentFrom - zipAt).toBeLessThan(0.36);
  });

  it("returns to idle with level 1 and no figure from a reset in any phase, and can be started again", () => {
    for (let stopAfter = 1; stopAfter < 900; stopAfter += 13) {
      const s = createSequence(11, false);
      s.start();
      for (let i = 0; i < stopAfter; i++) s.step(1 / 60, i < 400 ? 40 : 3);
      s.reset();
      expect(s.phase).toBe(IDLE);
      expect(s.level()).toBe(1);
      expect(s.figure()).toBe(0);
      expect(s.silent()).toBe(false);
      s.step(0.5, 1);
      expect(s.phase).toBe(IDLE);
      s.start();
      expect(s.phase).toBe(FAIL1);
    }
    // Mid-hit in particular.
    const s = createSequence(12, false);
    s.start();
    for (let i = 0; i < 20000 && s.phase !== HIT; i++) s.step(1 / 60, 3);
    s.step(0.1, 3);
    expect(s.phase).toBe(HIT);
    s.reset();
    expect([s.phase, s.level(), s.figure(), s.silent()]).toEqual([IDLE, 1, 0, false]);
  });

  it("draws a different run each time it is started, and the same run for the same seed", () => {
    const a = run(createSequence(1, false), 1 / 60, 1.4).levels.join(",");
    const b = run(createSequence(2, false), 1 / 60, 1.4).levels.join(",");
    const a2 = run(createSequence(1, false), 1 / 60, 1.4).levels.join(",");
    expect(a).not.toBe(b);
    expect(a).toBe(a2);
    const s = createSequence(3, false);
    const first: number[] = [];
    const second: number[] = [];
    s.start();
    for (let i = 0; i < 40; i++) {
      s.step(1 / 60, 40);
      first.push(s.level());
    }
    s.reset();
    s.start();
    for (let i = 0; i < 40; i++) {
      s.step(1 / 60, 40);
      second.push(s.level());
    }
    expect(first.join(",")).not.toBe(second.join(","));
  });

  it("calm: the same phases, cues and dark, and every failing only falls (the rises are the returns)", () => {
    const s = createSequence(13, true);
    s.start();
    const phases: number[] = [IDLE];
    const cues: number[] = [];
    let prev = 1;
    let t = 0;
    let figure = 0;
    while (s.phase !== IDLE || t === 0) {
      s.step(1 / 60, 40);
      t += 1 / 60;
      if (s.phase !== phases[phases.length - 1]) {
        phases.push(s.phase);
        prevRise = false;
      }
      for (const c of [CUE_CREAK, CUE_ZIP, CUE_STING]) if ((s.cues() & (1 << c)) !== 0) cues.push(c);
      const inFailing = s.phase === FAIL1 || s.phase === FAIL2 || s.phase === FAIL3 || s.phase === FAIL4;
      const l = s.level();
      if (inFailing) {
        // A rise while it is a failing: only the return at its end, never a flicker: so a rise is never followed by a fall within the same phase.
        if (l < prev - 1e-9) expect(prevRise, `t ${t}`).toBe(false);
        prevRise = l > prev + 1e-9;
      } else {
        prevRise = false;
      }
      if (s.figure() !== figure) {
        figure = s.figure();
        expect(l).toBeCloseTo(DIM, 6);
      }
      prev = l;
      if (t > 90) break;
    }
    expect(phases).toEqual(ORDER);
    expect(cues).toEqual([CUE_CREAK, CUE_CREAK, CUE_ZIP, CUE_STING]);
  });
});

let prevRise = false;

describe("the sequence, in the heap", () => {
  const SOURCE = readFileSync(new URL("../../src/game/forest/mineScare/sequence.ts", import.meta.url), "utf8");
  it("has a step with no object, array or closure made in it (source)", () => {
    for (const name of ["advance", "levelMilli", "events", "fire", "enter"]) {
      const at = SOURCE.search(new RegExp(`\\n {2}(private )?${name}\\(`));
      expect(at, name).toBeGreaterThan(0);
      const open = SOURCE.indexOf("{\n", at);
      const body = SOURCE.slice(open, SOURCE.indexOf("\n  }\n", open)).replace(/\/\/.*$/gm, "");
      expect(body.length, name).toBeGreaterThan(40);
      for (const re of [/\bnew\b/, /=>/, /\.\.\./, /`/, /(=|return|\(|,|:|\?)\s*\[/, /\.(map|filter|slice|concat|push|forEach)\(/]) expect(body, `${name} ${String(re)}`).not.toMatch(re);
    }
    const m = /\n {2}advance\(\): void \{/.exec(SOURCE);
    expect(m).not.toBeNull();
    const open = SOURCE.indexOf("{\n", (m as RegExpExecArray).index);
    const close = SOURCE.indexOf("\n  }\n", open);
    const body = SOURCE.slice(open, close).replace(/\/\/.*$/gm, "");
    for (const re of [/\bnew\b/, /=>/, /\.\.\./, /`/, /(=|return|\(|,|:|\?)\s*\[/, /\.(map|filter|slice|concat|push|forEach)\(/]) expect(body, String(re)).not.toMatch(re);
  });

  v8.setFlagsFromString("--expose_gc");
  v8.setFlagsFromString("--no-turbo-inlining");
  const gcNow = vm.runInNewContext("gc") as () => void;

  async function cost(runIt: (n: number) => number, n: number): Promise<{ grew: number; minors: number }> {
    let minors = 0;
    const watch = new PerformanceObserver((list) => {
      for (const e of list.getEntries()) if ((e as unknown as { detail?: { kind?: number } }).detail?.kind === constants.NODE_PERFORMANCE_GC_MINOR) minors++;
    });
    watch.observe({ entryTypes: ["gc"] });
    gcNow();
    await new Promise((r) => setImmediate(r));
    watch.takeRecords();
    minors = 0;
    const before = v8.getHeapStatistics().used_heap_size;
    const sink = runIt(n);
    const grew = v8.getHeapStatistics().used_heap_size - before;
    await new Promise((r) => setImmediate(r));
    for (const e of watch.takeRecords()) if ((e as unknown as { detail?: { kind?: number } }).detail?.kind === constants.NODE_PERFORMANCE_GC_MINOR) minors++;
    watch.disconnect();
    if (sink === 0.123) throw new Error("unreachable");
    return { grew, minors };
  }
  const KEEP: unknown[] = new Array(64).fill(null);
  const SEQ = createSequence(21, false);

  function loop(mutant: boolean, dt: number): (n: number) => number {
    return (n) => {
      let sink = 0;
      for (let i = 0; i < n; i++) {
        // Runs the whole scare over and over: a run is about 20 s, so 1/30 s steps give a restart every 600 or so.
        if (SEQ.phase === IDLE) SEQ.start();
        SEQ.io[0] = dt;
        SEQ.io[1] = (i % 900) < 450 ? 20 : 3;
        SEQ.advance();
        sink += SEQ.levelMilli() + SEQ.figure() + SEQ.cue() + (SEQ.silent() ? 1 : 0);
        if (mutant) KEEP[i & 63] = i + 0.5;
      }
      return sink;
    };
  }

  it("allocates nothing in 300,000 steps within a phase", async () => {
    const runIt = loop(false, 1e-6);
    for (let r = 0; r < 8; r++) await cost(runIt, 100_000);
    const o = await cost(runIt, 300_000);
    expect(o.minors, `grew ${(o.grew / 1e6).toFixed(3)} MB`).toBe(0);
    expect(o.grew).toBeLessThan(0.5e6);
  }, 300_000);

  it("makes only the curves' own garbage over whole scares: under 8 KB a scare, which is 4 draws, none of it in a frame's step", async () => {
    // A curve is drawn on entering a failing phase (four a scare), once and not per frame.
    const runIt = loop(false, 1 / 30);
    let scares = 0;
    const counted = (n: number): number => {
      const before = SEQ.runs();
      const r = runIt(n);
      scares += SEQ.runs() - before;
      return r;
    };
    for (let r = 0; r < 8; r++) await cost(counted, 100_000);
    scares = 0;
    const o = await cost(counted, 300_000);
    expect(scares).toBeGreaterThan(100);
    expect(o.grew / scares, `grew ${(o.grew / 1e6).toFixed(3)} MB over ${scares} scares`).toBeLessThan(8000);
  }, 300_000);

  it("would see an allocation (a mutant that boxes a number per step fails)", async () => {
    const runIt = loop(true, 1e-6);
    for (let r = 0; r < 4; r++) await cost(runIt, 100_000);
    const o = await cost(runIt, 300_000);
    expect(o.grew >= 0.5e6 || o.minors > 0).toBe(true);
  }, 300_000);
});
