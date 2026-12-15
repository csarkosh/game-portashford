import "../../src/terrain.js";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import type { InputCommand } from "@csarkosh/engine/sim/core";
import { WALK_SIDE } from "../../src/game.js";
import { createTalkSide, REPLY_AFTER } from "../../src/game/town/room/talkSide.js";
import { newReact, say, stepReact, talkSeconds, type ReactSet, type Seen } from "../../src/game/town/peopleReact.js";
import { setFeedClock, setFeedPlayer } from "../../src/game/town/room/roomFeed.js";
import { resetTalkFeed, TALK_FEED } from "../../src/game/town/room/talkFeed.js";
import { stepTalk, talkMemoryFor } from "../../src/game/town/room/talkTarget.js";
import { KEEPER, KEEPER_HOUR, TABLES } from "../../src/game/town/talkWords.js";
import { TALK } from "../../src/game/words.js";
import type { WalkState, Walker } from "../../src/sim.js";
import { newRide } from "../../src/sim/car/rules.js";
import { INTERACT_BIT } from "../../src/sim/car/tuning.js";
import { arriveIn, INSIDE, insideRooms, OUTSIDE, type Inside, type InsideRoom } from "../../src/sim/inside/rooms.js";
import { newNeeds } from "../../src/sim/needs/needs.js";
import { clearSaid, installRoomLife } from "../../src/game/town/room/roomLifeDebug.js";
import { GAME_SEEDS } from "../inside/seeds.js";
import { freePlace, grocery } from "../inside/talkPlace.js";

const { seed, room } = grocery();
const keeper = (key = 3, z = 1.5): Seen => ({ key, x: 0, y: 0, z, yaw: 0, scale: 1, walking: false, seated: false, sheltered: true, fixed: true, partner: -1, venue: "shop", place: -1 });

let set: ReactSet;
beforeEach(() => {
  resetTalkFeed();
  talkMemoryFor(1);
  set = newReact();
  setFeedClock(12, 0.016);
  setFeedPlayer({ x: 0, y: 0, z: 0, vx: 0, vz: 0, onFoot: true });
  TALK_FEED.seed = seed;
  TALK_FEED.me.onFoot = true;
  TALK_FEED.me.inRoom = room.id;
});
afterEach(resetTalkFeed);

const press = (people: Seen[], key: number, leave?: (k: number) => boolean): void => {
  stepTalk(set, people, room, leave);
  TALK_FEED.request = key;
  stepTalk(set, people, room, leave);
};

describe("the exchange", () => {
  it("offers no line with no target, and TALK with one", () => {
    stepTalk(set, [], room);
    expect(TALK_FEED.line).toBeNull();
    expect(TALK_FEED.target).toBe(-1);
    stepTalk(set, [keeper()], room);
    expect(TALK_FEED.line).toBe(TALK);
    expect(TALK_FEED.target).toBe(3);
  });
  it("offers none when the player is not inside on foot", () => {
    TALK_FEED.me.inRoom = 0;
    stepTalk(set, [keeper()], room);
    expect(TALK_FEED.line).toBeNull();
    TALK_FEED.me.inRoom = room.id;
    setFeedPlayer({ x: 0, y: 0, z: 0, vx: 0, vz: 0, onFoot: false });
    stepTalk(set, [keeper()], room);
    expect(TALK_FEED.line).toBeNull();
    stepTalk(set, [keeper()], undefined);
    expect(TALK_FEED.line).toBeNull();
  });
  it("a request makes the target say one talk line from the keeper's tables, and clears the request", () => {
    press([keeper()], 3);
    expect(set.said).toHaveLength(1);
    const said = set.said[0]!;
    expect(said.kind).toBe("talk");
    expect(said.key).toBe(3);
    expect([...KEEPER.grocery, ...KEEPER_HOUR.afternoon]).toContain(said.text);
    expect(TALK_FEED.request).toBe(-1);
  });
  it("says nothing for a request after the person was shoved or moved away, or for another key", () => {
    press([keeper()], 3, () => true);
    expect(set.said).toHaveLength(0);
    expect(TALK_FEED.line).toBeNull();
    stepTalk(set, [keeper()], room);
    TALK_FEED.request = 3;
    stepTalk(set, [keeper(3, 5)], room);
    expect(set.said).toHaveLength(0);
    expect(TALK_FEED.request).toBe(-1);
    stepTalk(set, [keeper()], room);
    TALK_FEED.request = 99;
    stepTalk(set, [keeper()], room);
    expect(set.said).toHaveLength(0);
  });
  it("the same person three times in a row is pestered", () => {
    for (let i = 0; i < 2; i++) press([keeper()], 3);
    expect(TALK_FEED.pestered).toBe(-1);
    press([keeper()], 3);
    expect(TALK_FEED.pestered).toBe(3);
    press([keeper(4, 1.4), keeper()], 4);
    expect(TALK_FEED.pestered).toBe(-1);
  });
  it("30 requests never repeat a line before its table is used up", () => {
    const table = new Map<string, string>();
    for (const [id, lines] of Object.entries(TABLES)) for (const l of lines) table.set(l, id);
    const by = new Map<string, string[]>();
    for (let i = 0; i < 30; i++) {
      press([keeper()], 3);
      const text = set.said[0]!.text;
      const id = table.get(text)!;
      by.set(id, [...(by.get(id) ?? []), text]);
    }
    for (const [id, got] of by) {
      const n = (TABLES[id] as readonly string[]).length;
      for (let k = 0; k + n <= got.length; k += n) expect(new Set(got.slice(k, k + n)).size, id).toBe(n);
    }
  });
  it("starts again from the first when the world's seed changes", () => {
    const a = talkMemoryFor(5);
    a.counter = 4;
    expect(talkMemoryFor(5)).toBe(a);
    const b = talkMemoryFor(6);
    expect(b).not.toBe(a);
    expect(b.counter).toBe(0);
    resetTalkFeed();
    expect(talkMemoryFor(6).counter).toBe(0);
  });
  it("leaves the detective's reply for the side", () => {
    let got = 0;
    for (let i = 0; i < 6; i++) {
      press([keeper()], 3);
      if (TALK_FEED.reply !== null) {
        got++;
        expect(TALK_FEED.replyKey).toBe(3);
        TALK_FEED.reply = null;
      }
    }
    expect(got).toBe(3);
  });
});

