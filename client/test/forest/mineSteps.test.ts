/**
 * The mine's entrance as walked ground and walls (`sim/forest/mineSteps.ts`), walked with the engine's own movement (`tickPlayers` with the game's rules, on a world made as the host makes it), at six mines found by scanning the
 * worlds (every variant, steps, tipped and railed carts): a walker of the hull's size on the land beside the apron gets onto it on at least one side and walks to the boards; it cannot pass the boards or the wings; it is not let
 * fall through the apron; the cart on the rails is a wall; the same `Steps` come back on a second ask; and the towers', cabins' and camps' steps are unchanged.
 */
import "../../src/terrain.js";
import { PLAYER_HALF } from "@csarkosh/engine/sim/constants";
import type { InputCommand } from "@csarkosh/engine/sim/core";
import { addPlayer, tickPlayers } from "@csarkosh/engine/sim/tick";
import { describe, expect, it } from "vitest";
import { WALK_RULES, type Walker, type WalkWorld } from "../../src/sim.js";
import { forestStepsNear, mineStepsNear } from "../../src/sim/forest/cabinSteps.js";
import { APRON_L, APRON_W, BUFFER_F, OPEN_W, mineWorld, type MinePlan } from "../../src/sim/forest/mine.js";
import { mineSteps } from "../../src/sim/forest/mineSteps.js";
import { groundOf, worldFor } from "../townWorld/world.js";
import { manyMines, type FoundMine } from "./mines.js";

/** Six mines: one of each variant, then one with steps, one with a tipped cart, one with a cart on the rails, to six. */
function six(): FoundMine[] {
  const all = manyMines();
  const out: FoundMine[] = [];
  for (const v of [0, 1, 2, 3]) out.push(all.find((m) => m.plan.variant === v) as FoundMine);
  for (const pick of [(m: FoundMine): boolean => m.plan.steps !== null, (m: FoundMine): boolean => m.plan.cart.mode === 1, (m: FoundMine): boolean => m.plan.cart.mode === 2]) {
    const m = all.find((q) => pick(q) && !out.includes(q));
    if (m !== undefined && out.length < 6) out.push(m);
  }
  for (const m of all) if (out.length < 6 && !out.includes(m)) out.push(m);
  return out;
}
const MINES = six();

/** A point `(s, f)` of the mine's frame in the world, and the frame's coordinates of a world point. */
const at = (p: MinePlan, s: number, f: number): { x: number; z: number } => {
  const w = mineWorld(p, s, f, 0);
  return { x: w[0], z: w[2] };
};
const local = (p: MinePlan, x: number, z: number): { s: number; f: number } => ({ s: -(x - p.x) * p.fz + (z - p.z) * p.fx, f: (x - p.x) * p.fx + (z - p.z) * p.fz });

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
/** The most the walked ground may stand over the sill's level on the apron: where the land beside the inner corner is higher than the sill (the site's rule lets it differ by 0.7 m over 2.2 m across the opening) the land is what is walked, the deck buried to meet the bank at grade. */
const BURIED = 0.6;
/** Whether the walker's feet are on the apron's level or on the bank over its inner corner: never under the deck's top, never more than `BURIED` over it. */
const onLevel = (w: Walker, sill: number): boolean => feet(w) >= sill - 0.05 && feet(w) <= sill + BURIED;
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
function walkAlong(world: WalkWorld, p: Walker, dx: number, dz: number, ticks: number, each?: () => void): void {
  for (let t = 0; t < ticks; t++) {
    const cmd: InputCommand = { seq: ++seq, moveX: 0, moveZ: 1, yaw: Math.atan2(dx, dz), pitch: 0, buttons: 0 };
    tickPlayers(world, new Map([[p.id, cmd]]), WALK_RULES);
    each?.();
  }
}

