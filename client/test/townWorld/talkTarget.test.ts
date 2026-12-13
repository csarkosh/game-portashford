import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import type { Seen } from "../../src/game/town/peopleReact.js";
import type { SlotInfo } from "../../src/game/town/room/roomLife.js";
import { aimAt, doingOf, newTalkAim, type TalkAim } from "../../src/game/town/room/talkTarget.js";
import { doorLine } from "../../src/game/doors.js";
import { resetTalkFeed, TALK_FEED } from "../../src/game/town/room/talkFeed.js";
import { GET_UP, TALK } from "../../src/game/words.js";
import { footOf } from "../../src/sim/inside/kinds.js";
import { fromRoom, INSIDE, insideRooms, newInside, SITTING, type Inside, type InsideRoom } from "../../src/sim/inside/rooms.js";
import { newRide } from "../../src/sim/car/rules.js";
import { newNeeds } from "../../src/sim/needs/needs.js";
import type { Walker } from "../../src/sim.js";
import { GAME_SEEDS, HEAVY_SEEDS } from "../inside/seeds.js";
import { tryFreePlace } from "../inside/talkPlace.js";

const roomNamed = (name: string): InsideRoom => {
  for (const seed of GAME_SEEDS) {
    const r = insideRooms(seed).find((x) => x.name === name);
    if (r !== undefined) return r;
  }
  throw new Error(`no ${name}`);
};
const placeOf = (r: InsideRoom): number => r.building * 64 + r.unit;

/** The player at the origin looking along +z (yaw 0, pitch 0), feet at 0. */
const ME = { x: 0, y: 0, z: 0 };
const person = (key: number, x: number, z: number, more: Partial<Seen> = {}): Seen => ({ key, x, y: 0, z, yaw: 0, scale: 1, walking: false, seated: false, sheltered: true, fixed: true, partner: -1, venue: "shop", place: -1, ...more });
const slotOf = (more: Partial<SlotInfo> = {}) => (): SlotInfo => ({ slot: 0, job: "browse", state: "dwell", kind: "solo", parked: false, serial: 1, x: 0, z: 1, ...more });

describe("aiming at a person", () => {
  const cafe = roomNamed("cafe");
  const aim = (people: Seen[], more: { yaw?: number; pitch?: number; leave?: (k: number) => boolean; out?: TalkAim } = {}): number => {
    const out = more.out ?? newTalkAim();
    return aimAt(people, ME, more.yaw ?? 0, more.pitch ?? 0, more.leave, cafe, out) ? out.key : -1;
  };

  it("takes a person straight ahead at 2.0 m and not at 2.3 m or 25 degrees off", () => {
    expect(aim([person(1, 0, 2.0)])).toBe(1);
    expect(aim([person(1, 0, 2.3)])).toBe(-1);
    const a = (25 * Math.PI) / 180;
    expect(aim([person(1, 2 * Math.sin(a), 2 * Math.cos(a))])).toBe(-1);
    const b = (18 * Math.PI) / 180;
    expect(aim([person(1, 2 * Math.sin(b), 2 * Math.cos(b))])).toBe(1);
  });
  it("follows the view's yaw and pitch", () => {
    expect(aim([person(1, 2, 0)], { yaw: Math.PI / 2 })).toBe(1);
    // A head 1.62 up seen from 1.6 up: level. Looking 30 degrees down (pitch positive) misses it; looking down the right amount for a low head finds it.
    expect(aim([person(1, 0, 2)], { pitch: (30 * Math.PI) / 180 })).toBe(-1);
    expect(aim([person(1, 0, 2)], { pitch: (-30 * Math.PI) / 180 })).toBe(-1);
    expect(aim([person(1, 0, 2, { y: -0.7 })], { pitch: (12 * Math.PI) / 180 })).toBe(1);
  });
  it("prefers the smaller angle over the nearer", () => {
    const a = (10 * Math.PI) / 180;
    expect(aim([person(1, 1.0 * Math.sin(a), 1.0 * Math.cos(a)), person(2, 0, 2.0)])).toBe(2);
    expect(aim([person(2, 0, 2.0), person(1, 1.0 * Math.sin(a), 1.0 * Math.cos(a))])).toBe(2);
  });
  it("ignores a body a reaction holds, one of another place, one not fixed", () => {
    expect(aim([person(1, 0, 1.5)], { leave: (k) => k === 1 })).toBe(-1);
    expect(aim([person(1, 0, 1.5, { place: 99999 })])).toBe(-1);
    expect(aim([person(1, 0, 1.5, { fixed: false })])).toBe(-1);
    expect(aim([person(1, 0, 1.5, { place: placeOf(cafe) })])).toBe(1);
  });
  it("sets who and doing: staff and those on their feet are keepers (the designed rooms' people carry no role), the seated are customers (a few regulars)", () => {
    const out = newTalkAim();
    expect(aim([person(1, 0, 1.5, { staff: true })], { out })).toBe(1);
    expect(out.who).toBe("keeper");
    expect(out.venue).toBe("cafe");
    expect(aim([person(2, 0, 1.5)], { out })).toBe(2);
    expect(out.who).toBe("keeper");
    const who = new Set<string>();
    for (let k = 1; k < 60; k++) {
      aim([person(k, 0, 1.5, { seated: true })], { out });
      who.add(out.who);
    }
    expect([...who].sort()).toEqual(["customer", "regular"]);
    aim([person(7, 0, 1.5, { seated: true })], { out });
    expect(out.seated).toBe(true);
  });
  it("answers false for a room that is not talked to", () => {
    const lodging = roomNamed("lodging");
    expect(aimAt([person(1, 0, 1.5, { place: placeOf(lodging) })], ME, 0, 0, undefined, lodging, newTalkAim())).toBe(false);
  });
  it("allocates nothing a second call (the same record is rewritten)", () => {
    const out = newTalkAim();
    const people = [person(1, 0, 1.5, { staff: true }), person(2, 0.2, 1.8)];
    aim(people, { out });
    const snap = JSON.stringify(out);
    aim(people, { out });
    expect(JSON.stringify(out)).toBe(snap);
  });
});

