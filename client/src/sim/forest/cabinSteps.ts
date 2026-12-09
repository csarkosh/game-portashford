/**
 * The forest cabin as walked ground and walls, in the field's own vocabulary (`sim/town/steps/field.ts`): the floor and the porch's deck as one level stand, the plank steps at the deck's front edge as a sloping stand (as the
 * town's flights are), the four walls as thin bars (the front's in two pieces, whatever the door's state, so a walker goes in at the doorway), the room's large things (`cabinRoom.ts`: table, cot or bunk, stove, shelves, crates) as bars, and the porch's two posts as bars. The stovepipe, woodpile, chair and barrel are
 * not solid in this stage. Handed to the field through the forest's door (`sim/town/forestHooks.ts`, `stepsNear`).
 *
 * A cell's steps are made on the first ask that is near its glade and kept (a top-level cache of at most 32 cells, the oldest dropped, not tied to the record pool): the ask's miss, which is nearly every ask, is the glade's
 * hash and disc (`gladeNear`) and one lookup, and allocates nothing.
 *
 * Simulation code: `+ - * /`, `floor`, `abs`, `min`, `max`, `sqrt` only.
 */
import { elevationSampleAt } from "@csarkosh/engine/sim/terrain";
import { HULL_RADIUS } from "../town/hull.js";
import type { Bar, Stand, Steps } from "../town/steps/field.js";
import { cabinPlan, PORCH_DEPTH, type CabinPlan } from "./cabin.js";
import { ROOM_KIND_D, ROOM_KIND_SOLID, ROOM_KIND_W, roomPlan, type RoomItem, type RoomPlan } from "./cabinRoom.js";
import { campPlan } from "./camp.js";
import { campSteps } from "./campSteps.js";
import { gladeNear } from "./cells.js";
import { minePlan } from "./mine.js";
import { MINE_CELL, mineNear } from "./mineSite.js";
import { mineSteps } from "./mineSteps.js";
import { shelterStepsNear } from "./shelterSteps.js";
import { tablePlan } from "./table.js";
import { tableSteps } from "./tableSteps.js";
import { towerPlan } from "./tower.js";
import { TOWER_CELL, towerNear } from "./towerSite.js";
import { towerSteps } from "./towerSteps.js";
import { FOREST_CELL, FOREST_ORIGIN_X } from "./tunables.js";

const { floor, max, min } = Math;

/** Sizes the drawing (`game/forest/cabinGeometry.ts`) uses, metres. */
const WALL = 0.1;
const DECK_OUT = 0.05;
const RISE = 0.2;
const TREAD = 0.28;
const STEP_W = 1.0;
const POST = 0.07;
/** The drawn door is 0.85 wide, which a hull of 0.8 across could pass by 2 cm: the walls' gap is wider by this on each side so that a person walking in does not have to aim. */
const DOOR_GAP = 0.85 + 0.2;
/** The apron's grade and how far past the last tread it may run, as the field's. */
const APRON_GRADE = 0.7;
const APRON_MOST = 1.2;
/** How far beyond the steps' reach a hull is asked about. */
const MARGIN = 1;

type Entry = { readonly seed: number; readonly i: number; readonly j: number; readonly steps: Steps | null; readonly cx: number; readonly cz: number; readonly r2: number };

const ENTRIES = new Map<number, Entry>();
/** The cells held, oldest first from `HEAD`, and how many. */
const KEPT_MOST = 32;
const RING = new Float64Array(KEPT_MOST);
const RING_STATE = new Int32Array(2);

/** The cabin's frame, a point `f` along its front and `s` along its side from the centre. */
function frame(p: CabinPlan, f: number): { ax: number; az: number; tx: number; tz: number; nx: number; nz: number } {
  return { ax: p.x + p.fx * f, az: p.z + p.fz * f, tx: -p.fz, tz: p.fx, nx: p.fx, nz: p.fz };
}

/** A wall's bar: from `s0` to `s1` along the side at `f` along the front (the wall's outer face is `f + thickness`). */
function wallBar(p: CabinPlan, s0: number, s1: number, f: number): Bar {
  const s = (s0 + s1) / 2;
  return { cx: p.x - p.fz * s + p.fx * f, cz: p.z + p.fx * s + p.fz * f, ux: -p.fz, uz: p.fx, hu: (s1 - s0) / 2, hv: WALL / 2, radius: HULL_RADIUS };
}

