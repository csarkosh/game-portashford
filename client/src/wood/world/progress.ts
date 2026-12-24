import type { Point } from "../region.js";
import { cellCentre } from "./place.js";
import { dist } from "./rand.js";
import type { Area, Puzzle, World } from "./types.js";
import { constrain, onGround, type Doors } from "./walk.js";
import * as W from "./words.js";

export type Progress = {
  read: boolean; // the dead phone has been lifted
  stages: [number, number, number]; // per area: work steps done, then the splice
  gates: number; // bit k: the k-th entry of the barred site's `layout.locked` is open (the same bits as `Doors.gates`)
  tools: number; // bit k: tool k (ToolId k, the tool of the k-th open site) is held; tool k opens lock k
  records: number; // bit i: the record of site i (`area.index`) has been read
  last: number; // the area mended most recently, -1 before any
};
export type Action = {
  area: 0 | 1 | 2 | 3; // 3 is the phone under the bell
  kind: "phone" | "record" | "tool" | "gate" | "work" | "splice";
  part: number;
  at: Point; // where the player stands to do it
  label: string;
};
export type Change = {
  progress: Progress;
  cue: "none" | "read" | "tool" | "gate" | "work" | "wrong" | "connect" | "answer";
  words: string;
};

// How far a player standing at a point can reach an action.
const REACH = 1.45;
// The phone's parts: lifting it, listening to it, answering it.
const LIFT = 0;
const LISTEN = 1;
const ANSWER = 2;

export function newProgress(): Progress {
  return { read: false, stages: [0, 0, 0], gates: 0, tools: 0, records: 0, last: -1 };
}

// The stage at which an area's span is mended: its work steps, then the splice.
export function end(world: World, area: number): number {
  const p = (world.areas[area] as Area).puzzle;
  if (p.kind === "sluices") return p.gates + 1;
  if (p.kind === "winch") return 1 + p.turns + 1;
  return 1 + 1;
}

export function mended(world: World, pr: Progress): number {
  let bits = 0;
  for (let i = 0; i < 3; i++)
    if ((pr.stages[i] as number) >= end(world, i)) bits |= 1 << i;
  return bits;
}

export function doorsOf(world: World, pr: Progress): Doors {
  return { gates: pr.gates, done: mended(world, pr) };
}

const bits = (n: number): number => (n & 1) + ((n >> 1) & 1) + ((n >> 2) & 1);

// ---- Where things stand ----

const DU = [0, 1, 0, -1];
const DV = [1, 0, -1, 0];
const SHUT: Doors = { gates: 0, done: 0 };
// A free point for a body this wide: the walls, trunks and poles keep this far from it.
const CLEAR = 0.35;
// No two stands are closer than this.
const APART = 1.7;
// Cells are 6 m wide: a prop against a wall is this far from the centre.
const WALL_STAND = 1.8;
const SPREAD = 1.7;
// How far before a gateway's midpoint a player stands to open it.
const GATE_STAND = 1.2;

function sideDir(area: Area, side: number): Point {
  const a = area.ahead,
    r = area.right;
  if (side === 0) return { x: a.x, z: a.z };
  if (side === 1) return { x: r.x, z: r.z };
  if (side === 2) return { x: -a.x, z: -a.z };
  return { x: -r.x, z: -r.z };
}

// (`constrain` leaves a point off the ground where it is, so the ground is asked for as well.)
const isFree = (world: World, p: Point): boolean => {
  if (!onGround(world, p, CLEAR)) return false;
  const q = constrain(world, SHUT, p, p, CLEAR);
  return q.x === p.x && q.z === p.z;
};

// Where a player may stand in a cell, best first: in front of each wall, off to either side of that, then the corners.
function slotsOf(area: Area, cell: number): Point[] {
  const c = cellCentre(area, cell);
  const edges = (area.layout.cells[cell] as Area["layout"]["cells"][number]).edges;
  const out: Point[] = [];
  const at = (a: Point, fa: number, b: Point, fb: number): Point => ({
    x: c.x + a.x * fa + b.x * fb,
    z: c.z + a.z * fa + b.z * fb,
  });
  for (const lateral of [0, SPREAD, -SPREAD])
    for (let s = 0; s < 4; s++) {
      if (edges[s] !== "wall") continue;
      out.push(at(sideDir(area, s), WALL_STAND, sideDir(area, (s + 1) % 4), lateral));
    }
  for (const fa of [SPREAD, -SPREAD])
    for (const fr of [SPREAD, -SPREAD]) out.push(at(area.ahead, fa, area.right, fr));
  return out;
}

