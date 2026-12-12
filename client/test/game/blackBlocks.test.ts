// The black's main-thread blocks (`game/opening/blackBlocks.ts`): counted by long tasks where there are any, else by the gaps between frames.
import { describe, expect, it } from "vitest";
import { createBlockWatch, type BlockSources } from "../../src/game/opening/blackBlocks.js";

/** Sources the test drives: a clock, and the listeners the watch started, with how many were started and stopped. */
function sources(opts: { longtasks: boolean; frames: boolean; throws?: boolean }) {
  let now = 0;
  let onTask: ((d: number) => void) | null = null;
  let onFrame: (() => void) | null = null;
  const count = { started: 0, stopped: 0 };
  const src: BlockSources = {
    now: () => now,
    longtasks: (fn) => {
      if (opts.throws) throw new Error("no observer");
      if (!opts.longtasks) return null;
      count.started++;
      onTask = fn;
      return () => void count.stopped++;
    },
    frames: (fn) => {
      if (!opts.frames) return null;
      count.started++;
      onFrame = fn;
      return () => void count.stopped++;
    },
  };
  return {
    src,
    count,
    task: (d: number) => onTask?.(d),
    frame: (at: number) => {
      now = at;
      onFrame?.();
    },
    at: (ms: number) => void (now = ms),
  };
}

describe("the black's blocks", () => {
  it("counts long tasks of 50 ms or more, their sum and the longest, and says it measured by long tasks", () => {
    const s = sources({ longtasks: true, frames: true });
    const watch = createBlockWatch(s.src);
    watch.start();
    s.task(120.4);
    s.task(49);
    s.task(300);
    expect(watch.read()).toMatchObject({ ms: 420, max: 300, by: "longtask", over250: 1 });
    // Frames were not watched as well: one method only.
    expect(s.count.started).toBe(1);
  });

  it("counts, without long tasks, the gaps between animation frames over 50 ms less one frame", () => {
    const s = sources({ longtasks: false, frames: true });
    const watch = createBlockWatch(s.src);
    s.at(1_000);
    watch.start();
    s.frame(1_016);
    s.frame(1_032);
    s.frame(1_132);
    s.frame(1_182);
    s.frame(1_482);
    // 100 - 16, 50 is not over 50, 300 - 16.
    expect(watch.read()).toMatchObject({ ms: 368, max: 284, by: "frames", over250: 1 });
  });

  it("reads nothing where it never started or the browser has neither, and starts nothing twice", () => {
    const none = sources({ longtasks: false, frames: false });
    const idle = createBlockWatch(none.src);
    expect(idle.read()).toBeNull();
    idle.start();
    expect(idle.read()).toBeNull();

    const s = sources({ longtasks: true, frames: false });
    const watch = createBlockWatch(s.src);
    watch.start();
    watch.start();
    expect(s.count.started).toBe(1);
  });

  it("stops what it started once, keeps what it counted, and counts nothing more", () => {
    const s = sources({ longtasks: true, frames: false });
    const watch = createBlockWatch(s.src);
    watch.start();
    s.task(100);
    watch.stop();
    watch.stop();
    expect(s.count.stopped).toBe(1);
    expect(watch.read()).toMatchObject({ ms: 100, max: 100, by: "longtask" });
  });

  it("starts again from nothing after it stopped, and never lets one that throws reach the game", () => {
    const s = sources({ longtasks: true, frames: false });
    const watch = createBlockWatch(s.src);
    watch.start();
    s.task(100);
    watch.stop();
    watch.start();
    expect(watch.read()).toEqual({ ms: 0, max: 0, by: "longtask", maxAt: 0, over250: 0 });
    expect(s.count.started).toBe(2);

    const bad = createBlockWatch(sources({ longtasks: true, frames: true, throws: true }).src);
    expect(() => bad.start()).not.toThrow();
    expect(bad.read()).toBeNull();
    expect(() => bad.stop()).not.toThrow();
  });

  it("says when the longest began and when the first stall of 250 ms or more began, in ms after the start", () => {
    const s = sources({ longtasks: true, frames: false });
    const watch = createBlockWatch(s.src);
    s.at(1_000);
    watch.start();
    // A task of 100 ms ending 2 s on began at 1.9 s; one of 400 ms ending at 5 s began at 3.6 s; one of 300 ms ending at 9 s began at 7.7 s.
    s.at(3_000);
    s.task(100);
    s.at(5_000);
    s.task(400);
    s.at(9_000);
    s.task(300);
    expect(watch.read()).toEqual({ ms: 800, max: 400, by: "longtask", maxAt: 3_600, over250: 2, first250At: 3_600 });
  });

  it("has no first stall where none was 250 ms or more", () => {
    const s = sources({ longtasks: true, frames: false });
    const watch = createBlockWatch(s.src);
    watch.start();
    s.at(500);
    s.task(60);
    expect(watch.read()).toEqual({ ms: 60, max: 60, by: "longtask", maxAt: 440, over250: 0 });
  });
});
