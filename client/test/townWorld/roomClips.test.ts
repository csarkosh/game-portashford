// The one place a room actor's clip is chosen, and the feed of the player and the hour that the room's people read.
import { describe, expect, it } from "vitest";
import { WAITER_PACE } from "../../src/game/town/peopleReact.js";
import { HOLD_LEAST, HOLD_MOST, clipOf, type ActorLook } from "../../src/game/town/room/roomClips.js";
import { ROOM_FEED, setFeedClock, setFeedPlayer } from "../../src/game/town/room/roomFeed.js";

const look = (over: Partial<ActorLook>): ActorLook => ({ moving: false, role: "shopper", speed: 1.2, job: "browse", ...over });

describe("clipOf", () => {
  it("plays the walk clip through the mind for a moving actor", () => {
    expect(clipOf(look({ moving: true }), "browse").walkTo).toBe(true);
  });
  it("falls back on the slot's own clip for a job with no list, at rate 1", () => {
    for (const a of ["browse", "look", "phone", "talk", "till"] as const) {
      const c = clipOf(look({ moving: false, job: "wait" }), a);
      expect(c.walkTo).toBe(false);
      expect(c.name).toBe(a);
      expect(c.rate).toBe(1);
    }
  });
  it("gives each thing a standing body does its own clips, held 3 to 8 s, out of step between people", () => {
    const names = (over: Partial<ActorLook>, from: number, secs: number, who: number): string[] => {
      const out: string[] = [];
      for (let t = from; t < from + secs; t += 0.25) out.push(clipOf(look({ ...over, since: t, phase: who }), "browse").name);
      return out;
    };
    const runs = (xs: string[]): number[] => {
      const r: number[] = [];
      let n = 1;
      for (let i = 1; i < xs.length; i++) {
        if (xs[i] === xs[i - 1]) n++;
        else {
          r.push(n * 0.25);
          n = 1;
        }
      }
      return r;
    };
    const shelf = names({ job: "browse" }, 0, 240, 3.3);
    expect(new Set(shelf)).toEqual(new Set(["browse", "look"]));
    for (const r of runs(shelf).slice(1, -1)) expect(r).toBeGreaterThanOrEqual(HOLD_LEAST - 0.3);
    for (const r of runs(shelf).slice(1, -1)) expect(r).toBeLessThanOrEqual(2 * HOLD_MOST);
    expect(new Set(names({ job: "queue", state: "queue" }, 0, 400, 1.1))).toEqual(new Set(["wait", "idle", "arms", "phone"]));
    expect(new Set(names({ job: "chat" }, 0, 300, 2))).toEqual(new Set(["lean", "talk"]));
    expect(new Set(names({ job: "coffee" }, 0, 300, 2))).toEqual(new Set(["drink", "cup"]));
    expect(new Set(names({ job: "read" }, 0, 60, 2))).toEqual(new Set(["look"]));
    // Served: the payment's pose, then a cup or a call.
    expect(clipOf(look({ job: "queue", state: "served", since: 1 }), "wait").name).toBe("till");
    expect(["cup", "call"]).toContain(clipOf(look({ job: "queue", state: "served", since: 10 }), "wait").name);
    // Two people at the same moment are not doing the same thing all day.
    let same = 0;
    const a = names({ job: "browse" }, 0, 200, 1.3);
    const b = names({ job: "browse" }, 0, 200, 17.9);
    for (let i = 0; i < a.length; i++) if (a[i] === b[i]) same++;
    expect(same / a.length).toBeLessThan(0.8);
  });
  it("talks, then listens, when it speaks, over what it was doing; and walks when it moves", () => {
    expect(clipOf(look({ job: "browse", speaking: "talk" }), "browse").name).toBe("talk");
    expect(clipOf(look({ job: "queue", state: "served", speaking: "listen" }), "browse").name).toBe("listen");
    expect(clipOf(look({ moving: true, speaking: "talk" }), "browse").name).toBe("walk");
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
