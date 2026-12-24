import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { Stalker, type StalkInput } from "../../src/game/coldOpen/stalker.js";
import { STALK, TIERS } from "../../src/game/coldOpen/tiers.js";
import { distance, type Point } from "../../src/game/coldOpen/hunt.js";
import type { Ground } from "../../src/game/coldOpen/searchGround.js";

const DT = 0.05, T = TIERS[0]!;
const ground: Ground = { index: 0, leg: 1, from: 0, to: 60, spots: [10, 17, 24, 31, 38, 45, 52, 59].map(z => ({ x: 0, z })) };
const FAR = { x: 0, z: -30 };   // entering from here puts the monster at the spot farthest away: (0, 59)

beforeAll(() => { vi.spyOn(Math, "random").mockImplementation(() => { throw new Error("Math.random is not allowed"); }); });
afterAll(() => { vi.restoreAllMocks(); });

function make(seed = 1) {
  const world = { clear: false, stands: true };
  const s = new Stalker(() => world.clear, () => world.stands, seed);
  return { s, world };
}
const input = (at: Point, over: Partial<StalkInput> = {}): StalkInput => ({ dt: DT, at, yaw: 0, drop: 0, running: false, speed: 0, floor: "concrete", safe: false, looked: false, ...over });
function walk(s: Stalker, seconds: number, i: StalkInput, each?: () => void): void {
  for (let n = Math.round(seconds / DT); n > 0; n--) { s.step(i); each?.(); }
}
/** Steps until `done()` or `max` seconds; returns the seconds stepped. */
function until(s: Stalker, i: StalkInput, done: () => boolean, max = 30): number {
  let t = 0;
  while (!done() && t < max) { s.step(i); t += DT; }
  return t;
}
function started(seed = 1) {
  const m = make(seed);
  m.s.enter(ground, T, FAR);
  return m;
}
const nearest = (p: Point, from = ground.spots) => from.reduce((a, b) => (distance(b, p) < distance(a, p) ? b : a));

