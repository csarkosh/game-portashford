/**
 * The forest's places drawn in the running game (the cabins of `sim/forest/cabin.ts`, built by `cabinGeometry.ts`, the camps of `sim/forest/camp.ts`, built by `campGeometry.ts`, and the tables of `sim/forest/table.ts`, built by `tableGeometry.ts`), streamed by the camera's place as the highway's pull-offs are (`game/town/padParts.ts`, `streamedPart.ts`): the
 * items are the cabins of the cells round the camera, each built as a job of the engine's scheduler when the camera comes within `build` of it and let go past `release`, the near level within `near` of it and the far one beyond.
 *
 * The items are found from the cell grid (`forestItemsNear`), once a frame it is asked: the cells the reach covers, in a fixed order, each cell's cabin made once and kept in a memo of at most `MEMO_MOST` cells (the oldest
 * dropped; a cell with no cabin is kept as none), so a frame that names no new cell asks the record pool for nothing, and a camera flying across many cells keeps the memo where it is.
 *
 * The lookout towers (`sim/forest/tower.ts`, built by `towerGeometry.ts`) are a part of their own with a longer reach (a tower is seen from far), found from the tower cells of 1,024 m (`towerSite.ts`) through a memo of their own that learns at most `TOWER_LEARN` cells a call.
 */
import type { RenderHost } from "@csarkosh/engine/game/lite/renderGame";
import { cabinPlan, type CabinPlan } from "../../sim/forest/cabin.js";
import { campPlan, type CampPlan } from "../../sim/forest/camp.js";
import { KIND_CABIN, KIND_CAMP, KIND_TABLE } from "../../sim/forest/kinds.js";
import { tablePlan, type TablePlan } from "../../sim/forest/table.js";
import { minePlan, type MinePlan } from "../../sim/forest/mine.js";
import { MINE_CELL } from "../../sim/forest/mineSite.js";
import { towerPlan, type TowerPlan } from "../../sim/forest/tower.js";
import { TOWER_CELL } from "../../sim/forest/towerSite.js";
import { LINK_EAST, LINK_NORTH, linkIn } from "../../sim/forest/path.js";
import { FOREST_CELL, FOREST_ORIGIN_X } from "../../sim/forest/tunables.js";
import { roomPlan } from "../../sim/forest/cabinRoom.js";
import { cabinSlices } from "./cabinGeometry.js";
import { campSlices } from "./campGeometry.js";
import { tableSlices } from "./tableGeometry.js";
import { lightSlices } from "./lightGeometry.js";
import { cabinLight, campLight, mineVoice, tableLight, towerLight, type ForestLight } from "./lights.js";
import { DOOR_ASK } from "./doorParts.js";
import { createDoorLeaves } from "./doorLeaves.js";
import { resetDoors } from "./doorTrip.js";
import { lightOut, resetLights, lightOutFrom } from "./lightTrip.js";
import { pathChunks, pathSlices } from "./pathGeometry.js";
import { mineSlices } from "./mineGeometry.js";
import { towerSlices } from "./towerGeometry.js";
import { routeLink, type PathPiece } from "./pathRoute.js";
import type { RailDraw } from "../town/railParts.js";
import { createTrailParts } from "./trailParts.js";
import { createStreamedPart, type PartReach, type PartStats, type StreamedPart } from "../town/streamedPart.js";

/**
 * The reaches, metres: a cabin is built within 700 m (its far level is boxes: a few hundred vertices), let go past 820, and its near level within 160 m, where a board, a pane and a step are over two pixels on a 1,080-pixel
 * frame. The low tier's are smaller.
 */
export const FOREST_FULL: PartReach = { build: 700, release: 820, near: 160 };
export const FOREST_LOW: PartReach = { build: 450, release: 570, near: 110 };

/** An item of the stream: the place of one cell, a cabin, a camp or a table (a cell holds one, so its key is the cell's and no two kinds' meet); the plans of the other kinds are null. */
export type ForestItem = {
  readonly key: number;
  readonly seed: number;
  readonly i: number;
  readonly j: number;
  readonly x: number;
  readonly z: number;
  readonly kind: typeof KIND_CABIN | typeof KIND_CAMP | typeof KIND_TABLE;
  readonly cabin: CabinPlan | null;
  readonly camp: CampPlan | null;
  readonly table: TablePlan | null;
  /** The place's night light, made once with it (`lights.ts`), or null. */
  readonly light: ForestLight | null;
};

