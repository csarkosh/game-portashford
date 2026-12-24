import "../../src/terrain.js";
import { beforeAll, describe, expect, it } from "vitest";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import { WalkHome } from "../../src/game/coldOpen/walkHome.js";
import { emptyStage, type DirectorTown, type DirectorView } from "../../src/game/coldOpen/director.js";
import { directorTown } from "../../src/game/coldOpen/coldTown.js";
import { walkGround } from "../../src/sim/car/start.js";
import { along, type Crossing } from "../../src/game/coldOpen/passage.js";
import { Hunt, distance } from "../../src/game/coldOpen/hunt.js";
import { legClear } from "../../src/game/coldOpen/home.js";
import { MEMORIES, MEMORY_FADE } from "../../src/game/coldOpen/memories.js";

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

describe("the Ascent's monster on the road", () => {
  it("has no new monster until a night is planned", () => {
    const { walk } = rig(false);
    expect(walk.stalk).toBeUndefined();
    expect(walk.gaze).toBeUndefined();
    expect(walk.grounds).toEqual([]);
    expect(walk.hunt.quiet).toBe(false);
  });

  it("plans one, two and one search grounds, and no patrol", () => {
    const { walk } = rig();
    expect(walk.grounds.map(g => g.leg)).toEqual([1, 2, 2, 3]);
    const rows = (walk as unknown as { rows: { kind?: string }[] }).rows;
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.some(r => r.kind === "patrol")).toBe(false);
    expect(walk.hunt.quiet).toBe(true);
  });

  it("keeps the monster away before the first lantern", () => {
    const r = rig();
    r.go(10);
    const end = r.lamp(0) - 20, from = 10;
    for (let t = 0; t < 60; t += 0.1) {
      r.setPath(from + (end - from) * (t / 60));
      r.step(0.1);
      expect(r.walk.stage.creature).toBeNull();
    }
    expect(r.walk.stalk!.mode).toBe("absent");
  });

  it("puts it in the first ground once a lantern is lit", () => {
    const r = rig();
    r.go(r.lamp(0) - 25);
    r.run(4.5);
    r.walk.share(0, false, null, false);
    const g = r.walk.grounds[0]!;
    r.go(g.from + 2);
    r.run(0.3);
    expect(r.walk.ground).toBe(g);
    expect(r.walk.stalk!.mode).toBe("calm");
    const c = r.walk.stage.creature!;
    expect(c).not.toBeNull();
    expect(g.spots.some(s => s.x === c.x && s.z === c.z)).toBe(true);
  }, timeLimit(60_000));

  // Enters the first ground and stands where the body is 17.5 to 24 m off and in view: not heard, not seen, only looked at.
  function staring() {
    const r = rig();
    r.go(r.lamp(0) - 25);
    r.run(4.5);
    r.walk.share(0, false, null, false);
    const g = r.walk.grounds[0]!;
    r.go(g.from + 2);
    r.run(0.5);   // it comes in through a flicker, and is not looked at until it is half shown
    const body = r.walk.stalk!.body!;
    for (let p = g.from; p <= g.to; p += 1) {
      const a = along(r.walk.route, p), d = distance(a, body);
      if (d < 17.5 || d > 24 || !legClear(SEED, body.x, body.z, a.x, a.z)) continue;
      r.go(p);
      if (r.walk.gaze!.count > 0) return { ...r, g };
    }
    throw new Error("no place in the ground looks at the monster");
  }

  it("glitches softly for a monster in view beyond the kill radius, and counts nothing", () => {
    const r = rig();
    r.go(r.lamp(0) - 25);
    r.run(4.5);
    r.walk.share(0, false, null, false);
    const g = r.walk.grounds[0]!;
    r.go(g.from + 2);
    r.run(0.5);
    const body = r.walk.stalk!.body!;
    let found = false;
    for (let p = g.from; p <= g.to && !found; p += 1) {
      const a = along(r.walk.route, p), d = distance(a, body);
      if (d < 28 || d > 45 || !legClear(SEED, body.x, body.z, a.x, a.z)) continue;
      r.go(p);
      r.run(2, 0.05);
      found = r.walk.gaze!.seen > 0;
    }
    expect(found).toBe(true);
    expect(distance(r.at(), r.walk.stalk!.body!)).toBeGreaterThan(25);
    expect(r.walk.gaze!.level).toBeGreaterThan(0);
    expect(r.walk.gaze!.count).toBe(0);
  }, timeLimit(120_000));

  it("masks the monster's jumps with a burst, and its going, but not its going into a light", () => {
    const none = rig(false);
    none.go(30);
    none.run(5);
    expect(none.walk.burst).toBe(0);

    const r = rig();
    expect(r.walk.burst).toBe(0);
    r.go(r.lamp(0) - 25);
    r.run(4.5);
    r.walk.share(0, false, null, false);
    const g = r.walk.grounds[0]!;
    r.go(g.from + 2);
    r.look.on = false;   // not looked at, so the stare does not end the walk
    // Never sees the player, so it stays calm: a calm one goes with its ground (an aggressive one hunts on past it; see walkSneak.test.ts).
    (r.walk.stalk as unknown as { clear: () => boolean }).clear = () => false;
    // Its arrival is a jump; and it jumps again every few seconds while it stands there.
    let top = 0;
    for (let t = 0; t < 20; t += 0.05) { r.step(0.05); top = Math.max(top, r.walk.burst); }
    expect(top).toBeGreaterThan(0.5);
    while (r.walk.stalk!.shown < 1 && r.walk.stalk!.body) r.step(0.05);
    r.run(1, 0.05);
    expect(r.walk.burst).toBe(0);
    // Out of the ground it goes: the step after, there is a burst.
    expect(r.walk.stalk!.body).not.toBeNull();
    r.go(g.to + 8);
    expect(r.walk.stalk!.body).toBeNull();
    expect(r.walk.burst).toBeGreaterThan(0);
    r.run(0.5, 0.05);
    expect(r.walk.burst).toBe(0);

    // Stepping into a lantern's light puts it away without one.
    const l = rig();
    l.look.on = false;
    l.go(l.lamp(0) - 25);
    l.run(4.5);
    l.walk.share(0, false, null, false);
    const g2 = l.walk.grounds[0]!;
    l.go(g2.from + 2);
    // Just after a jump has ended, so nothing of one is left in the burst.
    let jumped = false;
    for (let t = 0; t < 30 && !(jumped && l.walk.stalk!.shown >= 1); t += 0.05) { l.step(0.05); jumped ||= l.walk.stalk!.shown < 1; }
    l.run(0.5, 0.05);
    expect(l.walk.burst).toBe(0);
    // No lantern stands in a ground, so the safe step a light makes (`safe` in `WalkHome.step`) is made by its grace seconds here.
    (l.walk as unknown as { grace: number }).grace = 2;
    for (let t = 0; t < 1; t += 0.05) { l.step(0.05); expect(l.walk.burst).toBe(0); }
    expect(l.walk.stalk!.body).toBeNull();
  }, timeLimit(120_000));

  it("kills by looking after three seconds, and names it", () => {
    const r = staring();
    r.walk.gaze!.reset();
    r.run(2.8, 0.05);
    expect(r.walk.death).toBeNull();
    r.run(0.5, 0.05);
    expect(r.walk.death).toBe("caught");
    expect(r.walk.killer).toBe("stare");
  }, timeLimit(120_000));

  it("does not count a look from inside a light", () => {
    const r = staring();
    r.run(1, 0.05);
    expect(r.walk.gaze!.count).toBeGreaterThan(0.5);
    r.go(r.lamp(0));
    r.run(10, 0.1);
    expect(r.walk.gaze!.count).toBe(0);
    expect(r.walk.stage.creature).toBeNull();
    expect(r.walk.death).toBeNull();
  }, timeLimit(120_000));

  it("comes back to the last light with the ground afresh", () => {
    const r = staring();
    r.walk.gaze!.reset();
    r.run(3.5, 0.05);
    expect(r.walk.killer).toBe("stare");
    for (let i = 0; i < 40 && r.walk.frozen; i++) r.step(0.1);
    expect(r.walk.frozen).toBe(false);
    const at = r.walk.recover();
    const light = along(r.walk.route, r.lamp(0));
    expect([at.x, at.z]).toEqual([light.x, light.z]);
    expect(at.index).toBe(0);
    expect(r.walk.ground).toBeNull();
    expect(r.walk.gaze!.count).toBe(0);
    expect(r.walk.stalk!.mode).toBe("absent");
    expect(r.walk.stage.creature).toBeNull();
  }, timeLimit(120_000));

  it("never calls up the old pursuer", () => {
    // The old hunt, quiet, is deaf to a red light and to running for as long as a night lasts; unquiet, the same steps call it.
    for (const quiet of [true, false]) {
      const hunt = new Hunt(() => true);
      hunt.quiet = quiet;
      let x = 0;
      for (let t = 0; t < 8; t += 0.1) hunt.step(0.1, { x: 0, z: 0 }, false, false, true, false);
      for (let t = 0; t < 5; t += 0.1) hunt.step(0.1, { x: 0, z: 0 }, false, true, false, false);
      for (let t = 0; t < 10; t += 0.1) hunt.step(0.1, { x: (x += 0.65), z: 0 }, true, false, false, false);
      expect(hunt.body === null).toBe(quiet);
    }
    const run = (planned: boolean) => {
      const r = rig(planned);
      r.go(30);
      r.run(4.5);
      r.walk.controls.run("k", true);
      for (let t = 0; t < 10; t += 0.1) { r.setPath(30 + t * 6); r.step(0.1); }
      return r.walk;
    };
    expect(run(true).hunt.body).toBeNull();
    expect(run(false).hunt.body).not.toBeNull();
  }, timeLimit(120_000));

  it("is aggressive on the final run", () => {
    const r = rig();
    const total = r.walk.route.at(-1)!.path;
    r.go(r.lamp(0) - 25);
    r.run(4.5);
    r.walk.share(0, false, null, false);
    r.walk.share(1, false, null, false);
    r.walk.share(2, false, null, false);
    r.go(total - 40);
    for (let i = 0; i < 80 && r.walk.stalk!.mode === "absent"; i++) r.step(0.1);
    expect(r.walk.final).toBe(true);
    expect(r.walk.stalk!.mode).toBe("aggressive");
    expect(r.walk.death).toBeNull();
  }, timeLimit(120_000));

  function lastStretch() {
    const r = rig();
    const total = r.walk.route.at(-1)!.path;
    r.go(r.lamp(0) - 25);
    r.run(4.5);
    r.walk.share(0, false, null, false);
    r.walk.share(1, false, null, false);
    r.walk.share(2, false, null, false);
    r.go(total - 40);
    return { ...r, total };
  }

  it("does not end the walk when the monster comes up to a still player who looks elsewhere", () => {
    // The player stands where the monster is in view, looking elsewhere: it spots them and closes in, and nothing ends the walk.
    const r = staring();
    r.look.on = false;
    r.walk.gaze!.reset();
    let t = 0, spotted = false;
    for (; t < 60; t += 0.1) {
      r.step(0.1);
      spotted ||= r.walk.stalk!.mode === "aggressive";
    }
    expect(spotted).toBe(true);
    expect(r.walk.death).toBeNull();
    expect(r.walk.killer).toBeNull();
    expect(r.walk.gaze!.dead).toBe(false);
  }, timeLimit(120_000));

  it("ends the chase on stepping back out of the last stretch, and starts one on stepping in again", () => {
    const r = lastStretch();
    for (let i = 0; i < 80 && r.walk.stalk!.mode === "absent"; i++) r.step(0.1);
    expect(r.walk.final).toBe(true);
    expect(r.walk.stalk!.mode).toBe("aggressive");
    r.go(r.total - 50);
    r.run(0.3);
    expect(r.walk.final).toBe(false);
    expect(r.walk.stalk!.mode).toBe("absent");
    expect(r.walk.stalk!.body).toBeNull();
    r.go(r.total - 40);
    for (let i = 0; i < 80 && r.walk.stalk!.mode === "absent"; i++) r.step(0.1);
    expect(r.walk.stalk!.mode).toBe("aggressive");
    expect(r.walk.death).toBeNull();
  }, timeLimit(120_000));

  it.each([false, true])("darkens the street through a jump, and no more than the brownout under reduced flashing (calm %s)", calm => {
    const r = rig(true, calm);
    r.go(r.lamp(0) - 25);
    r.run(4.5);
    r.walk.share(0, false, null, false);
    r.go(r.walk.grounds[0]!.from + 2);
    let most = 0;
    for (let t = 0; t < 9; t += 0.05) { r.step(0.05); most = Math.max(most, r.walk.night!.flick); }
    expect(most).toBeGreaterThan(0.2);
    if (calm) expect(most).toBeLessThanOrEqual(0.32);
    else expect(most).toBeGreaterThan(0.8);
    expect(r.walk.night!.dark).toBe(0);
  }, timeLimit(60_000));

  const glassOf = (w: WalkHome) => (w as unknown as { glass: Crossing["window"][] }).glass[0]!;

  // A follower placed by hand on the first leg, with the player some way before it.
  function followerRig(placeAt = (lamp: number) => Math.round(lamp * .5)) {
    const r = rig();
    const path = placeAt(r.lamp(0));
    const at = along(r.walk.route, path), a = along(r.walk.route, path - 7), b = along(r.walk.route, path + 7);
    const d = distance(a, b);
    const row: Crossing = { ...at, kind: "follow", dx: (b.x - a.x) / d, dz: (b.z - a.z) / d, window: glassOf(r.walk), leg: 0, offset: 0 };
    (r.walk as unknown as { rows: Crossing[] }).rows = [row];
    // Walk at 2 m/s from `start`, in steps of a tenth of a second; `each` runs before each step.
    const walkFrom = (start: number, seconds: number, each: () => void = () => {}) => {
      r.go(start);
      r.step(0.1);
      for (let t = 0, p = start; t < seconds - 1e-9; t += 0.1) { p += 0.2; r.setPath(p); each(); r.step(0.1); }
    };
    return { ...r, row, path, walkFrom };
  }

  it("turns the follower toward a walking player, and not a crouched one or one standing in a lantern's light", () => {
    const f = followerRig();
    expect(f.walk.bypass).toBe(false);
    f.walkFrom(f.path - 12, 2);
    expect(f.row.aim).toBeDefined();
    expect(f.row.aim!.slide).toBeLessThan(-6);
    // Crouched: it stays on its slow sweep behind the row's point.
    const low = followerRig();
    low.walkFrom(low.path - 12, 2, () => { low.walk.controls.drop = .57; });
    expect(low.row.aim!.slide).toBeGreaterThan(-3.5);
    // Within a lantern's rest: the same.
    const rested = followerRig();
    rested.walkFrom(rested.path - 12, 2, () => { rested.walk.lights.rest = 1; });
    expect(rested.row.aim!.slide).toBeGreaterThan(-3.5);
    // Standing still: nothing draws it.
    const still = followerRig();
    still.walkFrom(still.path - 12, 0.2);
    still.run(2);
    expect(still.row.aim!.slide).toBeGreaterThan(-3.5);
  }, timeLimit(60_000));

  it("turns the follower only on a walker within ten metres before its point", () => {
    // Upright at 2 m/s, from 12 m to 11 m before the row's point: out of reach, so it stays on its sweep.
    const far = followerRig();
    far.walkFrom(far.path - 12, 0.5);
    expect(far.row.aim!.slide).toBeGreaterThan(-3.5);
    // From 9 m to 8 m before it: in reach, so it turns toward the walker.
    const near = followerRig();
    near.walkFrom(near.path - 9, 1);
    expect(near.row.aim!.slide).toBeLessThan(-5);
    // The same walk inside a lantern's light: no.
    const lit = followerRig(lamp => lamp + 8);
    lit.walkFrom(lit.path - 9, 1);
    expect(lit.walk.lamp).toBeGreaterThanOrEqual(0);
    expect(lit.row.aim!.slide).toBeGreaterThan(-3.5);
  }, timeLimit(60_000));

  it("does not turn a follower on a night that was never planned", () => {
    const r = rig(false);
    const row = { ...along(r.walk.route, 40), kind: "follow", dx: 0, dz: 1, window: glassOf(r.walk), leg: 0, offset: 0 } as Crossing;
    (r.walk as unknown as { rows: Crossing[] }).rows = [row];
    r.setPath(30);
    r.run(1);
    expect(row.aim).toBeUndefined();
  }, timeLimit(60_000));

  it("puts the follower back when the run is put back, and when its row is left behind", () => {
    const f = followerRig();
    f.walkFrom(f.path - 12, 2);
    expect(f.row.aim).toBeDefined();
    f.walk.recover();
    expect(f.row.aim).toBeUndefined();
    const g = followerRig();
    g.walkFrom(g.path - 12, 2);
    expect(g.row.aim).toBeDefined();
    g.go(g.path + 40);
    expect(g.row.aim).toBeUndefined();
  }, timeLimit(60_000));

  it("starts a lantern's memory once, when it is first reached", () => {
    const r = rig();
    expect(r.walk.memory).toEqual([-1, -1, -1]);
    expect(r.walk.spots).toHaveLength(3);
    expect(r.walk.spots[0]).not.toBeNull();
    expect(r.walk.lights.scenes).toBeUndefined();
    r.go(r.lamp(0) - 25);
    r.run(4.5);
    expect(r.walk.memory[0]).toBe(-1);
    expect(r.walk.lights.scenes).toBeUndefined();
    r.go(r.lamp(0));
    expect(r.walk.checkpoint?.index).toBe(0);
    expect(r.walk.memory[0]).toBeGreaterThanOrEqual(0);
    expect(r.walk.memory[0]).toBeLessThan(0.01);
    expect(r.walk.memory[1]).toBe(-1);
    const spot = r.walk.spots[0]!;
    expect(r.walk.lights.scenes).toEqual([{ index: 0, x: spot.x, z: spot.z, yaw: spot.yaw, t: r.walk.memory[0] }]);
    r.run(3);
    const away = r.walk.memory[0];
    expect(away!).toBeGreaterThan(2.9);
    r.go(r.lamp(0) + 40);
    r.run(2);
    expect(r.walk.memory[0]).toBeGreaterThan(away! + 1.9);
    r.go(r.lamp(0));
    expect(r.walk.memory[0]).toBeGreaterThan(away! + 1.9);
    expect(r.walk.lights.scenes![0]!.t).toBe(r.walk.memory[0]);
  }, timeLimit(60_000));

  it("puts a memory at rest when the run is put back", () => {
    const r = rig();
    r.go(r.lamp(0) - 25);
    r.run(4.5);
    r.go(r.lamp(0));
    r.run(0.5);
    expect(r.walk.memory[0]).toBeLessThan(MEMORIES[0].seconds);
    r.walk.recover();
    expect(r.walk.memory[0]).toBeGreaterThanOrEqual(MEMORIES[0].seconds + MEMORY_FADE);
    expect(r.walk.memory[1]).toBe(-1);
    expect(r.walk.lights.scenes).toHaveLength(1);
    expect(r.walk.lights.scenes![0]!.t).toBe(r.walk.memory[0]);
  }, timeLimit(60_000));

  it("starts a joining player's lantern at 0 and the earlier ones at rest, and shows none once the walk is won", () => {
    const r = rig();
    r.walk.share(1, false, null, true);
    expect(r.walk.memory[0]).toBeGreaterThanOrEqual(MEMORIES[0].seconds + MEMORY_FADE);
    expect(r.walk.memory[1]).toBe(0);
    expect(r.walk.memory[2]).toBe(-1);
    r.run(0.1);
    expect(r.walk.lights.scenes!.map(s => s.index)).toEqual([0, 1]);
    r.walk.share(2, true, null, false);
    expect(r.walk.won).toBe(true);
    expect(r.walk.lights.scenes).toBeUndefined();
    const q = rig();
    q.go(q.lamp(0) - 25);
    q.run(4.5);
    q.go(q.lamp(0));
    q.walk.share(1, false, null, false);
    expect(q.walk.memory[0]).toBeLessThan(MEMORIES[0].seconds);
    expect(q.walk.memory[1]).toBe(0);
  }, timeLimit(60_000));

  it("shows no memory on the final run, though the clocks go on counting", () => {
    const r = rig();
    const total = r.walk.route.at(-1)!.path;
    r.go(r.lamp(0) - 25);
    r.run(4.5);
    for (const i of [0, 1, 2]) r.walk.share(i, false, null, false);
    r.run(0.1);
    expect(r.walk.lights.scenes!.length).toBeGreaterThan(0);
    r.go(total - 40);
    for (let i = 0; i < 80 && !r.walk.final; i++) r.step(0.1);
    expect(r.walk.final).toBe(true);
    expect(r.walk.lights.scenes).toBeUndefined();
    const before = [...r.walk.memory];
    r.run(1);
    expect(r.walk.lights.scenes).toBeUndefined();
    r.walk.memory.forEach((t, i) => { expect(before[i]).toBeGreaterThanOrEqual(0); expect(t).toBeCloseTo(before[i]! + 1, 6); });
  }, timeLimit(60_000));

  it("publishes the scenes in one array of three entries that every step reuses", () => {
    const r = rig();
    r.go(r.lamp(0) - 25);
    r.run(4.5);
    r.go(r.lamp(0));
    r.run(0.2);
    const scenes = r.walk.lights.scenes!, first = scenes[0]!;
    const spot = r.walk.spots[0]!;
    expect(scenes).toHaveLength(1);
    for (let i = 0; i < 5; i++) {
      const t = r.walk.memory[0]!;
      r.run(0.1);
      expect(r.walk.lights.scenes).toBe(scenes);
      expect(scenes[0]).toBe(first);
      expect(first).toEqual({ index: 0, x: spot.x, z: spot.z, yaw: spot.yaw, t: r.walk.memory[0] });
      expect(first.t).toBeGreaterThan(t);
    }
    // A second lantern's memory joins the same array, in order, and the last scene gone leaves none.
    r.walk.share(1, false, null, false);
    r.run(0.1);
    expect(r.walk.lights.scenes).toBe(scenes);
    expect(scenes.map(s => s.index)).toEqual([0, 1]);
    r.walk.share(2, true, null, false);
    expect(r.walk.lights.scenes).toBeUndefined();
  }, timeLimit(60_000));

  it("has no memories without a planned night", () => {
    const r = rig(false);
    expect(r.walk.memory).toEqual([]);
    expect(r.walk.spots).toEqual([]);
    r.go(r.lamp(0) - 25);
    r.run(4.5);
    r.go(r.lamp(0));
    expect(r.walk.checkpoint?.index).toBe(0);
    expect(r.walk.memory).toEqual([]);
    expect(r.walk.lights.scenes).toBeUndefined();
  }, timeLimit(60_000));
});

