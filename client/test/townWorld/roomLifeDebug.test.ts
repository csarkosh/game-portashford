// What a rig operator reads of a grocery's life and changes in it: the people, the line, the cost of a frame, a visit made up on the spot, held arrivals and the cap.
import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { HOUR_S } from "../../src/game/dayClock.js";
import { arriveIn, insideRooms, type InsideRoom } from "../../src/sim/inside/rooms.js";
import { STEP, advanceTo, newRoomSim, type RoomSim } from "../../src/game/town/room/roomActors.js";
import { bindRoomLife, clearSaid, installRoomLife, noteEnter, noteEnterFrame, noteFrame, noteSaid, noteSlice, type ActorRow, type RoomLifeDebug } from "../../src/game/town/room/roomLifeDebug.js";
import { HEAVY_SEEDS } from "../inside/seeds.js";
import { newReact, type ReactSet, type Seen } from "../../src/game/town/peopleReact.js";
import { setFeedClock, setFeedPlayer } from "../../src/game/town/room/roomFeed.js";
import { resetTalkFeed, TALK_FEED } from "../../src/game/town/room/talkFeed.js";
import { stepTalk } from "../../src/game/town/room/talkTarget.js";
import { KEEPER, KEEPER_HOUR, STATE } from "../../src/game/town/talkWords.js";

function groceries(): InsideRoom[] {
  const out: InsideRoom[] = [];
  for (const seed of HEAVY_SEEDS) for (const room of insideRooms(seed)) if (room.name === "grocery") out.push(room);
  return out;
}

const HOUR12 = 12 * HOUR_S;

function ready(): { sim: RoomSim; dbg: RoomLifeDebug } {
  const room = groceries().find((r) => r.design.width * r.design.depth > 90) as InsideRoom;
  const sim = newRoomSim(room);
  advanceTo(sim, HOUR12, null);
  bindRoomLife(sim);
  return { sim, dbg: installRoomLife() };
}

/** Steps the sim `secs` on from `t`, returning the new time. */
function step(sim: RoomSim, t: number, secs: number): number {
  const n = Math.round(secs / STEP);
  for (let i = 1; i <= n; i++) advanceTo(sim, t + i * STEP, null);
  return t + n * STEP;
}

