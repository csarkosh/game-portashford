import { expect, it } from "vitest";
import { Run } from "../../../client/src/wood/world/run.ts";
import { actionsFor } from "../../../client/src/wood/world/progress.ts";
import { INTERACT_BIT, LAMP_BIT } from "../../../client/src/sim/car/tuning.ts";
import { pointerFeed, promptFor, runInput } from "../../../client/src/game/redhunt/frame.ts";

const cmd = (moveX, moveZ, buttons = 0) => ({ moveX, moveZ, buttons });
const actionOf = (run, kind) => actionsFor(run.world, run.progress).find((a) => a.kind === kind);

it("runInput passes moveX as strafe and moveZ as forward", () => {
  const input = runInput(cmd(0.5, -1), 1.25, true);
  expect(input).toEqual({ forward: -1, strafe: 0.5, yaw: 1.25, sprint: true, use: false });
});

it("runInput reads use from INTERACT_BIT only", () => {
  expect(runInput(cmd(0, 0, INTERACT_BIT), 0, false).use).toBe(true);
  expect(runInput(cmd(0, 0, INTERACT_BIT | LAMP_BIT), 0, false).use).toBe(true);
  expect(runInput(cmd(0, 0, LAMP_BIT), 0, false).use).toBe(false);
  expect(runInput(cmd(0, 0, 0), 0, false).use).toBe(false);
});

it("promptFor is null away from every action and the label near the phone", () => {
  const run = new Run({ seed: 7 });
  run.player = { x: run.world.start.x, z: run.world.start.z };
  expect(promptFor(run)).toBeNull();
  const phone = actionOf(run, "phone");
  run.player = { x: phone.at.x, z: phone.at.z };
  expect(promptFor(run)).toBe(phone.label);
  for (const seed of [1, 7, 19]) {
    const r = new Run({ seed });
    const tool = actionOf(r, "tool");
    if (!tool) continue;
    r.player = { x: tool.at.x, z: tool.at.z };
    expect(promptFor(r)).toBeNull();
    r.progress.read=true;
    expect(promptFor(r)).toBe(tool.label);
    return;
  }
  throw new Error("no seed had a tool lying");
}, 60000);

it("pointerFeed stays anchored to the destination as the player moves", () => {
  const run = new Run({ seed: 7 });
  const feed = pointerFeed(run);
  expect(feed.title).toBe(run.goal);
  expect(feed.target).toEqual(run.destination);
  run.player = {...run.world.gates[0].at};
  expect(pointerFeed(run).target).toEqual(feed.target);
  expect(feed.target).not.toBeNull();
  expect(typeof feed.detail).toBe("string");
});

it("pointerFeed is empty while phase is caught", () => {
  const run = new Run({ seed: 7 });
  run.phase = "caught";
  expect(pointerFeed(run)).toEqual({ title: "", detail: "", target: null });
  run.phase = "won";
  expect(pointerFeed(run).target).toBeNull();
});

it("pointerFeed has no target while a prompt is offered", () => {
  const run = new Run({ seed: 7 });
  expect(pointerFeed(run, false).target).not.toBeNull();
  const offered = pointerFeed(run, true);
  expect(offered.target).toBeNull();
  expect(offered.title).toBe(pointerFeed(run, false).title);
  expect(offered.title).not.toBe("");
});
