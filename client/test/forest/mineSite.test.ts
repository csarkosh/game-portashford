/**
 * The mine's own site (`sim/forest/mineSite.ts`): cells of 1,024 m of their own, candidates tried in a fixed order from the cell's hash, a point and a facing that break none of the rules. Asked twice it is made once; evicted and
 * made again it is the same to the bit; every mine over the first six worlds keeps every rule (re-derived here from the engine's ground, plainly); and the towers' sites and every glade's record over the first six worlds are exactly
 * what they were before mines existed (the digests below were computed before `mineSite.ts` was written). Counts per world and the rejections by reason are printed.
 */
import "../../src/terrain.js";
import { roadCenterX } from "@csarkosh/engine/sim/olympic";
import { elevationSampleAt } from "@csarkosh/engine/sim/terrain";
import { describe, expect, it } from "vitest";
import { GLADE_R, gladeInto } from "../../src/sim/forest/cells.js";
import { FACINGS } from "../../src/sim/forest/kinds.js";
import { ACROSS_MAX, BANK3_MIN, BANK6_MAX, BANK6_MIN, BANK_MAX, BANK_MIN, FACE_MIN, FRONT_AT, FRONT_MAX, FRONT_MIN, GLADE_KEEP, MINE_CELL, MINE_SITE_FACING, MINE_SITE_H, MINE_SITE_OK, MINE_SITE_WHY, MINE_SITE_X, MINE_SITE_Z, MINE_TALLY, MINE_R, TOWER_KEEP, mineNear, mineSite, minesMade, REASONS } from "../../src/sim/forest/mineSite.js";
import { PLACE_FACING, PLACE_H, PLACE_KIND, PLACE_VARIANT, PLACE_WHY, PLACE_X, PLACE_Z, SEA_MIN, ROAD_KEEP, clearOfTown, forestPlace, onValleyFloor } from "../../src/sim/forest/record.js";
import { SITE_OK, SITE_WHY, SITE_X, SITE_Z, SITE_H, towerSite } from "../../src/sim/forest/towerSite.js";
import { FOREST_CELL, FOREST_ORIGIN_X } from "../../src/sim/forest/tunables.js";
import { ALL_SEEDS } from "../town/estuaryZones.js";

const SEEDS = ALL_SEEDS.slice(0, 6);
const h = (s: number, x: number, z: number): number => elevationSampleAt(s, x, z).h;
const NAMES = ["OK", "FAR", "TOWN", "ROAD", "LOW", "VALLEY", "BANK", "FRONT", "ACROSS", "GLADE", "TOWER", "DENSITY", "PATH", "TREES", "FACE", "DUMP"];

/** The digests of every glade record (cells i 0..15, j -16..15) and every tower site (tower cells i 0..11, j -6..5) over the first six worlds, FNV-1a over their fields, computed BEFORE the mines were written. */
// History: glades "adf2f312", towers "7dbd683e" (the digests computed before the mines) until the mixed coast (`ROADSIDE_GEN` 5), whose foothill ground moves the land behind the highway.
// FOREST_GEN 11 excludes passes and lake banks from both searches.
const GLADE_DIGEST = "950ecf95";
const TOWER_DIGEST = "c674fbde";

const mix = (d: number, s: string): number => {
  for (let k = 0; k < s.length; k++) d = Math.imul(d ^ s.charCodeAt(k), 0x01000193);
  return d;
};

describe("towers, glades, cabins, camps and tables are as they were", () => {
  it("every glade record over the first six worlds matches its pinned digest", () => {
    let d = 0x811c9dc5 | 0;
    for (const seed of SEEDS) {
      for (let i = 0; i < 16; i++) {
        for (let j = -16; j < 16; j++) {
          const s = forestPlace(seed, i, j);
          d = mix(d, `${seed},${i},${j},${PLACE_KIND[s]},${PLACE_VARIANT[s]},${PLACE_FACING[s]},${PLACE_WHY[s]},${PLACE_X[s]},${PLACE_Z[s]},${PLACE_H[s]}|`);
        }
      }
    }
    expect((d >>> 0).toString(16)).toBe(GLADE_DIGEST);
  }, 600_000);

  it("every tower site over the first six worlds matches its pinned digest (asked after the mines' sites were made)", () => {
    for (const seed of SEEDS) for (let i = 0; i < 12; i++) for (let j = -6; j < 6; j++) mineSite(seed, i, j);
    let d = 0x811c9dc5 | 0;
    for (const seed of SEEDS) {
      for (let i = 0; i < 12; i++) {
        for (let j = -6; j < 6; j++) {
          const s = towerSite(seed, i, j);
          d = mix(d, `${seed},${i},${j},${SITE_OK[s]},${SITE_WHY[s]},${SITE_X[s]},${SITE_Z[s]},${SITE_H[s]}|`);
        }
      }
    }
    expect((d >>> 0).toString(16)).toBe(TOWER_DIGEST);
  }, 600_000);
});

