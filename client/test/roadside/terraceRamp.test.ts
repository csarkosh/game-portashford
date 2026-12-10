/**
 * The ramp a terraced pad's ground makes over the road's side (`groundStop.ts`): a smoothstep as wide as the room allows, from the bed's edge to the lot's (u 5.5 to 10.5), so that a car can drive from the bed onto a terraced
 * lot: the ground's slope across the road between the bed and the lot is under 0.40 (the car's climb, `CLIMB_MAX`, is 0.45) and its curvature under 0.30 (the terrain's mesh stands over the ground by about curvature / 8 a square metre of its triangles) at every terraced stop of the nine of 20 worlds that have one, along its whole length and at its mouths. The bed (u up to 5.5) and the lot (u from
 * the near edge) are where they were; a pad at the grade line is bit for bit what it was (a digest of its ground, taken before the ramp changed); and the partials are exact in the ramp, where it is wide and where it is cut off.
 */
import "../../src/terrain.js";
import { elevationSampleAt } from "@csarkosh/engine/sim/terrain";
import { describe, expect, it } from "vitest";
import { CLIMB_MAX } from "../../src/sim/car/tuning.js";
import { padX, padsOf } from "../../src/sim/roadside/pad.js";
import { installStops } from "../../src/sim/roadside/prepare.js";
import { whileReadingWithoutStops } from "../../src/sim/roadside/reading.js";
import { LOT_KIND_MASK } from "../../src/sim/roadside/tunables.js";
import { walked } from "./worlds.js";

// The worlds of the first twenty that have a terraced stop (the others assert nothing here).
const SEEDS = [20261121, 2, 424242, 4, 6, 9, 12, 14, 16];
const slopeAt = (seed: number, x0: number, x1: number, z: number): number => (elevationSampleAt(seed, x1, z).h - elevationSampleAt(seed, x0, z).h) / (x1 - x0);

describe("a terraced pad's ramp over the road's side", () => {
  it("climbs under 0.40, bending under 0.30, between the bed and the lot, along the strip and at the mouths, in the worlds that have a terrace, and leaves the bed alone", () => {
    let stations = 0;
    let mouths = 0;
    let worst = 0;
    let bendiest = 0;
    for (const seed of SEEDS) {
      const t = walked(seed).table;
      installStops(seed, t);
      const mouthsOf = new Map(padsOf(seed).stations.map((s) => [s.stop, s.mouths] as const));
      for (let i = 0; i < t.n; i++) {
        if (((LOT_KIND_MASK >> (t.kind[i] as number)) & 1) === 0 || t.terraced[i] !== 1) continue;
        stations++;
        const zc = t.z[i] as number;
        const half = (t.length[i] as number) / 2;
        const near = t.near[i] as number;
        const zs: number[] = [];
        for (let dz = -half; dz <= half; dz += 0.5) zs.push(zc + dz);
        for (const m of mouthsOf.get(i) ?? []) {
          mouths++;
          for (let d = -3; d <= 3; d += 0.5) zs.push(m + d);
        }
        for (const z of zs) {
          for (let u = 5.5; u < near + 0.5; u += 0.1) {
            const sl = Math.abs(slopeAt(seed, padX(t, u, z), padX(t, u + 0.1, z), z));
            if (sl > worst) worst = sl;
            expect(sl, `seed ${seed} stop ${i} z ${z} u ${u}`).toBeLessThan(0.4);
            expect(sl).toBeLessThan(CLIMB_MAX);
            const k = Math.abs(elevationSampleAt(seed, padX(t, u + 0.2, z), z).h - 2 * elevationSampleAt(seed, padX(t, u, z), z).h + elevationSampleAt(seed, padX(t, u - 0.2, z), z).h) / 0.04;
            if (k > bendiest) bendiest = k;
            expect(k, `seed ${seed} stop ${i} z ${z} u ${u} curvature`).toBeLessThan(0.3);
          }
          // The bed is the grade line's, as the engine's corridor leaves it; the lot is on its plane, level across at the pad's own cross slope.
          const x = padX(t, 5.4, z);
          expect(elevationSampleAt(seed, x, z).h).toBe(whileReadingWithoutStops(() => elevationSampleAt(seed, x, z)).h);
        }
      }
    }
    expect(stations).toBeGreaterThanOrEqual(10);
    expect(mouths).toBeGreaterThanOrEqual(15);
    expect(worst).toBeGreaterThan(0.2);
    expect(bendiest).toBeGreaterThan(0.1);
  }, 300_000);
});
