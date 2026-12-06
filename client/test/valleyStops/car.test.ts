/**
 * The car at a turnout (`sim/valleyStops/`): a wheel reads gravel on the lot, paved on the road's bed and open ground beyond; the car's circles drive from the road onto the lot, stop on it and drive back to the road
 * with nothing in the way; and the bench, the bin and the sign post are knocked as a pull-off's are (slowed in the tick the body comes to touch one, named by `touching`, through `knockCar`'s own seam).
 */
import "../../src/terrain.js";
import { inlandRoadAt } from "@csarkosh/engine/sim/olympic";
import { ROAD_BED_HALF } from "@csarkosh/engine/sim/road";
import { describe, expect, it } from "vitest";
import { driveCar, type CarWorld } from "../../src/sim/car/body.js";
import { knockCar, touching } from "../../src/sim/car/knock.js";
import { surfaceAt } from "../../src/sim/car/surface.js";
import type { Car, CarControls } from "../../src/sim/car/types.js";
import { GRAVEL, OPEN, PAVED } from "../../src/sim/car/types.js";
import { knockablesFor } from "../../src/sim/town/knockables.js";
import { CAR_SURFACE_TUNABLES } from "../../src/sim/town/carSurfaceVersion.js";
import { turnoutKnock, turnoutTouching } from "../../src/sim/valleyStops/things.js";
import { ITEM_BENCH, ITEM_BIN, ITEM_SIGN, ITEM_STRIDE, turnoutZ, type Turnout } from "../../src/sim/valleyStops/record.js";
import { groundOf, worldFor } from "../townWorld/world.js";
import { SEEDS, turnoutsOf } from "./worlds.js";

const SEED = SEEDS[0] as number;
const none: CarControls = { throttle: 0, turn: 0, handbrake: false, boost: false, horn: false };
const walk = worldFor(SEED);
const world: CarWorld = walk;

/** The first turnouts of valleys 1 and -1, and one of valley 2. */
const LOTS: Turnout[] = (() => {
  const all = turnoutsOf(SEED);
  return [...all.filter((t) => t.k === 1).slice(0, 2), ...all.filter((t) => t.k === -1).slice(0, 2), ...all.filter((t) => t.k === 2).slice(0, 1)];
})();

const at = (t: Turnout, a: number, b: number): [number, number] => [t.x0 + a, turnoutZ(t, a, b)];

function tangent(t: Turnout, x: number): [number, number] {
  const r = inlandRoadAt(SEED, t.k, x) as NonNullable<ReturnType<typeof inlandRoadAt>>;
  const len = Math.sqrt(1 + r.centreDz * r.centreDz);
  return [1 / len, r.centreDz / len];
}

function carAt(x: number, z: number, hx: number, hz: number, speed = 0): Car {
  return {
    id: 1, x, y: groundOf(walk).heightAt(x, z), z, hx, hz, speed, slip: 0, steer: 0, yaw: 0, gear: 1, rpm: 650, shift: 0,
    controls: { ...none }, lights: false, owed: 0, seats: [0, 0, 0, 0],
  };
}

/** The steering that turns a car toward a point: positive is to the right, whose vector is (hz, -hx). */
function steerTo(car: Car, tx: number, tz: number): number {
  const dx = tx - car.x;
  const dz = tz - car.z;
  const len = Math.hypot(dx, dz);
  return Math.max(-1, Math.min(1, (3 * (dx * car.hz - dz * car.hx)) / len));
}

/** Drives a car to within `near` m of (tx, tz) with its speed held at `speed`, and answers whether it came there in `ticks`. */
function driveTo(car: Car, tx: number, tz: number, speed: number, near: number, ticks: number): boolean {
  for (let i = 0; i < ticks; i++) {
    if (Math.hypot(car.x - tx, car.z - tz) < near) return true;
    driveCar(world, car, { ...none, throttle: Math.hypot(car.speed, car.slip) < speed ? 1 : 0, turn: steerTo(car, tx, tz) });
  }
  return Math.hypot(car.x - tx, car.z - tz) < near;
}

describe("the surface of a turnout", () => {
  it("is versioned: CAR_SURFACE_RULE 5", () => {
    expect(CAR_SURFACE_TUNABLES.CAR_SURFACE_RULE).toBe(5);
  });

  it("reads gravel on the lot, paved on the bed, open beyond it and in its blend", () => {
    for (const t of LOTS) {
      for (const [a, b] of [[16, 6], [16, 1], [16, 12], [6, 5], [26, 5], [4, 1.5], [30, 1.5]] as const) {
        const [x, z] = at(t, a, b);
        expect(surfaceAt(SEED, x, z), `${t.name} at a ${a}, b ${b}`).toBe(GRAVEL);
      }
      for (const [a, b] of [[16, -1], [16, -4], [5, -2]] as const) {
        const [x, z] = at(t, a, b);
        expect(surfaceAt(SEED, x, z), `${t.name} on the bed at a ${a}, b ${b}`).toBe(PAVED);
      }
      for (const [a, b] of [[16, 14], [16, 20], [-3, 3], [35, 3], [1, 8], [-12, 6]] as const) {
        const [x, z] = at(t, a, b);
        expect(surfaceAt(SEED, x, z), `${t.name} beyond at a ${a}, b ${b}`).toBe(OPEN);
      }
      void ROAD_BED_HALF;
    }
  });
});

