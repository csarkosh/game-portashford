/**
 * The talk lines' own tables (`i18n/tables/talk/<id>.json`, `i18n/talkTable.ts`): out of the main tables, fetched in the background a few seconds into play
 * and never at import, and until they land a person's line in a language but English is not said. Nothing here is timed.
 */
import "../../src/terrain.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import { readFileSync } from "node:fs";
import { WALK_SIDE } from "../../src/game.js";
import { createTalkSide } from "../../src/game/town/room/talkSide.js";
import { newReact, type ReactSet, type Seen } from "../../src/game/town/peopleReact.js";
import { setFeedClock, setFeedPlayer } from "../../src/game/town/room/roomFeed.js";
import { resetTalkFeed, TALK_FEED } from "../../src/game/town/room/talkFeed.js";
import { stepTalk, talkMemoryFor } from "../../src/game/town/room/talkTarget.js";
import { KEEPER, KEEPER_HOUR } from "../../src/game/town/talkWords.js";
import { catalog } from "../../src/i18n/catalog.js";
import { loadTalkTable, resetTalkTable, RETRY_MS, talkReady } from "../../src/i18n/talkTable.js";
import { setLanguage, tr, type Table } from "../../src/i18n/tr.js";
import type { WalkState, Walker } from "../../src/sim.js";
import { newRide } from "../../src/sim/car/rules.js";
import { INSIDE, type Inside } from "../../src/sim/inside/rooms.js";
import { newNeeds } from "../../src/sim/needs/needs.js";
import { freePlace, grocery } from "../inside/talkPlace.js";

const LANGS = ["de", "es", "fr", "ja", "ko", "ru", "zh-Hans"] as const;
const TABLES_DIR = new URL("../../src/i18n/tables/", import.meta.url);
const read = (file: string): Table => JSON.parse(readFileSync(new URL(file, TABLES_DIR), "utf8")) as Table;
const TALK_KEYS = catalog().filter((e) => e.talk === true).map((e) => e.text);

const { seed, room } = grocery();
const keeper = (key = 3, z = 1.5): Seen => ({ key, x: 0, y: 0, z, yaw: 0, scale: 1, walking: false, seated: false, sheltered: true, fixed: true, partner: -1, venue: "shop", place: -1 });
const LINE = KEEPER.grocery[0] as string;

describe.each(LANGS)("the %s tables", (id) => {
  it("keeps no talk line in the main table, and every talk line in the talk table", () => {
    const main = read(`${id}.json`).words;
    const talk = read(`talk/${id}.json`).words;
    expect(TALK_KEYS.length).toBeGreaterThan(300);
    expect(TALK_KEYS.filter((k) => k in main)).toEqual([]);
    expect(TALK_KEYS.filter((k) => typeof talk[k] !== "string" || talk[k]!.trim() === "")).toEqual([]);
  });
});

