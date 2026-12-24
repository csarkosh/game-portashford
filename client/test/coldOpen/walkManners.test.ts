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
import { STATUE } from "../../src/game/coldOpen/tiers.js";
import type { Manner } from "../../src/game/coldOpen/searchGround.js";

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



// The first ground made a `manner` (the rest of the ground as the night dealt it; a blocker's place is the middle of its line).
function inside(manner: Manner) {
  const r = rig();
  r.look.on = false;
  const first = r.walk.grounds[0]!;
  const line = first.line!, mid = line.reduce((a, b) => (Math.abs(b.path - (first.from + first.to) / 2) < Math.abs(a.path - (first.from + first.to) / 2) ? b : a));
  const g = { ...first, manner, centre: manner === "blocker" ? { x: mid.x, z: mid.z } : undefined, spots: manner === "blocker" ? [...first.spots, { x: mid.x, z: mid.z }] : first.spots };
  r.walk.grounds[0] = g;
  r.go(r.lamp(0) - 25);
  r.run(4.5);
  r.walk.share(0, false, null, false);
  r.go(g.from + 2);
  r.run(0.3);
  return { ...r, g };
}

describe("the manners in the walk", () => {
  it("puts a statue on the road ahead of the player, facing them, and says how to treat it", () => {
    const r = inside("statue");
    const st = r.walk.stalk!, body = st.body!;
    expect(r.walk.ground).toBe(r.g);
    expect(st.how).toBe("statue");
    const gap = distance(body, r.at());
    expect(gap).toBeGreaterThan(12);
    expect(gap).toBeLessThan(24);
    expect(r.g.line!.some(p => p.x === body.x && p.z === body.z) || Math.abs(distance(body, along(r.walk.route, r.g.from + 20))) < 30).toBe(true);
    r.run(6, 0.1);
    expect(r.walk.saved).toBe(0);
    expect(hint(r.walk)).toBe("The creature moves when you look away. Glance. Don't stare");
    expect(st.sees).toBe(false);
  }, timeLimit(120_000));

  it("puts a blocker in the road in the middle of its ground and says how to pass it", () => {
    const r = inside("blocker");
    const st = r.walk.stalk!;
    expect(st.how).toBe("blocker");
    expect(st.body).toEqual(r.g.centre);
    r.run(6, 0.1);
    expect(r.walk.saved).toBe(0);
    expect(hint(r.walk)).toBe("Walk past the creature. Don't look. Don't run");
  }, timeLimit(120_000));

  it("keeps a statue after its ground's end until the player is 30 m from it, then lets it go as a sneak", () => {
    const r = inside("statue");
    r.run(3, 0.05);
    const st = r.walk.stalk!;
    expect(st.mode).toBe("calm");
    // Just past the end, with it still near: it is held in the ground.
    r.go(r.g.to + 2);
    r.step(0.05);
    const near = distance(st.body!, r.at());
    if (near < STATUE.end) {
      expect(r.walk.ground).toBe(r.g);
      expect(st.mode).toBe("calm");
    }
    expect(r.walk.slipped).toBe(0);
    // Far away at once: out of its ground and farther than that, it ends.
    r.go(r.g.to + 60);
    r.step(0.05);
    expect(distance(st.body ?? { x: 1e9, z: 1e9 }, r.at())).toBeGreaterThanOrEqual(STATUE.end);
    expect(r.walk.ground).toBeNull();
    expect(st.mode).toBe("absent");
    expect(r.walk.slipped).toBeGreaterThan(3.9);
    expect(r.walk.sneaks).toBe(1);
  }, timeLimit(120_000));

  it("ends a statue in a lantern's light", () => {
    const r = inside("statue");
    r.run(2, 0.05);
    r.go(r.lamp(1));
    r.run(0.5, 0.05);
    expect(r.walk.stalk!.mode).toBe("absent");
  }, timeLimit(120_000));
});

describe("a statue's pin is the frame that counts", () => {
  // A view whose shrunk frame (a negative margin) is empty while the whole frame holds everything: the statue held in the outer band of the screen.
  const withView = (r: ReturnType<typeof inside>, band: boolean) => {
    const orig = r.walk;
    const frame = (a: { x: number; z: number }): DirectorView => ({
      eye: { x: a.x, y: town.groundAt(a.x, a.z) + 1.7, z: a.z },
      inFrame: (_x, _y, _z, margin) => !band || margin >= 0,
    });
    return (dt: number) => {
      const a = r.at();
      orig.step({ dt, playing: true, x: a.x, z: a.z, yaw: 0, view: frame(a) });
    };
  };
  const stand = (band: boolean) => {
    const r = inside("statue");
    r.look.on = true;
    const step = withView(r, band);
    const st = r.walk.stalk!;
    const start = { ...st.body! };
    for (let i = 0; i < 80; i++) step(0.1);
    return { r, st, start, moved: distance(st.body ?? start, start) };
  };

  it("moves a statue held in the outer band of the screen, and fills no count", () => {
    const { r, moved } = stand(true);
    expect(moved).toBeGreaterThan(0.5);
    expect(r.walk.gaze!.level).toBeLessThan(0.35);
  }, timeLimit(120_000));

  it("pins a statue inside the counted frame within 25 m, and the look fills the count", () => {
    const { r, st, start, moved } = stand(false);
    const gap = distance(st.body ?? start, r.at());
    expect(gap).toBeLessThan(25);
    expect(moved).toBeLessThan(0.01);
    expect(r.walk.gaze!.level).toBeGreaterThan(0.35);
  }, timeLimit(120_000));
});