describe("the room life read-out", () => {
  it("is on globalThis, merged onto the room read-out where there is one, and lists the people as copies with every field", () => {
    (globalThis as { __portAshtonRoom?: object }).__portAshtonRoom = {};
    const { sim, dbg } = ready();
    expect((globalThis as { __portAshtonRoomLife?: unknown }).__portAshtonRoomLife).toBe(dbg);
    installRoomLife();
    expect(((globalThis as { __portAshtonRoom?: { roomLife?: unknown } }).__portAshtonRoom as { roomLife?: unknown }).roomLife).toBe(dbg);
    const rows = dbg.people();
    expect(rows.length).toBe(sim.actors.length);
    const keys: (keyof ActorRow)[] = ["slot", "visit", "state", "job", "x", "z", "yaw", "speed", "moving", "parked", "standT", "queueIndex", "stopsLeft"];
    for (const r of rows) for (const k of keys) expect(r[k], `row field ${k}`).not.toBeUndefined();
    (rows[0] as ActorRow).x = 1e9;
    expect(dbg.people()[0]!.x).not.toBe(1e9);
    expect(sim.actors[0]!.x).not.toBe(1e9);
    const q = dbg.queue();
    expect(Array.isArray(q.who)).toBe(true);
    expect(q.blocked).toBe(false);
    delete (globalThis as { __portAshtonRoom?: object }).__portAshtonRoom;
  });

  it("makes a pair appear, the first within six seconds, the second a few more, a visit is forced, even with the day's arrivals held", () => {
    const { sim, dbg } = ready();
    dbg.hold(true);
    dbg.cap(0);
    dbg.cap(4);
    let t = step(sim, HOUR12, 1);
    expect(dbg.people().filter((r) => !r.parked && r.slot < 4).length).toBe(0);
    const id = dbg.visit("pair");
    expect(id).toBeGreaterThan(1_000_000);
    // The first of them walks in at once; its mate follows when the doorway is clear of it (a few seconds more: they do not walk through each other).
    t = step(sim, t, 6);
    expect(dbg.people().filter((r) => !r.parked && r.slot < 4 && r.visit === id).length, "the visit's own body").toBe(1);
    step(sim, t, 10);
    const here = dbg.people().filter((r) => !r.parked && r.slot < 4);
    expect(here.length, "both of a pair").toBe(2);
    expect(here.some((r) => r.visit === id)).toBe(true);
    dbg.hold(false);
  }, 60_000);

  it("talk.queue(2) puts two shoppers waiting at the till, within a minute, the first served and the other waiting, and holds them there", () => {
    const { sim, dbg } = ready();
    dbg.hold(true);
    dbg.cap(0);
    dbg.cap(4);
    let t = step(sim, HOUR12, 1);
    expect(dbg.talk.queue(2)).toBe(2);
    t = step(sim, t, 45);
    const q = dbg.queue();
    expect(q.who.filter((w) => w >= 0).length, "two in the line").toBe(2);
    expect(dbg.people().filter((r) => r.queueIndex >= 1).length, "one of them waiting behind the served one").toBe(1);
    // Still there 20 s on: they wait (they do not give up).
    step(sim, t, 20);
    expect(dbg.queue().who.filter((w) => w >= 0).length).toBe(2);
    dbg.hold(false);
  }, 60_000);

  it("leaves the room empty with the cap at 0 and fills it again with 4", () => {
    const { sim, dbg } = ready();
    dbg.cap(0);
    expect(dbg.people().every((r) => r.parked)).toBe(true);
    const t = step(sim, HOUR12, 120);
    expect(dbg.people().every((r) => r.parked), "nobody comes while the cap is 0").toBe(true);
    dbg.cap(4);
    step(sim, t, 240);
    expect(dbg.people().some((r) => !r.parked), "somebody comes when it is lifted").toBe(true);
  }, 60_000);

  it("lists the last few lines the room's people said, oldest first, with the game time and the speaker's slot, as copies", () => {
    const { dbg } = ready();
    clearSaid();
    expect(dbg.said()).toEqual([]);
    for (let i = 0; i < 11; i++) noteSaid(1000 + i, i === 10 ? -1 : i % 4, i === 10 ? "One moment." : `line ${i}`);
    const rows = dbg.said();
    expect(rows.length).toBe(8);
    expect(rows[0]).toEqual({ t: 1003, slot: 3, text: "line 3" });
    expect(rows[7]).toEqual({ t: 1010, slot: -1, text: "One moment." });
    rows[7]!.text = "changed";
    expect(dbg.said()[7]!.text).toBe("One moment.");
    clearSaid();
  });

  it("reads the cost of a frame and of entering as finite numbers", () => {
    const { dbg } = ready();
    noteEnter(3.5, 18);
    for (let i = 0; i < 10; i++) noteFrame(0.1 + i * 0.01, 1 + (i % 2));
    const t = dbg.timing();
    noteEnterFrame(1.25);
    noteSlice(1.9);
    const t2 = dbg.timing();
    expect(t2.enterMs).toBe(1.25);
    expect(t2.sliceMsMax).toBeGreaterThanOrEqual(1.9);
    for (const k of ["stepMsAvg", "frameMsAvg", "frameMsMax", "warmMs", "sliceMsMax", "navMs", "enterMs", "steps", "coldFrames"] as const) expect(Number.isFinite(t[k]), k).toBe(true);
    expect(t.warmMs).toBe(18);
    expect(t.navMs).toBe(3.5);
    expect(t.frameMsMax).toBeGreaterThanOrEqual(0.19 - 1e-9);
    expect(t.frameMsAvg).toBeGreaterThan(0);
    expect(t.steps).toBeGreaterThanOrEqual(10);
  });
});

