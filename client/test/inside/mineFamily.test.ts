/** Mines as a family of rooms: ids, `roomOf`, the door's press and the hold, the way out, a missing mine, the wire, the drawing part's leaving a mine alone, and `goin mine`. */
import "../../src/terrain.js";
import { PLAYER_HALF } from "@csarkosh/engine/sim/constants";
import { describe, expect, it } from "vitest";
import { goinTarget } from "../../src/game/doors.js";
import { roomDrawn, setRoomDrawn } from "../../src/game/insideReady.js";
import { createInsideParts, wantedOf } from "../../src/game/town/insideParts.js";
import { decodeWalkSnapshot, encodeWalkSnapshot, WALK_PROTOCOL, type WalkMover } from "../../src/net.js";
import { INTERACT_BIT } from "../../src/sim/car/tuning.js";
import { newRide } from "../../src/sim/car/rules.js";
import { minePlan } from "../../src/sim/forest/mine.js";
import { mineSite, MINE_SITE_OK } from "../../src/sim/forest/mineSite.js";
import { FOREST_ORIGIN_X } from "../../src/sim/forest/tunables.js";
import {
  arriveIn, arriveOut, DOOR_TICKS, GOING_IN, GOING_OUT, INSIDE, isPlaceId, isVillagePlace, newInside, OUTSIDE, roomOf, streetDoorAt, type Inside, type InsideRoom,
} from "../../src/sim/inside/rooms.js";
import { MINE_PLACE, minePlaceOf, mineRoomOf, nearestOpenMine } from "../../src/sim/inside/mineRooms.js";
import { insideMove, insidePressed, insideStep, insidePut, type Insider, type InsideWorld } from "../../src/sim/inside/rules.js";

const SEED = 7;

function findMines(seed: number, want: (closure: number) => boolean, n: number): { mi: number; mj: number }[] {
  const out: { mi: number; mj: number }[] = [];
  for (let mj = -12; mj < 12 && out.length < n; mj++) {
    for (let mi = 0; mi < 24 && out.length < n; mi++) {
      if (MINE_SITE_OK[mineSite(seed, mi, mj)] !== 1) continue;
      const plan = minePlan(seed, mi, mj);
      if (plan !== null && want(plan.closure)) out.push({ mi, mj });
    }
  }
  return out;
}
const OPEN = findMines(SEED, (c) => c === 0, 2);
const GATED = findMines(SEED, (c) => c !== 0, 1);

const world = (): InsideWorld => ({ forest: { seed: SEED }, state: { cars: [], players: new Map() }, ground: null }) as unknown as InsideWorld;
const walker = (x: number, y: number, z: number, inside: Inside = newInside()): Insider =>
  ({ pos: { x, y, z }, vel: { x: 0, y: 0, z: 0 }, grounded: true, ride: newRide(), inside, key: false, yaw: 0, pitch: 0 }) as unknown as Insider;
const mover = (inside: Inside): WalkMover => ({
  id: 1, pos: { x: 10.5, y: 3, z: -4 }, vel: { x: 0, y: 0, z: 0 }, yaw: 1, pitch: 0, grounded: true, ride: newRide(), inside,
  needs: { drankAt: -1, ateAt: -1, sleptAt: -1, washedAt: -1, drinks: 0, drinksAt: -1 }, order: { item: -1, ticks: 0 }, key: false,
});
const snap = (players: WalkMover[]) => ({ tick: 5, lastProcessedInput: 0, clockShift: 0, players, cars: [] });

