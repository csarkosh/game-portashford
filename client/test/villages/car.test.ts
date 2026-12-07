/**
 * The car and the walker in a village (`sim/villages/things.ts`, `limit.ts`): a wheel reads gravel on a strip, paved on the bed and open ground behind; a car is stopped by every building and drives the main street end to end with
 * nothing in the way; its limit is 12 m/s in the village and the road's own 300 m outside; the end signs and lamps are knocked by their ids through the town's own seam; a walker (the engine's movement, the game's rules) cannot
 * enter a building from any side, walks a lap round one and crosses the street.
 */
import "../../src/terrain.js";
import { PLAYER_HALF } from "@csarkosh/engine/sim/constants";
import type { InputCommand } from "@csarkosh/engine/sim/core";
import { addPlayer, tickPlayers } from "@csarkosh/engine/sim/tick";
import { ROAD_BED_HALF } from "@csarkosh/engine/sim/road";
import { describe, expect, it } from "vitest";
import { WALK_RULES, type Walker, type WalkWorld } from "../../src/sim.js";
import { driveCar, type CarWorld } from "../../src/sim/car/body.js";
import { FULL_SPEED } from "../../src/sim/car/tuning.js";
import { knockCar, touching } from "../../src/sim/car/knock.js";
import { surfaceAt } from "../../src/sim/car/surface.js";
import type { Car, CarControls } from "../../src/sim/car/types.js";
import { GRAVEL, OPEN, PAVED } from "../../src/sim/car/types.js";
import { knockablesFor } from "../../src/sim/town/knockables.js";
import { villageLimitAt } from "../../src/sim/villages/limit.js";
import { B_HU, B_HV, B_NX, B_NZ, B_UX, B_UZ, B_X, B_Z, BUILDING_STRIDE, ITEM_STRIDE, villageCentreAt, villageZ, type Village } from "../../src/sim/villages/record.js";
import { villageKnock, villageTouching } from "../../src/sim/villages/things.js";
import { groundOf, worldFor } from "../townWorld/world.js";
import { pointGap, type Rect } from "./geom.js";
import { SEEDS, villagesOf } from "./census.js";

const SEED = SEEDS[0] as number;
const none: CarControls = { throttle: 0, turn: 0, handbrake: false, boost: false, horn: false };
const walk = worldFor(SEED);
const world: CarWorld = walk;
const VILLAGES = villagesOf(SEED);

const rectOf = (v: Village, i: number): Rect => {
  const o = i * BUILDING_STRIDE;
  return { cx: v.buildings[o + B_X] as number, cz: v.buildings[o + B_Z] as number, ux: v.buildings[o + B_UX] as number, uz: v.buildings[o + B_UZ] as number, hu: v.buildings[o + B_HU] as number, hv: v.buildings[o + B_HV] as number };
};

function carAt(x: number, z: number, hx: number, hz: number, speed = 0): Car {
  return {
    id: 1, x, y: groundOf(walk).heightAt(x, z), z, hx, hz, speed, slip: 0, steer: 0, yaw: 0, gear: 1, rpm: 650, shift: 0,
    controls: { ...none }, lights: false, owed: 0, seats: [0, 0, 0, 0],
  };
}

function steerTo(car: Car, tx: number, tz: number): number {
  const dx = tx - car.x;
  const dz = tz - car.z;
  const len = Math.hypot(dx, dz);
  return Math.max(-1, Math.min(1, (3 * (dx * car.hz - dz * car.hx)) / len));
}

function driveTo(car: Car, tx: number, tz: number, speed: number, near: number, ticks: number): boolean {
  for (let i = 0; i < ticks; i++) {
    if (Math.hypot(car.x - tx, car.z - tz) < near) return true;
    driveCar(world, car, { ...none, throttle: Math.hypot(car.speed, car.slip) < speed ? 1 : 0, turn: steerTo(car, tx, tz) });
  }
  return Math.hypot(car.x - tx, car.z - tz) < near;
}

