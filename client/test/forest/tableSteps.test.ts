/**
 * The table as walked ground (`sim/forest/tableSteps.ts`), walked with the engine's own movement (`tickPlayers` with the game's rules, on a world made as the host makes it), at tables of seed 20261121 of all three lengths: the
 * forest's door gives a table's glade the one bar and no stand, and the same object twice; a walker sent at the top from 5 m out, across and along, stops outside the footprint less the hull's radius and never crosses to the far side;
 * a walker at 0.6 m from its edge goes all the way round it; a bench that stands (square or pushed back) and the log or short bench standing off hold a walker off while a bench lying on its side is walked over; and a cabin's steps are as they were.
 */
import "../../src/terrain.js";
import { PLAYER_HALF } from "@csarkosh/engine/sim/constants";
import type { InputCommand } from "@csarkosh/engine/sim/core";
import { addPlayer, tickPlayers } from "@csarkosh/engine/sim/tick";
import { describe, expect, it } from "vitest";
import { WALK_RULES, type Walker, type WalkWorld } from "../../src/sim.js";
import { forestStepsNear } from "../../src/sim/forest/cabinSteps.js";
import { tablePlan, tableWorld, type TablePlan } from "../../src/sim/forest/table.js";
import { tableSteps } from "../../src/sim/forest/tableSteps.js";
import { HULL_RADIUS } from "../../src/sim/town/hull.js";
import { groundOf, worldFor } from "../townWorld/world.js";

const SEED = 20261121;

/** Two tables of each length, spread over the scan, and ones with a bench over, a bench standing and a thing standing off. */
function scan(): { tables: TablePlan[]; lying: TablePlan | null; loose: TablePlan | null } {
  const byLength = new Map<number, TablePlan[]>();
  let lying: TablePlan | null = null;
  let loose: TablePlan | null = null;
  for (let i = 0; i < 40; i++) {
    for (let j = -40; j < 40; j++) {
      const t = tablePlan(SEED, i, j);
      if (t === null) continue;
      const list = byLength.get(t.length) ?? [];
      list.push(t);
      byLength.set(t.length, list);
      if (lying === null && t.benches.some((b) => b.pose === 2)) lying = t;
      if (loose === null && t.loose !== null) loose = t;
    }
  }
  const tables: TablePlan[] = [];
  for (const len of [1.8, 2.4, 3]) {
    const list = byLength.get(len) as TablePlan[];
    for (let k = 0; k < 2; k++) tables.push(list[Math.floor((k * list.length) / 2)] as TablePlan);
  }
  return { tables, lying, loose };
}

const FOUND = scan();

/** The world point of the table's own frame, measured from its middle: `a` across (along `s`), `b` along its length (along `f`). */
const at = (p: TablePlan, a: number, b: number): { x: number; z: number } => {
  const w = tableWorld(p, p.s + a, p.f + b);
  return { x: w[0], z: w[1] };
};
/** The walker's place in the table's frame from its middle. */
const inFrame = (p: TablePlan, x: number, z: number): { a: number; b: number } => {
  const m = tableWorld(p, p.s, p.f);
  const dx = x - m[0];
  const dz = z - m[1];
  return { a: -p.fz * dx + p.fx * dz, b: p.fx * dx + p.fz * dz };
};

function stand(world: WalkWorld, x: number, z: number): Walker {
  world.state.players.clear();
  const p = addPlayer(world, WALK_RULES);
  p.pos = { x, y: groundOf(world).heightAt(x, z) + PLAYER_HALF.y, z };
  p.vel = { x: 0, y: 0, z: 0 };
  p.grounded = true;
  return p;
}

let seq = 0;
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

/** How far the walker's middle is outside the top's rectangle (zero inside), in the table's frame. */
function outside(p: TablePlan, w: Walker): number {
  const q = inFrame(p, w.pos.x, w.pos.z);
  return Math.hypot(Math.max(0, Math.abs(q.a) - p.width / 2), Math.max(0, Math.abs(q.b) - p.length / 2));
}