describe("a grocery's people", () => {
  const grocery = roomNamed("grocery");
  const here = placeOf(grocery);
  const run = (info: (r: InsideRoom, k: number) => SlotInfo | null, people: Seen[]): TalkAim | null => {
    const out = newTalkAim();
    return aimAt(people, ME, 0, 0, undefined, grocery, out, info) ? out : null;
  };
  const slots = (more: Partial<SlotInfo>) => slotOf(more);

  it("the keeper has no place, slot 4 is the rounds, a regular is a regular, the rest shop", () => {
    expect(run(() => null, [person(1, 0, 1.5, { place: -1 })])?.who).toBe("keeper");
    expect(run(slots({ slot: 4 }), [person(1, 0, 1.5, { place: here })])?.who).toBe("rounds");
    expect(run(slots({ slot: 1, kind: "regular" }), [person(1, 0, 1.5, { place: here })])?.who).toBe("regular");
    expect(run(slots({ slot: 1 }), [person(1, 0, 1.5, { place: here })])?.who).toBe("shopper");
  });
  it("is aimed at where the room's life has the actor, not at the slot's own place", () => {
    expect(run(slots({ x: 0, z: 1.5 }), [person(1, 9, 9, { place: here })])?.key).toBe(1);
    expect(run(slots({ x: 5, z: 5 }), [person(1, 0, 1.5, { place: here })])).toBeNull();
  });
  it("never a parked slot", () => {
    expect(run(slots({ parked: true }), [person(1, 0, 1.5, { place: here })])).toBeNull();
  });
  it("maps the actor's job and state to what they are doing", () => {
    const rows: [string, string, string][] = [["browse", "queue", "queueing"], ["browse", "served", "served"], ["read", "dwell", "reading"], ["coffee", "dwell", "coffee"], ["wait", "dwell", "waiting"], ["chat", "chat", "chatting"], ["browse", "dwell", "browsing"], ["browse", "look", "browsing"]];
    for (const [job, state, doing] of rows) {
      expect(doingOf(job, state), `${job}/${state}`).toBe(doing);
      expect(run(slots({ job, state }), [person(1, 0, 1.5, { place: here })])?.doing).toBe(doing);
    }
  });
});

