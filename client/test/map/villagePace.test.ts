/** The index's pace (`mapVillages.ts` `VillagePace`): the start delay, the gap after an answer (longer on the low tier or a touch device), held back while the far keeper asks, the home table built only after a few `later`s, and every window of the reach known in bounded time. */
import { describe, expect, it } from "vitest";
import { BUILD_AFTER, INDEX_GAP_MS, INDEX_GAP_SLOW_MS, INDEX_REACH, INDEX_START_MS, WINDOW, createVillageIndex, type VillageLink, type VillagePace, type VillageReply } from "../../src/game/map/mapVillages.js";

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
  return { link, asks, t, answer: (seed: number, w: number): void => listener?.({ op: "villagesOf", seed, w, rows: [], ms: 600 }), later: (seed: number, w: number): void => listener?.({ op: "villagesLater", seed, w }) };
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
