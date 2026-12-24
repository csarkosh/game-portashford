import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { Stalker, type StalkInput } from "../../src/game/coldOpen/stalker.js";
import { PAIR, STATUE, TIERS } from "../../src/game/coldOpen/tiers.js";
import { distance, type Point } from "../../src/game/coldOpen/hunt.js";
import { apartSpots, type Ground } from "../../src/game/coldOpen/searchGround.js";
import type { RoutePoint } from "../../src/game/coldOpen/passage.js";

const DT = 0.05;
beforeAll(() => { vi.spyOn(Math, "random").mockImplementation(() => { throw new Error("Math.random is not allowed"); }); });
afterAll(() => { vi.restoreAllMocks(); });

// A straight road down +z, the centre line at x = 0, 100 m of ground.
const route: RoutePoint[] = Array.from({ length: 41 }, (_, i) => ({ x: 0, z: i * 5, path: i * 5 }) as RoutePoint);
const line = Array.from({ length: 51 }, (_, i) => ({ x: 0, z: i * 2, path: i * 2 }));
const pair: Ground = { index: 0, leg: 1, from: 0, to: 100, manner: "pair", line, spots: [{ x: 3.5, z: 30 }, { x: 0, z: 50 }] };
const input = (at: Point, over: Partial<StalkInput> = {}): StalkInput => ({ dt: DT, at, yaw: 0, drop: 0, running: false, speed: 5, floor: "concrete", safe: false, looked: false, ...over });
const make = (stands: (x: number, z: number) => boolean = () => true, lamps: Point[] = [], radius = 0) => new Stalker(() => true, stands, 5, lamps, radius);
function run(s: Stalker, seconds: number, at: Point, over: Partial<StalkInput> = {}): void {
  for (let t = 0; t < seconds - 1e-9; t += DT) s.step(input(at, over));
}

describe("where the second creature may come in", () => {
  const at = { x: 0, z: 40 };
  it("is behind the player while the first is still ahead, 12 to 16 m off, all more than 120 degrees from it", () => {
    const first = { x: 0, z: 58 };
    const c = apartSpots(route, 40, at, first);
    expect(c.length).toBe(PAIR.back.length);
    expect(c[0]).toEqual({ x: 0, z: 26 });
    for (const p of c) {
      expect(p.z).toBeLessThan(40);
      expect(distance(p, at)).toBeGreaterThanOrEqual(12);
      expect(distance(p, at)).toBeLessThanOrEqual(16);
    }
  });
  it("is ahead of the player once the first is beside or behind them", () => {
    const c = apartSpots(route, 40, at, { x: 0, z: 30 });
    expect(c[0]).toEqual({ x: 0, z: 54 });
    expect(c.every(p => p.z > 40)).toBe(true);
  });
  it("waits (none) while the first is on top of the player, and keeps inside the ground's end", () => {
    expect(apartSpots(route, 40, at, { x: 1.3, z: 40 })).toEqual([]);
    expect(apartSpots(route, 40, at, { x: 0, z: 30 }, 50).every(p => p.z <= 50)).toBe(true);
  });
  it("drops a point that is not more than 120 degrees from the first, as on a bend", () => {
    const bent: RoutePoint[] = Array.from({ length: 41 }, (_, i) => (i < 20 ? { x: 0, z: i * 5, path: i * 5 } : { x: (i - 19) * 5, z: 95, path: i * 5 }) as RoutePoint);
    const p = { x: 0, z: 95 }, first = { x: 20, z: 95 };
    // Behind them the road goes off at 90 degrees to the first, and ahead it is the same way: neither is far enough round.
    expect(apartSpots(bent, 95, p, first)).toEqual([]);
    for (const c of apartSpots(bent, 95, p, { x: 0, z: 110 })) {
      const gx = 0, gz = 15, dx = c.x - p.x, dz = c.z - p.z;
      expect((gx * dx + gz * dz) / (Math.hypot(gx, gz) * Math.hypot(dx, dz))).toBeLessThanOrEqual(PAIR.apart);
    }
  });
});

