/**
 * The shelter's plan (`sim/forest/shelter.ts`) over every trailhead record of four worlds: the states fall in thirds (counts written to the lab), the frame is a unit one and faces the walker arriving, the sizes are the allowed ones, the floor is 25 cm over the
 * highest ground under it, the eaves are 2.3 and 1.4 over the floor, the bench is 40 cm deep along the back wall and broken only in state 2, the ring stands 2.6 m past the front, and what each state has is what it should have and all of it is inside the floor
 * (or at the ring). A plan is a pure function of the record: made twice it is the same (a pinned digest).
 */
import { elevationSampleAt } from "@csarkosh/engine/sim/terrain";
import { mkdirSync, writeFileSync } from "./labFs.js";
import { describe, expect, it } from "vitest";
import { BENCH_DEPTH, BENCH_HEIGHT, DEPTHS, EAVE_BACK, EAVE_FRONT, FLOOR_LIFT, RING_OUT, RING_RADIUS, SHELTER_REACH, THING_BEDROLL, THING_BOOTS, THING_BROOM, THING_MUG, THING_NEEDLES, THING_PACK, THING_WOOD, WALL, WIDTHS, shelterPlan, shelterWorld, type ShelterPlan } from "../../src/sim/forest/shelter.js";
import { trailWorlds } from "./trails.js";

const LAB = "/Volumes/CyrusExtSSD/capesorrow-lab/forest-places/trailheads/";
const PLANS: { seed: number; plan: ShelterPlan; th: ReturnType<typeof trailWorlds>[number]["recs"][number] }[] = [];
for (const w of trailWorlds()) for (const th of w.recs) PLANS.push({ seed: w.seed, plan: shelterPlan(th), th });

function digestOf(plans: readonly ShelterPlan[]): string {
  let h = 0x811c9dc5 | 0;
  const feed = (v: number): void => {
    const s = `${Math.round(v * 1000)},`;
    for (let k = 0; k < s.length; k++) h = Math.imul(h ^ s.charCodeAt(k), 0x01000193);
  };
  for (const p of plans) {
    for (const v of [p.seed, p.number, p.x, p.z, p.fx, p.fz, p.state, p.width, p.depth, p.floor, p.groundMax, p.roofFront, p.roofBack, p.sag, p.bench.s0, p.bench.s1, p.bench.f0, p.bench.f1, p.bench.broken, p.ring.s, p.ring.f, p.ring.ground, ...p.ground]) feed(v);
    for (const t of p.things) for (const v of [t.kind, t.s, t.f, t.ds, t.df, t.length, t.width, t.on, t.y]) feed(v);
  }
  return (h >>> 0).toString(16);
}

