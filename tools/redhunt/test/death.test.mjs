import { describe, expect, it } from "vitest";
import { Run } from "../../../client/src/wood/world/run.ts";
import { createCapture, faceKiller, killerOf, TURN_SECONDS } from "../../../client/src/game/redhunt/capture.ts";
import { respawn } from "../../../client/src/game/redhunt/death.ts";
import { GRIP_DEATH } from "../../../client/src/wood/world/pursuit.ts";
import { retryAfter } from "../../../client/src/wood/score.ts";

const fake = (over = {}) => ({ pulling: null, exposure: 0, monsters: [], player: { x: 0, z: 0 }, ...over });

describe("who has the player", () => {
  it("killerOf is null with no hunt", () => {
    expect(killerOf(new Run({ seed: 7 }))).toBeNull();
  });
  it("killerOf prefers the pulling shadow, then the nearest sexton", () => {
    const near = { x: 2, z: 0, age: 0, waiting: false };
    const far = { x: 9, z: 0, age: 0, waiting: false };
    expect(killerOf(fake({ monsters: [far, near] }))).toEqual({ x: 2, z: 0, kind: "sexton" });
    const shadow = { x: 5, z: 5, pace: 1, area: 0 };
    expect(killerOf(fake({ monsters: [near], pulling: shadow, exposure: GRIP_DEATH }))).toEqual({ x: 5, z: 5, kind: "shadow" });
    // A shadow no longer holding on (exposure back to 0) does not outrank the Sexton.
    expect(killerOf(fake({ monsters: [near], pulling: shadow, exposure: 0 }))).toEqual({ x: 2, z: 0, kind: "sexton" });
    // With no Sexton, the shadow whose hand is on them; with nobody, nobody.
    expect(killerOf(fake({ pulling: shadow, exposure: 0.4 }))).toEqual({ x: 5, z: 5, kind: "shadow" });
    expect(killerOf(fake({ pulling: shadow, exposure: 0 }))).toBeNull();
  });
  it("killerOf names the Sexton when it catches during a partial grip", () => {
    const sexton = { x: 2, z: 0, age: 0, waiting: false };
    const shadow = { x: 5, z: 5, pace: 1, area: 0 };
    expect(killerOf(fake({ monsters: [sexton], pulling: shadow, exposure: GRIP_DEATH / 2 }))).toEqual({ x: 2, z: 0, kind: "sexton" });
  });
  it("killerOf names the shadow when its grip is complete", () => {
    const sexton = { x: 2, z: 0, age: 0, waiting: false };
    const shadow = { x: 5, z: 5, pace: 1, area: 0 };
    expect(killerOf(fake({ monsters: [sexton], pulling: shadow, exposure: GRIP_DEATH }))).toEqual({ x: 5, z: 5, kind: "shadow" });
  });
});

describe("waking", () => {
  it("respawn returns a different Run and the body goes to its player", () => {
    const run = new Run({ seed: 7 });
    run.caught();
    const woke = respawn(run);
    expect(woke.run).not.toBe(run);
    expect(woke.run.phase).toBe("walk");
    expect(woke.pos).toEqual(woke.run.player);
  }, 120000);
  it("dying twice in a row: the second respawn is at the same checkpoint and uses the second run's state", () => {
    const first = new Run({ seed: 7 });
    first.caught();
    const a = respawn(first);
    const firstAfter = JSON.stringify(first.save);
    a.run.caught();
    const b = respawn(a.run);
    expect(b.run).not.toBe(a.run);
    expect(b.pos).toEqual(a.run.restart().player);
    expect(b.pos).toEqual(a.pos);
    expect(JSON.stringify(first.save)).toBe(firstAfter);
  }, 120000);
});

describe("the camera on the killer", () => {
  it("faceKiller ends facing the killer", () => {
    const self = { x: 1, z: 2 };
    for (const k of [{ x: 6, z: 2 }, { x: -3, z: -5 }, { x: 1, z: 9 }, { x: 0, z: -1 }]) {
      const look = faceKiller(self, k, 1, { yaw: 3, pitch: 0.4 });
      expect(Math.abs(look.yaw - Math.atan2(k.x - self.x, k.z - self.z))).toBeLessThan(1e-9);
      expect(look.pitch).toBe(0);
    }
  });
  it("faceKiller turns the short way, eased, from where the camera was", () => {
    const self = { x: 0, z: 0 };
    const k = { x: Math.sin(-3), z: Math.cos(-3) }; // yaw -3, from yaw 3: 0.28 rad the short way, not 6
    const mid = faceKiller(self, k, TURN_SECONDS / 2, { yaw: 3, pitch: 0 });
    expect(mid.yaw).toBeGreaterThan(3);
    expect(mid.yaw).toBeLessThan(3 + 0.28 + 1e-6);
    expect(faceKiller(self, k, 0, { yaw: 3, pitch: 0 }).yaw).toBe(3);
  });
});

// The scare's layers, recorded.
function recorded() {
  const shown = [];
  return {
    shown,
    layers: { show: (look) => shown.push(look), clear: () => shown.push(null), size() {}, warm() {}, fit() {}, dispose() {} },
  };
}
const play = (calm) => {
  const rec = recorded();
  const cap = createCapture({ canvas: { width: 1280, height: 720 }, calm, layers: rec.layers, plates: Promise.resolve(null) }, () => new Run({ seed: 7 }));
  cap.start();
  let done = false;
  let seconds = 0;
  for (; seconds < 10 && !done; seconds += 1 / 30) done = cap.frame(1 / 30).done;
  return { shown: rec.shown.filter((l) => l !== null), seconds, done };
};

describe("the capture scare", () => {
  it("capture calm path: the scare's calm flag follows the setting as the scare begins", () => {
    let calm = false;
    const full = play(() => calm);
    calm = true;
    const soft = play(() => calm);
    // The same score under the other variant: different looks (the calm one has no black strobing or tear), same length of play.
    expect(soft.shown.map((l) => [l.static, l.black, l.solid])).not.toEqual(full.shown.map((l) => [l.static, l.black, l.solid]));
    expect(full.shown.some((l) => l.bands !== null)).toBe(true);
    expect(soft.shown.some((l) => l.bands !== null)).toBe(false);
    expect(full.done && soft.done).toBe(true);
    expect(Math.abs(full.seconds - retryAfter)).toBeLessThan(0.2);
  }, 60000);
  it("frame reports done before a start", () => {
    const rec = recorded();
    const cap = createCapture({ canvas: {}, calm: () => false, layers: rec.layers, plates: Promise.resolve(null) }, () => null);
    expect(cap.frame(0.03).done).toBe(true);
    expect(cap.killer()).toBeNull();
  });
});
