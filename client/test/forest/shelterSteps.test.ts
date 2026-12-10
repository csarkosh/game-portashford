/**
 * The shelter as walked ground (`sim/forest/shelterSteps.ts`) at every record of four worlds: the forest's door gives a shelter's site its two stands (the floor, the ramp) and three bars (four with the bench, none where it is broken), the same object twice, none past
 * its reach; a hull put at the middle of each wall and of a whole bench is taken out of it; walked with the engine's own movement (`tickPlayers`, a world made as the host makes it) from 6 m behind the back wall and beside each side wall at the shelter a walker is
 * held out of the walls and never gets in, and from 6 m in front goes in over the ramp to the middle and stands at the floor's height; the solids of all records are a pinned digest. A thread that holds no table gives nothing.
 */
import "../../src/terrain.js";
import { PLAYER_HALF } from "@csarkosh/engine/sim/constants";
import type { InputCommand } from "@csarkosh/engine/sim/core";
import { addPlayer, tickPlayers } from "@csarkosh/engine/sim/tick";
import { describe, expect, it } from "vitest";
import { WALK_RULES, type Walker, type WalkWorld } from "../../src/sim.js";
import { forestStepsNear } from "../../src/sim/forest/cabinSteps.js";
import { WALL, shelterPlan, shelterWorld, type ShelterPlan } from "../../src/sim/forest/shelter.js";
import { RAMP_GRADE, RAMP_MOST, STEPS_REACH, shelterSteps, shelterStepsNear } from "../../src/sim/forest/shelterSteps.js";
import { trailNear, type Trailhead } from "../../src/sim/forest/trailhead.js";
import { HULL_RADIUS } from "../../src/sim/town/hull.js";
import { constrainSteps, type Steps } from "../../src/sim/town/steps/field.js";
import { groundOf, worldFor } from "../townWorld/world.js";
import { trailWorlds } from "./trails.js";

const WORLDS = trailWorlds();
const ALL: { seed: number; th: Trailhead; plan: ShelterPlan }[] = [];
for (const w of WORLDS) for (const th of w.recs) ALL.push({ seed: w.seed, th, plan: shelterPlan(th) });
const HOME = WORLDS[1]!;

function digestOf(items: readonly Steps[]): string {
  let h = 0x811c9dc5 | 0;
  const feed = (v: number): void => {
    const s = `${Math.round(v * 1000)},`;
    for (let k = 0; k < s.length; k++) h = Math.imul(h ^ s.charCodeAt(k), 0x01000193);
  };
  for (const st of items) {
    for (const b of st.bars) for (const v of [b.cx, b.cz, b.ux, b.uz, b.hu, b.hv, b.radius]) feed(v);
    for (const s of st.stands) {
      for (const v of [s.w.ax, s.w.az, s.w.tx, s.w.tz, s.w.nx, s.w.nz, s.s0, s.s1, s.drawn[0], s.drawn[1], s.building, s.sides ? 1 : 0]) feed(v);
      for (const p of s.top) {
        feed(p[0]);
        feed(p[1]);
      }
    }
  }
  return (h >>> 0).toString(16);
}

describe("the shelter's steps", () => {
  it("gives a shelter's site two stands and its bars, the same object twice, and nothing past its reach", () => {
    let withBench = 0;
    for (const { seed, th, plan } of ALL) {
      const steps = forestStepsNear(seed, th.x, th.z);
      expect(steps, `${seed} stop ${th.stop}`).not.toBeNull();
      const s = steps as Steps;
      expect(s.stands.map((q) => q.kind)).toEqual(["porch", "porch steps"]);
      expect(s.bars.length).toBe(plan.bench.broken === 0 ? 4 : 3);
      if (plan.bench.broken === 0) withBench++;
      for (const b of s.bars) {
        expect(b.radius).toBe(HULL_RADIUS);
        expect(b.hu).toBeGreaterThan(0);
        expect(b.hv).toBeGreaterThan(0);
      }
      expect(forestStepsNear(seed, th.x + 1, th.z - 1)).toBe(s);
      expect(shelterStepsNear(seed, th.x, th.z)).toBe(s);
      const far = shelterWorld(plan, 0, STEPS_REACH + 1);
      expect(shelterStepsNear(seed, far[0], far[1]) === s).toBe(false);
      expect(s.bars).toEqual(shelterSteps(plan).bars);
      // The floor is level at the plan's floor; the ramp starts there and comes down at the grade, no longer than its most.
      const floor = s.stands[0] as Steps["stands"][number];
      expect(floor.top.map((p) => p[1])).toEqual([plan.floor, plan.floor]);
      const ramp = s.stands[1] as Steps["stands"][number];
      const end = ramp.top[1] as readonly [number, number];
      expect(ramp.top[0]).toEqual([0, plan.floor]);
      expect(end[0]).toBeLessThanOrEqual(RAMP_MOST + 1e-9);
      expect(Math.abs((plan.floor - end[1]) / end[0] - RAMP_GRADE)).toBeLessThan(1e-9);
    }
    expect(withBench).toBeGreaterThan(10);
  });

  it("holds a hull put at the middle of each wall, and of a whole bench, out of it", () => {
    for (const { seed, plan } of ALL) {
      const s = forestStepsNear(seed, plan.x, plan.z) as Steps;
      const hw = plan.width / 2;
      const hd = plan.depth / 2;
      const spots: [number, number][] = [[0, -hd + WALL / 2], [-hw + WALL / 2, 0], [hw - WALL / 2, 0]];
      if (plan.bench.broken === 0) spots.push([0, (plan.bench.f0 + plan.bench.f1) / 2]);
      for (const [a, b] of spots) {
        const q = shelterWorld(plan, a, b);
        const pos = { x: q[0], y: plan.floor + 0.8, z: q[1] };
        constrainSteps(seed, null, pos, { x: 0, y: 0, z: 0 });
        expect(Math.hypot(pos.x - q[0], pos.z - q[1]), `a hull at ${a},${b}`).toBeGreaterThan(0.05);
      }
      // The clear way: through the open front to the middle, never pushed.
      for (let f = hd + 1; f >= 0; f -= 0.1) {
        const q = shelterWorld(plan, 0, f);
        const pos = { x: q[0], y: plan.floor + 0.8, z: q[1] };
        constrainSteps(seed, null, pos, { x: 0, y: 0, z: 0 });
        expect(Math.hypot(pos.x - q[0], pos.z - q[1]), `the way in at ${f.toFixed(2)}`).toBeLessThan(1e-9);
      }
      expect(s.bars.length).toBeLessThanOrEqual(4);
    }
  });

  it("gives nothing where the thread holds no table", () => {
    const th = HOME.recs[0] as Trailhead;
    expect(trailNear(987654321, th.x, th.z)).toBeNull();
    expect(shelterStepsNear(987654321, th.x, th.z)).toBeNull();
    expect(forestStepsNear(987654321, th.x, th.z)).toBeNull();
  });
});

