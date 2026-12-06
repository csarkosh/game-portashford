/**
 * What stands on a turnout and what the car meets of it: a bench and a bin (which give way to a car as a pull-off's do) and a sign post, whose plate is a box across the road (as the bench is a box along it), each a record of its turnout (`record.ts`, `items`),
 * with the ids `turnoutId` gives (`VS_ID_BASE`, 2^30 and 8 to a turnout: above the town's list, the roadside furniture's (2^24 and 16 a panel step, which reaches 2^30 only past 39,000 km of highway), the pull-offs'
 * (2^25 and 16 a stop) and the far windows' stops' (2^28 to under 2^29), and under 2^31). Nothing here is a wall: a walker passes the bench as a pull-off's, which holds no walker either.
 *
 * **A picnic ground's tables are walls to a car** (`constrainTurnout`, asked by `car/body.ts` beside the pull-offs' `constrainPad`): each is a turned box (`t.tables`) a car's circle is pushed out of by the town's own rule (`pushOut`), the
 * velocity's part into it taken away; a walker is held by nothing here, as at the pull-offs. A river trail's far bench is the fourth item (a bench, knocked as the lot's).
 *
 * Simulation code: `+ - * /`, `floor`, `abs`, `min`, `max`, `sqrt` only. The lookups make nothing once the cell is made: the place asked is written to `ASK`, the one record a callback is handed is the same each time.
 */
import type { Car } from "../car/types.js";
import { CAR_LENGTH, CAR_WIDTH } from "../car/tuning.js";
import { KNOCK_LOSS, type Knockable } from "../town/knockables.js";
import { ASK, heldFor } from "./lookup.js";
import { pushOut, type TownSolids } from "../town/solid.js";
import { ITEM_BIN, ITEM_FAR_BENCH, ITEM_STRIDE, LOT_ITEMS, TABLE_STRIDE, type Turnout } from "./record.js";

const abs = Math.abs;
const max = Math.max;
const sqrt = Math.sqrt;

/** The least speed (m/s) at which a car knocks a thing down: `knock.ts`'s own. */
const KNOCK_FROM = 0.5;
/** How far from a turnout's box a car's body can touch a thing: half its length and room, metres. */
const REACH = 6;

const KIND_NAME = ["bench", "trash can", "sign post"] as const;
const LOSS = [KNOCK_LOSS.bench, KNOCK_LOSS["trash can"], KNOCK_LOSS["sign post"]] as const;

/** The body `touchesItem` is asked about: x, z, hx, hz. */
const BODY = new Float64Array(4);

/** Whether thing `n` of a turnout touches the body in `BODY`: `knock.ts`'s test of a round thing and of a box. */
function touchesItem(t: Turnout, n: number): boolean {
  const o = n * ITEM_STRIDE;
  const x = BODY[0] as number;
  const z = BODY[1] as number;
  const hx = BODY[2] as number;
  const hz = BODY[3] as number;
  const dx = (t.items[o + 2] as number) - x;
  const dz = (t.items[o + 3] as number) - z;
  const hu = t.items[o + 8] as number;
  const hv = t.items[o + 9] as number;
  if (t.items[o + 1] === ITEM_BIN) return abs(dx * hx + dz * hz) < CAR_LENGTH / 2 + hu && abs(dx * hz - dz * hx) < CAR_WIDTH / 2 + hu;
  const ux = t.items[o + 6] as number;
  const uz = t.items[o + 7] as number;
  const along = hx * ux + hz * uz;
  const across = hz * ux - hx * uz;
  if (abs(dx * hx + dz * hz) >= CAR_LENGTH / 2 + abs(along) * hu + abs(across) * hv) return false;
  if (abs(dx * hz - dz * hx) >= CAR_WIDTH / 2 + abs(across) * hu + abs(along) * hv) return false;
  if (abs(dx * ux + dz * uz) >= hu + abs(along) * (CAR_LENGTH / 2) + abs(across) * (CAR_WIDTH / 2)) return false;
  if (abs(dx * uz - dz * ux) >= hv + abs(across) * (CAR_LENGTH / 2) + abs(along) * (CAR_WIDTH / 2)) return false;
  return true;
}

/**
 * The hits of one tick against what stands on the turnouts: each thing the car's body touches now and did not as the tick began takes its share of the car's speed (mutating `car.speed` and `car.slip`), as `knockCar`
 * does the town's. Answers how many. Makes nothing once the cell is made.
 */
