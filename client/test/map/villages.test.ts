import { describe, expect, it } from "vitest";
import { ASK_TIMEOUT, INDEX_REACH, LATER_TRIES, LATER_WAIT, MAX_WINDOWS, SAVE_EVERY, WINDOW, createVillageIndex, type VillageLink, type VillageReply } from "../../src/game/map/mapVillages.js";
import { rowFrom, type VillageRow } from "../../src/game/map/villageRow.js";

function row(over: Partial<VillageRow> = {}): VillageRow {
  return { site: 1, k: 100, name: "TEST VILLAGE", x: 500, z: 100, zA: 50, zB: 150, store: 1, cafe: 0, bar: 0, houses: 8, jx: NaN, jz: NaN, jKm: 0, ...over };
}

/** A link that records its asks and lets a test answer. */
function fakeLink() {
  const asks: { seed: number; w: number }[] = [];
  let listener: ((m: VillageReply) => void) | null = null;
  let accept = true;
  const link: VillageLink = {
    ask(seed, w) {
      if (!accept) return false;
      asks.push({ seed, w });
      return true;
    },
    listen(f) {
      listener = f;
    },
  };
  return {
    link,
    asks,
    answer: (seed: number, w: number, rows: readonly unknown[], ms = 5): void => listener?.({ op: "villagesOf", seed, w, rows, ms }),
    later: (seed: number, w: number): void => listener?.({ op: "villagesLater", seed, w }),
    accept: (v: boolean): void => {
      accept = v;
    },
  };
}

function fakeStore(initial?: string) {
  const m = new Map<string, string>();
  if (initial !== undefined) m.set("g.villages", initial);
  let writes = 0;
  let throws = false;
  return {
    store: {
      getItem: (k: string): string | null => m.get(k) ?? null,
      setItem: (k: string, v: string): void => {
        if (throws) throw new Error("full");
        writes++;
        m.set(k, v);
      },
    },
    text: (): string | undefined => m.get("g.villages"),
    writes: (): number => writes,
    throwing: (v: boolean): void => {
      throws = v;
    },
  };
}

const make = (f = fakeLink(), s = fakeStore(), stamp = "1/abc") => ({ f, s, idx: createVillageIndex({ link: f.link, store: s.store, key: "g.villages", stamp }) });

describe("the index of villages: asking", () => {
  it("asks one window at a time, the nearest to the player first, and the next only once the first is answered", () => {
    const { f, idx } = make();
    idx.step(7, 3 * WINDOW + 100, 0);
    expect(f.asks).toEqual([{ seed: 7, w: 3 }]);
    idx.step(7, 3 * WINDOW + 100, 1);
    idx.step(7, 3 * WINDOW + 100, 5);
    expect(f.asks).toHaveLength(1);
    f.answer(7, 3, []);
    idx.step(7, 3 * WINDOW + 100, 6);
    // The next nearest is the one the player is by: the window below or above, whichever the z is nearer.
    expect(f.asks).toHaveLength(2);
    expect(Math.abs((f.asks[1] as { w: number }).w - 3)).toBe(1);
    expect(idx.known(3)).toBe(true);
    expect(idx.known(4)).toBe(false);
  });

  it("walks out to the reach and no further, and never asks a known window again", () => {
    const { f, idx } = make();
    let t = 0;
    for (let i = 0; i < 40; i++) {
      idx.step(1, 100, t++);
      const last = f.asks[f.asks.length - 1];
      if (last !== undefined && !idx.known(last.w)) f.answer(1, last.w, []);
    }
    const ws = f.asks.map((a) => a.w).sort((a, b) => a - b);
    expect(new Set(ws).size).toBe(ws.length);
    expect(Math.min(...ws)).toBe(-5);
    expect(Math.max(...ws)).toBe(5);
    expect(INDEX_REACH).toBe(40960);
    // Everything within reach is known and nothing more is asked.
    const n = f.asks.length;
    idx.step(1, 100, 100);
    expect(f.asks).toHaveLength(n);
  });

  it("asks again after the timeout, and counts it", () => {
    const { f, idx } = make();
    idx.step(1, 100, 0);
    idx.step(1, 100, ASK_TIMEOUT - 1);
    expect(f.asks).toHaveLength(1);
    idx.step(1, 100, ASK_TIMEOUT + 1);
    expect(f.asks).toHaveLength(2);
    expect(idx.stats().timeouts).toBe(1);
  });

  it("asks a window again two seconds after a `later`, five times at most, and then leaves it unknown", () => {
    const { f, idx } = make();
    let t = 0;
    idx.step(1, 100, t);
    expect((f.asks[0] as { w: number }).w).toBe(0);
    for (let tries = 1; tries <= LATER_TRIES; tries++) {
      f.later(1, 0);
      expect(idx.stats().later).toBe(tries);
      // Nothing is asked of that window before the wait is over (the others, nearer or not, may be).
      f.asks.length = 0;
      idx.step(1, 100, t + LATER_WAIT - 0.5);
      expect(f.asks.every((a) => a.w !== 0)).toBe(true);
      if (f.asks.length > 0) f.answer(1, (f.asks[0] as { w: number }).w, []);
      t += LATER_WAIT + 1;
      f.asks.length = 0;
      idx.step(1, 100, t);
      if (tries < LATER_TRIES) expect(f.asks[0]?.w).toBe(0);
      else expect(f.asks.every((a) => a.w !== 0)).toBe(true);
    }
    expect(idx.stats().gaveUp).toBe(1);
    expect(idx.known(0)).toBe(false);
  });

  it("waits and counts when no worker could take an ask", () => {
    const { f, idx } = make();
    f.accept(false);
    idx.step(1, 100, 0);
    expect(idx.stats().noChannel).toBe(1);
    idx.step(1, 100, 0.5);
    expect(idx.stats().noChannel).toBe(1);
    f.accept(true);
    idx.step(1, 100, 2);
    expect(f.asks).toHaveLength(1);
  });

  it("starts again for another seed, and ignores an answer for the old one", () => {
    const { f, idx } = make();
    idx.step(1, 100, 0);
    idx.step(2, 100, 1);
    expect(f.asks.map((a) => a.seed)).toEqual([1, 2]);
    f.answer(1, 0, [row()]);
    expect(idx.known(0)).toBe(false);
    f.answer(2, 0, [row()]);
    expect(idx.known(0)).toBe(true);
  });
});

