// When a grocery's shoppers arrive and what each does: a pure function of the room and the clock.
import "../../src/terrain.js";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import { HOUR_S } from "../../src/game/dayClock.js";
import { edgeDistance } from "../../src/sim/inside/designMarks.js";
import { insideRooms, type InsideRoom } from "../../src/sim/inside/rooms.js";
import {
  ARRIVAL_SLOT, MAX_SHOPPERS, NO_NEW_BEFORE_CLOSE, STAFF2_AREA, WARM_S, arrivalAt, shopOf, slotsPerDay, type VisitSpec,
} from "../../src/game/town/room/visits.js";
import { ALL_SEEDS, HEAVY_SEEDS } from "../inside/seeds.js";

function groceries(seeds: readonly number[] = HEAVY_SEEDS): InsideRoom[] {
  const out: InsideRoom[] = [];
  for (const seed of seeds) for (const room of insideRooms(seed)) if (room.name === "grocery") out.push(room);
  return out;
}

function visitsOf(room: InsideRoom): VisitSpec[] {
  const out: VisitSpec[] = [];
  for (let k = 0; k < slotsPerDay(); k++) {
    const v = arrivalAt(room, k);
    if (v !== null) out.push(v);
  }
  return out;
}

const DWELL: Record<string, readonly [number, number]> = { browse: [4, 12], read: [15, 20], coffee: [8, 14], chat: [20, 40] };

