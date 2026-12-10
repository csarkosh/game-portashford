/**
 * A pad at the grade line (a pull-off's, a beach access's, a gas station's that is not a terrace) has the ground it had before a terrace's ramp over the road's side was widened (`terraceRamp.test.ts`): a digest of the heights
 * and slopes over every such pad of six worlds, taken with the ramp one metre wide for all.
 */
import "../../src/terrain.js";
import { elevationSampleAt } from "@csarkosh/engine/sim/terrain";
import { describe, expect, it } from "vitest";
import { padX } from "../../src/sim/roadside/pad.js";
import { installStops } from "../../src/sim/roadside/prepare.js";
import { LOT_KIND_MASK } from "../../src/sim/roadside/tunables.js";
import { walked } from "./worlds.js";

const DIGEST = "825c6cbf";

describe("the ground over a pad at the grade line", () => {
  it("is what it was", () => {
    const f = new Float64Array(1);
    const w = new Uint32Array(f.buffer);
    let h = 0x811c9dc5;
    const mix = (x: number): void => {
      f[0] = x;
      for (const v of [w[0] as number, w[1] as number]) {
        h ^= v;
        h = Math.imul(h, 0x01000193) >>> 0;
      }
    };
    let n = 0;
    for (const seed of [20261121, 1, 2, 424242, 3, 4]) {
      const t = walked(seed).table;
      installStops(seed, t);
      for (let i = 0; i < t.n; i++) {
        if (((LOT_KIND_MASK >> (t.kind[i] as number)) & 1) === 0 || t.terraced[i] === 1) continue;
        const zc = t.z[i] as number;
        const half = (t.length[i] as number) / 2;
        for (let dz = -half - 6; dz <= half + 6; dz += 2.5) {
          for (let u = 0; u <= 45; u += 1.75) {
            const s = elevationSampleAt(seed, padX(t, u, zc + dz), zc + dz);
            mix(s.h);
            mix(s.dx);
            mix(s.dz);
            n++;
          }
        }
      }
    }
    expect(n).toBeGreaterThan(5000);
    expect(h.toString(16)).toBe(DIGEST);
  }, 120_000);
});