describe("the car at a turnout", () => {
  for (const t of LOTS.slice(0, 3)) {
    it(`drives from the road onto the lot of ${t.name} (valley ${t.k}), stops on it and drives back to the road with nothing in the way`, () => {
      const [tx, tz] = tangent(t, t.x0 - 28);
      // On the road's lane next to the lot: 3 m from the centre line on the lot's side, heading along the road.
      const [x0, z0] = at(t, -28, -ROAD_BED_HALF + 2.5);
      const car = carAt(x0, z0, tx, tz, 6);
      expect(surfaceAt(SEED, car.x, car.z)).toBe(PAVED);
      // To the lot's near end, then in; the things stand at the back and at the downstream taper, off the path.
      const [wx, wz] = at(t, 6, 0.8);
      expect(driveTo(car, wx, wz, 6, 2.5, 900), "came to the lot's mouth").toBe(true);
      const [lx, lz] = at(t, 17, 5);
      expect(driveTo(car, lx, lz, 5, 2, 900), "came to the lot's middle").toBe(true);
      for (let i = 0; i < 600 && car.speed > 0.05; i++) driveCar(world, car, { ...none, throttle: -1, turn: steerTo(car, lx, lz) });
      expect(Math.abs(car.speed), "stopped").toBeLessThan(0.1);
      expect(surfaceAt(SEED, car.x, car.z)).toBe(GRAVEL);
      // Back to the road: forward out of the lot's far end, onto the lane.
      const [ex, ez] = at(t, 44, -ROAD_BED_HALF + 2.5);
      const [mx, mz] = at(t, 30, 1);
      expect(driveTo(car, mx, mz, 5, 2, 900), "came to the lot's far end").toBe(true);
      expect(driveTo(car, ex, ez, 5, 2.5, 900), "came back to the road").toBe(true);
      expect(surfaceAt(SEED, car.x, car.z)).toBe(PAVED);
      // Nothing held it: it was never slowed to a stop on the way (the speed it held was reached).
      expect(Math.hypot(car.speed, car.slip)).toBeGreaterThan(2);
    }, 120_000);
  }
});

describe("what the car knocks", () => {
  it("slows for the bench, the bin and the sign post in the tick its body comes to touch each, and `touching` names it", () => {
    for (const t of LOTS) {
      for (const n of [ITEM_BENCH, ITEM_BIN, ITEM_SIGN]) {
        const o = n * ITEM_STRIDE;
        const ix = t.items[o + 2] as number;
        const iz = t.items[o + 3] as number;
        // Driven at it along its heading's opposite (from the road's side out: the item faces the road).
        const hx = -(t.items[o + 4] as number);
        const hz = -(t.items[o + 5] as number);
        const car = carAt(ix - hx * 6, iz - hz * 6, hx, hz, 5);
        let hit = 0;
        let named = "";
        let slowed = false;
        for (let i = 0; i < 48 && hit === 0; i++) {
          const px = car.x;
          const pz = car.z;
          car.x += hx * 0.25;
          car.z += hz * 0.25;
          car.speed = Math.max(car.speed, 4);
          const was = car.speed;
          hit += turnoutKnock(SEED, car, px, pz, car.hx, car.hz);
          turnoutTouching(SEED, car.x, car.z, car.hx, car.hz, (k) => {
            named = `${k.kind}:${k.id}`;
          });
          if (hit > 0) slowed = car.speed < was;
        }
        expect(hit, `a hit at item ${n} of ${t.name}`).toBeGreaterThan(0);
        expect(slowed).toBe(true);
        expect(named).toContain(String(t.items[o]));
        expect(named.split(":")[0]).toBe(["bench", "trash can", "sign post"][n]);
      }
    }
  });

  it("is met through the town's own seam: `knockCar` and `touching` read the turnouts for a grid that names its seed", () => {
    const t = LOTS[0] as Turnout;
    const grid = knockablesFor(SEED);
    expect(grid.seed).toBe(SEED);
    const o = ITEM_BENCH * ITEM_STRIDE;
    const hx = -(t.items[o + 4] as number);
    const hz = -(t.items[o + 5] as number);
    const ix = t.items[o + 2] as number;
    const iz = t.items[o + 3] as number;
    const car = carAt(ix - hx * 0.3, iz - hz * 0.3, hx, hz, 5);
    const hits = knockCar(SEED, car, ix - hx * 3, iz - hz * 3, hx, hz, grid);
    expect(hits).toBeGreaterThan(0);
    expect(car.speed).toBeLessThan(5);
    const seen: string[] = [];
    touching(grid, ix, iz, hx, hz, (k) => void seen.push(k.kind));
    expect(seen).toContain("bench");
  });

  it("knocks nothing far from a turnout, and nothing at rest", () => {
    const t = LOTS[0] as Turnout;
    const [x, z] = at(t, 16, -4);
    const car = carAt(x, z, 1, 0, 5);
    expect(turnoutKnock(SEED, car, x - 1, z, 1, 0)).toBe(0);
    const o = ITEM_BENCH * ITEM_STRIDE;
    const rest = carAt(t.items[o + 2] as number, t.items[o + 3] as number, 1, 0, 0.1);
    expect(turnoutKnock(SEED, rest, rest.x - 1, rest.z, 1, 0)).toBe(0);
  });
});
