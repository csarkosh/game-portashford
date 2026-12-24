import { expect, it } from "vitest";
import {
  Hunt,
  crowdLimit,
  sextonLimit,
  bearing,
  holdTime,
  finishTime,
  pickupPowerAt,
  pickupDuration,
} from "../../../client/src/wood/hunt.ts";
import { lengthTop, scriptFloor, groan } from "../../../client/src/wood/director.ts";
import { distance, stations, tower, radius, start, previewStart, pursuitStart, sitePoint, localPoint, onChurchGround, churchGround } from "../../../client/src/wood/region.ts";

import { script } from "../../../client/src/wood/story.ts";
import { entrances, gateCenters, markers } from "../../../client/src/wood/lines.ts";
function run(h, seconds, input = {}) {
  for (let i = 0; i < Math.round(seconds * 60); i++)
    h.tick(1 / 60, { forward: 0, right: 0, yaw: 0, sprint: false, held: false, ...input });
}
function travel(h, p, limit = 1.9) {
  for (let n = 0; n < 1000 && distance(h.player, p) > limit && h.phase === "walk"; n++)
    run(h, 1 / 60, { forward: 1, yaw: bearing(h.player, p), sprint: true });
  expect(h.phase, JSON.stringify({ player: h.player, p, time: h.time, k: h.killer?.kind })).toBe("walk");
  expect(distance(h.player, p), JSON.stringify({ player: h.player, p, time: h.time })).toBeLessThanOrEqual(limit);
}
// An idle player outside church ground is killed in about five seconds; clearing the pursuers keeps one alive so a longer clock can be read.
const quiet = (h) => { h.crowd.length = 0; h.monsters.length = 0; };
// Stands on church ground through the scripted hunt a splice began (the six-second floor) against real pursuit: nothing can reach a still player there.
function waitOutHunt(h) {
  expect(h.kind).toBe("script"); expect(onChurchGround(h.player)).toBe(true);
  for (let n = 0; n < 200 && h.kind === "script"; n++) run(h, 0.1);
  expect(h.phase).toBe("walk"); expect(h.kind).toBe("roam"); expect(h.active).toBe(false);
}
const use = (h) => run(h, holdTime + 0.04, { held: true });

const outside = { x: 0, z: -19 };
function pickUp(h) { h.player = { x: 0, z: -1.2 }; use(h); h.beginPhonePickup(); run(h, pickupDuration + 0.1); }
function untilCue(h, cue, limit, input) { let t = 0; while (!h.cues.includes(cue) && t < limit) { run(h, 1 / 60, input); t += 1 / 60; } return t; }

it("no hunt comes before the first pickup, and none while the player stays on church ground", () => {
  const h = new Hunt();
  run(h, 150, { held: true });
  expect(h.active).toBe(false); expect(h.cues).not.toContain("chain");
  pickUp(h);
  run(h, 150);
  expect(h.active).toBe(false); expect(h.cues).not.toContain("chain");
});
it("outside, the first groan comes 25 to 110 seconds after pickup and the toll 2.65 seconds later", () => {
  for (const seed of [1, 7, 19, 23, 24]) {
    const h = new Hunt({ seed, lit: 0, last: -1 });
    pickUp(h); h.player = { ...outside }; h.cues.length = 0;
    const t = untilCue(h, "chain", 111);
    expect(t).toBeGreaterThanOrEqual(25 - 2.65 - 0.05); expect(t).toBeLessThanOrEqual(110 - 2.65 + 0.05);
    expect(h.warned).toBe(true); expect(h.active).toBe(false);
    run(h, 2.7);
    expect(h.active).toBe(true); expect(h.cues).toContain("toll");
    expect(h.monsters.map((m) => m.kind)).toEqual(["sexton"]); expect(h.crowd.length).toBeGreaterThan(12);
    expect(h.remaining).toBeGreaterThanOrEqual(6 - 2.7); expect(h.remaining).toBeLessThanOrEqual(18);
  }
});
it("stepping onto church ground pauses the same countdown and stepping off resumes it", () => {
  const h = new Hunt({ seed: 19, lit: 0, last: -1 });
  pickUp(h); h.player = { ...outside }; run(h, 5);
  const left = h.remaining;
  h.player = { x: 0, z: -11.9 }; run(h, 40);
  expect(h.remaining).toBeCloseTo(left, 5);
  h.player = { x: 0, z: -12.1 }; run(h, 1);
  expect(h.remaining).toBeCloseTo(left - 1, 2);
  h.player = { x: 0, z: -11.9 }; run(h, 1); h.player = { x: 0, z: -12.1 }; run(h, 1);
  expect(h.remaining).toBeCloseTo(left - 2, 2);
});
it("a false groan warns, settles without a toll and leaves at least 12 quiet seconds", () => {
  const h = new Hunt({ seed: 19, lit: 0, last: -1, read: true });
  h.player = { ...outside };
  h.tollIn(2, false); run(h, 0.1);
  expect(h.warned).toBe(true); expect(h.cues).toContain("chain");
  run(h, 2.1);
  expect(h.warned).toBe(false); expect(h.active).toBe(false); expect(h.cues).not.toContain("toll");
  expect(h.monsters).toHaveLength(0); expect(h.remaining).toBeGreaterThanOrEqual(12);
});
it("a hunt clears on its own time and the next gap is at least 12 seconds", () => {
  const h = new Hunt({ seed: 19, lit: 0, last: -1, read: true });
  h.player = { ...outside }; h.tollIn(0.02); run(h, 0.05);
  expect(h.active).toBe(true);
  h.tollIn(0.02); run(h, 0.05);
  expect(h.active).toBe(false); expect(h.cues).toContain("return"); expect(h.crowd).toHaveLength(0);
  expect(h.remaining).toBeGreaterThanOrEqual(12); expect(h.remaining).toBeLessThanOrEqual(110);
});
it("a preview tolls 3.8 seconds after load without a pickup, and a restart replays no cue", () => {
  const h = new Hunt(); h.previewBell(); run(h, 3.9);
  expect(h.active).toBe(true);
  const again = h.restart();
  expect(again.active).toBe(false); expect(again.cues).toEqual([]);
});