describe("the talk table's load", () => {
  let set: ReactSet;
  beforeEach(() => {
    vi.useFakeTimers();
    resetTalkTable();
    resetTalkFeed();
    talkMemoryFor(1);
    set = newReact();
    setFeedClock(12, 0.016);
    setFeedPlayer({ x: 0, y: 0, z: 0, vx: 0, vz: 0, onFoot: true });
    TALK_FEED.seed = seed;
    TALK_FEED.me.onFoot = true;
    TALK_FEED.me.inRoom = room.id;
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    setLanguage("en", null);
    resetTalkFeed();
  });

  const press = (): void => {
    stepTalk(set, [keeper()], room);
    TALK_FEED.request = 3;
    stepTalk(set, [keeper()], room);
  };
  const stubFetch = (answers: (() => Promise<unknown>)[]): ReturnType<typeof vi.fn> => {
    const f = vi.fn(() => (answers.shift() ?? (() => Promise.reject(new Error("offline"))))());
    vi.stubGlobal("fetch", f);
    return f;
  };
  const ok = (table: Table) => (): Promise<unknown> => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(table) });

  it("calls no fetch at import", async () => {
    const f = stubFetch([]);
    vi.resetModules();
    await import("../../src/i18n/tr.js");
    await import("../../src/i18n/talkTable.js");
    await import("../../src/game/town/room/talkSide.js");
    await vi.advanceTimersByTimeAsync(60_000);
    expect(f).not.toHaveBeenCalled();
  });

  it("says nothing in another language before the table lands, and never throws; English needs none", () => {
    setLanguage("de", { words: {} });
    expect(talkReady()).toBe(false);
    expect(() => press()).not.toThrow();
    expect(set.said).toHaveLength(0);
    expect(TALK_FEED.reply).toBeNull();
    expect(TALK_FEED.request).toBe(-1);
    setLanguage("en", null);
    expect(talkReady()).toBe(true);
    press();
    expect(set.said).toHaveLength(1);
  }, timeLimit(60_000));

  it("shows the lines translated once it lands, fetching it once", async () => {
    const de = read("talk/de.json");
    const f = stubFetch([ok(de)]);
    setLanguage("de", { words: {} });
    expect(tr(LINE)).toBe(LINE);
    loadTalkTable();
    loadTalkTable();
    await vi.advanceTimersByTimeAsync(3000);
    expect(f).toHaveBeenCalledTimes(1);
    expect(talkReady()).toBe(true);
    expect(tr(LINE)).toBe(de.words[LINE]);
    press();
    expect(set.said).toHaveLength(1);
    expect([...KEEPER.grocery, ...KEEPER_HOUR.afternoon].map(tr)).toContain(tr(set.said[0]!.text));
  }, timeLimit(60_000));

  it("drops a table that lands after the language changed", async () => {
    stubFetch([ok(read("talk/de.json"))]);
    setLanguage("de", { words: {} });
    loadTalkTable("de");
    setLanguage("es", { words: {} });
    await vi.advanceTimersByTimeAsync(3000);
    expect(talkReady()).toBe(false);
  });

  it("retries a failed fetch once, later, and then gives up quietly", async () => {
    const f = stubFetch([() => Promise.reject(new Error("offline")), () => Promise.reject(new Error("offline"))]);
    const quiet = vi.spyOn(console, "error");
    setLanguage("ja", { words: {} });
    loadTalkTable();
    await vi.advanceTimersByTimeAsync(3000);
    expect(f).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(RETRY_MS + 1000);
    expect(f).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(10 * RETRY_MS);
    expect(f).toHaveBeenCalledTimes(2);
    expect(talkReady()).toBe(false);
    expect(quiet).not.toHaveBeenCalled();
  });

  it("starts the fetch only a few seconds into play on foot, from the session's side", async () => {
    const f = stubFetch([ok(read("talk/de.json"))]);
    setLanguage("de", { words: {} });
    const IN_ROOM: Inside = { place: room.id, phase: INSIDE, ticks: 0, spot: 0 };
    const me = { id: 1, pos: freePlace(room), vel: { x: 0, y: 0, z: 0 }, yaw: 0, pitch: 0, grounded: true, lastProcessedInput: 0, ride: newRide(), needs: newNeeds(), inside: { ...IN_ROOM }, order: { item: -1, ticks: 0 }, key: false } as unknown as Walker;
    const state = { tick: 10, players: new Map([[me.id, me]]), cars: [], clockShift: 0, rngSeed: 1, nextEntityId: 9 } as unknown as WalkState;
    const time = { now: 100 };
    const host = { hud: { setHeard: () => undefined }, appliedWeather: { rain: 0 } };
    const side = createTalkSide(host as never, WALK_SIDE, () => time.now);
    const world = { forest: { seed } } as never;
    for (let t = 100; t < 103; t += 0.1) {
      time.now = t;
      side.afterSync(world, state, 1, me, null);
    }
    await vi.advanceTimersByTimeAsync(5000);
    expect(f).not.toHaveBeenCalled();
    for (let t = 103; t < 108; t += 0.1) {
      time.now = t;
      side.afterSync(world, state, 1, me, null);
    }
    expect(f).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(3000);
    expect(f).toHaveBeenCalledTimes(1);
  }, timeLimit(60_000));
});