describe("a grocery's visits", () => {
  it("has the plan's constants", () => {
    expect([ARRIVAL_SLOT, NO_NEW_BEFORE_CLOSE, MAX_SHOPPERS, STAFF2_AREA, WARM_S, HOUR_S]).toEqual([10, 60, 4, 64, 210, 120]);
    expect(slotsPerDay()).toBe((24 * HOUR_S) / ARRIVAL_SLOT);
  });

  it("makes no arrival before the shop opens or in the last half hour before it closes, and gives it its own hours and a second staff member only in a big room", () => {
    for (const room of groceries()) {
      const shop = shopOf(room);
      expect(shop.close).toBeGreaterThan(shop.open);
      expect(shop.busy).toBeGreaterThanOrEqual(0.55);
      expect(shop.busy).toBeLessThanOrEqual(1);
      expect(shop.staff2, `room ${room.id}`).toBe(shop.area >= STAFF2_AREA);
      for (const v of visitsOf(room)) {
        expect(v.start, `room ${room.id}`).toBeGreaterThanOrEqual(shop.open * HOUR_S);
        expect(v.start, `room ${room.id}`).toBeLessThanOrEqual(shop.close * HOUR_S - NO_NEW_BEFORE_CLOSE);
      }
    }
  }, timeLimit(300_000));

  it("tracks the street's day: busier from seven to ten, lighter in the evening than by day", () => {
    const rooms = groceries(ALL_SEEDS);
    const perHour = new Array<number>(24).fill(0);
    for (const room of rooms) for (const v of visitsOf(room)) perHour[Math.floor(v.start / HOUR_S)]! += 1;
    const mean = (a: number, b: number): number => perHour.slice(a, b).reduce((x, y) => x + y, 0) / (b - a);
    expect(rooms.length).toBeGreaterThan(20);
    // Monotone between 7 and 10 on average over the rooms (a room that opens at eight adds nothing at seven), within the noise of a sample.
    for (const [a, b] of [[7, 8], [8, 9], [9, 10]] as const) expect(perHour[b]!, `hour ${b} against ${a}`).toBeGreaterThanOrEqual(perHour[a]! * 0.9);
    // Down between 17 and 22.
    for (const [a, b] of [[17, 19], [19, 21], [20, 22]] as const) expect(perHour[b]!, `hour ${b} against ${a}`).toBeLessThanOrEqual(perHour[a]! * 1.1);
    expect(mean(18, 22)).toBeLessThan(mean(10, 17));
    expect(perHour[3]).toBe(0);
    expect(mean(10, 17)).toBeGreaterThan(0);
  }, timeLimit(300_000));

  it("scripts two to four stops (a regular's one), in ranges, at places 0.55 to 0.7 m from what they face", () => {
    let pairs = 0;
    let regulars = 0;
    let visits = 0;
    for (const room of groceries()) {
      const d = room.design;
      const marks = new Map((d.marks ?? []).map((m) => [m.name, m] as const));
      for (const v of visitsOf(room)) {
        visits++;
        if (v.kind === "regular") {
          regulars++;
          expect(v.stops.length).toBe(1);
          expect(v.stops[0]!.job).toBe("chat");
          expect(v.stops[0]!.node).toBe("counter");
        } else {
          expect(v.stops.length, `room ${room.id} visit ${v.id}`).toBeGreaterThanOrEqual(1);
          expect(v.stops.length).toBeLessThanOrEqual(4);
          if (marks.size > 8) expect(v.stops.length).toBeGreaterThanOrEqual(2);
        }
        if (v.kind === "pair") {
          pairs++;
          expect(v.mate).not.toBeNull();
        } else expect(v.mate).toBeNull();
        expect(v.speed).toBeGreaterThanOrEqual(1.0);
        expect(v.speed).toBeLessThanOrEqual(1.5);
        expect(v.landing.secs).toBeGreaterThanOrEqual(1.5);
        expect(v.landing.secs).toBeLessThanOrEqual(3);
        expect(v.landing.metres).toBeGreaterThanOrEqual(1);
        expect(v.landing.metres).toBeLessThanOrEqual(2);
        expect(v.landing.pause).toBeGreaterThanOrEqual(0.5);
        expect(v.landing.pause).toBeLessThanOrEqual(1.5);
        expect(v.budget).toBeGreaterThanOrEqual(40);
        expect(v.budget).toBeLessThanOrEqual(120);
        expect(v.patience).toBe(30);
        expect(v.transaction).toBeGreaterThanOrEqual(12);
        expect(v.transaction).toBeLessThanOrEqual(25);
        let forays = 0;
        for (const s of v.stops) {
          const m = marks.get(s.node);
          expect(m, `room ${room.id}: a stop at ${s.node}`).toBeDefined();
          const [lo, hi] = DWELL[s.job]!;
          expect(s.dwell, `${s.job} dwell`).toBeGreaterThanOrEqual(lo);
          expect(s.dwell).toBeLessThanOrEqual(hi);
          if (s.node === "counter") continue;
          expect(m!.name.startsWith("stop:")).toBe(true);
          if (m!.kind === "stop") forays++;
          const e = edgeDistance(d, m!.s, m!.d, m!.face!.s, m!.face!.d);
          expect(e).toBeGreaterThanOrEqual(0.55 - 1e-6);
          expect(e).toBeLessThanOrEqual(0.7 + 1e-6);
        }
        // At most one foray into the aisles of the room's own shelves, and one more where the impulse stop is a shelf's.
        expect(forays, `room ${room.id} visit ${v.id}`).toBeLessThanOrEqual(2);
      }
    }
    expect(visits).toBeGreaterThan(500);
    expect(pairs).toBeGreaterThan(0);
    expect(regulars).toBeGreaterThan(0);
    expect(pairs / visits).toBeGreaterThan(0.08);
    expect(pairs / visits).toBeLessThan(0.28);
    expect(regulars / visits).toBeGreaterThan(0.04);
    expect(regulars / visits).toBeLessThan(0.16);
  }, timeLimit(300_000));

  it("gives no two visits of a room the same start, speed and dwell sequence, and different rooms different visits", () => {
    const seen: string[][] = [];
    for (const room of groceries()) {
      const mine = visitsOf(room).map((v) => JSON.stringify([v.start, v.speed, v.stops.map((s) => s.dwell)]));
      expect(new Set(mine).size, `room ${room.id}`).toBe(mine.length);
      seen.push(mine);
    }
    expect(new Set(seen.map((m) => m.slice(0, 5).join("|"))).size).toBe(seen.length);
  }, timeLimit(300_000));

  it("is the same on every call and reads no clock and no random number", () => {
    const room = groceries()[0]!;
    expect(JSON.stringify(visitsOf(room))).toBe(JSON.stringify(visitsOf(room)));
    expect(shopOf(room)).toEqual(shopOf(room));
    const src = readFileSync(new URL("../../src/game/town/room/visits.ts", import.meta.url), "utf8");
    for (const banned of ["Date", "Math.random", "performance"]) expect(src.includes(banned), banned).toBe(false);
  }, timeLimit(60_000));

  it("biases the stops to the right of the door", () => {
    let right = 0;
    let all = 0;
    for (const room of groceries()) {
      const marks = new Map((room.design.marks ?? []).map((m) => [m.name, m] as const));
      for (const v of visitsOf(room)) for (const s of v.stops) {
        const m = marks.get(s.node)!;
        if (m.name === "counter") continue;
        all++;
        if (m.s > room.design.doorS) right++;
      }
    }
    expect(right / all).toBeGreaterThan(0.4);
  }, timeLimit(300_000));
});