// ------------------------------------------------------------------------------------------------------------------------------------------ the side

const IN_ROOM: Inside = { place: room.id, phase: INSIDE, ticks: 0, spot: 0 };
const walker = (pos: { x: number; y: number; z: number }, inside: Inside = IN_ROOM): Walker =>
  ({ id: 1, pos, vel: { x: 0, y: 0, z: 0 }, yaw: 0, pitch: 0, grounded: true, lastProcessedInput: 0, ride: newRide(), needs: newNeeds(), inside: { ...inside }, order: { item: -1, ticks: 0 }, key: false }) as Walker;
const stateOf = (me: Walker): WalkState => ({ tick: 10, players: new Map([[me.id, me]]), cars: [], clockShift: 0, rngSeed: 1, nextEntityId: 9 }) as unknown as WalkState;
const WORLD = { forest: { seed } } as never;
const cmd = (down: boolean): InputCommand => ({ seq: 0, moveX: 0, moveZ: 0, yaw: 0, pitch: 0, buttons: down ? INTERACT_BIT : 0 });

function setup(): { side: ReturnType<typeof createTalkSide>; heard: { text: string | null; drunk: boolean | undefined }[]; time: { now: number } } {
  const heard: { text: string | null; drunk: boolean | undefined }[] = [];
  const time = { now: 100 };
  const host = { hud: { setHeard: (text: string | null, drunk?: boolean) => heard.push({ text, drunk }) }, appliedWeather: { rain: 0 } };
  return { side: createTalkSide(host as never, WALK_SIDE, () => time.now), heard, time };
}
const frame = (s: ReturnType<typeof setup>, t: number, me: Walker, down: boolean | null): void => {
  s.time.now = t;
  s.side.afterSync(WORLD, stateOf(me), 1, me, down === null ? null : cmd(down));
};

