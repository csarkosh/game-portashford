import "../../src/terrain.js";
import { beforeAll, describe, expect, it } from "vitest";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import { WalkHome } from "../../src/game/coldOpen/walkHome.js";
import { emptyStage, type DirectorTown, type DirectorView } from "../../src/game/coldOpen/director.js";
import { directorTown } from "../../src/game/coldOpen/coldTown.js";
import { hint } from "../../src/game/coldOpen/walkView.js";
import { walkGround } from "../../src/sim/car/start.js";
import { along } from "../../src/game/coldOpen/passage.js";
import { distance } from "../../src/game/coldOpen/hunt.js";

const SEED = 1175766972;
const LAYOUT = 7;
let town: DirectorTown;

beforeAll(() => {
  town = directorTown(SEED, walkGround(SEED));
}, timeLimit(240_000));

// A walk with the player on its road: `go` moves along it in hops that the walk's own projection follows, each a thousandth of a second.
function rig(planned = true, calm = false) {
  const look = { on: true };
  const walk = new WalkHome(SEED, town, emptyStage(), calm, 0);
  if (planned) walk.planNight(LAYOUT);
  walk.opened = true;
  let path = 0;
  const view = (a: { x: number; z: number }): DirectorView => ({ eye: { x: a.x, y: town.groundAt(a.x, a.z) + 1.7, z: a.z }, inFrame: () => look.on });
  const step = (dt: number) => {
    const a = along(walk.route, path), b = along(walk.route, path + 1);
    walk.step({ dt, playing: true, x: a.x, z: a.z, yaw: Math.atan2(b.x - a.x, b.z - a.z), view: view(a) });
  };
  const run = (seconds: number, dt = 0.1) => { for (let t = 0; t < seconds - 1e-9; t += dt) step(dt); };
  const go = (to: number) => {
    while (Math.abs(to - path) > 10) { path += Math.sign(to - path) * 10; step(0.001); }
    path = to;
    step(0.001);
  };
  const lamp = (i: number) => walk.refuges[i]!.path;
  return { walk, look, step, run, go, lamp, at: () => along(walk.route, path), setPath: (p: number) => { path = p; } };
}


type Walk = ReturnType<typeof rig>;
// Puts the monster's sight under the test's control.
const sight = (r: Walk, on: boolean) => { (r.walk.stalk as unknown as { clear: () => boolean }).clear = () => on; };

// Moves the player to the last place on the ground where the monster is 7 to 10 m off, inside its sight range (so the way on does not pass through it).
function close(r: Walk, g: { from: number; to: number }) {
  const body = r.walk.stalk!.body!;
  for (let p = g.to; p >= g.from; p -= 1) {
    const d = distance(along(r.walk.route, p), body);
    if (d > 7 && d < 10) { r.go(p); return; }
  }
  throw new Error("no place in the ground is near the monster");
}

// In the first ground, a step after the monster has come in, with nothing looking at it.
function inside() {
  const r = rig();
  r.look.on = false;
  r.go(r.lamp(0) - 25);
  r.run(4.5);
  r.walk.share(0, false, null, false);
  const g = r.walk.grounds[0]!;
  r.go(g.from + 2);
  r.run(0.3);
  return { ...r, g };
}

describe("the game acknowledges a sneak", () => {
  it("says it, sets the clock, counts it and drains the monster, when a ground is left unseen", () => {
    const r = inside();
    sight(r, false);
    r.run(3, 0.05);
    expect(r.walk.stalk!.mode).toBe("calm");
    expect(r.walk.slipped).toBe(0);
    r.go(r.g.to + 8);
    expect(r.walk.slipped).toBeGreaterThan(3.9);
    expect(r.walk.sneaks).toBe(1);
    expect(r.walk.stalk!.body).toBeNull();
    expect(hint(r.walk)).toBe("You slipped past it");
    r.run(4.5, 0.1);
    expect(r.walk.slipped).toBe(0);
    expect(hint(r.walk)).not.toBe("You slipped past it");
    expect(r.walk.death).toBeNull();
  }, timeLimit(120_000));

  it("does not bring that ground's monster back when the player walks into it again, nor count twice", () => {
    const r = inside();
    sight(r, false);
    r.run(2, 0.05);
    r.go(r.g.to + 8);
    r.go(r.g.from + 2);
    r.run(1, 0.05);
    expect(r.walk.ground).toBe(r.g);
    expect(r.walk.stalk!.mode).toBe("absent");
    r.go(r.g.to + 8);
    expect(r.walk.sneaks).toBe(1);
  }, timeLimit(120_000));

  it("is not a sneak once it has spotted the player in that ground", () => {
    const r = inside();
    sight(r, true);
    close(r, r.g);
    for (let t = 0; t < 8 && r.walk.stalk!.mode !== "aggressive"; t += 0.05) r.step(0.05);
    expect(r.walk.stalk!.mode).toBe("aggressive");
    r.go(r.g.to + 8);
    expect(r.walk.slipped).toBe(0);
    expect(r.walk.sneaks).toBe(0);
  }, timeLimit(120_000));

  it("keeps the count across a death", () => {
    const r = inside();
    sight(r, false);
    r.go(r.g.to + 8);
    expect(r.walk.sneaks).toBe(1);
    r.walk.recover();
    expect(r.walk.sneaks).toBe(1);
  }, timeLimit(120_000));
});

describe("no exit loophole", () => {
  function hunted() {
    const r = inside();
    sight(r, true);
    close(r, r.g);
    for (let t = 0; t < 8 && r.walk.stalk!.mode !== "aggressive"; t += 0.05) { r.step(0.05); }
    expect(r.walk.stalk!.mode).toBe("aggressive");
    return r;
  }

  it("keeps an aggressive monster hunting past the ground's end", () => {
    const r = hunted();
    r.go(r.g.to + 8);
    expect(r.walk.ground).toBe(r.g);
    expect(r.walk.stalk!.mode).toBe("aggressive");
    expect(r.walk.stalk!.body).not.toBeNull();
    r.go(r.g.to + 40);
    expect(r.walk.stalk!.mode).toBe("aggressive");
  }, timeLimit(120_000));

  it("lets it go when the player is 45 m beyond the ground", () => {
    const r = hunted();
    r.go(r.g.to + 40);
    r.go(r.g.to + 46);
    expect(r.walk.stalk!.mode).toBe("absent");
    expect(r.walk.ground).toBeNull();
  }, timeLimit(120_000));

  it("lets it go when it loses the player, and counts no sneak", () => {
    const r = hunted();
    r.go(r.g.to + 8);
    sight(r, false);
    r.go(r.g.to + 20);
    for (let t = 0; t < 12 && r.walk.stalk!.mode !== "absent" && !r.walk.death; t += 0.1) r.step(0.1);
    expect(r.walk.death).toBeNull();
    expect(r.walk.stalk!.mode).toBe("absent");
    expect(r.walk.sneaks).toBe(0);
  }, timeLimit(120_000));

  it("ends in a lantern's light", () => {
    const r = hunted();
    r.go(r.g.to + 8);
    expect(r.walk.stalk!.mode).toBe("aggressive");
    (r.walk as unknown as { grace: number }).grace = 2;
    r.run(0.2, 0.05);
    expect(r.walk.stalk!.mode).toBe("absent");
    expect(r.walk.stalk!.body).toBeNull();
    expect(r.walk.sneaks).toBe(0);
  }, timeLimit(120_000));

  it("still ends a calm one at its ground's end", () => {
    const r = inside();
    sight(r, false);
    r.go(r.g.to + 8);
    expect(r.walk.stalk!.mode).toBe("absent");
  }, timeLimit(120_000));
});
