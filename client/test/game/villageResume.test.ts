/**
 * A saved game made at a village, put back (`game/save/saveSide.ts`), on the played world: PARKER MEADOWS (a highway village, window -1) and ELKHORN FORD (valley 1). Standing in the lane or the side street, the player resumes at the same x and z on the
 * walked ground (the terrace, not the raw hillside); driving the car parked there, the car stands on the village's ground with the player seated; mid-order at a store's counter, the player resumes at the room's door with no order held and the needs as they were; and
 * the host's first frame (`createSaveSide`) puts all of it back once the far window the save stands in is held, and never before the host's session has started.
 */
import "../../src/terrain.js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PLAYER_HALF } from "@csarkosh/engine/sim/constants";
import type { InputCommand } from "@csarkosh/engine/sim/core";
import { addPlayer, tickPlayers } from "@csarkosh/engine/sim/tick";
import type { WalkSessionHost } from "../../src/game.js";
import { createSaveSide, currentStamp, resumable, restoreSave, SAVE_PREFIX } from "../../src/game/save/saveSide.js";
import { needAges, parseSave, readSave, saveOf, writeSave, type SaveFrame, type SavedGame, type SaveStore } from "../../src/game/save/saveData.js";
import { resetNav, nav } from "../../src/game/map/mapNav.js";
import { holdStops } from "../../src/worldStops.js";
import { WALK_RULES, type WalkWorld, type Walker } from "../../src/sim.js";
import { wheelPoints } from "../../src/sim/car/body.js";
import { newCar } from "../../src/sim/car/start.js";
import { FOOT, SEATED, type Car } from "../../src/sim/car/types.js";
import { arriveIn, BUYING, INSIDE, OUTSIDE, roomOf, VILLAGE_PLACE } from "../../src/sim/inside/rooms.js";
import { HOUR_TICKS, newNeeds } from "../../src/sim/needs/needs.js";
import { farHeld } from "../../src/sim/roadside/farWalk.js";
import { highwayHeld } from "../../src/sim/villages/lookup.js";
import { FAR_LENGTH } from "../../src/sim/roadside/farLattice.js";
import { B_ID, B_KIND, BUILDING_STRIDE, KIND_STORE, highwayCentreAt, villagePlaneAt, type Village } from "../../src/sim/villages/record.js";
import { census } from "../villages/census.js";
import { village } from "../villages/highwayCensus.js";
import { groundOf, worldFor } from "../townWorld/world.js";

const SEED = 20261121;
// The token's hash is not this seed (the played world's seed is the one the tests' towns are made on): the address's token is taken to be the world's own.
vi.mock("@csarkosh/engine/game/seed", () => ({ seedFromToken: () => 20261121 }));

const parker = village(SEED, -1) as Village;
const elk = census(SEED)[7] as Village;

/** A frame's seq for the commands. */
let seq = 0;
const idle = (): InputCommand => ({ seq: ++seq, moveX: 0, moveZ: 0, yaw: 0, pitch: 0, buttons: 0 });

function hostWorld(): WalkWorld {
  const w = worldFor(SEED);
  w.state = { tick: 5000, players: new Map(), nextEntityId: 1, clockShift: 0, rngSeed: SEED | 0, cars: [newCar(SEED, 1)] };
  return w;
}

/** The game's half of a session below the save's: it does nothing (`WALK_SIDE` is the same, and needs the whole renderer). */
const BASE = { hostStarted: () => undefined, afterSync: () => undefined, dispose: () => undefined } as unknown as Parameters<typeof createSaveSide>[1];

const WORLD = { stamp: "s", levelId: "l", token: "abc", seed: SEED };

function frameAt(w: WalkWorld, over: Partial<SaveFrame["player"]> & { car?: Car } = {}): SaveFrame {
  const { car, ...player } = over;
  return {
    tick: w.state.tick, hour: 12, car: car ?? (w.state.cars[0] as Car), torch: false, watch: false, sport: false, map: { waypoints: [], dest: null, next: 1 },
    player: { pos: { x: 0, y: 80, z: 0 }, yaw: 0.7, pitch: -0.1, inside: { place: 0, phase: OUTSIDE, ticks: 0, spot: 0 }, ride: { phase: FOOT, seat: 0, car: 0 }, needs: newNeeds(), key: false, ...player },
  };
}

