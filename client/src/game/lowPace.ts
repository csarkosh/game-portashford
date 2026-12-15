/** One short interval in Safari (often after a delayed touch) is a poor
 * estimate of the display rate. Use the middle of seven recent intervals,
 * drawing every callback at 60 Hz and on whole refreshes on faster panels. */
export function lowCadence(): (now: number) => boolean {
  const target = 1000 / 60;
  const recent = new Float64Array(7);
  const sorted = new Float64Array(recent.length);
  let seen = -Infinity, drawn = -Infinity, count = 0, cursor = 0;
  return (now) => {
    const gap = now - seen;
    seen = now;
    if (gap > 250 || gap < 0) {
      count = cursor = 0;
      drawn = -Infinity;
    } else if (gap > 0 && gap <= 45) {
      recent[cursor] = gap;
      cursor = (cursor + 1) % recent.length;
      count = Math.min(recent.length, count + 1);
    }
    for (let i = 0; i < count; i++) {
      const v = recent[i]!;
      let j = i;
      while (j > 0 && sorted[j-1]! > v) {
        sorted[j] = sorted[j-1]!;
        j--;
      }
      sorted[j] = v;
    }
    const period = count ? sorted[count >> 1]! : target;
    const stride = Math.ceil(target / period - 0.3);
    if (stride > 1 && now - drawn < (stride - 0.25) * period) return false;
    drawn = now;
    return true;
  };
}

type Frame = () => void;
type Loop = {
  runLoop(frame: Frame): void;
  stopLoop(frame?: Frame): void;
  onFrameEnd(frame: Frame): () => void;
};

/** Use the renderer's own loop and cancellation. Only coalesce the game's
 * subscribers, never change the browser clock or schedule another rAF. */
export function paceLowLoop<T extends Loop>(renderer: T, clock: () => number): T {
  const run = renderer.runLoop.bind(renderer);
  const stop = renderer.stopLoop.bind(renderer);
  const end = renderer.onFrameEnd.bind(renderer);
  const frames = new Set<Frame>();
  let due = lowCadence(), active = false;
  const step = (): void => {
    active = due(clock());
    if (active) for (const frame of [...frames]) frame();
  };
  renderer.runLoop = (frame) => {
    const start = frames.size === 0;
    frames.add(frame);
    if (start) {
      due = lowCadence();
      run(step);
    }
  };
  renderer.stopLoop = (frame) => {
    if (frame === undefined) frames.clear();
    else frames.delete(frame);
    if (!frames.size) stop(step);
  };
  renderer.onFrameEnd = (frame) => end(() => { if (active) frame(); });
  return renderer;
}
