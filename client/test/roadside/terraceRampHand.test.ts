/**
 * A terrace laid by hand on a pull-off of the played world's table (its own file: the table a world holds is the one installed last), 0.4 m over the grade line, so that the ramp over the road's side is wide and ends before the near edge (the ramp cut off there is `terraceGround.test.ts`'s, 3 m up). The partials of the ground are exact through the ramp (finite differences) and the lot, from the near edge, is on its plane.
 */
import "../../src/terrain.js";
import { roadCenterX } from "@csarkosh/engine/sim/olympic";
import { elevationSampleAt } from "@csarkosh/engine/sim/terrain";
import { describe, expect, it } from "vitest";
import { installStops } from "../../src/sim/roadside/prepare.js";
import { PULLOFF } from "../../src/sim/roadside/tunables.js";
import { walked } from "./worlds.js";

describe("a terrace laid by hand", () => {
  const SEED = 20261121;
  const made = walked(SEED).table;
  const STOP = ((): number => {
    for (let i = 0; i < made.n; i++) if (made.kind[i] === PULLOFF && (made.z[i] as number) > 0) return i;
    return -1;
  })();
  const ZC = made.z[STOP] as number;
  const at = (u: number, z: number): number => roadCenterX(SEED, z) + u;

  for (const [rise, label] of [[0.4, "a wide ramp (0.4 m up)"]] as const) {
    it(`has exact partials in ${label} and leaves the lot on its plane`, () => {
      const copy = structuredClone(made);
      copy.terraced[STOP] = 1;
      copy.h0[STOP] = (made.h0[STOP] as number) + rise;
      copy.sa[STOP] = -0.03;
      copy.sc[STOP] = 0.04;
      installStops(SEED, copy);
      const near = copy.near[STOP] as number;
      const uMid = near + (copy.depth[STOP] as number) / 2;
      const plane = (u: number, z: number): number => (copy.h0[STOP] as number) + (copy.sa[STOP] as number) * (z - ZC) + (copy.sc[STOP] as number) * (u - uMid);
      let checked = 0;
      for (const dz of [-15, -5, 0, 9, 18]) {
        for (let u = 5.7; u < near + 0.4; u += 0.45) {
          const z = ZC + dz;
          const x = at(u, z);
          const s = elevationSampleAt(SEED, x, z);
          const e = 1e-4;
          const fx = (elevationSampleAt(SEED, x + e, z).h - elevationSampleAt(SEED, x - e, z).h) / (2 * e);
          const fz = (elevationSampleAt(SEED, x, z + e).h - elevationSampleAt(SEED, x, z - e).h) / (2 * e);
          expect(Math.abs(s.dx - fx), `dx at u ${u} dz ${dz}`).toBeLessThan(3e-4 * (1 + Math.abs(fx)));
          expect(Math.abs(s.dz - fz), `dz at u ${u} dz ${dz}`).toBeLessThan(3e-4 * (1 + Math.abs(fz)));
          checked++;
        }
        for (const u of [near + 0.5, near + 2, near + 8]) {
          const z = ZC + dz;
          expect(Math.abs(elevationSampleAt(SEED, at(u, z), z).h - plane(u, z)), `lot u ${u} dz ${dz}`).toBeLessThan(1e-6);
        }
      }
      expect(checked).toBeGreaterThan(30);
    });
  }
});
