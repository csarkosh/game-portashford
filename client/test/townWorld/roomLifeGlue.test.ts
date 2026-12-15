// The glue that shows a grocery's life through the room's people: the slots, the minds written each frame, what a reaction holds, the keeper's "One moment" and the other room kinds left as they were.
import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import { HOUR_S } from "../../src/game/dayClock.js";
import { ONE_MOMENT } from "../../src/game/words.js";
import { arriveIn, insideRooms, type InsideRoom } from "../../src/sim/inside/rooms.js";
import { newReact, say, stepReact, type ReactSet, type Seen } from "../../src/game/town/peopleReact.js";
import { currentRoomLife, forgetRoomLife, grocerySlots, stepRoomLife, SLOT_ACTIVITY } from "../../src/game/town/room/roomLife.js";
import { clearSaid } from "../../src/game/town/room/roomLifeDebug.js";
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
  it("writes finite offsets, hides the idle slots, walks the moving ones and never lets stepReact send one home", () => {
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
        if (m.hide === true) {
          // (Hidden where it is, drawn at no size: nothing is put under the floor.)
          expect(Number.isFinite(m.wy)).toBe(false);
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
    let prevServed = false;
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
        // (the keeper speaks from where the line stood a frame ago: a shopper served then and gone now is not "nobody served")
        if (!isServed && !prevServed) saidWithNone++;
      }
      last = text;
      prevServed = isServed;
    }, me, 0);
    expect(servedNear, "a shopper was served at some time").toBeGreaterThan(0);
    expect(said.length, "the keeper asked for a moment").toBeGreaterThan(1);
    expect(saidWithNone, "never with nobody served").toBe(0);
    for (let i = 1; i < said.length; i++) expect((said[i] as number) - (said[i - 1] as number), "at most once in twenty seconds").toBeGreaterThanOrEqual(20 - 1e-6);
  }, timeLimit(180_000));

  it("has the keeper ask a player who walks up to the till for a moment while a shopper is served, before the shopper makes way, and lists the line in said()", () => {
    const room = groceries().find((r) => r.design.width * r.design.depth > 90) as InsideRoom;
    clearSaid();
    forgetRoomLife();
    const set = newReact();
    const people = peopleOf(room, 700);
    const nav = navOf(room);
    const counter = nav.nodeAt("counter")!;
    const door = nav.nodeAt("door")!;
    // Away from the till and out of the doorway (where arrivals wait outside) until somebody is served, then walking up to the counter at a walking pace.
    let wait = nav.nodes.filter((n) => n.name.startsWith("stop:") && Math.hypot(n.x - door.x, n.z - door.z) > 3)[0]!;
    for (const n of nav.nodes) if (n.name.startsWith("stop:") && Math.hypot(n.x - door.x, n.z - door.z) > 3 && Math.hypot(n.x - counter.x, n.z - counter.z) > Math.hypot(wait.x - counter.x, wait.z - counter.z)) wait = n;
    const len = Math.hypot(wait.x - counter.x, wait.z - counter.z);
    const ux = (wait.x - counter.x) / len;
    const uz = (wait.z - counter.z) / len;
    const me = { x: wait.x, z: wait.z, vx: 0, vz: 0, onFoot: true };
    let walking = false;
    let heard: { dist: number; state: string; t: number } | null = null;
    let fEnd = 0;
    for (let f = 0; f < 3000 * FPS && heard === null; f++) {
      fEnd = f;
      const t = f / FPS;
      if (walking) {
        const d = Math.hypot(me.x - counter.x, me.z - counter.z);
        const step = Math.min(1.4 / FPS, Math.max(0, d - 0.35));
        me.x -= ux * step;
        me.z -= uz * step;
        me.vx = -ux * 1.4;
        me.vz = -uz * 1.4;
      }
      setFeedPlayer({ x: me.x, y: room.floorY, z: me.z, vx: me.vx, vz: me.vz, onFoot: true });
      stepReact(set, people, [], { x: me.x, y: room.floorY, z: me.z, vx: me.vx, vz: me.vz, onFoot: true }, 1 / FPS, hour(t), () => false);
      stepRoomLife(set, people, room, () => false);
      const life = currentRoomLife();
      if (life === null) continue;
      const who = served(life.sim.queue);
      if (!walking && !life.sim.warming && who !== null && who >= 0) {
        // A shopper has just been served: the player starts from where they were a few metres off, and walks.
        walking = true;
        continue;
      }
      const said = (globalThis as { __portAshtonRoomLife?: { said(): { t: number; slot: number; text: string }[] } }).__portAshtonRoomLife!.said();
      const line = said.find((r) => r.text === ONE_MOMENT);
      if (line !== undefined) {
        const w = who !== null && who >= 0 ? who : -1;
        heard = { dist: Math.hypot(me.x - counter.x, me.z - counter.z), state: w >= 0 ? (life.sim.actors[w] as { state: string }).state : "nobody", t };
        expect(line.slot, "the keeper").toBe(-1);
        expect(Number.isFinite(line.t)).toBe(true);
      }
    }
    expect(heard, `the keeper asked for a moment f ${fEnd} walking ${walking}  said ${JSON.stringify((globalThis as { __portAshtonRoomLife?: { said(): unknown } }).__portAshtonRoomLife!.said())} me ${me.x.toFixed(2)},${me.z.toFixed(2)} counter ${counter.x.toFixed(2)},${counter.z.toFixed(2)}`).not.toBeNull();
    // As the player comes into the strip in front of the counter's face (1.2 m out from it, 0.65 m from the mark on its axis), with the shopper still served (not yet made way by the player's step up).
    expect(heard!.dist).toBeGreaterThan(0.5);
    expect(heard!.dist).toBeLessThanOrEqual(1.7);
    expect(heard!.state).toBe("served");
    expect(set.said.some((q) => q.text === ONE_MOMENT)).toBe(true);
  }, timeLimit(240_000));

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

