/**
 * The car and the walker at a village on the coast highway (`sim/villages/things.ts`, `ground.ts`): a wheel reads gravel on the lane and paved on the bed; a car turns in from the highway onto the lane at three places and back, is stopped by
 * every building, drives the highway past the village at top speed with nothing in the way; the end signs and lamps are knocked by their ids through the town's own seam; a walker cannot enter a building and walks the lane end to end.
 */
import "../../src/terrain.js";
import { PLAYER_HALF } from "@csarkosh/engine/sim/constants";
import type { InputCommand } from "@csarkosh/engine/sim/core";
import { addPlayer, tickPlayers } from "@csarkosh/engine/sim/tick";
import { describe, expect, it } from "vitest";
import { WALK_RULES, type Walker, type WalkWorld } from "../../src/sim.js";
import { driveCar } from "../../src/sim/car/body.js";
import { knockCar, touching } from "../../src/sim/car/knock.js";
import { surfaceAt } from "../../src/sim/car/surface.js";
import { FULL_SPEED } from "../../src/sim/car/tuning.js";
import type { Car, CarControls } from "../../src/sim/car/types.js";
import { GRAVEL, PAVED } from "../../src/sim/car/types.js";
import { knockablesFor } from "../../src/sim/town/knockables.js";
import { B_HU, B_HV, B_NX, B_NZ, B_UX, B_UZ, B_X, B_Z, BUILDING_STRIDE, ITEM_STRIDE, PARK_STRIDE, highwayCentreAt, type Village } from "../../src/sim/villages/record.js";
import { villageKnock, villageTouching } from "../../src/sim/villages/things.js";
import { groundOf, worldFor } from "../townWorld/world.js";
import { fixtures } from "./highwayCensus.js";
import { pointGap, type Rect } from "./geom.js";

const none: CarControls = { throttle: 0, turn: 0, handbrake: false, boost: false, horn: false };
const FIX = fixtures();

const rectOf = (v: Village, i: number): Rect => {
  const o = i * BUILDING_STRIDE;
  return { cx: v.buildings[o + B_X] as number, cz: v.buildings[o + B_Z] as number, ux: v.buildings[o + B_UX] as number, uz: v.buildings[o + B_UZ] as number, hu: v.buildings[o + B_HU] as number, hv: v.buildings[o + B_HV] as number };
};

function carAt(w: WalkWorld, x: number, z: number, hx: number, hz: number, speed = 0): Car {
  const len = Math.hypot(hx, hz);
  return {
    id: 1, x, y: groundOf(w).heightAt(x, z), z, hx: hx / len, hz: hz / len, speed, slip: 0, steer: 0, yaw: 0, gear: 1, rpm: 650, shift: 0,
    controls: { ...none }, lights: false, owed: 0, seats: [0, 0, 0, 0],
  };
}

function steerTo(car: Car, tx: number, tz: number): number {
  const dx = tx - car.x;
  const dz = tz - car.z;
  const len = Math.hypot(dx, dz);
  return Math.max(-1, Math.min(1, (3 * (dx * car.hz - dz * car.hx)) / len));
}

function driveTo(w: WalkWorld, car: Car, tx: number, tz: number, speed: number, near: number, ticks: number, each?: () => void): boolean {
  for (let i = 0; i < ticks; i++) {
    if (Math.hypot(car.x - tx, car.z - tz) < near) return true;
    driveCar(w, car, { ...none, throttle: Math.hypot(car.speed, car.slip) < speed ? 1 : 0, turn: steerTo(car, tx, tz) });
    each?.();
  }
  return Math.hypot(car.x - tx, car.z - tz) < near;
}

describe("the surface at a highway village", () => {
  it("reads gravel on each lane strip, paved on the bed, and not gravel between the bed and the lane or past the lane's end", () => {
    for (const { seed, v } of FIX) {
      for (let p = 0; p < v.parkingCount; p++) {
        const o = p * PARK_STRIDE;
        const cx = v.parking[o + 1] as number;
        const cz = v.parking[o + 2] as number;
        expect(surfaceAt(seed, cx, cz), `${v.name} strip ${p}`).toBe(GRAVEL);
      }
      for (let z = v.zA + 3; z <= v.zB - 3; z += 11) {
        const c = highwayCentreAt(v, z);
        expect(surfaceAt(seed, c, z), `${v.name} bed at ${z}`).toBe(PAVED);
        expect(surfaceAt(seed, c + 14, z), `${v.name} lane at ${z}`).toBe(GRAVEL);
        expect(surfaceAt(seed, c + 8, z), "between the bed and the lane").not.toBe(GRAVEL);
      }
      const c = highwayCentreAt(v, v.zB + 10);
      expect(surfaceAt(seed, c + 14, v.zB + 10), "past the lane's end").not.toBe(GRAVEL);
    }
  });
});

