// The glue that shows a grocery's life through the room's people: the slots, the minds written each frame, what a reaction holds, the keeper's "One moment" and the other room kinds left as they were.
import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import { HOUR_S } from "../../src/game/dayClock.js";
import { ONE_MOMENT } from "../../src/game/words.js";
import { arriveIn, insideRooms, type InsideRoom } from "../../src/sim/inside/rooms.js";
import { newReact, stepReact, type ReactSet, type Seen } from "../../src/game/town/peopleReact.js";
import { currentRoomLife, grocerySlots, stepRoomLife, SLOT_ACTIVITY } from "../../src/game/town/room/roomLife.js";
import { setFeedPlayer } from "../../src/game/town/room/roomFeed.js";
import { served } from "../../src/game/town/room/roomQueue.js";
import { navOf } from "../../src/game/town/room/roomNav.js";
import { HEAVY_SEEDS } from "../inside/seeds.js";

const FPS = 60;

function groceries(): InsideRoom[] {
  const out: InsideRoom[] = [];
  for (const seed of HEAVY_SEEDS) for (const room of insideRooms(seed)) if (room.name === "grocery") out.push(room);
  return out;
}

/** The slots of a room as the people list shows them: consecutive keys, the room's place, one keeper beside the till. */
function peopleOf(room: InsideRoom, first: number): Seen[] {
  const at = arriveIn(room);
  const nav = navOf(room);
  const counter = nav.nodeAt("counter")!;
  const out: Seen[] = [];
  const staff2 = room.design.width * room.design.depth >= 64;
  for (let i = 0; i < (staff2 ? 5 : 4); i++) {
    out.push({ key: first + i, x: at.x, y: room.floorY, z: at.z, yaw: 0, scale: 1, walking: false, seated: false, sheltered: true, fixed: true, partner: -1, venue: "shop", staff: i === 4, place: room.building * 64 + room.unit });
  }
  out.push({ key: first + 9, x: counter.x - counter.fx * 0.9, y: room.floorY, z: counter.z - counter.fz * 0.9, yaw: 0, scale: 1, walking: false, seated: false, sheltered: true, fixed: true, partner: -1, venue: "shop", place: -1 });
  return out;
}

const hour = (t: number): number => 12 + t / HOUR_S;

/** Runs the hook for `secs` at 60 fps, as the frame does: the reactions first, then the room's life. */
function run(set: ReactSet, people: Seen[], room: InsideRoom, secs: number, each: (t: number) => void, player: { x: number; z: number; vx: number; vz: number } | null = null, t0 = 0): void {
  for (let f = 0; f < secs * FPS; f++) {
    const t = t0 + f / FPS;
    if (player === null) setFeedPlayer(null);
    else setFeedPlayer({ x: player.x, y: room.floorY, z: player.z, vx: player.vx, vz: player.vz, onFoot: true });
    stepReact(set, people, [], player === null ? null : { x: player.x, y: room.floorY, z: player.z, vx: player.vx, vz: player.vz, onFoot: true }, 1 / FPS, hour(t), () => false);
    stepRoomLife(set, people, room, () => false);
    each(t);
  }
}

describe("the room's slots", () => {
  it("makes five bodies in a room of the area for a second staff member and four in a smaller one, each with its own clip", () => {
    for (const room of groceries()) {
      const slots = grocerySlots({ seed: 1, plan: { buildings: [], uses: [] } } as never, room);
      const staff2 = room.design.width * room.design.depth >= 64;
      expect(slots.length, `room ${room.id}`).toBe(staff2 ? 5 : 4);
      slots.forEach((p, i) => {
        expect(p.person.activity).toBe(SLOT_ACTIVITY[i]);
        expect(p.person.role).toBe(i === 4 ? "staff" : "customer");
        expect(p.person.building).toBe(room.building);
        expect(p.person.unit).toBe(room.unit);
        expect(p.room).toBe(room.id);
        expect(p.outdoor).toBe(false);
        expect(p.person.scale).toBeGreaterThanOrEqual(0.95);
        expect(p.person.scale).toBeLessThanOrEqual(1.04);
      });
    }
  });
});