describe("smooth time and speech", () => {
  it("draws no body further on in a frame than it walks, though the hour is given in steps of a hundredth", () => {
    const room = groceries()[1] as InsideRoom;
    const set = newReact();
    const people = peopleOf(room, 400);
    let worst = 0;
    const last = new Map<number, { x: number; z: number }>();
    for (let f = 0; f < 240 * FPS; f++) {
      const t = f / FPS;
      // (The hour as the town gives it: moved only when it is a hundredth off.)
      const h = 12 + Math.floor(t / HOUR_S / 0.01) * 0.01;
      setFeedPlayer(null);
      stepReact(set, people, [], null, 1 / FPS, h, () => false);
      stepRoomLife(set, people, room, () => false);
      for (let i = 0; i < 4; i++) {
        const m = set.minds.get(400 + i);
        if (m === undefined || m.hide === true) {
          last.delete(i);
          continue;
        }
        const was = last.get(i);
        if (was !== undefined) worst = Math.max(worst, Math.hypot(m.ox - was.x, m.oz - was.z));
        last.set(i, { x: m.ox, z: m.oz });
      }
    }
    expect(worst, "the most a body moved in a frame").toBeLessThan(1.5 / FPS + 0.05);
  }, timeLimit(120_000));

  it("stops, faces the detective and talks while a line of its own is up, then listens to the answer", () => {
    const room = groceries()[1] as InsideRoom;
    const set = newReact();
    const people = peopleOf(room, 500);
    let key = -1;
    run(set, people, room, 400, () => {
      if (key < 0) for (let i = 0; i < 4; i++) if (set.minds.get(500 + i)?.hide === false && set.minds.get(500 + i)?.pace !== undefined) key = 500 + i;
    });
    expect(key, "somebody was in the room").toBeGreaterThanOrEqual(0);
    const sim = currentRoomLife()!.sim;
    const slot = key - 500;
    const player = { x: sim.counter.x, z: sim.counter.z, vx: 0, vz: 0 };
    const p = people[slot] as Seen;
    say(set, p, "Good morning.", "talk");
    const stands = new Set<string>();
    let held = 0;
    run(set, people, room, 2.5, () => {
      stands.add(set.minds.get(key)?.stand ?? "");
      if ((sim.actors[slot]?.hold ?? 0) > 0) held++;
    }, player, 400);
    expect(stands.has("talk")).toBe(true);
    expect(held).toBeGreaterThan(0);
    expect(Number.isFinite(sim.actors[slot]?.faceTo ?? NaN)).toBe(true);
  }, timeLimit(120_000));
});
