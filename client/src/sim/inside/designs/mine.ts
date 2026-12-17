/**
 * The mine as a design: a box 120 m by 120 m and 2.4 m high, flat floor, whose inside is the rock of a maze (`sim/forest/mineMaze.ts`) laid in blocks. The front wall is the plane across the mine's portal and the mouth is the cell
 * (`MOUTH_COL`, 0). Every rock or caved cell that touches an open cell (by a side or a corner) is a block 3 m high, the cells of a row merged into one rectangle, so the hull is held to the passages by the cells' own faces.
 * Nothing in it is drawn by the rooms' drawer: its walls, slabs, stairs, rails, items, decor, lights and people are empty, and its `shell` and `mood` hold the cheapest valid values (they are never drawn).
 *
 * Simulation code: the arithmetic of AGENTS.md applies.
 */
import { hallOpen, HALL_END } from "../../forest/finale.js";
import { grade } from "../../forest/descent.js";
import type { MinePlan } from "../../forest/mine.js";
import { CHAMBER, DRIFT, HAULAGE, MAZE_CELL, MAZE_COLS, MAZE_ROWS, MOUTH_COL, type MineMaze } from "../../forest/mineMaze.js";
import { CHUTE_H, CHUTE_FAR, CHUTE_HALF, CHUTE_NEAR, chuteRect, heapRect, mineFittings, type FittingHeap } from "../../forest/mineFittings.js";
import type { Block, Design } from "../design.js";

/** The box's width and depth (metres): the maze's cells. */
export const MINE_BOX = MAZE_COLS * MAZE_CELL;
/** The height of the room, and of a rock block. */
export const MINE_CEILING = 2.4;
export const MINE_BLOCK_H = 3;
/** Where a player arrives: in the mouth's cell, this far in. */
export const MINE_ARRIVE_D = 1.1;

const { floor } = Math;

/** The middle of a cell, in the room's frame. */
export const cellS = (c: number): number => c * MAZE_CELL + MAZE_CELL / 2;

const openKind = (k: number): boolean => k === DRIFT || k === HAULAGE || k === CHAMBER;

/** Whether a cell is open (outside the grid it is rock). */
function openAt(maze: MineMaze, c: number, r: number): boolean {
  if(c>=MAZE_COLS) return hallOpen(maze.descent?.finale,c,r);
  if (c < 0 || r < 0 || c >= MAZE_COLS || r >= MAZE_ROWS) return false;
  return openKind(maze.kind[r * MAZE_COLS + c] as number);
}

