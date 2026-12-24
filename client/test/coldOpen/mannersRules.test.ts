import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { Stalker, type StalkInput } from "../../src/game/coldOpen/stalker.js";
import { BLOCKER, STALK, STATUE, TIERS } from "../../src/game/coldOpen/tiers.js";
import { distance, type Point } from "../../src/game/coldOpen/hunt.js";
import { kindOf, manners, type Ground, type Manner } from "../../src/game/coldOpen/searchGround.js";

const DT = 0.05;
/** Whether a jump is under way (private to the stalker; its flicker shows it on screen). */
const jumping = (s: Stalker): boolean => (s as unknown as { jumping: boolean }).jumping;
beforeAll(() => { vi.spyOn(Math, "random").mockImplementation(() => { throw new Error("Math.random is not allowed"); }); });
afterAll(() => { vi.restoreAllMocks(); });

// A straight road down +z, the centre line at x = 0, 100 m of ground.
const line = Array.from({ length: 51 }, (_, i) => ({ x: 0, z: i * 2, path: i * 2 }));
const ground = (manner: Manner): Ground => ({
  index: 0, leg: 1, from: 0, to: 100, manner, line,
  spots: [{ x: -3.5, z: 10 }, { x: 3.5, z: 30 }, { x: 0, z: 50 }, { x: -3.5, z: 70 }, { x: 3.5, z: 90 }],
  ...(manner === "blocker" ? { centre: { x: 0, z: 50 } } : {}),
});
const input = (at: Point, over: Partial<StalkInput> = {}): StalkInput => ({ dt: DT, at, yaw: 0, drop: 0, running: false, speed: 0, floor: "concrete", safe: false, looked: false, ...over });
const make = (manner: Manner, tier = 0, at: Point = { x: 0, z: 0 }, world = { clear: true }) => {
  const s = new Stalker(() => world.clear, () => true, 5);
  s.enter(ground(manner), TIERS[tier]!, at);
  return { s, world };
};
function run(s: Stalker, seconds: number, at: Point, over: Partial<StalkInput> = {}, each?: (t: number) => void): void {
  for (let t = 0; t < seconds - 1e-9; t += DT) { s.step(input(at, over)); each?.(t); }
}

describe("the manners are dealt", () => {
  it("follows the legs, three kinds or more a night, the same each time", () => {
    for (let layout = 0; layout < 400; layout++) {
      const m = manners(layout, [1, 2, 2, 3]);
      expect(m).toEqual(manners(layout, [1, 2, 2, 3]));
      expect(["searcher", "statue"]).toContain(m[0]);
      expect(m[1]).not.toBe(m[2]);
      expect(["searcher", "statue", "blocker"]).toContain(m[1]);
      expect(["searcher", "statue", "blocker"]).toContain(m[2]);
      expect(["pair", "blocker"]).toContain(m[3]);
      expect(new Set(m).size).toBeGreaterThanOrEqual(3);
    }
  });
  it("copes with a night that lost a ground", () => {
    expect(manners(3, [1, 2, 3])).toHaveLength(3);
    expect(manners(3, [])).toEqual([]);
    expect(manners(3, [2, 3])).toHaveLength(2);
  });
  it("treats a pair as a statue until its second is built, and an undealt ground as a searcher", () => {
    expect(kindOf({ manner: "pair" })).toBe("statue");
    expect(kindOf({ manner: "blocker" })).toBe("blocker");
    expect(kindOf({})).toBe("searcher");
    expect(kindOf(null)).toBe("searcher");
  });
});