describe("the surface in a village", () => {
  it("reads gravel on each strip, paved on the bed, and open ground behind a building", () => {
    for (const v of VILLAGES) {
      for (let p = 0; p < v.parkingCount; p++) {
        const o = p * 15;
        const cx = v.parking[o + 1] as number;
        const cz = v.parking[o + 2] as number;
        expect(surfaceAt(SEED, cx, cz), `${v.name} strip ${p}`).toBe(GRAVEL);
        const ux = v.parking[o + 3] as number;
        const uz = v.parking[o + 4] as number;
        const hu = v.parking[o + 5] as number;
        expect(surfaceAt(SEED, cx + 0.9 * hu * ux, cz + 0.9 * hu * uz)).toBe(GRAVEL);
        expect(surfaceAt(SEED, cx + (hu + 3) * ux, cz + (hu + 3) * uz), "beyond the strip's end").not.toBe(GRAVEL);
      }
      const x = v.cx + 3;
      expect(surfaceAt(SEED, x, villageCentreAt(v, x))).toBe(PAVED);
      const b = rectOf(v, 0);
      const n = [v.buildings[B_NX] as number, v.buildings[B_NZ] as number];
      expect(surfaceAt(SEED, b.cx - (n[0] as number) * (b.hv + 14), b.cz - (n[1] as number) * (b.hv + 14))).toBe(OPEN);
    }
  });
});

describe("the car in a village", () => {
  it("is stopped by a building: driven at the front of each of four buildings from the road, it never gets inside and ends held outside", () => {
    for (const v of VILLAGES.slice(0, 2)) {
      for (const i of [0, 3, 6, 9]) {
        const b = rectOf(v, i);
        const o = i * BUILDING_STRIDE;
        const nx = v.buildings[o + B_NX] as number;
        const nz = v.buildings[o + B_NZ] as number;
        // From the bed's middle (building's front 6 to 10 m from its edge: about 14 m out of the bed's middle), heading straight at the building's middle.
        const sx = b.cx + nx * (b.hv + 15);
        const sz = b.cz + nz * (b.hv + 15);
        const car = carAt(sx, sz, -nx, -nz, 0);
        for (let t = 0; t < 360; t++) {
          driveCar(world, car, { ...none, throttle: 1 });
          expect(pointGap(b, car.x, car.z), `${v.name} building ${i} tick ${t}`).toBeGreaterThan(0);
        }
        expect(pointGap(b, car.x, car.z), "held outside the wall by the car's body").toBeGreaterThan(0.5);
        expect(Math.hypot(car.x - b.cx, car.z - b.cz), "it came to the building").toBeLessThan(b.hu + b.hv + 6);
        expect(Math.abs(car.speed), "stopped").toBeLessThan(1.5);
      }
    }
  }, 120_000);

  it("drives the main street end to end, both ways, with nothing in the way", () => {
    for (const v of VILLAGES.slice(0, 2)) {
      for (const dir of [1, -1]) {
        const a0 = -dir * 195;
        const x0 = v.cx + a0;
        const lane = (x: number): number => villageCentreAt(v, x) + (dir === 1 ? -1 : 1) * (2.5 / (1 / (villageZ(v, x, 1, 0) - villageCentreAt(v, x) > 0 ? 1 : 1)));
        void lane;
        const laneZ = (x: number): number => villageZ(v, x, dir === 1 ? -1 : 1, 0) + (dir === 1 ? 1 : -1) * 3.0;
        const car = carAt(x0, laneZ(x0), dir, 0, 7);
        expect(surfaceAt(SEED, car.x, car.z)).toBe(PAVED);
        let slow = 0;
        for (let a = a0 + dir * 25; Math.abs(a) <= 200; a += dir * 25) {
          const x = v.cx + a;
          expect(driveTo(car, x, laneZ(x), 9, 4, 600), `${v.name} dir ${dir} to a = ${a}`).toBe(true);
          if (Math.hypot(car.speed, car.slip) < 2) slow++;
        }
        expect(slow, "never held up").toBe(0);
        expect(Math.abs(car.x - v.cx)).toBeGreaterThan(170);
      }
    }
  }, 240_000);

  it("is limited to 12 m/s in the village, easing to the road's own limit over 80 m each end, and has the road's own 300 m outside", () => {
    for (const v of VILLAGES) {
      const z = (x: number): number => villageCentreAt(v, x);
      expect(villageLimitAt(SEED, v.cx, z(v.cx), FULL_SPEED)).toBe(12);
      expect(villageLimitAt(SEED, v.cx + 179, z(v.cx + 179), FULL_SPEED)).toBe(12);
      expect(villageLimitAt(SEED, v.cx - 179, z(v.cx - 179), FULL_SPEED)).toBe(12);
      const mid = villageLimitAt(SEED, v.cx + 220, z(v.cx + 220), FULL_SPEED);
      expect(mid).toBeGreaterThan(12);
      expect(mid).toBeLessThan(FULL_SPEED);
      expect(mid).toBeCloseTo(12 + (FULL_SPEED - 12) * 0.5, 9);
      expect(villageLimitAt(SEED, v.cx + 300, z(v.cx + 300), FULL_SPEED)).toBe(FULL_SPEED);
      expect(villageLimitAt(SEED, v.cx - 300, z(v.cx - 300), FULL_SPEED)).toBe(FULL_SPEED);
      expect(villageLimitAt(SEED, v.cx, z(v.cx) + 80, FULL_SPEED), "away from the road").toBe(FULL_SPEED);
      // Never above what the road's own is, whatever that is.
      expect(villageLimitAt(SEED, v.cx, z(v.cx), 8)).toBe(8);
      // Monotone along the ease.
      let last = 12;
      for (let d = 180; d <= 260; d += 4) {
        const l = villageLimitAt(SEED, v.cx + d, z(v.cx + d), FULL_SPEED);
        expect(l).toBeGreaterThanOrEqual(last);
        last = l;
      }
    }
    expect(villageLimitAt(SEED, 5, 0, FULL_SPEED)).toBe(FULL_SPEED);
  });
});