it("the bell is unreachable as a control and the phone has no power at the start", () => {
  const h = new Hunt();
  travel(h, tower);
  use(h);
  expect(h.near).toBeNull();
  expect(h.read).toBe(true);
  expect(h.active).toBe(false);
  expect(h.phase).toBe("walk");
  expect(h.lit).toBe(0);
});
it("repeats the phone and rotates quiet-world thoughts until pickup", () => {
  const h = new Hunt();
  run(h, 1);
  expect(h.thought).not.toBe(script.arrival.text);
  expect(h.phoneRingTime).toBeGreaterThan(0);
  run(h, 2);
  expect(h.phoneRingTime).toBeNull();
  expect(h.cues.filter((cue) => cue === "phone")).toHaveLength(1);
  expect(h.thought).toBe(script.arrival.text);
  run(h, 11);
  expect(h.thought).toBe(script.phoneReminder1.text);
  expect(h.phoneRingTime).toBeGreaterThan(0);
  run(h, 13);
  expect(h.thought).toBe(script.phoneReminder2.text);
  h.tollIn(10);
  run(h, 10);
  expect(h.active).toBe(true);
  expect(h.thought).toBe(h.instruction);
  expect(h.cues.filter((cue) => cue === "phone")).toHaveLength(9);

  const pickup = new Hunt();
  run(pickup, 1);
  pickup.player = { x: 0, z: -1.2 };
  use(pickup);
  expect(pickup.cues).toContain("receiver");
  expect(pickup.phoneRingTime).toBeNull();
  run(pickup, 15);
  expect(pickup.cues.filter((cue) => cue === "phone")).toHaveLength(1);
});

it("holds the opening pickup for both lines and returns control facing an available objective", () => {
  const h = new Hunt();
  h.player = { x: 0, z: -1.2 };
  use(h);
  h.beginPhonePickup();
  const checkpoint = { ...h.player };
  run(h, 0.65, { forward: 1 });
  expect(h.thought).toBe(script.phoneHello.text);
  run(h, pickupPowerAt - 0.55, { forward: 1 });
  expect(h.thought).toBe(script.phonePower.text);
  expect(h.player).toEqual(checkpoint);
  run(h, pickupDuration - pickupPowerAt, { forward: 1 });
  expect(h.pickupTime).toBeNull();
  expect(h.available(h.selected)).toBe(true);
  run(h, 0.1, { forward: 1 });
  expect(h.player).not.toEqual(checkpoint);
});

it("speaks after sustained travel away from the first repair, with a cooldown", () => {
  const h = new Hunt();
  h.player = { x: 0, z: -1.2 };
  use(h);
  h.beginPhonePickup();
  run(h, pickupDuration + 0.05);
  const away = bearing(h.player, h.target) + Math.PI;
  run(h, 1, { forward: 1, yaw: away });
  expect(h.thought).not.toBe(script.offTrack1.text);
  run(h, 4);
  expect(h.thought).not.toBe(script.offTrack1.text);
  const toward = bearing(h.player, h.target);
  run(h, 1, { forward: 1, yaw: toward });
  expect(h.thought).not.toBe(script.offTrack1.text);
  run(h, 3.5, { forward: 1, yaw: away });
  expect(h.thought).toBe(script.offTrack1.text);
  run(h, 5, { forward: 1, yaw: away });
  expect(h.thought).not.toBe(script.offTrack2.text);
});

it("interrupts the pickup on the axle warning", () => {
  const h = new Hunt();
  h.player = { x: 0, z: -1.2 };
  use(h);
  h.beginPhonePickup();
  h.tollIn(2.66);
  run(h, 0.1);
  expect(h.warned).toBe(true);
  expect(h.pickupTime).toBeNull();
});

it("switches the compass freely without changing the objective", () => {
  const h = new Hunt();
  expect(h.target).toBe(tower);
  travel(h, tower);
  use(h);
  for (const i of [0, 1, 2]) {
    expect(h.selected).toBe(i);
    h.cycleTarget();
  }
  expect(h.count).toBe(0);
});
it("a released repair does not save partial work", () => {
  const h = new Hunt();
  h.previewSite(0);
  const spawn = { ...h.player };
  travel(h, sitePoint(0, -3.65, -1), 0.1);
  travel(h, sitePoint(0, 0, -1), 0.1);
  run(h, 0.5, { held: true });
  run(h, 0.04);
  expect(h.hold).toBe(0);
  expect(h.restart().player).toEqual(spawn);
  use(h);
  expect(h.stages[0]).toBe(1);
  expect(h.lit).toBe(0);
});
it("the roving demon closes distance and catches someone who never moves", () => {
  const h = new Hunt();
  h.tollIn(0.02);
  run(h, 0.5);
  const before = h.close;
  run(h, 1);
  expect(before - h.close).toBeCloseTo(2.06, 2);
  run(h, 6);
  expect(h.killer.kind).toBe("sexton");
  expect(h.phase).toBe("caught");
  const again = h.restart();
  expect(again.player).toEqual(start);
  expect(again.killer).toBeNull();
  expect(again.monsters).toHaveLength(0);
});
it("staggered crowds close the front, flanks and rear while keeping gates clear", () => {
  const h = new Hunt();
  h.previewBell();
  run(h, 3.86);
  expect(h.crowd.length).toBeGreaterThan(170);
  expect(h.crowd.length).toBeLessThanOrEqual(crowdLimit);
  const areas = new Set(h.crowd.map((s) => Math.floor(((bearing(previewStart, s) + Math.PI) * 4) / Math.PI)));
  expect(areas.size).toBeGreaterThanOrEqual(6);
  const yaw = bearing(previewStart, h.target);
  const depth = h.crowd.slice(0, 72).map((s) => (s.x - previewStart.x) * Math.sin(yaw) + (s.z - previewStart.z) * Math.cos(yaw));
  for (const range of [7, 8.42, 9.84, 16, 17.42, 18.84])
    expect(depth.filter((z) => Math.abs(z - range) < 0.5)).toHaveLength(12);
  run(h, 4);
  for (const s of h.crowd) {
    const moved = distance(s.origin, previewStart) - distance(s, previewStart);
    if (h.crowd.indexOf(s) < 72) expect(moved).toBeGreaterThan(0.9);
    expect(moved).toBeLessThan(2);
  }
  h.monsters = [];
  h.player = { x: -24, z: -14 };
  run(h, 1);
  for (const s of h.crowd) {
    expect(distance(s, s.origin)).toBeLessThan(4);
    expect(distance(s, tower)).toBeGreaterThanOrEqual(2.52);
    for (let i = 0; i < 3; i++) {
      expect(h.inside(i, s)).toBe(i === s.yard);
      for (const u of gateCenters) expect(distance(s, sitePoint(i, u, -5.3))).toBeGreaterThanOrEqual(2.25);
    }
  }
});
it("shadows hold a line across a straight approach", () => {
  const h = new Hunt();
  h.previewBell();
  run(h, 3.86);
  const yaw = bearing(h.player, h.target);
  run(h, 1.62, { forward: 1, sprint: true, yaw });
  expect(distance(previewStart, h.player)).toBeLessThan(7.5);
  expect(h.active).toBe(true);
});
it("two successive captures keep the last repair and clear every pursuer", () => {
  let h = new Hunt();
  h.previewSite(0);
  travel(h, sitePoint(0, -3.65, -1), 0.1);
  travel(h, sitePoint(0, 0, -1), 0.1);
  use(h);
  for (let n = 0; n < 2; n++) {
    h.tollIn(0.02);
    run(h, 12);
    expect(h.phase).toBe("caught");
    h = h.restart();
    expect(h.phase).toBe("walk");
    expect(h.stages[0]).toBe(1);
    expect(h.active).toBe(false);
    expect(h.hold).toBe(0);
    expect(h.crowd).toHaveLength(0);
    expect(h.monsters).toHaveLength(0);
    expect(h.cues).toEqual([]);
  }
});