describe("the session's side", () => {
  it("one press is one request, however long the button is held, and none without a line", () => {
    const s = setup();
    const me = walker(freePlace(room));
    frame(s, 100, me, false);
    frame(s, 100.1, me, true);
    expect(TALK_FEED.request).toBe(-1);
    TALK_FEED.line = TALK;
    TALK_FEED.target = 7;
    frame(s, 100.2, me, false);
    frame(s, 100.3, me, true);
    expect(TALK_FEED.request).toBe(7);
    TALK_FEED.request = -1;
    frame(s, 100.4, me, true);
    frame(s, 100.5, me, true);
    expect(TALK_FEED.request).toBe(-1);
    // A second click inside the second is one exchange.
    frame(s, 100.6, me, false);
    frame(s, 100.7, me, true);
    expect(TALK_FEED.request).toBe(-1);
    frame(s, 101.5, me, false);
    frame(s, 102.2, me, true);
    expect(TALK_FEED.request).toBe(7);
  }, timeLimit(60_000));

  it("writes the view's aim and the player's state into the feed", () => {
    const s = setup();
    const me = walker(freePlace(room));
    me.yaw = 1.2;
    me.pitch = -0.3;
    me.needs.drinks = 5;
    me.needs.drinksAt = -1;
    frame(s, 100, me, false);
    expect(TALK_FEED.aimYaw).toBe(1.2);
    expect(TALK_FEED.aimPitch).toBe(-0.3);
    expect(TALK_FEED.me.drunk).toBe(1);
    expect(TALK_FEED.me.inRoom).toBe(room.id);
    expect(TALK_FEED.me.onFoot).toBe(true);
    const out = walker(me.pos, { place: 0, phase: OUTSIDE, ticks: 0, spot: 0 });
    frame(s, 101, out, false);
    expect(TALK_FEED.me.inRoom).toBe(0);
  }, timeLimit(60_000));

  it("shows the detective's reply 2 s after the person's line for 2.4 s, and not after the player walks off", () => {
    const s = setup();
    const me = walker(freePlace(room));
    frame(s, 100, me, false);
    TALK_FEED.reply = "Thanks.";
    TALK_FEED.replyKey = 7;
    TALK_FEED.replyX = me.pos.x;
    TALK_FEED.replyZ = me.pos.z;
    frame(s, 100.1, me, false);
    expect(TALK_FEED.reply).toBeNull();
    frame(s, 101.8, me, false);
    expect(s.heard.filter((h) => h.text === "Thanks.")).toHaveLength(0);
    frame(s, 102.3, me, false);
    expect(s.heard.at(-1)?.text).toBe("Thanks.");
    frame(s, 104.2, me, false);
    expect(s.heard.at(-1)?.text).toBe("Thanks.");
    const n = s.heard.length;
    frame(s, 105.5, me, false);
    expect(s.heard).toHaveLength(n);
    // Walked off: nothing.
    TALK_FEED.reply = "Later.";
    TALK_FEED.replyKey = 8;
    TALK_FEED.replyX = me.pos.x + 20;
    TALK_FEED.replyZ = me.pos.z;
    frame(s, 110, me, false);
    frame(s, 112.2, me, false);
    expect(s.heard.some((h) => h.text === "Later.")).toBe(false);
  }, timeLimit(60_000));

  it("passes every call through to the inner side unchanged when there is nothing to say", () => {
    const calls: unknown[][] = [];
    const inner = {
      ...WALK_SIDE,
      worldIn: (...a: unknown[]) => void calls.push(["worldIn", ...a]),
      atRest: (...a: unknown[]) => void calls.push(["atRest", ...a]),
      dispose: (...a: unknown[]) => void calls.push(["dispose", ...a]),
      afterSync: (...a: unknown[]) => void calls.push(["afterSync", ...a]),
    } as unknown as typeof WALK_SIDE;
    const heard: unknown[] = [];
    const host = { hud: { setHeard: (...a: unknown[]) => heard.push(a) }, appliedWeather: { rain: 0 } };
    const side = createTalkSide(host as never, inner, () => 100);
    const me = walker(freePlace(room));
    const st = stateOf(me);
    const c = cmd(false);
    side.afterSync(WORLD, st, 1, me, c);
    side.afterSync(WORLD, st, 1, me, null);
    (side.worldIn as (...a: unknown[]) => void)(1, 2, 3);
    (side.atRest as (...a: unknown[]) => void)(4);
    (side.dispose as (...a: unknown[]) => void)();
    expect(calls).toEqual([["afterSync", WORLD, st, 1, me, c], ["afterSync", WORLD, st, 1, me, null], ["worldIn", 1, 2, 3], ["atRest", 4], ["dispose"]]);
    expect(heard).toEqual([]);
    // Every member it does not wrap is the inner side's own.
    for (const k of Object.keys(inner)) if (!["worldIn", "atRest", "dispose", "afterSync", "command"].includes(k)) expect((side as Record<string, unknown>)[k], k).toBe((inner as Record<string, unknown>)[k]);
    // An afterSync with no player or world is passed on too.
    side.afterSync(undefined as never, st, 1, undefined, null);
    expect(calls.at(-1)).toEqual(["afterSync", undefined, st, 1, undefined, null]);
  }, timeLimit(60_000));
});

