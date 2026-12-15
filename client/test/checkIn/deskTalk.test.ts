import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { timeLimit } from "@csarkosh/engine/testing/timeLimit";
import { againTalk, checkInTalk, clerkPoint, greetingAt, linesAt } from "../../src/game/checkIn/deskTalk.js";
import {
  CLERK_AFTERNOON, CLERK_BACK, CLERK_DRY_DAY, CLERK_DRY_NIGHT, CLERK_EVENING, CLERK_FOG, CLERK_KEY_UPSTAIRS, CLERK_KEY_WALKWAY, CLERK_LATE, CLERK_MORNING, CLERK_RAIN,
  CLERK_STILL_RAIN, CLERK_STILL_UP, DETECTIVE_BUCKETS, DETECTIVE_CAREFUL, DETECTIVE_RESERVATION, DETECTIVE_THANKS,
} from "../../src/game/words.js";
import { fromRoom, insideRooms, type InsideRoom } from "../../src/sim/inside/rooms.js";
import { GAME_SEEDS } from "../inside/seeds.js";

const DAY = { hour: 14, rain: 0, mist: 0 };

describe("the talk at the front desk", () => {
  it("checks in in under ten seconds: greeting, reservation, the key with its tag, the clerk's last word and the detective's answer", () => {
    const talk = checkInTalk(214, true, DAY);
    expect(talk.lines).toEqual([
      { who: "clerk", text: CLERK_AFTERNOON, from: 0, to: 1.6 },
      { who: "detective", text: DETECTIVE_RESERVATION, from: 1.6, to: 3.2 },
      { who: "clerk", text: CLERK_KEY_UPSTAIRS, from: 3.2, to: 5.6 },
      { who: "heard", text: "[Keys clink. The tag says 214.]", from: 4.4, to: 6.6 },
      { who: "clerk", text: CLERK_DRY_DAY, from: 5.8, to: 8.4 },
      { who: "detective", text: DETECTIVE_THANKS, from: 8.4, to: 9.6 },
    ]);
    expect(talk.keysAt).toBe(4.4);
    expect(talk.seconds).toBe(9.6);
    expect(checkInTalk(12, false, DAY).lines[2]?.text).toBe(CLERK_KEY_WALKWAY);
    // The detective's line and the keys' caption share the foot of the view, so they never stand together; nor do two of the clerk's.
    for (const who of ["clerk", "foot"] as const) {
      const ls = talk.lines.filter((l) => (who === "clerk" ? l.who === "clerk" : l.who !== "clerk"));
      for (let k = 1; k < ls.length; k++) expect(ls[k]!.from, `${who} ${k}`).toBeGreaterThanOrEqual(ls[k - 1]!.to);
    }
  });

  it("greets by the hour and ends on the weather, else on the hour", () => {
    expect([5, 11.9, 12, 17.9, 18, 22.9, 23, 4.9].map(greetingAt)).toEqual([CLERK_MORNING, CLERK_MORNING, CLERK_AFTERNOON, CLERK_AFTERNOON, CLERK_EVENING, CLERK_EVENING, CLERK_LATE, CLERK_LATE]);
    const end = (m: { hour: number; rain: number; mist: number }): string[] => checkInTalk(1, true, m).lines.slice(-2).map((l) => l.text);
    expect(end({ hour: 14, rain: 0.8, mist: 0.6 })).toEqual([CLERK_RAIN, DETECTIVE_CAREFUL]);
    expect(end({ hour: 14, rain: 0, mist: 1 })).toEqual([CLERK_FOG, DETECTIVE_CAREFUL]);
    expect(end({ hour: 14, rain: 0, mist: 0.25 })).toEqual([CLERK_DRY_DAY, DETECTIVE_THANKS]);
    expect(end({ hour: 21, rain: 0, mist: 0 })).toEqual([CLERK_DRY_NIGHT, DETECTIVE_THANKS]);
  });

  it("says a short line every time after: of the rain, else of the hour, with no keys", () => {
    expect(againTalk(DAY)).toEqual({ lines: [{ who: "clerk", text: CLERK_BACK, from: 0, to: 1.8 }], keysAt: null, seconds: 1.8 });
    expect(againTalk({ hour: 1, rain: 0, mist: 0 }).lines.map((l) => l.text)).toEqual([CLERK_STILL_UP]);
    const rain = againTalk({ hour: 1, rain: 0.5, mist: 0 });
    expect(rain.lines.map((l) => l.text)).toEqual([CLERK_STILL_RAIN, DETECTIVE_BUCKETS]);
    expect(rain.keysAt).toBeNull();
  });

  it("stands each line from its start until its end", () => {
    const talk = checkInTalk(214, true, DAY);
    expect(linesAt(talk, 0)).toEqual({ clerk: CLERK_AFTERNOON, detective: null, heard: null });
    expect(linesAt(talk, 1.6)).toEqual({ clerk: null, detective: DETECTIVE_RESERVATION, heard: null });
    expect(linesAt(talk, 5)).toEqual({ clerk: CLERK_KEY_UPSTAIRS, detective: null, heard: "[Keys clink. The tag says 214.]" });
    expect(linesAt(talk, 9.6)).toEqual({ clerk: null, detective: null, heard: null });
  });

  it("stands the clerk's captions over the clerk at the desk on the game's seeds", () => {
    for (const seed of GAME_SEEDS) {
      const room = insideRooms(seed)[2] as InsideRoom;
      const z = room.design.desk!;
      const mid = fromRoom(room, room.s0 + (z.s0 + z.s1) / 2, (z.d0 + z.d1) / 2);
      const at = clerkPoint(room);
      expect(Math.hypot(at.x - mid.x, at.z - mid.z), `seed ${seed}: near the desk`).toBeLessThan(2.5);
      expect(Math.abs(at.y - (room.floorY + 1.95)), `seed ${seed}: at the clerk's head`).toBeLessThan(0.1);
    }
    // With nobody at the till, over the reception desk's middle; with no desk drawn either (a motel whose street door is where it would stand), over the zone's.
    const room = insideRooms(GAME_SEEDS[0] as number)[2] as InsideRoom;
    const item = room.design.items.find((i) => i.kind === "reception_desk")!;
    const noClerk = { ...room, design: { ...room.design, people: room.design.people.filter((p) => p.activity !== "till") } };
    const overDesk = fromRoom(room, room.s0 + item.s, item.d);
    expect(clerkPoint(noClerk)).toEqual({ x: overDesk.x, y: room.floorY + (item.y ?? 0) + 1.6, z: overDesk.z });
    const noDesk = { ...noClerk, design: { ...noClerk.design, items: room.design.items.filter((i) => i.kind !== "reception_desk") } };
    const z = room.design.desk!;
    const overZone = fromRoom(room, room.s0 + (z.s0 + z.s1) / 2, (z.d0 + z.d1) / 2);
    expect(clerkPoint(noDesk)).toEqual({ x: overZone.x, y: room.floorY + z.y + 1.6, z: overZone.z });
  }, timeLimit(120_000));
});