function repair(h, i, entry, verify = false) {
  const move = (u, v) => travel(h, sitePoint(i, u, v), 0.115);
  const x = gateCenters[entry];
  function step(kind) {
    expect(h.near?.kind).toBe(kind);
    use(h);
    run(h, 0.04);
    if (verify) {
      const copy = h.restart();
      expect(copy.save).toEqual(h.save);
      expect(copy.player).toEqual(h.checkpoint);
      expect(copy.active).toBe(false);
      // The step that finishes the repair starts its hunt: caught in it, the player wakes with that one switch undone and nothing else changed.
      if (h.complete(i)) {
        const expected = h.save;
        expected.lit &= ~(1 << i);
        expected.stages[i] = h.end(i) - 1;
        h.phase = "caught";
        const woken = h.restart();
        h.phase = "walk";
        expect(woken.save).toEqual(expected);
        expect(woken.player).toEqual(h.checkpoint);
      }
    }
  }
  if (!h.open(i, entry)) step("gate");
  expect(h.open(i, entry)).toBe(true);
  move(x, -1);
  move(0, -1);
  step("desk");
  const fault = h.fault(i);
  const approach = (k) => {
    if (i === 1) {
      move(0, 3.5);
      move(k ? 2.6 : -2.6, 3.5);
    } else move(k ? 3.3 : -3.3, -0.65);
  };
  if (verify) {
    approach(1 - fault);
    const before = h.save;
    step("work");
    expect(h.cues.at(-1)).toBe("wrong");
    expect(h.save).toEqual(before);
  }
  approach(fault);
  step("work");
  if (i === 2) for (let k = 0; k < 3; k++) step("work");
  if (i === 0) {
    approach(1 - fault);
    step("work");
  }
  if (i === 1) move(0, 3.5);
  move(0, -1);
  step("desk");
  expect(h.open(i, 2)).toBe(true);
  move(0, -6.45);
  expect(h.inside(i, h.player)).toBe(false);
}
for (let seed = 1; seed <= 24; seed++) {
  const blocked = Math.floor((seed - 1) / 8),
    [a, b] = [0, 1, 2].filter((i) => i !== blocked);
  for (const order of [
    [a, b, blocked],
    [a, blocked, b],
    [b, a, blocked],
    [b, blocked, a],
  ]) {
    it("run " + seed + " via " + order.join(" → ") + " preserves each latch, tool and ratchet across the bell", () => {
      let h = new Hunt({ seed, last: -1, lit: 0 });
      h.player = { x: 0, z: -1 };
      use(h);
      h.tollIn(600);
      for (const k of [0, 1]) {
        h.player = sitePoint(blocked, gateCenters[k], -6.23);
        use(h);
        expect(h.open(blocked, k)).toBe(false);
        run(h, 0.53, { forward: 1, sprint: true, yaw: bearing(h.player, stations[blocked]) });
        expect(localPoint(blocked, h.player).v).toBeLessThan(-5.3);
      }
      for (const i of order) {
        expect(h.available(i)).toBe(true);
        expect(h.action(tower)).toBeNull();
        const k = i === blocked ? entrances[i].findIndex((e) => e.tool === order[0]) : seed % 2;
        h.player = sitePoint(i, gateCenters[k], -6.21);
        repair(h, i, k, true);
        expect(h.complete(i)).toBe(true);
        h.tollIn(0.02);
        run(h, 0.1);
        expect(h.active).toBe(true);
        expect(h.crowd.length).toBeLessThanOrEqual(crowdLimit);
        h = h.restart();
        h.tollIn(600);
        expect(h.seed).toBe(seed);
      }
      expect(h.lit).toBe(7);
      run(h, 5);
      expect(h.cues.filter((c) => c === "phone")).toHaveLength(2);
      h.player = { x: 0, z: -1.2 };
      use(h);
      expect(h.phase).toBe("won");
      expect(h.monsters).toHaveLength(0);
    });
  }
}

function splice(h, i = 0) { h.stages[i] = h.end(i) - 1; h.player = { ...markers[i].desk }; use(h); run(h, 0.04); expect(h.complete(i)).toBe(true); }
const fresh = () => new Hunt({ seed: 19, read: true, last: -1, lit: 0 });

