/**
 * What the screen does with a turnout's bench, bin and sign when a car runs through one (the path the pull-offs' things take, `game/town/knocked.ts`): the car's pose at the frame, `stepKnocked` against the screen's own list of knockables
 * (`knockedDrawn.ts`, which names the seed so the turnouts are asked), the uniforms the vertex stage is handed (`knockMoves`), and the vertices the geometry tags to fall (`turnoutThings` under `withKnock`).
 *
 * - The vertex stage finds the thing a tagged vertex belongs to by the box it stands in (`KNOCK_VERTEX` in `townMaterial.ts`): no id is read by it, no id is a vertex attribute or a uniform (`KnockMove` has none), so an id of 2^30 and more is no
 *   different from the pull-offs' (2^25): the float32 spacing at 2^30 (128) cannot make the drawn id differ from the knocked one, since neither is drawn. The test holds it by the vertices: every vertex of a turnout's things that stands in
 *   the turned box of its item is of that item, and in no other item's box.
 * - A thing lies for `FALL_SECONDS + DOWN_SECONDS` (12.42 s) and stands again over `RISE_SECONDS` (0.9 s): a still taken more than 13.3 s after a hit shows it standing. (The first check of the turnouts' bench was taken 30 to 50 s after the hit.)
 */
import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { driveCar, type CarWorld } from "../../src/sim/car/body.js";
import { drawnKnockablesFor } from "../../src/game/town/knockedDrawn.js";
import { DOWN_SECONDS, FALL_SECONDS, RISE_SECONDS, fallenBy, knockMoves, newKnocked, stepKnocked } from "../../src/game/town/knocked.js";
import { MeshBuilder } from "../../src/game/town/meshBuilder.js";
import { turnoutThings } from "../../src/game/town/turnoutGeometry.js";
import { ITEM_STRIDE, LOT_ITEMS, turnoutPlaneAt, type Turnout } from "../../src/sim/valleyStops/record.js";
import { groundOf, worldFor } from "../townWorld/world.js";
import { SEEDS, turnoutsOf } from "./worlds.js";

const SEED = SEEDS[0] as number;
const walk = worldFor(SEED);
const world: CarWorld = walk;
const LOTS: Turnout[] = (() => {
  const all = turnoutsOf(SEED);
  return [...all.filter((t) => t.k === 1).slice(0, 2), ...all.filter((t) => t.k === -1).slice(0, 2)];
})();

type Pose = { x: number; z: number; hx: number; hz: number; speed: number; slip: number };

/** A car driven (the simulation's own `driveCar`) at the item from 12 m on the road's side along the item's heading's opposite, its poses as the screen reads them. */
function runThrough(t: Turnout, n: number, each: (pose: Pose) => void): void {
  const o = n * ITEM_STRIDE;
  const hx = -(t.items[o + 4] as number);
  const hz = -(t.items[o + 5] as number);
  const sx = (t.items[o + 2] as number) - hx * 12;
  const sz = (t.items[o + 3] as number) - hz * 12;
  const car = {
    id: 1, x: sx, y: groundOf(walk).heightAt(sx, sz), z: sz, hx, hz, speed: 4, slip: 0, steer: 0, yaw: 0, gear: 1, rpm: 650, shift: 0,
    controls: { throttle: 0.4, turn: 0, handbrake: false, boost: false, horn: false }, lights: false, owed: 0, seats: [0, 0, 0, 0] as [number, number, number, number],
  };
  for (let i = 0; i < 300; i++) {
    driveCar(world, car, car.controls);
    each({ x: car.x, z: car.z, hx: car.hx, hz: car.hz, speed: car.speed, slip: car.slip });
  }
}

