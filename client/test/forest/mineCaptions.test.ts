import { afterEach, expect, it, vi } from "vitest";
import { clearMineCaption, mineCaption, stepMineCaption } from "../../src/game/forest/mineInside/captions.js";
import { ThoughtVoice, takes, unrecorded } from "../../src/game/forest/mineScare/thoughtVoice.js";
import { mineThought, rememberLoss, resetThoughts } from "../../src/game/forest/mineInside/thoughts.js";
import { MINE_THOUGHTS as T, MINE_SOUNDS } from "../../src/game/forest/mineInside/words.js";

afterEach(clearMineCaption);
it("keeps a scare readable through a pause, preempts a footfall and expires on game time", () => {
  stepMineCaption(.016, 7);
  expect(mineCaption.line).toBe(MINE_SOUNDS.step);
  stepMineCaption(.016, 9);
  stepMineCaption(.1, 7);
  stepMineCaption(0, -1);
  expect(mineCaption.line).toBe(MINE_SOUNDS.cry);
  stepMineCaption(1.24, -1);
  expect(mineCaption.line).toBeNull();
});
it("keeps the lift, brass, rock and approach distinct and clears on exit", () => {
  for (const [i, line] of [MINE_SOUNDS.cage, MINE_SOUNDS.key, MINE_SOUNDS.rock, MINE_SOUNDS.near, MINE_SOUNDS.breath].entries()) {
    stepMineCaption(.016, i + 10);
    expect(mineCaption.line).toBe(line);
  }
  stepMineCaption(.016, 15);
  expect(mineCaption.line).toBe(MINE_SOUNDS.gear);
  clearMineCaption();
  expect(mineCaption.line).toBeNull();
});

afterEach(() => {
  vi.unstubAllGlobals();
  resetThoughts();
});

it("uses the exact ending lines on every attempt and accounts for a take for each thought", () => {
  expect(T.sun).toBe("I did it");
  for (let i = 0; i < 3; i++) {
    rememberLoss();
    expect(mineThought.line).toBe("I'm sorry");
  }
  // Every thought is either recorded, in the order of the recording's slots, or named as waiting for its take.
  expect([...takes, ...unrecorded].sort()).toEqual(Object.values(T).sort());
  expect(takes).toEqual(Object.values(T).filter((line) => !unrecorded.includes(line)));
});

it("resumes the same voice take without replaying it, and stops on exit", async () => {
  const start = vi.fn(), stop = vi.fn();
  const bus = {} as AudioNode;
  const ctx = {
    currentTime: 1,
    decodeAudioData: async () => ({}),
    createBufferSource: () => ({ start, stop, context: ctx, connect: (g: GainNode) => g }),
    createGain: () => ({ gain: { setTargetAtTime: vi.fn() }, connect: vi.fn() }),
  };
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(1) })));
  const voice = new ThoughtVoice();
  const tick = (pause = false) => voice.frame(ctx as unknown as AudioContext, bus, pause);
  mineThought.line = T.goal;
  tick();
  await new Promise(resolve => setImmediate(resolve));
  tick();
  tick();
  expect(start).toHaveBeenCalledTimes(1);
  expect(start).toHaveBeenCalledWith(1, 0, 3.2);
  ctx.currentTime = 1.5;
  tick(true);
  expect(stop).toHaveBeenCalledTimes(1);
  ctx.currentTime = 9;
  tick();
  expect(start).toHaveBeenLastCalledWith(9, 0.5, 2.7);
  rememberLoss();
  tick();
  expect(start).toHaveBeenLastCalledWith(9, 32, 3.2);
  voice.leave();
  expect(stop).toHaveBeenCalledTimes(3);
});

it("keeps the text when audio is unavailable, without requesting it every frame", async () => {
  const fetch = vi.fn(async () => ({ ok: false }));
  vi.stubGlobal("fetch", fetch);
  const speech = new ThoughtVoice();
  rememberLoss();
  for (let i = 0; i < 5; i++) speech.frame({} as AudioContext, {} as AudioNode, false);
  await Promise.resolve();
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(mineThought.line).toBe(T.lost);
  speech.leave();
});
