/**
 * The shut doors of the forest's cabins, as the frame reads them (pure of the renderer; the leaf's mesh is `doorLeaves.ts`, the creak `placeSound.ts`): every cabin with `door === 0`, lit or boarded alike, shows its door shut until the
 * eye comes within `DOOR_TRIP` of it (`doorTrip.ts`), then the leaf swings inward on its hinge by itself, to `DOOR_OPEN` or, where the room's things would be in its way, to the largest angle that clears (`doorClearAngle`, at least
 * `DOOR_OPEN_MIN`), stays open while the eye is near and is shut again, unseen, past `DOOR_BACK`. Renderer only: nothing in `sim/`, nothing on the wire.
 *
 * `doorsAmong` is the one per-frame ask: it steps every shut-door cabin among the items it is given (the picture's stream and the sound call it from the one frame's eye; asking twice is safe) and publishes the records of this frame in
 * `doorList()`, which the leaf and the creak both read, so that the picture and the sound come from ONE trip state. Nothing is allocated per frame (`doorNoAlloc.test.ts`): the records are a fixed pool, the clock and the eye are records,
 * and a door's geometry is made once on its first meeting (out of line, `geomOf`).
 */
import { itemFootprint, type RoomPlan } from "../../sim/forest/cabinRoom.js";
import { roomPlan } from "../../sim/forest/cabinRoom.js";
import type { CabinPlan } from "../../sim/forest/cabin.js";
import { doorHinge, doorMiddle, LEAF_W } from "./cabinGeometry.js";
import { DOORS_MOST, DOOR_OPEN, doorStep, newDoorAsk, type DoorAsk } from "./doorTrip.js";
import type { Eye, ForestItem } from "./placeParts.js";

/** The least angle the leaf opens to, however the room is laid (radians, 55 degrees). */
export const DOOR_OPEN_MIN = (55 * Math.PI) / 180;
/** How far from the eye (metres, plan) the doors are asked about: past the leaf's release and the distance the door is shut again. */
export const DOOR_ASK = 230;
/** The most records a frame holds (cabins within `DOOR_ASK` of the eye: a few). */
export const DOOR_RECORDS = 8;
/** The leaf's half thickness with its ledge, metres, kept clear of the room's things. */
const LEAF_CLEAR = 0.04;

/** The largest angle (radians) at most `DOOR_OPEN` that the swung leaf of `plan` clears the room's things at: the leaf's line from its hinge, a thickness either side, against every item's footprint. Allocates; once a door. */
export function doorClearAngle(plan: CabinPlan, room: RoomPlan): number {
  const h = doorHinge(plan);
  const rects = room.items.map((it) => itemFootprint(it));
  const clearAt = (a: number): boolean => {
    const c = Math.cos(a);
    const s = Math.sin(a);
    for (let r = 0; r <= LEAF_W + 1e-9; r += 0.02) {
      const ps = h.s - h.sgn * r * c;
      const pf = h.f - r * s;
      for (const q of rects) if (ps > q.s0 - LEAF_CLEAR && ps < q.s1 + LEAF_CLEAR && pf > q.f0 - LEAF_CLEAR && pf < q.f1 + LEAF_CLEAR) return false;
    }
    return true;
  };
  for (let deg = 80; deg >= 55; deg--) if (clearAt((deg * Math.PI) / 180)) return (deg * Math.PI) / 180;
  return DOOR_OPEN_MIN;
}

/** What a shut door is, made once: the doorway's middle and the hinge's foot in the world, the side the hinge is on, the largest angle the leaf opens to. */
type Geom = { readonly x: number; readonly y: number; readonly z: number; readonly hx: number; readonly hz: number; readonly sgn: number; readonly max: number };
const GEOM = new Map<number, Geom>();
const GEOM_MOST = 256;