/** The mine's design for a maze. `plan` is the mine the room is built over (read for nothing the maze does not hold: the portal is the room's frame, `mineRooms.ts`). */
export function mineDesign(maze: MineMaze, plan: MinePlan): Design {
  const blocks: Block[] = [];
  const columns=maze.descent?.finale ? HALL_END : MAZE_COLS;
  for (let r = 0; r < MAZE_ROWS; r++) {
    let start = -1;
    for (let c = 0; c <= columns; c++) {
      let wall = false;
      if (c < columns && !openAt(maze, c, r)) {
        for (let dr = -1; dr <= 1 && !wall; dr++) for (let dc = -1; dc <= 1; dc++) if ((dc !== 0 || dr !== 0) && openAt(maze, c + dc, r + dr)) wall = true;
      }
      if (wall) {
        if (start < 0) start = c;
      } else if (start >= 0) {
        blocks.push({ s: (start + c) * (MAZE_CELL / 2), d: cellS(r), ax: 1, ad: 0, ha: ((c - start) * MAZE_CELL) / 2, hb: MAZE_CELL / 2, y0: 0, y1: MINE_BLOCK_H });
        start = -1;
      }
    }
  }
  // The fittings the picture draws (`sim/forest/mineFittings.ts`): the ore car, the fall at each caved end and the chute's trough.
  const fit = mineFittings(maze, plan.hash);
  if (fit.car !== null) {
    blocks.push({ s: fit.car.s, d: fit.car.d, ax: fit.car.as, ad: fit.car.ad, ha: fit.car.hu, hb: fit.car.hv, y0: 0, y1: fit.car.h });
  }
  for (const h of fit.heaps as readonly FittingHeap[]) {
    const r = heapRect(h);
    blocks.push({ s: (r.s0 + r.s1) / 2, d: (r.d0 + r.d1) / 2, ax: h.ds, ad: h.dd, ha: h.solid / 2, hb: MAZE_CELL / 2, y0: 0, y1: MINE_BLOCK_H });
  }
  if (fit.chute !== null) {
    const r = chuteRect(fit.chute);
    const ds = fit.chute.ds;
    const dd = fit.chute.dd;
    blocks.push({ s: (r.s0 + r.s1) / 2, d: (r.d0 + r.d1) / 2, ax: ds, ad: dd, ha: (CHUTE_FAR - CHUTE_NEAR) / 2, hb: CHUTE_HALF, y0: 0, y1: CHUTE_H });
  }
  const marks: { name: string; s: number; d: number; y: number }[] = [
    { name: "mouth", s: cellS(MOUTH_COL), d: MINE_ARRIVE_D, y: 0 },
    { name: "deep", s: cellS(maze.deepest.c), d: cellS(maze.deepest.r), y: 0 },
  ];
  // `haul`: the first cell of the haulage's longest straight stretch, for a measuring tool's `goin mine haul` (the way along it is one of the four faces).
  let bestStart = 0;
  let bestLen = 0;
  let runStart = 0;
  for (let i = 1; i < maze.haulage.length; i++) {
    const a0 = maze.haulage[i - 1] as number;
    const a1 = maze.haulage[i] as number;
    const step = a1 - a0;
    const prev = i >= 2 ? a0 - (maze.haulage[i - 2] as number) : step;
    if (step !== prev) runStart = i - 1;
    if (i - runStart > bestLen) {
      bestLen = i - runStart;
      bestStart = runStart;
    }
  }
  const haul = maze.haulage[bestStart] ?? MOUTH_COL;
  marks.push({ name: "haul", s: cellS(haul % MAZE_COLS), d: cellS(floor(haul / MAZE_COLS)), y: 0 });
  for (let i = 0; i < maze.chambers.length; i++) {
    const ch = maze.chambers[i] as MineMaze["chambers"][number];
    marks.push({ name: "chamber" + i, s: cellS(floor((ch.c0 + ch.c1) / 2)), d: cellS(floor((ch.r0 + ch.r1) / 2)), y: 0 });
  }
  const work = maze.descent;
  if (work) {
    for (let i = 0; i < blocks.length; i++) blocks[i] = { ...blocks[i]!, y0: -38, y1: 7 };
    blocks.push(...work.gates, ...work.machines,...work.beams);
    for (let i = 0; i < work.vaults.length; i++) {
      const v = work.vaults[i]!;
      const s = v.s - v.dir * (v.hunt ? 19 : 7.5);
      marks.push({ name: "grotto" + i, s, d: v.d, y: grade(work, s, v.d) });
    }
    const pump = work.landings[1]!;
    marks.push({ name: "pumpApproach", s: pump.s - 18.5, d: pump.d, y: 0 });
    for (const m of marks) m.y = grade(work,m.s,m.d);
    for (let j=0;j<4;j++) {
      const q=work.landings[j]!;
      marks.push({name:"landing"+j,s:q.s,d:q.d,y:q.y});
    }
  }
  return {
    name: "mine",
    legacy: false,
    width: MAZE_CELL*columns,
    depth: MINE_BOX,
    height: MINE_CEILING,
    doorS: cellS(MOUTH_COL),
    doorWidth: 1.4,
    doorHead: 1.9,
    arrive: { s: cellS(MOUTH_COL), d: MINE_ARRIVE_D },
    surfaces: work?.floors ?? [{ kind: "floor", s0: 0, s1: MINE_BOX, d0: 0, d1: MINE_BOX, y: 0 }],
    blocks,
    walls: [],
    slabs: [],
    stairs: [],
    rails: [],
    items: [],
    decor: [],
    lights: [],
    people: [],
    shell: { front: { mat: "plaster" }, left: { mat: "plaster" }, right: { mat: "plaster" }, back: { mat: "plaster" }, floor: "dark_wood", ceiling: "ceiling_dark" },
    mood: { exposure: 0.6, ambient: [0, 0, 0], ambientK: 0, day: 0 },
    marks,
  };
}
