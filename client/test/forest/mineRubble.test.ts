/**
 * The broken rock banked at the mine's walls (`game/forest/mineInside/rubble.ts`), in twelve open mines of two seeds: every vertex of it lies within half a metre of a wall's face (and no deeper into the rock than the wall is pushed), none stands over 0.4 m, it lies along at least
 * half of the wall sides, none lies in the mouth's reach, the same input builds the same bank, and no two cells' banks match.
 */
import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { minePlan, type MinePlan } from "../../src/sim/forest/mine.js";
import { MINE_SITE_OK, mineSite } from "../../src/sim/forest/mineSite.js";
import { MAZE_CELL, MAZE_COLS, MAZE_ROWS, isOpen, mineMaze, type MineMaze } from "../../src/sim/forest/mineMaze.js";
import { MOUTH_REACH } from "../../src/sim/forest/mineFittings.js";
import type { InsideRoom } from "../../src/sim/inside/rooms.js";
import { mineRoomOf, minePlaceOf } from "../../src/sim/inside/mineRooms.js";
import { mineInsideMesh, type MineInsideMesh } from "../../src/game/forest/mineInside/geometry.js";
import { BANK_HIGH, BANK_REACH } from "../../src/game/forest/mineInside/rubble.js";

const SEEDS = [7, 20261121];
const TOL = 0.003;
/** How far the rock's wall is pushed into itself at most (`geometry.ts`'s `PUSH_MAX`): rubble may sink this far into it. */
const PUSH = 0.55;

type Mine = { room: InsideRoom; plan: MinePlan; maze: MineMaze };

function openMines(count: number): Mine[] {
  const out: Mine[] = [];
  for (const seed of SEEDS) {
    let n = 0;
    for (let mj = -12; mj < 12 && n < count / 2; mj++) {
      for (let mi = 0; mi < 24 && n < count / 2; mi++) {
        if (MINE_SITE_OK[mineSite(seed, mi, mj)] !== 1) continue;
        const plan = minePlan(seed, mi, mj);
        if (plan === null || plan.closure !== 0) continue;
        const room = mineRoomOf(seed, minePlaceOf(mi, mj));
        if (room === undefined) continue;
        const maze = mineMaze(seed, plan.hash);
        if (maze.open < 75) continue;
        out.push({ room, plan, maze });
        n++;
      }
    }
  }
  return out;
}

const MINES = openMines(12);
const BUILT: MineInsideMesh[] = MINES.map((m) => mineInsideMesh(m.room, m.maze, m.plan));
const SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;

type P = { s: number; y: number; d: number };
/** The vertices of a mine's rubble, in the room's frame. */
function rubbleOf(m: Mine, b: MineInsideMesh): P[] {
  const { room } = m;
  const a = b.arrays;
  const out: P[] = [];
  for (let i = b.rubble.first; i < b.rubble.first + b.rubble.count; i++) {
    const x = (a.positions[i * 3] as number) - room.ox;
    const z = (a.positions[i * 3 + 2] as number) - room.oz;
    out.push({ s: x * room.tx + z * room.tz, y: (a.positions[i * 3 + 1] as number) - room.floorY, d: -(x * room.nx + z * room.nz) });
  }
  return out;
}

/** How far a point is in from a cell's wall side `(ns, nd)` (negative: into the rock). */
const depthIn = (col: number, r: number, ns: number, nd: number, p: P): number => MAZE_CELL / 2 - ((p.s - (col + 0.5) * MAZE_CELL) * ns + (p.d - (r + 0.5) * MAZE_CELL) * nd);

