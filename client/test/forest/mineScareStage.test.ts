/**
 * Where the mine's scare can happen (`game/forest/mineScare/stage.ts`): three lit lamps ahead on one straight run, the hit's 6 to 10 m off, the next lit lamp beyond it the nearer place and the one beyond that the far place; never a dead lamp, never behind the player,
 * never round a bend. Then over the real mines of world seeds 1 to 40: how many can host it for some player standing in the haulage.
 */
import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { scareStage } from "../../src/game/forest/mineScare/stage.js";
import { minePlan } from "../../src/sim/forest/mine.js";
import { MINE_SITE_OK, mineSite } from "../../src/sim/forest/mineSite.js";
import { MAZE_CELL, MAZE_COLS, MOUTH_COL, mineMaze } from "../../src/sim/forest/mineMaze.js";
import { mineRoomOf, minePlaceOf } from "../../src/sim/inside/mineRooms.js";
import { mineInsideMesh } from "../../src/game/forest/mineInside/geometry.js";

const OUT = new Int32Array(3);
/** Lamps along x at these places (z 0), every second one dead: a dead lamp is put at the given place too, on the same line. */
const lampsAt = (xs: readonly number[], zs?: readonly number[]): { x: number; y: number; z: number }[] => xs.map((x, i) => ({ x, y: 3, z: zs ? (zs[i] as number) : 0 }));

describe("the scare's stage, on made-up lamps", () => {
  // Lamps every 6 m along x: indices 0, 2, 4, 6 are lit at 0, 12, 24, 36 and the odd ones are dead between them.
  const row = lampsAt([0, 6, 12, 18, 24, 30, 36, 42, 48]);

  it("gives the three lit lamps of a straight run ahead: far, nearer, hit", () => {
    // The player at x = -8 facing +x: the lamp at 0 is 8 m off, 12 is the next lit lamp and 24 the one beyond.
    expect(scareStage(row, -8, 0, 1, 0, OUT)).toBe(true);
    expect(Array.from(OUT)).toEqual([4, 2, 0]);
  });

  it("starts from the next lit lamp when the first is under 6 m", () => {
    expect(scareStage(row, -4, 0, 1, 0, OUT)).toBe(false);
    // Player at x = 7: the lamp at 12 is 5 m off (too near), the one at 24 is 17 m off (too far): nothing; at x = 15 the one at 24 is 9 m off.
    expect(scareStage(row, 7, 0, 1, 0, OUT)).toBe(false);
    expect(scareStage(row, 15, 0, 1, 0, OUT)).toBe(true);
    expect(Array.from(OUT)).toEqual([8, 6, 4]);
    // At x = 1 the lamp at 0 is behind, the one at 12 is 11 m off: no stage; at x = 3 it is 9 m off and the run is 12, 24, 36.
    expect(scareStage(row, 1, 0, 1, 0, OUT)).toBe(false);
    expect(scareStage(row, 3, 0, 1, 0, OUT)).toBe(true);
    expect(Array.from(OUT)).toEqual([6, 4, 2]);
  });

  it("works along the list the other way, when the player faces down it", () => {
    expect(scareStage(row, 56, 0, -1, 0, OUT)).toBe(true);
    // Lit lamps are indices 0, 2, 4, 6, 8: from the right the hit lamp is index 8 (48 m, 8 m off), then 6 (36) and 4 (24).
    expect(Array.from(OUT)).toEqual([4, 6, 8]);
  });

  it("is false for a run behind the player", () => {
    expect(scareStage(row, -8, 0, -1, 0, OUT)).toBe(false);
    expect(scareStage(row, 20, 0, -1, 0, OUT)).toBe(false);
  });

  it("is false when a lamp is not straight ahead (more than about 37 degrees off the facing)", () => {
    expect(scareStage(row, -8, 0, 0, 1, OUT)).toBe(false);
    const c = Math.SQRT1_2;
    expect(scareStage(row, -8, 0, c, c, OUT)).toBe(false);
    // 30 degrees off still counts on a run wide enough: facing 30 degrees from +x, the first lamp 8 m off along x is at cos 30 = 0.87 > 0.8, but the far lamps at 24 m are too (the same ratio).
    expect(scareStage(row, -8, 0, Math.cos(0.5236), Math.sin(0.5236), OUT)).toBe(true);
  });

  it("is false for a run that turns: the third lamp off the line", () => {
    const bent = lampsAt([0, 6, 12, 18, 24], [0, 0, 0, 0, 2]);
    expect(scareStage(bent, -8, 0, 1, 0, OUT)).toBe(false);
    // Within half a metre it still counts.
    const nearly = lampsAt([0, 6, 12, 18, 24], [0, 0, 0.4, 0, 0]);
    expect(scareStage(nearly, -8, 0, 1, 0, OUT)).toBe(true);
    const off = lampsAt([0, 6, 12, 18, 24], [0, 0, 0.7, 0, 0]);
    expect(scareStage(off, -8, 0, 1, 0, OUT)).toBe(false);
  });

  it("never chooses a dead lamp: a dead lamp at a good place beside the lit ones is passed over", () => {
    // Index 1 (dead) stands 7 m ahead, but only the even ones can be the hit's; with the lit ones too near and too far there is no stage.
    const l = lampsAt([3, 7, 14, 30, 40]);
    expect(scareStage(l, 0, 0, 1, 0, OUT)).toBe(false);
    // The same, with the lit ones where they should be: the chosen indices are all even.
    expect(scareStage(row, -8, 0, 1, 0, OUT)).toBe(true);
    for (const i of OUT) expect(i % 2).toBe(0);
    expect(scareStage(row, 15, 0, 1, 0, OUT)).toBe(true);
    for (const i of OUT) expect(i % 2).toBe(0);
  });

  it("is false for too short a run, and for no lamps", () => {
    expect(scareStage(lampsAt([0, 6, 12, 18]), -8, 0, 1, 0, OUT)).toBe(false);
    expect(scareStage([], 0, 0, 1, 0, OUT)).toBe(false);
  });
});

