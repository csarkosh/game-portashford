import { describe, expect, it } from "vitest";
import { bandOf, draw, newTalkMemory, pickLine, pickReply, tablesFor, type TalkCtx } from "../../src/game/town/room/talkPick.js";
import { TABLES } from "../../src/game/town/talkWords.js";

const ctx = (more: Partial<TalkCtx> = {}): TalkCtx => ({ who: "keeper", venue: "grocery", doing: "browsing", seated: false, hour: 13, rain: false, soaked: false, drunk: 0, torch: false, key: 5, ...more });

describe("hour bands", () => {
  it("cut at 5, 12, 17 and 22", () => {
    const at: [number, string][] = [[4.99, "night"], [5, "morning"], [11.99, "morning"], [12, "afternoon"], [16.99, "afternoon"], [17, "evening"], [21.99, "evening"], [22, "night"], [0, "night"]];
    for (const [h, b] of at) expect(bandOf(h), `${h}`).toBe(b);
  });
});

describe("drawing", () => {
  const seven = ["a", "b", "c", "d", "e", "f", "g"];
  it("never repeats a line before the table is used up, and starts a new round with a different one", () => {
    const m = newTalkMemory(11);
    const first = Array.from({ length: 7 }, () => draw(m, "t", seven));
    expect(new Set(first).size).toBe(7);
    const eighth = draw(m, "t", seven);
    expect(eighth).not.toBe(first[6]);
    const round2 = [eighth, ...Array.from({ length: 6 }, () => draw(m, "t", seven))];
    expect(new Set(round2).size).toBe(7);
  });
  it("is the same for the same seed and sequence, and differs by seed", () => {
    const run = (seed: number): string[] => {
      const m = newTalkMemory(seed);
      return Array.from({ length: 20 }, (_, i) => pickLine(m, ctx({ key: i % 3 })).text);
    };
    expect(run(4)).toEqual(run(4));
    const order = (seed: number): string => { const m = newTalkMemory(seed); return Array.from({ length: 7 }, () => draw(m, "t", seven)).join(""); };
    const orders = new Set([1, 2, 3, 4, 5].map(order));
    expect(orders.size).toBeGreaterThan(1);
  });
});

describe("the tables for a context", () => {
  it("every id names a table that exists with at least one line", () => {
    for (let n = 0; n < 30; n++) {
      for (const c of [ctx(), ctx({ who: "shopper", doing: "queueing", rain: true, soaked: true }), ctx({ who: "customer", seated: true, hour: 23, torch: true }), ctx({ who: "regular", drunk: 2, rain: true }), ctx({ who: "rounds", hour: 6 })]) {
        const ids = tablesFor(c, n);
        expect(ids.length).toBeGreaterThan(0);
        for (const id of ids) expect((TABLES[id] ?? []).length, id).toBeGreaterThan(0);
      }
    }
  });
  it("takes the state's table on an even exchange and the who's table last otherwise", () => {
    const c = ctx({ who: "shopper", doing: "reading", drunk: 1 });
    expect(tablesFor(c, 2)[0]).toBe("state.drunk");
    expect(tablesFor(c, 3)[0]).not.toBe("state.drunk");
    expect(tablesFor(c, 3).at(-1)).toBe("shopper.reading");
    expect(tablesFor(ctx({ soaked: true, drunk: 2, torch: true }), 0)[0]).toBe("state.soaked");
  });
});

describe("the detective's answer", () => {
  it("is silent on exactly half of 40 exchanges, deterministically", () => {
    const run = (): (string | null)[] => {
      const m = newTalkMemory(9);
      return Array.from({ length: 40 }, () => { const c = ctx(); pickLine(m, c); return pickReply(m, c); });
    };
    const a = run();
    expect(a.filter((x) => x === null).length).toBe(20);
    expect(run()).toEqual(a);
  });
});

describe("the tables", () => {
  it("none is empty and every line is at most 70 letters", () => {
    for (const [id, lines] of Object.entries(TABLES)) {
      expect(lines.length, id).toBeGreaterThan(0);
      for (const l of lines) expect(l.length, `${id}: ${l}`).toBeLessThanOrEqual(70);
    }
  });
});