/** A side wall's bar: from `f0` to `f1` along the front at `s` along the side. */
function sideBar(p: CabinPlan, f0: number, f1: number, s: number): Bar {
  const f = (f0 + f1) / 2;
  return { cx: p.x - p.fz * s + p.fx * f, cz: p.z + p.fx * s + p.fz * f, ux: p.fx, uz: p.fz, hu: (f1 - f0) / 2, hv: WALL / 2, radius: HULL_RADIUS };
}

/** A post's bar. */
function postBar(p: CabinPlan, s: number, f: number): Bar {
  return { cx: p.x - p.fz * s + p.fx * f, cz: p.z + p.fx * s + p.fz * f, ux: -p.fz, uz: p.fx, hu: POST, hv: POST, radius: HULL_RADIUS };
}

/** A solid thing of the room as a bar: its footprint, the rectangle a hull is held off by. */
function itemBar(p: CabinPlan, it: RoomItem): Bar {
  const odd = (it.turn & 1) === 1;
  const hs = ((odd ? ROOM_KIND_D[it.kind] : ROOM_KIND_W[it.kind]) as number) / 200;
  const hf = ((odd ? ROOM_KIND_W[it.kind] : ROOM_KIND_D[it.kind]) as number) / 200;
  return { cx: p.x - p.fz * it.s + p.fx * it.f, cz: p.z + p.fx * it.s + p.fz * it.f, ux: -p.fz, uz: p.fx, hu: hs, hv: hf, radius: HULL_RADIUS };
}

/** The steps of one cabin, with the solid things of its room (`room`, from `roomPlan`) as bars where one is given. */
export function cabinSteps(p: CabinPlan, room?: RoomPlan): Steps {
  const hw = p.width / 2;
  const hd = p.depth / 2;
  const porch = p.porch ? PORCH_DEPTH : 0;
  const so = hw + DECK_OUT;
  const fb = hd + porch + DECK_OUT;
  const bars: Bar[] = [];
  bars.push(wallBar(p, -hw, hw, -hd + WALL / 2));
  // Every doorway is open to a walker, a shut door's too (the drawing of a shut leaf is not yet the simulation's).
  bars.push(wallBar(p, -hw, -DOOR_GAP / 2, hd - WALL / 2));
  bars.push(wallBar(p, DOOR_GAP / 2, hw, hd - WALL / 2));
  bars.push(sideBar(p, -hd, hd, -hw + WALL / 2));
  bars.push(sideBar(p, -hd, hd, hw - WALL / 2));
  if (p.porch) {
    bars.push(postBar(p, -(hw - 0.2), hd + porch - 0.15));
    bars.push(postBar(p, hw - 0.2, hd + porch - 0.15));
  }
  if (room !== undefined) for (const it of room.items) if (ROOM_KIND_SOLID[it.kind] === true) bars.push(itemBar(p, it));
  // The frame of both stands: on the front wall's line, `o` out from it (negative inside the cabin), `s` along it.
  const w = frame(p, hd);
  const stands: Stand[] = [];
  // The floor and the deck: one level stand over the footprint, the porch and the deck's rim.
  stands.push({ kind: "porch", building: -2, w, s0: -so, s1: so, top: [[-2 * hd - DECK_OUT, p.floor], [fb - hd, p.floor]], drawn: [-2 * hd, fb - hd], sides: true });
  // The plank steps: a slope along the treads' lips, sunk a quarter of a rise past the first, then the apron on to the land.
  const groundAt = (s: number, o: number): number => elevationSampleAt(p.seed, w.ax + w.tx * s + w.nx * o, w.az + w.tz * s + w.nz * o).h;
  const o0 = fb - hd;
  let low = Infinity;
  for (const s of [-STEP_W / 2, 0, STEP_W / 2]) for (const o of [o0, o0 + TREAD / 2, o0 + TREAD]) low = min(low, groundAt(s, o));
  const drop = max(0.05, p.floor - low);
  let n = floor(drop / RISE);
  if (n * RISE < drop - 1e-9) n += 1;
  n = min(12, max(2, n));
  const rise = drop / n;
  const top: [number, number][] = [[o0, p.floor], [o0 + TREAD, p.floor - rise - rise / 4], [o0 + n * TREAD, p.floor - n * rise - rise / 4]];
  const [lastO, lastY] = top[2] as [number, number];
  let reach = APRON_MOST;
  for (let k = 0; k <= 12; k++) {
    const d = (APRON_MOST * k) / 12;
    const at = lastY - APRON_GRADE * d;
    if (at <= groundAt(-STEP_W / 2, lastO + d) && at <= groundAt(0, lastO + d) && at <= groundAt(STEP_W / 2, lastO + d)) {
      reach = d;
      break;
    }
  }
  top.push([lastO + reach, lastY - APRON_GRADE * reach]);
  stands.push({ kind: "porch steps", building: -2, w, s0: -STEP_W / 2, s1: STEP_W / 2, top, drawn: [o0, lastO], sides: true });
  return { stands, bars };
}