describe("the keepers of the cafe, bar and restaurant", () => {
  const walker = (pos: { x: number; y: number; z: number }, inside: Inside): Walker =>
    ({ id: 1, pos, vel: { x: 0, y: 0, z: 0 }, yaw: 0, pitch: 0, grounded: true, lastProcessedInput: 0, ride: newRide(), needs: newNeeds(), inside, order: { item: -1, ticks: 0 }, key: false }) as Walker;

  it("are aimed at and offered Talk from a free place 1.8 m off, in every such room of the game and heavy seeds", () => {
    const seeds = [...new Set([...GAME_SEEDS, ...HEAVY_SEEDS])];
    const per: Record<string, { rooms: number; offered: number }> = { cafe: { rooms: 0, offered: 0 }, bar: { rooms: 0, offered: 0 }, restaurant: { rooms: 0, offered: 0 } };
    for (const seed of seeds) {
      for (const room of insideRooms(seed)) {
        const row = per[room.name];
        if (row === undefined) continue;
        row.rooms++;
        const at = tryFreePlace(room);
        if (at === null) continue;
        const feet = { x: at.x, y: room.floorY, z: at.z };
        const keeper = person(7, at.x, at.z + 1.8, { y: room.floorY, staff: true, place: placeOf(room) });
        const out = newTalkAim();
        expect(aimAt([keeper], feet, 0, 0, undefined, room, out), `${room.name} ${room.id} of ${seed}`).toBe(true);
        expect(out.who).toBe("keeper");
        TALK_FEED.line = TALK;
        expect(doorLine(walker(at, { place: room.id, phase: INSIDE, ticks: 0, spot: 0 }), seed)).toBe(TALK);
        // Seated: the seat's own line, never Talk. In the street: never Talk.
        expect(doorLine(walker(at, { place: room.id, phase: SITTING, ticks: 0, spot: 0 }), seed)).toBe(GET_UP);
        expect(doorLine(walker(at, newInside()), seed)).not.toBe(TALK);
        resetTalkFeed();
        row.offered++;
      }
    }
    // The controller reads this: how many rooms of each kind offer a talk.
    process.stderr.write(`talk offered: ${JSON.stringify(per)}\n`);
    for (const row of Object.values(per)) expect(row.offered).toBeGreaterThan(0);
  }, timeLimit(120_000));

  it("the keeper is talked to across their counter from 2.85 m, and not from as far with no counter between", () => {
    const seeds = [...new Set([...GAME_SEEDS, ...HEAVY_SEEDS])];
    let tried = 0;
    for (const seed of seeds) {
      for (const room of insideRooms(seed)) {
        if (room.name !== "cafe" && room.name !== "bar") continue;
        const it = room.design.items.find((i) => i.kind === "cafe_counter" || i.kind === "bar_counter");
        if (it === undefined) continue;
        const foot = footOf(it.kind, it.p);
        const ha = foot === null ? 0.35 : foot.ha;
        const at = (k: number, along = 0): { x: number; z: number } => fromRoom(room, room.s0 + it.s + it.face.s * k - it.face.d * along, it.d + it.face.d * k + it.face.s * along);
        const me = at(ha + 1.1);
        const keeperAt = at(-(ha + 1.1));
        const yawTo = (p: { x: number; z: number }): number => Math.atan2(p.x - me.x, p.z - me.z);
        const feet = { x: me.x, y: room.floorY, z: me.z };
        const keeper = person(7, keeperAt.x, keeperAt.z, { y: room.floorY, place: placeOf(room) });
        const out = newTalkAim();
        expect(Math.hypot(keeperAt.x - me.x, keeperAt.z - me.z)).toBeGreaterThan(2.5);
        expect(aimAt([keeper], feet, yawTo(keeperAt), 0, undefined, room, out), `${room.name} ${room.id} of ${seed} across`).toBe(true);
        expect(out.who).toBe("keeper");
        // The same distance on the player's own side of the counter: out of reach.
        const same = at(ha + 1.1 + 2.85);
        const keeperNear = person(7, same.x, same.z, { y: room.floorY, place: placeOf(room) });
        expect(aimAt([keeperNear], feet, yawTo(same), 0, undefined, room, newTalkAim()), `${room.name} ${room.id} of ${seed} same side`).toBe(false);
        // A seated customer across the counter is a customer, not reached from so far.
        const sitter = person(8, keeperAt.x, keeperAt.z, { y: room.floorY, place: placeOf(room), seated: true });
        expect(aimAt([sitter], feet, yawTo(keeperAt), 0, undefined, room, newTalkAim())).toBe(false);
        tried++;
      }
    }
    expect(tried).toBeGreaterThan(0);
  }, timeLimit(120_000));

  it("the lodging's clerk gets none", () => {
    const lodging = insideRooms(GAME_SEEDS[0] as number).find((r) => r.name === "lodging") as InsideRoom;
    const clerk = person(8, 0, 1.5, { staff: true, place: placeOf(lodging) });
    expect(aimAt([clerk], ME, 0, 0, undefined, lodging, newTalkAim())).toBe(false);
  });
});
