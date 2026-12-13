import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import type { Seen } from "../../src/game/town/peopleReact.js";
import type { SlotInfo } from "../../src/game/town/room/roomLife.js";
import { aimAt, doingOf, newTalkAim, type TalkAim } from "../../src/game/town/room/talkTarget.js";
import { insideRooms, type InsideRoom } from "../../src/sim/inside/rooms.js";
import { GAME_SEEDS } from "../inside/seeds.js";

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
  it("sets who and doing: staff are keepers, others customers (a few regulars)", () => {
    const out = newTalkAim();
    expect(aim([person(1, 0, 1.5, { staff: true })], { out })).toBe(1);
    expect(out.who).toBe("keeper");
    expect(out.venue).toBe("cafe");
    const who = new Set<string>();
    for (let k = 1; k < 60; k++) {
      aim([person(k, 0, 1.5)], { out });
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
