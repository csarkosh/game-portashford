/**
 * The tower's own site (`sim/forest/towerSite.ts`): cells of 1,024 m of their own, a point found by climbing to a summit. Asked twice it is made once; evicted and made again it is the same to the bit; every record is re-derived
 * by this test's own plain code (the climb and the rules) over the first 10 worlds; and over the 41 worlds every tower keeps every keep-out. Counts per world are printed.
 */
import "../../src/terrain.js";
import { roadCenterX } from "@csarkosh/engine/sim/olympic";
import { elevationSampleAt } from "@csarkosh/engine/sim/terrain";
import { forestDensity } from "@csarkosh/engine/sim/vegetation";
import { describe, expect, it } from "vitest";
import { cellHash, GLADE_R, gladeInto } from "../../src/sim/forest/cells.js";
import { FOREST_MAX_X, ROAD_KEEP, SEA_MIN, SLOPE_MAX, SLOPE_REACH, clearOfTown, onValleyFloor } from "../../src/sim/forest/record.js";
import { SITE_H, SITE_OK, SITE_WHY, SITE_X, SITE_Z, TOWER_CELL, TOWER_R, towerNear, towerSite } from "../../src/sim/forest/towerSite.js";
import { FOREST_CELL, FOREST_ORIGIN_X } from "../../src/sim/forest/tunables.js";
import { ALL_SEEDS } from "../town/estuaryZones.js";

const h = (s: number, x: number, z: number): number => elevationSampleAt(s, x, z).h;
const D = [[1, 0], [-1, 0], [0, 1], [0, -1], [0.7071, 0.7071], [-0.7071, 0.7071], [0.7071, -0.7071], [-0.7071, -0.7071]] as const;

/** The rules written out plainly: [ok, x, z, h]. */
function expected(seed: number, ti: number, tj: number): [boolean, number, number, number] {
  const hh = cellHash(seed ^ 0x544f5752, ti, tj);
  const M = 120;
  const x0 = FOREST_ORIGIN_X + TOWER_CELL * ti;
  const z0 = TOWER_CELL * tj;
  let x = x0 + M + ((hh & 1023) / 1024) * (TOWER_CELL - 2 * M);
  let z = z0 + M + (((hh >>> 10) & 1023) / 1024) * (TOWER_CELL - 2 * M);
  let g = h(seed, x, z);
  const cl = (v: number, lo: number): number => Math.min(lo + TOWER_CELL - M, Math.max(lo + M, v));
  for (const step of [32, 8]) {
    for (let k = 0; k < 40; k++) {
      let bx = x;
      let bz = z;
      let bg = g;
      for (const [a, b] of D) {
        const nx = cl(x + a * step, x0);
        const nz = cl(z + b * step, z0);
        const ng = h(seed, nx, nz);
        if (ng > bg) {
          bg = ng;
          bx = nx;
          bz = nz;
        }
      }
      if (bg === g) break;
      x = bx;
      z = bz;
      g = bg;
    }
  }
  const no: [boolean, number, number, number] = [false, x, z, g];
  if (x <= x0 + M || x >= x0 + TOWER_CELL - M || z <= z0 + M || z >= z0 + TOWER_CELL - M) return no;
  if (x > FOREST_MAX_X) return no;
  if (!clearOfTown(seed, x, z) || x < roadCenterX(seed, z) + ROAD_KEEP) return no;
  if (g < SEA_MIN) return no;
  if (onValleyFloor(seed, x, z, g)) return no;
  let slope = 0;
  for (const [a, b] of D.slice(0, 4)) slope = Math.max(slope, Math.abs(h(seed, x + a * SLOPE_REACH, z + b * SLOPE_REACH) - g) / SLOPE_REACH);
  if (slope > SLOPE_MAX) return no;
  for (const [a, b] of D) if (g - h(seed, x + a * 6, z + b * 6) > 2) return no;
  for (const r of [30, 60, 120]) for (const [a, b] of D) if (h(seed, x + a * r, z + b * r) - g > 1.5) return no;
  let mean = 0;
  for (const [a, b] of D) mean += (g - h(seed, x + a * 200, z + b * 200)) / 8;
  if (mean < 10) return no;
  let dens = 0;
  for (const [a, b] of D) dens += forestDensity(seed, x + a * 60, z + b * 60) / 8;
  if (dens >= 0.15) return no;
  const fi = Math.floor((x - FOREST_ORIGIN_X) / FOREST_CELL);
  const fj = Math.floor(z / FOREST_CELL);
  if (gladeInto(seed, fi, fj) && Math.hypot(x - (GLADE_R[0] as number), z - (GLADE_R[1] as number)) < 40) return no;
  return [true, x, z, g];
}