describe("a car at a highway village", () => {
  it("turns in from the highway onto the lane at three places and back out, on gravel, never held up", () => {
    for (const { seed, v } of FIX) {
      const w = worldFor(seed);
      for (const f of [0.15, 0.5, 0.85]) {
        const zi = v.zA + f * (v.zB - v.zA);
        const z0 = zi - 90;
        const car = carAt(w, highwayCentreAt(v, z0) + 2.5, z0, highwayCentreAt(v, z0 + 1) - highwayCentreAt(v, z0), 1, 7);
        expect(surfaceAt(seed, car.x, car.z)).toBe(PAVED);
        const leg = (tz: number, u: number, near: number, speed: number): void => {
          expect(driveTo(w, car, highwayCentreAt(v, tz) + u, tz, speed, near, 900), `${v.name} ${f}: to z ${tz.toFixed(0)}, u ${u}`).toBe(true);
        };
        leg(zi - 35, 3, 4, 9);
        leg(zi - 8, 11.5, 3, 7);
        leg(zi + 6, 14, 3, 5);
        expect(surfaceAt(seed, car.x, car.z), `${v.name} ${f} on the lane`).toBe(GRAVEL);
        leg(zi + 34, 12, 3, 6);
        leg(zi + 55, 3, 4, 8);
        leg(zi + 80, 2.5, 4, 9);
        expect(surfaceAt(seed, car.x, car.z), "back on the bed").toBe(PAVED);
      }
    }
  }, 240_000);

  it("is stopped by every building: sent at the middle of one from the lane it comes to the wall and stops outside it", () => {
    for (const { seed, v } of FIX) {
      const w = worldFor(seed);
      for (const i of [0, Math.floor(v.buildingCount / 2), v.buildingCount - 1]) {
        const r = rectOf(v, i);
        const o = i * BUILDING_STRIDE;
        const nx = v.buildings[o + B_NX] as number;
        const nz = v.buildings[o + B_NZ] as number;
        const car = carAt(w, r.cx + nx * (r.hv + 12), r.cz + nz * (r.hv + 12), -nx, -nz, 4);
        for (let t = 0; t < 360; t++) {
          driveCar(w, car, { ...none, throttle: 1 });
          expect(pointGap(r, car.x, car.z), `${v.name} building ${i} tick ${t}`).toBeGreaterThan(0);
        }
        expect(pointGap(r, car.x, car.z), "held outside by the car's body").toBeGreaterThan(0.5);
        expect(Math.abs(car.speed), "stopped").toBeLessThan(1.5);
      }
    }
  }, 120_000);

  it("drives the highway past the village at top speed both ways with nothing in the way", () => {
    for (const { seed, v } of FIX) {
      const w = worldFor(seed);
      for (const dir of [1, -1]) {
        const zs = dir === 1 ? v.zA - 160 : v.zB + 160;
        const car = carAt(w, highwayCentreAt(v, zs) + (dir === 1 ? 2.5 : -2.5), zs, highwayCentreAt(v, zs + dir) - highwayCentreAt(v, zs), dir, 26);
        let slowest = Infinity;
        let fastest = 0;
        const end = dir === 1 ? v.zB + 160 : v.zA - 160;
        for (let z = zs + dir * 30; dir * (end - z) > 0; z += dir * 30) {
          expect(driveTo(w, car, highwayCentreAt(v, z) + (dir === 1 ? 2.5 : -2.5), z, FULL_SPEED, 6, 400, () => {
            const sp = Math.hypot(car.speed, car.slip);
            if (dir * (car.z - zs) > 60 && dir * (end - car.z) > 60) slowest = Math.min(slowest, sp);
            fastest = Math.max(fastest, sp);
          }), `${v.name} dir ${dir} to ${z.toFixed(0)}`).toBe(true);
        }
        expect(fastest, `${v.name} dir ${dir} top speed`).toBeGreaterThan(0.9 * FULL_SPEED);
        expect(slowest, "never held up in the village's stretch").toBeGreaterThan(0.7 * FULL_SPEED);
      }
    }
  }, 240_000);
});

