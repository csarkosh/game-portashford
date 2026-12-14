// "One moment" as the page has it: the player STANDS in front of the till (the page's world coordinates, never teleporting to a convenient place) while a shopper is served at the counter mark. A served body is 0.7 m or more from a
// player, so the player is never inside a small circle round the mark: the keeper's zone is the strip in front of the counter's face.
import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import { HOUR_S } from "../../src/game/dayClock.js";
import { ONE_MOMENT } from "../../src/game/words.js";
import { arriveIn, insideRooms, type InsideRoom } from "../../src/sim/inside/rooms.js";
import { newReact, stepReact, type Seen } from "../../src/game/town/peopleReact.js";
import { forgetRoomLife, mayGreet, stepRoomLife, inTillZone, TILL_ZONE } from "../../src/game/town/room/roomLife.js";
import { clearSaid, installRoomLife } from "../../src/game/town/room/roomLifeDebug.js";
import { setFeedPlayer } from "../../src/game/town/room/roomFeed.js";
import { served } from "../../src/game/town/room/roomQueue.js";
import { currentRoomLife } from "../../src/game/town/room/roomLife.js";
import { navOf } from "../../src/game/town/room/roomNav.js";
import { HEAVY_SEEDS } from "../inside/seeds.js";

const FPS = 60;
const groceries = (): InsideRoom[] => {
  const out: InsideRoom[] = [];
  for (const seed of HEAVY_SEEDS) for (const room of insideRooms(seed)) if (room.name === "grocery" && room.site === undefined) out.push(room);
  return out;
};

/** The room's people as the page lists them: the slots with the room's place and the keeper where the design puts them (beside the belt, behind it). */
function peopleOf(room: InsideRoom, first: number): Seen[] {
  const at = arriveIn(room);
  const out: Seen[] = [];
  for (let i = 0; i < (room.design.width * room.design.depth >= 64 ? 5 : 4); i++) {
    out.push({ key: first + i, x: at.x, y: room.floorY, z: at.z, yaw: 0, scale: 1, walking: false, seated: false, sheltered: true, fixed: true, partner: -1, venue: "shop", staff: i === 4, place: room.building * 64 + room.unit });
  }
  const c = navOf(room).nodeAt("counter")!;
  out.push({ key: first + 9, x: c.x + c.fx * 1.6, y: room.floorY, z: c.z + c.fz * 1.6, yaw: 0, scale: 1, walking: false, seated: false, sheltered: true, fixed: true, partner: -1, venue: "shop", place: -1 });
  return out;
}

describe("the keeper's zone", () => {
  it("is the strip in front of the counter's face, 1.2 m out and the belt's width, not a circle round the mark", () => {
    const room = groceries()[0] as InsideRoom;
    const c = navOf(room).nodeAt("counter")!;
    const at = (out: number, lat: number): boolean => inTillZone(c, c.x + c.fx * (TILL_ZONE.face - out) - c.fz * lat, c.z + c.fz * (TILL_ZONE.face - out) + c.fx * lat);
    expect(at(0.5, 0)).toBe(true);
    expect(at(1.1, 0.9)).toBe(true);
    expect(at(1.1, -0.9)).toBe(true);
    expect(at(1.3, 0)).toBe(false);
    expect(at(0.5, 1.4)).toBe(false);
    expect(at(-0.6, 0)).toBe(false);
  });

  it("makes the keeper say One moment to a player who just stands in front of the till while a shopper is served, as the page's player does", () => {
    for (const room of groceries().slice(0, 3)) {
      forgetRoomLife();
      clearSaid();
      const set = newReact();
      const people = peopleOf(room, 500);
      const nav = navOf(room);
      const c = nav.nodeAt("counter")!;
      // Where a player stands who waits behind the served shopper's shoulder: 1.0 m out from the face and 0.9 m along it (about 1.0 m from the mark), in the page's world frame, on the floor.
      let me: { x: number; z: number } | null = null;
      for (const lat of [0.9, -0.9]) {
        const x = c.x + c.fx * (TILL_ZONE.face - 1.0) - c.fz * lat;
        const z = c.z + c.fz * (TILL_ZONE.face - 1.0) + c.fx * lat;
        if (nav.free(x, z) && me === null) me = { x, z };
      }
      expect(me, "a place in front of the till").not.toBeNull();
      const who = installRoomLife();
      // The player waits at the door end of the room, then walks up at a walking pace when a shopper is served and stands where they stopped (they do not teleport, and the served body is not moved by them).
      // (along the counter's face from outside the strip, so that the walk never crosses the mark's small circle)
      const ux = -c.fz * Math.sign(((me!.x - c.x) * -c.fz + (me!.z - c.z) * c.fx) || 1);
      const uz = c.fx * Math.sign(((me!.x - c.x) * -c.fz + (me!.z - c.z) * c.fx) || 1);
      const pos = { x: me!.x + ux * 5, z: me!.z + uz * 5, vx: 0, vz: 0 };
      let walking = false;
      let servedFrames = 0;
      let heard = 0;
      for (let f = 0; f < 9000 * FPS && heard === 0; f++) {
        const t = f / FPS;
        if (walking) {
          const d = Math.hypot(pos.x - me!.x, pos.z - me!.z);
          const step = Math.min(1.4 / FPS, d);
          pos.vx = d > 1e-6 && step > 0 ? (-ux * 1.4) : 0;
          pos.vz = d > 1e-6 && step > 0 ? (-uz * 1.4) : 0;
          pos.x -= ux * step;
          pos.z -= uz * step;
          if (d <= 1e-6) {
            pos.vx = 0;
            pos.vz = 0;
          }
        }
        const feed = { x: pos.x, y: room.floorY, z: pos.z, vx: pos.vx, vz: pos.vz, onFoot: true };
        setFeedPlayer(feed);
        stepReact(set, people, [], feed, 1 / FPS, 12 + t / HOUR_S, () => false);
        stepRoomLife(set, people, room, () => false);
        const life = currentRoomLife();
        const s = life === null ? null : served(life.sim.queue);
        if (s !== null && s >= 0 && !life!.sim.warming) {
          servedFrames++;
          walking = true;
        }
        if (f % 60 === 0) heard = who.said().filter((r) => r.slot === -1 && r.text === ONE_MOMENT).length;
      }
      expect(servedFrames, `room ${room.id}: a shopper was served with the player standing in front of the till`).toBeGreaterThan(0);
      expect(heard, `room ${room.id}: the keeper asked for a moment`).toBeGreaterThan(0);
    }
  }, timeLimit(300_000));
});

describe("who greets the player", () => {
  it("is a shopper who stands in the room, never one who is leaving (who waits at the door for the player to let them by and says nothing), arriving or walking", () => {
    const a = { parked: false, moving: false, state: "dwell" };
    expect(mayGreet(a)).toBe(true);
    expect(mayGreet({ ...a, state: "leaving" })).toBe(false);
    expect(mayGreet({ ...a, state: "aside" })).toBe(true);
    expect(mayGreet({ ...a, state: "aside", resume: "leaving" })).toBe(false);
    expect(mayGreet({ ...a, moving: true })).toBe(false);
    expect(mayGreet({ ...a, parked: true })).toBe(false);
  });
});

