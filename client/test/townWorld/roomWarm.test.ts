// A grocery's people are found where the schedule has them before the player is in the room, a little each frame: the nav comes from the worker with the room's arrays, the warm-up is sliced while the player is near
// the door (and in the dark hold if they were not), and entering does none of it.
import "../../src/terrain.js";
import { describe, expect, it, beforeEach } from "vitest";
import { HOUR_S } from "../../src/game/dayClock.js";
import { arriveIn, arriveOut, insideRooms, type InsideRoom } from "../../src/sim/inside/rooms.js";
import { advanceSliced, advanceTo, newRoomSim, planProgress, type RoomSim } from "../../src/game/town/room/roomActors.js";
import { warmedSim, WARM_DROP_M, WARM_KEEP, WARM_SLICE_MS, HOLD_SLICE_MS, forgetRoomLife, holdWarm, stepRoomLife, stepWarm, warmNear, warmRooms } from "../../src/game/town/room/roomLife.js";
import { navDataOf, navOf, navReady, primeNav } from "../../src/game/town/room/roomNav.js";
import { installRoomLife } from "../../src/game/town/room/roomLifeDebug.js";
import { setFeedClock, setFeedPlayer } from "../../src/game/town/room/roomFeed.js";
import { newReact, stepReact, type Seen } from "../../src/game/town/peopleReact.js";
import { HEAVY_SEEDS } from "../inside/seeds.js";

function groceries(): InsideRoom[] {
  const out: InsideRoom[] = [];
  for (const seed of HEAVY_SEEDS) for (const room of insideRooms(seed)) if (room.name === "grocery") out.push(room);
  return out;
}

/** A clock that moves `each` ms every time it is looked at. */
function fake(each: number): () => number {
  let c = 0;
  return () => (c += each);
}

/** The sim's people, as a comparable digest: where, what state, which visit (a parked body's last visit and a turn's whole windings are not seen, and are not compared). */
function digest(sim: RoomSim): string {
  return sim.actors.map((a) => `${a.parked ? 0 : a.visit}:${a.state}:${a.x.toFixed(3)},${a.z.toFixed(3)}:${(((a.yaw % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)).toFixed(3)}:${a.parked ? 1 : 0}`).join("|") + `|q${sim.queue.members.map((m) => `${m.who}@${m.place}`).join(",")}`;
}

describe("the nav made ahead", () => {
  it("is the same as the nav built on the page, every route, and a room's data clones and primes the page's nav", () => {
    for (const room of groceries().slice(0, 4)) {
      const data = navDataOf(room);
      const fresh = navOf(room);
      const clone = structuredClone(data);
      expect(clone.ok.length).toBe(data.ok.length);
      // A nav made from the data answers every question as one made whole.
      const primed = (() => {
        const copy = { ...room } as InsideRoom;
        primeNav(copy, clone);
        expect(navReady(copy)).toBe(true);
        return navOf(copy);
      })();
      expect(primed.nodes.length).toBe(fresh.nodes.length);
      for (const a of fresh.nodes) {
        for (const b of fresh.nodes) {
          const r0 = fresh.route(a, b);
          const r1 = primed.route(primed.nodes[a.id]!, primed.nodes[b.id]!);
          expect(r1 === null, `${a.name} to ${b.name}`).toBe(r0 === null);
          if (r0 !== null && r1 !== null) {
            expect(Array.from(r1.pts)).toEqual(Array.from(r0.pts));
            expect(r1.len).toBe(r0.len);
          }
        }
      }
      for (let i = 0; i < 40; i++) {
        const at = arriveIn(room);
        const x = at.x + (i % 7) - 3;
        const z = at.z + ((i * 3) % 7) - 3;
        expect(primed.free(x, z)).toBe(fresh.free(x, z));
      }
    }
  });
});

describe("a sliced warm-up", () => {
  it("ends with the room in the state a whole warm-up at the same time gives, in every grocery, at several hours", () => {
    for (const room of groceries().slice(0, 5)) {
      for (const hour of [9.3, 12.01, 17.77]) {
        const T0 = hour * HOUR_S;
        const sliced = newRoomSim(room);
        const clock = fake(0.05);
        let T = T0;
        let frames = 0;
        // The clock goes on between frames: a frame is a twentieth of a second of the room's time.
        while (!advanceSliced(sliced, T, null, WARM_SLICE_MS, clock)) {
          T += 0.05;
          frames++;
          expect(frames).toBeLessThan(400);
        }
        expect(frames, "it took more than one frame").toBeGreaterThan(3);
        const whole = newRoomSim(room);
        advanceTo(whole, T, null);
        expect(digest(sliced), `${room.id} at ${hour}`).toBe(digest(whole));
      }
    }
  }, 120_000);
});

