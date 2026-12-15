// The street's walkers when the eye is lifted into a room and back: no walker is looked at, nor the ground sampled under them, while the eye is in a room; the ones shown
// when it is back are those the eye would have seen had it never left; and the ground under a walker is sampled only where their height is read (the ones shown), to the
// same figure as before.
import "./world.js";
import { seedFromToken } from "@csarkosh/engine/game/seed";
import { describe, expect, it } from "vitest";
import { pickWalkers, type Walking } from "../../src/game/town/peopleParts.js";
import { townGround } from "../../src/game/town/townGeometry.js";
import type { TownGround } from "../../src/game/town/townTypes.js";
import { alongAt, pathPoint, walkerWorld, walkersFor, type Walker } from "../../src/game/town/walkers.js";
import type { PersonWorld } from "../../src/game/town/people.js";

const ground = townGround(seedFromToken("sorrow"));
const walkers = walkersFor(ground.plan, ground.anchor);
/** An hour when the street is busy, and the walkers' own clock is the day's. */
const NOW = 12.2;
const REACH = 100;

/** The ground, counting the samples taken of it. */
function counted(): { g: TownGround; samples: () => number } {
  let n = 0;
  return { g: { ...ground, heightAt: (x: number, z: number) => (n++, ground.heightAt(x, z)) }, samples: () => n };
}

/** The height as it was taken before it was lazy: the mean of five samples of the ground over 0.4 m of path each way. */
function heightBefore(w: Walker, s: number): number {
  let y = 0;
  for (const d of [-0.4, -0.2, 0, 0.2, 0.4]) {
    const q = pathPoint(w, Math.min(Math.max(s + d, 0), w.length));
    y += ground.heightAt(q.x + ground.anchor.x, q.z + ground.anchor.z);
  }
  return y / 5;
}

describe("a walker's place in the world", () => {
  it("samples the ground only when the height is read, and to the figure it always was", () => {
    const { g, samples } = counted();
    const walking = walkers.filter((w) => alongAt(w, NOW) >= 0);
    expect(walking.length).toBeGreaterThan(3);
    for (const w of walking) {
      const before = samples();
      const at = walkerWorld(g, w, NOW) as PersonWorld;
      const s = alongAt(w, NOW);
      const p = pathPoint(w, s);
      expect([at.x, at.z, at.yaw]).toEqual([p.x + ground.anchor.x, p.z + ground.anchor.z, p.yaw]);
      expect(samples() - before).toBe(0);
      expect(at.y).toBe(heightBefore(w, s));
      expect(samples() - before).toBe(5);
      // (Read again, it is not taken again.)
      expect(at.y).toBe(heightBefore(w, s));
      expect(samples() - before).toBe(5);
    }
    expect(walkerWorld(g, walkers.find((w) => alongAt(w, 3) < 0) as Walker, 3)).toBeNull();
  });
});

describe("the walkers shown, with the eye lifted into a room and back", () => {
  const { g, samples } = counted();
  let asked = 0;
  const walk: Walking = {
    cap: 10000, get: () => walkers, at: (w, hour) => (asked++, walkerWorld(g, w, hour)),
  };
  /** Which are shown from `eye`, and their places read the way the drawing reads them (every shown one's height). */
  const shownFrom = (inside: number, eye: { x: number; z: number }): { shown: number[]; ys: number[] } => {
    const wnext: number[] = [];
    const places: (PersonWorld | null)[] = [];
    pickWalkers(walkers, inside, walk, NOW, eye, REACH * REACH, wnext, places);
    return { shown: wnext, ys: places.map((p) => (p as PersonWorld).y) };
  };
  // The eye in the street among the walkers: where the most are within reach.
  const spots = walkers.filter((w) => alongAt(w, NOW) >= 0).map((w) => walkerWorld(g, w, NOW) as PersonWorld);
  const eye = [...spots].sort((a, b) => spots.filter((q) => Math.hypot(q.x - b.x, q.z - b.z) < REACH).length - spots.filter((q) => Math.hypot(q.x - a.x, q.z - a.z) < REACH).length)[0] as PersonWorld;
  // And 300 m away, over the street, where a room is.
  const room = { x: eye.x + 300, z: eye.z };

  it("looks at none, and samples no ground, while the eye is in a room", () => {
    const [a0, s0] = [asked, samples()];
    const inRoom = shownFrom(5, room);
    expect(inRoom.shown).toEqual([]);
    expect(asked - a0).toBe(0);
    expect(samples() - s0).toBe(0);
  });

  it("shows again, when the eye is back in the street, the walkers it showed before; and samples the ground under those shown only", () => {
    const s0 = samples();
    const before = shownFrom(0, eye);
    const taken = samples() - s0;
    expect(before.shown.length).toBeGreaterThan(0);
    // Five samples under each walker shown (read above), none under the many walking elsewhere in the town.
    expect(taken).toBe(5 * before.shown.length);
    const walkingNow = walkers.filter((w) => alongAt(w, NOW) >= 0).length;
    expect(walkingNow).toBeGreaterThan(before.shown.length);
    shownFrom(5, room);
    const back = shownFrom(0, eye);
    expect(back.shown).toEqual(before.shown);
    expect(back.ys).toEqual(before.ys);
    // The same ones as the distance to the eye picks, from the walkers' places alone.
    const want = walkers.flatMap((w, i) => {
      const at = walkerWorld(g, w, NOW);
      return at !== null && Math.hypot(at.x - eye.x, at.z - eye.z) <= REACH ? [i] : [];
    });
    expect(back.shown).toEqual(want);
  });
});
