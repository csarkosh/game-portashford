import "../../src/terrain.js";
import { PLAYER_HALF } from "@csarkosh/engine/sim/constants";
import { elevationSampleAt } from "@csarkosh/engine/sim/terrain";
import { describe, expect, it } from "vitest";
import { CLOSURE_F, minePlan, type MinePlan } from "../../src/sim/forest/mine.js";
import { MINE_CELL, mineSite, MINE_SITE_OK } from "../../src/sim/forest/mineSite.js";
import { FOREST_ORIGIN_X } from "../../src/sim/forest/tunables.js";
import { MAZE_CELL, MAZE_COLS, MOUTH_COL, isOpen, mineMaze } from "../../src/sim/forest/mineMaze.js";
import { MINE_BOX, cellS } from "../../src/sim/inside/designs/mine.js";
import { DOOR_HEIGHT, DOOR_OUT, fromRoom, inRoom, type InsideRoom } from "../../src/sim/inside/rooms.js";
import { MINE_LIFT, MINE_PLACE, isMinePlace, isMinePlaceId, mineDoorAt, mineRoomCount, mineRoomOf, minePlaceOf, nearestOpenMine, dropMineRooms } from "../../src/sim/inside/mineRooms.js";
import { isVillagePlaceId } from "../../src/sim/inside/villageRooms.js";
import { HULL_RADIUS } from "../../src/sim/town/hull.js";
import { CELL, flood } from "./designHelpers.js";

const SEEDS = [7, 20261121];

type Open = { seed: number; mi: number; mj: number; room: InsideRoom; plan: MinePlan };

/** The first 20 open mines of each seed, walking mine cells round the origin (made once for the file; a room's identity holds only while its seed is the last asked, so tests compare ids). */
function openMines(): Open[] {
  const out: Open[] = [];
  for (const seed of SEEDS) {
    let n = 0;
    for (let mj = -12; mj < 12 && n < 20; mj++) {
      for (let mi = 0; mi < 24 && n < 20; mi++) {
        if (MINE_SITE_OK[mineSite(seed, mi, mj)] !== 1) continue;
        const plan = minePlan(seed, mi, mj);
        if (plan === null || plan.closure !== 0) continue;
        const room = mineRoomOf(seed, minePlaceOf(mi, mj));
        if (room !== undefined) {
          out.push({ seed, mi, mj, room, plan });
          n++;
        }
      }
    }
  }
  return out;
}

const MINES = openMines();

describe("a mine's id", () => {
  it("is well formed, one to one and no village's", () => {
    expect(isMinePlaceId(minePlaceOf(3, -5))).toBe(true);
    expect(isMinePlace(minePlaceOf(3, -5))).toBe(true);
    expect(isVillagePlaceId(minePlaceOf(3, -5))).toBe(false);
    const seen: number[] = [];
    for (let a = -4; a <= 4; a++) for (let b = -4; b <= 4; b++) seen.push(minePlaceOf(a, b));
    expect(new Set(seen).size).toBe(81);
    expect(isMinePlaceId(MINE_PLACE - 1)).toBe(false);
    expect(isMinePlaceId(MINE_PLACE + 0.5)).toBe(false);
    expect(isMinePlaceId(2 ** 32)).toBe(false);
    expect(isMinePlaceId(minePlaceOf(16383, 16383))).toBe(true);
    expect(isMinePlace(255)).toBe(false);
  });
});

