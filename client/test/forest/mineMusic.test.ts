import { afterEach, describe, expect, it } from "vitest";
import { whole } from "../../src/game/coldOpen/sound/dsp.js";
import { MineMusic, PARTS, voice } from "../../src/game/forest/mineScare/undertone.js";
import { CASE } from "../../src/game/forest/mineInside/case.js";
import { SNEAK, resetSneak } from "../../src/game/forest/mineInside/stealth.js";

function rig() {
  const targets: number[][] = [];
  const starts: number[] = [];
  let detached = false;
  const audio = {
    currentTime: 0,
    createGain() {
      const levels: number[] = [];
      targets.push(levels);
      return {
        gain: { value: 1, setTargetAtTime(level: number) { levels.push(level); } },
        connect() {},
        disconnect() { detached = true; },
      };
    },
    createBufferSource() {
      return {
        playbackRate: { value: 1 },
        connect(to: unknown) { return to; },
        start(at: number) { starts.push(at); },
      };
    },
  };
  const sample = {} as AudioBuffer;
  const music = new MineMusic(() => sample);
  return {
    starts, targets,
    frame(time: number, quiet = false) {
      audio.currentTime = time;
      music.frame(audio as unknown as AudioContext, {} as AudioNode, quiet, false);
    },
    leave() { music.leave(); return detached; },
  };
}

afterEach(() => {
  resetSneak();
  CASE.visit = 0;
  CASE.paused = CASE.final = false;
});

describe("music in the workings", () => {
  for (const part of PARTS) {
    it(part + " has a soft attack and release and leaves headroom", () => {
      const sound = whole(voice(part));
      for (const channel of [sound.left, sound.right]) {
        let peak = 0;
        for (let i = 0; i < channel.length; i++) peak = Math.max(peak, Math.abs(channel[i]!));
        expect(peak).toBeGreaterThan(.3);
        expect(peak).toBeLessThan(.85);
        expect(channel[0]).toBeCloseTo(0);
        expect(channel.at(-1)).toBeCloseTo(0);
      }
    });
  }

  it("changes intensity without restarting phrases when the guard turns and the player hides", () => {
    const r = rig();
    CASE.visit = 1;
    SNEAK.room = 0;
    for (let i = 0; i <= 40; i++) r.frame(i / 10);
    expect(r.starts).toEqual([0, 1.2, 3.6]);
    const bow = r.targets[2]!;
    const danger = bow.at(-1)!;
    SNEAK.hidden = true;
    r.frame(4.1);
    expect(bow.at(-1)).toBeLessThan(danger);
    SNEAK.hidden = false;
    SNEAK.alarm = .8;
    r.frame(4.2);
    expect(bow.at(-1)).toBeGreaterThan(danger);
    expect(r.starts).toHaveLength(3);
    r.frame(4.3, true);
    expect(r.targets[0]!.at(-1)).toBe(0);
    expect(r.leave()).toBe(true);
  });

  it("does not queue missed notes after a pause and times the rail to the cage reveal", () => {
    const r = rig();
    r.frame(0);
    CASE.paused = true;
    r.frame(2);
    r.frame(100);
    expect(r.starts).toEqual([0]);
    CASE.paused = false;
    r.frame(101);
    expect(r.starts).toEqual([0, 101]);
    CASE.final = true;
    r.frame(104);
    r.frame(105);
    r.frame(106);
    r.frame(106.6);
    expect(r.starts.at(-1)).toBeCloseTo(106.65);
    CASE.film = 8;
    r.frame(112, true);
    expect(r.targets[0]!.at(-1)).toBeGreaterThan(0);
    CASE.film = 14.5;
    r.frame(118, true);
    expect(r.targets[0]!.at(-1)).toBe(0);
    CASE.film = 0;
  });
});