describe("the mine's rubble", () => {
  it("lies within half a metre of a wall's face, no nearer the middle of a passage, and no higher than 0.4 m", () => {
    BUILT.forEach((b, k) => {
      const m = MINES[k] as Mine;
      const pts = rubbleOf(m, b);
      expect(pts.length, `mine ${k}`).toBeGreaterThan(0);
      for (const p of pts) {
        expect(p.y, `mine ${k}`).toBeLessThanOrEqual(BANK_HIGH + 0.05);
        expect(p.y, `mine ${k}`).toBeGreaterThanOrEqual(-0.02 - TOL);
        // Within reach of some wall side of an open cell, along it (half a metre past its ends at most) and in from its face by 0 to 0.5 m (out to the wall's push into the rock).
        let ok = false;
        const c0 = Math.floor(p.s / MAZE_CELL);
        const r0 = Math.floor(p.d / MAZE_CELL);
        for (let dr = -1; dr <= 1 && !ok; dr++) {
          for (let dc = -1; dc <= 1 && !ok; dc++) {
            const col = c0 + dc;
            const r = r0 + dr;
            if (!isOpen(m.maze, col, r)) continue;
            for (const [ns, nd] of SIDES) {
              if (isOpen(m.maze, col + ns, r + nd)) continue;
              const t = depthIn(col, r, ns, nd, p);
              const along = abs0((p.s - (col + 0.5) * MAZE_CELL) * -nd + (p.d - (r + 0.5) * MAZE_CELL) * ns);
              if (t <= BANK_REACH + TOL && t >= -PUSH - TOL && along <= MAZE_CELL / 2 + 0.5) ok = true;
            }
          }
        }
        expect(ok, `mine ${k} vertex at ${p.s.toFixed(2)}, ${p.y.toFixed(2)}, ${p.d.toFixed(2)}`).toBe(true);
        // Inside an open cell it is never nearer the cell's middle line than half the passage less 0.5 m.
        if (isOpen(m.maze, c0, r0)) {
          const mid = Math.max(Math.abs(p.s - (c0 + 0.5) * MAZE_CELL), Math.abs(p.d - (r0 + 0.5) * MAZE_CELL));
          expect(mid, `mine ${k} vertex at ${p.s.toFixed(2)}, ${p.d.toFixed(2)}`).toBeGreaterThanOrEqual(MAZE_CELL / 2 - BANK_REACH - TOL);
        }
      }
    });
  });

  it("banks along at least half of the wall sides, and none in the mouth's reach", () => {
    BUILT.forEach((b, k) => {
      const m = MINES[k] as Mine;
      const near = Math.min(m.maze.haulage.length, Math.floor(MOUTH_REACH / MAZE_CELL));
      const mouth = new Set<number>();
      for (let q = 0; q < near; q++) mouth.add(m.maze.haulage[q] as number);
      const banked = new Set<number>();
      for (const p of rubbleOf(m, b)) {
        const col = Math.floor(p.s / MAZE_CELL);
        const r = Math.floor(p.d / MAZE_CELL);
        expect(p.d, `mine ${k}: nothing out in the sleeve`).toBeGreaterThan(0);
        expect(mouth.has(r * MAZE_COLS + col), `mine ${k}: rubble in the mouth's reach at ${p.s.toFixed(2)}, ${p.d.toFixed(2)}`).toBe(false);
        if (!isOpen(m.maze, col, r)) continue;
        SIDES.forEach(([ns, nd], q) => {
          if (isOpen(m.maze, col + ns, r + nd)) return;
          const t = depthIn(col, r, ns, nd, p);
          if (t >= 0 && t <= BANK_REACH) banked.add((r * MAZE_COLS + col) * 4 + q);
        });
      }
      let sides = 0;
      for (let r = 0; r < MAZE_ROWS; r++) {
        for (let col = 0; col < MAZE_COLS; col++) {
          if (!isOpen(m.maze, col, r) || mouth.has(r * MAZE_COLS + col)) continue;
          for (const [ns, nd] of SIDES) if (!isOpen(m.maze, col + ns, r + nd)) sides++;
        }
      }
      expect(banked.size, `mine ${k}: ${banked.size} of ${sides} sides`).toBeGreaterThanOrEqual(sides / 2);
    });
  });

  it("is the same for the same input, and differs from one cell to the next", () => {
    const m = MINES[0] as Mine;
    const b = BUILT[0] as MineInsideMesh;
    const again = mineInsideMesh(m.room, m.maze, m.plan);
    expect(again.rubble).toEqual(b.rubble);
    const a0 = b.arrays.positions.subarray(b.rubble.first * 3, (b.rubble.first + b.rubble.count) * 3);
    const a1 = again.arrays.positions.subarray(b.rubble.first * 3, (b.rubble.first + b.rubble.count) * 3);
    expect(Buffer.from(a1.buffer, a1.byteOffset, a1.byteLength).equals(Buffer.from(a0.buffer, a0.byteOffset, a0.byteLength))).toBe(true);
    // The bank of each cell, as its vertices in the cell's own frame, in order: no two are alike.
    const byCell = new Map<number, string>();
    for (const p of rubbleOf(m, b)) {
      const col = Math.floor(p.s / MAZE_CELL);
      const r = Math.floor(p.d / MAZE_CELL);
      const key = r * MAZE_COLS + col;
      byCell.set(key, `${byCell.get(key) ?? ""}${Math.round((p.s - col * MAZE_CELL) * 1000)},${Math.round(p.y * 1000)},${Math.round((p.d - r * MAZE_CELL) * 1000)};`);
    }
    const banks = [...byCell.values()];
    expect(banks.length).toBeGreaterThan(20);
    expect(new Set(banks).size).toBe(banks.length);
  });
});

function abs0(x: number): number {
  return x < 0 ? -x : x;
}
