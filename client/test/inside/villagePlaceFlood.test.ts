/**
 * A place id read off a peer's snapshot or a save is held to what a world could have made before it is believed, and an id that passes makes at most `PLACE_MAKES_MAX` villages the world has not made:
 * a flood of distinct well-formed ids makes no more villages and keeps no more rooms than that, and a real player in a room of a village (made by walking up to it, or the first of those a peer names) is stepped as before.
 */
import { describe, expect, it } from "vitest";
import { decodeWalkSnapshot, encodeWalkSnapshot, type WalkMover, type WalkSnapshot } from "../../src/net.js";
import { parseSave, saveOf, type SaveFrame } from "../../src/game/save/saveData.js";
import { newCar } from "../../src/sim/car/start.js";
import { FOOT } from "../../src/sim/car/types.js";
import { newNeeds } from "../../src/sim/needs/needs.js";
import { worldFor } from "../townWorld/world.js";
import { newRide } from "../../src/sim/car/rules.js";
import { INSIDE, insideRooms, isPlaceId, isVillagePlaceId, PLACE_MAKES_MAX, PLACE_WINDOW_MAX, roomOf, TOWN_ROOMS, VILLAGE_PLACE, villageRoomCount, type Inside } from "../../src/sim/inside/rooms.js";
import { insideMove } from "../../src/sim/inside/rules.js";
import { dropVillageRooms } from "../../src/sim/inside/villageRooms.js";
import { dropVillages, heldCount, MADE } from "../../src/sim/villages/lookup.js";
import { VG_K_BIAS, VH_K0 } from "../../src/sim/town/villageTuning.js";
import { shops } from "./villageRoomsHelp.js";

const SEED = 20261121;
const mover = (inside: Inside): WalkMover => ({
  id: 1, pos: { x: 10.5, y: 3, z: -4 }, vel: { x: 0, y: 0, z: 0 }, yaw: 1, pitch: 0, grounded: true, ride: newRide(), inside,
  needs: { drankAt: -1, ateAt: -1, sleptAt: -1, washedAt: -1, drinks: 0, drinksAt: -1 }, order: { item: -1, ticks: 0 }, key: false,
});
const snap = (inside: Inside): ArrayBuffer => encodeWalkSnapshot({ tick: 5, lastProcessedInput: 0, clockShift: 0, players: [mover(inside)], cars: [] } as WalkSnapshot);
const idOf = (k: number, index: number): number => VILLAGE_PLACE + (k + VG_K_BIAS) * 32 + index;

describe("which numbers are places", () => {
  it("are 0, the town's rooms, and village ids of a valley or a highway window the world can address", () => {
    expect(TOWN_ROOMS).toBe(5);
    for (const ok of [0, 1, 5, 6, 255, idOf(1, 0), idOf(-1023, 31), idOf(1023, 3), idOf(VH_K0 + 3, 7), idOf(VH_K0 - 6, 2), idOf(VH_K0 + PLACE_WINDOW_MAX, 31)]) expect(isPlaceId(ok), String(ok)).toBe(true);
    for (const bad of [-1, 256, 2.5, NaN, Infinity, 4294967296, 2 ** 40, idOf(0, 1), idOf(1024, 0), idOf(-1024, 0), idOf(5000, 0), idOf(VH_K0 / 2, 0), idOf(VH_K0 + PLACE_WINDOW_MAX + 1, 0), idOf(VH_K0 - PLACE_WINDOW_MAX - 1, 0)]) {
      expect(isPlaceId(bad), String(bad)).toBe(false);
    }
    expect(isVillagePlaceId(5)).toBe(false);
    expect(isVillagePlaceId(255)).toBe(false);
  });

  it("a snapshot with a player in a room no world has is refused, as a malformed mover is", () => {
    for (const place of [256, idOf(5000, 0), 4294967295]) expect(() => decodeWalkSnapshot(snap({ place, phase: INSIDE, ticks: 0, spot: 0 })), String(place)).toThrow();
    const real = (shops([SEED])[0] as ReturnType<typeof shops>[number]).place;
    expect(decodeWalkSnapshot(snap({ place: real, phase: INSIDE, ticks: 0, spot: 0 })).players[0]?.inside.place).toBe(real);
  });

  it("a save naming such a room is no save", () => {
    const real = (shops([SEED])[0] as ReturnType<typeof shops>[number]).place;
    const w = worldFor(SEED);
    const frame = (place: number): SaveFrame => ({
      tick: 0, hour: 12, car: newCar(SEED, 1), torch: false, watch: false, sport: false, map: { waypoints: [], dest: null, next: 1 },
      player: { pos: { x: 1, y: 2, z: 3 }, yaw: 0, pitch: 0, inside: { place, phase: INSIDE, ticks: 0, spot: 0 }, ride: { phase: FOOT, seat: 0, car: 0 }, needs: newNeeds(), key: false },
    });
    const text = (place: number): string => JSON.stringify(saveOf(frame(place), { stamp: "s", levelId: "l", token: "t", seed: SEED }, 0));
    expect(w).toBeDefined();
    expect(parseSave(text(real))?.room.place).toBe(real);
    expect(parseSave(text(2))?.room.place).toBe(2);
    for (const bad of [256, idOf(5000, 0), 4294967295, 1.5]) expect(parseSave(text(bad)), String(bad)).toBeNull();
  });
});

