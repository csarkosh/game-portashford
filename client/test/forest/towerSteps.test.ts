/**
 * The tower as walked ground and walls (`sim/forest/towerSteps.ts`), walked with the engine's own movement (`tickPlayers` with the game's rules, on a world made as the host makes it), at 6 towers found by scanning the worlds,
 * the steepest ground among them and all four variants: a walker started in the start corner square and steered up the stair reaches the deck at its height and comes down again; the deck and the flights hold (no drop
 * of more than 0.25 m in a tick, from any point, in 16 directions); a walker on the land sent at the tower's centre from 12 m out in 16 directions does not get under it; the cab's door is a wall when shut and a doorway when
 * open or gone; the same `Steps` come back on a second ask; and a cabin's and a camp's steps are unchanged to the bit.
 */
import "../../src/terrain.js";
import { PLAYER_HALF } from "@csarkosh/engine/sim/constants";
import type { InputCommand } from "@csarkosh/engine/sim/core";
import { addPlayer, tickPlayers } from "@csarkosh/engine/sim/tick";
import { describe, expect, it } from "vitest";
import { WALK_RULES, type Walker, type WalkWorld } from "../../src/sim.js";
import { cabinPlan } from "../../src/sim/forest/cabin.js";
import { roomPlan } from "../../src/sim/forest/cabinRoom.js";
import { cabinSteps, forestStepsNear } from "../../src/sim/forest/cabinSteps.js";
import { campPlan } from "../../src/sim/forest/camp.js";
import { campSteps } from "../../src/sim/forest/campSteps.js";
import { DECK_HALF, STAIR_W, TOWER_HEIGHT, type TowerPlan } from "../../src/sim/forest/tower.js";
import { towerSteps } from "../../src/sim/forest/towerSteps.js";
import { elevationSampleAt } from "@csarkosh/engine/sim/terrain";
import { groundOf, worldFor } from "../townWorld/world.js";
import { sixteenTowers, type FoundTower } from "./towers.js";

/** Six towers: the steepest ground (the most the land falls from the base under the footprint) and one of each variant not already in, then more to six. */
function six(): FoundTower[] {
  const all = sixteenTowers().found;
  const fall = (t: FoundTower): number => t.plan.base - Math.min(...t.plan.ground);
  const out: FoundTower[] = [[...all].sort((a, b) => fall(b) - fall(a))[0] as FoundTower];
  for (const v of [0, 1, 2, 3]) if (!out.some((t) => t.plan.variant === v)) out.push(all.find((t) => t.plan.variant === v && !out.includes(t)) as FoundTower);
  for (const t of all) if (out.length < 6 && !out.includes(t)) out.push(t);
  return out;
}
const TOWERS = six();

/** A point `(a, b)` of the tower's frame in the world (a along the front, b along the front's turn). */
const at = (p: TowerPlan, a: number, b: number): { x: number; z: number } => ({ x: p.x + p.fx * a - p.fz * b, z: p.z + p.fz * a + p.fx * b });
const local = (p: TowerPlan, x: number, z: number): { a: number; b: number } => ({ a: (x - p.x) * p.fx + (z - p.z) * p.fz, b: -(x - p.x) * p.fz + (z - p.z) * p.fx });

function stand(world: WalkWorld, x: number, z: number): Walker {
  world.state.players.clear();
  const p = addPlayer(world, WALK_RULES);
  p.pos = { x, y: groundOf(world).heightAt(x, z) + PLAYER_HALF.y, z };
  p.vel = { x: 0, y: 0, z: 0 };
  p.grounded = true;
  return p;
}

