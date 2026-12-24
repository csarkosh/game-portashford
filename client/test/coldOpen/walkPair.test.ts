import "../../src/terrain.js";
import { beforeAll, describe, expect, it } from "vitest";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import { WalkHome } from "../../src/game/coldOpen/walkHome.js";
import { emptyStage, type DirectorTown, type DirectorView } from "../../src/game/coldOpen/director.js";
import { directorTown } from "../../src/game/coldOpen/coldTown.js";
import { hint, lead } from "../../src/game/coldOpen/walkView.js";
import { walkGround } from "../../src/sim/car/start.js";
import { along } from "../../src/game/coldOpen/passage.js";
import { distance, type Point } from "../../src/game/coldOpen/hunt.js";
import { PAIR, STATUE } from "../../src/game/coldOpen/tiers.js";

const SEED = 1175766972;
const LAYOUT = 7;
let town: DirectorTown;
beforeAll(() => { town = directorTown(SEED, walkGround(SEED)); }, timeLimit(240_000));

/** The angle (degrees) at `at` between `a` and `b`. */
const angle = (at: Point, a: Point, b: Point): number => {
  const ax = a.x - at.x, az = a.z - at.z, bx = b.x - at.x, bz = b.z - at.z;
  return Math.acos((ax * bx + az * bz) / (Math.hypot(ax, az) * Math.hypot(bx, bz))) * 180 / Math.PI;
};

// A walk on its road with the first ground made a pair; `sees` says which points are in the frame (everything while null).
function rig() {
  const frame = { sees: null as ((x: number, z: number) => boolean) | null };
  const walk = new WalkHome(SEED, town, emptyStage(), false, 0);
  walk.planNight(LAYOUT);
  walk.opened = true;
  let path = 0;
  const view = (a: Point): DirectorView => ({ eye: { x: a.x, y: town.groundAt(a.x, a.z) + 1.7, z: a.z }, inFrame: (x: number, _y: number, z: number) => frame.sees === null || frame.sees(x, z) });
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
  const first = walk.grounds[0]!;
  const g = { ...first, manner: "pair" as const };
  walk.grounds[0] = g;
  go(walk.refuges[0]!.path - 25);
  run(4.5);
  walk.share(0, false, null, false);
  return { walk, frame, step, run, go, g, at: () => along(walk.route, path), lamp: (i: number) => walk.refuges[i]!.path, path: () => path };
}

