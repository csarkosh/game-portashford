/**
 * The mine's solid fittings (`sim/forest/mineFittings.ts`): the ore car, the falls at the caved ends and the chute's trough, one description for the picture and the blocks. Held here: it is deterministic; every fitting is clear of every mark of the room (0.5 m) and of the haulage's
 * first 6 m; the design holds a block of each; a hull is stopped where each is drawn; the car is always placed with a hull's width of floor beside it (a mine with none would show as a null); and the drawn car, fall and trough cover their blocks (to 15 cm, and not
 * more than 40 cm over) on twelve mines. That every chamber and the deepest place are still reached by the hull's flood with these blocks in is `inside/mineRooms.test.ts`'s flood.
 */
import "../../src/terrain.js";
import { PLAYER_HALF } from "@csarkosh/engine/sim/constants";
import { describe, expect, it } from "vitest";
import { minePlan, type MinePlan } from "../../src/sim/forest/mine.js";
import { MINE_SITE_OK, mineSite } from "../../src/sim/forest/mineSite.js";
import { CAVED, MAZE_CELL, MAZE_COLS, MAZE_ROWS, mineMaze, type MineMaze } from "../../src/sim/forest/mineMaze.js";
import { MARK_CLEAR, MOUTH_REACH, carRect, chuteRect, heapRect, mineFittings, type Rect } from "../../src/sim/forest/mineFittings.js";
import { fitsDesign } from "../../src/sim/inside/designWalk.js";
import type { InsideRoom } from "../../src/sim/inside/rooms.js";
import { mineRoomOf, minePlaceOf } from "../../src/sim/inside/mineRooms.js";
import { mineInsideMesh } from "../../src/game/forest/mineInside/geometry.js";

const SEEDS = [7, 20261121];

type Mine = { seed: number; room: InsideRoom; plan: MinePlan; maze: MineMaze };

function openMines(per: number): Mine[] {
  const out: Mine[] = [];
  for (const seed of SEEDS) {
    let n = 0;
    for (let mj = -12; mj < 12 && n < per; mj++) {
      for (let mi = 0; mi < 24 && n < per; mi++) {
        if (MINE_SITE_OK[mineSite(seed, mi, mj)] !== 1) continue;
        const plan = minePlan(seed, mi, mj);
        if (plan === null || plan.closure !== 0) continue;
        const room = mineRoomOf(seed, minePlaceOf(mi, mj));
        if (room === undefined) continue;
        out.push({ seed, room, plan, maze: mineMaze(seed, plan.hash) });
        n++;
      }
    }
  }
  return out;
}

const MINES = openMines(20);
const TWELVE = openMines(6);

const rectsOf = (m: Mine): Rect[] => {
  const f = mineFittings(m.maze, m.plan.hash);
  const out: Rect[] = [];
  if (f.car !== null) out.push(carRect(f.car));
  for (const h of f.heaps) out.push(heapRect(h));
  if (f.chute !== null) out.push(chuteRect(f.chute));
  return out;
};

const dist = (r: Rect, s: number, d: number): number => Math.hypot(Math.max(r.s0 - s, 0, s - r.s1), Math.max(r.d0 - d, 0, d - r.d1));

