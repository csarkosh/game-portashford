/** A village room's id on the wire (a uint32 after the mover's old fields), and the hot asks that must allocate nothing. */
import { describe, expect, it } from "vitest";
import { decodeWalkSnapshot, encodeWalkSnapshot, MOVER_BYTES, WALK_PROTOCOL, whereIs, type WalkMover, type WalkSnapshot } from "../../src/net.js";
import { newRide } from "../../src/sim/car/rules.js";
import { INSIDE, GOING_IN, roomOf, streetDoorAt, VILLAGE_PLACE, type Inside } from "../../src/sim/inside/rooms.js";
import { arriveOut } from "../../src/sim/inside/rooms.js";
import { shops } from "./villageRoomsHelp.js";

const mover = (id: number, inside: Inside): WalkMover => ({
  id, pos: { x: 10.5, y: 3, z: -4 }, vel: { x: 0, y: 0, z: 0 }, yaw: 1, pitch: 0, grounded: true, ride: newRide(), inside,
  needs: { drankAt: -1, ateAt: -1, sleptAt: -1, washedAt: -1, drinks: 0, drinksAt: -1 }, order: { item: -1, ticks: 0 }, key: false,
});
const snap = (players: WalkMover[]): WalkSnapshot => ({ tick: 5, lastProcessedInput: 0, clockShift: 0, players, cars: [] });

describe("a player's room on the wire", () => {
  it("carries a town room's id and a village's, up to the largest highway window, in a uint32", () => {
    expect(MOVER_BYTES).toBe(63);
    expect(WALK_PROTOCOL).toBe(11);
    const big = VILLAGE_PLACE + (2 ** 20 + 40000 + 1024) * 32 + 31;
    expect(big).toBeLessThan(2 ** 32);
    const places = [5, VILLAGE_PLACE + 1025 * 32, 33587265, big];
    const back = decodeWalkSnapshot(encodeWalkSnapshot(snap(places.map((place, i) => mover(i + 1, { place, phase: i % 2 === 0 ? INSIDE : GOING_IN, ticks: i % 2 === 0 ? 0 : 20, spot: 0 })))));
    expect(back.players.map((p) => p.inside.place)).toEqual(places);
    expect(back.players.map((p) => whereIs(p.inside))).toEqual([5, 0, 33587265, 0]);
  });
});

describe("the hot asks of a village's room", () => {
  it("allocate nothing once the room is made: roomOf, and streetDoorAt at a door and away from one", () => {
    const s = shops([20261121])[0] as ReturnType<typeof shops>[number];
    const room = roomOf(s.seed, s.place);
    expect(room).toBeDefined();
    const at = arriveOut(room as NonNullable<typeof room>);
    const away = { x: at.x + 300, y: at.y, z: at.z };
    const run = (n: number): void => {
      for (let i = 0; i < n; i++) {
        roomOf(s.seed, s.place);
        streetDoorAt(s.seed, at);
        streetDoorAt(s.seed, away);
      }
    };
    run(2000);
    const before = process.memoryUsage().heapUsed;
    run(200_000);
    const grew = process.memoryUsage().heapUsed - before;
    expect(grew).toBeLessThan(6 * 1024 * 1024);
  });
});
