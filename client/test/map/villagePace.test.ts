/** The index's pace (`mapVillages.ts` `VillagePace`): the start delay, the gap after an answer (longer on the low tier or a touch device), held back while the far keeper asks, the home table built only after a few `later`s, and every window of the reach known in bounded time. */
import { describe, expect, it } from "vitest";
import { rowOf } from "../../src/game/map/villageRow.js";
import { village } from "../villages/highwayCensus.js";
import { BUILD_AFTER, STILL_FOR, STILL_SPEED, type Activity, INDEX_GAP_MS, INDEX_GAP_SLOW_MS, INDEX_REACH, INDEX_START_MS, WINDOW, createVillageIndex, type VillageLink, type VillagePace, type VillageReply } from "../../src/game/map/mapVillages.js";

function fakeLink() {
  const asks: { seed: number; w: number; build: boolean; at: number }[] = [];
  let listener: ((m: VillageReply) => void) | null = null;
  const t = { now: 0 };
  const link: VillageLink = {
    ask(seed, w, build) {
      asks.push({ seed, w, build: build === true, at: t.now });
      return true;
    },
    listen(f) {
      listener = f;
    },
  };
  return { link, asks, t, answer: (seed: number, w: number): void => listener?.({ op: "villagesOf", seed, w, rows: [], ms: 600 }), answerRows: (seed: number, w: number, rows: readonly unknown[]): void => listener?.({ op: "villagesOf", seed, w, rows, ms: 1 }), later: (seed: number, w: number): void => listener?.({ op: "villagesLater", seed, w }) };
}

const store = { getItem: () => null, setItem: () => undefined };
const make = (f: ReturnType<typeof fakeLink>, pace: VillagePace) => createVillageIndex({ link: f.link, store, key: "k", stamp: "s", pace });
const calm: VillagePace = { slow: () => false, busy: () => false };

/** Steps the index every 0.1 s from `from` to `to` (seconds), answering each ask `op` seconds after it was made. */
function run(f: ReturnType<typeof fakeLink>, idx: ReturnType<typeof make>, from: number, to: number, op = 0.6): void {
  const pending: { w: number; at: number }[] = [];
  let seen = f.asks.length;
  for (let t = from; t <= to + 1e-9; t += 0.1) {
    f.t.now = t;
    for (let i = pending.length - 1; i >= 0; i--) {
      if ((pending[i] as { at: number }).at <= t) {
        f.answer(1, (pending[i] as { w: number }).w);
        pending.splice(i, 1);
      }
    }
    idx.step(1, 100, t);
    while (seen < f.asks.length) pending.push({ w: (f.asks[seen++] as { w: number }).w, at: t + op });
  }
}