describe("a mine's fittings", () => {
  it("has forty mines, each with a car, a chute and a heap for every caved end", () => {
    expect(MINES.length).toBe(40);
    for (const m of MINES) {
      const f = mineFittings(m.maze, m.plan.hash);
      let caved = 0;
      for (let i = 0; i < MAZE_COLS * MAZE_ROWS; i++) if (m.maze.kind[i] === CAVED) caved++;
      expect(f.car, `${m.seed} car`).not.toBeNull();
      expect(f.chute, `${m.seed} chute`).not.toBeNull();
      expect(f.heaps.length).toBe(caved);
      for (const h of f.heaps) {
        expect(h.depth).toBeGreaterThanOrEqual(1.6);
        expect(h.depth).toBeLessThan(h.straight ? 2.2 : 1.95);
      }
    }
  });

  it("is the same each time asked", () => {
    for (const m of MINES) expect(JSON.stringify(mineFittings(m.maze, m.plan.hash))).toBe(JSON.stringify(mineFittings(m.maze, m.plan.hash)));
  });

  it("holds a block of each in the design", () => {
    for (const m of MINES) {
      const f = mineFittings(m.maze, m.plan.hash);
      const blocks = m.room.design.blocks;
      const has = (r: Rect): boolean => blocks.some((b) => b.s >= r.s0 - 1e-9 && b.s <= r.s1 + 1e-9 && b.d >= r.d0 - 1e-9 && b.d <= r.d1 + 1e-9 && Math.abs(Math.abs(b.ax * (r.s1 - r.s0) + b.ad * (r.d1 - r.d0)) / 2 - b.ha) < 1e-9 && (b.y1 === 0.85 || b.y1 === 3 || b.y1 === 0.9));
      if (f.car !== null) expect(has(carRect(f.car))).toBe(true);
      for (const h of f.heaps) expect(has(heapRect(h))).toBe(true);
      if (f.chute !== null) expect(blocks.some((b) => b.y1 === 0.9)).toBe(true);
    }
  });

  it("keeps the deepest place and every chamber's middle 0.5 m clear of every fitting", () => {
    for (const m of MINES) {
      const marks = m.room.design.marks!;
      for (const r of rectsOf(m)) for (const mk of marks) expect(dist(r, mk.s, mk.d), `${m.seed} ${mk.name}`).toBeGreaterThanOrEqual(MARK_CLEAR);
    }
  });

  it("reaches no block into the first 6 m of the haulage", () => {
    for (const m of MINES) {
      for (let k = 0; k < MOUTH_REACH / MAZE_CELL; k++) {
        const idx = m.maze.haulage[k] as number;
        const c = idx % MAZE_COLS;
        const r = Math.floor(idx / MAZE_COLS);
        for (const b of rectsOf(m)) expect(b.s1 <= c * MAZE_CELL + 1e-6 || b.s0 >= (c + 1) * MAZE_CELL - 1e-6 || b.d1 <= r * MAZE_CELL + 1e-6 || b.d0 >= (r + 1) * MAZE_CELL - 1e-6, `${m.seed} haulage cell ${k}`).toBe(true);
      }
    }
  });

  it("stops a hull where each is drawn, and leaves a hull's width beside the car", () => {
    for (const m of MINES) {
      const f = mineFittings(m.maze, m.plan.hash);
      const design = m.room.design;
      const r = PLAYER_HALF.x;
      const mid = (b: Rect): { s: number; d: number } => ({ s: (b.s0 + b.s1) / 2, d: (b.d0 + b.d1) / 2 });
      const spots = [...f.heaps.map((h) => mid(heapRect(h))), ...(f.car !== null ? [mid(carRect(f.car))] : []), ...(f.chute !== null ? [mid(chuteRect(f.chute))] : [])];
      for (const p of spots) expect(fitsDesign(design, p.s, p.d, 0, r, 0), `${m.seed} ${p.s},${p.d}`).toBe(false);
    }
  });
});

/** A world point in the room's frame. */
const toRoom = (r: InsideRoom, x: number, z: number): { s: number; d: number } => ({ s: (x - r.ox) * r.tx + (z - r.oz) * r.tz, d: -((x - r.ox) * r.nx + (z - r.oz) * r.nz) });

describe("the drawn fittings", () => {
  it("cover their blocks to 15 cm and are not 40 cm over, on twelve mines", () => {
    expect(TWELVE.length).toBe(12);
    for (const m of TWELVE) {
      const mesh = mineInsideMesh(m.room, m.maze, m.plan);
      const f = mineFittings(m.maze, m.plan.hash);
      const pos = mesh.arrays.positions;
      const boxOf = (kind: string, i: number, kneeUp: boolean): Rect | null => {
        let s0 = Infinity, s1 = -Infinity, d0 = Infinity, d1 = -Infinity;
        for (const run of mesh.drawn) {
          if (run.kind !== kind || run.i !== i) continue;
          for (let v = run.first; v < run.first + run.count; v++) {
            if (kneeUp && (pos[v * 3 + 1] as number) - m.room.floorY < 0.25) continue;
            const p = toRoom(m.room, pos[v * 3] as number, pos[v * 3 + 2] as number);
            s0 = Math.min(s0, p.s); s1 = Math.max(s1, p.s); d0 = Math.min(d0, p.d); d1 = Math.max(d1, p.d);
          }
        }
        return s0 === Infinity ? null : { s0, s1, d0, d1 };
      };
      const check = (what: string, drawn: Rect | null, block: Rect): void => {
        expect(drawn, `${m.seed} ${what} drawn`).not.toBeNull();
        const a = drawn as Rect;
        const t = `${m.seed} ${what}`;
        expect(a.s0, t).toBeLessThanOrEqual(block.s0 + 0.15);
        expect(a.s1, t).toBeGreaterThanOrEqual(block.s1 - 0.15);
        expect(a.d0, t).toBeLessThanOrEqual(block.d0 + 0.15);
        expect(a.d1, t).toBeGreaterThanOrEqual(block.d1 - 0.15);
        expect(a.s0, t).toBeGreaterThanOrEqual(block.s0 - 0.4);
        expect(a.s1, t).toBeLessThanOrEqual(block.s1 + 0.4);
        expect(a.d0, t).toBeGreaterThanOrEqual(block.d0 - 0.4);
        expect(a.d1, t).toBeLessThanOrEqual(block.d1 + 0.4);
      };
      if (f.car !== null) check("car", boxOf("car", 0, false), carRect(f.car));
      f.heaps.forEach((h, i) => check("heap " + i, boxOf("heap", i, true), heapRect(h)));
      if (f.chute !== null) check("trough", boxOf("chute", 0, false), chuteRect(f.chute));
    }
  }, 120_000);
});
