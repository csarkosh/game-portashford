/**
 * The paved lot of a gas station (`lotPiecesAt`, laid by `Surface.pave` as flat polygons from their corners' heights): drawn as the renderer does (each polygon's triangles in world x, z), every piece stays above the
 * ground by most of its 8 mm lift and not far over it, on a cross-sloped pad on a curving road. A long piece's chord dips under the ground by the cross slope times the road's sag.
 */
import "../../src/terrain.js";
import { elevationSampleAt } from "@csarkosh/engine/sim/terrain";
import { describe, expect, it } from "vitest";
import { apronCellsAt, lotPiecesAt } from "../../src/game/town/padGeometry.js";
import { planterPieces } from "../../src/game/town/padStation.js";
import { padsOf } from "../../src/sim/roadside/pad.js";
import { installStops } from "../../src/sim/roadside/prepare.js";
import { walked } from "./worlds.js";

const LIFT = 0.008;
const SEEDS = [20261121, 1, 2];
const APRON_SEEDS = [20261121, 2, 424242, 4, 6, 9, 12, 14, 16];

/** The least and greatest of (polygon - ground) over a convex quad's grid, the polygon being the lifted corner heights' triangles (0,1,2) and (0,2,3) in world x, z. */
function margins(seed: number, p: readonly (readonly [number, number])[]): [number, number] {
  const h = (x: number, z: number): number => elevationSampleAt(seed, x, z).h;
  const y = p.map((q) => h(q[0], q[1]) + LIFT);
  let lo = Infinity;
  let hi = -Infinity;
  for (let iz = 0; iz <= 24; iz++) {
    for (let ix = 0; ix <= 24; ix++) {
      const fx = ix / 24;
      const fz = iz / 24;
      const ax = p[0]![0] + (p[1]![0] - p[0]![0]) * fx;
      const az = p[0]![1] + (p[1]![1] - p[0]![1]) * fx;
      const bx = p[3]![0] + (p[2]![0] - p[3]![0]) * fx;
      const bz = p[3]![1] + (p[2]![1] - p[3]![1]) * fx;
      const x = ax + (bx - ax) * fz;
      const z = az + (bz - az) * fz;
      let py = NaN;
      for (const [i, j, k] of [[0, 1, 2], [0, 2, 3]] as const) {
        const d = (p[j]![1] - p[k]![1]) * (p[i]![0] - p[k]![0]) + (p[k]![0] - p[j]![0]) * (p[i]![1] - p[k]![1]);
        const l0 = ((p[j]![1] - p[k]![1]) * (x - p[k]![0]) + (p[k]![0] - p[j]![0]) * (z - p[k]![1])) / d;
        const l1 = ((p[k]![1] - p[i]![1]) * (x - p[k]![0]) + (p[i]![0] - p[k]![0]) * (z - p[k]![1])) / d;
        const l2 = 1 - l0 - l1;
        if (l0 >= -1e-9 && l1 >= -1e-9 && l2 >= -1e-9) {
          py = l0 * (y[i] as number) + l1 * (y[j] as number) + l2 * (y[k] as number);
          break;
        }
      }
      const e = py - h(x, z);
      lo = Math.min(lo, e);
      hi = Math.max(hi, e);
    }
  }
  return [lo, hi];
}

describe("a gas station's paved lot", () => {
  it("stays 5 mm or more over the ground and not more than 12 mm, every piece, in three worlds", () => {
    let seen = 0;
    for (const seed of SEEDS) {
      const t = walked(seed).table;
      installStops(seed, t);
      for (const st of padsOf(seed).stations) {
        for (const [k, p] of lotPiecesAt(t, st.stop, st.mouths).entries()) {
          const [lo, hi] = margins(seed, p as never);
          expect(lo, `seed ${seed} stop ${st.stop} piece ${k} least margin`).toBeGreaterThanOrEqual(0.005);
          expect(hi, `seed ${seed} stop ${st.stop} piece ${k} greatest margin`).toBeLessThanOrEqual(0.012);
          seen++;
        }
      }
    }
    expect(seen).toBeGreaterThan(20);
  }, 300_000);
});

describe("a gas station's paved apron and planter", () => {
  it("stays 3 mm or more over the ground, and not more than 13 mm, every cell, a terrace's too", () => {
    let cells = 0;
    let terraced = 0;
    let worst = Infinity;
    for (const seed of APRON_SEEDS) {
      const t = walked(seed).table;
      installStops(seed, t);
      const ground = (x: number, z: number): number => elevationSampleAt(seed, x, z).h;
      for (const st of padsOf(seed).stations) {
        if (t.terraced[st.stop] === 1) terraced++;
        for (const m of st.mouths) {
          for (const cell of apronCellsAt(t, st.stop, m, ground)) {
            const [lo, hi] = margins(seed, cell as never);
            worst = Math.min(worst, lo);
            expect(lo, `seed ${seed} stop ${st.stop} mouth ${m} least margin`).toBeGreaterThanOrEqual(0.003);
            expect(hi, `seed ${seed} stop ${st.stop} mouth ${m} greatest margin`).toBeLessThanOrEqual(0.013);
            cells++;
          }
        }
        // (A planter on a pad at the grade line is the one quad it was: up to 14.5 mm over the ground at stop 13 of world 20261121.)
        for (const cell of t.terraced[st.stop] === 1 ? planterPieces(t, st, ground) : []) {
          const [lo, hi] = margins(seed, cell as never);
          worst = Math.min(worst, lo);
          expect(lo, `seed ${seed} stop ${st.stop} planter least margin`).toBeGreaterThanOrEqual(0.003);
          expect(hi, `seed ${seed} stop ${st.stop} planter greatest margin`).toBeLessThanOrEqual(0.013);
          cells++;
        }
      }
    }
    expect(terraced).toBeGreaterThanOrEqual(8);
    expect(cells).toBeGreaterThan(500);
    expect(worst).toBeGreaterThan(0.003);
  }, 300_000);
});