// A scan of the whole cell, away from the centre, for a cell the slot table leaves no room in.
function wideSlots(area: Area, cell: number): Point[] {
  const c = cellCentre(area, cell);
  const out: Point[] = [];
  for (let i = -4; i <= 4; i++)
    for (let j = -4; j <= 4; j++) {
      const fa = i * 0.6,
        fr = j * 0.6;
      if (fa * fa + fr * fr < 0.8) continue;
      out.push({
        x: c.x + area.ahead.x * fa + area.right.x * fr,
        z: c.z + area.ahead.z * fa + area.right.z * fr,
      });
    }
  return out;
}

type Spots = Map<string, Point>;
const spotCache = new WeakMap<World, Spots>();
const statCache = new WeakMap<World, { worst: number; missed: number; wide: number }>();

// How the stands were found: the most slots any one needed, those that fell past the slot table, and those that found nothing.
export function spotStats(world: World): { worst: number; missed: number; wide: number } {
  spotsOf(world);
  return statCache.get(world) as { worst: number; missed: number; wide: number };
}
const key = (area: number, kind: string, part: number): string =>
  area + ":" + kind + ":" + part;

function spotsOf(world: World): Spots {
  const hit = spotCache.get(world);
  if (hit) return hit;
  const spots: Spots = new Map();
  const taken: Point[] = [];
  const stat = { worst: 0, missed: 0, wide: 0 };
  statCache.set(world, stat);
  // Takes the first free option, then (past the slot table) a free point of the wide scan of the cell.
  const claim = (id: string, options: Point[], wide: Point[] = []) => {
    const fits = (p: Point): boolean => {
      if (!isFree(world, p)) return false;
      for (const q of taken) if (dist(p, q) < APART) return false;
      return true;
    };
    let at = -1,
      pick: Point | null = null;
    for (let i = 0; i < options.length && !pick; i++)
      if (fits(options[i] as Point)) {
        pick = options[i] as Point;
        at = i;
      }
    if (pick) stat.worst = Math.max(stat.worst, at + 1);
    for (let i = 0; i < wide.length && !pick; i++)
      if (fits(wide[i] as Point)) {
        pick = wide[i] as Point;
        stat.wide++;
      }
    // No free point at all: the tests fail on `missed`; the first option keeps the action in its place.
    if (!pick) stat.missed++;
    const p = pick ?? (options[0] as Point);
    taken.push(p);
    spots.set(id, p);
  };
  // The phone: inside the church wall, 1.5 m from the tower toward church gate 0.
  {
    const g = world.gates[0].at;
    const d = dist(g, world.tower);
    const f = d > 0 ? 1.5 / d : 0;
    const p = {
      x: world.tower.x + (g.x - world.tower.x) * f,
      z: world.tower.z + (g.z - world.tower.z) * f,
    };
    spots.set(key(3, "phone", LIFT), p);
    spots.set(key(3, "phone", LISTEN), p);
    spots.set(key(3, "phone", ANSWER), p);
    taken.push(p);
  }
  for (const area of world.areas) {
    const L = area.layout;
    // Gates first: a player stands before the gateway, on the side they come from.
    L.locked.forEach((lock, k) => {
      const cell = L.cells[lock.cell] as (typeof L.cells)[number];
      const dx = sideDir(area, lock.side),
        c = cellCentre(area, lock.cell);
      const nb = L.cells.findIndex(
        (o) =>
          o.u === cell.u + (DU[lock.side] as number) &&
          o.v === cell.v + (DV[lock.side] as number),
      );
      const mine = L.main.indexOf(lock.cell),
        theirs = nb < 0 ? -1 : L.main.indexOf(nb);
      const outside = nb < 0 || (theirs >= 0 && theirs < mine);
      const reach = outside ? area.cell / 2 + GATE_STAND : area.cell / 2 - GATE_STAND;
      const side = sideDir(area, (lock.side + 1) % 4);
      const options: Point[] = [];
      for (const lateral of [0, 0.5, -0.5, 0.9, -0.9])
        options.push({
          x: c.x + dx.x * reach + side.x * lateral,
          z: c.z + dx.z * reach + side.z * lateral,
        });
      claim(key(area.index, "gate", k), options);
    });
    const cellOpts = (cell: number): Point[] => slotsOf(area, cell);
    const wideOf = (cell: number): Point[] => wideSlots(area, cell);
    const main = L.main;
    const room = main[main.length - 1]!;
    // In the expanded buildings the working parts share a bank along the
    // perimeter, clockwise from the wall facing the entrance. Leave the
    // middle of each doorway, including the shortcut, clear on both sides.
    const stations: Point[] = [];
    if (area.cell >= 8) {
      const centre = cellCentre(area, room), prev = cellCentre(area,main[main.length-2]!);
      const sides = [0,1,2,3];
      const facing = (s:number) => {
        const d=sideDir(area,s);
        return (centre.x-prev.x)*d.x+(centre.z-prev.z)*d.z;
      };
      const face = sides.sort((a,b)=>facing(b)-facing(a)).find(s=>L.cells[room]!.edges[s]==='wall') ?? 0;
      for (const wall of [true,false]) for (let k=0;k<4;k++) {
        const side=(face+[0,2,1,3][k]!)%4;
        if ((L.cells[room]!.edges[side]==="wall")!==wall) continue;
        const d=sideDir(area,side), r=sideDir(area,(side+1)%4);
        const depth=area.cell/2-1.85;
        for(const x of wall ? [-1.92,0,1.92] : [-2.12,2.12]){
          const q={x:centre.x+depth*d.x+x*r.x,z:centre.z+depth*d.z+x*r.z};
          if (isFree(world,q) && [...taken,...stations].every(p=>dist(p,q)>=APART)) stations.push(q);
        }
      }
    }
    const parts = partsOf(area.puzzle);
    // The splice belongs beside the line that leaves the machinery.
    claim(key(area.index, "splice", 0), [...stations.slice(parts),...cellOpts(room)], wideOf(room));
    claim(key(area.index, "record", 0), cellOpts(L.record), wideOf(L.record));
    if (area.tool >= 0 && L.tool >= 0)
      claim(key(area.index, "tool", area.tool), cellOpts(L.tool), wideOf(L.tool));
    // Work parts are spread along the main path, past the entrance first.
    const workCells = main.length > 1 ? main.slice(1).concat([main[0] as number]) : main;
    for (let j = 0; j < parts; j++)
      claim(
        key(area.index, "work", j),
        [...stations.slice(j), ...cellOpts(workCells[j % workCells.length] as number)],
        wideOf(workCells[j % workCells.length] as number),
      );
  }
  spotCache.set(world, spots);
  return spots;
}

