// The second staff member's rounds: blocks of 20 to 60 s over a day, never the same place twice running, back to the till when the line is three.
import { describe, expect, it } from "vitest";
import type { NavNode } from "../../src/game/town/room/roomNav.js";
import { roundsOf, staffMustReturn, staffNext } from "../../src/game/town/room/roomStaff.js";
import { HOUR_S } from "../../src/game/dayClock.js";

const posts: NavNode[] = ["staffpost:1", "staffpost:2", "staffpost:door", "staffpost:till", "staffpost:3"].map((name, id) => ({ name, kind: "stop", x: id, z: 0, fx: 0, fz: 1, id }));
const big = { open: 7, close: 22, busy: 0.8, area: 90, staff2: true };
const small = { ...big, area: 50, staff2: false };
const DAY = 24 * HOUR_S;

describe("the rounds", () => {
  it("makes blocks of 20 to 60 s, a day long, never twice at one place in a row, round the seam too", () => {
    const blocks = roundsOf(big, posts, 123);
    expect(blocks.length).toBeGreaterThan(40);
    let total = 0;
    blocks.forEach((b, i) => {
      expect(b.length).toBeGreaterThanOrEqual(20);
      expect(b.length).toBeLessThanOrEqual(60);
      expect(b.job).toBe("round");
      expect(["shelf", "sweep", "wipe"]).toContain(b.kind);
      expect(b.node).not.toBe((blocks[(i + 1) % blocks.length] as { node: string }).node);
      total += b.length;
    });
    expect(total).toBeGreaterThanOrEqual(DAY);
    expect(new Set(blocks.map((b) => b.kind)).size).toBe(3);
    expect(blocks.find((b) => b.kind === "sweep")?.node).toBe("staffpost:door");
    expect(blocks.find((b) => b.kind === "wipe")?.node).toBe("staffpost:till");
  });

  it("is a pure function of the hash and the time, and a different hash makes a different day", () => {
    expect(roundsOf(big, posts, 5)).toEqual(roundsOf(big, posts, 5));
    expect(roundsOf(big, posts, 5)).not.toEqual(roundsOf(big, posts, 6));
    const b = roundsOf(big, posts, 5);
    const a = staffNext(b, 1234.5);
    expect(staffNext(b, 1234.5)).toEqual(a);
    expect(staffNext(b, 1234.5 + DAY)).toEqual(a);
    expect(a.into).toBeGreaterThanOrEqual(0);
    expect(a.into).toBeLessThan(a.block.length);
    // The block in force at the start of the next one is the next block.
    const next = staffNext(b, 1234.5 + (a.block.length - a.into) + 0.01);
    expect(next.block).not.toBe(a.block);
    expect(next.into).toBeLessThan(0.5);
  });

  it("goes back to the till at a line of three", () => {
    expect(staffMustReturn(3)).toBe(true);
    expect(staffMustReturn(4)).toBe(true);
    expect(staffMustReturn(2)).toBe(false);
    expect(staffMustReturn(0)).toBe(false);
  });

  it("makes no rounds in a room under the second staff member's area", () => {
    expect(roundsOf(small, posts, 123)).toEqual([]);
  });
});