type Rec = { ok: number; why: number; x: number; z: number; h: number };
const snap = (s: number): Rec => ({ ok: SITE_OK[s] as number, why: SITE_WHY[s] as number, x: SITE_X[s] as number, z: SITE_Z[s] as number, h: SITE_H[s] as number });

describe("the tower's site", () => {
  it("asked twice gives the same slot; evicted by 40 other cells and made again it is the same to the bit", () => {
    const seed = ALL_SEEDS[0] as number;
    const s = towerSite(seed, 3, -2);
    expect(towerSite(seed, 3, -2)).toBe(s);
    const first = snap(s);
    for (let k = 0; k < 40; k++) towerSite(seed, 4 + (k % 8), -6 + Math.floor(k / 8));
    const again = snap(towerSite(seed, 3, -2));
    expect(Object.is(again.x, first.x) && Object.is(again.z, first.z) && Object.is(again.h, first.h) && again.ok === first.ok && again.why === first.why).toBe(true);
  }, 120_000);

  it("holds the rules in the first 10 worlds (cells ti 0..11, tj -6..5), re-derived plainly; counts per world printed", () => {
    const per: number[] = [];
    for (const seed of ALL_SEEDS.slice(0, 10)) {
      let n = 0;
      for (let ti = 0; ti < 12; ti++) for (let tj = -6; tj < 6; tj++) {
        const s = towerSite(seed, ti, tj);
        const want = expected(seed, ti, tj);
        const got = [SITE_OK[s] === 1, SITE_X[s], SITE_Z[s], SITE_H[s]];
        if (want[0]) expect(got, `seed ${seed} cell ${ti},${tj}`).toEqual(want);
        else expect(got[0], `seed ${seed} cell ${ti},${tj}`).toBe(false);
        if (want[0]) n++;
      }
      per.push(n);
    }
    process.stderr.write(`towers per world (first 10, cells 12 x 12): ${per.join(",")} (the survey, with fewer keep-outs, printed 1,3,4,1,0,3,4,2,1,2)\n`);
    for (let k = 0; k < per.length; k++) expect(per[k] as number).toBeLessThanOrEqual([1, 3, 4, 1, 0, 3, 4, 2, 1, 2][k] as number);
    expect(per.reduce((a, b) => a + b, 0)).toBeGreaterThan(5);
  }, 600_000);

  it("keeps every keep-out at every tower of the 41 worlds, and prints the counts", () => {
    const per: number[] = [];
    let high = Infinity;
    for (const seed of ALL_SEEDS) {
      let n = 0;
      for (let ti = 0; ti < 12; ti++) for (let tj = -6; tj < 6; tj++) {
        const s = towerSite(seed, ti, tj);
        if (SITE_OK[s] !== 1) continue;
        n++;
        const x = SITE_X[s] as number;
        const z = SITE_Z[s] as number;
        const g = SITE_H[s] as number;
        expect(clearOfTown(seed, x, z)).toBe(true);
        expect(x).toBeGreaterThanOrEqual(roadCenterX(seed, z) + ROAD_KEEP);
        expect(g).toBeGreaterThanOrEqual(SEA_MIN);
        expect(onValleyFloor(seed, x, z, g)).toBe(false);
        expect(h(seed, x, z)).toBe(g);
        high = Math.min(high, g);
      }
      per.push(n);
    }
    process.stderr.write(`towers per world over 41 worlds: least ${Math.min(...per)}, most ${Math.max(...per)}, total ${per.reduce((a, b) => a + b, 0)}; least height ${high.toFixed(0)}\n`);
    expect(per.reduce((a, b) => a + b, 0)).toBeGreaterThan(20);
  }, 900_000);

  it("answers towerNear: true within 10 m of a tower, false 12 m off and in a cell with none, and leaves the slot and the squared distance", () => {
    const seed = ALL_SEEDS[1] as number;
    let found = false;
    for (let ti = 0; ti < 12 && !found; ti++) for (let tj = -6; tj < 6 && !found; tj++) {
      const s = towerSite(seed, ti, tj);
      if (SITE_OK[s] !== 1) continue;
      found = true;
      const x = SITE_X[s] as number;
      const z = SITE_Z[s] as number;
      expect(towerNear(seed, x + 3, z - 4)).toBe(true);
      expect(TOWER_R[1]).toBeCloseTo(25, 6);
      expect(towerNear(seed, x + 12, z)).toBe(false);
    }
    expect(found).toBe(true);
    expect(towerNear(seed, FOREST_ORIGIN_X - 500, 0)).toBe(false);
  }, 120_000);
});
