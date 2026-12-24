import { expect, it } from "vitest";
import { Run } from "../../../client/src/wood/world/run.ts";
import { CLUE_SECONDS, WRONG_SECONDS, createClues } from "../../../client/src/game/redhunt/clue.ts";

const set = (run, line, cues = []) => {
  run.line = line;
  run.lines++;
  return cues;
};

it("shows each thing the run says, 4.9 s, and 3.3 s for a wrong move", () => {
  const run = new Run({ seed: 7 });
  const clues = createClues();
  expect(clues.feed([], run)).toBeNull();
  expect(clues.feed(set(run, "A", ["work"]), run)).toEqual({ text: "A", seconds: CLUE_SECONDS });
  expect(clues.feed([], run)).toBeNull();
  expect(clues.feed(set(run, "B", ["wrong"]), run)).toEqual({ text: "B", seconds: WRONG_SECONDS });
  expect(CLUE_SECONDS).toBe(4.9);
  expect(WRONG_SECONDS).toBe(3.3);
}, 120000);

it("the same words said again are shown again, with or without a cue", () => {
  const run = new Run({ seed: 7 });
  const clues = createClues();
  clues.feed(set(run, "One span of the line is still dead."), run);
  expect(clues.feed([], run)).toBeNull();
  expect(clues.feed(set(run, "One span of the line is still dead."), run)?.text).toBe("One span of the line is still dead.");
}, 120000);

it("nothing for empty words, and a new run starts with nothing said", () => {
  const run = new Run({ seed: 7 });
  const clues = createClues();
  expect(clues.feed(set(run, ""), run)).toBeNull();
  clues.feed(set(run, "A", ["work"]), run);
  const woke = run.restart();
  expect(clues.feed([], woke)).toBeNull();
  expect(clues.feed(set(woke, "C", ["work"]), woke)?.text).toBe("C");
}, 120000);

it("a real action (holding use at the phone) sets the line and counts it", async () => {
  const { actionsFor } = await import("../../../client/src/wood/world/progress.ts");
  const run = new Run({ seed: 7 });
  const phone = actionsFor(run.world, run.progress).find((a) => a.kind === "phone");
  run.player = { x: phone.at.x, z: phone.at.z };
  const use = { forward: 0, strafe: 0, yaw: 0, sprint: false, use: true };
  const clues = createClues();
  clues.feed([], run);
  for (let i = 0; i < 40 && run.lines === 0; i++) run.tick(use, 1 / 30, run.player);
  expect(run.lines).toBe(1);
  expect(clues.feed(run.cues, run)).toEqual({ text: run.line, seconds: CLUE_SECONDS });
}, 120000);