/** The distance from (x, z) to the place's centre, metres. */
export function distanceToForestItem(item: ForestItem, x: number, z: number): number {
  const dx = x - item.x;
  const dz = z - item.z;
  return Math.sqrt(dx * dx + dz * dz);
}

type Memo = { readonly seed: number; readonly i: number; readonly j: number; readonly item: ForestItem | null };

/** The most cells the memo holds. */
export const MEMO_MOST = 256;
const MEMO = new Map<number, Memo>();
/** The keys held, oldest first from `head`. */
const RING: number[] = [];
let head = 0;

const keyOf = (i: number, j: number): number => i * 8192 + (j + 4096);

/** The cell's item, made on the first ask and kept (a cell with no cabin or camp is kept as none). */
function memoFor(seed: number, i: number, j: number): ForestItem | null {
  const key = keyOf(i, j);
  const kept = MEMO.get(key);
  if (kept !== undefined && kept.seed === seed && kept.i === i && kept.j === j) return kept.item;
  // A cabin, else a camp, else a table, else (a lookout, nothing) none, which the memo keeps as it keeps the rest.
  const cabin = cabinPlan(seed, i, j);
  const camp = cabin === null ? campPlan(seed, i, j) : null;
  const table = cabin === null && camp === null ? tablePlan(seed, i, j) : null;
  const item: ForestItem | null =
    cabin !== null
      ? { key, seed, i, j, x: cabin.x, z: cabin.z, kind: KIND_CABIN, cabin, camp: null, table: null, light: cabinLight(cabin, seed, i, j) }
      : camp !== null
        ? { key, seed, i, j, x: camp.x, z: camp.z, kind: KIND_CAMP, cabin: null, camp, table: null, light: campLight(camp, seed, i, j) }
        : table !== null
          ? { key, seed, i, j, x: table.x, z: table.z, kind: KIND_TABLE, cabin: null, camp: null, table, light: tableLight(table, seed, i, j) }
          : null;
  if (kept === undefined) {
    if (RING.length < MEMO_MOST) RING.push(key);
    else {
      MEMO.delete(RING[head] as number);
      RING[head] = key;
      head = (head + 1) % MEMO_MOST;
    }
  }
  MEMO.set(key, { seed, i, j, item });
  return item;
}

/**
 * Empties a scratch list without giving up its storage: `length = 0` frees the backing store and the next `push` makes a new one, an allocation every frame these are asked (measured: about 40 bytes a call); popping to empty keeps it.
 */
/** The eye as a record. */
export type Eye = { readonly x: number; readonly z: number };
/** Scratch for the numeric asks to hand their numbers on in a record. */
const AT = { x: 0, z: 0 };

function clear(out: unknown[]): void {
  while (out.length > 0) out.pop();
}

/** The places (cabins, camps and tables) of every cell whose glade may lie within `reach` of (x, z) and that are within it, in a fixed order (columns, then rows, upward), written into `out`. */
export function forestItemsNear(seed: number, x: number, z: number, reach: number, out: ForestItem[]): void {
  AT.x = x;
  AT.z = z;
  forestItemsAround(seed, AT, reach, out);
}

/** `forestItemsNear` with the eye as a record, read in place: a caller whose numbers live in a record (the audio bus's ear) passes no number, so a frame makes no boxed one. */
export function forestItemsAround(seed: number, at: Eye, reach: number, out: ForestItem[]): void {
  clear(out);
  const x = at.x;
  const z = at.z;
  const i0 = Math.max(0, Math.floor((x - reach - FOREST_ORIGIN_X) / FOREST_CELL));
  const i1 = Math.floor((x + reach - FOREST_ORIGIN_X) / FOREST_CELL);
  const j0 = Math.floor((z - reach) / FOREST_CELL);
  const j1 = Math.floor((z + reach) / FOREST_CELL);
  for (let i = i0; i <= i1; i++) {
    for (let j = j0; j <= j1; j++) {
      const item = memoFor(seed, i, j);
      if (item === null) continue;
      // The distance worked out here, not handed back by a call: a fraction a function returns is boxed wherever the engine does not inline it.
      const dx = x - item.x;
      const dz = z - item.z;
      if (dx * dx + dz * dz <= reach * reach) out.push(item);
    }
  }
}