describe("a car through a turnout's bench, bin and sign, as the screen lays them down", () => {
  it("lays down the thing it runs through, with its id, in a box that holds every vertex drawn for it and no other item's", () => {
    const grid = drawnKnockablesFor(SEED);
    for (const t of LOTS) {
      const m = new MeshBuilder();
      turnoutThings(m, t, 0);
      const a = m.take();
      for (let n = 0; n < LOT_ITEMS; n++) {
        const set = newKnocked();
        runThrough(t, n, (pose) => void stepKnocked(set, grid, [pose], 1 / 60, () => turnoutPlaneAt(t, pose.x)));
        const id = t.items[n * ITEM_STRIDE] as number;
        const at = set.list.findIndex((d) => d.id === id);
        expect(at, `${t.name}: item ${n} (id ${id}) lies down after a car runs through it`).toBeGreaterThanOrEqual(0);
        // What the vertex stage is handed for it.
        const mv = knockMoves(set, [])[at] as NonNullable<ReturnType<typeof knockMoves>[number]>;
        // Every vertex that stands in this item's turned box is of this item: the stage turns a vertex with the first moved box it stands in, so no other item's box may hold it.
        let mine = 0;
        for (let i = 0; i < a.positions.length / 3; i++) {
          const kx = (a.positions[3 * i] as number) - mv.x;
          const kz = (a.positions[3 * i + 2] as number) - mv.z;
          if (!(Math.abs(kx * mv.ux + kz * mv.uz) < mv.hu && Math.abs(kx * mv.uz - kz * mv.ux) < mv.hv)) continue;
          mine++;
          for (let other = 0; other < LOT_ITEMS; other++) {
            if (other === n) continue;
            const ox = (a.positions[3 * i] as number) - (t.items[other * ITEM_STRIDE + 2] as number);
            const oz = (a.positions[3 * i + 2] as number) - (t.items[other * ITEM_STRIDE + 3] as number);
            // The other item's own turned box: its axis, its half extents and the town's margin of 15 cm (a round thing is turned in a 0.5 m square).
            const round = other === 1;
            const oux = round ? 1 : (t.items[other * ITEM_STRIDE + 6] as number);
            const ouz = round ? 0 : (t.items[other * ITEM_STRIDE + 7] as number);
            const ohu = round ? 0.26 : (t.items[other * ITEM_STRIDE + 8] as number) + 0.15;
            const ohv = round ? 0.26 : (t.items[other * ITEM_STRIDE + 9] as number) + 0.15;
            expect(Math.abs(ox * oux + oz * ouz) < ohu && Math.abs(ox * ouz - oz * oux) < ohv, `${t.name}: vertex ${i} of item ${n} is in item ${other}'s box`).toBe(false);
          }
        }
        expect(mine, `${t.name}: item ${n} has vertices in its box`).toBeGreaterThan(8);
        expect(Number.isFinite(mv.y)).toBe(true);
      }
    }
  });

  it("holds it down for 12.4 s, then stands it up over 0.9 s: a still after 13.3 s shows it standing", () => {
    const grid = drawnKnockablesFor(SEED);
    const t = LOTS[0] as Turnout;
    for (let n = 0; n < LOT_ITEMS; n++) {
      const set = newKnocked();
      const id = t.items[n * ITEM_STRIDE] as number;
      runThrough(t, n, (pose) => void stepKnocked(set, grid, [pose], 1 / 60, () => turnoutPlaneAt(t, pose.x)));
      const down = set.list.find((d) => d.id === id);
      expect(down).toBeDefined();
      const run = (seconds: number): void => {
        for (let s = 0; s < Math.round(seconds * 60); s++) stepKnocked(set, grid, [], 1 / 60, () => 0);
      };
      // The car has gone on; a thing is fallen by 0.6 s after its fall, still lying at 12 s, up and forgotten by 13.4 s.
      run(Math.max(0, FALL_SECONDS + 0.6 - (down as NonNullable<typeof down>).age));
      expect(fallenBy(set.list.find((q) => q.id === id) as NonNullable<typeof down>), `item ${n} fallen`).toBeGreaterThan(1.4);
      run(DOWN_SECONDS - 2);
      expect(set.list.some((q) => q.id === id), `item ${n} still lying`).toBe(true);
      run(2 + RISE_SECONDS + 0.5);
      expect(set.list.some((q) => q.id === id), `item ${n} standing again`).toBe(false);
    }
  });
});
