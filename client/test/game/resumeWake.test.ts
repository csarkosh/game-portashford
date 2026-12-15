/**
 * A resumed game (`game/save/saveSide.ts`): wherever it was saved, the player wakes by their bed at the lodging with the key, the car waits at the curb by its door, and the
 * needs, the hour and the map are as they were.
 */
import "../../src/terrain.js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PLAYER_HALF } from "@csarkosh/engine/sim/constants";
import { addPlayer } from "@csarkosh/engine/sim/tick";
import type { WalkSessionHost } from "../../src/game.js";
import { createSaveSide, currentStamp, restoreSave, SAVE_PREFIX } from "../../src/game/save/saveSide.js";
import { weatherTicks } from "../../src/game/weather/clock.js";
import { needAges, parseSave, readSave, saveOf, writeSave, type SaveFrame, type SavedGame, type SaveStore } from "../../src/game/save/saveData.js";
import { CLOCK_ASK } from "../../src/game/dayClock.js";
import { HAND_SWITCH } from "../../src/game/hand/handSwitch.js";
import { WATCH_SEEN } from "../../src/game/hand/watchSeen.js";
import { nav, resetNav } from "../../src/game/map/mapNav.js";
import { WAKE_ASK } from "../../src/game/needs/sleepScene.js";
import { WALK_RULES, type WalkWorld, type Walker } from "../../src/sim.js";
import { carBy, carStart, newCar } from "../../src/sim/car/start.js";
import { FOOT, SEATED, type Car } from "../../src/sim/car/types.js";
import { arriveOut, fromRoom, INSIDE, insideRooms, OUTSIDE, type InsideRoom } from "../../src/sim/inside/rooms.js";
import { newNeeds, HOUR_TICKS } from "../../src/sim/needs/needs.js";
import { spotsOf } from "../../src/sim/needs/spots.js";
import { worldFor } from "../townWorld/world.js";
import { GAME_SEEDS } from "../inside/seeds.js";

const SEED = GAME_SEEDS[0] as number;
// The token's hash is not this seed: the address's token is taken to be the world's own.
vi.mock("@csarkosh/engine/game/seed", () => ({ seedFromToken: () => GAME_SEEDS[0] }));

const lodging = (): InsideRoom => insideRooms(SEED).find((r) => r.name === "lodging") as InsideRoom;

function hostWorld(): WalkWorld {
  const w = worldFor(SEED);
  w.state = { tick: 9 * HOUR_TICKS, players: new Map(), nextEntityId: 1, clockShift: 0, rngSeed: SEED | 0, cars: [newCar(SEED, 1)] };
  return w;
}

/** A save made driving far down the highway, never checked in, with the torch and watch on and the lamps lit. */
function farSave(w: WalkWorld, world = { stamp: "s", levelId: "l", token: "abc", seed: SEED }): SavedGame {
  const car = { ...(w.state.cars[0] as Car), x: 40, z: 9000, lights: true };
  const needs = { ...newNeeds(), drankAt: w.state.tick - 3 * HOUR_TICKS, ateAt: w.state.tick, sleptAt: w.state.tick - HOUR_TICKS, washedAt: w.state.tick, drinksAt: w.state.tick };
  const frame: SaveFrame = {
    tick: w.state.tick, hour: 15.5, car, torch: true, watch: true, sport: true, map: { waypoints: [], dest: null, next: 4 },
    player: { pos: { x: 40, y: 80, z: 9000 }, yaw: 1, pitch: 0.3, inside: { place: 0, phase: OUTSIDE, ticks: 0, spot: 0 }, ride: { phase: SEATED, seat: 0, car: 1 }, needs, key: false },
  };
  return parseSave(JSON.stringify(saveOf(frame, world, 0))) as SavedGame;
}

