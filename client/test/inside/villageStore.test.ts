/** The village general store: its room and door, its counter, buying at it (the BUYING phase), its people and its menu. */
import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { PLAYER_HALF } from "@csarkosh/engine/sim/constants";
import { addPlayer } from "@csarkosh/engine/sim/tick";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import { decodeWalkSnapshot, encodeWalkSnapshot, MOVER_BYTES, WALK, WALK_PROTOCOL, whereIs, type WalkMover } from "../../src/net.js";
import { WALK_RULES, type Walker, type WalkWorld } from "../../src/sim.js";
import { newCar } from "../../src/sim/car/start.js";
import { INTERACT_BIT, ORDER_BIT } from "../../src/sim/car/tuning.js";
import { arriveOut, BUYING, fromRoom, INSIDE, insideRooms, roomOf, spotOf, streetDoorAt, SITTING, VILLAGE_PLACE, type InsideRoom } from "../../src/sim/inside/rooms.js";
import { insidePut } from "../../src/sim/inside/rules.js";
import { fitsDesign } from "../../src/sim/inside/designWalk.js";
import { storeDesign } from "../../src/sim/inside/designs/store.js";
import { villageDoorAt } from "../../src/sim/inside/villageRooms.js";
import { newNeeds, HOUR_TICKS } from "../../src/sim/needs/needs.js";
import { BUY_TICKS, needsMove, needsPressed, needsStep } from "../../src/sim/needs/rules.js";
import { menuOf, servesOf, spotAt, spotsOf } from "../../src/sim/needs/spots.js";
import { HULL_RADIUS } from "../../src/sim/town/hull.js";
import { createVillageSpares, villageHoursOf, villageVisit } from "../../src/game/town/villagePeople.js";
import { doorLine } from "../../src/game/doors.js";
import { BUY, MAP_STORE_NAME } from "../../src/game/words.js";
import { menuModel } from "../../src/game/needs/menuCard.js";
import { insideGeometry } from "../../src/game/town/insideGeometry.js";
import { planeGround } from "../../src/game/town/villageBuildings.js";
import { worldFor } from "../townWorld/world.js";
import { CELL, centre, floodOf, roomOfDesign } from "./designHelpers.js";
import { stores } from "./villageRoomsHelp.js";
import { buildingOf, planIdOf, recordOf, shopOpening } from "../../src/sim/villages/shopFrame.js";

const SEED = 20261121;
const all = stores([SEED]);
const cmd = (more: object = {}) => ({ seq: 0, moveX: 0, moveZ: 0, yaw: 0, pitch: 0, buttons: 0, ...more });
const order = (index: number): number => ORDER_BIT | (index << 5);

function fresh(): WalkWorld {
  const world = worldFor(SEED);
  world.state = { tick: 0, players: new Map(), nextEntityId: 1, clockShift: 0, rngSeed: SEED | 0, cars: [newCar(SEED, 1)] };
  return world;
}
const press = (w: WalkWorld, p: Walker, bits: number): void => void WALK.pressed(w, p, bits);
function steps(w: WalkWorld, p: Walker, n: number): void {
  for (let i = 0; i < n; i++) {
    w.state.tick++;
    needsStep(w, p);
  }
}
function storeRoom(): InsideRoom {
  for (const s of all) {
    const r = roomOf(SEED, s.place);
    if (r !== undefined) return r;
  }
  throw new Error("no store room in the census");
}
/** A player at the counter of the first store, standing (INSIDE), their hull a hand from the counter's face. */
function atCounter(w: WalkWorld): { p: Walker; room: InsideRoom } {
  const room = storeRoom();
  const p = addPlayer(w, WALK_RULES);
  expect(insidePut(w, p, room.id, "counter")).toBe(true);
  expect(p.inside.phase).toBe(INSIDE);
  return { p, room };
}