let seq = 0;
const feet = (w: Walker): number => w.pos.y - PLAYER_HALF.y;
/** Walks at (x, z) for at most `ticks` ticks (stopping within 0.3 m of it), calling `each` after every tick. */
function walkTo(world: WalkWorld, p: Walker, x: number, z: number, ticks: number, each?: () => void): void {
  for (let t = 0; t < ticks; t++) {
    const dx = x - p.pos.x;
    const dz = z - p.pos.z;
    if (Math.hypot(dx, dz) < 0.3) return;
    const cmd: InputCommand = { seq: ++seq, moveX: 0, moveZ: 1, yaw: Math.atan2(dx, dz), pitch: 0, buttons: 0 };
    tickPlayers(world, new Map([[p.id, cmd]]), WALK_RULES);
    each?.();
  }
}
/** Walks along the direction `(dx, dz)` for `ticks` ticks. */
function walkAlong(world: WalkWorld, p: Walker, dx: number, dz: number, ticks: number, each?: () => void): void {
  for (let t = 0; t < ticks; t++) {
    const cmd: InputCommand = { seq: ++seq, moveX: 0, moveZ: 1, yaw: Math.atan2(dx, dz), pitch: 0, buttons: 0 };
    tickPlayers(world, new Map([[p.id, cmd]]), WALK_RULES);
    each?.();
  }
}

/** The way up, in the frame: the start corner's centre, flight 1's middle line, each landing's centre and the next flight's middle, the top landing, the deck. */
const UP: readonly (readonly [number, number])[] = [
  [3.4, -3.4], [3.4, -2.2], [3.4, 0], [3.4, 3.4], [0, 3.4], [-3.4, 3.4], [-3.4, 0], [-3.4, -3.4], [0, -3.4], [2.2, -3.4], [2.2, -2.0],
];
/** 16 directions as triples (a, b, c). */
const DIRS: readonly (readonly [number, number])[] = [
  [1, 0], [12 / 13, 5 / 13], [20 / 29, 21 / 29], [5 / 13, 12 / 13], [0, 1], [-5 / 13, 12 / 13], [-21 / 29, 20 / 29], [-12 / 13, 5 / 13],
  [-1, 0], [-12 / 13, -5 / 13], [-20 / 29, -21 / 29], [-5 / 13, -12 / 13], [0, -1], [5 / 13, -12 / 13], [21 / 29, -20 / 29], [12 / 13, -5 / 13],
];

