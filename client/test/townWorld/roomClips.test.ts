// The one place a room actor's clip is chosen, and the feed of the player and the hour that the room's people read.
import { describe, expect, it } from "vitest";
import { WAITER_PACE } from "../../src/game/town/peopleReact.js";
import { clipOf, type ActorLook } from "../../src/game/town/room/roomClips.js";
import { ROOM_FEED, setFeedClock, setFeedPlayer } from "../../src/game/town/room/roomFeed.js";

const look = (over: Partial<ActorLook>): ActorLook => ({ moving: false, role: "shopper", speed: 1.2, job: "browse", ...over });

describe("clipOf", () => {
  it("plays the walk clip through the mind for a moving actor", () => {
    expect(clipOf(look({ moving: true }), "browse").walkTo).toBe(true);
  });
  it("keeps a standing actor in the slot's own clip at rate 1", () => {
    for (const a of ["browse", "look", "phone", "talk", "till"] as const) {
      const c = clipOf(look({ moving: false }), a);
      expect(c.walkTo).toBe(false);
      expect(c.name).toBe(a);
      expect(c.rate).toBe(1);
    }
  });
  it("gives the walk rate as the speed held to 1.0..1.5 over the pace", () => {
    expect(clipOf(look({ moving: true, speed: 1.2 }), "browse").rate).toBeCloseTo(1.2 / WAITER_PACE, 9);
    expect(clipOf(look({ moving: true, speed: 0.4 }), "browse").rate).toBeCloseTo(1.0 / WAITER_PACE, 9);
    expect(clipOf(look({ moving: true, speed: 3 }), "browse").rate).toBeCloseTo(1.5 / WAITER_PACE, 9);
  });
});

describe("the feed", () => {
  it("keeps the last direction the player moved in as the way they face (the people's hook is given no camera)", () => {
    setFeedPlayer({ x: 0, y: 0, z: 0, vx: 0, vz: -2, onFoot: true });
    expect(ROOM_FEED.fx).toBeCloseTo(0, 9);
    expect(ROOM_FEED.fz).toBeCloseTo(-1, 9);
    setFeedPlayer({ x: 0, y: 0, z: 0, vx: 0, vz: 0, onFoot: true });
    expect(ROOM_FEED.fz).toBeCloseTo(-1, 9);
    setFeedPlayer({ x: 0, y: 0, z: 0, vx: 0.1, vz: 0.1, onFoot: true });
    expect(ROOM_FEED.fz).toBeCloseTo(-1, 9);
    setFeedPlayer({ x: 0, y: 0, z: 0, vx: 3, vz: 4, onFoot: true });
    expect(ROOM_FEED.fx).toBeCloseTo(0.6, 9);
    expect(ROOM_FEED.fz).toBeCloseTo(0.8, 9);
  });
  it("holds the player and the clock in one object", () => {
    setFeedClock(13.5, 0.016);
    expect(ROOM_FEED.hour).toBe(13.5);
    expect(ROOM_FEED.dt).toBe(0.016);
    setFeedPlayer({ x: 1, y: 2, z: 3, vx: 0.5, vz: -0.5, onFoot: true });
    expect(ROOM_FEED.player).toEqual({ x: 1, y: 2, z: 3, vx: 0.5, vz: -0.5, onFoot: true });
    const held = ROOM_FEED.player;
    setFeedPlayer({ x: 4, y: 2, z: 3, vx: 0, vz: 0, onFoot: false });
    expect(ROOM_FEED.player).toBe(held);
    setFeedPlayer(null);
    expect(ROOM_FEED.player).toBeNull();
  });
});