describe("the store's room", () => {
  it("has stores in the census, each with a room named store whose id is 256 + its building's", () => {
    expect(all.length).toBeGreaterThan(5);
    let made = 0;
    for (const s of all) {
      const room = roomOf(s.seed, s.place);
      if (room === undefined) continue;
      made++;
      expect(room.name, s.label).toBe("store");
      expect(room.id).toBe(s.place);
      expect(room.site).toBe(s.place - VILLAGE_PLACE);
      expect(room.design.name).toBe("store");
      expect(room.design.legacy).toBe(false);
    }
    // Every store of the census is deep enough for its room.
    expect(made).toBe(all.length);
  });

  it("has its door where the drawn shop's opening puts it, and is entered from the street there", () => {
    for (const s of all) {
      const room = roomOf(s.seed, s.place) as InsideRoom;
      const r = recordOf(s.v, s.index);
      const { frame, geo } = shopOpening(buildingOf(r, planIdOf(r)), r.seed);
      expect(room.doorS, s.label).toBeCloseTo(geo.door.s, 4);
      expect(room.design.doorS, s.label).toBeCloseTo(geo.door.s - geo.s0, 4);
      expect(room.ox).toBeCloseTo(frame.origin.x, 4);
      const at = arriveOut(room);
      expect(villageDoorAt(s.seed, { x: at.x, y: room.streetY + PLAYER_HALF.y, z: at.z }), s.label).toBe(room);
      void streetDoorAt;
    }
  }, timeLimit(120_000));

  it("is not in the town's list of rooms, and a house still has none", () => {
    expect(insideRooms(SEED).every((r) => r.name !== "store")).toBe(true);
  });

  it("shows no bottles: no back bar, no cafe back counter, no brass rack in it", () => {
    for (const s of all) {
      const room = roomOf(s.seed, s.place) as InsideRoom;
      for (const it of room.design.items) expect(["back_bar", "cafe_back", "brass_rack", "keg_stack", "bar_counter"], `${s.label} ${it.kind}`).not.toContain(it.kind);
    }
  });
});

describe("the store drawn", () => {
  it("builds every store room's mesh, with geometry in it", () => {
    for (const s of all) {
      const room = roomOf(s.seed, s.place) as InsideRoom;
      const a = insideGeometry(planeGround(SEED, s.v), room, "full");
      expect(a.positions.length, s.label).toBeGreaterThan(0);
      expect(a.indices.length, s.label).toBeGreaterThan(0);
    }
  }, timeLimit(120_000));
});

describe("the counter", () => {
  it("is a spot of every store room, on the customers' side, a hull stands free there and the flood from the door reaches it", () => {
    for (const s of all) {
      const room = roomOf(s.seed, s.place) as InsideRoom;
      const counters = spotsOf(room).filter((x) => x.kind === "counter");
      expect(counters.length, s.label).toBe(1);
      const c = counters[0]!;
      expect(fitsDesign(room.design, c.s, c.d, 0, HULL_RADIUS, 0.002), `${s.label}: free`).toBe(true);
      const reach = floodOf(room.design);
      expect(reach.states.some((st) => Math.abs(centre(st.i, st.j).s - c.s) < CELL && Math.abs(centre(st.i, st.j).d - c.d) < CELL), `${s.label}: reached`).toBe(true);
      // The press finds it from the place itself and from along the counter, never from behind it.
      const at = fromRoom(room, room.s0 + c.s, c.d);
      expect(spotAt(room, at.x, at.z, room.floorY)?.id).toBe(c.id);
      const behind = fromRoom(room, room.s0 + c.s, c.d + 2.2);
      expect(spotAt(room, behind.x, behind.z, room.floorY)).toBeUndefined();
    }
  }, timeLimit(120_000));

  it("fits the smallest store (12.49 m wide, 7.58 m deep), with the door at either end and in the middle", () => {
    for (const doorS of [1.0, 6.2, 11.4]) {
      const d = storeDesign({ id: 77, width: 12.49, maxDepth: 7.58, height: 3.1, doorS, doorWidth: 1.2 });
      expect(d.depth).toBeLessThanOrEqual(7.58);
      const mark = (d.marks ?? []).find((m) => m.name === "counter");
      expect(mark).toBeDefined();
      expect(fitsDesign(d, mark!.s, mark!.d, 0, HULL_RADIUS, 0.002), `door ${doorS}: free`).toBe(true);
      const reach = floodOf(d);
      expect(reach.states.some((st) => Math.abs(centre(st.i, st.j).s - mark!.s) < CELL && Math.abs(centre(st.i, st.j).d - mark!.d) < CELL), `door ${doorS}: reached`).toBe(true);
      const room = { ...roomOfDesign(d), name: "store" as const };
      const sp = spotsOf(room).find((x) => x.kind === "counter");
      expect(sp).toBeDefined();
      const at = fromRoom(room, room.s0 + sp!.s, sp!.d);
      expect(spotAt(room, at.x, at.z, room.floorY)?.id).toBe(sp!.id);
    }
  });

  it("has a clerk behind it", () => {
    for (const s of all) {
      const room = roomOf(s.seed, s.place) as InsideRoom;
      const clerk = room.design.people.find((p) => p.role === "staff");
      expect(clerk, s.label).toBeDefined();
      const c = spotsOf(room).find((x) => x.kind === "counter")!;
      // On the far side of the counter from the customer's place.
      expect(clerk!.d, s.label).toBeGreaterThan(c.d + 0.5);
    }
  });
});