describe("the statue", () => {
  it("comes in standing on the road 14 to 22 m ahead", () => {
    const { s } = make("statue");
    expect(s.how).toBe("statue");
    expect(s.body!.x).toBe(0);
    expect(s.body!.z).toBeGreaterThanOrEqual(14);
    expect(s.body!.z).toBeLessThanOrEqual(22);
  });

  it("does nothing at all while it is looked at", () => {
    const { s } = make("statue", 2);
    const at = { x: 0, z: 0 }, body = { ...s.body! };
    run(s, 12, at, { looked: true });
    expect(s.body).toEqual(body);
    expect(jumping(s)).toBe(false);
    expect(s.mode).toBe("calm");
    expect(s.sees).toBe(false);
  });

  it("jumps 4 m toward the player on its stage's cadence, never sooner", () => {
    TIERS.forEach((tier, n) => {
      const { s } = make("statue", n, { x: 0, z: -60 });
      const at = { x: 0, z: -60 };
      let last = { ...s.body! }, lastAt = -1;
      const lands: number[] = [];
      run(s, 12, at, {}, t => {
        if (s.body!.z !== last.z || s.body!.x !== last.x) {
          expect(distance(s.body!, last)).toBeCloseTo(STATUE.step, 5);
          expect(s.body!.z).toBeLessThan(last.z);
          expect(Math.abs(s.flicker - 0.5)).toBeLessThanOrEqual(DT / STALK.flicker + 1e-9);
          lands.push(t);
          last = { ...s.body! };
          lastAt = t;
        }
      });
      expect(lastAt).toBeGreaterThan(0);
      expect(lands.length).toBeGreaterThanOrEqual(4);
      for (let i = 1; i < lands.length; i++) expect(lands[i]! - lands[i - 1]!).toBeCloseTo(STATUE.every[n]!, 0);
      expect(lands[1]! - lands[0]!).toBeGreaterThanOrEqual(STATUE.every[n]! - DT * 2);
      expect(tier).toBe(TIERS[n]);
    });
    expect(STATUE.every[0]).toBe(1.7);
    expect(STATUE.every[1]).toBe(1.4);
    expect(STATUE.every[2]).toBe(1.1);
  });

  it("is never faster than a walking player and sees nothing: hiding does not stop it", () => {
    for (const every of STATUE.every) expect(STATUE.step / every).toBeLessThan(5.25);
    const { s, world } = make("statue", 0, { x: 0, z: -60 });
    world.clear = false;
    const start = s.body!.z;
    run(s, 6, { x: 0, z: -60 }, { drop: 0.5 });
    expect(s.body!.z).toBeLessThan(start);
    expect(s.spotted).toBe(0);
    expect(s.sees).toBe(false);
  });

  it("drops a jump looked at before its middle, and finishes one looked at after it", () => {
    const early = make("statue", 0, { x: 0, z: -60 });
    const at = { x: 0, z: -60 };
    const before = { ...early.s.body! };
    run(early.s, 3, at, {}, () => {});
    // Stepped to the first jump's start: look while its flicker is under way but short of the middle.
    const probe = make("statue", 0, at);
    let t = 0;
    // The entry's half flicker first, then the first jump's.
    while (jumping(probe.s) && t < 5) { probe.s.step(input(at)); t += DT; }
    while (!jumping(probe.s) && t < 5) { probe.s.step(input(at)); t += DT; }
    const hold = { ...probe.s.body! };
    expect(jumping(probe.s)).toBe(true);
    probe.s.step(input(at));
    probe.s.step(input(at, { looked: true }));
    expect(jumping(probe.s)).toBe(false);
    expect(probe.s.flicker).toBe(0);
    run(probe.s, 4, at, { looked: true });
    expect(probe.s.body).toEqual(hold);
    // Unlooked it goes at once (its count was not reset), and one looked at after the middle still lands.
    const late = make("statue", 0, at);
    let k = 0;
    while (jumping(late.s) && k++ < 400) late.s.step(input(at));
    while (!(jumping(late.s) && late.s.flicker > 0.55) && k++ < 800) late.s.step(input(at));
    const mid = { ...late.s.body! };
    expect(mid).not.toEqual(before);
    run(late.s, 1.2, at, { looked: true });
    expect(late.s.body).toEqual(mid);
    expect(jumping(late.s)).toBe(false);
  });

  it("left unlooked for a minute, stops at STATUE.stop and stays there: the run goes on", () => {
    const at = { x: 0, z: 0 };
    const { s } = make("statue", 2, { x: 0, z: -10 });
    run(s, 60, at, {}, () => expect(distance(s.body!, at)).toBeGreaterThanOrEqual(STATUE.stop - 1e-6));
    expect(distance(s.body!, at)).toBeLessThan(STATUE.stop + 0.05);
    expect(s.mode).toBe("calm");
    expect(s.body).not.toBeNull();
  });

  it("does not move at its stop however it is looked at, and walking into it ends nothing", () => {
    const at = { x: 0, z: 0 };
    const near = make("statue", 2, at);
    run(near.s, 2, at);   // its entry's half flicker ends first
    const player = { x: 0, z: near.s.body!.z - STATUE.stop };
    const stood = { ...near.s.body! };
    for (let n = 0; n < 12 * 20; n++) {
      near.s.step(input(player, { looked: n % 20 >= 14 }));
      expect(near.s.body).toEqual(stood);
      expect(near.s.flicker).toBe(0);
    }
    const { s } = make("statue");
    s.step(input({ x: 0, z: s.body!.z - 0.8 }, { looked: true }));
    expect(s.mode).toBe("calm");
  });

  it("ends in a lantern's light and comes back afterwards", () => {
    const { s } = make("statue");
    s.step(input({ x: 0, z: 0 }, { safe: true }));
    expect(s.mode).toBe("absent");
    s.step(input({ x: 0, z: 0 }));
    expect(s.mode).toBe("calm");
    expect(s.how).toBe("statue");
  });
});