it("a forced value never outlives the groan it was set for", () => {
  const h = fresh(); h.player = { ...outside };
  h.tollIn(5); run(h, 2.5, {}); expect(h.warned).toBe(true);
  h.tollIn(1, false); run(h, 1.1);
  expect(h.active).toBe(false); expect(h.pendingReal).toBeNull();
});
it("a splice rings the phone, groans and tolls, every time", () => {
  for (const i of [0, 1]) {            // run 19 bars the well
    const h = fresh(); h.cues.length = 0;
    splice(h, i);
    expect(h.kind).toBe("script"); expect(h.cues).toContain("phone"); expect(h.phoneRingTime).not.toBeNull();
    run(h, 1.8); expect(h.warned).toBe(false);
    run(h, 0.3); expect(h.warned).toBe(true); expect(h.cues).toContain("chain");
    run(h, 2.65); expect(h.active).toBe(true);
    expect(h.remaining).toBeGreaterThan(59); expect(h.remaining).toBeLessThanOrEqual(60);
    expect(h.target).toMatchObject({ x: 0, z: 0 }); expect(h.warning).toBe("Run for the church.");
  }
});
// Reaches a real capture in the scripted hunt a splice began: stands still at the site until the pursuit has caught the player.
function caughtInScript(h) {
  for (let n = 0; n < 400 && h.phase === "walk"; n++) run(h, 0.1);
  expect(h.phase).toBe("caught");
}
function expectUndone(w, i, lit) {
  expect(w.phase).toBe("walk"); expect(w.complete(i)).toBe(false); expect(w.stages[i]).toBe(w.end(i) - 1);
  expect(w.lit).toBe(lit); expect(w.active).toBe(false); expect(w.monsters).toHaveLength(0); expect(w.crowd).toHaveLength(0);
  expect(w.cues).toEqual([]); expect(w.player).toEqual(markers[i].desk);
}
it("caught in a repair's scripted hunt, the player wakes at its site with the last switch undone, and pulling it again hunts again", () => {
  const h = fresh(); splice(h, 0); expect(h.kind).toBe("script");
  caughtInScript(h);
  const w = h.restart();
  expectUndone(w, 0, 0); expect(w.count).toBe(0); expect(w.target).toEqual(markers[0].desk);
  use(w); run(w, 0.04);
  expect(w.complete(0)).toBe(true); expect(w.kind).toBe("script"); expect(w.cues).toContain("phone");
  run(w, 3.5); expect(w.cues).not.toContain("toll"); expect(untilCue(w, "toll", 2)).toBeLessThan(1.5);
  expect(w.active).toBe(true); expect(w.remaining).toBeGreaterThan(54);
});
it("caught in two scripted hunts in a row, the repair is undone and redone each time", () => {
  let h = fresh(); splice(h, 0);
  for (let n = 0; n < 2; n++) {
    caughtInScript(h);
    h = h.restart(); expectUndone(h, 0, 0);
    use(h); run(h, 0.04); expect(h.complete(0)).toBe(true); expect(h.kind).toBe("script");
  }
});
it("caught in a roaming hunt that a splice turned scripted, the repair is undone", () => {
  const h = fresh(); h.player = { ...markers[0].desk }; h.stages[0] = h.end(0) - 1;
  h.tollIn(0.02); run(h, 0.05); expect(h.kind).toBe("roam");
  use(h); run(h, 0.04); expect(h.kind).toBe("script");
  caughtInScript(h); expectUndone(h.restart(), 0, 0);
});
it("caught again at the site before the switch is redone, the repair stays one step short", () => {
  const h = fresh(); splice(h, 0); caughtInScript(h);
  const w = h.restart(); w.tollIn(0.02); caughtInScript(w);
  expect(w.kind).toBe("roam");
  const v = w.restart(); expectUndone(v, 0, 0);
});
it("caught in a roaming hunt after the repair's own hunt has cleared, the repair stays complete", () => {
  const h = fresh(); splice(h, 0); run(h, 4.8); expect(h.active).toBe(true);
  h.player = { x: 0, z: -11.5 }; for (let n = 0; n < 200 && h.kind === "script"; n++) run(h, 0.1);
  expect(h.kind).toBe("roam"); expect(h.active).toBe(false);
  h.player = { ...markers[0].desk }; h.tollIn(0.02); caughtInScript(h);
  const w = h.restart(); expect(w.complete(0)).toBe(true); expect(w.stages[0]).toBe(w.end(0)); expect(w.lit).toBe(1);
});
it("a death in the third repair's hunt undoes it, the phone cannot win until it is pulled again, then the game is won", () => {
  const h = new Hunt({ seed: 19, read: true, last: 1, lit: 3 }); h.gates = 3;
  splice(h, 2); expect(h.lit).toBe(7); caughtInScript(h);
  const w = h.restart(); expectUndone(w, 2, 3); expect(w.count).toBe(2);
  w.player = { x: 0, z: -1.2 }; use(w); expect(w.phase).toBe("walk");
  w.player = { ...markers[2].desk }; use(w); run(w, 0.04); expect(w.lit).toBe(7); expect(w.kind).toBe("script");
  run(w, 4.8); expect(w.active).toBe(true);
  for (let i = 0; i < 70; i++) { run(w, 0.1); quiet(w); }
  w.player = { x: 0, z: -1.2 }; run(w, 0.05); expect(w.active).toBe(false);
  use(w); expect(w.phase).toBe("won");
});
it("caught after a step at another repair during the hunt, the player wakes at the undone repair's desk and the other step stays done", () => {
  const h = fresh(); splice(h, 0); const at = { ...h.checkpoint }; const last = h.last;
  h.player = { ...markers[1].desk }; use(h); run(h, 0.04);
  expect(h.stages[1]).toBeGreaterThan(0); expect(h.checkpoint).not.toEqual(at);
  caughtInScript(h);
  const w = h.restart();
  expectUndone(w, 0, 0); expect(w.checkpoint).toEqual(at); expect(w.last).toBe(last);
  expect(w.stages[1]).toBe(h.stages[1]);
});
it("the second pull is an ordinary splice for the director: its history carried and advanced", () => {
  const h = fresh(); splice(h, 0); caughtInScript(h);
  const w = h.restart(); expect(w.step).toBe(h.step);
  use(w); run(w, 0.04);
  expect(w.complete(0)).toBe(true); expect(w.kind).toBe("script"); expect(w.step).toBeGreaterThan(h.step);
});
it("a second splice during one scripted hunt, caught after it: only the later repair is undone", () => {
  const h = fresh(); splice(h, 0); run(h, 0.5);
  h.stages[1] = h.end(1) - 1; h.player = { ...markers[1].desk }; use(h); run(h, 0.04);
  expect(h.complete(1)).toBe(true); expect(h.complete(0)).toBe(true);
  caughtInScript(h);
  const w = h.restart(); expectUndone(w, 1, 1); expect(w.complete(0)).toBe(true); expect(w.stages[0]).toBe(w.end(0));
});
it("a scripted hunt lasts until the player is on church ground", () => {
  const h = fresh(); splice(h); run(h, 4.8); expect(h.active).toBe(true);
  h.player = { x: 0, z: -12.5 }; run(h, 1); expect(h.active).toBe(true);
  for (let i = 0; i < 55; i++) { run(h, 0.1); quiet(h); }   // past the six-second floor, still outside
  expect(h.active).toBe(true);
  h.player = { x: 0, z: -11.5 }; run(h, 0.05);
  expect(h.active).toBe(false); expect(h.cues).toContain("return"); expect(h.monsters).toHaveLength(0);
  expect(h.kind).toBe("roam"); expect(h.remaining).toBeGreaterThanOrEqual(12);
});
it("a splice during a roaming hunt makes that hunt the scripted one", () => {
  const h = fresh(); h.player = { ...markers[0].desk }; h.stages[0] = h.end(0) - 1;
  h.tollIn(0.02); run(h, 0.05); expect(h.kind).toBe("roam");
  use(h); run(h, 0.04);
  expect(h.complete(0)).toBe(true); expect(h.active).toBe(true); expect(h.kind).toBe("script");
  expect(h.remaining).toBeGreaterThan(59); expect(h.cues.filter((c) => c === "toll")).toHaveLength(1);
});
for (const real of [true, false])
  it("a splice during a " + (real ? "real" : "false") + " groan tolls with that groan", () => {
    const h = fresh(); h.player = { ...markers[0].desk }; h.stages[0] = h.end(0) - 1;
    run(h, 0.5, { held: true }); h.tollIn(1, real); run(h, 0.45, { held: true });
    expect(h.complete(0)).toBe(true); expect(h.warned).toBe(true); expect(h.kind).toBe("script");
    run(h, 0.7); expect(h.active).toBe(true); expect(h.cues.filter((c) => c === "chain")).toHaveLength(1);
  });
it("the third splice hunts the player home and the phone answers there", () => {
  const h = new Hunt({ seed: 19, read: true, last: 1, lit: 3 });
  h.gates = 3; splice(h, 2); expect(h.lit).toBe(7);
  run(h, 4.8); expect(h.active).toBe(true); expect(h.goal).toBe("Answer the phone");
  for (let i = 0; i < 60; i++) { run(h, 0.1); quiet(h); }   // past the six-second floor
  expect(h.active).toBe(true);
  h.player = { x: 0, z: -1.2 }; run(h, 0.05); expect(h.active).toBe(false);
  use(h); expect(h.phase).toBe("won");
});

