// The till's line: first come first served, the player in it, the shuffle one place at a time, the cap and the patience.
import { describe, expect, it } from "vitest";
import type { NavNode } from "../../src/game/town/room/roomNav.js";
import { PLAYER, join, leave, lengthOf, newQueue, outcomeOf, placeOf, playerIn, served, step, type Queue } from "../../src/game/town/room/roomQueue.js";

const node = (name: string, id: number): NavNode => ({ name, kind: "queue", x: id * 0.9, z: 0, fx: 1, fz: 0, id });
const make = (n = 6): Queue => newQueue(Array.from({ length: n }, (_, i) => node(`queue${i + 1}`, i + 1)), node("counter", 0));
const run = (q: Queue, secs: number, blocked = false, svc = 15, from = 0): number => {
  let t = from;
  for (let i = 0; i < Math.round(secs * 10); i++) {
    t += 0.1;
    step(q, t, 0.1, blocked, () => svc);
  }
  return t;
};

describe("the till's line", () => {
  it("is first come first served, one at the counter and the rest on the marks in order", () => {
    const q = make();
    expect([join(q, 10, 0, 30), join(q, 11, 1, 30), join(q, 12, 2, 30)]).toEqual([0, 1, 2]);
    expect(placeOf(q, 10)?.node.name).toBe("counter");
    expect(placeOf(q, 11)?.node.name).toBe("queue1");
    expect(placeOf(q, 12)?.index).toBe(2);
    expect(placeOf(q, 99)).toBeNull();
    expect(lengthOf(q)).toBe(3);
    expect(join(q, 11, 3, 30)).toBe(1);
    expect(lengthOf(q)).toBe(3);
  });

  it("serves nobody from an empty line, and the head for the transaction's length", () => {
    const q = make();
    run(q, 5);
    expect(served(q)).toBeNull();
    join(q, 1, 0, 30);
    const t = run(q, 14.8, false, 15);
    expect(served(q)).toBe(1);
    run(q, 0.4, false, 15, t);
    expect(served(q)).toBeNull();
    expect(lengthOf(q)).toBe(0);
    expect(outcomeOf(q, 1)).toBe("paid");
    expect(outcomeOf(q, 1)).toBeNull();
  });

  it("serves a head only when it has reached the counter", () => {
    const q = make();
    join(q, 1, 0, 30);
    step(q, 1, 0.1, false, () => 12, () => false);
    expect(served(q)).toBeNull();
  });

  it("shuffles forward one place at a time, each member after a delay of its own, not all at once", () => {
    const q = make();
    for (let i = 0; i < 4; i++) join(q, 20 + i, i, 30);
    leave(q, 20);
    const seen: number[][] = [];
    let t = 0;
    for (let i = 0; i < 40; i++) {
      t += 0.1;
      step(q, t, 0.1, false, () => 1000);
      seen.push([21, 22, 23].map((w) => placeOf(q, w)?.index ?? -1));
    }
    // Nobody moves in the first tenth of a second; nobody moves two places in one step; the one ahead steps first.
    expect(seen[0]).toEqual([1, 2, 3]);
    for (let i = 1; i < seen.length; i++) for (let k = 0; k < 3; k++) expect((seen[i - 1] as number[])[k]! - (seen[i] as number[])[k]!).toBeLessThanOrEqual(1);
    const first = (k: number): number => seen.findIndex((s) => s[k] !== k + 1);
    expect(first(0)).toBeGreaterThan(0);
    expect(first(1)).toBeGreaterThan(first(0));
    expect(first(2)).toBeGreaterThan(first(1));
    expect(seen[39]).toEqual([0, 1, 2]);
  });

  it("refuses a join to a full line, and never holds more than the marks", () => {
    const q = make(4);
    for (let i = 0; i < 4; i++) expect(join(q, i, 0, 30)).toBe(i);
    expect(join(q, 9, 0, 30)).toBe(-1);
    playerIn(q, 3);
    expect(lengthOf(q)).toBe(4);
  });

  it("puts the player in the line where they stand, and they delay those behind", () => {
    const q = make();
    join(q, 1, 0, 30);
    playerIn(q, 1);
    expect(placeOf(q, PLAYER)?.index).toBe(1);
    expect(join(q, 2, 1, 30)).toBe(2);
    // The first is served and leaves; the player, a place back from the counter, does not move up on their own: the one behind waits, then gives up.
    let t = run(q, 12.5, false, 12);
    expect(placeOf(q, 1)).toBeNull();
    expect(placeOf(q, 2)?.index).toBe(2);
    t = run(q, 31, false, 12, t);
    expect(placeOf(q, 2)).toBeNull();
    expect(outcomeOf(q, 2)).toBe("gaveUp");
    expect(placeOf(q, PLAYER)?.index).toBe(1);
    leave(q, PLAYER);
    expect(lengthOf(q)).toBe(0);
    expect(t).toBeGreaterThan(40);
  });

  it("holds the line while the player stands at the counter, the head gives up after the patience and the next is served only after the player leaves", () => {
    const q = make();
    playerIn(q, "counter");
    expect(placeOf(q, PLAYER)?.node.name).toBe("counter");
    join(q, 5, 0, 30);
    expect(placeOf(q, 5)?.index).toBe(1);
    let t = run(q, 29.5, true);
    expect(placeOf(q, 5)).not.toBeNull();
    expect(served(q)).toBe(PLAYER);
    t = run(q, 1.2, true, 15, t);
    expect(placeOf(q, 5)).toBeNull();
    expect(outcomeOf(q, 5)).toBe("gaveUp");
    join(q, 6, t, 30);
    t = run(q, 20, true, 15, t);
    expect(served(q)).toBe(PLAYER);
    expect(placeOf(q, 6)).not.toBeNull();
    leave(q, PLAYER);
    t = run(q, 2, false, 15, t);
    expect(placeOf(q, 6)?.index).toBe(0);
    expect(served(q)).toBe(6);
  });

  it("sends away whoever the player's place pushes past the last mark, and takes no one behind a player on the last mark", () => {
    const q = make(3);
    join(q, 1, 0, 30);
    join(q, 2, 0, 30);
    playerIn(q, 2);
    expect(placeOf(q, 2)).toBeNull();
    expect(outcomeOf(q, 2)).toBe("gaveUp");
    expect(placeOf(q, PLAYER)?.index).toBe(2);
    const r = make(2);
    playerIn(r, 2);
    expect(join(r, 7, 0, 30)).toBe(-1);
  });
});
