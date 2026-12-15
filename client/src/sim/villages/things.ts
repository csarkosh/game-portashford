/**
 * What the car meets of a village, and what a walker does. **Every building is a wall to a car** (`constrainVillage`, asked by `car/body.ts` beside `constrainTurnout`): a turned box a car's circle is pushed out of by the town's own
 * rule (`pushOut`), the velocity's part into it taken away. **The two end signs and the lamps are knocked** as a turnout's sign post is (`villageKnock`, `villageTouching`, asked by `car/knock.ts` beside the turnouts'), each a round
 * or box record of the village (`items`) with the ids `villageId` gives (`VG_ID_BASE`, 2^30 + 2^22 and 64 to a valley: above every turnout's id, under 2^31). The junction sign is not solid. **A walker is held by the buildings** through
 * the walked ground's own door (`villageStepsNear`, registered with the stops' `stepsNear` in `roadside/hooks.ts`, the cabin's pattern): a bar for each building, which `town/steps/field.ts` `constrainSteps` holds a hull off.
 *
 * Simulation code: `+ - * /`, `floor`, `abs`, `min`, `max`, `sqrt` only. The lookups make nothing once the village is made: the place asked is written to `ASK`, the one record a callback is handed is the same each time.
 */
import { CAR_LENGTH, CAR_WIDTH } from "../car/tuning.js";
import type { Car } from "../car/types.js";
import { KNOCK_LOSS, type Knockable } from "../town/knockables.js";
import { pushOut, type TownSolids } from "../town/solid.js";
import type { Steps } from "../town/steps/field.js";
import { ASK, heldVillage } from "./lookup.js";
import { B_HU, B_HV, B_UX, B_UZ, B_X, B_Z, BUILDING_STRIDE, ITEM_LAMP0, ITEM_STRIDE } from "./record.js";

const abs = Math.abs;
const max = Math.max;
const sqrt = Math.sqrt;

/** The least speed (m/s) at which a car knocks a thing down: `knock.ts`'s own. */
const KNOCK_FROM = 0.5;
/** How far outside a village's box a car's body can touch a thing, metres. */
const REACH = 6;

const LOSS = KNOCK_LOSS["sign post"];

/** The body `touchesItem` is asked about: x, z, hx, hz. */
const BODY = new Float64Array(4);

/** Whether thing `n` of a village touches the body in `BODY`: `knock.ts`'s test of a round thing (a lamp post) and of a box (a sign's plate). */
function touchesItem(v: { items: Float64Array }, n: number): boolean {
  const o = n * ITEM_STRIDE;
  const x = BODY[0] as number;
  const z = BODY[1] as number;
  const hx = BODY[2] as number;
  const hz = BODY[3] as number;
  const dx = (v.items[o + 2] as number) - x;
  const dz = (v.items[o + 3] as number) - z;
  const hu = v.items[o + 8] as number;
  const hv = v.items[o + 9] as number;
  if ((v.items[o + 1] as number) >= ITEM_LAMP0) return abs(dx * hx + dz * hz) < CAR_LENGTH / 2 + hu && abs(dx * hz - dz * hx) < CAR_WIDTH / 2 + hu;
  const ux = v.items[o + 6] as number;
  const uz = v.items[o + 7] as number;
  const along = hx * ux + hz * uz;
  const across = hz * ux - hx * uz;
  if (abs(dx * hx + dz * hz) >= CAR_LENGTH / 2 + abs(along) * hu + abs(across) * hv) return false;
  if (abs(dx * hz - dz * hx) >= CAR_WIDTH / 2 + abs(across) * hu + abs(along) * hv) return false;
  if (abs(dx * ux + dz * uz) >= hu + abs(along) * (CAR_LENGTH / 2) + abs(across) * (CAR_WIDTH / 2)) return false;
  if (abs(dx * uz - dz * ux) >= hv + abs(across) * (CAR_LENGTH / 2) + abs(along) * (CAR_WIDTH / 2)) return false;
  return true;
}

/**
 * The hits of one tick against the signs and lamps of a village: each thing the car's body touches now and did not as the tick began takes its share of the car's speed (mutating `car.speed` and `car.slip`), as the turnouts'
 * `turnoutKnock` does. Answers how many. Makes nothing once the village is made.
 */
export function villageKnock(seed: number, car: Car, fromX: number, fromZ: number, fromHx: number, fromHz: number): number {
  if (car.speed * car.speed + car.slip * car.slip < KNOCK_FROM * KNOCK_FROM) return 0;
  ASK[0] = car.x;
  ASK[1] = car.z;
  const v = heldVillage(seed);
  if (v === null) return 0;
  if (car.x < v.xLo - REACH || car.x > v.xHi + REACH || car.z < v.zLo - REACH || car.z > v.zHi + REACH) return 0;
  let hits = 0;
  for (let n = 0; n < v.itemCount; n++) {
    BODY[0] = car.x;
    BODY[1] = car.z;
    BODY[2] = car.hx;
    BODY[3] = car.hz;
    if (!touchesItem(v, n)) continue;
    BODY[0] = fromX;
    BODY[1] = fromZ;
    BODY[2] = fromHx;
    BODY[3] = fromHz;
    if (touchesItem(v, n)) continue;
    const over = sqrt(car.speed * car.speed + car.slip * car.slip);
    if (over <= 0) break;
    const keep = max(over * (1 - (LOSS[0] as number)) - (LOSS[1] as number), 0) / over;
    car.speed *= keep;
    car.slip *= keep;
    hits++;
  }
  return hits;
}