it("a continuous run crosses both worlds and answers Mum, the splices hunting it home, without teleporting", () => {
  const h = new Hunt({ seed: 19, last: -1, lit: 0 });
  const go = (x, z) => travel(h, { x, z }, 0.22);
  const enter = (i, k) => travel(h, sitePoint(i, gateCenters[k], -6.4), 0.17);
  travel(h, tower);
  use(h);
  go(3, -3.4);
  enter(0, 1);
  repair(h, 0, 1);
  go(0, -3.7);
  waitOutHunt(h);
  enter(2, 0);
  repair(h, 2, 0);
  go(-3, -3);
  waitOutHunt(h);
  // Draw the first cutoff up the middle before cutting west. Bend back
  // around the churchyard as the two flankers reappear.
  for (const [x, z] of [
    [0, 2],
    [0, 8],
    [-6, 8],
    [-9, 13],
    [-15, 13],
    [-18, 18],
    [-15, 23],
    [-9, 26],
    [-4, 23],
    [-7, 28],
    [-1, 28],
    [4, 25],
    [4, 31],
    [1, 36],
    [-5, 36],
    [-10, 33],
    [-7, 38],
  ])
    go(x, z);
  go(-2, 27);
  enter(1, 0);
  repair(h, 1, 0);
  // The last repair is further from home than the toll is, so the hunt meets the runner: sprint home through real pursuit
  // and wait out the six-second floor at the church.
  for (let n = 0; n < 1000 && distance(h.player, tower) > 1.9 && h.phase === "walk"; n++)
    run(h, 1 / 60, { forward: 1, yaw: bearing(h.player, tower), sprint: true });
  expect(h.phase).toBe("walk"); expect(distance(h.player, tower)).toBeLessThanOrEqual(1.9);
  waitOutHunt(h);
  expect(h.cues.filter((c) => c === "toll").length).toBeGreaterThanOrEqual(3);
  use(h);
  expect(h.phase).toBe("won");
  expect(h.cues).toContain("return");
  expect(h.crowd).toHaveLength(0);
  expect(h.monsters).toHaveLength(0);
  run(h, finishTime - 4);
  expect(h.dawn).toBe(1);
  expect(h.thought).toBe("“" + script.key.text + "”");
});

it("the bell can interrupt the lift between catches and a death keeps the load secure", () => {
  const h = new Hunt({ seed: 1, lit: 0, last: -1, read: true });
  h.player = sitePoint(2, 0, -1);
  use(h);
  h.player = sitePoint(2, -3.65, -0.63);
  use(h);
  use(h);
  expect(h.stages[2]).toBe(3);
  h.tollIn(0.2);
  use(h);
  expect(h.active).toBe(true);
  expect(h.stages[2]).toBe(4);
  run(h, 9);
  expect(h.phase).toBe("caught");
  const retry = h.restart();
  expect(retry.stages[2]).toBe(4);
  expect(retry.near.label).toBe("Wind west drum");
  use(retry);
  expect(retry.clue(2)).toContain("Splice");
});

it("an opened yard can be unbarred from inside without owning a second tool", () => {
  const h = new Hunt({ seed: 17, lit: 1, last: 0 });
  h.player = sitePoint(2, gateCenters[0], -6);
  use(h);
  travel(h, sitePoint(2, gateCenters[0], -3.95), 0.1);
  travel(h, sitePoint(2, gateCenters[1], -3.95), 0.1);
  expect(h.near.label).toBe("Unbar from inside");
  use(h);
  const retry = h.restart();
  expect(retry.open(2, 0) && retry.open(2, 1)).toBe(true);
  travel(retry, sitePoint(2, gateCenters[1], -6), 0.1);
  expect(retry.inside(2, retry.player)).toBe(false);
});

it("the congregation drags an idle player toward the nearest hands, then kills and resets", () => {
  const h = new Hunt();
  h.previewCrowd();
  run(h, 4.78);
  expect(h.escaping).toBe(false);
  const initialDistance = Math.min(...h.crowd.map((s) => distance(s, h.player)));
  run(h, 1.05);
  expect(h.escaping).toBe(true);
  expect(h.grip).toBeGreaterThan(0);
  expect(h.warning).toContain("Run away");
  expect(distance(previewStart, h.player)).toBeGreaterThan(0.4);
  expect(Math.min(...h.crowd.map((s) => distance(s, h.player)))).toBeLessThan(initialDistance);
  run(h, 2.5);
  expect(h.killer.kind).toBe("shadow");
  expect(h.crowd).toContain(h.killer);
  expect(h.phase).toBe("caught");
  const retry = h.restart();
  expect(retry.escaping).toBe(false);
  expect(retry.grip).toBe(0);
  expect(retry.player).toEqual(start);
  expect(retry.crowd).toHaveLength(0);
});
it("a sprint along the indicated escape bearing releases the player", () => {
  for (const seed of [1, 2, 19, 24]) {
    const h = new Hunt({ lit: 0, last: -1, seed });
    h.previewCrowd();
    run(h, 6.06);
    expect(h.escaping).toBe(true);
    const yaw = h.escapeBearing;
    run(h, 1.04, { yaw, forward: 1, sprint: true });
    expect(h.escaping).toBe(false);
    expect(h.grip).toBe(0);
    expect(h.phase).toBe("walk");
  }
});
it("a returning toll releases a hold before it can kill", () => {
  const h = new Hunt();
  h.previewCrowd();
  run(h, 6.86);
  expect(h.grip).toBeGreaterThan(0.67);
  h.tollIn(0.04);
  run(h, 0.1);
  expect(h.phase).toBe("walk");
  expect(h.grip).toBe(0);
  expect(h.escaping).toBe(false);
  expect(h.crowd).toHaveLength(0);
});

