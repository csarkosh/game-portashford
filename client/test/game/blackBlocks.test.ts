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
    expect(watch.read()).toEqual({ ms: 420, max: 300, by: "longtask" });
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
    expect(watch.read()).toEqual({ ms: 368, max: 284, by: "frames" });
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
    expect(watch.read()).toEqual({ ms: 100, max: 100, by: "longtask" });
  });

  it("starts again from nothing after it stopped, and never lets one that throws reach the game", () => {
    const s = sources({ longtasks: true, frames: false });
    const watch = createBlockWatch(s.src);
    watch.start();
    s.task(100);
    watch.stop();
    watch.start();
    expect(watch.read()).toEqual({ ms: 0, max: 0, by: "longtask" });
    expect(s.count.started).toBe(2);

    const bad = createBlockWatch(sources({ longtasks: true, frames: true, throws: true }).src);
    expect(() => bad.start()).not.toThrow();
    expect(bad.read()).toBeNull();
    expect(() => bad.stop()).not.toThrow();
  });
});