describe("the rooms made", () => {
  it("find at least 40 open mines on the two seeds", () => {
    expect(MINES.length).toBe(40);
  });

  it("a gated mine has no room; a cell without a mine has none, and 1,000 such ids make nothing", () => {
    dropMineRooms();
    let gated = 0;
    let none = 0;
    let asked = 0;
    for (let mj = -40; mj < 40 && asked < 1000; mj++) {
      for (let mi = 0; mi < 40 && asked < 1000; mi++) {
        const seed = 7;
        const slot = mineSite(seed, mi, mj);
        if (MINE_SITE_OK[slot] === 1) {
          const plan = minePlan(seed, mi, mj);
          if (plan !== null && plan.closure === 0) continue;
          gated++;
        } else none++;
        expect(mineRoomOf(seed, minePlaceOf(mi, mj))).toBeUndefined();
        asked++;
      }
    }
    expect(asked).toBe(1000);
    expect(gated).toBeGreaterThan(0);
    expect(none).toBeGreaterThan(500);
    expect(mineRoomCount()).toBe(0);
    // A negative cell's id and a mine id the grammar refuses.
    expect(mineRoomOf(7, MINE_PLACE + 0.5)).toBeUndefined();
    expect(mineRoomOf(7, minePlaceOf(-5, 3))).toBeUndefined();
  });

  it("is the same room each time asked, with the door over the portal", () => {
    for (const m of MINES) {
      expect(mineRoomOf(m.seed, minePlaceOf(m.mi, m.mj))?.id).toBe(m.room.id);
      const plan = m.plan;
      const at = fromRoom(m.room, m.room.doorS, 0);
      expect(Math.hypot(at.x - plan.portal.x, at.z - plan.portal.z)).toBeLessThan(0.01);
      expect(m.room.name).toBe("mine");
      expect(m.room.floorY).toBe(plan.portal.y + MINE_LIFT);
      expect(m.room.streetY).toBe(plan.portal.y);
      // The frame is the town's: t is the right-hand turn of n, and the inside runs into the hill.
      expect(m.room.tx).toBeCloseTo(-m.room.nz, 12);
      expect(m.room.tz).toBeCloseTo(m.room.nx, 12);
      expect(m.room.nx).toBe(plan.fx);
      expect(m.room.nz).toBe(plan.fz);
    }
  });

  it("puts every portal well inside its cell", () => {
    for (const m of MINES) {
      const plan = m.plan;
      const fx = (plan.x - FOREST_ORIGIN_X) / MINE_CELL - m.mi;
      const fz = plan.z / MINE_CELL - m.mj;
      for (const f of [fx, fz]) {
        expect(f * MINE_CELL).toBeGreaterThan(3);
        expect((1 - f) * MINE_CELL).toBeGreaterThan(3);
      }
    }
  });
});

describe("the door", () => {
  const m = MINES[0] as Open;
  const room = m.room;
  const stand = (s: number, d: number, up = 0): { x: number; y: number; z: number } => {
    const p = fromRoom(room, s, d);
    return { x: p.x, y: room.streetY + PLAYER_HALF.y + up, z: p.z };
  };

  it("a hull at the boards is at the door; one 3 m to the side, 4 m out or 2 m up is not", () => {
    // A hull held off the walker's bar: the bar's outer face is at CLOSURE_F + 0.06, the hull a radius outside it (the plane is at CLOSURE_F).
    const held = -(0.06 + HULL_RADIUS);
    expect(mineDoorAt(m.seed, stand(room.doorS, held))?.id).toBe(room.id);
    expect(mineDoorAt(m.seed, stand(room.doorS + 0.5, held))?.id).toBe(room.id);
    expect(mineDoorAt(m.seed, stand(room.doorS, -DOOR_OUT + 0.1))?.id).toBe(room.id);
    expect(mineDoorAt(m.seed, stand(room.doorS + 3, held))).toBeUndefined();
    expect(mineDoorAt(m.seed, stand(room.doorS, -4))).toBeUndefined();
    expect(mineDoorAt(m.seed, stand(room.doorS, held, 2))).toBeUndefined();
    expect(mineDoorAt(m.seed, stand(room.doorS, held, DOOR_HEIGHT - 0.1))?.id).toBe(room.id);
    expect(mineDoorAt(m.seed, stand(room.doorS, 0.5))).toBeUndefined();
    expect(inRoom(room, stand(room.doorS, held).x, stand(room.doorS, held).z).d).toBeCloseTo(held, 6);
    void CLOSURE_F;
  });

  it("finds every open mine's door by its own boards and no other", () => {
    for (const o of MINES) {
      expect(mineDoorAt(o.seed, { x: fromRoom(o.room, o.room.doorS, -0.46).x, y: o.room.streetY + PLAYER_HALF.y, z: fromRoom(o.room, o.room.doorS, -0.46).z })?.id).toBe(o.room.id);
    }
  });
});