it("each repair adds shadows and time to the same hunt, even after restart", () => {
  for (let seed = 1; seed <= 24; seed++) {
    let size = 0;
    for (const lit of [0, 1, 3, 7]) {
      const h = new Hunt({ seed, lit, last: -1, read: true }).restart();
      h.tollIn(0.001);
      run(h, 0.02);
      expect(h.monsters.map((m) => m.kind)).toEqual(["sexton"]);
      // was 35 before church ground became safe: formations aimed at the tower now lose the spawns that fall inside it
      expect(h.crowd.length).toBeGreaterThan(size + (lit === 7 ? 20 : 35));
      expect(h.crowd.length).toBeLessThanOrEqual(crowdLimit);
      if (size) { expect(h.remaining).toBeLessThanOrEqual(lengthTop[h.count]); expect(h.remaining).toBeGreaterThan(5.9); }
      size = h.crowd.length;
      for (let i = 0; i < 3; i++) expect(h.crowd.filter((s) => s.yard === i).length).toBeGreaterThanOrEqual(5 + h.count);
      if (lit !== 0) continue;
      // Sample the entire playable disc at the lowest density, including its rim.
      let largest = 0;
      for (let x = -55; x <= 55; x += 2)
        for (let z = -55; z <= 55; z += 2) {
          if (x * x + z * z > radius * radius || onChurchGround({ x, z })) continue;   // no shadow may stand on church ground
          let nearest = Infinity;
          for (const s of h.crowd) nearest = Math.min(nearest, (s.x - x) ** 2 + (s.z - z) ** 2);
          largest = Math.max(largest, nearest);
        }
      expect(Math.sqrt(largest)).toBeLessThan(11);
    }
  }
});

it("breaking the pull calls up a new bank out of reach, with more waves until the toll", () => {
  const h = new Hunt();
  h.previewCrowd();
  run(h, 6.06);
  const count = h.crowd.length;
  run(h, 1.04, { yaw: h.escapeBearing, forward: 1, sprint: true });
  expect(h.escaping).toBe(false);
  expect(h.cues).toContain("rise");
  expect(h.crowd.length).toBeGreaterThan(count);
  for (const s of h.crowd.slice(count)) {
    expect(s.born).toBeGreaterThan(2);
    expect(distance(s, h.player)).toBeGreaterThan(4);
  }
  h.monsters = [];
  const next = h.crowd.length;
  run(h, 3.45);
  expect(h.phase).toBe("walk");
  expect(h.crowd.length).toBeGreaterThan(next);
  h.tollIn(0.01);
  run(h, 0.03);
  expect(h.crowd).toHaveLength(0);
  run(h, 5);
  expect(h.crowd).toHaveLength(0);
});

it("a sprint away from the rear hunter draws a staggered pair across the route", () => {
  for (const seed of [1, 12, 19, 24]) {
    const h = new Hunt({ seed, lit: 0, last: -1 });
    h.previewBell(true);
    run(h, 3.86);
    const lead = h.monsters[0];
    run(h, 0.83, { forward: 1, sprint: true });
    expect(h.monsters).toHaveLength(sextonLimit);
    const [first, left, right] = h.monsters;
    expect(first).toBe(lead);
    expect(distance(lead, h.player)).toBeGreaterThan(10.5);
    expect(left.x * right.x).toBeLessThan(0);
    for (const m of [left, right]) {
      expect(distance(m, h.player)).toBeGreaterThan(7.4);
      expect(distance(m, h.player)).toBeLessThanOrEqual(9.51);
      expect(m.z).toBeGreaterThan(h.player.z);
    }
    expect(right.age).toBeLessThan(0);
    expect(h.cues.filter((c) => c === "flank")).toHaveLength(1);
    run(h, 0.65);
    expect(right.age).toBeGreaterThan(0);
    expect(left.stride).toBeGreaterThan(right.stride);
  }
});

it("a nearby hunter prevents more spawns and the second hunter can own a capture", () => {
  const h = new Hunt();
  h.previewPursuit();
  run(h, 5.8);
  const attacker = h.monsters[1];
  expect(attacker).toBeDefined();
  run(h, 4.2);
  expect(h.killer).toBe(attacker);
  expect(h.cues.filter((c) => c === "flank")).toHaveLength(1);
  expect(h.restart().monsters).toHaveLength(0);
});

it("outrunning the pair recycles only the flankers before the next toll", () => {
  const h = new Hunt();
  h.previewPursuit();
  run(h, 5.8);
  const [lead, second, third] = h.monsters;
  // Isolate the distance rule from crowd collisions at the edge of the forest.
  h.player = { x: 0, z: 53 };
  h.crowd = [];
  run(h, 1.1);
  expect(h.monsters[1]).toBe(second);
  expect(second.retreat).toBeGreaterThan(0);
  run(h, 0.35);
  expect(h.monsters).toHaveLength(3);
  expect(h.monsters[0]).toBe(lead);
  expect(h.monsters).not.toContain(second);
  expect(h.monsters).not.toContain(third);
  expect(h.cues.filter((c) => c === "flank")).toHaveLength(2);
  for (const m of h.monsters.slice(1)) {
    expect(Math.hypot(m.x, m.z)).toBeLessThan(radius);
    expect(distance(h.player, m)).toBeGreaterThan(7);
  }
  h.tollIn(0.04);
  run(h, 1);
  expect(h.monsters).toHaveLength(0);
  expect(h.active).toBe(false);
});

it("brings one distant flanker back ahead while the other hunters remain nearby", () => {
  const h = new Hunt();
  h.previewPursuit();
  run(h, 5.8);
  const [lead, second, third] = h.monsters;
  h.crowd = [];
  Object.assign(second, { x: -33, z: -26 });
  Object.assign(lead, { x: h.player.x - 10, z: h.player.z });
  Object.assign(third, { x: h.player.x + 10, z: h.player.z });
  run(h, 1.6, { forward: 1, yaw: 0 });
  expect(h.monsters[0]).toBe(lead);
  expect(h.monsters[1]).not.toBe(second);
  expect(h.monsters[2]).toBe(third);
  expect(h.monsters[1].z - h.player.z).toBeGreaterThan(6);
});

it("the axle warning rules out a last-second reinforcement", () => {
  const h = new Hunt();
  h.previewPursuit();
  run(h, 4);
  h.tollIn(2.6);
  run(h, 2.55);
  expect(h.monsters).toHaveLength(1);
  expect(h.cues).not.toContain("flank");
});

it("brings up a close rank in sparse forest without waiting for the normal wave timer", () => {
  const h = new Hunt();
  h.previewBell();
  run(h, 3.9);
  h.crowd = [];
  run(h, 1.3);
  expect(h.crowd).toHaveLength(0);
  run(h, 0.2);
  expect(h.crowd.length).toBeGreaterThanOrEqual(6);
  expect(h.crowd.some((s) => s.z > h.player.z + 6 && Math.abs(s.x - h.player.x) < 3)).toBe(true);
  expect(h.crowd.some((s) => s.z < h.player.z - 2)).toBe(true);
  for (const s of h.crowd) {
    expect(distance(s, h.player)).toBeGreaterThan(6.8);
    expect(distance(s, h.player)).toBeLessThan(10.5);
  }
});

it("intercepts the direction of travel even when looking sideways, leaving a dodge", () => {
  for (const dodge of [false, true]) {
    const h = new Hunt();
    h.previewBell(true);
    run(h, 3.86);
    const strafe = { right: 1, yaw: -Math.PI / 2, sprint: true };
    run(h, 0.83, strafe);
    const cutoff = h.monsters[1];
    expect(Math.abs(cutoff.x - h.player.x)).toBeLessThan(1);
    expect(cutoff.z - h.player.z).toBeGreaterThan(8);
    h.crowd = [];
    run(h, 1.4, dodge ? { right: -Math.sign(cutoff.x), sprint: true } : strafe);
    if (dodge) expect(h.phase).toBe("walk");
    else expect(h.killer).toBe(cutoff);
  }
});