/** How many cells the memo holds now, for a test. */
export function forestMemoSize(): number {
  return MEMO.size;
}

/**
 * The foot paths: a second kind of item, one chunk of one piece of one link's route (`pathRoute.ts`, cut into chunks of `PATH_CHUNK` metres by `pathGeometry.ts`), built in the flat layer (one level of detail) within `build` of its middle.
 * A link is routed once, when a chunk of it is first named, and kept in a memo of at most `PATH_MEMO_MOST` links (the oldest dropped), so a camera flying across many cells routes each link once and the memo stays where it is.
 */
export const PATH_FULL: PartReach = { build: 260, release: 320, near: 260 };
export const PATH_LOW: PartReach = { build: 160, release: 220, near: 160 };

/** An item of the path stream: the stations `from` to `to` of piece `piece` of link (i, j, kind). */
export type PathItem = {
  readonly key: number;
  readonly seed: number;
  readonly i: number;
  readonly j: number;
  readonly kind: number;
  readonly piece: number;
  readonly from: number;
  readonly to: number;
  /** The chunk's middle, for the distance. */
  readonly x: number;
  readonly z: number;
  readonly path: PathPiece;
};

/** The distance from (x, z) to the chunk's middle, metres. */
export function distanceToPathItem(item: PathItem, x: number, z: number): number {
  const dx = x - item.x;
  const dz = z - item.z;
  return Math.sqrt(dx * dx + dz * dz);
}

export const PATH_MEMO_MOST = 128;
type LinkMemo = { readonly seed: number; readonly i: number; readonly j: number; readonly kind: number; readonly items: readonly PathItem[] };
const PATH_MEMO = new Map<number, LinkMemo>();
const PATH_RING: number[] = [];
let pathHead = 0;

const linkKey = (i: number, j: number, kind: number): number => (i * 8192 + (j + 4096)) * 2 + kind;

/** The link's chunks, routed on the first ask and kept. */
function chunksOf(seed: number, i: number, j: number, kind: number): readonly PathItem[] {
  const key = linkKey(i, j, kind);
  const kept = PATH_MEMO.get(key);
  if (kept !== undefined && kept.seed === seed && kept.i === i && kept.j === j && kept.kind === kind) return kept.items;
  const items: PathItem[] = [];
  const route = routeLink(seed, i, j, kind);
  route.pieces.forEach((path, piece) => {
    const at = pathChunks(path);
    for (let c = 0; c + 1 < at.length; c++) {
      const from = at[c] as number;
      const to = at[c + 1] as number;
      const mid = (from + to) >> 1;
      items.push({ key: key * 4096 + piece * 64 + c, seed, i, j, kind, piece, from, to, x: path.xs[mid] as number, z: path.zs[mid] as number, path });
    }
  });
  if (kept === undefined) {
    if (PATH_RING.length < PATH_MEMO_MOST) PATH_RING.push(key);
    else {
      PATH_MEMO.delete(PATH_RING[pathHead] as number);
      PATH_RING[pathHead] = key;
      pathHead = (pathHead + 1) % PATH_MEMO_MOST;
    }
  }
  PATH_MEMO.set(key, { seed, i, j, kind, items });
  return items;
}

/** The chunks of every link that may lie within `reach` of (x, z) and whose middle is within it, in a fixed order (columns, then rows, upward; east then north), written into `out`. */
export function forestPathItemsNear(seed: number, x: number, z: number, reach: number, out: PathItem[]): void {
  out.length = 0;
  // A link runs from its cell's glade into the next cell east or north: the cells one before the reach's may hold a link that comes into it.
  const i0 = Math.max(0, Math.floor((x - reach - FOREST_ORIGIN_X) / FOREST_CELL) - 1);
  const i1 = Math.floor((x + reach - FOREST_ORIGIN_X) / FOREST_CELL);
  const j0 = Math.floor((z - reach) / FOREST_CELL) - 1;
  const j1 = Math.floor((z + reach) / FOREST_CELL);
  for (let i = i0; i <= i1; i++) {
    for (let j = j0; j <= j1; j++) {
      for (let kind = LINK_EAST; kind <= LINK_NORTH; kind++) {
        if (!linkIn(seed, i, j, kind)) continue;
        const items = chunksOf(seed, i, j, kind);
        for (let q = 0; q < items.length; q++) {
          const item = items[q] as PathItem;
          if (distanceToPathItem(item, x, z) <= reach) out.push(item);
        }
      }
    }
  }
}