describe("the shelter's plan", () => {
  it("has a record to plan for in all four worlds, and the states fall in thirds (counts written to the lab)", () => {
    expect(PLANS.length).toBeGreaterThanOrEqual(24); // (30 until trailheads reopened on the foothill ground (`FOREST_GEN` 9): 25 records)
    const n = [0, 0, 0];
    for (const q of PLANS) n[q.plan.state] = (n[q.plan.state] as number) + 1;
    mkdirSync(LAB, { recursive: true });
    writeFileSync(LAB + "task2-states.txt", `records ${PLANS.length}\nstate 0 kept ${n[0]}\nstate 1 just here ${n[1]}\nstate 2 long empty ${n[2]}\n`);
    for (const c of n) {
      expect(c).toBeGreaterThanOrEqual(Math.floor(PLANS.length / 3) - 5);
      expect(c).toBeLessThanOrEqual(Math.ceil(PLANS.length / 3) + 5);
    }
  });

  it("has a unit frame facing the walker arriving, the allowed sizes, and the floor, roof, bench and ring as the plan says", () => {
    for (const { plan: p, th } of PLANS) {
      expect(Math.abs(Math.hypot(p.fx, p.fz) - 1)).toBeLessThan(1e-9);
      expect(p.fx).toBe(-th.fx);
      expect(p.fz).toBe(-th.fz);
      expect(WIDTHS).toContain(p.width);
      expect(DEPTHS).toContain(p.depth);
      const hw = p.width / 2;
      const hd = p.depth / 2;
      const at = (s: number, f: number): number => {
        const w = shelterWorld(p, s, f);
        return elevationSampleAt(p.seed, w[0], w[1]).h;
      };
      let top = -Infinity;
      for (const [s, f] of [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd], [0, -hd], [0, hd], [-hw, 0], [hw, 0], [0, 0]] as const) top = Math.max(top, at(s, f));
      expect(p.groundMax).toBe(top);
      expect(Math.abs(p.floor - (top + FLOOR_LIFT))).toBeLessThan(1e-9);
      expect(p.ground).toEqual([at(-hw, -hd), at(hw, -hd), at(hw, hd), at(-hw, hd)]);
      expect(p.roofFront - p.floor).toBeCloseTo(EAVE_FRONT, 9);
      expect(p.roofBack - p.floor).toBeCloseTo(EAVE_BACK, 9);
      expect(p.bench.f1 - p.bench.f0).toBeCloseTo(BENCH_DEPTH, 9);
      expect(p.bench.f0).toBeCloseTo(-hd + WALL, 9);
      expect(p.bench.s0).toBeCloseTo(-(hw - WALL), 9);
      expect(p.ring.f).toBeCloseTo(hd + RING_OUT, 9);
      expect(p.ring.radius).toBe(RING_RADIUS);
      expect(p.ring.ground).toBe(at(0, hd + RING_OUT));
      expect(p.bench.broken !== 0).toBe(p.state === 2);
      expect(p.sag === 0).toBe(p.state !== 2);
      if (p.state === 2) {
        expect(p.sag).toBeGreaterThanOrEqual(0.25 - 1e-9);
        expect(p.sag).toBeLessThanOrEqual(0.5 + 1e-9);
      }
    }
  });

  it("gives each state its things, inside the floor (or on the bench, or at the ring), and at most 5 m from the site", () => {
    const kinds = (p: ShelterPlan): number[] => p.things.map((t) => t.kind).sort((a, b) => a - b);
    for (const { plan: p } of PLANS) {
      const want = p.state === 0 ? [THING_WOOD, THING_BROOM] : p.state === 1 ? [THING_PACK, THING_BOOTS, THING_MUG, THING_BEDROLL] : [THING_NEEDLES];
      expect(kinds(p)).toEqual([...want].sort((a, b) => a - b));
      const hw = p.width / 2;
      const hd = p.depth / 2;
      for (const t of p.things) {
        expect(Math.abs(Math.hypot(t.ds, t.df) - 1)).toBeLessThan(1e-9);
        if (t.kind === THING_MUG) {
          expect(t.on).toBe(2);
          expect(Math.hypot(t.s - p.ring.s, t.f - p.ring.f)).toBeLessThan(1.2);
          expect(Math.hypot(t.s - p.ring.s, t.f - p.ring.f)).toBeGreaterThan(RING_RADIUS);
        } else {
          // Its footprint (length along (df, -ds), width across it) lies inside the walls.
          const hl = t.length / 2;
          const hwd = t.width / 2;
          const ex = Math.abs(t.df) * hl + Math.abs(t.ds) * hwd;
          const ef = Math.abs(t.ds) * hl + Math.abs(t.df) * hwd;
          expect(Math.abs(t.s) + ex, `kind ${t.kind} across`).toBeLessThanOrEqual(hw - WALL + 1e-9);
          expect(t.f + ef, `kind ${t.kind} deep`).toBeLessThanOrEqual(hd + 1e-9);
          expect(t.f - ef, `kind ${t.kind} back`).toBeGreaterThanOrEqual(-hd + WALL - 1e-9);
          if (t.on === 1) {
            expect(t.y).toBeCloseTo(p.floor + BENCH_HEIGHT, 9);
            expect(t.f - ef).toBeGreaterThanOrEqual(p.bench.f0 - 1e-9);
            expect(t.f + ef).toBeLessThanOrEqual(p.bench.f1 + 1e-9);
          } else expect(t.y).toBe(p.floor);
        }
        expect(Math.hypot(t.s, t.f)).toBeLessThan(SHELTER_REACH);
      }
      expect(Math.hypot(p.ring.s, p.ring.f) + RING_RADIUS).toBeLessThan(SHELTER_REACH);
      if (p.state === 1) {
        // The pack and the roll do not overlap along the bench.
        const pack = p.things.find((t) => t.kind === THING_PACK)!;
        const roll = p.things.find((t) => t.kind === THING_BEDROLL)!;
        expect(Math.abs(pack.s - roll.s)).toBeGreaterThan((pack.length + roll.length) / 2 - 1e-9);
      }
    }
  });

  it("is a pure function of the record: made again it is the same, and the digest is pinned", () => {
    const plans = PLANS.map((q) => q.plan);
    const again = PLANS.map((q) => shelterPlan(q.th));
    expect(digestOf(again)).toBe(digestOf(plans));
    expect(digestOf(plans)).toBe(PINNED);
  });
});

/** FNV-1a over every plan of the four worlds, to the millimetre. */
// History: "1e33f4be" until the mixed coast (`ROADSIDE_GEN` 5), whose foothill ground moves the land behind the highway.
// History: "e8e8a9b3" until trailheads reopened on the foothill ground (`FOREST_GEN` 9).
const PINNED = "9132e484";