describe("what the car knocks in a village", () => {
  it("slows for each end sign and lamp in the tick its body comes to touch it, and `touching` names its id, through the town's own seam", () => {
    const grid = knockablesFor(SEED);
    for (const v of VILLAGES) {
      for (let n = 0; n < v.itemCount; n++) {
        const o = n * ITEM_STRIDE;
        const ix = v.items[o + 2] as number;
        const iz = v.items[o + 3] as number;
        const hx = n < 2 ? -(v.items[o + 4] as number) : (v.items[o + 6] as number);
        const hz = n < 2 ? -(v.items[o + 5] as number) : (v.items[o + 7] as number);
        const car = carAt(ix - hx * 6, iz - hz * 6, hx, hz, 5);
        let hits = 0;
        let slowed = false;
        let seen = -1;
        for (let i = 0; i < 48 && hits === 0; i++) {
          const px = car.x;
          const pz = car.z;
          car.x += hx * 0.25;
          car.z += hz * 0.25;
          car.speed = Math.max(car.speed, 4);
          const was = car.speed;
          hits += villageKnock(SEED, car, px, pz, car.hx, car.hz);
          villageTouching(SEED, car.x, car.z, car.hx, car.hz, (k) => {
            seen = k.id;
            expect(k.kind).toBe("sign post");
          });
          if (hits > 0) slowed = car.speed < was;
        }
        expect(hits, `${v.name} item ${n}`).toBeGreaterThan(0);
        expect(slowed).toBe(true);
        expect(seen).toBe(v.items[o]);
        // The seam: `touching` and `knockCar` of a grid that names its seed.
        const ids: number[] = [];
        touching(grid, ix, iz, hx, hz, (k) => void ids.push(k.id));
        expect(ids).toContain(v.items[o] as number);
        const car2 = carAt(ix - hx * 0.3, iz - hz * 0.3, hx, hz, 5);
        expect(knockCar(SEED, car2, ix - hx * 3, iz - hz * 3, hx, hz, grid)).toBeGreaterThan(0);
      }
    }
  });

  it("knocks nothing at rest or away from the items, and the junction sign is not among them", () => {
    const v = VILLAGES[0] as Village;
    const car = carAt(v.cx, villageCentreAt(v, v.cx), 1, 0, 5);
    expect(villageKnock(SEED, car, car.x - 1, car.z, 1, 0)).toBe(0);
    const rest = carAt(v.items[2] as number, v.items[3] as number, 1, 0, 0.1);
    expect(villageKnock(SEED, rest, rest.x - 1, rest.z, 1, 0)).toBe(0);
    const seen: number[] = [];
    villageTouching(SEED, v.junctionX, v.junctionZ, 1, 0, (k) => void seen.push(k.id));
    expect(seen).toEqual([]);
  });
});

let seq = 0;
function stand(w: WalkWorld, x: number, z: number): Walker {
  w.state.players.clear();
  const p = addPlayer(w, WALK_RULES);
  p.pos = { x, y: groundOf(w).heightAt(x, z) + PLAYER_HALF.y, z };
  p.vel = { x: 0, y: 0, z: 0 };
  p.grounded = true;
  return p;
}