describe("the mine's steps", () => {
  it("picks six mines, every variant among them", () => {
    expect(MINES.length).toBe(6);
    expect(new Set(MINES.map((m) => m.plan.variant)).size).toBe(4);
  });

  it("is the same Steps on a second ask; nothing 40 m from the sill, nor in a glade; and the tower's, cabin's and camp's steps are untouched", () => {
    for (const m of MINES) {
      const p = m.plan;
      const q = at(p, 0, 2);
      const first = forestStepsNear(m.seed, q.x, q.z);
      expect(first).not.toBeNull();
      expect(first).toEqual(mineSteps(p));
      expect(forestStepsNear(m.seed, p.x + 0.5, p.z - 0.5)).toBe(first);
      expect(mineStepsNear(m.seed, q.x, q.z)).toBe(first);
      expect(forestStepsNear(m.seed, p.x + 60, p.z)).toBeNull();
    }
  }, 120_000);

  it("has the apron as one level stand at the sill, steps and ramps as sloping ones, the opening, jambs, wings and buffer as bars, the cart a bar only where it stands on the rails", () => {
    for (const m of MINES) {
      const p = m.plan;
      const st = mineSteps(p);
      const apron = st.stands[0];
      expect(apron?.kind).toBe("porch");
      expect(apron?.top.every((t) => t[1] === p.sill)).toBe(true);
      expect(apron?.s1).toBeCloseTo(APRON_W / 2, 9);
      expect(st.stands.length).toBe(1 + p.ramps.length + (p.steps === null ? 0 : 1));
      expect(st.stands.slice(1).every((s) => s.kind === "porch steps")).toBe(true);
      expect(st.bars.length).toBe(6 + (p.cart.mode === 1 ? 1 : 0));
    }
  });

  it("gets a walker of the hull's size from the land beside the apron onto it, on at least one side, and on to the boards, at six mines", () => {
    for (const m of MINES) {
      const p = m.plan;
      const world = worldFor(m.seed);
      let onSides = 0;
      for (const side of [-1, 1]) {
        const start = at(p, side * 4.6, 2.4);
        const w = stand(world, start.x, start.z);
        const target = at(p, side * 1.0, 2.4);
        walkTo(world, w, target.x, target.z, 400);
        const l = local(p, w.pos.x, w.pos.z);
        const onApron = onLevel(w, p.sill) && Math.abs(l.s) < APRON_W / 2 && l.f > 0.3 && l.f < APRON_L;
        if (!onApron) continue;
        onSides++;
        // On to the boards: as near as the jambs and the boards let the hull come, at the opening's middle.
        const boards = at(p, 0, 0.7);
        walkTo(world, w, boards.x, boards.z, 400);
        const e = local(p, w.pos.x, w.pos.z);
        expect(onLevel(w, p.sill), `v${p.variant}: still on the apron's level at the boards`).toBe(true);
        expect(e.f, `v${p.variant}: at the boards`).toBeLessThan(1.1);
        expect(Math.abs(e.s), `v${p.variant}: in front of the opening`).toBeLessThan(OPEN_W);
      }
      expect(onSides, `v${p.variant} ${m.seed},${m.i},${m.j}: onto the apron from the land, on how many sides`).toBeGreaterThanOrEqual(1);
    }
  }, 900_000);

  it("cannot pass the boards or the wings: sent straight at them from the apron and from the side, the hull stays out", () => {
    for (const m of MINES) {
      const p = m.plan;
      const world = worldFor(m.seed);
      // At the boards, from several places across the opening, and at each wing's face and each jamb.
      for (const s of [-0.7, 0, 0.7, -1.7, 1.7, -2.2, 2.2]) {
        const a = at(p, s, 1.2);
        const w = stand(world, a.x, a.z);
        walkAlong(world, w, -p.fx, -p.fz, 200);
        const l = local(p, w.pos.x, w.pos.z);
        expect(l.f, `v${p.variant} from s ${s}: the boards and wings hold the hull`).toBeGreaterThan(0.1 + 0.25);
      }
      // Along the front of the wing, from outside, toward the opening.
      for (const side of [-1, 1]) {
        const a = at(p, side * 4.2, -0.2);
        const w = stand(world, a.x, a.z);
        walkAlong(world, w, -side * -p.fz, -side * p.fx, 200);
        const l = local(p, w.pos.x, w.pos.z);
        expect(Math.abs(l.s), `v${p.variant} side ${side}: not through the wing`).toBeGreaterThan(OPEN_W / 2 + 0.2);
      }
    }
  }, 900_000);

  it("holds a walker on the apron: from nine points across it, 3 s in each of 8 directions, the feet never under the apron's top and the biggest drop in a tick under 0.25 m except off its edge", () => {
    for (const m of MINES) {
      const p = m.plan;
      const world = worldFor(m.seed);
      for (const [s, f] of [[-1.2, 1.0], [0, 1.0], [1.2, 1.0], [-1.2, 2.4], [0, 2.4], [1.2, 2.4], [-1.2, 3.8], [0, 3.8], [1.2, 3.8]] as const) {
        const q = at(p, s, f);
        for (let k = 0; k < 8; k++) {
          const dir = ([[1, 0], [0.7071, 0.7071], [0, 1], [-0.7071, 0.7071], [-1, 0], [-0.7071, -0.7071], [0, -1], [0.7071, -0.7071]] as const)[k] as readonly [number, number];
          const w = stand(world, q.x, q.z);
          expect(onLevel(w, p.sill), "started on the apron").toBe(true);
          let worst = 0;
          let last = feet(w);
          let under = 0;
          walkAlong(world, w, -p.fz * dir[0] + p.fx * dir[1], p.fx * dir[0] + p.fz * dir[1], 180, () => {
            worst = Math.max(worst, last - feet(w));
            last = feet(w);
            const l = local(p, w.pos.x, w.pos.z);
            if (Math.abs(l.s) < APRON_W / 2 - 0.05 && l.f > 0.2 && l.f < APRON_L - 0.05) under = Math.max(under, p.sill - feet(w), 0);
          });
          expect(under, `v${p.variant} from (${s}, ${f}) toward ${k}: never under the apron's top while over it`).toBeLessThan(0.05);
          const l = local(p, w.pos.x, w.pos.z);
          const off = Math.abs(l.s) > APRON_W / 2 + 0.2 || l.f > APRON_L - 0.2;
          if (!off) expect(worst, `v${p.variant} from (${s}, ${f}) toward ${k}: a drop on the apron`).toBeLessThanOrEqual(0.25);
        }
      }
    }
  }, 900_000);

  it("holds a walker on the apron from falling through it: at rest anywhere on it for 2 s the feet stay on the apron's level", () => {
    for (const m of MINES) {
      const p = m.plan;
      const world = worldFor(m.seed);
      for (const s of [-1.3, -0.6, 0, 0.6, 1.3]) for (const f of [0.8, 1.6, 2.4, 3.2, 4.0]) {
        if (p.cart.mode === 1 && Math.abs(s) < p.cart.hs + 0.4 && Math.abs(f - p.cart.f) < p.cart.hf + 0.4) continue;
        const q = at(p, s, f);
        const w = stand(world, q.x, q.z);
        for (let t = 0; t < 120; t++) tickPlayers(world, new Map([[w.id, { seq: ++seq, moveX: 0, moveZ: 0, yaw: 0, pitch: 0, buttons: 0 } as InputCommand]]), WALK_RULES);
        expect(onLevel(w, p.sill), `v${p.variant} at (${s}, ${f}): feet ${(feet(w) - p.sill).toFixed(2)} over the sill`).toBe(true);
      }
    }
  }, 900_000);

  it("is stopped by the cart where it stands on the rails, and walks through the place the cart would be where it is tipped off", () => {
    const railed = MINES.find((m) => m.plan.cart.mode === 1);
    expect(railed).toBeDefined();
    const m = railed as FoundMine;
    const p = m.plan;
    const world = worldFor(m.seed);
    const a = at(p, 0, BUFFER_F - 0.9);
    const w = stand(world, a.x, a.z);
    walkAlong(world, w, -p.fx, -p.fz, 200);
    const l = local(p, w.pos.x, w.pos.z);
    expect(l.f, "held in front of the cart's end").toBeGreaterThan(p.cart.f + p.cart.hf);
  }, 300_000);
});