describe("walked through", () => {
  it("reaches the deepest point and every chamber on foot, and stays in the passages", () => {
    for (const o of MINES) {
      const design = o.room.design;
      const maze = mineMaze(o.seed, o.plan.hash);
      const reach = flood(design, design.arrive, HULL_RADIUS + 0.01);
      expect(reach.states.length, 'a flood of the passages').toBeGreaterThan(maze.open * 2);
      const cells = new Set<string>();
      for (const st of reach.states) {
        const s = (st.i + 0.5) * CELL;
        const d = (st.j + 0.5) * CELL;
        cells.add(Math.floor(s / MAZE_CELL) + "," + Math.floor(d / MAZE_CELL));
        // The cell the hull is in is open, or it is within a radius of an open one.
        const c = Math.floor(s / MAZE_CELL);
        const r = Math.floor(d / MAZE_CELL);
        let near = isOpen(maze, c, r);
        for (let dr = -1; dr <= 1 && !near; dr++) for (let dc = -1; dc <= 1; dc++) {
          if (!isOpen(maze, c + dc, r + dr)) continue;
          const dx = Math.max(0, (c + dc) * MAZE_CELL - s, s - (c + dc + 1) * MAZE_CELL);
          const dz = Math.max(0, (r + dr) * MAZE_CELL - d, d - (r + dr + 1) * MAZE_CELL);
          if (Math.hypot(dx, dz) <= HULL_RADIUS) near = true;
        }
        expect(near, `${o.seed} ${o.mi},${o.mj}: a hull at ${s}, ${d}`).toBe(true);
      }
      const marks = design.marks!;
      const names = ["deep", ...maze.chambers.map((_, i) => "chamber" + i)];
      for (const name of names) {
        const mk = marks.find((x) => x.name === name)!;
        expect(mk, name).toBeDefined();
        const here = cells.has(Math.floor(mk.s / MAZE_CELL) + "," + Math.floor(mk.d / MAZE_CELL));
        expect(here, `${o.seed} ${o.mi},${o.mj}: ${name} reached`).toBe(true);
      }
      void MAZE_COLS;
      void cellS;
    }
  }, 120_000);
});

describe("the box and the land", () => {
  it("clears the land under its footprint", () => {
    for (const o of MINES) {
      for (let s = 0; s <= MINE_BOX; s += 10) {
        for (let d = 0; d <= MINE_BOX; d += 10) {
          const p = fromRoom(o.room, s, d);
          const h = elevationSampleAt(o.seed, p.x, p.z).h;
          expect(h, `${o.seed} ${o.mi},${o.mj} at ${s}, ${d}`).toBeLessThan(o.room.floorY - 70);
        }
      }
    }
  });
});

describe("nearestOpenMine", () => {
  it("answers what a brute search of the 13 by 13 cells does, on 3 seeds", () => {
    for (const [seed, x, z] of [[7, 1500, 900], [20261121, 4100, -1200], [3, 2600, 2200]] as const) {
      const ci = Math.floor((x - FOREST_ORIGIN_X) / MINE_CELL);
      const cj = Math.floor(z / MINE_CELL);
      let best: InsideRoom | undefined;
      let bestD = Infinity;
      for (let mi = ci - 6; mi <= ci + 6; mi++) {
        for (let mj = cj - 6; mj <= cj + 6; mj++) {
          if (mi < 0) continue;
          const room = mineRoomOf(seed, minePlaceOf(mi, mj));
          if (room === undefined) continue;
          const dx = room.ox + room.tx * room.doorS - x;
          const dz = room.oz + room.tz * room.doorS - z;
          if (dx * dx + dz * dz < bestD) {
            bestD = dx * dx + dz * dz;
            best = room;
          }
        }
      }
      expect(nearestOpenMine(seed, x, z)).toBe(best);
    }
  });
});
void MOUTH_COL;
