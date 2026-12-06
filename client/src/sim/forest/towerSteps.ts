/**
 * The fire lookout tower as walked ground and walls, in the field's own vocabulary (`sim/town/steps/field.ts`). The walked ground is a height field (the higher of the land and every stand's top), so one floor can never be over
 * another: the stair does not zigzag inside the legs, it goes once round the outside of the deck (`tower.ts`), each plan point having one height, and everything under the deck and the flights is solid to a walker on the land
 * (the stands' high sides are walls). The drawing (`game/forest/towerGeometry.ts`) shows braced timber there so that it reads as shut.
 *
 * Stands, all `sides: true`, kinds `"porch"` (level) and `"porch steps"` (a flight), `building: -2` (as the cabin's, so a walker over any one of them is not held by another's side): the deck; three corner landings; and four
 * flights, each a frame whose `n` runs DOWN the flight and whose `s` spans its width. Flight 1's low end is the stair's foot, at the land's height at the start corner (`footHeight`: the lowest of the land across the foot, not over
 * the base) with the field's apron on to the land, so that a walker steps on with no hop; the flight is the steeper for it where the start corner is low (a lookout's stair is steep). Rails are thin bars (half thickness 0.04)
 * held off by `RAIL_RADIUS`; the cab's walls and the fire finder's pedestal are bars held off by the hull's radius. Chairs are not solid.
 *
 * Simulation code: `+ - * /`, `floor`, `abs`, `min`, `max`, `sqrt` only.
 */
import { elevationSampleAt } from "@csarkosh/engine/sim/terrain";
import { HULL_RADIUS } from "../town/hull.js";
import type { Bar, Stand, Steps } from "../town/steps/field.js";
import { CAB_HALF, DECK_HALF, LANDING_H, STAIR_W, TOP_LANDING, TOWER_HEIGHT, type TowerPlan } from "./tower.js";

const { min } = Math;

/** A rail's half thickness, and how far it holds a hull off (the field's rail radius). */
export const RAIL_HALF = 0.04;
const RAIL_RADIUS = 0.2;
/** Where the rails' centre lines lie: 12 cm in from the ring's outer edge and from the deck's edge (so that nothing of them is flush with a slab's edge). */
export const RING_RAIL = DECK_HALF + STAIR_W - 0.12;
export const DECK_RAIL = DECK_HALF - 0.12;
/** The cab's wall thickness (a bar's full thickness), the doorway's width, the pedestal's half size. */
export const CAB_WALL = 0.1;
/** The drawn door is 0.85 wide; the gap is wider so that a person walking in does not have to aim. */
export const DOOR_GAP = 1.05;
export const PEDESTAL_HALF = 0.25;
/** The apron's grade and how far past the foot it may run, as the field's and the cabin's. */
const APRON_GRADE = 0.7;
const APRON_MOST = 1.2;
/** The ring's outer edge, a flight's length, the outer coordinate of the ring. */
export const RING = DECK_HALF + STAIR_W;
export const FLIGHT_LENGTH = 2 * DECK_HALF;

/** A flight in the tower's frame `(a, b)`: its upper end's middle, the direction DOWN the flight, the heights over the base at its upper end and lower end, and the level run at its upper end. Flight 1's lower end is the foot. */
export type FlightDef = { readonly a: number; readonly b: number; readonly da: number; readonly db: number; readonly up: number; readonly low: number; readonly level: number };
/** The four flights in the order walked. `low` of flight 1 is 0 here and is replaced by the foot (`footHeight`). */
export const FLIGHTS: readonly FlightDef[] = [
  { a: DECK_HALF + STAIR_W / 2, b: DECK_HALF, da: 0, db: -1, up: LANDING_H[0] as number, low: 0, level: 0 },
  { a: -DECK_HALF, b: DECK_HALF + STAIR_W / 2, da: 1, db: 0, up: LANDING_H[1] as number, low: LANDING_H[0] as number, level: 0 },
  { a: -(DECK_HALF + STAIR_W / 2), b: -DECK_HALF, da: 0, db: 1, up: LANDING_H[2] as number, low: LANDING_H[1] as number, level: 0 },
  { a: DECK_HALF, b: -(DECK_HALF + STAIR_W / 2), da: -1, db: 0, up: TOWER_HEIGHT, low: LANDING_H[2] as number, level: TOP_LANDING },
];
/** The corner landings' centres, in the order walked. */
export const LANDING_AT: readonly (readonly [number, number])[] = [
  [DECK_HALF + STAIR_W / 2, DECK_HALF + STAIR_W / 2], [-(DECK_HALF + STAIR_W / 2), DECK_HALF + STAIR_W / 2], [-(DECK_HALF + STAIR_W / 2), -(DECK_HALF + STAIR_W / 2)],
];