/** Walks at (x, z) for at most `ticks` ticks (stopping within 0.3 m of it), calling `each` after every tick; answers whether it arrived. */
function walkTo(w: WalkWorld, p: Walker, x: number, z: number, ticks: number, each?: () => void): boolean {
  for (let t = 0; t < ticks; t++) {
    const dx = x - p.pos.x;
    const dz = z - p.pos.z;
    if (Math.hypot(dx, dz) < 0.3) return true;
    const cmd: InputCommand = { seq: ++seq, moveX: 0, moveZ: 1, yaw: Math.atan2(dx, dz), pitch: 0, buttons: 0 };
    tickPlayers(w, new Map([[p.id, cmd]]), WALK_RULES);
    each?.();
  }
  return Math.hypot(x - p.pos.x, z - p.pos.z) < 0.3;
}

describe("a walker in a village", () => {
  const w = worldFor(SEED);
  const never = (r: Rect, p: Walker, what: string): void => {
    expect(pointGap(r, p.pos.x, p.pos.z), what).toBeGreaterThan(0.2);
  };

  it("cannot enter a building from any of its four sides: sent at the middle from outside, it stops outside the wall", () => {
    for (const v of VILLAGES.slice(0, 2)) {
      for (const i of [0, 4, 8]) {
        const r = rectOf(v, i);
        const o = i * BUILDING_STRIDE;
        const nx = v.buildings[o + B_NX] as number;
        const nz = v.buildings[o + B_NZ] as number;
        const cases: [string, number, number, number][] = [
          ["front", nx * (r.hv + 5), nz * (r.hv + 5), 0],
          ["back", -nx * (r.hv + 5), -nz * (r.hv + 5), 0],
          ["left", -r.ux * (r.hu + 1.8), -r.uz * (r.hu + 1.8), 0],
          ["right", r.ux * (r.hu + 1.8), r.uz * (r.hu + 1.8), 0],
        ];
        for (const [name, dx, dz] of cases) {
          const p = stand(w, r.cx + dx, r.cz + dz);
          let nearest = Infinity;
          walkTo(w, p, r.cx, r.cz, 400, () => {
            never(r, p, `${v.name} building ${i} ${name}`);
            nearest = Math.min(nearest, pointGap(r, p.pos.x, p.pos.z));
          });
          expect(nearest, `${v.name} building ${i} ${name} came to the wall`).toBeLessThan(0.8);
        }
      }
    }
  }, 240_000);

  it("walks a lap round a building, between it and its neighbours, and crosses the street", () => {
    const v = VILLAGES[0] as Village;
    const i = 4;
    const r = rectOf(v, i);
    const o = i * BUILDING_STRIDE;
    const nx = v.buildings[o + B_NX] as number;
    const nz = v.buildings[o + B_NZ] as number;
    const off = 1.9;
    // The four corners of a rectangle 1.9 m outside the footprint, round and back to the first.
    const hu = r.hu + off;
    const hv = r.hv + off;
    const corner = (su: number, sv: number): [number, number] => [r.cx + su * hu * r.ux + sv * hv * r.uz, r.cz + su * hu * r.uz - sv * hv * r.ux];
    const route = [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1), corner(-1, -1)];
    const first = route[0] as [number, number];
    const p = stand(w, first[0], first[1]);
    for (const [x, z] of route.slice(1)) {
      expect(walkTo(w, p, x, z, 500, () => never(r, p, "on the lap")), `to ${x.toFixed(1)}, ${z.toFixed(1)}`).toBe(true);
    }
    // Across the street from the front: out of the front, over the bed and 3 m past its far edge.
    const sx = r.cx + nx * (r.hv + 3);
    const sz = r.cz + nz * (r.hv + 3);
    const road = villageCentreAt(v, sx);
    const side = sz > road ? 1 : -1;
    const ex = sx + nx * (r.hv + 3 + 2 * ROAD_BED_HALF + 5) - nx * (r.hv + 3);
    void ex;
    const farX = v.buildings[o + B_X] as number;
    const q = villageZ(v, farX, -side, ROAD_BED_HALF + 3);
    const p2 = stand(w, sx, sz);
    expect(walkTo(w, p2, farX, q, 800), "across the street").toBe(true);
    expect(Math.abs(p2.pos.z - road)).toBeGreaterThan(ROAD_BED_HALF);
  }, 240_000);
});
