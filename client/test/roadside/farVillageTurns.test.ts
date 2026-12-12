/** The far channel's `villages` op in turns (`farVillages.ts` `villagesTurns`, `farWorker.ts` `runVillageTurns`): the order of the turns, a request queued meanwhile running between them, the holder's drop rule when a request reads the window between turns, the home table made only when told to, and the answer the same as the whole walk's. */
import "../../src/terrain.js";
import { describe, expect, it, vi } from "vitest";
import { createFarHolder, runVillageTurns } from "../../src/farWorker.js";
import { villagesOfWindow, villagesTurns } from "../../src/farVillages.js";
import { FAR_LENGTH } from "../../src/sim/roadside/farLattice.js";
import { stopsFor } from "../../src/sim/roadside/lookup.js";

const SEED = 20261121;

describe("the villages of a window in turns", () => {
  it("are several turns (the window's walk, the highway village, each valley's), the same rows as the whole walk, and a macrotask between them in which a queued `make` runs", () => {
    stopsFor(SEED);
    const whole = villagesOfWindow(SEED, 2);
    const queue: (() => void)[] = [];
    const log: string[] = [];
    // A `make` that arrived while the first turn ran is ahead of the next turn.
    queue.push(() => log.push("make"));
    let answer: ReturnType<typeof villagesOfWindow> | null = null;
    let turns = 0;
    runVillageTurns(
      (function* () {
        const job = villagesTurns(SEED, 2, true);
        for (;;) {
          const r = job.next();
          if (r.done === true) return r.value;
          turns++;
          log.push(`turn ${turns}`);
          yield;
        }
      })(),
      { schedule: (fn) => queue.push(fn), now: () => 0, done: (a) => (answer = a) },
    );
    expect(log).toEqual(["turn 1"]);
    while (queue.length > 0) (queue.shift() as () => void)();
    expect(turns).toBeGreaterThanOrEqual(2);
    expect(log[1]).toBe("make");
    expect(log.slice(2).every((l) => l.startsWith("turn"))).toBe(true);
    expect(answer).not.toBeNull();
    expect(JSON.stringify((answer as unknown as { rows: unknown }).rows)).toBe(JSON.stringify(whole.rows));
  });

  it("let go of the window they held only when no request in hand reads it, as the page's drops are: a request that reads it between turns holds the drop back", () => {
    const hold = vi.fn();
    const drop = vi.fn();
    const holder = createFarHolder(hold, drop);
    const w = 5;
    const queue: (() => void)[] = [];
    // The turns' end lets the window go through the holder (as the worker does); a rings request reading it came between two turns.
    queue.push(() => holder.request("rings", SEED, { lo: w * FAR_LENGTH + 100, hi: w * FAR_LENGTH + 200 }));
    runVillageTurns(villagesTurns(SEED, w, true), {
      schedule: (fn) => queue.push(fn),
      now: () => 0,
      done(a) {
        if (a.held) holder.drop(SEED, w);
      },
    });
    while (queue.length > 0) (queue.shift() as () => void)();
    expect(hold).toHaveBeenCalled();
    expect(drop, "held back while the request reads the window").not.toHaveBeenCalled();
    expect(holder.held()).toBe(1);
    // The next request elsewhere lets it go.
    holder.request("rings", SEED, { lo: 50 * FAR_LENGTH, hi: 50 * FAR_LENGTH + 100 });
    expect(drop).toHaveBeenCalledWith(SEED, w);
  });

  it("a thread without the home stops' table answers later (home) and makes none unless told to build it", async () => {
    vi.resetModules();
    await import("../../src/terrain.js");
    const far = await import("../../src/farVillages.js");
    const windows = await import("../../src/sim/roadside/windows.js");
    expect(windows.homeWindow(SEED)).toBeNull();
    const none = far.villagesOfWindow(SEED, 0, false);
    expect(none).toEqual({ rows: null, held: false, home: true });
    expect(windows.homeWindow(SEED), "not built").toBeNull();
    const built = far.villagesOfWindow(SEED, 0, true);
    expect(built.rows).not.toBeNull();
    expect(windows.homeWindow(SEED)).not.toBeNull();
  }, 60_000);
});

describe("what each turn did and how long it took", () => {
  it("is given with the answer: one entry for each turn, named by what it did, the last `end`", () => {
    stopsFor(SEED);
    const queue: (() => void)[] = [];
    let got: { ms: number[]; kinds: string[] } | null = null;
    runVillageTurns(villagesTurns(SEED, 2, true), {
      schedule: (fn) => void queue.push(fn),
      now: () => performance.now(),
      done: (_answer, _ms, turns) => {
        got = turns;
      },
    });
    while (queue.length > 0) (queue.shift() as () => void)();
    const turns = got as unknown as { ms: number[]; kinds: string[] };
    expect(turns).not.toBeNull();
    expect(turns.ms).toHaveLength(turns.kinds.length);
    expect(turns.kinds[0]).toMatch(/^walk/);
    expect(turns.kinds[1]).toBe("highway");
    expect(turns.kinds[turns.kinds.length - 1]).toBe("end");
    for (const k of turns.kinds.slice(2, -1)) expect(k).toMatch(/^valley |^highway again/);
    for (const t of turns.ms) expect(t).toBeGreaterThanOrEqual(0);
  }, 60_000);
});