// How many places the area's puzzle has for work, the drum of a winch counting as the last.
function partsOf(p: Puzzle): number {
  if (p.kind === "sluices") return p.gates;
  if (p.kind === "winch") return p.pawls + 1;
  return p.runs;
}

const spot = (world: World, area: number, kind: string, part: number): Point =>
  spotsOf(world).get(key(area, kind, part)) as Point;

// ---- What can be done ----

// The part the puzzle wants at a stage: sluices (the faulty one first, then the rest in turn), the stuck pawl then
// the drum, the run the ledger names.
function sluiceOrder(p: { gates: number; fault: number }): number[] {
  const out = [p.fault];
  for (let i = 0; i < p.gates; i++) if (i !== p.fault) out.push(i);
  return out;
}
function rightPart(p: Puzzle, stage: number): number {
  if (p.kind === "sluices") return sluiceOrder(p)[stage] as number;
  if (p.kind === "winch") return stage === 0 ? p.fault : p.pawls;
  return p.line;
}
// Every part a player may pick at a stage, right or wrong.
function candidates(p: Puzzle, stage: number): number[] {
  if (p.kind === "sluices") return sluiceOrder(p).slice(stage).sort((a, b) => a - b);
  if (p.kind === "winch") {
    if (stage > 0) return [p.pawls];
    const out: number[] = [];
    for (let i = 0; i < p.pawls; i++) out.push(i);
    return out;
  }
  const out: number[] = [];
  for (let i = 0; i < p.runs; i++) out.push(i);
  return out;
}
function workLabel(p: Puzzle, part: number): string {
  if (p.kind === "sluices") return W.sluiceLabel(part);
  if (p.kind === "winch") return part === p.pawls ? W.DRUM_LABEL : W.pawlLabel(part);
  return W.runLabel(part);
}