/** The height of the stair's foot, world: the lowest of the land across flight 1's low end, and not over the base. */
export function footHeight(p: TowerPlan): number {
  const f = FLIGHTS[0] as FlightDef;
  let low = p.base;
  for (const a of [f.a - STAIR_W / 2 + 0.1, f.a, f.a + STAIR_W / 2 - 0.1]) {
    const b = f.b - FLIGHT_LENGTH;
    low = min(low, elevationSampleAt(p.seed, p.x + p.fx * a - p.fz * b, p.z + p.fz * a + p.fx * b).h);
  }
  return low;
}

/** A flight's heights, world: the top `y0` at its upper end, the end of its level run, and `y1` at its lower end. */
export function flightHeights(p: TowerPlan, k: number, foot: number): { y0: number; y1: number } {
  const f = FLIGHTS[k] as FlightDef;
  return { y0: p.base + f.up, y1: k === 0 ? foot : p.base + f.low };
}

/** A box of the tower's frame as a bar: `a` from `a0` to `a1`, `b` from `b0` to `b1`. */
function barAB(p: TowerPlan, a0: number, a1: number, b0: number, b1: number, radius: number): Bar {
  const a = (a0 + a1) / 2;
  const b = (b0 + b1) / 2;
  return { cx: p.x + p.fx * a - p.fz * b, cz: p.z + p.fz * a + p.fx * b, ux: p.fx, uz: p.fz, hu: (a1 - a0) / 2, hv: (b1 - b0) / 2, radius };
}

/** A stand's frame from a point `(a, b)` of the tower's frame and a direction `(da, db)` of it (`n` out, `s` its quarter turn). */
function frameAB(p: TowerPlan, a: number, b: number, da: number, db: number): Stand["w"] {
  const nx = p.fx * da - p.fz * db;
  const nz = p.fz * da + p.fx * db;
  return { ax: p.x + p.fx * a - p.fz * b, az: p.z + p.fz * a + p.fx * b, tx: -nz, tz: nx, nx, nz };
}