describe("mines are a family of rooms", () => {
  it("has mines to test", () => {
    expect(OPEN.length).toBe(2);
    expect(GATED.length).toBe(1);
  });

  it("the id is a place; an open mine's room is found by roomOf, a gated one's is not, and no mine is a village", () => {
    const a = OPEN[0] as { mi: number; mj: number };
    const id = minePlaceOf(a.mi, a.mj);
    expect(isPlaceId(minePlaceOf(1, 1))).toBe(true);
    expect(isPlaceId(MINE_PLACE + 0.5)).toBe(false);
    expect(isVillagePlace(minePlaceOf(1, 1))).toBe(false);
    expect(roomOf(SEED, id)?.id).toBe(id);
    expect(roomOf(SEED, id)?.name).toBe("mine");
    const g = GATED[0] as { mi: number; mj: number };
    expect(roomOf(SEED, minePlaceOf(g.mi, g.mj))).toBeUndefined();
  });

  it("a press at the boards goes in, the hold ends on the floor, a press at the mouth goes out to the boards", () => {
    const a = OPEN[0] as { mi: number; mj: number };
    const room = roomOf(SEED, minePlaceOf(a.mi, a.mj)) as InsideRoom;
    const w = world();
    const out = arriveOut(room);
    const p = walker(out.x, out.y, out.z);
    expect(streetDoorAt(SEED, p.pos)?.id).toBe(room.id);
    expect(insidePressed(w, p, INTERACT_BIT)).toBe(true);
    expect(p.inside).toEqual({ place: room.id, phase: GOING_IN, ticks: DOOR_TICKS, spot: 0 });
    for (let i = 0; i < DOOR_TICKS; i++) insideStep(w, p);
    const inn = arriveIn(room);
    expect(p.inside.phase).toBe(INSIDE);
    expect(p.pos.x).toBeCloseTo(inn.x, 6);
    expect(p.pos.z).toBeCloseTo(inn.z, 6);
    expect(p.pos.y - PLAYER_HALF.y).toBeCloseTo(room.floorY, 6);
    expect(p.pos.y).toBeGreaterThan(room.streetY + 250);
    expect(insidePressed(w, p, INTERACT_BIT)).toBe(true);
    expect(p.inside.phase).toBe(GOING_OUT);
    for (let i = 0; i < DOOR_TICKS; i++) insideStep(w, p);
    expect(p.inside.phase).toBe(OUTSIDE);
    expect(Math.abs(p.pos.x - out.x) + Math.abs(p.pos.z - out.z)).toBeLessThan(0.01);
    expect(p.pos.y).toBeCloseTo(room.streetY + PLAYER_HALF.y, 6);
  });

  it("a player whose place is a mine with no mine is put outside in one call, never held", () => {
    const g = GATED[0] as { mi: number; mj: number };
    const p = walker(0, 0, 0, { place: minePlaceOf(g.mi, g.mj), phase: INSIDE, ticks: 0, spot: 0 });
    expect(insideMove(world(), p, { buttons: 0, yaw: 0, pitch: 0, dt: 1 / 60 } as never)).toBe(false);
    expect(p.inside).toEqual(newInside());
    const q = walker(0, 0, 0, { place: minePlaceOf(g.mi, g.mj), phase: GOING_IN, ticks: 1, spot: 0 });
    insideStep(world(), q);
    expect(q.inside).toEqual(newInside());
  });

  it("goin mine and goin mine deep put the player at the nearest open mine, or nowhere", () => {
    const a = OPEN[0] as { mi: number; mj: number };
    const room = roomOf(SEED, minePlaceOf(a.mi, a.mj)) as InsideRoom;
    const at = arriveOut(room);
    const id = goinTarget(SEED, "mine", at);
    expect(id).toBe(nearestOpenMine(SEED, at.x, at.z)?.id);
    expect(mineRoomOf(SEED, id as number)).toBeDefined();
    const p = walker(at.x, at.y, at.z);
    expect(insidePut(world(), p, id as number, "deep")).toBe(true);
    expect(p.inside.phase).toBe(INSIDE);
    expect(goinTarget(SEED, "mine", { x: FOREST_ORIGIN_X - 1e6, z: 0 })).toBeUndefined();
    expect(goinTarget(SEED, "mine")).toBeUndefined();
  });
});

describe("a mine's place on the wire", () => {
  it("round-trips in protocol 13, and an id with no cell is refused", () => {
    expect(WALK_PROTOCOL).toBe(13);
    const a = OPEN[0] as { mi: number; mj: number };
    const place = minePlaceOf(a.mi, a.mj);
    const back = decodeWalkSnapshot(encodeWalkSnapshot(snap([mover({ place, phase: INSIDE, ticks: 0, spot: 0 })])));
    expect(back.players[0]?.inside.place).toBe(place);
    expect(() => decodeWalkSnapshot(encodeWalkSnapshot(snap([mover({ place: MINE_PLACE, phase: INSIDE, ticks: 0, spot: 0 })])))).toThrow();
  });
});

describe("the town's drawing part leaves a mine alone", () => {
  it("builds nothing for a mine id, holds nothing and does not write whether the room is drawn", () => {
    const a = OPEN[0] as { mi: number; mj: number };
    const place = minePlaceOf(a.mi, a.mj);
    const parts = createInsideParts({ ground: { seed: SEED } } as never);
    setRoomDrawn(false);
    for (const inside of [{ place, phase: INSIDE, ticks: 0, spot: 0 }, { place, phase: GOING_IN, ticks: 5, spot: 0 }, { place, phase: GOING_OUT, ticks: 20, spot: 0 }] as Inside[]) {
      expect(wantedOf(inside)).toBe(place);
      parts.frame(inside);
      expect(parts.built()).toBe(0);
      expect(roomDrawn()).toBe(false);
    }
    setRoomDrawn(true);
  });
});