describe("the pair's second creature", () => {
  it("comes in as a statue on the first spot that stands, through half a flicker, and says it is the second", () => {
    const s = make(x => x === x);
    expect(s.enterSecond(pair, TIERS[0]!, { x: 0, z: 40 }, [{ x: 0, z: 26 }, { x: 0, z: 25 }])).toBe(true);
    expect(s.body).toEqual({ x: 0, z: 26 });
    expect(s.how).toBe("statue");
    expect(s.isSecond).toBe(true);
    expect(s.sees).toBe(false);
    expect(s.shown).toBe(0);
    run(s, 0.3, { x: 0, z: 40 }, { looked: true });
    expect(s.shown).toBeGreaterThan(0.5);
  });
  it("takes the next that stands, and stays out when none does", () => {
    const s = make((x, z) => z !== 26);
    expect(s.enterSecond(pair, TIERS[0]!, { x: 0, z: 40 }, [{ x: 0, z: 26 }, { x: 0, z: 27 }])).toBe(true);
    expect(s.body).toEqual({ x: 0, z: 27 });
    const none = make(() => false);
    expect(none.enterSecond(pair, TIERS[0]!, { x: 0, z: 40 }, [{ x: 0, z: 26 }])).toBe(false);
    expect(none.mode).toBe("absent");
    expect(none.body).toBeNull();
  });
  it("never comes in in a lantern's light", () => {
    const s = make(() => true, [{ x: 0, z: 26 }], 6);
    expect(s.enterSecond(pair, TIERS[0]!, { x: 0, z: 40 }, [{ x: 0, z: 26 }])).toBe(true);
    expect(distance(s.body!, { x: 0, z: 26 })).toBeGreaterThanOrEqual(6);
  });
  it("moves only while it is not looked at, and a look cancels a jump before its middle", () => {
    const s = make();
    const at = { x: 0, z: 40 };
    s.enterSecond(pair, TIERS[0]!, at, [{ x: 0, z: 10 }]);
    run(s, 1, at, { looked: true });
    const first = { ...s.body! };
    run(s, 10, at, { looked: true });
    expect(s.body).toEqual(first);
    run(s, STATUE.every[0]! + 1.2, at);
    expect(distance(s.body!, first)).toBeGreaterThan(3);
  });
  it("stops PAIR.stop short of a moving player and STATUE.stop short of one who stands, and a statue left unlooked stands there for good", () => {
    const at = { x: 0, z: 40 };
    const moving = make();
    moving.enterSecond(pair, TIERS[2]!, at, [{ x: 0, z: 20 }]);
    run(moving, 12, at, { speed: 5 });
    expect(distance(moving.body!, at)).toBeGreaterThanOrEqual(PAIR.stop - 1e-9);
    const still = make();
    still.enterSecond(pair, TIERS[2]!, at, [{ x: 0, z: 20 }]);
    run(still, 12, at, { speed: 0 });
    expect(distance(still.body!, at)).toBeGreaterThanOrEqual(STATUE.stop - 1e-9);
    expect(distance(still.body!, at)).toBeLessThan(STATUE.stop + 0.05);
    expect(still.mode).toBe("calm");
  });
  it("the first creature of a pair ground also stops PAIR.stop short of a moving player", () => {
    const at = { x: 0, z: 0 };
    const s = make();
    s.enter(pair, TIERS[2]!, at);
    run(s, 12, at, { speed: 5 });
    expect(distance(s.body!, at)).toBeGreaterThanOrEqual(PAIR.stop - 1e-9);
  });
  it("is held in a light and stands again where it stood when the light lets go", () => {
    const at = { x: 0, z: 40 };
    const s = make();
    s.enterSecond(pair, TIERS[0]!, at, [{ x: 0, z: 20 }]);
    run(s, 1, at, { looked: true });
    const there = { ...s.body! };
    run(s, 0.2, at, { safe: true });
    expect(s.body).toBeNull();
    run(s, 1, at, { looked: true });
    expect(s.isSecond).toBe(true);
    expect(s.body).toEqual(there);
  });
  it("is gone with leave, and is not a second any more", () => {
    const s = make();
    s.enterSecond(pair, TIERS[0]!, { x: 0, z: 40 }, [{ x: 0, z: 20 }]);
    s.leave();
    expect(s.body).toBeNull();
    expect(s.isSecond).toBe(false);
  });
});