/** How many links the path memo holds now, for a test. */
export function forestPathMemoSize(): number {
  return PATH_MEMO.size;
}

/**
 * The lookout towers: a third kind of item, one tower to a tower cell of 1,024 m. A tower is built within `build` of it (its far level is a few hundred vertices, so the reach is long), the near level within `near`. The cells are
 * learned at most `TOWER_LEARN` a call (a site climbs a summit and reads about 150 ground samples, and a plan 40 more, so the first ask over many cells must not make them all in a frame), nearest column first, so that a tower
 * close by is found first; a cell not yet learned is not named until a later call has learned it. The memo is of at most `TOWER_MEMO_MOST` cells, the oldest dropped (a cell with no tower is kept as none).
 */
export const TOWER_FULL: PartReach = { build: 1600, release: 1800, near: 220 };
export const TOWER_LOW: PartReach = { build: 1000, release: 1200, near: 150 };
export const TOWER_LEARN = 3;
export const TOWER_MEMO_MOST = 256;

/** An item of the tower stream: the tower of one cell. */
export type TowerItem = {
  readonly key: number;
  readonly seed: number;
  readonly i: number;
  readonly j: number;
  readonly x: number;
  readonly z: number;
  readonly plan: TowerPlan;
  /** The tower's night light, made once with it (`lights.ts`), or null. */
  readonly light: ForestLight | null;
};

/** The distance from (x, z) to the tower's centre, metres. */
export function distanceToTowerItem(item: TowerItem, x: number, z: number): number {
  const dx = x - item.x;
  const dz = z - item.z;
  return Math.sqrt(dx * dx + dz * dz);
}

type TowerMemo = { readonly seed: number; readonly i: number; readonly j: number; readonly item: TowerItem | null };
const TOWER_MEMO = new Map<number, TowerMemo>();
const TOWER_RING: number[] = [];
let towerHead = 0;

/** The cell's memo if it is held. */
function towerHeld(seed: number, i: number, j: number): TowerMemo | undefined {
  const kept = TOWER_MEMO.get(keyOf(i, j));
  return kept !== undefined && kept.seed === seed && kept.i === i && kept.j === j ? kept : undefined;
}

/** Learns a cell: its tower, or none, made once and kept. */
function towerLearn(seed: number, i: number, j: number): TowerMemo {
  const key = keyOf(i, j);
  const plan = towerPlan(seed, i, j);
  const memo: TowerMemo = { seed, i, j, item: plan === null ? null : { key, seed, i, j, x: plan.x, z: plan.z, plan, light: towerLight(plan, seed, i, j) } };
  if (!TOWER_MEMO.has(key)) {
    if (TOWER_RING.length < TOWER_MEMO_MOST) TOWER_RING.push(key);
    else {
      TOWER_MEMO.delete(TOWER_RING[towerHead] as number);
      TOWER_RING[towerHead] = key;
      towerHead = (towerHead + 1) % TOWER_MEMO_MOST;
    }
  }
  TOWER_MEMO.set(key, memo);
  return memo;
}

/**
 * The towers of every cell whose glade may lie within `reach` of (x, z) and that are within it, in a fixed order (columns, then rows, upward), written into `out`. A call learns at most `TOWER_LEARN` cells it has not
 * seen, nearest column first (and upward within a column); a cell it has not learned yet is left out until a later call.
 */
export function forestTowerItemsNear(seed: number, x: number, z: number, reach: number, out: TowerItem[]): void {
  out.length = 0;
  const i0 = Math.max(0, Math.floor((x - reach - FOREST_ORIGIN_X) / TOWER_CELL));
  const i1 = Math.floor((x + reach - FOREST_ORIGIN_X) / TOWER_CELL);
  const j0 = Math.floor((z - reach) / TOWER_CELL);
  const j1 = Math.floor((z + reach) / TOWER_CELL);
  const ic = Math.min(i1, Math.max(i0, Math.floor((x - FOREST_ORIGIN_X) / TOWER_CELL)));
  let learned = 0;
  // Nearest column first: the camera's own, then one either side, and so on outward.
  for (let d = 0; learned < TOWER_LEARN && (ic - d >= i0 || ic + d <= i1); d++) {
    for (let side = 0; side < (d === 0 ? 1 : 2); side++) {
      const i = side === 0 ? ic - d : ic + d;
      if (i < i0 || i > i1) continue;
      for (let j = j0; j <= j1 && learned < TOWER_LEARN; j++) {
        if (towerHeld(seed, i, j) === undefined) {
          towerLearn(seed, i, j);
          learned++;
        }
      }
    }
  }
  for (let i = i0; i <= i1; i++) {
    for (let j = j0; j <= j1; j++) {
      const m = towerHeld(seed, i, j);
      if (m !== undefined && m.item !== null && distanceToTowerItem(m.item, x, z) <= reach) out.push(m.item);
    }
  }
}