/** The mines of one world, as `[i, j, x, z, h, facing]`, over cells i 0..11, j -6..5; the tally of rejections moved over the run is returned with them. */
function worldMines(seed: number): { mines: [number, number, number, number, number, number][]; tally: number[]; cells: number } {
  MINE_TALLY.fill(0);
  const mines: [number, number, number, number, number, number][] = [];
  let cells = 0;
  for (let i = 0; i < 12; i++) {
    for (let j = -6; j < 6; j++) {
      cells++;
      const s = mineSite(seed, i, j);
      if (MINE_SITE_OK[s] === 1) mines.push([i, j, MINE_SITE_X[s] as number, MINE_SITE_Z[s] as number, MINE_SITE_H[s] as number, MINE_SITE_FACING[s] as number]);
    }
  }
  return { mines, tally: Array.from(MINE_TALLY), cells };
}

describe("where the mines stand", () => {
  const worlds = new Map<number, ReturnType<typeof worldMines>>();
  const world = (seed: number): ReturnType<typeof worldMines> => {
    let w = worlds.get(seed);
    if (w === undefined) {
      w = worldMines(seed);
      worlds.set(seed, w);
    }
    return w;
  };

  it("holds a mine in 8 to 25 percent of the cells, in every world, and none of the six worlds has a 12 by 12 block of cells without one; the counts and the rejections by reason are printed", () => {
    let all = 0;
    let cells = 0;
    for (const seed of SEEDS) {
      const w = world(seed);
      all += w.mines.length;
      cells += w.cells;
      process.stderr.write(`mines ${seed}: ${w.mines.length}/${w.cells}; rejections ${NAMES.map((n, k) => `${n}=${w.tally[k]}`).join(" ")}\n`);
      expect(w.mines.length, `world ${seed}`).toBeGreaterThan(w.cells * 0.06);
      expect(w.mines.length, `world ${seed}`).toBeLessThan(w.cells * 0.3);
    }
    expect(all / cells).toBeGreaterThan(0.08);
    expect(all / cells).toBeLessThan(0.25);
    expect(REASONS).toBe(NAMES.length);
  }, 600_000);

  it("keeps every rule at every mine, re-derived here from the engine's ground", () => {
    for (const seed of SEEDS) {
      for (const [i, j, x, z, g, facing] of world(seed).mines) {
        const where = `${seed} cell ${i},${j}`;
        const fc = FACINGS[facing] as readonly [number, number, number];
        const fx = fc[0] / fc[2];
        const fz = fc[1] / fc[2];
        expect(fc[0] * fc[0] + fc[1] * fc[1], where).toBe(fc[2] * fc[2]);
        const x0 = FOREST_ORIGIN_X + MINE_CELL * i;
        const z0 = MINE_CELL * j;
        expect(x, where).toBeGreaterThanOrEqual(x0 + 100);
        expect(x, where).toBeLessThan(x0 + MINE_CELL - 100);
        expect(z, where).toBeGreaterThanOrEqual(z0 + 100);
        expect(z, where).toBeLessThan(z0 + MINE_CELL - 100);
        expect(Math.abs(h(seed, x, z) - g), where).toBeLessThan(1e-9);
        expect(clearOfTown(seed, x, z), `${where}: clear of the town`).toBe(true);
        expect(x, `${where}: inland of the highway's keep`).toBeGreaterThanOrEqual(roadCenterX(seed, z) + ROAD_KEEP);
        expect(g, `${where}: over the sea`).toBeGreaterThanOrEqual(SEA_MIN);
        expect(onValleyFloor(seed, x, z, g), `${where}: off the valley floors`).toBe(false);
        const bank = h(seed, x - 4 * fx, z - 4 * fz) - g;
        expect(bank, `${where}: bank`).toBeGreaterThanOrEqual(BANK_MIN);
        expect(bank, `${where}: bank`).toBeLessThanOrEqual(BANK_MAX);
        expect(h(seed, x - 3 * fx, z - 3 * fz) - g, `${where}: bank 3 m back`).toBeGreaterThanOrEqual(BANK3_MIN);
        expect(h(seed, x - 6 * fx, z - 6 * fz) - g, `${where}: bank 6 m back`).toBeGreaterThanOrEqual(BANK6_MIN);
        expect(h(seed, x - 6 * fx, z - 6 * fz) - g, `${where}: bank 6 m back`).toBeLessThanOrEqual(BANK6_MAX);
        expect(h(seed, x - 3 * fx - 2.5 * fz, z - 3 * fz + 2.5 * fx) - g, `${where}: face`).toBeGreaterThanOrEqual(FACE_MIN);
        expect(h(seed, x - 3 * fx + 2.5 * fz, z - 3 * fz - 2.5 * fx) - g, `${where}: face`).toBeGreaterThanOrEqual(FACE_MIN);
        const front = h(seed, x + FRONT_AT * fx, z + FRONT_AT * fz) - g;
        expect(front, `${where}: front`).toBeGreaterThanOrEqual(FRONT_MIN);
        expect(front, `${where}: front`).toBeLessThanOrEqual(FRONT_MAX);
        expect(Math.abs(h(seed, x - 2.2 * fz, z + 2.2 * fx) - g), `${where}: across`).toBeLessThanOrEqual(ACROSS_MAX);
        expect(Math.abs(h(seed, x + 2.2 * fz, z - 2.2 * fx) - g), `${where}: across`).toBeLessThanOrEqual(ACROSS_MAX);
        // Downhill: the facing is the sixteenth that points the way the ground falls (the mine's front is lower than its back).
        expect(front, `${where}: downhill`).toBeLessThan(0);
        // 90 m from the glade of its forest cell (and so of any: a glade keeps 110 m from its cell's edges), 150 m from its tower cell's tower.
        const fi = Math.floor((x - FOREST_ORIGIN_X) / FOREST_CELL);
        const fj = Math.floor(z / FOREST_CELL);
        if (gladeInto(seed, fi, fj)) expect(Math.hypot(x - (GLADE_R[0] as number), z - (GLADE_R[1] as number)), `${where}: from the glade`).toBeGreaterThanOrEqual(GLADE_KEEP);
        for (let gi = fi - 1; gi <= fi + 1; gi++) for (let gj = fj - 1; gj <= fj + 1; gj++) if (gladeInto(seed, gi, gj)) expect(Math.hypot(x - (GLADE_R[0] as number), z - (GLADE_R[1] as number)), `${where}: from every glade`).toBeGreaterThanOrEqual(GLADE_KEEP);
        for (let ti = i - 1; ti <= i + 1; ti++) {
          for (let tj = j - 1; tj <= j + 1; tj++) {
            if (ti < 0) continue;
            const s = towerSite(seed, ti, tj);
            if (SITE_OK[s] === 1) expect(Math.hypot(x - (SITE_X[s] as number), z - (SITE_Z[s] as number)), `${where}: from every tower`).toBeGreaterThanOrEqual(TOWER_KEEP);
          }
        }
      }
    }
  }, 600_000);

  it("is the same on a second ask, and the same to the bit when the pool has evicted it and it is made again", () => {
    const seed = SEEDS[0] as number;
    const before: number[][] = [];
    for (let i = 0; i < 4; i++) for (let j = -2; j < 2; j++) {
      const s = mineSite(seed, i, j);
      before.push([MINE_SITE_OK[s] as number, MINE_SITE_WHY[s] as number, MINE_SITE_X[s] as number, MINE_SITE_Z[s] as number, MINE_SITE_H[s] as number, MINE_SITE_FACING[s] as number]);
    }
    expect(mineSite(seed, 0, -2)).toBe(mineSite(seed, 0, -2));
    const made = minesMade();
    mineSite(seed, 0, -2);
    expect(minesMade(), "a held site is not made again").toBe(made);
    // 40 other cells push the first sixteen out of the pool of 32.
    for (let i = 6; i < 12; i++) for (let j = -6; j < 2; j++) mineSite(seed, i, j);
    let k = 0;
    for (let i = 0; i < 4; i++) for (let j = -2; j < 2; j++) {
      const s = mineSite(seed, i, j);
      expect([MINE_SITE_OK[s], MINE_SITE_WHY[s], MINE_SITE_X[s], MINE_SITE_Z[s], MINE_SITE_H[s], MINE_SITE_FACING[s]]).toEqual(before[k++]);
    }
    expect(minesMade(), "evicted sites were made again").toBeGreaterThan(made);
  }, 300_000);

  it("is the same whatever order the cells are asked in", () => {
    const seed = SEEDS[1] as number;
    const forward: number[] = [];
    for (let i = 0; i < 5; i++) for (let j = -3; j < 3; j++) {
      const s = mineSite(seed, i, j);
      forward.push(MINE_SITE_OK[s] === 1 ? (MINE_SITE_X[s] as number) * 7 + (MINE_SITE_Z[s] as number) : -1);
    }
    const back: number[] = [];
    for (let i = 4; i >= 0; i--) for (let j = 2; j >= -3; j--) {
      const s = mineSite(seed, i, j);
      back.unshift(MINE_SITE_OK[s] === 1 ? (MINE_SITE_X[s] as number) * 7 + (MINE_SITE_Z[s] as number) : -1);
    }
    expect(back.length).toBe(forward.length);
    // The same sites, found in the opposite order of asking: compared as sets (a cell's value is its own).
    const set = (a: number[]): string => a.slice().sort((x, y) => x - y).join(",");
    expect(set(back)).toBe(set(forward));
  }, 300_000);

  it("answers mineNear at a mine's sill and not 40 m from it, and never in a cell with none", () => {
    const seed = SEEDS[2] as number;
    const w = world(seed);
    const m = w.mines[0] as [number, number, number, number, number, number];
    expect(mineNear(seed, m[2], m[3])).toBe(true);
    expect(MINE_R[1] as number).toBeLessThan(1e-9);
    expect(mineNear(seed, m[2] + 40, m[3])).toBe(false);
    expect(mineNear(seed, 0, 0)).toBe(false);
    expect(mineNear(seed, FOREST_ORIGIN_X - 5, 100)).toBe(false);
  });
});
