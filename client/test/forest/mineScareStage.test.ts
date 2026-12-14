/**
 * Where the mine's scare can happen (`game/forest/mineScare/stage.ts`): three lamps (lit or dead) ahead on one straight run, the hit's 6 to 10 m off, the next lit lamp beyond it the nearer place and the one beyond that the far place; never a dead lamp, never behind the player,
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
  // Lamps every 6 m along x, indices 0 to 8 at 0 to 48: any of them may be one of the creature's places (a dead one comes on with it).
  const row = lampsAt([0, 6, 12, 18, 24, 30, 36, 42, 48]);

  it("gives the three lamps of a straight run ahead: far, nearer, hit", () => {
    // The player at x = -8 facing +x: the lamp at 0 is 8 m off, then 6 and 12.
    expect(scareStage(row, -8, 0, 1, 0, OUT)).toBe(true);
    expect(Array.from(OUT)).toEqual([2, 1, 0]);
  });

  it("starts from the next lamp when the first is under 6 m, and finds none where the gap falls between", () => {
    // At x = -4 the lamp at 0 is 4 m off (too near) and the one at 6 is 10 m off.
    expect(scareStage(row, -4, 0, 1, 0, OUT)).toBe(true);
    expect(Array.from(OUT)).toEqual([3, 2, 1]);
    // At x = 7 the lamp at 12 is 5 m off and the one at 18 is 11 m off: none in the window.
    expect(scareStage(row, 7, 0, 1, 0, OUT)).toBe(false);
    expect(scareStage(row, 9, 0, 1, 0, OUT)).toBe(true);
    expect(Array.from(OUT)).toEqual([5, 4, 3]);
  });

  it("works along the list the other way, when the player faces down it", () => {
    expect(scareStage(row, 56, 0, -1, 0, OUT)).toBe(true);
    expect(Array.from(OUT)).toEqual([6, 7, 8]);
  });

  it("is false for a run behind the player", () => {
    expect(scareStage(row, -8, 0, -1, 0, OUT)).toBe(false);
    expect(scareStage(row, 60, 0, 1, 0, OUT)).toBe(false);
  });

  it("is false when a lamp is not straight ahead (more than about 37 degrees off the facing)", () => {
    expect(scareStage(row, -8, 0, 0, 1, OUT)).toBe(false);
    const c = Math.SQRT1_2;
    expect(scareStage(row, -8, 0, c, c, OUT)).toBe(false);
    expect(scareStage(row, -8, 0, Math.cos(0.5236), Math.sin(0.5236), OUT)).toBe(true);
  });

  it("is false for a run that turns: the middle lamp off the line", () => {
    const bent = lampsAt([0, 6, 12, 18, 24], [0, 2, 0, 0, 0]);
    expect(scareStage(bent, -8, 0, 1, 0, OUT)).toBe(false);
    const nearly = lampsAt([0, 6, 12, 18, 24], [0, 0.4, 0, 0, 0]);
    expect(scareStage(nearly, -8, 0, 1, 0, OUT)).toBe(true);
    const off = lampsAt([0, 6, 12, 18, 24], [0, 0.7, 0, 0, 0]);
    expect(scareStage(off, -8, 0, 1, 0, OUT)).toBe(false);
  });

  it("may choose a dead lamp (an odd one), which then burns while the creature stands under it", () => {
    expect(scareStage(row, -4, 0, 1, 0, OUT)).toBe(true);
    expect(Array.from(OUT).some((i) => i % 2 === 1)).toBe(true);
  });

  it("is false for too short a run, and for no lamps", () => {
    expect(scareStage(lampsAt([0, 6]), -8, 0, 1, 0, OUT)).toBe(false);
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