export function turnoutKnock(seed: number, car: Car, fromX: number, fromZ: number, fromHx: number, fromHz: number): number {
  if (car.speed * car.speed + car.slip * car.slip < KNOCK_FROM * KNOCK_FROM) return 0;
  ASK[0] = car.x;
  ASK[1] = car.z;
  const t = heldFor(seed);
  if (t === null) return 0;
  // Beyond the lot's box grown by `REACH` it touches nothing of the lot's (written out here: a fraction handed to a call that is not folded into its caller is a number on the heap); a river trail's far bench has a box of its own.
  const lot = !(car.x < t.xLo - REACH || car.x > t.xHi + REACH || car.z < t.zLo - REACH || car.z > t.zHi + REACH);
  const far = t.itemCount > LOT_ITEMS && abs(car.x - (t.items[ITEM_FAR_BENCH * ITEM_STRIDE + 2] as number)) < REACH && abs(car.z - (t.items[ITEM_FAR_BENCH * ITEM_STRIDE + 3] as number)) < REACH;
  if (!lot && !far) return 0;
  let hits = 0;
  for (let n = lot ? 0 : ITEM_FAR_BENCH; n < t.itemCount; n++) {
    if (n === LOT_ITEMS && !far) break;
    BODY[0] = car.x;
    BODY[1] = car.z;
    BODY[2] = car.hx;
    BODY[3] = car.hz;
    if (!touchesItem(t, n)) continue;
    BODY[0] = fromX;
    BODY[1] = fromZ;
    BODY[2] = fromHx;
    BODY[3] = fromHz;
    if (touchesItem(t, n)) continue;
    const over = sqrt(car.speed * car.speed + car.slip * car.slip);
    if (over <= 0) break;
    const loss = LOSS[t.items[n * ITEM_STRIDE + 1] as number] as readonly [number, number];
    const keep = max(over * (1 - (loss[0] as number)) - (loss[1] as number), 0) / over;
    car.speed *= keep;
    car.slip *= keep;
    hits++;
  }
  return hits;
}

/** The one record a callback of `turnoutTouching` is handed: the same object each time, to be read at once. */
const SCRATCH = { id: 0, kind: "bench", x: 0, z: 0, r: 0, box: false, ux: 1, uz: 0, hu: 0, hv: 0, px: 0, pz: 0 } as { -readonly [P in keyof Knockable]: Knockable[P] };

/** Calls `each` with every thing on a turnout that touches a car's body at (x, z) heading (hx, hz), through one record (`padTouching`'s, for the pull-offs). */
export function turnoutTouching(seed: number, x: number, z: number, hx: number, hz: number, each: (k: Knockable) => void): void {
  ASK[0] = x;
  ASK[1] = z;
  const t = heldFor(seed);
  if (t === null) return;
  const lot = !(x < t.xLo - REACH || x > t.xHi + REACH || z < t.zLo - REACH || z > t.zHi + REACH);
  const far = t.itemCount > LOT_ITEMS && abs(x - (t.items[ITEM_FAR_BENCH * ITEM_STRIDE + 2] as number)) < REACH && abs(z - (t.items[ITEM_FAR_BENCH * ITEM_STRIDE + 3] as number)) < REACH;
  if (!lot && !far) return;
  for (let n = lot ? 0 : ITEM_FAR_BENCH; n < t.itemCount; n++) {
    if (n === LOT_ITEMS && !far) break;
    BODY[0] = x;
    BODY[1] = z;
    BODY[2] = hx;
    BODY[3] = hz;
    if (!touchesItem(t, n)) continue;
    const o = n * ITEM_STRIDE;
    const box = t.items[o + 1] !== ITEM_BIN;
    SCRATCH.id = t.items[o] as number;
    SCRATCH.kind = KIND_NAME[t.items[o + 1] as number] as (typeof KIND_NAME)[number];
    SCRATCH.x = t.items[o + 2] as number;
    SCRATCH.z = t.items[o + 3] as number;
    SCRATCH.box = box;
    SCRATCH.ux = t.items[o + 6] as number;
    SCRATCH.uz = t.items[o + 7] as number;
    SCRATCH.hu = t.items[o + 8] as number;
    SCRATCH.hv = t.items[o + 9] as number;
    SCRATCH.r = box ? sqrt(SCRATCH.hu * SCRATCH.hu + SCRATCH.hv * SCRATCH.hv) : SCRATCH.hu;
    SCRATCH.px = SCRATCH.x;
    SCRATCH.pz = SCRATCH.z;
    each(SCRATCH);
  }
}

/** One table's box, left where `pushOut` reads a building's. */
const WALL = { rects: new Float64Array(8) } as unknown as TownSolids;
const WALL_RECTS = (WALL as unknown as { rects: Float64Array }).rects;

type Point = { x: number; y: number; z: number };

/**
 * Holds a hull of `radius` out of the picnic tables of the turnout whose cell holds it: each is pushed out of as a box (the town's rule, `pushOut`), the velocity's part into the wall taken away. Answers whether it moved the hull.
 * Makes nothing once the cell is made; a cell with no tables is left at once.
 */
export function constrainTurnout(seed: number, pos: Point, vel: Point, radius: number): boolean {
  ASK[0] = pos.x;
  ASK[1] = pos.z;
  const t = heldFor(seed);
  if (t === null || t.tableCount === 0) return false;
  if (pos.x < t.xLo - REACH || pos.x > t.xHi + REACH || pos.z < t.zLo - REACH || pos.z > t.zHi + REACH) return false;
  let moved = false;
  for (let n = 0; n < t.tableCount; n++) {
    const o = n * TABLE_STRIDE;
    WALL_RECTS[0] = t.tables[o] as number;
    WALL_RECTS[1] = t.tables[o + 1] as number;
    WALL_RECTS[2] = t.tables[o + 2] as number;
    WALL_RECTS[3] = t.tables[o + 3] as number;
    WALL_RECTS[4] = t.tables[o + 4] as number;
    WALL_RECTS[5] = t.tables[o + 5] as number;
    if (pushOut(WALL, 0, pos, vel, radius)) moved = true;
  }
  return moved;
}
