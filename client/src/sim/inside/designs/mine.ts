/**
 * The mine as a design: a box 120 m by 120 m and 2.4 m high, flat floor, whose inside is the rock of a maze (`sim/forest/mineMaze.ts`) laid in blocks. The front wall is the plane across the mine's portal and the mouth is the cell
 * (`MOUTH_COL`, 0). Every rock or caved cell that touches an open cell (by a side or a corner) is a block 3 m high, the cells of a row merged into one rectangle, so the hull is held to the passages by the cells' own faces.
 * Nothing in it is drawn by the rooms' drawer: its walls, slabs, stairs, rails, items, decor, lights and people are empty, and its `shell` and `mood` hold the cheapest valid values (they are never drawn).
 *
 * Simulation code: the arithmetic of AGENTS.md applies.
 */
import { hallOpen, HALL_END } from "../../forest/finale.js";
import { grade, type Descent, type Dip } from "../../forest/descent.js";
import type { MinePlan } from "../../forest/mine.js";
import { CHAMBER, DRIFT, HAULAGE, MAZE_CELL, MAZE_COLS, MAZE_ROWS, MOUTH_COL, type MineMaze } from "../../forest/mineMaze.js";
import { CHUTE_H, CHUTE_FAR, CHUTE_HALF, CHUTE_NEAR, chuteRect, heapRect, mineFittings, type FittingHeap } from "../../forest/mineFittings.js";
import type { Block, Design, Surface } from "../design.js";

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
  if (c >= 0 && r >= 0 && c < maze.cols && r < MAZE_ROWS && openKind(maze.kind[r * maze.cols + c] as number)) return true;
  return hallOpen(maze.descent?.finale, c, r);
}

/**
 * What feet stand on in a descent: its floors, with each ramp that holds a flooded dip cut around it, and the dip laid in
 * as three ramps (down, level with the incline, up to the lip). The heights are `grade`'s, piece for piece.
 */
export function mineSurfaces(work: Descent): Surface[] {
  if (!work.dips) return work.floors;
  const out: Surface[] = [];
  for (let i = 0; i < work.floors.length; i++) {
    const f = work.floors[i]!;
    let dip: Dip | undefined;
    if (f.kind === "ramp") for (let j = 0; j < work.dips.length; j++) if (work.dips[j]!.d0 >= f.d0 && work.dips[j]!.d1 <= f.d1) dip = work.dips[j];
    if (f.kind !== "ramp" || !dip) {
      out.push(f);
      continue;
    }
    const at = (s: number): number => f.y0 + ((f.y1 - f.y0) * (s - f.s0)) / (f.s1 - f.s0);
    const [a, b, c, e] = dip.s;
    const piece = (s0: number, s1: number, d0: number, d1: number, y0: number, y1: number): Surface => ({ kind: "ramp", along: "s", s0, s1, d0, d1, y0, y1 });
    out.push(
      piece(f.s0, a, f.d0, f.d1, f.y0, at(a)),
      piece(e, f.s1, f.d0, f.d1, at(e), f.y1),
      piece(a, e, f.d0, dip.d0, at(a), at(e)),
      piece(a, e, dip.d1, f.d1, at(a), at(e)),
      piece(a, b, dip.d0, dip.d1, at(a), at(b) - dip.drop),
      piece(b, c, dip.d0, dip.d1, at(b) - dip.drop, at(c) - dip.drop),
      piece(c, e, dip.d0, dip.d1, at(c) - dip.drop, at(e)),
    );
  }
  return out;
}

/** The mine's design for a maze. `plan` is the mine the room is built over (read for nothing the maze does not hold: the portal is the room's frame, `mineRooms.ts`). */
export function mineDesign(maze: MineMaze, plan: MinePlan): Design {
  const blocks: Block[] = [];
  const columns=maze.descent?.finale ? Math.max(maze.cols, HALL_END) : maze.cols;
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
  marks.push({ name: "haul", s: cellS(haul % maze.cols), d: cellS(floor(haul / maze.cols)), y: 0 });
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
      // Inside a guarded hall, a few steps past its mouth: where a measuring tool looks at the watcher from.
      if (v.hunt) marks.push({ name: "hall" + i, s: v.s - v.dir * 15.5, d: v.d + 2.6, y: grade(work, v.s - v.dir * 15.5, v.d + 2.6) });
    }
    // A measuring tool's way to each stretch the standalone grew: `fissure0`, and the far end of each side working.
    for (let i = 0; i < (work.fissures?.length ?? 0); i++) {
      const f = work.fissures![i]!;
      marks.push({ name: "fissure" + i, s: f.s0 + 1.5, d: f.d, y: 0 });
    }
    for (let i = 0; i < (work.dips?.length ?? 0); i++) {
      const p = work.dips![i]!,
        d = (p.d0 + p.d1) / 2;
      // Uphill of the water, looking down into it: the long sinking side is the uphill one.
      const s = p.s[1] - p.s[0] > p.s[3] - p.s[2] ? p.s[0] - 3 : p.s[3] + 3;
      marks.push({ name: "dip" + i, s, d, y: grade(work, s, d) });
    }
    for (let i = 0; i < (work.crawls?.length ?? 0); i++) marks.push({ name: "fall" + i, s: work.crawls![i]!.s - 4.5, d: work.crawls![i]!.d, y: 0 });
    for (let i = 2, n = 0; work.rail && i < maze.haulage.length; i++) {
      const a0 = maze.haulage[i - 2] as number,
        a1 = maze.haulage[i - 1] as number;
      if ((maze.haulage[i] as number) - a1 !== a1 - a0) marks.push({ name: "turn" + n++, s: cellS(a1 % maze.cols), d: cellS(floor(a1 / maze.cols)), y: 0 });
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
    surfaces: work ? mineSurfaces(work) : [{ kind: "floor", s0: 0, s1: MAZE_CELL * maze.cols, d0: 0, d1: MINE_BOX, y: 0 }],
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
