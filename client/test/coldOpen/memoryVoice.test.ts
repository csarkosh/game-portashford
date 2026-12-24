import { describe, expect, it } from "vitest";
import { CUES, HER_GAIN, farCutoff, farGain } from "../../src/game/coldOpen/homeMusic.js";
import { MEMORIES, MEMORY_LINES } from "../../src/game/coldOpen/memories.js";
import { AFTER, LINGER, MemoryVoice, OVERLAP } from "../../src/game/coldOpen/memoryVoice.js";
import { THOUGHTS } from "../../src/game/coldOpen/words.js";
import type { WalkHome } from "../../src/game/coldOpen/walkHome.js";
import { WalkView } from "../../src/game/coldOpen/walkView.js";

const seconds = (cue: number) => CUES[cue]![1];
const scene = (index: number, t: number, x = 10, z = 20, yaw = 0) => ({ index, x, z, yaw, t });

describe("the memories' lines", () => {
  it("gives each memory one recorded line with its caption, spoken inside the memory", () => {
    expect(THOUGHTS).toHaveLength(CUES.length);
    expect(MEMORY_LINES.map((l) => THOUGHTS[l.cue])).toEqual([
      "There you are, honey. Come here. You're freezing.",
      "We love you. You're always welcome here.",
      "Move over a little. I want to sit by you.",
    ]);
    MEMORY_LINES.forEach((line, i) => {
      expect(line.at).toBeGreaterThan(0);
      expect(line.at + seconds(line.cue)).toBeLessThan(MEMORIES[i]!.seconds);
    });
  });

  it("cuts the dinner's line from inside the ending's reply, which is still whole for the ending", () => {
    const whole = CUES[19]!, part = CUES[MEMORY_LINES[1].cue]!;
    expect(part[0]).toBeGreaterThan(whole[0]);
    expect(part[0] + part[1]).toBeLessThanOrEqual(whole[0] + whole[1]);
    expect(THOUGHTS[19]).toContain(THOUGHTS[MEMORY_LINES[1].cue]!);
  });

  it("says a memory's line once, from its moment, from where its speaker stands", () => {
    const voice = new MemoryVoice(), line = MEMORY_LINES[0];
    expect(voice.step([scene(0, line.at - 0.1)], 5, -1, false, seconds)).toBe(false);
    expect(voice.index).toBe(-1);
    expect(voice.step([scene(0, line.at)], 5.1, -1, false, seconds)).toBe(true);
    expect([voice.index, voice.cue]).toEqual([0, line.cue]);
    // The scene faces +z at yaw 0: its +x is the world's +x there.
    expect(voice.from.x).toBeCloseTo(10 + line.x);
    expect(voice.from.z).toBeCloseTo(20 + line.z);
    const end = 5.1 + seconds(line.cue) + LINGER;
    expect(voice.step([scene(0, line.at + 1)], end - 0.01, -1, false, seconds)).toBe(false);
    expect(voice.index).toBe(0);
    voice.step([scene(0, 8)], end, -1, false, seconds);
    expect(voice.index).toBe(-1);
    // Never again, however long the memory is looked at.
    expect(voice.step([scene(0, line.at + 0.5)], end + 10, -1, false, seconds)).toBe(false);
  });

  it("starts as her thought is about to end: OVERLAP seconds before its last sound, not before", () => {
    const voice = new MemoryVoice(), line = MEMORY_LINES[2];
    expect(OVERLAP).toBe(0.6);
    expect(voice.step([scene(2, line.at + 1)], 3, 2, false, seconds)).toBe(false);
    expect(voice.step([scene(2, line.at + 1.5)], 4, OVERLAP + 0.01, false, seconds)).toBe(false);
    expect(voice.step([scene(2, line.at + 1.6)], 4.1, OVERLAP, false, seconds)).toBe(true);
  });

  it("starts at once when no thought of hers is under way, but never before the memory is ready", () => {
    const voice = new MemoryVoice(), line = MEMORY_LINES[1];
    expect(voice.step([scene(1, 0)], 1, -1, false, seconds)).toBe(false);
    expect(voice.step([scene(1, line.at - 0.01)], 1.1, -1, false, seconds)).toBe(false);
    expect(voice.step([scene(1, line.at)], 1.2, -1, false, seconds)).toBe(true);
  });

  it("holds her later thoughts while the memory's line is under way and for AFTER seconds past it, and never before", () => {
    const voice = new MemoryVoice(), line = MEMORY_LINES[1];
    expect(AFTER).toBe(0.5);
    // A lit memory with its line still to say holds nothing: her lantern thought starts right away.
    expect(voice.holds(0)).toBe(false);
    expect(voice.holds(1)).toBe(false);
    voice.step([scene(1, line.at)], 6, -1, false, seconds);
    const end = 6 + seconds(line.cue) + LINGER;
    expect(voice.holds(7)).toBe(true);
    voice.step([scene(1, 9)], end, -1, false, seconds);
    expect(voice.holds(end + AFTER - 0.01)).toBe(true);
    expect(voice.holds(end + AFTER)).toBe(false);
  });

  it("says nothing for a memory that is already over when first seen", () => {
    const voice = new MemoryVoice(), over = MEMORIES[0].seconds + 1.2;
    expect(voice.step([scene(0, over)], 2, -1, false, seconds)).toBe(false);
    expect(voice.holds(2)).toBe(false);
  });

  it("is cut when the walk freezes or ends, and is not said again", () => {
    const voice = new MemoryVoice(), line = MEMORY_LINES[0];
    voice.step([scene(0, line.at)], 1, -1, false, seconds);
    expect(voice.step([scene(0, line.at + 0.5)], 1.5, -1, true, seconds)).toBe(false);
    expect(voice.index).toBe(-1);
    expect(voice.step([scene(0, line.at + 1)], 2, -1, false, seconds)).toBe(false);
  });

  it("is quieter than her own voice, falls off with distance, and is more muffled far off and behind", () => {
    expect(farGain(0)).toBeLessThan(HER_GAIN);
    expect(farGain(20)).toBeLessThan(farGain(3));
    expect(farCutoff(20, 1)).toBeLessThan(farCutoff(3, 1));
    expect(farCutoff(3, -1)).toBeLessThan(farCutoff(3, 1));
  });

  // The recording's three memory cues were measured through a 2-pole low-pass (Q 0.5) and a 300 Hz high-pass (a phone speaker): from 900 Hz
  // up it costs at most 2.7 dB of level, and 3.4 dB at 700 Hz. Three and a half dB is the bound used here.
  const FILTER_LOSS_DB = 3.5;
  const under = (gap: number, front: number) => 20 * Math.log10(farGain(gap) / HER_GAIN) - FILTER_LOSS_DB * (farCutoff(gap, front) >= 900 ? 1 : 2);

  it("keeps a memory's line within 8 dB of her own voice after its filter, and obviously muffled, where a player stands", () => {
    for (const gap of [2, 3, 5, 8]) for (const front of [1, -1]) {
      const cut = farCutoff(gap, front);
      expect(cut).toBeGreaterThanOrEqual(900);
      expect(cut).toBeLessThanOrEqual(1600);
      expect(under(gap, front)).toBeGreaterThanOrEqual(-8);
    }
    // The pinned values at 3 m and 8 m in front.
    expect([farGain(3), farCutoff(3, 1)]).toEqual([.78 / 1.075, 1600 / 1.06]);
    expect([farGain(8), farCutoff(8, 1)]).toEqual([.78 / 1.2, 1600 / 1.16]);
    // A player who keeps walking is 11 to 25 m on, behind her, when the line starts (traced on the walk): still heard.
    for (const gap of [12, 17.5, 25]) expect(under(gap, -1)).toBeGreaterThanOrEqual(-8);
  });

  it("weaves a lantern's memory with her thoughts on the walk's own view: the memory speaks first, then she answers", () => {
    const scenes = [scene(0, 0, 0, 5)];
    const walk = {
      opened: true, returned: true, frozen: false, won: false, final: false, calm: false, offPath: false, started: 1, progress: 0.27, lamp: 0,
      checkpoint: { index: 0 }, hunt: { body: null }, night: {}, lights: { scenes }, stage: { eye: { x: 0, y: 1.6, z: 0 } }, yaw: 0,
    } as unknown as WalkHome;
    const captions: [number, string | null][] = [];
    let t = 0;
    const view = new WalkView((line) => captions.push([Math.round(t * 10) / 10, line]), walk, false, {} as HTMLCanvasElement, () => true);
    for (let i = 0; i < 200; i++) {
      t = (i + 1) * 0.1;
      scenes[0] = scene(0, t, 0, 5);
      view.frame(walk, 0.1, null, null);
    }
    view.stop();
    // Her lantern thought starts first and is held by nothing; the memory's line comes in as hers is about to end, and she says no more until after it.
    const line = MEMORY_LINES[0], her = captions[0]![0], herEnd = her + seconds(6);
    expect(captions.map((c) => c[1])).toEqual([THOUGHTS[6], THOUGHTS[line.cue], null, null]);
    expect(captions[0]![1]).toBe("Maybe things can change.");
    expect(captions[1]![0]).toBeGreaterThanOrEqual(herEnd - OVERLAP - 0.11);
    expect(captions[1]![0]).toBeLessThanOrEqual(herEnd - OVERLAP + 0.11);
    const memoryEnd = captions[1]![0] + seconds(line.cue) + LINGER;
    expect(captions[2]![0]).toBeCloseTo(memoryEnd, 0);
  });
});