describe("the scare's stage, in the real mines", () => {
  /** The first open mine of a world seed, as the geometry's test finds them. */
  function firstMine(seed: number) {
    for (let mj = -12; mj < 12; mj++) {
      for (let mi = 0; mi < 24; mi++) {
        if (MINE_SITE_OK[mineSite(seed, mi, mj)] !== 1) continue;
        const plan = minePlan(seed, mi, mj);
        if (plan === null || plan.closure !== 0) continue;
        const room = mineRoomOf(seed, minePlaceOf(mi, mj));
        if (room === undefined) continue;
        const maze = mineMaze(seed, plan.hash);
        if (maze.open < 75) continue;
        return { room, plan, maze };
      }
    }
    return null;
  }

  it("lets at least half of the mines of world seeds 1 to 40 host it, for some player at the mouth or in the haulage", () => {
    let mines = 0;
    let hosting = 0;
    let atMouth = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const m = firstMine(seed);
      if (m === null) continue;
      mines++;
      const { room, maze } = m;
      const lamps = mineInsideMesh(room, maze, m.plan).lamps;
      const world = (c: number, r: number): { x: number; z: number } => {
        const s = (c + 0.5) * MAZE_CELL;
        const d = (r + 0.5) * MAZE_CELL;
        return { x: room.ox + room.tx * s - room.nx * d, z: room.oz + room.tz * s - room.nz * d };
      };
      let yes = false;
      // The mouth cell's centre, facing into the mine (towards increasing depth: minus the room's normal).
      const mouth = world(MOUTH_COL, 0);
      if (scareStage(lamps, mouth.x, mouth.z, -room.nx, -room.nz, OUT)) {
        yes = true;
        atMouth++;
      }
      // Every haulage cell's centre, facing along the four axes of the maze (the haulage runs straight in runs).
      for (const idx of maze.haulage) {
        if (yes) break;
        const p = world(idx % MAZE_COLS, Math.floor(idx / MAZE_COLS));
        for (const [fs, fd] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
          const fx = room.tx * fs - room.nx * fd;
          const fz = room.tz * fs - room.nz * fd;
          if (scareStage(lamps, p.x, p.z, fx, fz, OUT)) {
            yes = true;
            break;
          }
        }
      }
      if (yes) hosting++;
    }
    // The figures, for the report: `mines` mines built, `hosting` of them able to host it, `atMouth` of those from the mouth.
    expect(mines, `${hosting} of ${mines} mines host it, ${atMouth} from the mouth`).toBeGreaterThanOrEqual(30);
    expect(hosting, `${hosting} of ${mines} mines host it, ${atMouth} from the mouth`).toBeGreaterThanOrEqual(mines / 2);
  });
});
