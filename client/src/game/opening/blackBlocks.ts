/**
 * The main-thread blocks of 50 ms or more over a stretch the page names: the black after the title card (`drive_in`'s `blackBlockMs`,
 * `blackBlockMax`), the seconds after the cut (`drive_first`) and the half minute after the drive in's hand-over (`drive_handed`), each its own watch. They are counted by the
 * method the engine's own `ready` row uses: a `longtask` observer where the browser has one, else the gaps between animation frames over
 * 50 ms, less one frame (16 ms). Started when the card's own time is up, read at the cut's first engage, stopped there.
 *
 * It is for a measuring row and must never stop the game: every browser call is guarded, a watch that cannot start reads as nothing, and
 * starting a watch that stands stops nothing twice and begins nothing twice (one observer, one frame loop, ever).
 */

/** A block is a task of at least this long (ms), the `longtask` entry's own threshold. */
export const BLOCK_MS = 50;
/** One frame (ms), left out of a gap between animation frames to leave the block. */
export const FRAME_MS = 16;

/** What a watch read: the sum and the longest of the blocks, and which of the two methods measured them. */
export type BlockRead = { readonly ms: number; readonly max: number; readonly by: "longtask" | "frames" };

/** A block of this long (ms) or more is a stall the player sees as a hitch. */
export const STALL_MS = 250;

/**
 * `BlockRead` and when it happened, in ms after `start`: when the longest began (`maxAt`), how many blocks were `STALL_MS` or more
 * (`over250`), and when the first of them began (`first250At`, absent where none).
 */
export type BlockDetail = BlockRead & { readonly maxAt: number; readonly over250: number; readonly first250At?: number };

/** The browser, as the watch uses it. Each of `longtasks` and `frames` starts a listener and returns what stops it, or null where the browser has none. */
export type BlockSources = {
  /** The page's clock (ms). */
  now(): number;
  /** Calls `onTask(duration)` for each long task from now on. */
  longtasks(onTask: (duration: number) => void): (() => void) | null;
  /** Calls `onFrame()` each animation frame from now on. */
  frames(onFrame: () => void): (() => void) | null;
};

export type BlockWatch = {
  /** Begins counting; a no-op while one is counting. */
  start(): void;
  /** What has been counted since `start`, or null where no watch started. */
  read(): BlockDetail | null;
  /** Stops counting; what was counted stays to be read. */
  stop(): void;
};

export function createBlockWatch(src: BlockSources): BlockWatch {
  let by: "longtask" | "frames" | null = null;
  let stopper: (() => void) | null = null;
  let ms = 0;
  let max = 0;
  let last = 0;
  let began = 0;
  let maxAt = 0;
  let over = 0;
  let first: number | undefined;

  const add = (block: number): void => {
    if (!Number.isFinite(block) || block <= 0) return;
    // The block ended about now (a long task is told as it ends, a frame gap at the frame): it began `block` before.
    const at = Math.max(0, src.now() - block - began);
    ms += block;
    if (block > max) {
      max = block;
      maxAt = at;
    }
    if (block >= STALL_MS) {
      over++;
      if (first === undefined) first = at;
    }
  };

  const stop = (): void => {
    const fn = stopper;
    stopper = null;
    if (fn === null) return;
    try {
      fn();
    } catch {
      // Already gone.
    }
  };

  return {
    start() {
      if (stopper !== null) return;
      ms = max = maxAt = over = 0;
      first = undefined;
      by = null;
      began = src.now();
      try {
        const task = src.longtasks((duration) => {
          if (duration >= BLOCK_MS) add(duration);
        });
        if (task !== null) {
          by = "longtask";
          stopper = task;
          return;
        }
        last = src.now();
        const frames = src.frames(() => {
          const at = src.now();
          const gap = at - last;
          last = at;
          if (gap > BLOCK_MS) add(gap - FRAME_MS);
        });
        if (frames !== null) {
          by = "frames";
          stopper = frames;
        }
      } catch {
        by = null;
        stopper = null;
      }
    },
    read() {
      if (by === null) return null;
      const out = { ms: Math.round(ms), max: Math.round(max), by, maxAt: Math.round(maxAt), over250: over };
      return first === undefined ? out : { ...out, first250At: Math.round(first) };
    },
    stop,
  };
}

/** The page's own sources: `PerformanceObserver` for `longtask` where it supports that type, else `requestAnimationFrame`; nothing where neither exists. */
export function browserBlockSources(): BlockSources {
  return {
    now: () => performance.now(),
    longtasks(onTask) {
      if (typeof PerformanceObserver === "undefined") return null;
      const types = (PerformanceObserver as unknown as { supportedEntryTypes?: readonly string[] }).supportedEntryTypes;
      if (types === undefined || !types.includes("longtask")) return null;
      const observer = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) onTask(entry.duration);
      });
      observer.observe({ type: "longtask" });
      return () => observer.disconnect();
    },
    frames(onFrame) {
      if (typeof requestAnimationFrame === "undefined") return null;
      let live = true;
      const loop = (): void => {
        if (!live) return;
        onFrame();
        requestAnimationFrame(loop);
      };
      requestAnimationFrame(loop);
      return () => {
        live = false;
      };
    },
  };
}