/**
 * The lights of the towers within `reach` of (x, z) that the tower memo already holds, written into `out` in the same order as `forestTowerItemsNear`'s. It only reads the memo (it learns nothing: the tower part's own ask does that),
 * so it names no cell the tower part has not.
 */
export function forestTowerLightsNear(seed: number, x: number, z: number, reach: number, out: ForestLight[]): void {
  AT.x = x;
  AT.z = z;
  forestTowerLightsAround(seed, AT, reach, out);
}

/** `forestTowerLightsNear` with the eye as a record. */
export function forestTowerLightsAround(seed: number, at: Eye, reach: number, out: ForestLight[]): void {
  clear(out);
  const x = at.x;
  const z = at.z;
  const i0 = Math.max(0, Math.floor((x - reach - FOREST_ORIGIN_X) / TOWER_CELL));
  const i1 = Math.floor((x + reach - FOREST_ORIGIN_X) / TOWER_CELL);
  const j0 = Math.floor((z - reach) / TOWER_CELL);
  const j1 = Math.floor((z + reach) / TOWER_CELL);
  for (let i = i0; i <= i1; i++) {
    for (let j = j0; j <= j1; j++) {
      const m = towerHeld(seed, i, j);
      if (m === undefined || m.item === null || m.item.light === null) continue;
      const dx = x - m.item.x;
      const dz = z - m.item.z;
      if (dx * dx + dz * dz <= reach * reach) out.push(m.item.light);
    }
  }
}

/** How many cells the tower memo holds now, for a test. */
export function forestTowerMemoSize(): number {
  return TOWER_MEMO.size;
}

/**
 * The night lights: a fourth kind of item, one tiny mesh to a lit place (`lights.ts`, `lightGeometry.ts`), streamed as the places are. Only the lights of the cabins and camps within `LIGHT_NEAR_MOST` of the eye are named (a cabin's
 * window is a pane of 0.78 m: past that it is a pixel), the towers' within the reach (a tower's cab is seen from far). The reaches are the tower's, a light being seen from as far; the near level is the whole reach, as a light has one
 * level only (a rebuild at a boundary would make the same mesh).
 */
export const LIGHT_FULL: PartReach = { build: 1600, release: 1800, near: 1800 };
export const LIGHT_LOW: PartReach = { build: 1000, release: 1200, near: 1200 };
export const LIGHT_NEAR_MOST = 820;

/** The plan distance from (x, z) to the light. */
export function distanceToLight(light: ForestLight, x: number, z: number): number {
  const dx = x - light.x;
  const dz = z - light.z;
  return Math.sqrt(dx * dx + dz * dz);
}

/** The distance the stream is told of a light: the plan distance, or an infinite one while the light is out (`lightOut`), so that the stream lets its mesh go and builds none. */
export function lightStreamDistance(light: ForestLight, x: number, z: number): number {
  const d = distanceToLight(light, x, z);
  return lightOut(light.key, d, light.trip, light.back) ? Infinity : d;
}

/**
 * The lights to stream, written into `out`: those of the cabins and camps within `min(reach, LIGHT_NEAR_MOST)` of (x, z) and those of the towers within `reach`, each only if it is not out (`lightOut`: a light the eye has come near is not
 * named, so the stream has nothing to build or keep of it; one it holds is let go by `distanceToLight`'s answer, below). `items` and `lights` are the caller's scratch arrays, reused.
 */
export function forestLightsNear(seed: number, x: number, z: number, reach: number, items: ForestItem[], towers: ForestLight[], out: ForestLight[]): void {
  AT.x = x;
  AT.z = z;
  forestLightsAround(seed, AT, reach, items, towers, out);
}