describe("the red light", () => {
  type Rows = Crossing[];
  // Stand on a row's point (lanterns far behind, past the dock's safe time) and wait, in tenths of a second, for the red or the end.
  function standInRed(planned: boolean, until: () => boolean, made: (w: WalkHome) => void) {
    const r = rig(planned);
    made(r.walk);
    const rows = (r.walk as unknown as { rows: Rows }).rows;
    const row = rows.find(x => x.path > 40)!;
    r.go(Math.max(0, row.path - 30));
    r.run(8);
    r.go(row.path);
    for (let t = 0; t < 60 && !until(); t += 0.1) r.step(0.1);
    return { r, row };
  }

  it("in the Ascent a trial's red locks the eye on and raises no strike", () => {
    let w: WalkHome | undefined;
    const found = standInRed(true, () => !!w?.lock.locked, k => { w = k; });
    const r = found.r;
    expect(r.walk.cross).not.toBeNull();
    expect(r.walk.lock.locked).toBe(true);
    expect(r.walk.lock.seeing || r.walk.lock.count > 0).toBe(true);
    expect(r.walk.strikes).toBe(0);
    expect(r.walk.lock.stress).toBeCloseTo(r.walk.lock.count / 2, 9);
  }, timeLimit(120_000));

  it("in the main game, without a night, red still strikes and two strikes kill", () => {
    const r = rig(false);
    const rows = (r.walk as unknown as { rows: Rows }).rows;
    const row = rows.find(x => x.path > 40)!;
    r.go(Math.max(0, row.path - 30));
    r.run(8);
    r.go(row.path);
    let max = 0;
    for (let t = 0; t < 120 && !r.walk.death; t += 0.1) { r.step(0.1); max = Math.max(max, r.walk.strikes); }
    expect(r.walk.lock.locked).toBe(false);
    expect(max).toBeGreaterThan(0);
    expect(r.walk.death).toBe("caught");
    expect(r.walk.killer).toBeNull();
  }, timeLimit(120_000));
});