it("varies repair confirmations and plays them in both phases", () => {
  const h = new Hunt({ seed: 19, read: true, last: -1, lit: 0 });
  function finishRepair(i) {
    h.stages[i] = h.end(i) - 1;
    h.player = { ...markers[i].desk };
    use(h);
    run(h, 0.1);
    expect(h.complete(i)).toBe(true);
  }
  finishRepair(0);
  expect(h.thought).toBe(script.repairNext1.text);
  h.active = true;
  finishRepair(2);
  expect(h.thought).toBe(script.repairNext2.text);
  expect(h.objectiveThought).toBe(script.repairNext2.text);

  finishRepair(1);
  expect(h.active).toBe(true);
  expect(h.thought).toBe(script.repairFinal1.text);
  h.tollIn(0.01);
  run(h, 1.1);
  expect(h.active).toBe(false);
  expect(h.thought).toBe(script.repairFinal1.text);
});

it("keeps a repair line across a toll and suppresses filler at that same transition", () => {
  const h = new Hunt({ seed: 19, read: true, last: -1, lit: 0 });
  h.stages[0] = h.end(0) - 1;
  h.player = { ...markers[0].desk };
  use(h);
  const filler = new Hunt();
  run(filler, 3);
  expect(filler.thought).toBe(script.arrival.text);
  for (const game of [h, filler]) {
    game.tollIn(0.01);
    run(game, 0.04);
    expect(game.active).toBe(true);
  }
  expect(h.thought).toBe(script.repairNext1.text);
  expect(filler.thought).not.toBe(script.arrival.text);
});

// Final review fixes.
it("a lone player's timeline differs after every capture, within the spec's bounds", () => {
  for (const seed of [7, 19]) {
    let h = new Hunt({ seed, read: true, lit: 0, last: -1, checkpoint: { ...outside } });
    const firsts = [];
    for (let attempt = 0; attempt < 4; attempt++) {
      expect(h.player).toEqual(outside);
      let t = 0, first = null, seen = 0;
      const sequence = [];
      for (let n = 0; n < 60 * 400 && h.phase === "walk"; n++, t += 1 / 60) {
        run(h, 1 / 60);
        for (; seen < h.cues.length; seen++) {
          const c = h.cues[seen];
          if (c === "chain" || c === "toll" || c === "return") sequence.push(c);
          if (c === "chain" && first === null) first = t;
        }
      }
      expect(h.phase).toBe("caught");
      expect(first).not.toBeNull();
      expect(first + groan).toBeGreaterThanOrEqual(12); expect(first + groan).toBeLessThanOrEqual(110);
      expect(sequence.join()).not.toContain("chain,chain,chain");
      firsts.push(Math.round(first * 100));
      h = h.restart();
      expect(h.active).toBe(false); expect(h.cues).toHaveLength(0); expect(h.crowd).toHaveLength(0); expect(h.monsters).toHaveLength(0);
    }
    expect(new Set(firsts).size, seed + ": " + firsts).toBeGreaterThan(1);
  }
});
it("a scripted hunt runs at least six seconds before the church can end it", () => {
  const h = fresh(); splice(h); h.player = { x: 0, z: -5 };
  untilCue(h, "toll", 8); expect(h.active).toBe(true);
  run(h, 0.5); expect(h.monsters.length).toBeGreaterThan(0); expect(h.crowd.length).toBeGreaterThan(0);
  // Church ground is safe, so the idle player lives through the floor against real pursuit.
  run(h, scriptFloor - 0.5 - 0.1);
  expect(h.phase).toBe("walk"); expect(h.active).toBe(true); expect(h.sinceRing).toBeLessThan(scriptFloor);
  expect(h.warning).toBe("Stay at the church.");
  run(h, 0.2);
  expect(h.active).toBe(false); expect(h.cues).toContain("return");
});
it("the arrow points home from the ring, with the warning to match", () => {
  const h = fresh();
  expect(h.target).not.toMatchObject({ x: 0, z: 0 });
  splice(h); h.cues.length = 0; run(h, 1 / 60);
  expect(h.target).toMatchObject({ x: 0, z: 0 }); expect(h.warning).toBe("Run for the church.");
  run(h, 1); expect(h.warned).toBe(false); expect(h.warning).toBe("Run for the church.");
  run(h, 1.5); expect(h.warned).toBe(true); expect(h.warning).toBe("Run for the church."); expect(h.target).toMatchObject({ x: 0, z: 0 });
  untilCue(h, "toll", 4); expect(h.active).toBe(true); expect(h.warning).toBe("Run for the church.");
});
it("a scripted hunt that nobody ends stops at the cap and leaves a full gap", () => {
  const h = fresh(); splice(h); h.player = { ...outside };
  untilCue(h, "toll", 8); expect(h.active).toBe(true);
  for (let i = 0; i < 59 * 10; i++) { run(h, 0.1); quiet(h); }
  expect(h.phase).toBe("walk"); expect(h.active).toBe(true); expect(h.kind).toBe("script");
  for (let i = 0; i < 20; i++) { run(h, 0.1); quiet(h); }
  expect(h.active).toBe(false); expect(h.kind).toBe("roam"); expect(h.remaining).toBeGreaterThanOrEqual(12);
});
it("false groans reach the bell, push a chain and never toll or come twice running", () => {
  let falses = 0;
  for (const seed of [2, 5, 9, 13, 17, 21]) {
    const h = new Hunt({ seed, read: true, lit: 0, last: -1, checkpoint: { ...outside } });
    h.player = { ...outside };
    let seen = 0; const sequence = [];
    for (let n = 0; n < 20 * 1800; n++) {
      h.tick(1 / 20, { forward: 0, right: 0, yaw: 0, sprint: false, held: false }); quiet(h);
      for (; seen < h.cues.length; seen++) { const c = h.cues[seen]; if (c === "chain" || c === "toll" || c === "return") sequence.push(c); }
    }
    expect(h.phase).toBe("walk");
    const text = sequence.join(",");
    expect(text).not.toContain("chain,chain,chain");
    expect(text).toContain("toll");
    falses += (text.match(/chain,chain/g) ?? []).length;
  }
  expect(falses).toBeGreaterThan(0);
}, 120000);

