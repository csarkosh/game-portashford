/**
 * How high a village's room is built (`VILLAGE_LIFT`): above every tree and all the ground that can reach its box, so the forest's crowns (the engine's, which the game cannot hide) never stand through its walls.
 * The town's rooms stay `LIFT` (60) over their street. The proof is a census: every bar and cafe of seeds 20261121, 1 and 7 (the valleys' and the highway's windows -6 to 6), its box plus a margin
 * against the tallest a tree can be (the shipped models' 17.46 m times the tree's scale, with no crown radius at all: the loosest bound) and the ground over its footprint plus 20 m.
 */
import { describe, expect, it } from "vitest";
import { elevationAt } from "@csarkosh/engine/sim/terrain";
import { treesInRect } from "@csarkosh/engine/sim/vegetation";
import { addPlayer } from "@csarkosh/engine/sim/tick";
import { parseSave, saveOf, type SaveFrame } from "../../src/game/save/saveData.js";
import { restoreSave } from "../../src/game/save/saveSide.js";
import { WALK_RULES, type WalkWorld } from "../../src/sim.js";
import { newCar } from "../../src/sim/car/start.js";
import { FOOT } from "../../src/sim/car/types.js";
import { arriveIn, fromRoom, INSIDE, insideRooms, LIFT, roomOf, VILLAGE_LIFT, type InsideRoom } from "../../src/sim/inside/rooms.js";
import { newNeeds } from "../../src/sim/needs/needs.js";
import { worldFor } from "../townWorld/world.js";
import { shops } from "./villageRoomsHelp.js";

/** The tallest tree model shipped (the giant pine), metres at scale 1. */
const MODEL_HEIGHT = 17.46;
/** The widest a crown reaches (the giant pine's 4.81 m at scale 1 times the largest scale 4.1 x 1.25), plus the margin: where a tree can be and touch the box. */
const CROWN_REACH = 4.81 * 4.1 * 1.25 + 2;
const MARGIN = 2;
const SEED = 20261121;

describe("the lift of a village's room", () => {
  it("is 160 m for a village's room and 60 m for each of the town's", () => {
    expect(LIFT).toBe(60);
    expect(VILLAGE_LIFT).toBe(160);
    for (const r of insideRooms(SEED)) expect(r.floorY - r.streetY, r.name).toBe(60);
    const list = shops([SEED]);
    expect(list.length).toBeGreaterThan(10);
    for (const s of list) {
      const r = roomOf(s.seed, s.place) as InsideRoom;
      expect(r.floorY - r.streetY, s.label).toBe(VILLAGE_LIFT);
    }
  });

  it("puts every bar and cafe of the census above every tree and all the ground near it", () => {
    let rooms = 0;
    let worstTree = -Infinity;
    let worstGround = -Infinity;
    for (const s of shops()) {
      const r = roomOf(s.seed, s.place);
      if (r === undefined) continue;
      rooms++;
      const cs = [[r.s0, 0], [r.s1, 0], [r.s0, r.depth], [r.s1, r.depth]].map(([a, d]) => fromRoom(r, a as number, d as number));
      const minX = Math.min(...cs.map((c) => c.x));
      const maxX = Math.max(...cs.map((c) => c.x));
      const minZ = Math.min(...cs.map((c) => c.z));
      const maxZ = Math.max(...cs.map((c) => c.z));
      const low = r.floorY - MARGIN;
      for (const t of treesInRect(s.seed, minX - CROWN_REACH, minZ - CROWN_REACH, maxX + CROWN_REACH, maxZ + CROWN_REACH)) {
        const top = t.groundH + MODEL_HEIGHT * t.scale;
        worstTree = Math.max(worstTree, top - r.floorY);
        expect(top, `${s.label}: tree at ${t.x.toFixed(1)}, ${t.z.toFixed(1)}`).toBeLessThan(low);
      }
      for (let x = minX - 20; x <= maxX + 20; x += 4) {
        for (let z = minZ - 20; z <= maxZ + 20; z += 4) {
          const h = elevationAt(s.seed, x, z);
          worstGround = Math.max(worstGround, h - r.floorY);
          expect(h, `${s.label}: ground at ${x.toFixed(1)}, ${z.toFixed(1)}`).toBeLessThan(low);
        }
      }
    }
    expect(rooms).toBeGreaterThan(30);
    // The census's closest tree top and ground are well under the floor (the number is printed in a failure's context, and held here).
    expect(worstTree).toBeLessThan(-MARGIN);
    expect(worstGround).toBeLessThan(-MARGIN);
  });
});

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

describe("a save made in a village's room at the old height (60 m)", () => {
  it("is put back standing at the same place in the room at its new height", () => {
    const shop = shops([SEED])[0] as ReturnType<typeof shops>[number];
    const room = roomOf(SEED, shop.place) as InsideRoom;
    const at = arriveIn(room);
    const up = at.y - room.floorY;
    const s = saved(shop.place, { x: at.x + 0.5, y: room.streetY + 60 + up, z: at.z + 0.5 });
    const w = hostWorld();
    const p = addPlayer(w, WALK_RULES);
    restoreSave(w, p, p.id, s);
    expect(p.inside.place).toBe(shop.place);
    expect(p.pos.y).toBeCloseTo(room.floorY + up, 9);
    expect([p.pos.x, p.pos.z]).toEqual([at.x + 0.5, at.z + 0.5]);
  });

  it("leaves a save at the new height, and a save in a town room, where it stood", () => {
    const shop = shops([SEED])[0] as ReturnType<typeof shops>[number];
    const room = roomOf(SEED, shop.place) as InsideRoom;
    const at = arriveIn(room);
    const w = hostWorld();
    const p = addPlayer(w, WALK_RULES);
    restoreSave(w, p, p.id, saved(shop.place, { x: at.x, y: at.y + 0.2, z: at.z }));
    expect(p.pos.y).toBeCloseTo(at.y + 0.2, 9);
    const town = roomOf(SEED, 2) as InsideRoom;
    const t = arriveIn(town);
    const q = addPlayer(w, WALK_RULES);
    restoreSave(w, q, q.id, saved(2, { x: t.x, y: t.y, z: t.z }));
    expect(q.pos.y).toBe(t.y);
  });
});