describe("the click at the room's door", () => {
  const withButton = (down: boolean): InputCommand => cmd(down);
  it("is the talk's, not the door's, while a person within reach is aimed at: the host's press is not sent", () => {
    const s = setup();
    const at = walker({ x: arriveIn(room).x, y: arriveIn(room).y, z: arriveIn(room).z });
    // Nobody aimed at: the press goes on to the host and takes the player out.
    const plain = s.side.command(withButton(true), at, WORLD);
    expect((plain.buttons & INTERACT_BIT) !== 0).toBe(true);
    TALK_FEED.line = TALK;
    TALK_FEED.target = 7;
    const shaped = s.side.command(withButton(true), at, WORLD);
    expect((shaped.buttons & INTERACT_BIT) !== 0, "the host is not sent the press").toBe(false);
    // The press is still the talk's.
    s.time.now = 100;
    s.side.afterSync(WORLD, stateOf(at), 1, at, withButton(false));
    s.time.now = 100.2;
    s.side.afterSync(WORLD, stateOf(at), 1, at, shaped);
    expect(TALK_FEED.request).toBe(7);
  }, timeLimit(60_000));
});

describe("how long a talk caption shows", () => {
  const person = keeper();
  it("is 1.4 s and 0.065 s a letter, at least 3 s and at most 6.5 s", () => {
    expect(talkSeconds("x".repeat(10))).toBeCloseTo(3.0, 6);
    expect(talkSeconds("x".repeat(40))).toBeCloseTo(1.4 + 0.065 * 40, 6);
    expect(talkSeconds("x".repeat(70))).toBeCloseTo(5.95, 6);
    expect(talkSeconds("x".repeat(200))).toBeCloseTo(6.5, 6);
  });
  it("applies to talk and remark lines only: other kinds keep 2.2 s and 0.045 s a letter", () => {
    const s = newReact();
    const text = "y".repeat(60);
    say(s, person, text, "talk");
    expect(s.said[0]!.life).toBeCloseTo(1.4 + 0.065 * 60, 6);
    const t = newReact();
    say(t, person, text, "greeting");
    expect(t.said[0]!.life).toBeCloseTo(2.2 + 0.045 * 60, 6);
  });
  it("shows the detective's reply no sooner than 2 s after the person's line", () => {
    expect(REPLY_AFTER).toBeGreaterThanOrEqual(2);
  });
});

describe("where a talk caption sits", () => {
  const seated: Seen = { ...keeper(), seated: true };
  it("is just over a seated speaker's own head, not at a standing person's height", () => {
    const s = newReact();
    say(s, seated, "Long afternoon.", "talk");
    expect(s.said[0]!.y).toBeCloseTo(seated.y + 1.5 * seated.scale, 6);
    const t = newReact();
    say(t, keeper(), "Long afternoon.", "talk");
    expect(t.said[0]!.y).toBeCloseTo(1.95, 6);
  });
  it("keeps the other kinds where they were, seated or not, and follows a seated head as the frame goes on", () => {
    const s = newReact();
    say(s, seated, "Afternoon.", "greeting");
    expect(s.said[0]!.y).toBeCloseTo(1.95, 6);
    const t = newReact();
    say(t, seated, "Long afternoon.", "talk");
    stepReact(t, [seated], [], null, 0.016, 12, () => false);
    expect(t.said[0]!.y).toBeCloseTo(1.5, 6);
  });
});

describe("who the read-out says spoke", () => {
  const cafe = ((): { seed: number; room: InsideRoom } => {
    for (const sd of GAME_SEEDS) {
      const r = insideRooms(sd).find((x) => x.name === "cafe");
      if (r !== undefined) return { seed: sd, room: r };
    }
    throw new Error("no cafe");
  })().room;
  const inCafe = (): void => {
    resetTalkFeed();
    talkMemoryFor(1);
    set = newReact();
    setFeedClock(15, 0.016);
    setFeedPlayer({ x: 0, y: 0, z: 0, vx: 0, vz: 0, onFoot: true });
    TALK_FEED.me.onFoot = true;
    TALK_FEED.me.inRoom = cafe.id;
    clearSaid();
  };
  const here = (p: Seen): Seen => ({ ...p, place: cafe.building * 64 + cafe.unit });
  it("keeps the keeper at -1 and shows a customer by their key", () => {
    inCafe();
    const barista = here(keeper(3, 1.5));
    stepTalk(set, [barista], cafe);
    TALK_FEED.request = 3;
    stepTalk(set, [barista], cafe);
    const customer = here({ ...keeper(41, 1.5), seated: true });
    set = newReact();
    stepTalk(set, [customer], cafe);
    TALK_FEED.request = 41;
    stepTalk(set, [customer], cafe);
    const rows = installRoomLife().said();
    expect(rows).toHaveLength(2);
    expect(rows[0]!.slot).toBe(-1);
    expect(rows[1]!.slot).toBe(41);
  });
});