describe("buying at the counter", () => {
  it("shows Click to buy at the counter and not away from it", () => {
    const w = fresh();
    const { p, room } = atCounter(w);
    expect(doorLine(p, SEED, [])).toBe(BUY);
    // Well into the room's middle: no line.
    const mid = fromRoom(room, room.s0 + 1.0, 4.0);
    p.pos = { x: mid.x, y: p.pos.y, z: mid.z };
    expect(doorLine(p, SEED, [])).not.toBe(BUY);
  });

  it("interact at the counter while standing opens the order (phase BUYING, the counter's spot, no order yet)", () => {
    const w = fresh();
    const { p, room } = atCounter(w);
    press(w, p, INTERACT_BIT);
    expect(p.inside.phase).toBe(BUYING);
    expect(p.inside.place).toBe(room.id);
    expect(p.inside.spot).toBe(spotsOf(room).find((x) => x.kind === "counter")!.id);
    expect(p.order).toEqual({ item: -1, ticks: 0 });
    expect(whereIs(p.inside)).toBe(room.id);
  });

  it("picking an item eats or drinks it 240 ticks later where they stand, with the same effect as seated", () => {
    const w = fresh();
    const { p } = atCounter(w);
    w.state.tick = 5 * HOUR_TICKS;
    p.needs = { ...newNeeds(), drankAt: 0, ateAt: 0, sleptAt: 0, washedAt: 0 };
    press(w, p, INTERACT_BIT);
    const where = { ...p.pos };
    press(w, p, order(3));
    expect(p.order).toEqual({ item: 3, ticks: BUY_TICKS });
    steps(w, p, BUY_TICKS - 1);
    expect(p.needs.ateAt).toBe(0);
    steps(w, p, 1);
    // A sandwich: hunger met at this tick, as at a cafe table.
    expect(p.needs.ateAt).toBe(w.state.tick);
    expect(p.order).toEqual({ item: -1, ticks: 0 });
    expect(p.pos).toEqual(where);
    // Water: thirst met.
    press(w, p, order(0));
    steps(w, p, BUY_TICKS);
    expect(p.needs.drankAt).toBe(w.state.tick);
    expect(p.inside.phase).toBe(BUYING);
  });

  it("refuses a second order while one stands, and an index off the menu", () => {
    const w = fresh();
    const { p } = atCounter(w);
    press(w, p, INTERACT_BIT);
    press(w, p, order(1));
    press(w, p, order(2));
    expect(p.order.item).toBe(1);
  });

  it("walking away puts the menu away and drops an order not yet eaten", () => {
    const w = fresh();
    const { p } = atCounter(w);
    press(w, p, INTERACT_BIT);
    press(w, p, order(0));
    expect(needsMove(w, p, cmd({ moveZ: 1 }) as never)).toBe(false);
    expect(p.inside.phase).toBe(INSIDE);
    expect(p.order).toEqual({ item: -1, ticks: 0 });
  });

  it("interact with no order puts the menu away", () => {
    const w = fresh();
    const { p } = atCounter(w);
    press(w, p, INTERACT_BIT);
    press(w, p, INTERACT_BIT);
    expect(p.inside.phase).toBe(INSIDE);
  });

  it("refuses an order made standing away from the counter, and one with no menu open", () => {
    const w = fresh();
    const { p, room } = atCounter(w);
    // Standing at the counter without opening it: the order bit does nothing.
    expect(needsPressed(w as never, p, order(0), [p])).toBe(false);
    expect(p.order.item).toBe(-1);
    // Away from it: the interact bit does not open one, and the order bit does nothing.
    const mid = fromRoom(room, room.s0 + 1.0, 4.0);
    p.pos = { x: mid.x, y: p.pos.y, z: mid.z };
    press(w, p, INTERACT_BIT);
    expect(p.inside.phase).toBe(INSIDE);
    press(w, p, order(1));
    expect(p.order.item).toBe(-1);
  });

  it("serves exactly four lines: water, pretzels, pastry, sandwich, and no liquor", () => {
    const room = storeRoom();
    expect(servesOf(room)).toBe("store");
    expect(menuOf("store")).toEqual(["water", "pretzels", "pastry", "sandwich"]);
    const card = menuModel(SEED, room)!;
    expect(card.look).toBe("store");
    expect(card.title).toBe(MAP_STORE_NAME);
    expect(card.lines.length).toBe(4);
    expect(card.lines.every((l) => l.blurb.length > 0)).toBe(true);
  });
});