function savedOf(frame: SaveFrame, world = WORLD): SavedGame {
  const s = parseSave(JSON.stringify(saveOf(frame, world, 0)));
  expect(s).not.toBeNull();
  return s as SavedGame;
}

function memory(): SaveStore & { map: Map<string, string> } {
  const map = new Map<string, string>();
  return { map, getItem: (k) => map.get(k) ?? null, setItem: (k, v) => void map.set(k, v), removeItem: (k) => void map.delete(k) };
}

/** The places a player stands outdoors in a village: its lane (14 m inland of the highway, mid-length) and its side street (20 m up it). */
const LANE_Z = (parker.zA + parker.zB) / 2;
const SPOTS: { name: string; v: Village; x: number; z: number }[] = [
  { name: "PARKER MEADOWS' lane", v: parker, x: highwayCentreAt(parker, LANE_Z) + 14, z: LANE_Z },
  { name: "ELKHORN FORD's side street", v: elk, x: (elk.streetGeo[1] as number) + (elk.streetGeo[3] as number) * 20, z: (elk.streetGeo[2] as number) + (elk.streetGeo[4] as number) * 20 },
];

afterEach(() => {
  vi.unstubAllGlobals();
  resetNav();
});

describe("a save made standing outdoors in a village", () => {
  for (const spot of SPOTS) {
    it(`${spot.name}: is put back at the same x and z, its feet on the walked ground there (the terrace) within 0.1 m after the first ticks, and never under it`, () => {
      const w = hostWorld();
      const ground = groundOf(w);
      const here = ground.heightAt(spot.x, spot.z);
      // The walked ground is the village's graded plane there (the terrace), not the hillside round it.
      expect(Math.abs(here - villagePlaneAt(spot.v, spot.x, spot.z)), "the walked ground is the terrace").toBeLessThan(0.5);
      const s = savedOf(frameAt(w, { pos: { x: spot.x, y: here + PLAYER_HALF.y, z: spot.z } }));
      expect(resumable(SEED, s)).toBe(true);
      const p = addPlayer(w, WALK_RULES) as Walker;
      restoreSave(w, p, p.id, s);
      expect([p.pos.x, p.pos.z]).toEqual([spot.x, spot.z]);
      let lowest = Infinity;
      for (let i = 0; i < 90; i++) {
        tickPlayers(w, new Map([[p.id, idle()]]), WALK_RULES);
        lowest = Math.min(lowest, p.pos.y - PLAYER_HALF.y - ground.heightAt(p.pos.x, p.pos.z));
      }
      expect(Math.abs(p.pos.x - spot.x), "x").toBeLessThan(0.01);
      expect(Math.abs(p.pos.z - spot.z), "z").toBeLessThan(0.01);
      expect(Math.abs(p.pos.y - PLAYER_HALF.y - here), `feet ${(p.pos.y - PLAYER_HALF.y).toFixed(3)} on ${here.toFixed(3)}`).toBeLessThan(0.1);
      expect(lowest, "never under the ground").toBeGreaterThanOrEqual(-0.01);
    });
  }
});