/** The player is by the bed in the lodging's room, the car at the curb by its door. */
function expectAtLodging(w: WalkWorld, p: Walker): void {
  const room = lodging();
  expect(p.inside).toEqual({ place: room.id, phase: INSIDE, ticks: 0, spot: 0 });
  const bed = spotsOf(room).find((s) => s.kind === "bed")!;
  const at = fromRoom(room, room.s0 + bed.s, bed.d);
  expect(Math.hypot(p.pos.x - at.x, p.pos.z - at.z)).toBeLessThan(2.5);
  expect(p.pos.y - PLAYER_HALF.y - bed.y).toBeCloseTo(0, 1);
  expect(p.ride.phase).toBe(FOOT);
  expect(p.key).toBe(true);
  const car = w.state.cars[0] as Car;
  const door = arriveOut(room);
  const spot = carBy(SEED, door.x, door.z);
  expect([car.x, car.z, car.hx, car.hz]).toEqual([spot.x, spot.z, spot.hx, spot.hz]);
  expect(Math.hypot(car.x - door.x, car.z - door.z)).toBeLessThan(40);
  expect(car.seats).toEqual([0, 0, 0, 0]);
  expect(car.lights).toBe(false);
  expect(car.speed).toBe(0);
}

afterEach(() => {
  vi.unstubAllGlobals();
  resetNav();
  CLOCK_ASK.hour = null;
  WAKE_ASK.on = false;
});

describe("the car's place by the lodging", () => {
  it("is found by the same search as the car's start, which is unchanged", () => {
    const at = carStart(SEED);
    expect(at).toEqual(carStart(SEED));
    const door = arriveOut(lodging());
    const by = carBy(SEED, door.x, door.z);
    expect(Math.hypot(by.x - door.x, by.z - door.z)).toBeGreaterThan(3);
  });
});

describe("a resumed game", () => {
  it("wakes by the bed with the key and the car outside, from a save made driving far off and never checked in", () => {
    const w = hostWorld();
    const s = farSave(w);
    const p = addPlayer(w, WALK_RULES) as Walker;
    expect(restoreSave(w, p, s)).toBe(true);
    expectAtLodging(w, p);
    expect(needAges(p.needs, w.state.tick)).toEqual(s.needs);
    expect(w.state.clockShift).toBe(0);
  });

  it("asks no wake of a player who cannot be stood in the room", () => {
    const w = hostWorld();
    const p = addPlayer(w, WALK_RULES) as Walker;
    p.ride = { car: 1, seat: 0, phase: SEATED, ticks: 0 };
    expect(restoreSave(w, p, farSave(w))).toBe(false);
  });

  it("at the host's first frame: the hour and the map as saved, the torch and watch off, and the wake asked of the screen, once", () => {
    vi.stubGlobal("location", { pathname: "/game/abc" });
    const w = hostWorld();
    const store = (() => {
      const map = new Map<string, string>();
      return { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v), removeItem: (k: string) => void map.delete(k) } as SaveStore;
    })();
    const saved = farSave(w, { stamp: currentStamp(), levelId: w.forest.levelId, token: "abc", seed: SEED });
    writeSave(store, SAVE_PREFIX, { ...saved, weatherTicks: 130000 });
    const input = { look: [NaN, NaN] as number[], setLook(yaw: number, pitch: number) { this.look = [yaw, pitch]; } };
    const base = { hostStarted: () => undefined, afterSync: () => undefined, dispose: () => undefined } as unknown as Parameters<typeof createSaveSide>[1];
    const side = createSaveSide({ seed: SEED, input } as unknown as WalkSessionHost, base, store, () => 123);
    const p = addPlayer(w, WALK_RULES) as Walker;
    HAND_SWITCH.on = true;
    WATCH_SEEN.on = true;
    side.hostStarted({ world: w } as never);
    expect(WAKE_ASK.on).toBe(false);
    side.afterSync(w, w.state, p.id, p, null);
    expectAtLodging(w, p);
    expect(input.look).toEqual([p.yaw, 0]);
    expect(CLOCK_ASK.hour).toBe(15.5);
    expect(weatherTicks(w, w.state)).toBe(130000);
    w.state.tick += 25;
    expect(nav.next).toBe(4);
    expect([HAND_SWITCH.on, WATCH_SEEN.on]).toEqual([false, false]);
    expect(WAKE_ASK.on).toBe(true);
    WAKE_ASK.on = false;
    side.afterSync(w, w.state, p.id, p, null);
    expect(WAKE_ASK.on).toBe(false);
    side.dispose();
    expect(readSave(store, SAVE_PREFIX)?.weatherTicks).toBe(130025);
  });
});