/** The one record a callback of `villageTouching` is handed: the same object each time, to be read at once. */
const SCRATCH = { id: 0, kind: "sign post", x: 0, z: 0, r: 0, box: false, ux: 1, uz: 0, hu: 0, hv: 0, px: 0, pz: 0 } as { -readonly [P in keyof Knockable]: Knockable[P] };

/** Calls `each` with every sign and lamp of a village that touches a car's body at (x, z) heading (hx, hz), through one record. */
export function villageTouching(seed: number, x: number, z: number, hx: number, hz: number, each: (k: Knockable) => void): void {
  ASK[0] = x;
  ASK[1] = z;
  const v = heldVillage(seed);
  if (v === null) return;
  if (x < v.xLo - REACH || x > v.xHi + REACH || z < v.zLo - REACH || z > v.zHi + REACH) return;
  for (let n = 0; n < v.itemCount; n++) {
    BODY[0] = x;
    BODY[1] = z;
    BODY[2] = hx;
    BODY[3] = hz;
    if (!touchesItem(v, n)) continue;
    const o = n * ITEM_STRIDE;
    const box = (v.items[o + 1] as number) < ITEM_LAMP0;
    SCRATCH.id = v.items[o] as number;
    SCRATCH.x = v.items[o + 2] as number;
    SCRATCH.z = v.items[o + 3] as number;
    SCRATCH.box = box;
    SCRATCH.ux = v.items[o + 6] as number;
    SCRATCH.uz = v.items[o + 7] as number;
    SCRATCH.hu = v.items[o + 8] as number;
    SCRATCH.hv = v.items[o + 9] as number;
    SCRATCH.r = box ? sqrt(SCRATCH.hu * SCRATCH.hu + SCRATCH.hv * SCRATCH.hv) : SCRATCH.hu;
    SCRATCH.px = SCRATCH.x;
    SCRATCH.pz = SCRATCH.z;
    each(SCRATCH);
  }
}

/** One building's box, left where `pushOut` reads a building's. */
const WALL = { rects: new Float64Array(8) } as unknown as TownSolids;
const WALL_RECTS = (WALL as unknown as { rects: Float64Array }).rects;

type Point = { x: number; y: number; z: number };

/**
 * Holds a hull of `radius` out of the buildings of the village that holds it: each is pushed out of as a box (the town's rule, `pushOut`), the velocity's part into the wall taken away. Answers whether it moved the hull.
 * Makes nothing once the village is made; a hull outside every village's box is left at once.
 */
export function constrainVillage(seed: number, pos: Point, vel: Point, radius: number): boolean {
  ASK[0] = pos.x;
  ASK[1] = pos.z;
  const v = heldVillage(seed);
  if (v === null) return false;
  if (pos.x < v.xLo - REACH || pos.x > v.xHi + REACH || pos.z < v.zLo - REACH || pos.z > v.zHi + REACH) return false;
  let moved = false;
  for (let n = 0; n < v.buildingCount; n++) {
    const o = n * BUILDING_STRIDE;
    const dx = pos.x - (v.buildings[o + B_X] as number);
    const dz = pos.z - (v.buildings[o + B_Z] as number);
    const hu = v.buildings[o + B_HU] as number;
    const hv = v.buildings[o + B_HV] as number;
    const reach = hu + hv + radius;
    if (dx * dx + dz * dz > reach * reach) continue;
    WALL_RECTS[0] = v.buildings[o + B_X] as number;
    WALL_RECTS[1] = v.buildings[o + B_Z] as number;
    WALL_RECTS[2] = v.buildings[o + B_UX] as number;
    WALL_RECTS[3] = v.buildings[o + B_UZ] as number;
    WALL_RECTS[4] = hu;
    WALL_RECTS[5] = hv;
    if (pushOut(WALL, 0, pos, vel, radius)) moved = true;
  }
  // Cars use the same oriented handrail pieces as the walker's field.
  const rails = v.access?.steps.bars;
  if (rails) for (let i = 0; i < rails.length; i++) {
    const b = rails[i]!;
    WALL_RECTS[0] = b.cx;
    WALL_RECTS[1] = b.cz;
    WALL_RECTS[2] = b.ux;
    WALL_RECTS[3] = b.uz;
    WALL_RECTS[4] = b.hu;
    WALL_RECTS[5] = b.hv;
    if (pushOut(WALL, 0, pos, vel, radius)) moved = true;
  }
  return moved;
}

/** The steps of the village within a building's reach of (x, z), or null: no village near. A bar for each building, held by the walked ground's `constrainSteps` (the stops' and the forest's door, `town/steps/field.ts`). Makes nothing once the village is made. */
export function villageStepsNear(seed: number, x: number, z: number): Steps | null {
  ASK[0] = x;
  ASK[1] = z;
  const v = heldVillage(seed);
  if (v === null) return null;
  if (x < v.xLo || x > v.xHi || z < v.zLo || z > v.zHi) return null;
  return v.steps;
}