describe("a save made driving the car parked in a village", () => {
  for (const spot of SPOTS) {
    it(`${spot.name}: puts the car on the village's ground, its four wheels' ground the walked ground within 0.05 m, with the player seated at the wheel`, () => {
      const w = hostWorld();
      const car = { ...(w.state.cars[0] as Car), x: spot.x, z: spot.z, hx: 0, hz: 1 };
      const s = savedOf(frameAt(w, { car, pos: { x: spot.x, y: 80, z: spot.z }, ride: { phase: SEATED, seat: 0, car: 1 } }));
      expect(s.driving).toBe(true);
      const p = addPlayer(w, WALK_RULES) as Walker;
      restoreSave(w, p, p.id, s);
      const live = w.state.cars[0] as Car;
      expect([live.x, live.z, live.hx, live.hz]).toEqual([spot.x, spot.z, 0, 1]);
      expect(p.ride.phase).toBe(SEATED);
      expect(live.seats[0]).toBe(p.id);
      const ground = groundOf(w);
      const wheels = new Float64Array(8);
      wheelPoints(live, wheels);
      let sum = 0;
      for (let i = 0; i < 8; i += 2) {
        const g = ground.heightAt(wheels[i] as number, wheels[i + 1] as number);
        sum += g;
        // Each wheel stands on the village's plane, the terrace.
        expect(Math.abs(g - villagePlaneAt(spot.v, wheels[i] as number, wheels[i + 1] as number)), `wheel ${i / 2} on the terrace`).toBeLessThan(0.5);
      }
      expect(Math.abs(live.y - sum / 4), `car at ${live.y.toFixed(3)}, wheels' ground ${(sum / 4).toFixed(3)}`).toBeLessThan(0.05);
      // The player sits where the seat is, over the car.
      expect(p.pos.y).toBeGreaterThan(live.y);
      expect(p.pos.y).toBeLessThan(live.y + 2.5);
    });
  }
});

describe("a save made mid-order at a village store's counter", () => {
  for (const [name, v] of [["PARKER MEADOWS", parker], ["ELKHORN FORD", elk]] as const) {
    it(`${name}: is put back at the room's door, in the room (INSIDE), with no order held and the needs as they were`, () => {
      let index = -1;
      for (let i = 0; i < v.buildingCount; i++) if (v.buildings[i * BUILDING_STRIDE + B_KIND] === KIND_STORE) index = i;
      expect(index).toBeGreaterThanOrEqual(0);
      const place = VILLAGE_PLACE + (v.buildings[index * BUILDING_STRIDE + B_ID] as number);
      const room = roomOf(SEED, place);
      expect(room, "the store has a room").toBeDefined();
      const w = hostWorld();
      const needs = { drankAt: w.state.tick - 3 * HOUR_TICKS, ateAt: w.state.tick - 5 * HOUR_TICKS, sleptAt: w.state.tick - 9 * HOUR_TICKS, washedAt: w.state.tick - 2 * HOUR_TICKS, drinks: 2, drinksAt: w.state.tick - HOUR_TICKS };
      const at = room as NonNullable<typeof room>;
      const counter = { x: at.ox + 3, y: at.floorY + PLAYER_HALF.y, z: at.oz + 3 };
      const s = savedOf(frameAt(w, { pos: counter, inside: { place, phase: BUYING, ticks: 0, spot: 1 }, needs }));
      expect(s.room).toEqual({ place, standing: false });
      expect(resumable(SEED, s)).toBe(true);
      const p = addPlayer(w, WALK_RULES) as Walker;
      p.order = { item: 2, ticks: 10 };
      restoreSave(w, p, p.id, s);
      expect(p.inside.place).toBe(place);
      expect(p.inside.phase).toBe(INSIDE);
      expect(p.inside.spot).toBe(0);
      expect(p.order).toEqual({ item: -1, ticks: 0 });
      const door = arriveIn(at);
      expect([p.pos.x, p.pos.y, p.pos.z]).toEqual([door.x, door.y, door.z]);
      expect(needAges(p.needs, w.state.tick)).toEqual(s.needs);
      expect(p.ride.phase).toBe(FOOT);
    });
  }
});