/** Out of line: a door's geometry, made on its first meeting. */
function geomOf(item: ForestItem): Geom {
  const plan = item.cabin as CabinPlan;
  if (GEOM.size >= GEOM_MOST) GEOM.clear();
  const m = doorMiddle(plan);
  const h = doorHinge(plan);
  const g: Geom = { x: m.x, y: m.y, z: m.z, hx: h.x, hz: h.z, sgn: h.sgn, max: Math.min(DOOR_OPEN, doorClearAngle(plan, roomPlan(item.seed, item.i, item.j, plan))) };
  GEOM.set(item.key, g);
  return g;
}

/** A shut-door cabin as a frame sees it. Written in place each frame. */
export type DoorRecord = {
  key: number;
  item: ForestItem | null;
  /** The middle of the doorway, world. */
  x: number;
  y: number;
  z: number;
  /** The hinge's foot, world, and the side it is on (1 or -1). */
  hx: number;
  hz: number;
  sgn: number;
  /** The angle the leaf opens to at the most. */
  max: number;
  /** The eye's distance in plan to the doorway's middle. */
  d: number;
  open: boolean;
  /** The eased share of the turn, 0 to 1, and the leaf's rotation about the vertical axis as a quaternion's `y` and `w` (identity when shut). */
  share: number;
  qy: number;
  qw: number;
  /** Whether the creak is owed (the door tripped just now). */
  owed: boolean;
};

const POOL: DoorRecord[] = [];
for (let k = 0; k < DOOR_RECORDS; k++) POOL.push({ key: 0, item: null, x: 0, y: 0, z: 0, hx: 0, hz: 0, sgn: 1, max: 0, d: 0, open: false, share: 0, qy: 0, qw: 1, owed: false });
const COUNT = new Int32Array(1);
const ASK: DoorAsk = newDoorAsk();

/** The records of the last `doorsAmong` (the first `doorCount()` of them). */
export function doorList(): readonly DoorRecord[] {
  return POOL;
}

/** How many records the last `doorsAmong` wrote. */
export function doorCount(): number {
  return COUNT[0] as number;
}

/**
 * The frame's doors: of the items given, those that are cabins with a shut door, stepped by the eye (`at`, a record: read in place) and the clock (`clock.t`, seconds, monotonic), written into the pool in the order given and
 * published. Returns how many. At most `DOORS_MOST` stand open at once (a further door is held shut). Allocates nothing once a door's geometry is made.
 */
export function doorsAmong(items: readonly ForestItem[], at: Eye, clock: { t: number }): number {
  let n = 0;
  let open = 0;
  const x = at.x;
  const z = at.z;
  for (let k = 0; k < items.length && n < DOOR_RECORDS; k++) {
    const item = items[k] as ForestItem;
    const cabin = item.cabin;
    if (cabin === null || cabin.door !== 0) continue;
    const g = GEOM.get(item.key) ?? geomOf(item);
    const dx = x - g.x;
    const dz = z - g.z;
    ASK.key = item.key;
    ASK.d = Math.sqrt(dx * dx + dz * dz);
    ASK.now = clock.t;
    ASK.allow = open < DOORS_MOST;
    doorStep(ASK);
    if (ASK.open) open++;
    const r = POOL[n++] as DoorRecord;
    r.key = item.key;
    r.item = item;
    r.x = g.x;
    r.y = g.y;
    r.z = g.z;
    r.hx = g.hx;
    r.hz = g.hz;
    r.sgn = g.sgn;
    r.max = g.max;
    r.d = ASK.d;
    r.open = ASK.open;
    r.share = ASK.share;
    r.owed = ASK.owed;
    if (ASK.open) {
      const half = (g.sgn * ASK.share * g.max) / 2;
      r.qy = Math.sin(half);
      r.qw = Math.cos(half);
    } else {
      r.qy = 0;
      r.qw = 1;
    }
  }
  COUNT[0] = n;
  return n;
}

/** Forgets the geometry made and the frame's records (a new session's, a test's). */
export function resetDoorParts(): void {
  GEOM.clear();
  COUNT[0] = 0;
  for (const r of POOL) {
    r.item = null;
    r.open = false;
    r.owed = false;
  }
}
