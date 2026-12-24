import { expect, it } from "vitest";
import { makeWorld } from "../../../../client/src/wood/world/place.ts";
import { doorsOf } from "../../../../client/src/wood/world/progress.ts";
import { Run } from "../../../../client/src/wood/world/run.ts";
import { BODY_R, SPRINT_SPEED, WALK_SPEED, headingOf, stepTo } from "../../../../client/src/wood/world/step.ts";
import { constrain } from "../../../../client/src/wood/world/walk.ts";

const DT = 1 / 60;
const IN = { forward: 0, strafe: 0, yaw: 0, sprint: false };
const len = (a, b) => Math.sqrt((a.x - b.x) ** 2 + (a.z - b.z) ** 2);

it("stepTo with no input stays where it is", () => {
  expect(stepTo({ x: 3, z: 4 }, { ...IN, yaw: 1 }, DT)).toEqual({ x: 3, z: 4 });
});

it("stepTo forward at yaw 0 goes +z by WALK_SPEED*dt", () => {
  const to = stepTo({ x: 3, z: 4 }, { ...IN, forward: 1 }, DT);
  expect(Math.abs(to.z - 4 - (WALK_SPEED * DT))).toBeLessThan(1e-12);
  expect(to.x).toBe(3);
});

it("stepTo diagonal is no faster than straight", () => {
  const from = { x: 3, z: 4 };
  const a = len(from, stepTo(from, { ...IN, forward: 1, strafe: 1, yaw: 0.7 }, DT));
  const b = len(from, stepTo(from, { ...IN, forward: 1, yaw: 0.7 }, DT));
  expect(Math.abs(a - b)).toBeLessThan(1e-12);
});

it("stepTo sprint uses SPRINT_SPEED", () => {
  const from = { x: 0, z: 0 };
  const d = len(from, stepTo(from, { ...IN, forward: 1, sprint: true }, DT));
  expect(Math.abs(d - SPRINT_SPEED * DT)).toBeLessThan(1e-12);
});

it("stepTo matches Run.move for random inputs", () => {
  const world = makeWorld(1);
  const run = new Run({ seed: 1 }, undefined, world);
  let s = 12345;
  const rnd = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
  for (let i = 0; i < 200; i++) {
    const input = {
      forward: Math.round(rnd() * 2 - 1),
      strafe: Math.round(rnd() * 2 - 1),
      yaw: rnd() * 6.28,
      sprint: rnd() < 0.5,
      use: false,
    };
    const from = { ...run.player };
    const doors = doorsOf(world, run.progress);
    run.tick(input, DT);
    expect(run.player).toEqual(constrain(world, doors, stepTo(from, input, DT), from, BODY_R));
  }
});

it("Run.tick with a body sets the heading as a step would", () => {
  const run = new Run({ seed: 1 });
  const body = { x: 10, z: 10 };
  run.tick({ forward: 1, strafe: 0, yaw: 0.5, sprint: false, use: false }, DT, body);
  expect(run.heading).toBe(headingOf({ forward: 1, strafe: 0, yaw: 0.5 }, 0));
  expect(run.heading).toBe(0.5);
  run.tick({ forward: 0, strafe: 0, yaw: 2, sprint: false, use: false }, DT, body);
  expect(run.heading).toBe(0.5);
  expect(headingOf({ forward: 0, strafe: 1, yaw: 1 }, 9)).toBe(1 + Math.atan2(1, 0));
});

it("Run.tick with a body takes the body's place and does not step", () => {
  const run = new Run({ seed: 1 });
  run.tick({ forward: 1, strafe: 0, yaw: 0, sprint: false, use: false }, DT, { x: 10, z: 10 });
  expect(run.player).toEqual({ x: 10, z: 10 });
});