describe("the host's first frame (createSaveSide)", () => {
  const farOf = (z: number): number => Math.floor(z / FAR_LENGTH);

  function session(w: WalkWorld, store: SaveStore) {
    const input = { look: [NaN, NaN] as number[], setLook(yaw: number, pitch: number) { this.look = [yaw, pitch]; } };
    const host = { seed: SEED, input } as unknown as WalkSessionHost;
    return { host, input, side: createSaveSide(host, BASE, store, () => 123) };
  }

  it("puts a save made in PARKER MEADOWS' lane back at the first frame after the host starts, on the terrace, with its window held (as the page's `holdStops` holds it before the world is built), and nothing before", () => {
    vi.stubGlobal("location", { pathname: "/game/abc" });
    const w = hostWorld();
    const spot = SPOTS[0] as (typeof SPOTS)[number];
    const here = groundOf(w).heightAt(spot.x, spot.z);
    const store = memory();
    const mine = savedOf(frameAt(w, { pos: { x: spot.x, y: here + PLAYER_HALF.y, z: spot.z } }), { stamp: currentStamp(), levelId: w.forest.levelId, token: "abc", seed: SEED });
    writeSave(store, SAVE_PREFIX, mine);
    // The page holds the windows round the saved places while the world loads (`savedStarts`: the player's z and the car's), before any frame.
    holdStops({ seed: SEED }, [mine.player.z, mine.car.z]);
    // (Window -1 is in the home stretch, whose table `holdStops` makes first: the village is the one the lookup holds. A window past it is a far window, `farHeld`.)
    expect(highwayHeld(SEED, -1), "the village the player stands in is held").toBe(true);
    expect(farHeld(SEED, farOf(mine.player.z)) || farOf(mine.player.z) === -1, "its far window or the home stretch").toBe(true);
    const { side, input } = session(w, store);
    const p = addPlayer(w, WALK_RULES) as Walker;
    const home = { ...p.pos };
    // Before the host's session has started nothing is put back.
    side.afterSync(w, w.state, p.id, p, null);
    expect(p.pos).toEqual(home);
    side.hostStarted({ world: w } as never);
    // Started, but not yet a frame: still nothing.
    expect(p.pos).toEqual(home);
    // The first frame that has the host's own player.
    side.afterSync(w, w.state, p.id, p, null);
    expect([p.pos.x, p.pos.z]).toEqual([spot.x, spot.z]);
    expect(p.yaw).toBe(mine.player.yaw);
    expect(input.look).toEqual([mine.player.yaw, mine.player.pitch]);
    for (let i = 0; i < 90; i++) tickPlayers(w, new Map([[p.id, idle()]]), WALK_RULES);
    expect(Math.abs(p.pos.y - PLAYER_HALF.y - here)).toBeLessThan(0.1);
    // Put back once: the next frame writes (after SAVE_EVERY_MS) and does not restore again.
    p.pos = { x: 1, y: 100, z: 1 };
    side.afterSync(w, w.state, p.id, p, null);
    expect(p.pos).toEqual({ x: 1, y: 100, z: 1 });
    side.dispose();
  });

  it("holds a save made inside a village's room until the village can be made, and puts it back at the room's door once it can", () => {
    vi.stubGlobal("location", { pathname: "/game/abc" });
    const w = hostWorld();
    let index = -1;
    for (let i = 0; i < parker.buildingCount; i++) if (parker.buildings[i * BUILDING_STRIDE + B_KIND] === KIND_STORE) index = i;
    const place = VILLAGE_PLACE + (parker.buildings[index * BUILDING_STRIDE + B_ID] as number);
    const store = memory();
    const mine = savedOf(frameAt(w, { pos: { x: 0, y: 80, z: 0 }, inside: { place, phase: BUYING, ticks: 0, spot: 1 } }), { stamp: currentStamp(), levelId: w.forest.levelId, token: "abc", seed: SEED });
    writeSave(store, SAVE_PREFIX, mine);
    expect(readSave(store, SAVE_PREFIX)?.room.place).toBe(place);
    const { side } = session(w, store);
    const p = addPlayer(w, WALK_RULES) as Walker;
    side.hostStarted({ world: w } as never);
    side.afterSync(w, w.state, p.id, p, null);
    expect(p.inside.place).toBe(place);
    expect(p.inside.phase).toBe(INSIDE);
    expect(nav.dest).toBeNull();
    side.dispose();
  });
});