/** `forestLightsNear` with the eye as a record, read in place (the places' sounds ask it every frame, from the audio bus's ear). */
export function forestLightsAround(seed: number, at: Eye, reach: number, items: ForestItem[], towers: ForestLight[], out: ForestLight[]): void {
  clear(out);
  forestItemsAround(seed, at, Math.min(reach, LIGHT_NEAR_MOST), items);
  for (let k = 0; k < items.length; k++) {
    const light = (items[k] as ForestItem).light;
    if (light !== null && !lightOutFrom(light, at)) out.push(light);
  }
  forestTowerLightsAround(seed, at, reach, towers);
  for (let k = 0; k < towers.length; k++) {
    const light = towers[k] as ForestLight;
    if (!lightOutFrom(light, at)) out.push(light);
  }
}

/**
 * The mines' entrances: a fifth kind of item, one to a mine cell of 1,024 m (the towers' grid, `mineSite.ts`), streamed by the cabins' reaches (`FOREST_FULL`, `FOREST_LOW`: a mine is a few hundred vertices far and up to about 2,500 near).
 * The cells are learned at most `MINE_LEARN` a call (a site tries up to 40 candidates and reads the engine's ground, density and trees, a few milliseconds, so the first ask over many cells must not make them all in a frame),
 * nearest column first; a cell not yet learned is not named until a later call has learned it. The memo is of at most `MINE_MEMO_MOST` cells, the oldest dropped (a cell with no mine is kept as none).
 */
export const MINE_LEARN = 3;
export const MINE_MEMO_MOST = 256;

/** An item of the mine stream: the entrance of one mine cell, and its voice (`lights.ts`, `mineVoice`: not a light). */
export type MineItem = {
  readonly key: number;
  readonly seed: number;
  readonly i: number;
  readonly j: number;
  readonly x: number;
  readonly z: number;
  readonly plan: MinePlan;
  readonly voice: ForestLight;
};

/** The distance from (x, z) to the mine's sill, metres. */
export function distanceToMineItem(item: MineItem, x: number, z: number): number {
  const dx = x - item.x;
  const dz = z - item.z;
  return Math.sqrt(dx * dx + dz * dz);
}

type MineMemo = { readonly seed: number; readonly i: number; readonly j: number; readonly item: MineItem | null };
const MINE_MEMO = new Map<number, MineMemo>();
const MINE_RING: number[] = [];
let mineHead = 0;

/** The cell's memo if it is held. */
function mineHeld(seed: number, i: number, j: number): MineMemo | undefined {
  const kept = MINE_MEMO.get(keyOf(i, j));
  return kept !== undefined && kept.seed === seed && kept.i === i && kept.j === j ? kept : undefined;
}

/** Learns a cell: its mine, or none, made once and kept. */
function mineLearn(seed: number, i: number, j: number): MineMemo {
  const key = keyOf(i, j);
  const plan = minePlan(seed, i, j);
  const memo: MineMemo = { seed, i, j, item: plan === null ? null : { key, seed, i, j, x: plan.x, z: plan.z, plan, voice: mineVoice(plan, i, j) } };
  if (!MINE_MEMO.has(key)) {
    if (MINE_RING.length < MINE_MEMO_MOST) MINE_RING.push(key);
    else {
      MINE_MEMO.delete(MINE_RING[mineHead] as number);
      MINE_RING[mineHead] = key;
      mineHead = (mineHead + 1) % MINE_MEMO_MOST;
    }
  }
  MINE_MEMO.set(key, memo);
  return memo;
}