/** What a clock that counts work reads: a tenth of a ms for each fixed step the sim took and each arrival slot of the day's plan worked (so that a one-off that does a day's work in one call shows as a day of units). */
const UNIT_MS = 0.1;
const workClock = (sim: RoomSim): (() => number) => () => (sim.abs + planProgress(sim.room)) * UNIT_MS;

describe("slices of the warm-up", () => {
  beforeEach(() => forgetRoomLife());

  it("never run over their budget by more than a look's work, the first included, in every grocery (a clock that counts work, not looks)", () => {
    for (const room of groceries().slice(0, 6)) {
      for (const budget of [WARM_SLICE_MS, HOLD_SLICE_MS]) {
        const sim = newRoomSim(room);
        const clock = workClock(sim);
        let T = 12.3 * HOUR_S;
        let slices = 0;
        let worst = 0;
        let first = -1;
        for (;;) {
          const c0 = clock();
          const done = advanceSliced(sim, T, null, budget, clock);
          const used = clock() - c0;
          if (first < 0) first = used;
          worst = Math.max(worst, used);
          slices++;
          if (done) break;
          T += 0.25;
          expect(slices).toBeLessThan(2000);
        }
        // A look is made every 4 plan slots or 4 steps: at most that much work past the budget.
        const limit = budget + 4 * UNIT_MS + 1e-9;
        expect(first, `${room.id}: the first slice (${first.toFixed(2)} ms)`).toBeLessThanOrEqual(limit);
        expect(worst, `${room.id}: the worst slice (${worst.toFixed(2)} ms)`).toBeLessThanOrEqual(limit);
        expect(slices, "in more than a few slices").toBeGreaterThan(3);
        expect(sim.warms, "one warm-up, not restarted").toBe(1);
      }
    }
  }, 120_000);

  it("leaves the player who comes in after a warm-up with nobody within 1.5 m, however the room was warmed", () => {
    for (const room of groceries().slice(0, 3)) {
      const sim = newRoomSim(room);
      const clock = workClock(sim);
      let T = 12.2 * HOUR_S;
      while (!advanceSliced(sim, T, null, WARM_SLICE_MS, clock)) T += 0.05;
      expect(sim.guard, "the people were placed without the player").toBe(true);
      const at = arriveIn(room);
      const me = { x: at.x, z: at.z, vx: 0, vz: 0, onFoot: true };
      advanceSliced(sim, T + 0.1, me, WARM_SLICE_MS, clock);
      expect(sim.guard, "cleared at the first step with the player").toBe(false);
      for (const a of sim.actors) if (!a.parked) expect(Math.hypot(a.x - me.x, a.z - me.z), `slot ${a.slot}`).toBeGreaterThanOrEqual(1.5);
    }
  }, 60_000);

  it("works the day's plan in pieces and ends with the same plan a whole one gives", () => {
    const room = groceries()[2] as InsideRoom;
    const sliced = newRoomSim(room);
    const clock = workClock(sliced);
    let T = 10.5 * HOUR_S;
    let seen = 0;
    while (!advanceSliced(sliced, T, null, WARM_SLICE_MS, clock)) {
      T += 0.25;
      if (planProgress(room) > 0 && planProgress(room) < seen) throw new Error("the plan went back");
      seen = planProgress(room);
    }
    const whole = newRoomSim(room);
    advanceTo(whole, T, null);
    expect(digest(sliced)).toBe(digest(whole));
  });
});