describe("the Ascent's monster", () => {
  it("is absent in a light and starts the ground afresh on stepping out", () => {
    const { s } = make();
    const at = { x: 0, z: 0 };
    s.enter(ground, T, at);
    s.step(input(at, { safe: true }));
    expect(s.mode).toBe("absent");
    expect(s.body).toBeNull();
    s.step(input(at));
    expect(s.mode).toBe("calm");
    expect(s.spotted).toBe(0);
    expect(s.body).toEqual({ x: 0, z: 59 });
  });

  it("changes nothing in a frame of no length", () => {
    const { s, world } = started();
    world.clear = true;
    walk(s, 0.5, input({ x: 0, z: 49 }));
    const before = { body: s.body, spotted: s.spotted, flicker: s.flicker };
    s.step(input({ x: 0, z: 49 }, { dt: 0 }));
    expect({ body: s.body, spotted: s.spotted, flicker: s.flicker }).toEqual(before);
  });

  it("never moves except through a flicker", () => {
    const { s } = started();
    const at = { x: 40, z: 35 };
    let last = s.body, changes = 0;
    walk(s, 20, input(at), () => {
      if (s.body !== last && (s.body!.x !== last!.x || s.body!.z !== last!.z)) {
        changes++;
        expect(Math.abs(s.flicker - 0.5)).toBeLessThanOrEqual(0.05 / STALK.flicker + 1e-9);
      }
      last = s.body;
    });
    expect(changes).toBeGreaterThanOrEqual(3);
  });

  it("keeps six metres from a calm player's side", () => {
    const { s } = started();
    const at = { x: 0, z: 34 };
    walk(s, 30, input(at), () => expect(distance(s.body!, at)).toBeGreaterThanOrEqual(STALK.keep));
  });

  it("turns aggressive after a second in its sight, standing", () => {
    const { s, world } = started();
    world.clear = true;
    const at = { x: 0, z: 49 };
    walk(s, 0.9, input(at));
    expect(s.mode).toBe("calm");
    walk(s, 0.2, input(at));
    expect(s.mode).toBe("aggressive");
  });

  it("takes longer to spot a low player", () => {
    const crouched = started(), prone = started();
    crouched.world.clear = prone.world.clear = true;
    const a = until(crouched.s, input({ x: 0, z: 51 }, { drop: 0.57 }), () => crouched.s.mode === "aggressive");
    expect(a).toBeGreaterThan(1.5);
    expect(a).toBeLessThan(1.7);
    const b = until(prone.s, input({ x: 0, z: 55 }, { drop: 1.15 }), () => prone.s.mode === "aggressive");
    expect(b).toBeGreaterThan(2.7);
    expect(b).toBeLessThan(2.95);
  });

  it("does not spot beyond its sight for the stance", () => {
    const { s, world } = started();
    world.clear = true;
    walk(s, 10, input({ x: 0, z: 48 }, { drop: 0.57 }), () => expect(s.spotted).toBe(0));
    expect(s.spotted).toBe(0);
  });

  it("forgets a player who gets behind cover", () => {
    const { s, world } = started();
    const at = { x: 0, z: 49 };
    world.clear = true;
    walk(s, 0.8, input(at));
    expect(s.spotted).toBeGreaterThan(0.5);
    world.clear = false;
    walk(s, 2, input(at));
    expect(s.spotted).toBe(0);
    expect(s.mode).toBe("calm");
  });

  /** Aggressive, player standing at (0, 49) in sight; returns each landing's gap and time as it happens. */
  function landings(count: number) {
    const m = started();
    m.world.clear = true;
    const at = { x: 0, z: 49 };
    const i = input(at);
    until(m.s, i, () => m.s.mode === "aggressive");
    const found: { gap: number; time: number }[] = [];
    let last = m.s.body!, time = 0;
    while (found.length < count && time < 30) {
      m.s.step(i);
      time += DT;
      if (m.s.body !== last) { last = m.s.body!; found.push({ gap: distance(last, at), time }); }
    }
    return { ...m, at, found };
  }

  it("closes in 12, 8, 5, then 3 metres", () => {
    const { found } = landings(4);
    found.forEach((f, n) => expect(Math.abs(f.gap - STALK.rungs[n]!)).toBeLessThan(0.05));
    for (let n = 1; n < found.length; n++) expect(Math.abs(found[n]!.time - found[n - 1]!.time - T.jump)).toBeLessThanOrEqual(0.1 + 1e-9);
  });

  it("holds on its last rung and never touches a player who stands still and does not look, for a minute", () => {
    const { s, at } = landings(4);
    const last = STALK.rungs[STALK.rungs.length - 1]!;
    walk(s, 60, input(at), () => {
      expect(s.mode).toBe("aggressive");
      expect(distance(s.body!, at)).toBeGreaterThanOrEqual(last - 0.05);
    });
    expect(distance(s.body!, at)).toBeLessThanOrEqual(last + 0.05);
    expect("touched" in s || "telling" in s).toBe(false);
  });

  it("walking straight into a calm creature does not end anything", () => {
    const { s } = started();
    s.step(input({ x: 0, z: 58 }));
    expect(s.mode).toBe("calm");
    walk(s, 10, input({ x: 0, z: 58.5 }));
    expect(s.body).not.toBeNull();
    expect("touched" in s).toBe(false);
  });

  it("does not land on a player who drops out of its sight where they stand", () => {
    const { s, world } = started();
    world.clear = true;
    const at = { x: 0, z: 49 }, i = input(at);
    until(s, i, () => s.mode === "aggressive");
    world.clear = false;
    const last = STALK.rungs[STALK.rungs.length - 1]!;
    let jumps = 0, prev = s.body;
    while (jumps < 2) {
      s.step(i);
      if (s.body !== prev) { prev = s.body; jumps++; expect(distance(s.body!, at)).toBeGreaterThanOrEqual(last - 0.05); }
    }
  });

  it("is lost after five seconds out of its sight", () => {
    const { s, world } = started();
    world.clear = true;
    const seen = { x: 0, z: 49 }, hidden = { x: 0, z: 20 };
    until(s, input(seen), () => s.mode === "aggressive");
    world.clear = false;
    walk(s, 4.8, input(hidden));
    expect(s.mode).toBe("aggressive");
    walk(s, 0.4, input(hidden));
    expect(s.mode).toBe("calm");
    expect(s.spotted).toBe(0);
    until(s, input(hidden), () => s.flicker > 0.6);
    expect(s.body).toEqual(nearest(seen));
  });

  it("does not close in while it cannot see", () => {
    const { s, world } = started();
    world.clear = true;
    const at = { x: 0, z: 49 }, aside = { x: 10, z: 49 };
    until(s, input(at), () => s.mode === "aggressive");
    const first = s.body;
    until(s, input(at), () => s.body !== first);
    expect(distance(s.body!, at)).toBeCloseTo(12, 1);
    world.clear = false;
    walk(s, 0.2, input(at));   // the answer to the line is held for up to 0.15 s, so the last place it saw them is where they stood
    walk(s, 2.5, input(aside));
    world.clear = true;
    until(s, input(aside), () => s.flicker === 0);
    expect(s.body).toEqual(at);   // the unseen jump lands where it last saw them, with no rung gained
    const landed = s.body;
    until(s, input(aside), () => s.body !== landed);
    expect(distance(s.body!, aside)).toBeCloseTo(8, 1);
  });

  it("goes toward a sound but is not angered by it", () => {
    const { s } = started();
    const at = { x: 15, z: 40 };
    walk(s, STALK.clue + STALK.flicker + 0.1, input(at, { running: true, speed: 5 }));
    expect(s.body).toEqual(nearest({ x: 15, z: 39 }));
    expect(s.mode).toBe("calm");
    expect(s.spotted).toBe(0);
    const quiet = started();
    const low = { x: 0, z: 40 };
    walk(quiet.s, 4, input(low, { drop: 1.15, speed: 1 }));
    expect(quiet.s.body).toEqual({ x: 0, z: 59 });
    const picks: Point[] = [];
    const again = started();
    let last = again.s.body;
    walk(again.s, 10, input(low, { drop: 1.15, speed: 1 }), () => { if (again.s.body !== last) { last = again.s.body; picks.push(last!); } });
    const best = nearest(low);
    for (let n = 1; n < picks.length; n++) expect(picks[n] === best && picks[n - 1] === best).toBe(false);
  });

  it("is kinder after each death, three at most", () => {
    const at = { x: 0, z: 49 };
    const two = started(); two.world.clear = true; two.s.died(); two.s.died();
    const a = until(two.s, input(at), () => two.s.mode === "aggressive");
    expect(a).toBeGreaterThan(1.19);
    expect(a).toBeLessThan(1.3);
    const five = started(); five.world.clear = true;
    for (let n = 0; n < 5; n++) five.s.died();
    const b = until(five.s, input(at), () => five.s.mode === "aggressive");
    expect(b).toBeGreaterThan(1.3);
    expect(b).toBeLessThan(1.42);
  });

  it("cannot be lost on the final run", () => {
    const { s, world } = make();
    world.clear = false;
    s.chase(T, { x: 0, z: 0 });
    walk(s, 20, input({ x: 0, z: 40 }), () => expect(s.mode).toBe("aggressive"));
    expect(s.sees).toBe(true);
  });

  // After a light the chase resumes at its first rung's distance at the nearest: never on the player, whatever the player did in the light.
  const resumes = (setUp: (s: Stalker) => void, lit: Point, out: Point, from: Point, gap: number) => {
    const { s, world } = make();
    world.clear = false;
    s.chase(T, from);
    setUp(s);
    walk(s, 0.5, input(lit, { safe: true }));
    s.step(input(out));
    expect(s.mode).toBe("aggressive");
    expect(Math.abs(distance(s.body!, out) - gap)).toBeLessThan(0.05);
    walk(s, 0.9, input(out), () => { expect(s.mode).toBe("aggressive"); });
  };

  it("does not land on the player when a chase resumes after a light", () => {
    // From 40 m off it resumes where it was; with the player now 5 m from that point, it is held 12 m off.
    resumes(s => walk(s, 0.5, input({ x: 0, z: 40 })), { x: 0, z: 40 }, { x: 0, z: 40 }, { x: 0, z: 0 }, 40);
    resumes(s => walk(s, 0.5, input({ x: 0, z: 40 })), { x: 0, z: 5 }, { x: 0, z: 5 }, { x: 0, z: 0 }, 12);
    resumes(s => walk(s, 0.5, input({ x: 0, z: 40 })), { x: 0, z: 0 }, { x: 0, z: 0 }, { x: 0, z: 0 }, 12);
  });

  it("does not land on the player when a chase begins in a light", () => {
    resumes(() => undefined, { x: 0, z: 40 }, { x: 0, z: 40 }, { x: 0, z: 0 }, 40);
    resumes(() => undefined, { x: 0, z: 5 }, { x: 0, z: 5 }, { x: 0, z: 0 }, 12);
    resumes(() => undefined, { x: 0, z: 0 }, { x: 0, z: 0 }, { x: 0, z: 0 }, 12);
  });

  // The player runs along `yaw` (0: toward +z) at 7 m/s with the monster chasing from behind: a landing straight ahead is among its choices.
  describe("closing in on a runner", () => {
    const run = (tier: (typeof TIERS)[number], seed: number) => {
      const { s } = make(seed);
      s.chase(tier, { x: 0, z: -30 });
      let z = 0, prev = s.body!;
      const fronts: { gap: number; ahead: boolean; rung: number }[] = [];
      for (let t = 0; t < 40; t += DT) {
        z += 7 * DT;
        const at = { x: 0, z };
        s.step(input(at, { yaw: 0, running: true, speed: 7 }));
        if (s.body !== prev) {
          const from = prev, gap = distance(from, at);
          prev = s.body!;
          const rung = distance(prev, at);
          const line = { x: at.x + (from.x - at.x) / gap * rung, z: at.z + (from.z - at.z) / gap * rung };
          const aheadPoint = { x: at.x, z: at.z + rung };
          fronts.push({ gap: rung, ahead: distance(prev, aheadPoint) < 0.05 && distance(line, aheadPoint) > 0.5, rung });
        }
      }
      return { fronts };
    };

    it("lands in front of the player only from the 8 m rung out", () => {
      let fronts = 0;
      for (const tier of TIERS) for (let seed = 1; seed <= 20; seed++) {
        for (const f of run(tier, seed).fronts) if (f.ahead) { fronts++; expect(f.rung).toBeGreaterThanOrEqual(8 - 0.05); }
      }
      expect(fronts).toBeGreaterThan(0);
    });
  });

  it("asks for a clear line only in sight range, and at most every 0.15 s", () => {
    const calls = { n: 0 };
    const near: Ground = { index: 0, leg: 1, from: 0, to: 60, spots: [{ x: 0, z: 30 }, { x: 0, z: 37 }] };
    const s = new Stalker(() => { calls.n++; return true; }, () => true, 1);
    s.enter(near, T, { x: 0, z: 0 });
    for (let n = 0; n < 600; n++) s.step(input({ x: 40, z: 34 }, { dt: 1 / 60 }));   // 40 m off: beyond the 18 m of sight
    expect(calls.n).toBe(0);
    for (let n = 0; n < 600; n++) s.step(input({ x: 10, z: 34 }, { dt: 1 / 60, drop: 1.15 }));   // prone: sight 5 m, 10 m off
    expect(calls.n).toBe(0);
    for (let n = 0; n < 600; n++) s.step(input({ x: 10, z: 34 }, { dt: 1 / 60 }));
    expect(calls.n).toBeGreaterThan(10);
    expect(calls.n).toBeLessThanOrEqual(10 / 0.15 + 2);
  });

  it("starts with no stale sight answer after leaving and entering again", () => {
    const world = { clear: true, n: 0 };
    const s = new Stalker(() => { world.n++; return world.clear; }, () => true, 1);
    const at = { x: 0, z: 49 };
    s.enter(ground, T, FAR);
    walk(s, 0.3, input(at));
    s.leave();
    world.clear = false;
    s.enter(ground, T, FAR);
    s.step(input(at));
    expect(s.sees).toBe(false);
  });

  it("comes in through a flicker, not at full strength", () => {
    const { s } = started();
    s.step(input({ x: 40, z: 35 }));
    expect(s.shown).toBeLessThan(1);
    walk(s, STALK.flicker, input({ x: 40, z: 35 }));
    expect(s.shown).toBe(1);
  });

  it("never lands inside a lantern's light", () => {
    const radius = 6;
    for (let seed = 1; seed <= 50; seed++) {
      const lamps = [{ x: 0, z: 36 }, { x: 4, z: 20 }];
      const s = new Stalker(() => true, () => true, seed, lamps, radius);
      s.chase(T, { x: 0, z: 0 });
      // The player stands just outside a light, so that landings 12, 8, 5 and 3 m off fall in it.
      const at = { x: 0, z: 36 + radius + 0.5 };
      let prev = s.body;
      walk(s, 25, input(at), () => {
        for (const l of lamps) expect(distance(s.body!, l)).toBeGreaterThanOrEqual(radius - 1e-9);
        prev = s.body;
      });
      expect(prev).not.toBeNull();
    }
  });

  it("steps toward the player to a point that stands, never nearer than 3 m, or stays where it was", () => {
    const refuse = (z: number) => (z > 40 && z < 46) || z > 57;
    const s = new Stalker(() => true, (_x, z) => !refuse(z), 3);
    s.chase(T, { x: 0, z: 0 });
    // The player at z = 56: the 12 m landing would be at 44 (refused), so it is taken at 46, the first point nearer that stands.
    const at = { x: 0, z: 56 };
    const landed: number[] = [];
    let prev = s.body!;
    walk(s, 30, input(at), () => {
      if (s.body !== prev) { prev = s.body!; landed.push(prev.z); expect(refuse(prev.z)).toBe(false); expect(distance(prev, at)).toBeGreaterThanOrEqual(3 - 1e-9); }
    });
    expect(landed.length).toBeGreaterThanOrEqual(3);
    expect(landed[0]).toBeCloseTo(46, 6);
    // Where nothing near the player stands, the monster stays where its last landing put it.
    const walled = new Stalker(() => true, (_x, z) => z < 20, 3);
    walled.chase(T, { x: 0, z: 0 });
    walk(walled, 4, input({ x: 0, z: 30 }));
    const before = walled.body;
    expect(before!.z).toBeCloseTo(18, 6);
    walk(walled, 10, input({ x: 0, z: 30 }));
    expect(walled.body).toEqual(before);
  });

  it("makes the same moves for the same night", () => {
    const run = (seed: number) => {
      const { s } = started(seed);
      const bodies: (Point | null)[] = [];
      walk(s, 30, input({ x: 40, z: 35 }), () => bodies.push(s.body ? { ...s.body } : null));
      return bodies;
    };
    expect(run(5)).toEqual(run(5));
    expect(run(99)).not.toEqual(run(5));
  });
});
