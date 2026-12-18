import { expect, it } from "vitest";
import { Hunt } from "../../../client/src/wood/hunt.ts";
import { woodMusic } from "../../../client/src/wood/music.ts";
import { woodInstruments } from "../../../client/src/wood/timbres.ts";

function rig() {
  const notes = [],
    levels = [];
  const score = woodMusic(
    (...n) => notes.push(n),
    (...g) => levels.push(g),
  );
  const h = new Hunt();
  function frame(now, near = 0) {
    score.update(h, now, near);
    h.cues.length = 0;
  }
  return { h, frame, notes, levels, score };
}

it("the bell changes orchestration, leaving room for the chain, the toll and rising shadows", () => {
  const { h, frame, notes, levels } = rig();
  frame(0);
  expect(notes.map((n) => n[1])).toEqual(["piano", "bass"]);
  h.warned = true;
  frame(2);
  expect(levels.at(-1)[1]).toBeLessThan(0.4);
  h.warned = false;
  h.active = true;
  h.cycle = 1;
  h.sinceRing = 0;
  frame(4);
  expect(levels.slice(-2).map((l) => l.slice(0, 2))).toEqual([
    ["night", 0],
    ["hunt", 0.24],
  ]);
  h.sinceRing = 1.3;
  frame(5.3);
  expect(notes.slice(2).map((n) => n[1])).toEqual(["bass", "strain", "bow", "dread"]);
  expect(levels.find(([part, gain]) => part === "night" && gain === 0)[2]).toBeGreaterThan(0.7);
  frame(6, 1);
  const peak = levels.at(-1)[1];
  expect(peak).toBeGreaterThan(1);
  h.cues.push("rise");
  frame(6.1, 1);
  expect(levels.at(-1)[1]).toBeLessThan(0.6 * peak);
  frame(7.1, 1);
  expect(levels.at(-1)[1]).toBe(peak);
  h.active = false;
  h.sinceRing = 0;
  frame(8);
  expect(levels.at(-2)).toEqual(["hunt", 0, 0.78]);
  expect(notes.at(-2).slice(0, 2)).toEqual(["night", "piano"]);
  expect(notes.at(-2)[3]).not.toBe(notes[0][3]);
});

it("the piano gets an answer as repairs progress, without retriggering on each frame", () => {
  const { h, frame, notes } = rig();
  frame(0);
  frame(2.36);
  const answer = notes.at(-1);
  expect(answer[1]).toBe("bow");
  h.lit = 7;
  frame(11.36);
  expect(notes.at(-1)[2]).toBeGreaterThan(answer[2] * 1.8);
  const count = notes.length;
  for (let i = 0; i < 20; i++) frame(11.36);
  expect(notes).toHaveLength(count);
  frame(100);
  expect(notes.length - count).toBeLessThanOrEqual(3);
});

it("a capture silences the hunt and automatic restart opens on the quiet phrase", () => {
  const { h, frame, levels, notes, score } = rig();
  h.active = true;
  h.cycle = 1;
  frame(1);
  h.phase = "caught";
  frame(2);
  expect(levels.at(-1).slice(0, 2)).toEqual(["hunt", 0]);
  const n = notes.length;
  frame(4);
  expect(notes).toHaveLength(n);
  score.reset();
  score.update(h.restart(), 5, 0);
  expect(notes.at(-2).slice(0, 2)).toEqual(["night", "piano"]);
});

it("the call quickly fades both ambient buses and stops scheduling their notes", () => {
  const { h, frame, levels, notes } = rig();
  frame(0);
  h.active = true;
  frame(7);
  const noteCount = notes.length;
  h.phase = "won";
  frame(12);
  expect(levels.slice(-2)).toEqual([
    ["night", 0, 0.105],
    ["hunt", 0, 0.105],
  ]);
  frame(23);
  expect(notes).toHaveLength(noteCount);
});

it("the shared bow and new wood instruments decay to silence with headroom", () => {
  for (const sound of Object.values(woodInstruments())) {
    for (const channel of [sound.left, sound.right]) {
      let peak = 0;
      for (const sample of channel) peak = Math.max(peak, Math.abs(sample));
      expect(peak).toBeGreaterThan(0.4);
      expect(peak).toBeLessThan(0.85);
      expect(channel[0]).toBeCloseTo(0);
      expect(channel.at(-1)).toBeCloseTo(0);
    }
  }
});

it("spaces speech around piano and string attacks without delaying the phone conversation", () => {
  const { h, frame, score } = rig();
  frame(0);
  expect(score.speechDelay(0)).toBeCloseTo(0.34);
  expect(score.speechDelay(1)).toBeCloseTo(0.1);
  h.active = true;
  h.cycle = 1;
  frame(2);
  frame(2.1);
  expect(score.speechDelay(2.1)).toBeCloseTo(0.19);
  h.phase = "won";
  frame(3);
  expect(score.speechDelay(3)).toBe(0);
});