describe("the cap, lowered with people in the room and lifted again", () => {
  it("lets a forced visit in after cap(0) then cap(4), with the player in the room, as it did before", () => {
    const { sim, dbg } = ready();
    const player = { x: 0, z: 0, vx: 0, vz: 0, onFoot: true };
    const door = sim.door;
    player.x = door.x - door.fx * 4;
    player.z = door.z - door.fz * 4;
    let t = HOUR12;
    const run = (secs: number): void => {
      const n = Math.round(secs / STEP);
      for (let i = 1; i <= n; i++) advanceTo(sim, t + i * STEP, player);
      t += n * STEP;
    };
    // Until somebody is in the room.
    for (let k = 0; k < 120 && !dbg.people().some((r) => !r.parked && r.slot < 4); k++) run(5);
    expect(dbg.people().some((r) => !r.parked && r.slot < 4), "somebody came").toBe(true);
    dbg.cap(0);
    expect(dbg.people().every((r) => r.parked)).toBe(true);
    run(60);
    dbg.cap(4);
    run(15);
    const id = dbg.visit("solo");
    run(30);
    expect(dbg.people().filter((r) => !r.parked && r.slot < 4 && r.visit === id).length, "the forced visit came").toBe(1);
    run(400);
    expect(dbg.people().some((r) => !r.parked), "and the day's own arrivals come again").toBe(true);
  }, 120_000);

  it("holds a forced visit outside while the player stands on the door node (where `goin` puts them), after cap(0) then cap(4), lets it in once they step away, and keeps every body off the player", () => {
    const { sim, dbg } = ready();
    const at = arriveIn(sim.room);
    const player = { x: at.x, z: at.z, vx: 0, vz: 0, onFoot: true };
    let t = HOUR12;
    const run = (secs: number): void => {
      const n = Math.round(secs / STEP);
      for (let i = 1; i <= n; i++) advanceTo(sim, t + i * STEP, player);
      t += n * STEP;
    };
    dbg.cap(0);
    run(30);
    dbg.cap(4);
    run(15);
    const id = dbg.visit("solo");
    // With the player in the doorway the visit waits outside it (the staff member's arrival, which began first, in the lane before it); nobody comes within a body's reach of them.
    run(18);
    for (const r of dbg.people()) if (!r.parked) expect(Math.hypot(r.x - player.x, r.z - player.z), `slot ${r.slot} (${r.state})`).toBeGreaterThanOrEqual(0.7 - 0.08);
    // The player steps away from the door: the forced visit comes in.
    player.x += sim.door.fx * 4;
    player.z += sim.door.fz * 4;
    run(40);
    const here = dbg.people().filter((r) => !r.parked && r.slot < 4 && r.visit === id);
    expect(here.length, "the forced visit came once the doorway was clear").toBe(1);
    for (const r of dbg.people()) if (!r.parked) expect(Math.hypot(r.x - player.x, r.z - player.z), `slot ${r.slot} (${r.state})`).toBeGreaterThanOrEqual(0.7 - 0.08);
  }, 60_000);
});

describe("the talk read-outs", () => {
  const room = groceries()[0] as InsideRoom;
  const keeper: Seen = { key: 3, x: 0, y: 0, z: 1.5, yaw: 0, scale: 1, walking: false, seated: false, sheltered: true, fixed: true, partner: -1, venue: "shop", place: -1 };
  let set: ReactSet;
  const exchange = (): string => {
    stepTalk(set, [keeper], room);
    expect(installRoomLife().talk.press()).toBe(true);
    stepTalk(set, [keeper], room);
    const text = set.said[0]!.text;
    set.said.length = 0;
    return text;
  };
  const prime = (): void => {
    resetTalkFeed();
    set = newReact();
    setFeedClock(12, 0.016);
    setFeedPlayer({ x: 0, y: 0, z: 0, vx: 0, vz: 0, onFoot: true });
    TALK_FEED.seed = 9;
    TALK_FEED.me.onFoot = true;
    TALK_FEED.me.inRoom = room.id;
    installRoomLife().talk.reset();
  };

  it("press is false with no target, and target describes who is aimed at", () => {
    prime();
    const dbg = installRoomLife();
    stepTalk(set, [], room);
    expect(dbg.talk.press()).toBe(false);
    expect(dbg.talk.target()).toBeNull();
    stepTalk(set, [keeper], room);
    expect(dbg.talk.target()).toMatchObject({ key: 3, who: "keeper", venue: "grocery" });
    expect(dbg.talk.target()!.distance).toBeCloseTo(1.5, 5);
  });
  it("force makes the first (even) exchange draw from the forced state, and null puts the real state back", () => {
    prime();
    const dbg = installRoomLife();
    dbg.talk.force({ soaked: true });
    expect(STATE.soaked).toContain(exchange());
    dbg.talk.force(null);
    expect([...KEEPER.grocery, ...KEEPER_HOUR.afternoon, ...STATE.soaked]).toContain(exchange());
    dbg.talk.force({ drunk: 1 });
    dbg.talk.reset();
    expect(STATE.drunk).toContain(exchange());
  });
  it("reset brings the first line sequence again", () => {
    prime();
    const dbg = installRoomLife();
    const first = [exchange(), exchange(), exchange()];
    dbg.talk.reset();
    expect([exchange(), exchange(), exchange()]).toEqual(first);
  });
});