describe("the hook", () => {
  it("writes finite offsets, parks the idle slots under the floor, walks the moving ones and never lets stepReact send one home", () => {
    const room = groceries()[1] as InsideRoom;
    const set = newReact();
    const people = peopleOf(room, 100);
    let moving = 0;
    let parkedSeen = 0;
    let standing = 0;
    run(set, people, room, 300, () => {
      for (let i = 0; i < people.length - 1; i++) {
        const m = set.minds.get(100 + i);
        if (m === undefined) continue;
        expect(Number.isFinite(m.ox + m.oz), `slot ${i}`).toBe(true);
        expect(m.stay, "stay never runs out").toBeGreaterThan(1e8);
        expect(m.dur).toBeGreaterThan(0);
        if (Number.isFinite(m.wy)) {
          expect(m.wy).toBeLessThan(room.floorY);
          expect(m.walk).toBe(false);
          parkedSeen++;
        } else if (m.walk) moving++;
        else standing++;
      }
    });
    expect(moving, "somebody walked").toBeGreaterThan(0);
    expect(parkedSeen, "somebody was parked").toBeGreaterThan(0);
    expect(standing, "somebody stood").toBeGreaterThan(0);
  }, timeLimit(120_000));

  it("leaves a body alone while it dives or a reaction holds it, and brings it back over half a second", () => {
    const room = groceries()[1] as InsideRoom;
    const set = newReact();
    const people = peopleOf(room, 200);
    run(set, people, room, 60, () => {});
    const m = set.minds.get(200) as NonNullable<ReturnType<ReactSet["minds"]["get"]>>;
    m.ox = 123;
    m.oz = -45;
    m.dive = 0.1;
    stepRoomLife(set, people, room, () => false);
    expect(m.ox).toBe(123);
    expect(m.oz).toBe(-45);
    // Held by the leave test instead.
    m.dive = -1;
    stepRoomLife(set, people, room, () => false, (k) => k === 200);
    expect(m.ox).toBe(123);
    // Let go: it does not jump to the room's place in one frame, and is there after a second.
    stepRoomLife(set, people, room, () => false);
    expect(Math.abs(m.ox - 123), "eased, not jumped").toBeLessThan(2);
    for (let f = 0; f < FPS; f++) {
      setFeedPlayer(null);
      stepReact(set, people, [], null, 1 / FPS, hour(60 + f / FPS), () => false);
      stepRoomLife(set, people, room, () => false);
    }
    expect(Math.abs(m.ox), "back in the room").toBeLessThan(40);
  }, timeLimit(120_000));

  it("does nothing outside a grocery", () => {
    const rooms = insideRooms(HEAVY_SEEDS[0] as number).filter((r) => r.name !== "grocery");
    expect(rooms.length).toBeGreaterThan(0);
    const set = newReact();
    const people = peopleOf(groceries()[0] as InsideRoom, 300);
    for (const r of rooms) stepRoomLife(set, people, r, () => false);
    stepRoomLife(set, people, undefined, () => false);
    expect(set.minds.size).toBe(0);
    expect(set.said.length).toBe(0);
  });

  it("has the keeper say \"One moment\" to a player who comes to the till while a shopper is served, once in twenty seconds, and not when none is served", () => {
    const room = groceries().find((r) => r.design.width * r.design.depth > 90) as InsideRoom;
    const set = newReact();
    const people = peopleOf(room, 400);
    const keeper = people[people.length - 1] as Seen;
    const nav = navOf(room);
    const counter = nav.nodeAt("counter")!;
    // A place 0.7 m from the counter node that is not at a queue mark (the player would join the line) and is free; and another, far from the till.
    const marks = [1, 2, 3, 4].map((k) => nav.nodeAt(`queue${k}`)!);
    let near: { x: number; z: number } | null = null;
    for (let k = 0; k < 16 && near === null; k++) {
      const x = counter.x + Math.cos((k * Math.PI) / 8) * 0.7;
      const z = counter.z + Math.sin((k * Math.PI) / 8) * 0.7;
      if (nav.free(x, z) && marks.every((m) => Math.hypot(m.x - x, m.z - z) > 0.6)) near = { x, z };
    }
    expect(near, "a place by the till").not.toBeNull();
    let far = nav.nodes.filter((n) => n.name.startsWith("stop:") && Math.hypot(n.x - counter.x, n.z - counter.z) > 2.5)[0]!;
    for (const n of nav.nodes) if (n.name.startsWith("stop:") && Math.hypot(n.x - counter.x, n.z - counter.z) > Math.hypot(far.x - counter.x, far.z - counter.z)) far = n;
    // The player waits away from the till and steps up to it when a shopper is being served (a body does not stand at a till with the player at its side: it makes way, and is not served).
    const me = { x: far.x, z: far.z, vx: 0, vz: 0 };
    const said: number[] = [];
    let servedNear = 0;
    let saidWithNone = 0;
    let last = "";
    run(set, people, room, 1500, (t) => {
      const life = currentRoomLife();
      const who = life === null ? null : served(life.sim.queue);
      const isServed = who !== null && who >= 0;
      const here = isServed ? near! : far;
      me.x = here.x;
      me.z = here.z;
      if (isServed) servedNear++;
      const now = set.said.find((q) => q.key === keeper.key);
      const text = now === undefined ? "" : `${now.text}@${now.age < 1e-9 ? t : ""}`;
      if (now !== undefined && now.text === ONE_MOMENT && now.age < 1e-9 && text !== last) {
        said.push(t);
        if (!isServed && (life === null || served(life.sim.queue) === null)) saidWithNone++;
      }
      last = text;
    }, me, 0);
    expect(servedNear, "a shopper was served at some time").toBeGreaterThan(0);
    expect(said.length, "the keeper asked for a moment").toBeGreaterThan(1);
    expect(saidWithNone, "never with nobody served").toBe(0);
    for (let i = 1; i < said.length; i++) expect((said[i] as number) - (said[i - 1] as number), "at most once in twenty seconds").toBeGreaterThanOrEqual(20 - 1e-6);
  }, timeLimit(180_000));

  it("says nothing at the till when the player is not there", () => {
    const room = groceries().find((r) => r.design.width * r.design.depth > 90) as InsideRoom;
    const set = newReact();
    const people = peopleOf(room, 500);
    let said = 0;
    run(set, people, room, 600, () => {
      if (set.said.some((s) => s.text === ONE_MOMENT)) said++;
    });
    expect(said).toBe(0);
  }, timeLimit(120_000));
});
