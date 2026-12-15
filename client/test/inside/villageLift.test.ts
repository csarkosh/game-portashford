/**
 * How high a village's room is built (`VILLAGE_LIFT`): above every tree and all the ground that can reach its box, so the forest's crowns (the engine's, which the game cannot hide) never stand through its walls.
 * The town's rooms stay `LIFT` (60) over their street. The proof is a census: every bar and cafe of seeds 20261121, 1 and 7 (the valleys' and the highway's windows -6 to 6), its box plus a margin
 * against the tallest a tree can be (the shipped models' 17.46 m times the tree's scale, with no crown radius at all: the loosest bound) and the ground over its footprint plus 20 m.
 */
import { describe, expect, it } from "vitest";
import { elevationAt } from "@csarkosh/engine/sim/terrain";
import { treesInRect } from "@csarkosh/engine/sim/vegetation";
import { fromRoom, insideRooms, LIFT, roomOf, VILLAGE_LIFT, type InsideRoom } from "../../src/sim/inside/rooms.js";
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