// Church ground is safe: nothing hostile stands on it and nobody on it can be caught.
const pursuers = (h) => [...h.monsters, ...h.crowd];
const onGround = (h) => pursuers(h).filter((m) => onChurchGround(m));
it("a player standing still on church ground through a whole roaming hunt is never caught, and nothing hostile stands there", () => {
  for (const seed of [3, 19]) {
    const h = new Hunt({ seed, read: true, lit: 3, last: -1 }); h.player = { x: 0, z: -3 };
    h.tollIn(1); let seen = 0, ticks = 0;
    while (ticks++ < 60 * 80 && !(seen && !h.active)) {
      h.tick(1 / 60, { forward: 0, right: 0, yaw: 0, sprint: false, held: false });
      if (h.active) seen++;
      expect(h.phase).toBe("walk");
      expect(onGround(h).length, "seed " + seed + " tick " + ticks).toBe(0);
    }
    expect(seen).toBeGreaterThan(60 * 5); expect(h.active).toBe(false); expect(h.phase).toBe("walk");
  }
});
it("a player standing still on church ground at a scripted toll survives the six-second floor with pursuers present, and the hunt then clears", () => {
  const h = fresh(); splice(h); h.player = { x: 0, z: -3 };
  untilCue(h, "toll", 8); expect(h.active).toBe(true);
  run(h, 0.5); expect(h.monsters.length).toBeGreaterThan(0); expect(h.crowd.length).toBeGreaterThan(0);
  for (let i = 0; i < Math.round((scriptFloor - 0.7) * 10); i++) {
    run(h, 0.1);
    expect(h.phase).toBe("walk"); expect(onGround(h)).toHaveLength(0);
  }
  expect(h.active).toBe(true); expect(h.monsters.length).toBeGreaterThan(0); expect(h.crowd.length).toBeGreaterThan(0);
  expect(h.warning).toBe("Stay at the church.");
  run(h, 0.3);
  expect(h.phase).toBe("walk"); expect(h.active).toBe(false); expect(h.cues).toContain("return");
});
it("a player 1 m outside the line is still caught, as before; safety ends at the line", () => {
  for (const seed of [3, 19]) {
    const h = new Hunt({ seed, read: true, lit: 3, last: -1 }); h.player = { x: 0, z: -(churchGround + 1) };
    h.tollIn(1);
    for (let i = 0; i < 60 * 30 && h.phase === "walk"; i++) { run(h, 1 / 60); expect(onGround(h)).toHaveLength(0); }
    expect(h.phase).toBe("caught"); expect(onChurchGround(h.player)).toBe(false);
  }
});
it("a pursuer held at the line keeps sliding toward the player instead of freezing", () => {
  const h = fresh(); h.player = { x: 0, z: -11 }; h.tollIn(1); run(h, 1.2); expect(h.active).toBe(true);
  h.crowd.length = 0;
  h.monsters = [{ x: 12.5, z: 0, kind: "sexton", age: 1, stride: 0, facing: 0 }];
  const before = Math.atan2(h.monsters[0].z, h.monsters[0].x);
  run(h, 4);
  const m = h.monsters[0];
  expect(onChurchGround(m)).toBe(false); expect(distance(m, tower)).toBeLessThan(churchGround + 0.5);
  expect(Math.atan2(m.z, m.x)).toBeLessThan(before - 0.3);   // swung round toward the player at the south
});
it("a capture in progress lets go when the player steps onto church ground", () => {
  const h = fresh(); h.player = { x: 0, z: -13.6 }; h.tollIn(1); run(h, 1.2); expect(h.active).toBe(true);
  h.monsters.length = 0; h.crowd.length = 0;
  h.crowd.push({ x: 0, z: -12.3, kind: "shadow", origin: { x: 0, z: -12.3 }, pace: 0, yard: -1, born: -5 });
  let n = 0; while (!h.escaping && n++ < 120) run(h, 1 / 60);
  expect(h.escaping).toBe(true); expect(h.exposure).toBeGreaterThan(0.4); expect(h.phase).toBe("walk");
  h.player = { x: 0, z: -11.4 }; run(h, 1 / 60);
  expect(h.escaping).toBe(false); expect(h.exposure).toBe(0); expect(h.grip).toBe(0);
  run(h, 5); expect(h.phase).toBe("walk");
});
it("no pursuer is spawned on church ground, from seeds 1 to 24 at every repair count", () => {
  for (const seed of Array.from({ length: 24 }, (_, i) => i + 1))
    for (const lit of [0, 1, 3, 7])
      for (const z of [-3, -(churchGround + 1)]) {
        const h = new Hunt({ seed, read: true, lit, last: -1 }); h.player = { x: 0, z };
        h.tollIn(0.02);
        for (let i = 0; i < 90 && (i < 20 || h.active); i++) {
          h.tick(1 / 30, { forward: 0, right: 0, yaw: 0, sprint: false, held: false });
          if (h.phase !== "walk") break;
          const bad = onGround(h);
          expect(bad.length, JSON.stringify({ seed, lit, z, i, p: bad[0] })).toBe(0);
        }
        expect(h.active, JSON.stringify({ seed, lit, z })).toBe(true);
      }
}, 120000);
// What each encounter preview raised at the moment its toll sounded, run on the code before church ground was safe (commit 6b46e9f2,
// seed 19, the preview standing at the game's start): one Sexton and this many shadows at repair counts 0 to 3. The previews now
// stand farther out so that nothing they raise falls on church ground; shadows differ from the old count only by what the new
// spot's forest edge, gates and yards change (at most 25), and the Sexton is never held at the line.
const oldPreviews = {
  bell: [437, 504, 569, 612],
  crowd: [437, 504, 568, 611],
  pursuit: [437, 504, 569, 612],
  behind: [437, 504, 569, 612],
};
const raise = { bell: (h) => h.previewBell(), crowd: (h) => h.previewCrowd(), pursuit: (h) => h.previewPursuit(), behind: (h) => h.previewBell(true) };
for (const scene of Object.keys(raise))
  it("the " + scene + " preview raises its whole threat, with nothing on church ground", () => {
    for (const [k, lit] of [0, 1, 3, 7].entries()) {
      const h = new Hunt({ seed: 19, lit, last: -1, read: true }); raise[scene](h);
      expect(onChurchGround(h.player)).toBe(false);
      expect(h.player).toEqual(scene === "pursuit" ? pursuitStart : previewStart);
      for (let n = 0; n < 600 && !h.active; n++) run(h, 1 / 60);
      expect(h.active).toBe(true);
      expect(onGround(h), scene + " lit " + lit).toHaveLength(0);
      for (const p of pursuers(h)) expect(distance(p, tower), scene + " lit " + lit).toBeGreaterThanOrEqual(churchGround);
      expect(h.monsters).toHaveLength(1);
      expect(Math.abs(h.crowd.length - oldPreviews[scene][k]), scene + " lit " + lit + ": " + h.crowd.length).toBeLessThanOrEqual(25);
      // The Sexton stands where the preview put it, not held at the line.
      const away = distance(h.monsters[0], h.player);
      expect(Math.abs(away - (scene === "pursuit" ? 21 : 12)), scene + " lit " + lit).toBeLessThan(1);
    }
  });