describe("the table's steps", () => {
  it("covers all three lengths, and gives a table's glade steps that are the table's: its top's bar (of its size) first, a bar for each standing bench and what stands off, no stand, the same object twice, none past its reach", () => {
    expect(FOUND.tables.length).toBe(6);
    expect(new Set(FOUND.tables.map((t) => t.length)).size).toBe(3);
    for (const p of FOUND.tables) {
      const steps = forestStepsNear(SEED, p.x, p.z);
      expect(steps, `a table of ${p.length} m`).not.toBeNull();
      expect(steps?.stands.length).toBe(0);
      expect(steps?.bars.length).toBe(1 + p.benches.filter((b) => b.pose <= 1).length + (p.loose === null ? 0 : 1));
      expect(steps?.bars.length).toBeLessThanOrEqual(4);
      const bar = steps?.bars[0] as NonNullable<typeof steps>["bars"][number];
      expect(bar.hu).toBe(p.length / 2);
      expect(bar.hv).toBe(p.width / 2);
      expect(bar.radius).toBe(HULL_RADIUS);
      const m = tableWorld(p, p.s, p.f);
      expect(Math.hypot(bar.cx - m[0], bar.cz - m[1])).toBeLessThan(1e-9);
      expect(forestStepsNear(SEED, p.x + 1, p.z - 1)).toBe(steps);
      expect(forestStepsNear(SEED, p.x + 60, p.z)).toBeNull();
      expect(steps?.bars).toEqual(tableSteps(p).bars);
    }
  });

  it("holds a walker sent across or along the top, from 5 m out on each side, outside the footprint less the hull, and never lets it over", () => {
    const world = worldFor(SEED);
    let walked = 0;
    for (const p of FOUND.tables) {
      const m = at(p, 0, 0);
      for (const [da, db] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const reach = da !== 0 ? p.width / 2 : p.length / 2;
        const from = at(p, da * (reach + 5), db * (reach + 5));
        const far = at(p, -da * (reach + 5), -db * (reach + 5));
        const walker = stand(world, from.x, from.z);
        let nearest = Infinity;
        let crossed = false;
        // Sent at the far side's point past the middle: it must go round or stop, never over.
        walkTo(world, walker, far.x, far.z, 900, () => {
          nearest = Math.min(nearest, outside(p, walker));
          const q = inFrame(p, walker.pos.x, walker.pos.z);
          if ((da !== 0 && q.a * da < 0 && Math.abs(q.b) < p.length / 2) || (db !== 0 && q.b * db < 0 && Math.abs(q.a) < p.width / 2)) crossed = true;
        });
        expect(crossed, `a table of ${p.length} m, from the ${da},${db} side`).toBe(false);
        expect(nearest, `a table of ${p.length} m, from ${da},${db}`).toBeGreaterThan(HULL_RADIUS - 0.03);
        expect(nearest, `it came up to the table`).toBeLessThan(HULL_RADIUS + 0.6);
        walked++;
      }
      expect(Math.hypot(m.x, m.z)).toBeGreaterThan(0);
    }
    expect(walked).toBe(24);
  }, 600_000);

  it("lets a walker go all the way round the table at 0.6 m from its edge", () => {
    const world = worldFor(SEED);
    for (const p of FOUND.tables) {
      const a = p.width / 2 + 0.6;
      const b = p.length / 2 + 0.6;
      // The rectangle's corners, in order, with a point every 1.2 m along each side so that no leg of the walk is long.
      const corners: readonly (readonly [number, number])[] = [[a, -b], [a, b], [-a, b], [-a, -b], [a, -b]];
      const start = at(p, a, -b);
      const walker = stand(world, start.x, start.z);
      let nearest = Infinity;
      let steps = 0;
      for (let c = 1; c < corners.length; c++) {
        const [a0, b0] = corners[c - 1] as readonly [number, number];
        const [a1, b1] = corners[c] as readonly [number, number];
        const n = Math.ceil(Math.hypot(a1 - a0, b1 - b0) / 1.2);
        for (let k = 1; k <= n; k++) {
          const to = at(p, a0 + ((a1 - a0) * k) / n, b0 + ((b1 - b0) * k) / n);
          walkTo(world, walker, to.x, to.z, 300, () => {
            nearest = Math.min(nearest, outside(p, walker));
          });
          expect(Math.hypot(walker.pos.x - to.x, walker.pos.z - to.z), `a table of ${p.length} m, leg ${c} point ${k}`).toBeLessThan(0.5);
          steps++;
        }
      }
      expect(steps).toBeGreaterThan(8);
      expect(nearest, `never nearer than the hull's radius`).toBeGreaterThan(HULL_RADIUS - 0.03);
    }
  }, 600_000);

  it("holds a walker off a bench that stands (at its length's middle, from 4 m out on the side away from the table) and off a log or short bench standing off, and walks over a bench lying on its side", () => {
    const world = worldFor(SEED);
    const outward = (p: TablePlan, s: number, f: number, dx: number, dz: number, away: number): [number, number] => {
      const w = tableWorld(p, s, f);
      return [w[0] + dx * away, w[1] + dz * away];
    };
    let held = 0;
    for (const p of FOUND.tables) {
      for (const b of p.benches.filter((q) => q.pose === 0)) {
        // Out along the table's `s` axis, away from the table.
        const dx = -p.fz * b.side;
        const dz = p.fx * b.side;
        const c = tableWorld(p, b.s, b.f);
        const walker = stand(world, ...outward(p, b.s, b.f, dx, dz, 4));
        let nearest = Infinity;
        walkTo(world, walker, c[0], c[1], 600, () => {
          nearest = Math.min(nearest, Math.hypot(walker.pos.x - c[0], walker.pos.z - c[1]));
        });
        expect(nearest, `a bench of a ${p.length} m table`).toBeGreaterThan(0.14 + HULL_RADIUS - 0.04);
        expect(nearest).toBeLessThan(0.14 + HULL_RADIUS + 0.3);
        held++;
      }
    }
    expect(held).toBeGreaterThan(4);
    const t = FOUND.loose as TablePlan;
    const l = t.loose as NonNullable<TablePlan["loose"]>;
    const lc = tableWorld(t, l.s, l.f);
    const mid = tableWorld(t, t.s, t.f);
    const d = Math.hypot(lc[0] - mid[0], lc[1] - mid[1]);
    const w1 = stand(world, lc[0] + ((lc[0] - mid[0]) / d) * 4, lc[1] + ((lc[1] - mid[1]) / d) * 4);
    let nearest = Infinity;
    walkTo(world, w1, lc[0], lc[1], 600, () => {
      nearest = Math.min(nearest, Math.hypot(w1.pos.x - lc[0], w1.pos.z - lc[1]));
    });
    expect(nearest, "what stands off holds a walker off").toBeGreaterThan(0.17 - 0.04 + HULL_RADIUS - 0.2);
    expect(nearest).toBeLessThan(1.0);
    // A bench lying on its side is not solid: the walker goes over its middle.
    const p = FOUND.lying as TablePlan;
    const b = p.benches.find((q) => q.pose === 2) as TablePlan["benches"][number];
    const bc = tableWorld(p, b.s, b.f);
    const w2 = stand(world, ...outward(p, b.s, b.f, -p.fz * b.side, p.fx * b.side, 4));
    let over = Infinity;
    walkTo(world, w2, bc[0], bc[1], 600, () => {
      over = Math.min(over, Math.hypot(w2.pos.x - bc[0], w2.pos.z - bc[1]));
    });
    expect(over).toBeLessThan(0.5);
  }, 240_000);

  it("has no stand: a walker anywhere in the glade stands at the land's height", () => {
    const world = worldFor(SEED);
    const ground = groundOf(world);
    for (const p of FOUND.tables) {
      for (const [a, b] of [[3, 3], [-3, 3], [3, -3], [-4, -2]] as const) {
        const q = at(p, a, b);
        const walker = stand(world, q.x, q.z);
        tickPlayers(world, new Map([[walker.id, { seq: ++seq, moveX: 0, moveZ: 0, yaw: 0, pitch: 0, buttons: 0 }]]), WALK_RULES);
        expect(Math.abs(walker.pos.y - PLAYER_HALF.y - ground.heightAt(walker.pos.x, walker.pos.z))).toBeLessThan(0.05);
      }
    }
  }, 120_000);
});