/** The mines within `reach` of (x, z), in a fixed order (columns, then rows, upward), written into `out`. A call learns at most `MINE_LEARN` cells it has not seen, nearest column first; the rest wait for a later call. */
export function forestMineItemsNear(seed: number, x: number, z: number, reach: number, out: MineItem[]): void {
  out.length = 0;
  const i0 = Math.max(0, Math.floor((x - reach - FOREST_ORIGIN_X) / MINE_CELL));
  const i1 = Math.floor((x + reach - FOREST_ORIGIN_X) / MINE_CELL);
  const j0 = Math.floor((z - reach) / MINE_CELL);
  const j1 = Math.floor((z + reach) / MINE_CELL);
  const ic = Math.min(i1, Math.max(i0, Math.floor((x - FOREST_ORIGIN_X) / MINE_CELL)));
  let learned = 0;
  for (let d = 0; learned < MINE_LEARN && (ic - d >= i0 || ic + d <= i1); d++) {
    for (let side = 0; side < (d === 0 ? 1 : 2); side++) {
      const i = side === 0 ? ic - d : ic + d;
      if (i < i0 || i > i1) continue;
      for (let j = j0; j <= j1 && learned < MINE_LEARN; j++) {
        if (mineHeld(seed, i, j) === undefined) {
          mineLearn(seed, i, j);
          learned++;
        }
      }
    }
  }
  for (let i = i0; i <= i1; i++) {
    for (let j = j0; j <= j1; j++) {
      const m = mineHeld(seed, i, j);
      if (m !== undefined && m.item !== null && distanceToMineItem(m.item, x, z) <= reach) out.push(m.item);
    }
  }
}

/**
 * Adds to `out` (it does not empty it) the voices of the mines within `reach` of the eye that the mine memo already holds: it only reads the memo (the mine part's own ask learns), so it names no cell the part has not. Allocates
 * nothing; the eye is a record. A mine's voice is not a light: it is never out and the light stream never sees it.
 */
export function forestMineVoicesAround(seed: number, at: Eye, reach: number, out: ForestLight[]): void {
  const x = at.x;
  const z = at.z;
  const i0 = Math.max(0, Math.floor((x - reach - FOREST_ORIGIN_X) / MINE_CELL));
  const i1 = Math.floor((x + reach - FOREST_ORIGIN_X) / MINE_CELL);
  const j0 = Math.floor((z - reach) / MINE_CELL);
  const j1 = Math.floor((z + reach) / MINE_CELL);
  for (let i = i0; i <= i1; i++) {
    for (let j = j0; j <= j1; j++) {
      const m = mineHeld(seed, i, j);
      if (m === undefined || m.item === null) continue;
      const dx = x - m.item.x;
      const dz = z - m.item.z;
      if (dx * dx + dz * dz <= reach * reach) out.push(m.item.voice);
    }
  }
}

/** How many cells the mine memo holds now, for a test. */
export function forestMineMemoSize(): number {
  return MINE_MEMO.size;
}

/**
 * What the places' sounds hear, nearest first by their own ask: the lit lights (`forestLightsAround`) where `lit`, and the mines' voices at any hour, written into `out`. `items` and `towers` are the caller's scratch arrays, reused.
 */
export function forestVoicesAround(seed: number, at: Eye, reach: number, lit: boolean, items: ForestItem[], towers: ForestLight[], out: ForestLight[]): void {
  if (lit) forestLightsAround(seed, at, reach, items, towers, out);
  else clear(out);
  forestMineVoicesAround(seed, at, reach, out);
}

/** The forest's streams, the cabins', the paths', the towers' and the lights', driven as one. */
export type ForestStream = StreamedPart;