/** Out of line: the entry of cell `(i, j)`, made and kept. */
function entryFor(seed: number, i: number, j: number, key: number): Entry {
  const plan = cabinPlan(seed, i, j);
  let made: Entry;
  if (plan === null) {
    // Not a cabin: a camp (everything of it within 7.5 m of the centre, the ask's margin as the cabin's), a table (its middle within 4.3 m of the glade's centre, its bar within 6 m), or nothing.
    const camp = campPlan(seed, i, j);
    const table = camp === null ? tablePlan(seed, i, j) : null;
    if (camp !== null) made = { seed, i, j, steps: campSteps(camp), cx: camp.x, cz: camp.z, r2: (8 + MARGIN + 1) * (8 + MARGIN + 1) };
    else if (table !== null) made = { seed, i, j, steps: tableSteps(table), cx: table.x, cz: table.z, r2: (8 + MARGIN + 1) * (8 + MARGIN + 1) };
    else made = { seed, i, j, steps: null, cx: 0, cz: 0, r2: 0 };
  } else {
    const hw = plan.width / 2;
    const hd = plan.depth / 2;
    const run = (plan.porch ? PORCH_DEPTH : 0) + hd + DECK_OUT + 12 * TREAD + APRON_MOST + MARGIN + 1;
    const side = hw + DECK_OUT + MARGIN + 1;
    made = { seed, i, j, steps: cabinSteps(plan, roomPlan(seed, i, j, plan)), cx: plan.x, cz: plan.z, r2: run * run + side * side };
  }
  if (ENTRIES.has(key)) {
    ENTRIES.set(key, made);
    return made;
  }
  let count = RING_STATE[1] as number;
  if (count >= KEPT_MOST) {
    const head = RING_STATE[0] as number;
    ENTRIES.delete(RING[head] as number);
    RING[head] = key;
    RING_STATE[0] = (head + 1) % KEPT_MOST;
  } else {
    RING[((RING_STATE[0] as number) + count) % KEPT_MOST] = key;
    count += 1;
    RING_STATE[1] = count;
  }
  ENTRIES.set(key, made);
  return made;
}

type TowerEntry = { readonly seed: number; readonly ti: number; readonly tj: number; readonly steps: Steps };
const TOWERS = new Map<number, TowerEntry>();
/** The towers held, oldest first from `TOWER_HEAD`, and how many: at most `TOWER_KEPT_MOST`. */
const TOWER_KEPT_MOST = 8;
const TOWER_RING = new Float64Array(TOWER_KEPT_MOST);
const TOWER_RING_STATE = new Int32Array(2);

/** Out of line: the entry of the tower in tower cell `(ti, tj)` (the site just made and held), made and kept. */
function entryForTower(seed: number, ti: number, tj: number, key: number): TowerEntry | null {
  const plan = towerPlan(seed, ti, tj);
  if (plan === null) return null;
  const made: TowerEntry = { seed, ti, tj, steps: towerSteps(plan) };
  if (TOWERS.has(key)) {
    TOWERS.set(key, made);
    return made;
  }
  let count = TOWER_RING_STATE[1] as number;
  if (count >= TOWER_KEPT_MOST) {
    const head = TOWER_RING_STATE[0] as number;
    TOWERS.delete(TOWER_RING[head] as number);
    TOWER_RING[head] = key;
    TOWER_RING_STATE[0] = (head + 1) % TOWER_KEPT_MOST;
  } else {
    TOWER_RING[((TOWER_RING_STATE[0] as number) + count) % TOWER_KEPT_MOST] = key;
    count += 1;
    TOWER_RING_STATE[1] = count;
  }
  TOWERS.set(key, made);
  return made;
}