describe("a flood of well-formed ids", () => {
  it("makes at most PLACE_MAKES_MAX villages, keeps a bounded number of them and of rooms, and leaves the rest 'not now'", () => {
    dropVillages();
    dropVillageRooms();
    const before = MADE[0] as number;
    let rooms = 0;
    for (let k = -1023; k <= 1023; k++) for (let i = 0; i < 32; i++) if (roomOf(SEED, idOf(k, i)) !== undefined) rooms++;
    for (let w = -200; w <= 200; w++) for (let i = 0; i < 32; i += 8) roomOf(SEED, idOf(VH_K0 + w, i));
    expect((MADE[0] as number) - before).toBeLessThanOrEqual(PLACE_MAKES_MAX);
    expect(heldCount()).toBeLessThanOrEqual(PLACE_MAKES_MAX + 4096);
    expect(villageRoomCount()).toBeLessThanOrEqual(PLACE_MAKES_MAX * 32);
    expect(rooms).toBeLessThanOrEqual(PLACE_MAKES_MAX * 32);
    // Ids that are no place at all make and keep nothing.
    const held = heldCount();
    const kept = villageRoomCount();
    for (let n = 0; n < 20000; n++) roomOf(SEED, 4294967295 - n * 7919);
    expect(heldCount()).toBe(held);
    expect(villageRoomCount()).toBe(kept);
  });

  it("leaves a real player's room as it was: a room of a village not yet made resolves once, and a made one resolves always", () => {
    dropVillages();
    dropVillageRooms();
    const s = shops([SEED])[0] as ReturnType<typeof shops>[number];
    dropVillages();
    dropVillageRooms();
    // A flood that has used the allowance up leaves the villages already made (walked up to, or the first named) as they are.
    expect(roomOf(SEED, s.place)).toBeDefined();
    for (let k = -1023; k <= 1023; k++) roomOf(SEED, idOf(k, 0));
    expect(roomOf(SEED, s.place)?.id).toBe(s.place);
  });

  it("holds a player in a village room not made yet where they stand (not now), and never puts them in the street", () => {
    dropVillages();
    dropVillageRooms();
    const s = shops([SEED])[0] as ReturnType<typeof shops>[number];
    dropVillages();
    dropVillageRooms();
    for (let k = -1023; k <= 1023; k++) roomOf(SEED, idOf(k, 1));
    for (let w = -300; w <= 300; w++) roomOf(SEED, idOf(VH_K0 + w, 1));
    // Whether or not this id's village was among those made, the step either walks the room or holds the player: the place is kept.
    const p = { inside: { place: s.place, phase: INSIDE, ticks: 0, spot: 0 }, pos: { x: 0, y: 0, z: 0 }, vel: { x: 0, y: 0, z: 0 }, ride: newRide(), grounded: true, yaw: 0, pitch: 0, key: false };
    const world = { forest: { seed: SEED } } as unknown as Parameters<typeof insideMove>[0];
    insideMove(world, p as unknown as Parameters<typeof insideMove>[1], { dt: 1 / 60, forward: 0, strafe: 0, yaw: 0, pitch: 0, buttons: 0, jump: false } as unknown as Parameters<typeof insideMove>[2]);
    expect(p.inside.place).toBe(s.place);
  });
});