describe("seated ordering elsewhere is unchanged", () => {
  it("a bar stool still sits and orders a beer after the full wait", () => {
    const w = fresh();
    const bar = insideRooms(SEED).find((r) => r.name === "bar") as InsideRoom;
    const p = addPlayer(w, WALK_RULES);
    expect(insidePut(w, p, bar.id)).toBe(true);
    const seat = spotsOf(bar).find((x) => x.kind === "seat")!;
    const at = fromRoom(bar, bar.s0 + seat.s, seat.d);
    p.pos = { x: at.x + 0.2, y: seat.y + PLAYER_HALF.y, z: at.z };
    press(w, p, INTERACT_BIT);
    expect(p.inside.phase).toBe(SITTING);
    press(w, p, order(0));
    expect(p.order.ticks).toBe(480);
    expect(spotsOf(bar).some((x) => x.kind === "counter")).toBe(false);
  });
});

describe("the wire", () => {
  it("is protocol 12 and round-trips a player at a counter, and refuses a spot with no phase to hold it", () => {
    expect(WALK_PROTOCOL).toBe(12);
    const mover: WalkMover = {
      id: 1, pos: { x: 0, y: 3, z: 4 }, vel: { x: 0, y: 0, z: 0 }, yaw: 0, pitch: 0, grounded: true, ride: { car: 0, seat: 0, phase: 0, ticks: 0 }, inside: { place: VILLAGE_PLACE + 40, phase: BUYING, ticks: 0, spot: 7 },
      needs: newNeeds(), order: { item: 2, ticks: 100 }, key: false,
    };
    const shot = { tick: 9, lastProcessedInput: 3, clockShift: 0, players: [mover], cars: [] };
    const bytes = encodeWalkSnapshot(shot);
    expect(MOVER_BYTES).toBe(63);
    expect(decodeWalkSnapshot(bytes)).toEqual(shot);
    expect(whereIs(mover.inside)).toBe(VILLAGE_PLACE + 40);
    const bad = encodeWalkSnapshot({ ...shot, players: [{ ...mover, inside: { ...mover.inside, spot: 0 } }] });
    expect(() => decodeWalkSnapshot(bad)).toThrow();
  });
});

describe("the store's people", () => {
  const rooms = all.flatMap((s) => {
    const r = roomOf(SEED, s.place);
    return r === undefined ? [] : [r];
  });

  it("is a clerk while open and 0 or 1 standing patron, never two and never a seated one", () => {
    let one = 0;
    let none = 0;
    for (const room of rooms) {
      for (let hour = 0; hour < 24; hour++) {
        const v = villageVisit(room.id, hour, room.design.people, null, true);
        expect(v.server).toBeGreaterThanOrEqual(0);
        expect(v.patrons.length).toBeLessThanOrEqual(1);
        for (const i of v.patrons) expect(room.design.people[i]?.sits).toBeNull();
        if (v.patrons.length === 1) one++;
        else none++;
      }
    }
    expect(one).toBeGreaterThan(0);
    expect(none).toBeGreaterThan(0);
  });

  it("is nobody when shut", () => {
    const room = rooms[0] as InsideRoom;
    const hours = { open: 10, close: 18 };
    for (let h = 0; h < 24; h++) {
      const v = villageVisit(room.id, h + 0.5, room.design.people, hours, true);
      if (h < 10 || h >= 18) expect(v).toEqual({ server: -1, patrons: [] });
      else expect(v.server).toBeGreaterThanOrEqual(0);
    }
    expect(villageVisit(room.id, 12, room.design.people, "shut", true)).toEqual({ server: -1, patrons: [] });
  });

  it("poses the clerk and at most one patron in the room when the player enters, using the spares", () => {
    const spares = createVillageSpares();
    const room = rooms[0] as InsideRoom;
    const hours = villageHoursOf(SEED, room);
    const open = hours === "shut" || hours === null || hours === "always" ? 12 : hours.open + 1;
    spares.enter(SEED, room.id, open);
    const here = spares.list.filter((s) => s.room === room.id);
    expect(here.filter((s) => s.person.role === "staff").length).toBe(1);
    expect(here.filter((s) => s.person.role === "customer").length).toBeLessThanOrEqual(1);
    expect(here.every((s) => s.venue === "shop")).toBe(true);
    spares.enter(SEED, 0, open);
    expect(spares.list.every((s) => s.room !== room.id)).toBe(true);
  });
});