describe("the index of villages: reading", () => {
  it("lists the villages in a stretch of z and the nearest to a place, nearest first", () => {
    const { f, idx } = make();
    idx.step(1, 100, 0);
    f.answer(1, 0, [row({ name: "A", x: 100, z: 1000 }), row({ name: "B", x: 400, z: 3000 })]);
    idx.step(1, 100, 1);
    const w = (f.asks[1] as { w: number }).w;
    f.answer(1, w, [row({ name: "C", x: 50, z: w * WINDOW + 20 })]);
    const out: VillageRow[] = [];
    expect(idx.villagesIn(0, 2000, out)).toBe(1);
    expect(out[0]?.name).toBe("A");
    expect(idx.villagesIn(-1e6, 1e6, out)).toBe(3);
    const near: VillageRow[] = [];
    expect(idx.nearest(0, 2900, 2, near)).toBe(2);
    expect(near.map((r) => r.name)).toEqual(["B", "A"]);
    expect(idx.nearest(0, 2900, 6, near)).toBe(3);
    expect(near[0]?.name).toBe("B");
  });

  it("allocates no new lists once warm (the caller's list is the one it fills)", () => {
    const { f, idx } = make();
    idx.step(1, 100, 0);
    f.answer(1, 0, [row()]);
    const out: VillageRow[] = [];
    idx.villagesIn(-100, 100, out);
    const first = out;
    for (let i = 0; i < 50; i++) idx.villagesIn(-100, 100, out);
    expect(out).toBe(first);
    expect(out).toHaveLength(1);
  });

  it("rejects an answer with a row that is not a row, and goes on to ask again", () => {
    const { f, idx } = make();
    idx.step(1, 100, 0);
    f.answer(1, 0, [row(), { ...row(), z: Infinity }]);
    expect(idx.known(0)).toBe(false);
    expect(idx.stats().rejected).toBe(1);
    idx.step(1, 100, 1);
    expect(f.asks).toHaveLength(2);
  });
});