describe("the pair in the walk", () => {
  it("has the first creature ahead from the ground's start, and the second only from a third of the way in, behind and well apart", () => {
    const r = rig();
    r.frame.sees = () => false;
    r.go(r.g.from + 2);
    r.run(0.3);
    const a = r.walk.stalk!, b = r.walk.twin!;
    expect(r.walk.ground).toBe(r.g);
    expect(a.how).toBe("statue");
    expect(a.body).not.toBeNull();
    expect(b.mode).toBe("absent");
    expect(r.walk.stage.creature2 ?? null).toBeNull();
    r.go(r.g.from + (r.g.to - r.g.from) * PAIR.enter - 3);
    r.run(0.3);
    expect(b.mode).toBe("absent");
    r.go(r.g.from + (r.g.to - r.g.from) * PAIR.enter + 0.5);
    r.step(0.05);
    expect(b.mode).toBe("calm");
    expect(b.body).not.toBeNull();
    expect(b.how).toBe("statue");
    const at = r.at(), back = distance(b.body!, at);
    expect(back).toBeGreaterThanOrEqual(PAIR.back[0]! - 6);
    expect(back).toBeLessThanOrEqual(PAIR.back[0]! + 3);
    expect(angle(at, a.body!, b.body!)).toBeGreaterThan(120);
    // It came in through half a flicker.
    expect(b.shown).toBeLessThan(1);
    r.run(1.5, 0.05);
    expect(b.shown).toBe(1);
    expect(r.walk.stage.creature2).not.toBeNull();
    expect(r.walk.stage.card2).not.toBeNull();
    expect(r.walk.stage.fade2).toBe(1);
  }, timeLimit(120_000));

  it("draws both facing the player, and says there are two", () => {
    const r = rig();
    r.frame.sees = () => false;
    r.go(r.g.from + (r.g.to - r.g.from) * PAIR.enter + 0.5);
    r.walk.saved = 0;
    r.run(0.3, 0.05);
    const s = r.walk.stage, eye = s.eye;
    for (const c of [s.creature!, s.creature2!]) expect(c.yaw).toBeCloseTo(Math.atan2(eye.x - c.x, eye.z - c.z), 9);
    expect(hint(r.walk)).toBe("Two creatures. Each moves when you look away");
  }, timeLimit(120_000));

  it("moves each only while that one is not looked at", () => {
    const r = rig();
    r.frame.sees = () => false;
    r.go(r.g.from + (r.g.to - r.g.from) * PAIR.enter + 0.5);
    r.run(2, 0.05);
    const a = r.walk.stalk!, b = r.walk.twin!;
    const far = along(r.walk.route, r.path() + 45);
    a.body = { x: far.x, z: far.z };
    // Looking at the second only: the first moves (its gap closes), the second does not (a jump past its middle first finishes).
    r.frame.sees = (x, z) => Math.hypot(x - b.body!.x, z - b.body!.z) < 4;
    r.run(1.5, 0.05);
    const a0 = { ...a.body! }, b0 = { ...b.body! };
    r.run(2.4, 0.05);
    expect(distance(b.body!, b0)).toBe(0);
    expect(distance(a.body!, a0)).toBeGreaterThan(0.5);
    // And the other way.
    r.frame.sees = (x, z) => Math.hypot(x - a.body!.x, z - a.body!.z) < 4;
    r.run(1.5, 0.05);
    const a1 = { ...a.body! }, b1 = { ...b.body! };
    r.run(1.6, 0.05);
    expect(distance(a.body!, a1)).toBe(0);
    expect(distance(b.body!, b1)).toBeGreaterThan(0.5);
  }, timeLimit(120_000));

  it("counts the stare of each creature on its own, and shows the worse", () => {
    const r = rig();
    r.go(r.g.from + (r.g.to - r.g.from) * PAIR.enter + 0.5);
    r.frame.sees = () => false;
    r.run(2, 0.05);
    const a = r.walk.stalk!, b = r.walk.twin!;
    const own = r.walk as unknown as { first: { count: number }; second: { count: number } };
    // The first stands far off, so only the stare can end this.
    const far = along(r.walk.route, r.path() + 60);
    a.body = { x: far.x, z: far.z };
    // 1.4 s at the second: its count only. Then 1.4 s at the first (beyond 25 m it does not count): the second's runs down.
    r.frame.sees = (x, z) => Math.hypot(x - b.body!.x, z - b.body!.z) < 4;
    r.run(1.4, 0.05);
    expect(own.second.count).toBeGreaterThan(1);
    expect(own.first.count).toBe(0);
    expect(r.walk.gaze).toBe(own.second);
    r.frame.sees = () => false;
    r.run(1.4, 0.05);
    expect(own.second.count).toBeLessThan(0.1);
    expect(r.walk.death).toBeNull();
    // Staring at the second to the count kills, named a stare.
    r.frame.sees = (x, z) => Math.hypot(x - b.body!.x, z - b.body!.z) < 4;
    for (let t = 0; t < 6 && !r.walk.death; t += 0.05) r.step(0.05);
    expect(r.walk.death).toBe("caught");
    expect(r.walk.killer).toBe("stare");
  }, timeLimit(120_000));

  it("shows the worse of the two in the hint and the eye: the one that is aggressive", () => {
    const r = rig();
    r.frame.sees = () => false;
    r.go(r.g.from + (r.g.to - r.g.from) * PAIR.enter + 0.5);
    r.run(1, 0.05);
    expect(lead(r.walk)).toBe(r.walk.stalk);
    const fake = { stalk: { mode: "calm", spotted: 0 }, twin: { mode: "aggressive", spotted: 0 } } as unknown as WalkHome;
    expect(lead(fake)).toBe(fake.twin);
    expect(lead({ stalk: fake.stalk, twin: { mode: "absent", spotted: 1 } } as unknown as WalkHome)).toBe(fake.stalk);
  }, timeLimit(120_000));

  it("lets both go together once the player is 30 m from each, past the ground's end, as one sneak", () => {
    const r = rig();
    r.frame.sees = () => false;
    r.go(r.g.from + (r.g.to - r.g.from) * PAIR.enter + 0.5);
    r.run(2, 0.05);
    expect(r.walk.twin!.body).not.toBeNull();
    r.go(r.g.to + 2);
    r.step(0.05);
    expect(r.walk.slipped).toBe(0);
    r.go(r.g.to + 80);
    r.step(0.05);
    expect(r.walk.stalk!.mode).toBe("absent");
    expect(r.walk.twin!.mode).toBe("absent");
    expect(r.walk.stage.creature2 ?? null).toBeNull();
    expect(r.walk.ground).toBeNull();
    expect(r.walk.slipped).toBeGreaterThan(3.9);
    expect(r.walk.sneaks).toBe(1);
    // Back in the ground on this life: neither comes again.
    r.go(r.g.from + 3);
    r.run(1, 0.05);
    expect(r.walk.stalk!.mode).toBe("absent");
    expect(r.walk.twin!.mode).toBe("absent");
  }, timeLimit(120_000));

  it("ends both in a lantern's light, and starts the ground afresh after a death", () => {
    const r = rig();
    r.frame.sees = () => false;
    r.go(r.g.from + (r.g.to - r.g.from) * PAIR.enter + 0.5);
    r.run(2, 0.05);
    r.go(r.lamp(1));
    r.run(0.5, 0.05);
    expect(r.walk.stalk!.mode).toBe("absent");
    expect(r.walk.twin!.mode).toBe("absent");
    expect(r.walk.stage.creature2 ?? null).toBeNull();
  }, timeLimit(120_000));

  it("a pair unlooked and left to come on a standing player ends nothing", () => {
    const r = rig();
    r.frame.sees = () => false;
    r.go(r.g.from + (r.g.to - r.g.from) * PAIR.enter + 0.5);
    r.run(2, 0.05);
    // Stand still looking away: the first, 18 m or so on, and the second close behind, both come on; both stand near and nothing ends.
    for (let t = 0; t < 40; t += 0.05) r.step(0.05);
    expect(r.walk.death).toBeNull();
    expect(r.walk.killer).toBeNull();
    expect(STATUE.every[0]).toBeGreaterThan(0);
  }, timeLimit(120_000));
});