describe("the index's pace", () => {
  it("makes no ask before INDEX_START_MS after its first frame, and asks at it", () => {
    const f = fakeLink();
    const idx = make(f, calm);
    run(f, idx, 100, 100 + INDEX_START_MS / 1000 - 0.2);
    expect(f.asks).toHaveLength(0);
    run(f, idx, 100 + INDEX_START_MS / 1000 - 0.1, 100 + INDEX_START_MS / 1000 + 0.2);
    expect(f.asks.length).toBeGreaterThan(0);
    expect((f.asks[0] as { at: number }).at).toBeGreaterThanOrEqual(100 + INDEX_START_MS / 1000 - 1e-6);
  });

  for (const [name, slow, gap] of [["normally", false, INDEX_GAP_MS], ["on the low tier or a touch device", true, INDEX_GAP_SLOW_MS]] as const) {
    it(`waits INDEX_GAP_MS after an answer before the next ask (${name}: ${gap} ms)`, () => {
      const f = fakeLink();
      const idx = make(f, { slow: () => slow, busy: () => false });
      run(f, idx, 0, 30);
      expect(f.asks.length).toBeGreaterThan(3);
      // Each ask came at least the gap after the answer to the one before it (an answer takes 0.6 s).
      for (let i = 1; i < f.asks.length; i++) expect((f.asks[i] as { at: number }).at - (f.asks[i - 1] as { at: number }).at, `ask ${i}`).toBeGreaterThanOrEqual(0.6 + gap / 1000 - 0.11);
    });
  }

  it("is held back while the far keeper has an ask out, and goes on when it has none", () => {
    const f = fakeLink();
    let busy = true;
    const idx = make(f, { slow: () => false, busy: () => busy });
    run(f, idx, 0, 20);
    expect(f.asks).toHaveLength(0);
    busy = false;
    run(f, idx, 20.1, 21);
    expect(f.asks.length).toBeGreaterThan(0);
  });

  it("tells a worker to build the home table only after BUILD_AFTER answers of later for the window", () => {
    const f = fakeLink();
    const idx = make(f, calm);
    let t = 0;
    idx.step(1, 100, 0);
    for (let i = 0; i <= BUILD_AFTER; i++) {
      t = INDEX_START_MS / 1000 + i * 10;
      f.t.now = t;
      idx.step(1, 100, t);
      const ask = f.asks[f.asks.length - 1] as { seed: number; w: number; build: boolean };
      expect(ask.build, `ask ${i}`).toBe(i >= BUILD_AFTER);
      f.later(ask.seed, ask.w);
      // (The window is asked again after LATER_WAIT, the gap and the start: ten seconds on.)
    }
  });

  it("knows all 11 windows of the reach within 8 s + 11 x (gap + op): about 38 s, 63 s on the slow pace", () => {
    expect(Math.ceil(INDEX_REACH / WINDOW) * 2 + 1).toBe(11);
    for (const [slow, gap] of [[false, INDEX_GAP_MS], [true, INDEX_GAP_SLOW_MS]] as const) {
      const f = fakeLink();
      const idx = make(f, { slow: () => slow, busy: () => false });
      const bound = INDEX_START_MS / 1000 + 11 * (gap / 1000 + 0.6) + 1;
      run(f, idx, 0, bound);
      for (let w = -5; w <= 5; w++) expect(idx.known(w + Math.floor(100 / WINDOW)), `window ${w} (slow ${slow}) by ${bound.toFixed(1)} s`).toBe(true);
    }
  });
});