describe("near the door", () => {
  beforeEach(() => forgetRoomLife());

  const room = (): InsideRoom => groceries()[1] as InsideRoom;

  it("warms the room within a few frames each under the slice, keeps it stepping, and entering then does no warm-up", () => {
    const r = room();
    primeNav(r, navDataOf(r));
    const out = arriveOut(r);
    warmNear(r);
    expect(warmRooms()).toContain(r);
    setFeedClock(12.2, 1 / 60);
    const clock = fake(0.05);
    let frames = 0;
    let worst = 0;
    let hour = 12.2;
    for (;;) {
      const c0 = clock();
      stepWarm(out.x, out.z, 0, clock);
      worst = Math.max(worst, clock() - c0);
      hour += 0.25 / HOUR_S;
      setFeedClock(hour, 1 / 60);
      frames++;
      const peek = holdWarm(r, clock);
      if (peek) break;
      expect(frames).toBeLessThan(500);
    }
    // Each frame's work was under the slice (a look at the clock is the only thing over).
    expect(worst).toBeLessThan(WARM_SLICE_MS + 1);
    expect(frames).toBeGreaterThan(3);
    // It goes on stepping each frame as the clock goes on.
    for (let i = 0; i < 20; i++) {
      hour += 0.25 / HOUR_S;
      setFeedClock(hour, 1 / 60);
      stepWarm(out.x, out.z, 0, clock);
    }
    // Entering: the hook finds the sim warm, and does no warming.
    const at = arriveIn(r);
    const people: Seen[] = [];
    for (let i = 0; i < 5; i++) people.push({ key: 100 + i, x: at.x, y: r.floorY, z: at.z, yaw: 0, scale: 1, walking: false, seated: false, sheltered: true, fixed: true, partner: -1, venue: "shop", staff: i === 4, place: r.building * 64 + r.unit });
    const nav = navOf(r);
    const counter = nav.nodeAt("counter")!;
    people.push({ key: 109, x: counter.x, y: r.floorY, z: counter.z, yaw: 0, scale: 1, walking: false, seated: false, sheltered: true, fixed: true, partner: -1, venue: "shop", place: -1 });
    const set = newReact();
    const warmsBefore = (globalThis as { __portAshtonRoomLife?: unknown }).__portAshtonRoomLife;
    void warmsBefore;
    const pl = { x: at.x, y: r.floorY, z: at.z, vx: 0, vz: 0, onFoot: true };
    setFeedPlayer(pl);
    stepReact(set, people, [], pl, 1 / 60, hour, () => false);
    stepRoomLife(set, people, r, () => false);
    const dbg = (globalThis as { __portAshtonRoomLife?: { timing(): { warmMs: number; sliceMsMax: number; enterMs: number; navMs: number } } }).__portAshtonRoomLife!;
    const t = dbg.timing();
    expect(t.navMs, "the nav came with the arrays").toBe(0);
    expect(t.sliceMsMax).toBeGreaterThan(0);
    expect(t.enterMs, "entering took no warm-up").toBeLessThan(5);
    expect(t.warmMs).toBeGreaterThan(0);
  }, 60_000);

  it("keeps at most two warm and lets go of one the player has left by over 20 m", () => {
    const g = groceries().slice(0, 4);
    for (const r of g) primeNav(r, navDataOf(r));
    for (const r of g) warmNear(r);
    expect(warmRooms().length).toBeLessThanOrEqual(WARM_KEEP);
    const kept = warmRooms()[warmRooms().length - 1] as InsideRoom;
    const out = arriveOut(kept);
    setFeedClock(12, 1 / 60);
    stepWarm(out.x + WARM_DROP_M + 1, out.z, 0, fake(0.01));
    expect(warmRooms()).not.toContain(kept);
  });

  it("warms a room entered cold in slices during the dark hold, never in one frame, and the room is shown once it is done", () => {
    const r = room();
    setFeedClock(14.5, 1 / 60);
    const clock = fake(0.05);
    let hour = 14.5;
    let calls = 0;
    let worst = 0;
    while (true) {
      const c0 = clock();
      const shown = holdWarm(r, clock);
      worst = Math.max(worst, clock() - c0);
      calls++;
      if (shown) break;
      hour += 0.25 / HOUR_S;
      setFeedClock(hour, 1 / 60);
      expect(calls).toBeLessThan(500);
    }
    expect(calls, "more than one frame").toBeGreaterThan(3);
    expect(worst).toBeLessThan(HOLD_SLICE_MS + 1);
    // The read-out says how many frames the cold catch-up took.
    expect(installRoomLife().timing().coldFrames).toBe(calls);
  }, 60_000);

  it("gives the people the same places a whole warm-up does", () => {
    const r = room();
    primeNav(r, navDataOf(r));
    warmNear(r);
    const out = arriveOut(r);
    const clock = fake(0.05);
    let hour = 11.4;
    setFeedClock(hour, 1 / 60);
    for (let i = 0; i < 80; i++) {
      stepWarm(out.x, out.z, 0, clock);
      hour += 0.25 / HOUR_S;
      setFeedClock(hour, 1 / 60);
    }
    stepWarm(out.x, out.z, 0, clock);
    expect(holdWarm(r, clock), "warm by now").toBe(true);
    // Stepped on by the same clock, the warm room is where a whole warm-up at the same time puts it.
    const dbg = (globalThis as { __portAshtonRoomLife?: unknown }).__portAshtonRoomLife;
    void dbg;
    const whole = newRoomSim(r);
    advanceTo(whole, hour * HOUR_S, null);
    const got = warmedSim(r);
    expect(digest(got!)).toBe(digest(whole));
  }, 60_000);
});
