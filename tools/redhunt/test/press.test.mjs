import { expect, it } from "vitest";
import { Run } from "../../../client/src/wood/world/run.ts";
import { actionAt, actionsFor } from "../../../client/src/wood/world/progress.ts";
import { createPress } from "../../../client/src/game/redhunt/press.ts";
import { CORD, createHandset } from "../../../client/src/game/redhunt/handset.ts";

const DT = 1 / 60;
const IDLE = { forward: 0, strafe: 0, yaw: 0, sprint: false };
const A = { area: 3, kind: "phone", part: 0 }, B = { area: 0, kind: "work", part: 1 };

/** A run whose player stands at the phone under the bell. */
function atPhone() {
  const run = new Run({ seed: 17 });
  const { x, z } = actionsFor(run.world, run.progress).find((a) => a.kind === "phone").at;
  run.player = { x, z };
  return { run, body: { x, z } };
}

it("one short click lifts the phone; the same click given to the rules alone does not", () => {
  const seen = [];
  for (const helped of [false, true]) {
    const { run, body } = atPhone();
    const press = createPress();
    press.step(false, true, null, 0);
    // The button is down for three frames, then two seconds go by.
    for (let i = 0; i < 123; i++) {
      const at = actionAt(run.world, run.progress, run.player);
      const down = i < 3;
      run.tick({ ...IDLE, use: helped ? press.step(down, true, at, run.lines) : down }, DT, body);
    }
    seen.push([run.progress.read, run.lines]);
  }
  expect(seen).toEqual([[false, 0], [true, 1]]);
}, 120000);

it("a click does one thing: the next needs another", () => {
  const press = createPress();
  press.step(false, true, A, 0);
  const uses = [press.step(true, true, A, 0), press.step(false, true, A, 0), press.step(false, true, A, 1), press.step(false, true, A, 1), press.step(true, true, A, 1)];
  expect(uses).toEqual([true, true, false, false, true]);
});

it("walking off, or another thing coming nearer, lets the press go", () => {
  const off = createPress(), other = createPress();
  for (const p of [off, other]) {
    p.step(false, true, A, 0);
    p.step(true, true, A, 0);
  }
  expect([off.step(false, true, null, 0), off.step(false, true, A, 0), other.step(false, true, B, 0)]).toEqual([false, false, false]);
});

it("a press with nothing in reach is not kept for what is walked up to", () => {
  const press = createPress();
  press.step(false, true, null, 0);
  press.step(true, true, null, 0);
  expect(press.step(false, true, A, 0)).toBe(false);
});

it("the click that takes the mouse back from a pause uses nothing", () => {
  const press = createPress();
  press.tap();
  expect([press.step(true, false, A, 0), press.step(false, false, A, 0), press.step(false, true, A, 0)]).toEqual([false, false, false]);
  const held = createPress();
  held.step(true, false, A, 0);
  // Still held as play comes back: the rules see the button, but it is not a new press once let go.
  held.step(true, true, A, 0);
  expect(held.step(false, true, A, 0)).toBe(false);
});

it("a tap too short for the command to show still counts", () => {
  const press = createPress();
  press.step(false, true, A, 0);
  press.tap();
  expect([press.step(false, true, A, 0), press.step(false, true, A, 0)]).toEqual([true, true]);
});

it("the handset comes up with the use, stays through the first lines, and goes back", () => {
  const h = createHandset();
  const run = (seconds, using, away = 0.8) => { let v = 0; for (let t = 0; t < seconds; t += DT) v = h.step(DT, using, away); return v; };
  expect(run(0.5, true)).toBeGreaterThan(0.3);
  expect(run(0.4, true)).toBe(1);
  h.took(0);
  expect([run(1, false), run(3.5, false), run(1.2, false)]).toEqual([1, 1, 0]);
  // Heard again it is up a moment; let go of by walking off it goes back at once; answered it stays.
  h.took(1);
  expect(run(1, false)).toBe(1);
  expect(run(1, false, CORD + 1)).toBe(0);
  h.took(2);
  expect(run(20, false)).toBe(1);
});