describe("the index asks the workers only when frames do not matter", () => {
  type Act = (t: number) => Activity;
  /** Like `run`, with the player's activity each step; answers each ask `op` seconds after it. */
  function drive(f: ReturnType<typeof fakeLink>, idx: ReturnType<typeof make>, from: number, to: number, act: Act, op = 0.6): void {
    const pending: { w: number; at: number }[] = [];
    let seen = f.asks.length;
    for (let t = from; t <= to + 1e-9; t += 0.1) {
      f.t.now = t;
      for (let i = pending.length - 1; i >= 0; i--) {
        if ((pending[i] as { at: number }).at <= t) {
          f.answer(1, (pending[i] as { w: number }).w);
          pending.splice(i, 1);
        }
      }
      idx.step(1, 100, t, undefined, act(t));
      while (seen < f.asks.length) pending.push({ w: (f.asks[seen++] as { w: number }).w, at: t + op });
    }
  }
  const moving: Act = () => ({ speed: 29.5, mapOpen: false });
  const parked: Act = () => ({ speed: 0, mapOpen: false });
  const open: Act = () => ({ speed: 0, mapOpen: true });

  it("makes no ask in 600 frames while the player moves with the map closed, past the start delay", () => {
    const f = fakeLink();
    const idx = make(f, calm);
    drive(f, idx, 0, 60, moving);
    expect(f.asks).toHaveLength(0);
    expect(idx.stats()).toMatchObject({ asksMoving: 0, asksMapOpen: 0, asksStill: 0 });
  });

  it("asks again STILL_FOR seconds after the player stops, at the paced gaps", () => {
    const f = fakeLink();
    const idx = make(f, calm);
    drive(f, idx, 0, 60, moving);
    drive(f, idx, 60.1, 60 + STILL_FOR - 0.3, parked);
    expect(f.asks).toHaveLength(0);
    drive(f, idx, 60 + STILL_FOR - 0.2, 70, parked);
    expect(f.asks.length).toBeGreaterThan(0);
    expect((f.asks[0] as { at: number }).at).toBeGreaterThanOrEqual(60 + STILL_FOR - 0.3);
    for (let i = 1; i < f.asks.length; i++) expect((f.asks[i] as { at: number }).at - (f.asks[i - 1] as { at: number }).at, `ask ${i}`).toBeGreaterThanOrEqual(0.6 + INDEX_GAP_MS / 1000 - 0.11);
    expect(idx.stats().asksStill).toBe(f.asks.length);
    expect(STILL_SPEED).toBe(1.5);
  });

  it("goes at full pace with the map open (no gap), and knows all 11 windows within 11 x the op after it is opened, past the start delay", () => {
    const f = fakeLink();
    const idx = make(f, calm);
    drive(f, idx, 0, 20, moving);
    expect(f.asks).toHaveLength(0);
    const N = 11 * 0.6 + 1;
    drive(f, idx, 20.1, 20.1 + N, open);
    for (let w = -5; w <= 5; w++) expect(idx.known(w + Math.floor(100 / WINDOW)), `window ${w} within ${N.toFixed(1)} s of the map's opening`).toBe(true);
    expect(idx.stats().asksMapOpen).toBe(11);
    expect(idx.stats().asksMoving).toBe(0);
  });

  it("keeps an ask in flight when the player moves off, and sends no new one", () => {
    const f = fakeLink();
    const idx = make(f, calm);
    drive(f, idx, 0, 12, parked);
    const asked = f.asks.length;
    expect(asked).toBeGreaterThan(0);
    // The player moves off just after an ask: its answer is taken, and nothing more is asked.
    f.t.now = 40;
    idx.step(1, 100, 40, undefined, { speed: 0, mapOpen: true });
    const out = f.asks.length;
    f.answer(1, (f.asks[out - 1] as { w: number }).w);
    drive(f, idx, 40.1, 70, moving);
    expect(f.asks).toHaveLength(out);
  });

  it("shows a village seen on the page at once, not doubled when its window's answer arrives, and not as a known window", () => {
    const f = fakeLink();
    const idx = make(f, calm);
    const row = rowOf(village(20261121, -1) as never);
    idx.step(1, row.z, 0);
    idx.see([row]);
    const out: (typeof row)[] = [];
    expect(idx.villagesIn(row.z - 10, row.z + 10, out)).toBe(1);
    expect(idx.nearest(row.x, row.z, 3, out)).toBe(1);
    expect(idx.known(idx.windowOf(row.z)), "the window is not known by it").toBe(false);
    expect(idx.stats().seenRows).toBe(1);
    // The window's own answer carries the same village: one row, and the window is known now.
    f.answerRows(1, idx.windowOf(row.z), [row]);
    expect(idx.villagesIn(row.z - 10, row.z + 10, out)).toBe(1);
    expect(idx.nearest(row.x, row.z, 3, out)).toBe(1);
    expect(idx.known(idx.windowOf(row.z))).toBe(true);
  });

  it("still writes the cache and reads it back", () => {
    const f = fakeLink();
    const mem = new Map<string, string>();
    const st = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) };
    const a = createVillageIndex({ link: f.link, store: st, key: "k", stamp: "s", pace: calm });
    drive(f, a, 0, 20, open);
    drive(f, a, 20.1, 40, open);
    expect(mem.get("k")).toBeDefined();
    const g = fakeLink();
    const b = createVillageIndex({ link: g.link, store: st, key: "k", stamp: "s", pace: calm });
    b.step(1, 100, 0, undefined, parked(0));
    for (let w = -5; w <= 5; w++) expect(b.known(w + Math.floor(100 / WINDOW)), `window ${w} read from the cache`).toBe(true);
    expect(g.asks).toHaveLength(0);
  });
});
