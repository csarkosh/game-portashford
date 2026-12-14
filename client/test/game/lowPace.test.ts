import { describe, expect, it, vi } from "vitest";
import { lowCadence, paceLowLoop } from "../../src/game/lowPace.js";

describe("mobile Low game frame timing", () => {
  it.each([60,90,120,144,240])("preserves an even refresh stride at %i Hz", (hz) => {
    const due = lowCadence();
    let calls = 0;
    for (let i = 0; i < hz * 3; i++) if (due(Math.round(1000*i/hz))) calls++;
    expect(Math.abs(calls - 3*hz/Math.ceil(hz/60))).toBeLessThanOrEqual(1);
  });

  it("does not count a single early callback as a high refresh display", () => {
    const due = lowCadence();
    expect([0,17,33,50,67,77,100,117,133,150].map(due).every(Boolean)).toBe(true);
  });

  it("switches refresh rate under touch and starts fresh after a pause", () => {
    const due = lowCadence();
    let calls = 0;
    for (let i = 0; i < 60; i++) if (due(i*1000/60)) calls++;
    for (let i = 0; i < 120; i++) if (due(1000+i*1000/120)) calls++;
    expect(Math.abs(calls-120)).toBeLessThan(5);
    expect(due(3200)).toBe(true);
    expect(due(3216)).toBe(true);
  });

  it("steps all subscribers together and preserves stop and frame-end semantics", () => {
    const runLoop = vi.fn<(fn: () => void) => void>(), stopLoop = vi.fn();
    let end = () => {};
    let time = 0;
    const renderer = { runLoop, stopLoop, onFrameEnd(fn: () => void) { end = fn; return () => { end = () => {}; }; } };
    const a = vi.fn(), b = vi.fn(), c = vi.fn();
    const game = paceLowLoop(renderer, () => time);
    game.runLoop(a);
    game.runLoop(a);
    game.runLoop(b);
    const off = game.onFrameEnd(c);
    expect(runLoop).toHaveBeenCalledOnce();
    const frame = runLoop.mock.calls[0]![0];
    for (let i = 0; i < 12; i++) {
      time = i * 1000/120;
      frame();
      end();
    }
    expect(a).toHaveBeenCalledTimes(6);
    expect(b).toHaveBeenCalledTimes(6);
    expect(c).toHaveBeenCalledTimes(6);
    off();
    game.stopLoop(a);
    time = 110;
    frame();
    end();
    expect(b).toHaveBeenCalledTimes(7);
    expect(a).toHaveBeenCalledTimes(6);
    expect(c).toHaveBeenCalledTimes(6);
    game.stopLoop();
    expect(stopLoop).toHaveBeenCalledOnce();
  });
});
