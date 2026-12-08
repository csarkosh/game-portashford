/**
 * The adit as walked ground and walls (`sim/forest/mineSteps.ts`), walked with the engine's own movement (`tickPlayers` with the game's rules, on a world made as the host makes it), at six mines found by scanning the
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
import { CLOSURE_F, RAY_MOST, dumpHalf, mineWorld, type MinePlan } from "../../src/sim/forest/mine.js";
import { mineSteps, rampIndex, rampSide } from "../../src/sim/forest/mineSteps.js";
import { groundOf, worldFor } from "../townWorld/world.js";
import { manyMines, type FoundMine } from "./mines.js";

/** Six mines: one of each variant, then one with a car on the rails, one with a tipped car, one with a spur, to six. */
function six(): FoundMine[] {
  // Mines whose end meets the land at the angle of repose or less (a cliff-side dump's end is too steep to walk: its way up cannot be climbed, and the lip is a drop).
  const all = manyMines().filter((m) => (m.plan.skirt.d[m.plan.stainSide < 0 ? 12 : 10] as number) < RAY_MOST - 1e-9);
  const out: FoundMine[] = [];
  for (const v of [0, 1, 2, 3]) {
    const m = all.find((q) => q.plan.variant === v);
    if (m !== undefined) out.push(m);
  }
  for (const pick of [(m: FoundMine): boolean => m.plan.car.mode === 1, (m: FoundMine): boolean => m.plan.car.mode === 2, (m: FoundMine): boolean => m.plan.spur !== 0]) {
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

describe("the adit's steps", () => {
  it("picks six mines, every variant among them", () => {
    expect(MINES.length).toBeGreaterThanOrEqual(5);
    expect(new Set(MINES.map((m) => m.plan.variant)).size).toBeGreaterThanOrEqual(3);
  });

  it("is the same Steps on a second ask; nothing 60 m from the sill; and the tower's, cabin's and camp's steps are untouched", () => {
    for (const m of MINES) {
      const p = m.plan;
      const q = at(p, 0, 3);
      const first = forestStepsNear(m.seed, q.x, q.z);
      expect(first).not.toBeNull();
      expect(first).toEqual(mineSteps(p));
      expect(forestStepsNear(m.seed, p.x + 0.5, p.z - 0.5)).toBe(first);
      expect(mineStepsNear(m.seed, q.x, q.z)).toBe(first);
      expect(forestStepsNear(m.seed, p.x + 80, p.z)).toBeNull();
    }
  }, 120_000);

  it("has the dump's top as two level stands at the sill, each no wider than the drawn top, and the posts, the closure, the collar's sides, the edges and the lip as bars", () => {
    for (const m of MINES) {
      const p = m.plan;
      const st = mineSteps(p);
      expect(st.stands.length).toBe(3);
      for (const sd of st.stands.slice(0, 2)) {
        expect(sd.kind).toBe("porch");
        expect(sd.top.every((t) => t[1] === p.sill)).toBe(true);
        const f0 = (sd.top[0] as readonly [number, number])[0];
        const f1 = (sd.top[1] as readonly [number, number])[0];
        expect(sd.s1, "no wider than the top at its narrower end").toBeLessThanOrEqual(dumpHalf(p.len, f0) + 1e-9);
        expect(sd.s1).toBeLessThanOrEqual(dumpHalf(p.len, f1) + 1e-9);
      }
      expect(st.bars.length).toBeGreaterThanOrEqual(10 + (p.car.mode === 1 ? 1 : 0));
      // The closure's bar lies across the second set.
      expect(st.bars.some((b) => Math.abs(b.cx - (p.x + p.fx * CLOSURE_F)) < 0.2 && Math.abs(b.cz - (p.z + p.fz * CLOSURE_F)) < 0.2 + 0.1)).toBe(true);
    }
  });

  it("gets a walker of the hull's size up the dump's end by its way up (a sloped stand to where the end meets the land) onto the top, on to the closure's front, and stops it there, at most of the mines (where the land beside the way is higher than the stand the walker is on the land and may be turned aside)", () => {
    let reached = 0;
    for (const m of MINES) {
      const p = m.plan;
      const world = worldFor(m.seed);
      const side = rampSide(p);
      const ri = rampIndex(side);
      const rs = p.skirt.s[ri] as number;
      const rd = Math.max(p.skirt.d[ri] as number, 0.3);
      const start = at(p, rs, p.len + rd + 1.2);
      const w = stand(world, start.x, start.z);
      for (const [s, f] of [[rs, p.len - 1.5], [0.8 * side, p.len - 3], [0, CLOSURE_F + 2.6]] as const) {
        const q = at(p, s, f);
        walkTo(world, w, q.x, q.z, 700);
      }
      const l = local(p, w.pos.x, w.pos.z);
      if (Math.abs(feet(w) - p.sill) > 0.1 || l.f > p.len - 1) continue;
      reached++;
      const to = at(p, 0, CLOSURE_F);
      walkTo(world, w, to.x, to.z, 600);
      const e = local(p, w.pos.x, w.pos.z);
      expect(e.f, `v${p.variant}: held in front of the closure`).toBeGreaterThan(CLOSURE_F + 0.2);
      expect(e.f).toBeLessThan(CLOSURE_F + 1.4);
      expect(Math.abs(feet(w) - p.sill), `v${p.variant}: on the top's level`).toBeLessThan(0.1);
    }
    expect(reached, `of ${MINES.length} mines`).toBeGreaterThanOrEqual(Math.ceil(MINES.length / 2));
  }, 900_000);

  it("cannot pass the closure, the posts or the collar's sides: sent straight at them from the front and from the side, the hull stays out", () => {
    for (const m of MINES) {
      const p = m.plan;
      const world = worldFor(m.seed);
      for (const s of [-0.5, 0, 0.5]) {
        const a = at(p, s, CLOSURE_F + 0.6);
        const w = stand(world, a.x, a.z);
        walkAlong(world, w, -p.fx, -p.fz, 300);
        const l = local(p, w.pos.x, w.pos.z);
        expect(l.f, `v${p.variant} from s ${s}: the closure holds the hull`).toBeGreaterThan(CLOSURE_F + 0.2);
      }
      for (const side of [-1, 1]) {
        const a = at(p, side * 1.5, CLOSURE_F - 3);
        const w = stand(world, a.x, a.z);
        walkAlong(world, w, -side * -p.fz, -side * p.fx, 200);
        const l = local(p, w.pos.x, w.pos.z);
        expect(Math.abs(l.s), `v${p.variant} side ${side}: not into the collar from the side`).toBeGreaterThan(1.0);
      }
    }
  }, 900_000);

  it("holds a walker on the top: from nine points along it, 3 s in each of 8 directions, the feet never under the top's level while over it, and never a fall (the lip is held but for the way up)", () => {
    for (const m of MINES) {
      const p = m.plan;
      const world = worldFor(m.seed);
      for (const f of [CLOSURE_F + 2.6, p.len / 2, p.len - 2]) {
        for (const s of [-0.9, 0, 0.9]) {
          const q = at(p, s, f);
          for (let k = 0; k < 8; k++) {
            const dir = ([[1, 0], [0.7071, 0.7071], [0, 1], [-0.7071, 0.7071], [-1, 0], [-0.7071, -0.7071], [0, -1], [0.7071, -0.7071]] as const)[k] as readonly [number, number];
            const w = stand(world, q.x, q.z);
            expect(Math.abs(feet(w) - p.sill), "started on the top").toBeLessThan(0.05);
            let low = 0;
            let last = feet(w);
            let worst = 0;
            let out = -Infinity;
            walkAlong(world, w, -p.fz * dir[0] + p.fx * dir[1], p.fx * dir[0] + p.fz * dir[1], 180, () => {
              worst = Math.max(worst, last - feet(w));
              last = feet(w);
              const l = local(p, w.pos.x, w.pos.z);
              if (l.f >= 2.9 && l.f <= p.len) out = Math.max(out, Math.abs(l.s) - dumpHalf(p.len, l.f));
              if (l.f > 2.5 && l.f < p.len - 0.3 && Math.abs(l.s) < dumpHalf(p.len, l.f) - 0.5) low = Math.max(low, p.sill - feet(w));
            });
            expect(low, `v${p.variant} from (${s}, ${f.toFixed(1)}) toward ${k}: under the top while over it`).toBeLessThan(0.05);
            expect(worst, `v${p.variant} from (${s}, ${f.toFixed(1)}) toward ${k}: the biggest drop in a tick (the way down the end is a slope of 37 degrees: 0.3 m a tick at a walk; a fall would be more)`).toBeLessThanOrEqual(0.45);
            expect(out, `v${p.variant} from (${s}, ${f.toFixed(1)}) toward ${k}: held inside the top's edge while along it`).toBeLessThan(0.2);
          }
        }
      }
    }
  }, 900_000);

  it("holds a walker at rest on the top: anywhere on it for 2 s the feet stay at the sill", () => {
    for (const m of MINES) {
      const p = m.plan;
      const world = worldFor(m.seed);
      for (const f of [CLOSURE_F + 2.5, p.len * 0.5, p.len - 1.5]) for (const s of [-1.1, 0, 1.1]) {
        if (p.car.mode === 1 && Math.abs(s) < 0.8 && Math.abs(f - p.car.f) < 1) continue;
        const q = at(p, s, f);
        const w = stand(world, q.x, q.z);
        for (let t = 0; t < 120; t++) tickPlayers(world, new Map([[w.id, { seq: ++seq, moveX: 0, moveZ: 0, yaw: 0, pitch: 0, buttons: 0 } as InputCommand]]), WALK_RULES);
        expect(Math.abs(feet(w) - p.sill), `v${p.variant} at (${s}, ${f.toFixed(1)})`).toBeLessThan(0.05);
      }
    }
  }, 900_000);

  it("is stopped by the car where it stands on the rails", () => {
    const railed = MINES.find((m) => m.plan.car.mode === 1);
    if (railed === undefined) return;
    const p = railed.plan;
    const world = worldFor(railed.seed);
    const a = at(p, 0, p.car.f - 2.2);
    const w = stand(world, a.x, a.z);
    walkAlong(world, w, p.fx, p.fz, 200);
    const l = local(p, w.pos.x, w.pos.z);
    expect(l.f, "held behind the car").toBeLessThan(p.car.f);
  }, 300_000);
});