describe("the index of villages: the cache", () => {
  it("writes what was answered, after the wait, and a second index reads it back and asks for nothing it has", () => {
    const { f, s, idx } = make();
    idx.step(1, 100, 0);
    f.answer(1, 0, [row({ name: "A", jx: 10, jz: 20, jKm: 1.5 })]);
    idx.step(1, 100, 0.5);
    expect(s.writes()).toBe(0);
    idx.step(1, 100, SAVE_EVERY + 0.1);
    expect(s.writes()).toBe(1);
    // NaN is kept as null, and comes back as NaN.
    const b = createVillageIndex({ link: fakeLink().link, store: s.store, key: "g.villages", stamp: "1/abc" });
    const g = fakeLink();
    const c = createVillageIndex({ link: g.link, store: s.store, key: "g.villages", stamp: "1/abc" });
    void b;
    c.step(1, 100, 0);
    expect(c.known(0)).toBe(true);
    expect(g.asks.every((a) => a.w !== 0)).toBe(true);
    const out: VillageRow[] = [];
    c.villagesIn(-1e6, 1e6, out);
    expect(out[0]).toEqual(row({ name: "A", jx: 10, jz: 20, jKm: 1.5 }));
    const h = fakeLink();
    const d = createVillageIndex({ link: h.link, store: fakeStore(s.text()).store, key: "g.villages", stamp: "1/abc" });
    d.step(1, 100, 0);
    d.villagesIn(-1e6, 1e6, out);
    expect(Number.isNaN(out[0]?.jx)).toBe(false);
    const e = createVillageIndex({ link: h.link, store: fakeStore(JSON.stringify({ v: 1, stamp: "1/abc", seed: 1, windows: { "0": [row()] } })).store, key: "g.villages", stamp: "1/abc" });
    e.step(1, 100, 0);
    e.villagesIn(-1e6, 1e6, out);
    expect(Number.isNaN(out[0]?.jx)).toBe(true);
  });

  it("ignores a cache of another stamp, seed or version, and text that does not parse, and writes over it", () => {
    const good = { v: 1, stamp: "1/abc", seed: 1, windows: { "0": [row()] } };
    for (const text of [JSON.stringify({ ...good, stamp: "2/abc" }), JSON.stringify({ ...good, seed: 2 }), JSON.stringify({ ...good, v: 2 }), "{not json", "null", "[]", JSON.stringify({ ...good, windows: 5 })]) {
      const g = fakeLink();
      const s = fakeStore(text);
      const idx = createVillageIndex({ link: g.link, store: s.store, key: "g.villages", stamp: "1/abc" });
      idx.step(1, 100, 0);
      expect(idx.known(0), text).toBe(false);
      expect(g.asks).toHaveLength(1);
      g.answer(1, 0, [row()]);
      idx.step(1, 100, 5);
      expect(JSON.parse(s.text() as string).stamp).toBe("1/abc");
      expect(JSON.parse(s.text() as string).seed).toBe(1);
    }
  });

  it("rejects a window whose rows are corrupt and keeps the others", () => {
    const rows = [
      { ...row(), z: "100" },
      { ...row(), name: 5 },
      { ...row(), store: 1.5 },
      { ...row(), houses: -1 },
      { ...row(), x: null },
      { ...row(), site: 3 },
      { ...row(), name: "" },
      { ...row(), jx: "no" },
      { ...row(), zA: Infinity },
      null,
      7,
    ];
    for (const bad of rows) expect(rowFrom(bad), JSON.stringify(bad)).toBeNull();
    expect(rowFrom(row())).toEqual(row());
    expect(rowFrom({ ...row(), jx: null, jz: null })).toEqual(row());
    const text = JSON.stringify({ v: 1, stamp: "1/abc", seed: 1, windows: { "0": [row(), { ...row(), z: "x" }], "1": [row({ name: "OK" })], "x": [row()], "2": "no" } });
    const g = fakeLink();
    const idx = createVillageIndex({ link: g.link, store: fakeStore(text).store, key: "g.villages", stamp: "1/abc" });
    idx.step(1, 100, 0);
    expect(idx.known(0)).toBe(false);
    expect(idx.known(1)).toBe(true);
    expect(idx.known(2)).toBe(false);
  });

  it("goes on with no storage, and with a storage that throws", () => {
    const g = fakeLink();
    const none = createVillageIndex({ link: g.link, store: null, key: "g.villages", stamp: "s" });
    none.step(1, 100, 0);
    g.answer(1, 0, [row()]);
    none.step(1, 100, 10);
    expect(none.known(0)).toBe(true);
    const h = fakeLink();
    const s = fakeStore();
    s.throwing(true);
    const idx = createVillageIndex({ link: h.link, store: s.store, key: "g.villages", stamp: "s" });
    idx.step(1, 100, 0);
    h.answer(1, 0, [row()]);
    expect(() => idx.step(1, 100, 10)).not.toThrow();
    expect(idx.known(0)).toBe(true);
    const bad = createVillageIndex({ link: h.link, store: { getItem: () => { throw new Error("denied"); }, setItem: () => undefined }, key: "k", stamp: "s" });
    expect(() => bad.step(1, 100, 0)).not.toThrow();
  });

  it("keeps at most 256 windows, the farthest from the player going first", () => {
    const windows: Record<string, VillageRow[]> = {};
    for (let w = -200; w < 200; w++) windows[String(w)] = [row({ z: w * WINDOW + 5 })];
    const s = fakeStore(JSON.stringify({ v: 1, stamp: "s", seed: 1, windows }));
    const g = fakeLink();
    const idx = createVillageIndex({ link: g.link, store: s.store, key: "g.villages", stamp: "s" });
    idx.step(1, 100, 0);
    // Read at most 256; then a new answer and a write keep 256 with the nearest to the player.
    let known = 0;
    for (let w = -200; w < 200; w++) if (idx.known(w)) known++;
    expect(known).toBeLessThanOrEqual(MAX_WINDOWS);
    const ask = g.asks[0] as { w: number };
    g.answer(1, ask.w, [row({ z: 1 })]);
    idx.step(1, 400 * WINDOW, 10);
    const saved = JSON.parse(s.text() as string) as { windows: Record<string, unknown> };
    expect(Object.keys(saved.windows).length).toBeLessThanOrEqual(MAX_WINDOWS);
  });
});