export function actionsFor(world: World, pr: Progress): Action[] {
  const out: Action[] = [];
  const m = mended(world, pr);
  const spans = bits(m);
  const phone = (part: number, label: string) =>
    out.push({ area: 3, kind: "phone", part, at: spot(world, 3, "phone", part), label });
  if (!pr.read) phone(LIFT, W.PHONE_LABEL_LIFT);
  else if (spans < 3) phone(LISTEN, W.PHONE_LABEL_LISTEN);
  else phone(ANSWER, W.PHONE_LABEL_ANSWER);
  for (const area of world.areas) {
    const i = area.index;
    const done = ((m >> i) & 1) === 1;
    const st = pr.stages[i] as number;
    // A stage that is not a whole number from 0 to end is nothing this area can do from.
    const sound = Number.isInteger(st) && st >= 0 && st <= end(world, i);
    if (!done && sound) {
      if (((pr.records >> i) & 1) === 0)
        out.push({
          area: i,
          kind: "record",
          part: 0,
          at: spot(world, i, "record", 0),
          label: W.recordLabel(i),
        });
      else {
        const stage = pr.stages[i] as number;
        if (stage < end(world, i) - 1) {
          for (const part of candidates(area.puzzle, stage))
            out.push({
              area: i,
              kind: "work",
              part,
              at: spot(world, i, "work", part),
              label: workLabel(area.puzzle, part),
            });
        } else
          out.push({
            area: i,
            kind: "splice",
            part: 0,
            at: spot(world, i, "splice", 0),
            label: W.SPLICE_LABEL,
          });
      }
      area.layout.locked.forEach((_, k) => {
        if (((pr.tools >> k) & 1) === 1 && ((pr.gates >> k) & 1) === 0)
          out.push({
            area: i,
            kind: "gate",
            part: k,
            at: spot(world, i, "gate", k),
            label: W.gateLabel(k),
          });
      });
    }
    // A tool stays where it lies until it is taken, even when its area is mended: no order of the three
    // areas may leave a gate without its tool.
    if (area.tool >= 0 && area.layout.tool >= 0 && ((pr.tools >> area.tool) & 1) === 0)
      out.push({
        area: i,
        kind: "tool",
        part: area.tool,
        at: spot(world, i, "tool", area.tool),
        label: W.toolLabel(area.tool),
      });
  }
  return out;
}

export function actionAt(world: World, pr: Progress, p: Point): Action | null {
  let best: Action | null = null,
    bestD = Infinity;
  for (const a of actionsFor(world, pr)) {
    if (!pr.read && a.kind !== "phone") continue;
    const d = dist(a.at, p);
    if (d > REACH) continue;
    if (d < bestD || (d === bestD && best !== null && a.part < best.part)) {
      best = a;
      bestD = d;
    }
  }
  return best;
}

const copy = (pr: Progress): Progress => ({
  read: pr.read,
  stages: [pr.stages[0], pr.stages[1], pr.stages[2]],
  gates: pr.gates,
  tools: pr.tools,
  records: pr.records,
  last: pr.last,
});

export function apply(world: World, pr: Progress, action: Action): Change {
  // Matches on area, kind and part, not on `at`: standing within reach is the caller's check (`actionAt`).
  const listed = actionsFor(world, pr).find(
    (a) => a.area === action.area && a.kind === action.kind && a.part === action.part,
  );
  if (!listed) return { progress: pr, cue: "none", words: "" };
  const next = copy(pr);
  if (listed.kind === "phone") {
    if (listed.part === LIFT) {
      next.read = true;
      return { progress: next, cue: "read", words: W.PHONE_LIFT };
    }
    if (listed.part === LISTEN)
      return { progress: pr, cue: "none", words: W.phoneDead(3 - bits(mended(world, pr))) };
    return { progress: pr, cue: "answer", words: W.PHONE_ANSWER };
  }
  const i = listed.area as 0 | 1 | 2;
  const area = world.areas[i] as Area;
  const p = area.puzzle;
  if (listed.kind === "tool") {
    next.tools |= 1 << listed.part;
    return { progress: next, cue: "tool", words: W.toolTaken(listed.part) };
  }
  if (listed.kind === "gate") {
    next.gates |= 1 << listed.part;
    return { progress: next, cue: "gate", words: W.gateOpened(listed.part) };
  }
  if (listed.kind === "record") {
    next.records |= 1 << i;
    const words =
      p.kind === "sluices"
        ? W.sluiceFault(p.fault)
        : p.kind === "winch"
          ? W.pawlFault(p.fault)
          : W.traceLine(p.line);
    return { progress: next, cue: "read", words };
  }
  if (listed.kind === "splice") {
    (next.stages as number[])[i] = end(world, i);
    next.last = i;
    return { progress: next, cue: "connect", words: W.spliceDone(i) };
  }
  // work
  const stage = pr.stages[i] as number;
  if (listed.part !== rightPart(p, stage)) {
    const words =
      p.kind === "sluices"
        ? W.SLUICE_WAIT
        : p.kind === "winch"
          ? W.pawlWrong(listed.part)
          : W.runWrong(listed.part);
    return { progress: pr, cue: "wrong", words };
  }
  (next.stages as number[])[i] = stage + 1;
  const words =
    p.kind === "sluices"
      ? W.sluiceSet(listed.part, p.gates - stage - 1)
      : p.kind === "winch"
        ? stage === 0
          ? W.PAWL_FREED
          : W.drumWound(stage, p.turns)
        : W.runPicked(listed.part);
  return { progress: next, cue: "work", words };
}

export function goalOf(world: World, pr: Progress): string {
  if (!pr.read) return W.GOAL_LIFT;
  const n = bits(mended(world, pr));
  return n >= 3 ? W.GOAL_ANSWER : W.goalMend(n);
}