describe("the shelter's steps, walked", () => {
  let seq = 0;
  function stand(world: WalkWorld, x: number, z: number): Walker {
    world.state.players.clear();
    const p = addPlayer(world, WALK_RULES);
    p.pos = { x, y: groundOf(world).heightAt(x, z) + PLAYER_HALF.y, z };
    p.vel = { x: 0, y: 0, z: 0 };
    p.grounded = true;
    return p;
  }
  /** Walks at (x, z) for at most `ticks` ticks (stopping within 0.3 m), calling `each` after every tick. */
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
  const inFrame = (p: ShelterPlan, x: number, z: number): { s: number; f: number } => ({ s: -p.fz * (x - p.x) + p.fx * (z - p.z), f: p.fx * (x - p.x) + p.fz * (z - p.z) });

  it("holds a walker sent at the back wall or a side wall from 6 m out outside it, and lets one in at the front to stand at the floor's height", () => {
    const world = worldFor(HOME.seed);
    const ground = groundOf(world);
    // Four shelters spread over this world's records (indices 0, 3, 6 and 9 of 14 before trailheads reopened on the foothill ground, `FOREST_GEN` 9).
    const here = ALL.filter((q) => q.seed === HOME.seed);
    expect(here.length).toBeGreaterThanOrEqual(4);
    const sample = [0, 1, 2, 3].map((k) => here[Math.floor((k * here.length) / 4)] as (typeof ALL)[number]);
    let walks = 0;
    for (const { plan } of sample) {
      const hw = plan.width / 2;
      const hd = plan.depth / 2;
      // From behind and from either side, sent at the middle: held outside the wall (the walls' outer faces are at -hd, +-hw).
      for (const [a, b, wall] of [[0, -hd - 6, "back"], [-hw - 6, 0, "left"], [hw + 6, 0, "right"]] as const) {
        const from = shelterWorld(plan, a, b);
        const walker = stand(world, from[0], from[1]);
        let inside = false;
        let nearest = Infinity;
        walkTo(world, walker, plan.x, plan.z, 700, () => {
          const q = inFrame(plan, walker.pos.x, walker.pos.z);
          if (Math.abs(q.s) < hw - 0.05 && Math.abs(q.f) < hd - 0.05) inside = true;
          nearest = Math.min(nearest, wall === "back" ? -hd - q.f : Math.abs(q.s) - hw);
        });
        expect(inside, `the ${wall} wall of a ${plan.width} by ${plan.depth} shelter`).toBe(false);
        expect(nearest).toBeGreaterThan(HULL_RADIUS - 0.05);
        walks++;
      }
      // From the front, 6 m out on the line of the floor's middle: in, over the ramp, to the middle.
      const from = shelterWorld(plan, 0, hd + 6);
      const walker = stand(world, from[0], from[1]);
      walkTo(world, walker, plan.x, plan.z, 900);
      const q = inFrame(plan, walker.pos.x, walker.pos.z);
      expect(Math.hypot(q.s, q.f), `in at the front of a ${plan.width} by ${plan.depth} shelter`).toBeLessThan(0.6);
      expect(Math.abs(walker.pos.y - PLAYER_HALF.y - plan.floor)).toBeLessThan(0.06);
      expect(Math.abs(ground.heightAt(plan.x, plan.z) - plan.floor)).toBeLessThan(1e-9);
      walks++;
    }
    expect(walks).toBe(16);
  }, 600_000);
});

describe("the shelters' solids", () => {
  it("are what they were: a pinned digest over every record of the four worlds", () => {
    expect(digestOf(ALL.map((q) => shelterSteps(q.plan)))).toBe(PINNED);
  });
});

// History: "1ecbbfda" until the mixed coast (`ROADSIDE_GEN` 5), whose foothill ground moves the land behind the highway.
// History: "78c6b943" until trailheads reopened on the foothill ground (`FOREST_GEN` 9).
const PINNED = "3f48ccbb";
