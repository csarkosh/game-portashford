// The loading screen held past the engine's ready until the cold open's own loading is done, or a bound (`opening/loadHold.ts`).
import { describe, expect, it } from "vitest";
import { createLoadHold, LOAD_HOLD_MAX_MS } from "../../src/game/opening/loadHold.js";

/** A hold on a clock the test moves, with what it marked. */
function held() {
  const marks: string[] = [];
  const timers: { at: number; fn: () => void; gone: boolean }[] = [];
  let now = 0;
  const hold = createLoadHold({
    later: (ms, fn) => {
      const t = { at: now + ms, fn, gone: false };
      timers.push(t);
      return () => void (t.gone = true);
    },
    mark: (name) => void marks.push(name),
  });
  const advance = (ms: number): void => {
    now += ms;
    for (const t of timers) {
      if (!t.gone && t.at <= now) {
        t.gone = true;
        t.fn();
      }
    }
  };
  return { hold, marks, advance };
}

const settled = async (p: Promise<void>): Promise<boolean> => {
  let done = false;
  void p.then(() => (done = true));
  for (let i = 0; i < 10; i++) await Promise.resolve();
  return done;
};

describe("the loading screen's hold", () => {
  it("waits for nothing where no session that loads its own was made, or once it has gone", () => {
    const { hold, marks } = held();
    expect(hold.after()).toBeNull();
    hold.begin();
    hold.drop();
    expect(hold.after()).toBeNull();
    expect(marks).toEqual([]);
  });

  it("waits for nothing where the session's loading was done before the engine's ready, and says it ended on its items", () => {
    const { hold, marks } = held();
    hold.begin();
    hold.done();
    expect(hold.after()).toBeNull();
    expect(marks).toEqual(["loadingEnd", "loadingEndItems"]);
  });

  it("holds past the engine's ready until the session's loading is done", async () => {
    const { hold, marks, advance } = held();
    hold.begin();
    const wait = hold.after()!;
    expect(marks).toEqual(["loadingHeld"]);
    advance(LOAD_HOLD_MAX_MS - 1);
    expect(await settled(wait)).toBe(false);
    // Asked again meanwhile: the same wait.
    expect(hold.after()).toBe(wait);
    hold.done();
    expect(await settled(wait)).toBe(true);
    expect(marks).toEqual(["loadingHeld", "loadingEnd", "loadingEndItems"]);
    advance(1);
    expect(marks).toEqual(["loadingHeld", "loadingEnd", "loadingEndItems"]);
  });

  it("ends on its bound, at most a minute past the engine's ready, and a word after it changes nothing", async () => {
    const { hold, marks, advance } = held();
    hold.begin();
    const wait = hold.after()!;
    advance(LOAD_HOLD_MAX_MS);
    expect(await settled(wait)).toBe(true);
    expect(LOAD_HOLD_MAX_MS).toBe(60_000);
    hold.done();
    expect(marks).toEqual(["loadingHeld", "loadingEnd", "loadingEndBound"]);
  });

  it("lets the screen go, with no end marked, when the session goes while it waits; and a new session is waited for afresh", async () => {
    const { hold, marks, advance } = held();
    hold.begin();
    const wait = hold.after()!;
    hold.drop();
    expect(await settled(wait)).toBe(true);
    advance(LOAD_HOLD_MAX_MS);
    expect(marks).toEqual(["loadingHeld"]);
    hold.begin();
    const next = hold.after()!;
    expect(next).not.toBe(wait);
    expect(await settled(next)).toBe(false);
    hold.done();
    expect(await settled(next)).toBe(true);
  });
});