describe("what the car knocks at a highway village", () => {
  it("slows for each end sign and lamp in the tick its body comes to touch it, and `touching` names its id, through the town's own seam", () => {
    for (const { seed, v } of FIX) {
      const w = worldFor(seed);
      const grid = knockablesFor(seed);
      for (let n = 0; n < v.itemCount; n++) {
        const o = n * ITEM_STRIDE;
        const ix = v.items[o + 2] as number;
        const iz = v.items[o + 3] as number;
        const hx = v.items[o + 6] as number;
        const hz = v.items[o + 7] as number;
        const dir = n === 0 ? 1 : n === 1 ? -1 : 1;
        const car = carAt(w, ix - hx * dir * 6, iz - hz * dir * 6, hx * dir, hz * dir, 5);
        let hits = 0;
        let slowed = false;
        let seen = -1;
        for (let i = 0; i < 48 && hits === 0; i++) {
          const px = car.x;
          const pz = car.z;
          car.x += car.hx * 0.25;
          car.z += car.hz * 0.25;
          car.speed = Math.max(car.speed, 4);
          const was = car.speed;
          hits += villageKnock(seed, car, px, pz, car.hx, car.hz);
          villageTouching(seed, car.x, car.z, car.hx, car.hz, (k) => {
            seen = k.id;
            expect(k.kind).toBe("sign post");
          });
          if (hits > 0) slowed = car.speed < was;
        }
        expect(hits, `${v.name} item ${n}`).toBeGreaterThan(0);
        expect(slowed).toBe(true);
        expect(seen).toBe(v.items[o]);
        const ids: number[] = [];
        touching(grid, ix, iz, car.hx, car.hz, (k) => void ids.push(k.id));
        expect(ids).toContain(v.items[o] as number);
        const car2 = carAt(w, ix - car.hx * 0.3, iz - car.hz * 0.3, car.hx, car.hz, 5);
        expect(knockCar(seed, car2, ix - car.hx * 3, iz - car.hz * 3, car.hx, car.hz, grid)).toBeGreaterThan(0);
      }
    }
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

describe("a walker at a highway village", () => {
  it("cannot enter a building from any of its four sides, and walks the lane end to end", () => {
    for (const { seed, v } of FIX.slice(0, 2)) {
      const w = worldFor(seed);
      for (const i of [0, Math.floor(v.buildingCount / 2)]) {
        const r = rectOf(v, i);
        const o = i * BUILDING_STRIDE;
        const nx = v.buildings[o + B_NX] as number;
        const nz = v.buildings[o + B_NZ] as number;
        const cases: [string, number, number][] = [
          ["front", nx * (r.hv + 5), nz * (r.hv + 5)],
          ["back", -nx * (r.hv + 3), -nz * (r.hv + 3)],
          ["left", -r.ux * (r.hu + 1.8), -r.uz * (r.hu + 1.8)],
          ["right", r.ux * (r.hu + 1.8), r.uz * (r.hu + 1.8)],
        ];
        for (const [name, dx, dz] of cases) {
          const p = stand(w, r.cx + dx, r.cz + dz);
          let nearest = Infinity;
          walkTo(w, p, r.cx, r.cz, 400, () => {
            expect(pointGap(r, p.pos.x, p.pos.z), `${v.name} building ${i} ${name}`).toBeGreaterThan(0.2);
            nearest = Math.min(nearest, pointGap(r, p.pos.x, p.pos.z));
          });
          expect(nearest, `${v.name} building ${i} ${name} came to the wall`).toBeLessThan(0.8);
        }
      }
      // The lane, end to end.
      const p = stand(w, highwayCentreAt(v, v.zA + 1) + 14, v.zA + 1);
      for (let z = v.zA + 20; z < v.zB; z += 20) {
        expect(walkTo(w, p, highwayCentreAt(v, z) + 14, z, 500), `${v.name} lane to ${z.toFixed(0)}`).toBe(true);
      }
      expect(walkTo(w, p, highwayCentreAt(v, v.zB - 1) + 14, v.zB - 1, 800)).toBe(true);
    }
  }, 240_000);
});