describe("the blocker", () => {
  it("stands on the road in the middle of its ground", () => {
    const { s } = make("blocker");
    expect(s.how).toBe("blocker");
    expect(s.body).toEqual({ x: 0, z: 50 });
  });

  it("side-steps across the road to stand between the player and the far end, never faster than every 3 s, and never while looked at", () => {
    const at = { x: 3.5, z: -20 };
    const world = { clear: true };
    const s = new Stalker(() => world.clear, () => true, 5);
    const g = { ...ground("blocker"), centre: { x: -3, z: 50 } };
    s.enter(g, TIERS[0]!, at);
    // Settled where it was put: the entry flicker is over, so it stands at its first place.
    expect(s.body).toEqual({ x: -3, z: 50 });
    run(s, 2.6, at, { looked: true });
    expect(s.body).toEqual({ x: -3, z: 50 });
    run(s, 4, at, { looked: true });
    expect(s.body).toEqual({ x: -3, z: 50 });
    let moves = 0, last = { ...s.body! }, lastAt = 0;
    const times: number[] = [];
    run(s, 14, at, {}, t => {
      if (distance(s.body!, last) > 0) {
        moves++;
        expect(distance(s.body!, last)).toBeLessThanOrEqual(BLOCKER.across + 1e-6);
        times.push(t);
        last = { ...s.body! };
        lastAt = t;
      }
    });
    expect(moves).toBeGreaterThanOrEqual(1);
    expect(lastAt).toBeGreaterThan(0);
    for (let i = 1; i < times.length; i++) expect(times[i]! - times[i - 1]!).toBeGreaterThanOrEqual(BLOCKER.every - 1e-6);
    // It ends on the line from the player to the far end (x about 0).
    expect(Math.abs(s.body!.x)).toBeLessThan(Math.abs(-3));
    expect(s.mode).toBe("calm");
    expect(s.spotted).toBe(0);
  });

  it("stays put within eight metres", () => {
    const g = { ...ground("blocker"), centre: { x: -3, z: 50 } };
    const s = new Stalker(() => true, () => true, 5);
    const at = { x: 3.5, z: 46 };
    s.enter(g, TIERS[0]!, at);
    run(s, 20, at, { drop: 0.5 });
    expect(s.body).toEqual({ x: -3, z: 50 });
  });

  it("does not spot by sight: a standing player in plain view is not hunted", () => {
    const { s } = make("blocker");
    const at = { x: 0, z: 40 };
    run(s, 12, at);
    expect(s.mode).toBe("calm");
    expect(s.spotted).toBe(0);
    expect(s.sees).toBe(false);
  });

  it("is turned by a runner in earshot, by a walker on a loud surface, and by no one who is crouched", () => {
    const go = (over: Partial<StalkInput>, z = 40) => {
      const { s } = make("blocker", 0, { x: 0, z: 0 });
      run(s, 2, { x: 0, z }, { speed: 5, ...over });
      return s.mode;
    };
    expect(go({ running: true })).toBe("aggressive");
    expect(go({ running: true }, 30)).toBe("aggressive");                // 20 m off, inside 25
    expect(go({ running: true }, 20)).toBe("calm");                      // 30 m off: out of earshot
    expect(go({ running: true }, 0)).toBe("calm");
    expect(go({ floor: "concrete" })).toBe("calm");                      // walking, standing, concrete (13 m): not heard
    expect(go({ floor: "gravel" })).toBe("calm");
    expect(go({ floor: "grass" })).toBe("calm");
    expect(go({ floor: "wood" }, 40)).toBe("aggressive");                // within 16 m
    expect(go({ floor: "wood" }, 30)).toBe("calm");                      // 20 m off
    expect(go({ drop: 0.5, running: true })).toBe("calm");
    expect(go({ drop: 1, floor: "wood" })).toBe("calm");
    expect(go({ floor: "wood", speed: 0 })).toBe("calm");                // standing still makes no sound
  });

  it("then hunts as a searcher does, and is lost like one", () => {
    const { s, world } = make("blocker", 0, { x: 0, z: 0 });
    const at = { x: 0, z: 40 };
    run(s, 1, at, { speed: 5, running: true });
    expect(s.mode).toBe("aggressive");
    const gap = distance(s.body!, at);
    run(s, 6, at, { speed: 5, running: true });
    expect(distance(s.body!, at)).toBeLessThan(gap);
    world.clear = false;
    run(s, TIERS[0]!.lost + 8, { x: 0, z: 90 });
    expect(s.mode).toBe("calm");
  });

  it("walked into, a calm blocker ends nothing", () => {
    const { s } = make("blocker");
    s.step(input({ x: 0.5, z: 50.5 }));
    expect(s.mode).toBe("calm");
    expect(s.body).not.toBeNull();
  });
});