/** The steps of one tower. */
export function towerSteps(p: TowerPlan): Steps {
  const stands: Stand[] = [];
  const bars: Bar[] = [];
  const deck = p.base + TOWER_HEIGHT;
  // The deck: level over the square of half side DECK_HALF.
  stands.push({ kind: "porch", building: -2, w: frameAB(p, 0, 0, 1, 0), s0: -DECK_HALF, s1: DECK_HALF, top: [[-DECK_HALF, deck], [DECK_HALF, deck]], drawn: [-DECK_HALF, DECK_HALF], sides: true });
  // The corner landings.
  for (let k = 0; k < 3; k++) {
    const [a, b] = LANDING_AT[k] as readonly [number, number];
    const y = p.base + (LANDING_H[k] as number);
    stands.push({ kind: "porch", building: -2, w: frameAB(p, a, b, 1, 0), s0: -STAIR_W / 2, s1: STAIR_W / 2, top: [[-STAIR_W / 2, y], [STAIR_W / 2, y]], drawn: [-STAIR_W / 2, STAIR_W / 2], sides: true });
  }
  // The flights: down the flight from its upper end; flight 4's first 1.2 m are level (the top landing).
  const foot = footHeight(p);
  for (let k = 0; k < 4; k++) {
    const f = FLIGHTS[k] as FlightDef;
    const { y0, y1 } = flightHeights(p, k, foot);
    const w = frameAB(p, f.a, f.b, f.da, f.db);
    const top: [number, number][] = f.level > 0 ? [[0, y0], [f.level, y0], [FLIGHT_LENGTH, y1]] : [[0, y0], [FLIGHT_LENGTH, y1]];
    if (k === 0) {
      // On past the foot to the land, as the cabin's steps are: until it is under the land across its width, or for `APRON_MOST`.
      const groundAt = (s: number, o: number): number => elevationSampleAt(p.seed, w.ax + w.tx * s + w.nx * o, w.az + w.tz * s + w.nz * o).h;
      let reach = APRON_MOST;
      for (let n = 0; n <= 12; n++) {
        const d = (APRON_MOST * n) / 12;
        const at = y1 - APRON_GRADE * d;
        if (at <= groundAt(-STAIR_W / 2, FLIGHT_LENGTH + d) && at <= groundAt(0, FLIGHT_LENGTH + d) && at <= groundAt(STAIR_W / 2, FLIGHT_LENGTH + d)) {
          reach = d;
          break;
        }
      }
      if (reach > 0) top.push([FLIGHT_LENGTH + reach, y1 - APRON_GRADE * reach]);
    }
    stands.push({ kind: "porch steps", building: -2, w, s0: -STAIR_W / 2, s1: STAIR_W / 2, top, drawn: [0, FLIGHT_LENGTH], sides: true });
  }
  // The rails on the ring's outer edge: every flight, and the two outer edges of each corner landing.
  const o0 = RING_RAIL - RAIL_HALF;
  const o1 = RING_RAIL + RAIL_HALF;
  const d0 = DECK_HALF;
  bars.push(barAB(p, o0, o1, -d0, d0, RAIL_RADIUS)); // flight 1
  bars.push(barAB(p, o0, o1, d0, o1, RAIL_RADIUS), barAB(p, d0, o1, o0, o1, RAIL_RADIUS)); // landing 1
  bars.push(barAB(p, -d0, d0, o0, o1, RAIL_RADIUS)); // flight 2
  bars.push(barAB(p, -o1, -d0, o0, o1, RAIL_RADIUS), barAB(p, -o1, -o0, d0, o1, RAIL_RADIUS)); // landing 2
  bars.push(barAB(p, -o1, -o0, -d0, d0, RAIL_RADIUS)); // flight 3
  bars.push(barAB(p, -o1, -o0, -o1, -d0, RAIL_RADIUS), barAB(p, -o1, -d0, -o1, -o0, RAIL_RADIUS)); // landing 3
  bars.push(barAB(p, -d0, d0, -o1, -o0, RAIL_RADIUS)); // flight 4
  // Across the end of the top landing, toward the start corner.
  const e0 = DECK_RAIL - RAIL_HALF;
  const e1 = DECK_RAIL + RAIL_HALF;
  bars.push(barAB(p, e0, e1, -o1, -d0, RAIL_RADIUS));
  // The deck's four edges, with the gap of the top landing on side 3.
  bars.push(barAB(p, e0, e1, -d0, d0, RAIL_RADIUS));
  bars.push(barAB(p, -d0, d0, e0, e1, RAIL_RADIUS));
  bars.push(barAB(p, -e1, -e0, -d0, d0, RAIL_RADIUS));
  bars.push(barAB(p, -d0, d0 - TOP_LANDING, -e1, -e0, RAIL_RADIUS));
  // The cab's four walls (the door side, side 1, in two pieces where the doorway is) and the fire finder's pedestal.
  const c0 = CAB_HALF - CAB_WALL;
  bars.push(barAB(p, c0, CAB_HALF, -CAB_HALF, CAB_HALF, HULL_RADIUS));
  bars.push(barAB(p, -CAB_HALF, -c0, -CAB_HALF, CAB_HALF, HULL_RADIUS));
  bars.push(barAB(p, -CAB_HALF, CAB_HALF, -CAB_HALF, -c0, HULL_RADIUS));
  if (p.door === 0) bars.push(barAB(p, -CAB_HALF, CAB_HALF, c0, CAB_HALF, HULL_RADIUS));
  else {
    bars.push(barAB(p, -CAB_HALF, -DOOR_GAP / 2, c0, CAB_HALF, HULL_RADIUS));
    bars.push(barAB(p, DOOR_GAP / 2, CAB_HALF, c0, CAB_HALF, HULL_RADIUS));
  }
  bars.push(barAB(p, -PEDESTAL_HALF, PEDESTAL_HALF, -PEDESTAL_HALF, PEDESTAL_HALF, HULL_RADIUS));
  return { stands, bars };
}
