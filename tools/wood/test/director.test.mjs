import { expect, it } from "vitest";
import { drawGap, drawLength, drawFalse, drawEcho, thirdOf, lengthTop } from "../../../client/src/wood/director.ts";

const chain = (seed, repairs, n = 40) => {
  const gaps = []; let last = -1;
  for (let step = 0; step < n; step++) { const g = drawGap(seed, step, repairs, last, false); gaps.push(g); last = g.third; }
  return gaps;
};
it("draws every gap from 20 to 110 seconds and never two running from the same third", () => {
  for (let seed = 1; seed <= 200; seed++) {
    const gaps = chain(seed, 0);
    for (const [i, g] of gaps.entries()) {
      expect(g.seconds).toBeGreaterThanOrEqual(20);
      expect(g.seconds).toBeLessThanOrEqual(110);
      expect(g.third).toBe(thirdOf(g.seconds));
      if (i) expect(g.third).not.toBe(gaps[i - 1].third);
    }
  }
});
it("uses all three thirds and repeats no fixed cycle", () => {
  const seen = new Set(), runs = new Set();
  for (let seed = 1; seed <= 200; seed++) {
    const gaps = chain(seed, 0, 12);
    for (const g of gaps) seen.add(g.third);
    runs.add(gaps.map((g) => g.third).join(""));
    expect(new Set(gaps.map((g) => Math.round(g.seconds))).size).toBeGreaterThan(8);
  }
  expect([...seen].sort()).toEqual([0, 1, 2]);
  expect(runs.size).toBeGreaterThan(100);
});
it("leans shorter with each repair done", () => {
  const mean = (r) => { let s = 0, n = 0; for (let seed = 1; seed <= 400; seed++) for (const g of chain(seed, r, 10)) { s += g.seconds; n++; } return s / n; };
  const m = [0, 1, 2, 3].map(mean);
  expect(m[0]).toBeGreaterThan(m[1]); expect(m[1]).toBeGreaterThan(m[2]); expect(m[2]).toBeGreaterThan(m[3]);
  expect(m[0] - m[3]).toBeGreaterThan(8);
});
it("draws an echo gap of 12 to 20 seconds when asked", () => {
  for (let seed = 1; seed <= 100; seed++) {
    const g = drawGap(seed, 5, 2, 1, true);
    expect(g.third).toBe(-1);
    expect(g.seconds).toBeGreaterThanOrEqual(12); expect(g.seconds).toBeLessThanOrEqual(20);
  }
});
it("draws hunts of 6 seconds up to the limit for the repairs done", () => {
  for (const r of [0, 1, 2, 3]) {
    let top = 0;
    for (let seed = 1; seed <= 300; seed++) { const s = drawLength(seed, seed % 9, r); expect(s).toBeGreaterThanOrEqual(6); expect(s).toBeLessThanOrEqual(lengthTop[r]); top = Math.max(top, s); }
    expect(top).toBeGreaterThan(lengthTop[r] - 2);
  }
  expect(lengthTop[3]).toBe(40);
});
it("makes about one groan in five false, never the first and never two running", () => {
  let n = 0;
  for (let seed = 1; seed <= 2000; seed++) {
    expect(drawFalse(seed, 3, true, false)).toBe(false);
    expect(drawFalse(seed, 0, false, true)).toBe(false);
    if (drawFalse(seed, 3, false, false)) n++;
  }
  expect(n).toBeGreaterThan(300); expect(n).toBeLessThan(500);
});
it("echoes only after a first repair, a short hunt and no echo before", () => {
  let n = 0;
  for (let seed = 1; seed <= 900; seed++) {
    expect(drawEcho(seed, 4, 0, 8, false)).toBe(false);
    expect(drawEcho(seed, 4, 2, 10.1, false)).toBe(false);
    expect(drawEcho(seed, 4, 2, 8, true)).toBe(false);
    if (drawEcho(seed, 4, 2, 8, false)) n++;
  }
  expect(n).toBeGreaterThan(220); expect(n).toBeLessThan(380);   // about one in three
});