/** The steps of the lookout tower within 10 m of (x, z), or null: none in the point's tower cell or the point far from it. The tower's own cells and site are `towerSite.ts`; its steps are made on the first ask near it and kept. */
export function towerStepsNear(seed: number, x: number, z: number): Steps | null {
  if (!towerNear(seed, x, z)) return null;
  const ti = floor((x - FOREST_ORIGIN_X) / TOWER_CELL);
  const tj = floor(z / TOWER_CELL);
  const key = ti * 2048 + (tj + 1024);
  let e = TOWERS.get(key);
  if (e === undefined || e.seed !== seed || e.ti !== ti || e.tj !== tj) {
    const made = entryForTower(seed, ti, tj, key);
    if (made === null) return null;
    e = made;
  }
  return e.steps;
}

type MineEntry = { readonly seed: number; readonly mi: number; readonly mj: number; readonly steps: Steps };
const MINES = new Map<number, MineEntry>();
/** The mines held, oldest first from `MINE_HEAD`, and how many: at most `MINE_KEPT_MOST`. */
const MINE_KEPT_MOST = 8;
const MINE_RING = new Float64Array(MINE_KEPT_MOST);
const MINE_RING_STATE = new Int32Array(2);

/** Out of line: the entry of the mine in mine cell `(mi, mj)` (the site just made and held), made and kept. */
function entryForMine(seed: number, mi: number, mj: number, key: number): MineEntry | null {
  const plan = minePlan(seed, mi, mj);
  if (plan === null) return null;
  const made: MineEntry = { seed, mi, mj, steps: mineSteps(plan) };
  if (MINES.has(key)) {
    MINES.set(key, made);
    return made;
  }
  let count = MINE_RING_STATE[1] as number;
  if (count >= MINE_KEPT_MOST) {
    const head = MINE_RING_STATE[0] as number;
    MINES.delete(MINE_RING[head] as number);
    MINE_RING[head] = key;
    MINE_RING_STATE[0] = (head + 1) % MINE_KEPT_MOST;
  } else {
    MINE_RING[((MINE_RING_STATE[0] as number) + count) % MINE_KEPT_MOST] = key;
    count += 1;
    MINE_RING_STATE[1] = count;
  }
  MINES.set(key, made);
  return made;
}

/** The steps of the mine's entrance within 12 m of (x, z), or null: none in the point's mine cell or the point far from it. The mine's own cells and site are `mineSite.ts`; its steps are made on the first ask near it and kept. */
export function mineStepsNear(seed: number, x: number, z: number): Steps | null {
  if (!mineNear(seed, x, z)) return null;
  const mi = floor((x - FOREST_ORIGIN_X) / MINE_CELL);
  const mj = floor(z / MINE_CELL);
  const key = mi * 2048 + (mj + 1024);
  let e = MINES.get(key);
  if (e === undefined || e.seed !== seed || e.mi !== mi || e.mj !== mj) {
    const made = entryForMine(seed, mi, mj, key);
    if (made === null) return null;
    e = made;
  }
  return e.steps;
}

/** The steps of the cabin whose glade holds (x, z), or null: no glade near, no cabin in it, or the point beyond the cabin's reach. Made on the first ask per cell and kept. */
export function forestStepsNear(seed: number, x: number, z: number): Steps | null {
  if (!gladeNear(seed, x, z)) return towerStepsNear(seed, x, z) ?? mineStepsNear(seed, x, z) ?? shelterStepsNear(seed, x, z);
  const i = floor((x - FOREST_ORIGIN_X) / FOREST_CELL);
  const j = floor(z / FOREST_CELL);
  // A key a small integer (never boxed): a column is never negative, and two rows 2,048 apart (a million metres) share a key, which the entry's own cell tells apart.
  const key = i * 2048 + (j + 1024);
  let e = ENTRIES.get(key);
  if (e === undefined || e.seed !== seed || e.i !== i || e.j !== j) e = entryFor(seed, i, j, key);
  if (e.steps === null) return null;
  const dx = x - e.cx;
  const dz = z - e.cz;
  if (dx * dx + dz * dz > e.r2) return null;
  return e.steps;
}
