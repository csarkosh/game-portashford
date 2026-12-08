/** A save made inside a village's bar or cafe: it is read back, put back in the same room where the village can be made, and held (not put 60 m up in a building) where it cannot be yet. */
import { describe, expect, it } from "vitest";
import { addPlayer } from "@csarkosh/engine/sim/tick";
import { parseSave, saveOf, type SaveFrame } from "../../src/game/save/saveData.js";
import { resumable, restoreSave } from "../../src/game/save/saveSide.js";
import { WALK_RULES, type WalkWorld } from "../../src/sim.js";
import { newCar } from "../../src/sim/car/start.js";
import { FOOT } from "../../src/sim/car/types.js";
import { arriveIn, INSIDE, roomOf, VILLAGE_PLACE, type InsideRoom } from "../../src/sim/inside/rooms.js";
import { newNeeds } from "../../src/sim/needs/needs.js";
import { worldFor } from "../townWorld/world.js";
import { shops } from "./villageRoomsHelp.js";

const SEED = 20261121;

function hostWorld(): WalkWorld {
  const w = worldFor(SEED);
  w.state = { tick: 0, players: new Map(), nextEntityId: 1, clockShift: 0, rngSeed: SEED | 0, cars: [newCar(SEED, 1)] };
  return w;
}

function saved(place: number, pos: { x: number; y: number; z: number }) {
  const w = hostWorld();
  const frame: SaveFrame = {
    tick: 0, hour: 12, car: w.state.cars[0], torch: false, watch: false, sport: false, map: { waypoints: [], dest: null, next: 1 },
    player: { pos, yaw: 0, pitch: 0, inside: { place, phase: INSIDE, ticks: 0, spot: 0 }, ride: { phase: FOOT, seat: 0, car: 0 }, needs: newNeeds(), key: false },
  };
  const s = parseSave(JSON.stringify(saveOf(frame, { stamp: "s", levelId: "l", token: "t", seed: SEED }, 0)));
  expect(s).not.toBeNull();
  return s!;
}

describe("a save inside a village's room", () => {
  it("is put back in that room, standing where the player stood", () => {
    const shop = shops([SEED])[0] as ReturnType<typeof shops>[number];
    const room = roomOf(SEED, shop.place) as InsideRoom;
    const at = arriveIn(room);
    const s = saved(shop.place, { x: at.x + 0.5, y: at.y, z: at.z + 0.5 });
    expect(s.room).toEqual({ place: shop.place, standing: true });
    expect(resumable(SEED, s)).toBe(true);
    const w = hostWorld();
    const p = addPlayer(w, WALK_RULES);
    restoreSave(w, p, p.id, s);
    expect(p.inside.place).toBe(shop.place);
    expect(p.inside.phase).toBe(INSIDE);
    expect([p.pos.x, p.pos.y, p.pos.z]).toEqual([at.x + 0.5, at.y, at.z + 0.5]);
  });

  it("waits, and is not put back, where its village cannot be made yet", () => {
    const s = saved(VILLAGE_PLACE + (700 + 1024) * 32 + 3, { x: 0, y: 80, z: 0 });
    expect(resumable(SEED, s)).toBe(false);
  });

  it("leaves a save of a town room or the street as it was", () => {
    expect(resumable(SEED, saved(2, { x: 0, y: 80, z: 0 }))).toBe(true);
    expect(resumable(SEED, saved(0 + 1, { x: 0, y: 80, z: 0 }))).toBe(true);
  });
});