describe("the tower's steps", () => {
  it("picks six towers: the steepest ground and all four variants", () => {
    expect(TOWERS.length).toBe(6);
    expect(new Set(TOWERS.map((t) => t.plan.variant)).size).toBe(4);
    process.stderr.write(`towers walked: ${TOWERS.map((t) => `v${t.plan.variant} fall ${(t.plan.base - Math.min(...t.plan.ground)).toFixed(2)}`).join(", ")}\n`);
  });

  it("is the same Steps on a second ask; a cabin's and a camp's steps are the same as ever", () => {
    for (const t of TOWERS) {
      const first = forestStepsNear(t.seed, t.plan.x + 1, t.plan.z + 1);
      expect(first).not.toBeNull();
      expect(forestStepsNear(t.seed, t.plan.x - 2, t.plan.z + 3)).toBe(first);
      expect(forestStepsNear(t.seed, t.plan.x + 60, t.plan.z)).toBeNull();
    }
    let cabins = 0;
    let camps = 0;
    for (const seed of [20261121]) {
      for (let i = 0; i < 40 && (cabins < 6 || camps < 6); i++) {
        for (let j = -40; j < 40 && (cabins < 6 || camps < 6); j++) {
          const cb = cabinPlan(seed, i, j);
          if (cb !== null && cabins < 6 && (i + j) % 5 === 0) {
            cabins++;
            expect(forestStepsNear(seed, cb.x + 0.5, cb.z + 0.5)).toEqual(cabinSteps(cb, roomPlan(seed, i, j, cb)));
          }
          const cm = campPlan(seed, i, j);
          if (cm !== null && camps < 6 && (i + j) % 5 === 0) {
            camps++;
            expect(forestStepsNear(seed, cm.x + 0.5, cm.z + 0.5)).toEqual(campSteps(cm));
          }
        }
      }
    }
    expect(cabins).toBe(6);
    expect(camps).toBe(6);
  }, 120_000);

  it("takes a walker up the stair from the start corner onto the deck at its height, with no jump of more than 0.25 m a tick, and down again", () => {
    for (const t of TOWERS) {
      const p = t.plan;
      const world = worldFor(t.seed);
      const [a0, b0] = UP[0] as readonly [number, number];
      const s = at(p, a0, b0);
      const w = stand(world, s.x, s.z);
      let last = feet(w);
      let worst = 0;
      const each = (): void => {
        worst = Math.max(worst, Math.abs(feet(w) - last));
        last = feet(w);
      };
      for (const [a, b] of UP) {
        const q = at(p, a, b);
        walkTo(world, w, q.x, q.z, 600, each);
        const l = local(p, w.pos.x, w.pos.z);
        expect(Math.hypot(l.a - a, l.b - b), `v${p.variant} ${t.seed},${t.i},${t.j}: reached (${a}, ${b}), at (${l.a.toFixed(2)}, ${l.b.toFixed(2)})`).toBeLessThan(0.5);
      }
      expect(Math.abs(feet(w) - (p.base + TOWER_HEIGHT)), `v${p.variant}: on the deck`).toBeLessThan(0.05);
      expect(worst, `v${p.variant}: the biggest change of height in a tick`).toBeLessThanOrEqual(0.25);
      // Down: the same way points in reverse, ending at the start corner on the land.
      worst = 0;
      for (const [a, b] of [...UP].reverse()) {
        const q = at(p, a, b);
        walkTo(world, w, q.x, q.z, 600, each);
      }
      const l = local(p, w.pos.x, w.pos.z);
      expect(Math.hypot(l.a - a0, l.b - b0), `v${p.variant}: back at the start corner`).toBeLessThan(0.5);
      expect(Math.abs(feet(w) - elevationSampleAt(t.seed, w.pos.x, w.pos.z).h), `v${p.variant}: on the land again`).toBeLessThan(0.1);
      expect(worst, `v${p.variant}: the biggest change of height in a tick, down`).toBeLessThanOrEqual(0.25);
    }
  }, 900_000);

  it("holds a walker on the deck: from five points on the catwalk, 4 s in each of 16 directions, never a fall", () => {
    for (const t of TOWERS) {
      const p = t.plan;
      const world = worldFor(t.seed);
      const deck = p.base + TOWER_HEIGHT;
      for (const [a, b] of [[2.2, 0], [0, 2.2], [-2.2, 0], [0, -2.2], [2.2, -2.0]] as const) {
        for (const [da, db] of DIRS) {
          const q = at(p, a, b);
          const w = stand(world, q.x, q.z);
          expect(Math.abs(feet(w) - deck), "started on the deck").toBeLessThan(0.05);
          const dir = at(p, da, db);
          let last = feet(w);
          let worst = 0;
          let out = 0;
          walkAlong(world, w, dir.x - p.x, dir.z - p.z, 240, () => {
            worst = Math.max(worst, last - feet(w));
            last = feet(w);
            const l = local(p, w.pos.x, w.pos.z);
            out = Math.max(out, Math.abs(l.a), Math.abs(l.b));
          });
          expect(worst, `v${p.variant} from (${a}, ${b}) toward (${da.toFixed(2)}, ${db.toFixed(2)}): the biggest drop in a tick`).toBeLessThanOrEqual(0.25);
          expect(out, `v${p.variant} from (${a}, ${b}) toward (${da.toFixed(2)}, ${db.toFixed(2)}): never past the ring`).toBeLessThan(DECK_HALF + STAIR_W + 0.05);
        }
      }
    }
  }, 900_000);

  it("holds a walker on the flights and landings: from the middle of each, 3 s in 16 directions, never a drop of more than 0.25 m in a tick, never past the ring", () => {
    for (const t of TOWERS) {
      const p = t.plan;
      const world = worldFor(t.seed);
      for (const [a, b] of [[3.4, 0], [3.4, 3.4], [0, 3.4], [-3.4, 3.4], [-3.4, 0], [-3.4, -3.4], [0, -3.4], [2.2, -3.4]] as const) {
        for (const [da, db] of DIRS) {
          const q = at(p, a, b);
          const w = stand(world, q.x, q.z);
          const dir = at(p, da, db);
          let last = feet(w);
          let worst = 0;
          let out = 0;
          walkAlong(world, w, dir.x - p.x, dir.z - p.z, 180, () => {
            worst = Math.max(worst, last - feet(w));
            last = feet(w);
            const l = local(p, w.pos.x, w.pos.z);
            out = Math.max(out, Math.abs(l.a), Math.abs(l.b));
          });
          expect(worst, `v${p.variant} from (${a}, ${b}) toward (${da.toFixed(2)}, ${db.toFixed(2)}): the biggest drop in a tick`).toBeLessThanOrEqual(0.25);
          // Off the ring only by the foot of flight 1, which is at the start corner.
          const l = local(p, w.pos.x, w.pos.z);
          expect(out < DECK_HALF + STAIR_W + 0.05 || (l.a > 2.8 && l.b < -2.8) || feet(w) - elevationSampleAt(t.seed, w.pos.x, w.pos.z).h < 0.1, `v${p.variant} from (${a}, ${b}) toward (${da.toFixed(2)}, ${db.toFixed(2)}): left the ring (${out.toFixed(2)})`).toBe(true);
        }
      }
    }
  }, 900_000);

  it("is shut underneath: a walker on the land sent at the centre from 12 m out in 16 directions is held outside the ring (unless it climbs flight 1), and walks away again", () => {
    let climbed = 0;
    for (const t of TOWERS) {
      const p = t.plan;
      const world = worldFor(t.seed);
      for (const [da, db] of DIRS) {
        const from = at(p, da * 12, db * 12);
        const w = stand(world, from.x, from.z);
        const to = at(p, 0, 0);
        walkTo(world, w, to.x, to.z, 900);
        const l = local(p, w.pos.x, w.pos.z);
        const land = elevationSampleAt(t.seed, w.pos.x, w.pos.z).h;
        const onStair = feet(w) - land > 0.3;
        if (onStair) climbed++;
        expect(Math.max(Math.abs(l.a), Math.abs(l.b)) > DECK_HALF + STAIR_W - 0.05 || onStair, `v${p.variant} from (${da.toFixed(2)}, ${db.toFixed(2)}) x 12: ended under the tower at (${l.a.toFixed(2)}, ${l.b.toFixed(2)})`).toBe(true);
        if (!onStair) {
          const away = Math.hypot(l.a, l.b);
          walkAlong(world, w, w.pos.x - p.x, w.pos.z - p.z, 120);
          const l2 = local(p, w.pos.x, w.pos.z);
          expect(Math.hypot(l2.a, l2.b), `v${p.variant}: can walk away again`).toBeGreaterThan(away + 1);
        }
      }
    }
    process.stderr.write(`shut underneath: ${climbed} of ${TOWERS.length * 16} walks climbed the stair\n`);
  }, 900_000);

  it("shuts the cab's door when it is shut and lets a walker in and out when it is open or gone", () => {
    const seen = new Set<number>();
    for (const t of TOWERS) {
      const p = t.plan;
      const world = worldFor(t.seed);
      const from = at(p, 0, 2.2);
      const w = stand(world, from.x, from.z);
      const door = at(p, 0, 0.2);
      walkTo(world, w, door.x, door.z, 400);
      const l = local(p, w.pos.x, w.pos.z);
      seen.add(p.door);
      if (p.door === 0) expect(l.b, `v${p.variant}: stopped outside the shut door`).toBeGreaterThan(1.5 + 0.4 - 0.03);
      else {
        expect(l.b, `v${p.variant} door ${p.door}: got in`).toBeLessThan(1.2);
        expect(Math.abs(l.a), "on the line through the door").toBeLessThan(1.0);
        const out = at(p, 0, 2.4);
        walkTo(world, w, out.x, out.z, 400);
        expect(local(p, w.pos.x, w.pos.z).b, "out again").toBeGreaterThan(1.9);
      }
    }
    expect(seen.has(0) && seen.has(1) && seen.has(2), `door states seen ${[...seen].join()}`).toBe(true);
  }, 600_000);

  it("is Steps of stands and bars of a plain shape", () => {
    for (const t of TOWERS) {
      const s = towerSteps(t.plan);
      expect(s.stands.length).toBe(1 + 3 + 4);
      expect(s.stands.filter((x) => x.kind === "porch steps").length).toBe(4);
      expect(s.stands.every((x) => x.sides && x.building === -2)).toBe(true);
      expect(s.bars.length).toBeGreaterThanOrEqual(20);
    }
  });
});