export function createForestStream(host: RenderHost, draw: RailDraw, seed: number, low: boolean): ForestStream {
  const out: ForestItem[] = [];
  const cabins = createStreamedPart<ForestItem>(host, draw, {
    name: "forest",
    items: [],
    near: (x, z, reach) => {
      forestItemsNear(seed, x, z, reach, out);
      return out;
    },
    distance: distanceToForestItem,
    *build(it, lod) {
      if (it.kind === KIND_CABIN) return yield* cabinSlices(it.cabin as CabinPlan, lod, lod === 0 ? roomPlan(it.seed, it.i, it.j, it.cabin as CabinPlan) : null);
      if (it.kind === KIND_TABLE) return yield* tableSlices(it.table as TablePlan, lod);
      return yield* campSlices(it.camp as CampPlan, lod);
    },
    full: FOREST_FULL,
    low: FOREST_LOW,
  }, low);
  const near: PathItem[] = [];
  const paths = createStreamedPart<PathItem>(host, draw, {
    name: "forest_path",
    items: [],
    near: (x, z, reach) => {
      forestPathItemsNear(seed, x, z, reach, near);
      return near;
    },
    distance: distanceToPathItem,
    *build(it) {
      return yield* pathSlices(it.seed, it.path, it.from, it.to);
    },
    full: PATH_FULL,
    low: PATH_LOW,
  }, low);
  const towerNear: TowerItem[] = [];
  const towers = createStreamedPart<TowerItem>(host, draw, {
    name: "forest_tower",
    items: [],
    near: (x, z, reach) => {
      forestTowerItemsNear(seed, x, z, reach, towerNear);
      return towerNear;
    },
    distance: distanceToTowerItem,
    *build(it, lod) {
      return yield* towerSlices(it.plan, lod);
    },
    full: TOWER_FULL,
    low: TOWER_LOW,
  }, low);
  const mineNear: MineItem[] = [];
  const mines = createStreamedPart<MineItem>(host, draw, {
    name: "forest_mine",
    items: [],
    near: (x, z, reach) => {
      forestMineItemsNear(seed, x, z, reach, mineNear);
      return mineNear;
    },
    distance: distanceToMineItem,
    *build(it, lod) {
      return yield* mineSlices(it.plan, lod);
    },
    full: FOREST_FULL,
    low: FOREST_LOW,
  }, low);
  const trails = createTrailParts(host, draw, seed, low);
  const lightItems: ForestItem[] = [];
  const lightTowers: ForestLight[] = [];
  const lightNear: ForestLight[] = [];
  const lights = createStreamedPart<ForestLight>(host, draw, {
    name: "forest_light",
    items: [],
    near: (x, z, reach) => {
      forestLightsNear(seed, x, z, reach, lightItems, lightTowers, lightNear);
      return lightNear;
    },
    // A light the eye is near is answered at an infinite distance, so the stream lets its mesh go (and does not build it).
    distance: lightStreamDistance,
    *build(light) {
      return yield* lightSlices(light);
    },
    full: LIGHT_FULL,
    low: LIGHT_LOW,
  }, low);
  // The shut doors' leaves, which swing by the one trip state (`doorParts.ts`).
  const doors = createDoorLeaves(host, draw, low, (list) => forestItemsAround(seed, host.pose, DOOR_ASK, list));
  return {
    seen(planes) {
      cabins.seen(planes);
      doors.seen(planes);
      paths.seen(planes);
      towers.seen(planes);
      mines.seen(planes);
      trails.seen(planes);
      // After the towers, whose ask learns the tower cells the lights read.
      lights.seen(planes);
    },
    hold(places) {
      // The doors' leaves are not held: each is one small slab, begun when the camera comes near (`doorLeaves.ts`).
      for (const part of [cabins, paths, towers, mines, trails, lights]) part.hold(places);
    },
    holding: () => cabins.holding() + paths.holding() + towers.holding() + mines.holding() + trails.holding() + lights.holding(),
    stats() {
      const a = cabins.stats();
      const b = paths.stats();
      const c = towers.stats();
      const d = lights.stats();
      const e = doors.stats();
      const g0 = mines.stats();
      const h = trails.stats();
      const g: PartStats = { items: g0.items + h.items, meshes: g0.meshes + h.meshes, vertices: g0.vertices + h.vertices, triangles: g0.triangles + h.triangles, bytes: g0.bytes + h.bytes, pending: g0.pending + h.pending, byLod: [g0.byLod[0] + h.byLod[0], g0.byLod[1] + h.byLod[1]] };
      const sum: PartStats = {
        items: a.items + b.items + c.items + d.items + e.items + g.items, meshes: a.meshes + b.meshes + c.meshes + d.meshes + e.meshes + g.meshes, vertices: a.vertices + b.vertices + c.vertices + d.vertices + e.vertices + g.vertices, triangles: a.triangles + b.triangles + c.triangles + d.triangles + e.triangles + g.triangles,
        bytes: a.bytes + b.bytes + c.bytes + d.bytes + e.bytes + g.bytes, pending: a.pending + b.pending + c.pending + d.pending + e.pending + g.pending, byLod: [a.byLod[0] + b.byLod[0] + c.byLod[0] + d.byLod[0] + e.byLod[0] + g.byLod[0], a.byLod[1] + b.byLod[1] + c.byLod[1] + d.byLod[1] + e.byLod[1] + g.byLod[1]],
      };
      return sum;
    },
    dispose() {
      cabins.dispose();
      paths.dispose();
      towers.dispose();
      mines.dispose();
      trails.dispose();
      lights.dispose();
      doors.dispose();
      resetLights();
      resetDoors();
    },
  };
}
