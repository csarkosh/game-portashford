/** A grocery's counter: found by its item kind, serves the store's menu, sells in hours and refuses out of them. */
import "../../src/terrain.js";
import { afterEach, describe, expect, it } from "vitest";
import { addPlayer } from "@csarkosh/engine/sim/tick";
import { WALK_RULES, type Walker, type WalkWorld } from "../../src/sim.js";
import { newCar } from "../../src/sim/car/start.js";
import { INTERACT_BIT, ORDER_BIT } from "../../src/sim/car/tuning.js";
import { BUYING, INSIDE, insideRooms, type InsideRoom } from "../../src/sim/inside/rooms.js";
import { insidePut } from "../../src/sim/inside/rules.js";
import { storeDesign } from "../../src/sim/inside/designs/store.js";
import { townShopsOf } from "../../src/sim/inside/townShops.js";
import { newNeeds } from "../../src/sim/needs/needs.js";
import { BUY_TICKS, needsStep } from "../../src/sim/needs/rules.js";
import { COUNTER_KINDS, isStoreRoom, menuOf, servesOf, spotsOf } from "../../src/sim/needs/spots.js";
import { planFor } from "../../src/sim/town/planFor.js";
import { WALK } from "../../src/net.js";
import { STORE_CLOCK } from "../../src/game/needs/storeClock.js";
import { worldFor } from "../townWorld/world.js";
import { GAME_SEEDS } from "./seeds.js";

const SEED = GAME_SEEDS.find((s) => townShopsOf(planFor(s)).length > 0)!;

/** The seed's first grocery room with a store's design put in its place (the aisle family is later), restored after each test. */
const real = insideRooms(SEED)[5] as InsideRoom;
const list = insideRooms(SEED) as InsideRoom[];
function withStoreDesign(): InsideRoom {
  const design = storeDesign({ id: real.building * 31 + real.unit, width: real.s1 - real.s0, maxDepth: real.depth, height: real.ceiling, doorS: real.doorS - real.s0, doorWidth: real.doorWidth });
  const room: InsideRoom = { ...real, depth: design.depth, ceiling: design.height, design, solids: [] };
  list[5] = room;
  return room;
}
afterEach(() => void (list[5] = real));

function fresh(): WalkWorld {
  const world = worldFor(SEED);
  world.state = { tick: 0, players: new Map(), nextEntityId: 1, clockShift: 0, rngSeed: SEED | 0, cars: [newCar(SEED, 1)] };
  return world;
}
function setHour(w: WalkWorld, hour: number): void {
  w.clockBase = { hour, tick: w.state.tick, shift: 0 };
  STORE_CLOCK.hour = hour;
}
const press = (w: WalkWorld, p: Walker, bits: number): void => void WALK.pressed(w, p, bits);
const order = (index: number): number => ORDER_BIT | (index << 5);

describe("a grocery's counter", () => {
  it("is found on its checkout item or cafe counter, facing the customer", () => {
    expect(COUNTER_KINDS).toContain("checkout_belt");
    const room = withStoreDesign();
    expect(isStoreRoom(room)).toBe(true);
    const counters = spotsOf(room).filter((s) => s.kind === "counter");
    expect(counters.length).toBeGreaterThanOrEqual(1);
    const item = room.design.items.find((i) => i.kind === "cafe_counter")!;
    const c = counters[0]!;
    expect([Math.sign(c.fx), Math.sign(c.fz)]).toEqual([Math.sign(room.tx * -item.face.s - room.nx * -item.face.d), Math.sign(room.tz * -item.face.s - room.nz * -item.face.d)]);
  });

  it("serves the store's menu: water, pretzels, pastry, sandwich", () => {
    expect(servesOf(real)).toBe("store");
    expect(menuOf(servesOf(real))).toEqual(["water", "pretzels", "pastry", "sandwich"]);
  });

  it("sells at the counter in hours: an order from BUYING consumes the item after BUY_TICKS", () => {
    const room = withStoreDesign();
    const w = fresh();
    const p = addPlayer(w, WALK_RULES);
    setHour(w, 12);
    expect(insidePut(w, p, room.id, "counter")).toBe(true);
    p.needs = { ...newNeeds(), drankAt: 0, ateAt: 0, sleptAt: 0, washedAt: 0 };
    w.state.tick = 5000;
    setHour(w, 12);
    press(w, p, INTERACT_BIT);
    expect(p.inside.phase).toBe(BUYING);
    press(w, p, order(3));
    expect(p.order).toEqual({ item: 3, ticks: BUY_TICKS });
    for (let i = 0; i < BUY_TICKS; i++) {
      w.state.tick++;
      needsStep(w, p);
    }
    expect(p.needs.ateAt).toBe(w.state.tick);
    expect(p.inside.phase).toBe(INSIDE);
  });

  it("refuses a press and an order when the grocery is shut", () => {
    const room = withStoreDesign();
    const w = fresh();
    const p = addPlayer(w, WALK_RULES);
    setHour(w, 12);
    expect(insidePut(w, p, room.id, "counter")).toBe(true);
    setHour(w, 3);
    press(w, p, INTERACT_BIT);
    expect(p.inside.phase).toBe(INSIDE);
    press(w, p, order(0));
    expect(p.order.item).toBe(-1);
  });

  it("on the real aisle-family room: the counter spot is on the till item, and an order at the mark is bought", () => {
    list[5] = real;
    expect(real.design.name).toBe("grocery");
    const item = real.design.items.find((i) => COUNTER_KINDS.includes(i.kind))!;
    expect(item).toBeDefined();
    const c = spotsOf(real).find((s) => s.kind === "counter")!;
    expect(c).toBeDefined();
    const w = fresh();
    const p = addPlayer(w, WALK_RULES);
    setHour(w, 12);
    expect(insidePut(w, p, real.id, "counter")).toBe(true);
    p.needs = { ...newNeeds(), drankAt: 0, ateAt: 0, sleptAt: 0, washedAt: 0 };
    w.state.tick = 5000;
    setHour(w, 12);
    press(w, p, INTERACT_BIT);
    expect(p.inside.phase).toBe(BUYING);
    press(w, p, order(3));
    expect(p.order).toEqual({ item: 3, ticks: BUY_TICKS });
    for (let i = 0; i < BUY_TICKS; i++) {
      w.state.tick++;
      needsStep(w, p);
    }
    expect(p.needs.ateAt).toBe(w.state.tick);
    setHour(w, 3);
    press(w, p, INTERACT_BIT);
    expect(p.inside.phase).toBe(INSIDE);
  });
});
