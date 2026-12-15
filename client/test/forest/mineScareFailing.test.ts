/**
 * The mine's lamps failing (`game/forest/mineScare/failing.ts`): each seed draws its own curve; every curve ends in at least 12 frames of the dim dark and stays within 0.03 and 1; no more than three deep drops start in any 60 frames; the curves are not uniform
 * (single-frame blinks and bursts both occur, and the first half is mostly steady near 1); the lamps strike back and end at 1; the reduced-motion failing only ever falls; and `drawFailing` makes nothing (a source test).
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DIM, FAIL_HZ, calmFailing, drawFailing, drawReturn } from "../../src/game/forest/mineScare/failing.js";

const SOURCE = readFileSync(new URL("../../src/game/forest/mineScare/failing.ts", import.meta.url), "utf8");
const strip = (s: string): string => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

function bodyOf(source: string, name: string): string {
  const m = new RegExp(`(?:export )?function ${name}\\(`).exec(source);
  expect(m, `${name} is in the source`).not.toBeNull();
  const open = source.indexOf("{\n", (m as RegExpExecArray).index);
  const close = source.indexOf("\n}\n", open);
  return strip(source.slice(open, close + 2));
}

const BUF = new Float32Array(512);
/** The curve of a seed as a plain array (a copy). */
function curve(seed: number, most: number): number[] {
  const n = drawFailing(seed, most, BUF);
  return Array.from(BUF.subarray(0, n));
}

describe("a failing", () => {
  it("is 60 levels a second and the dark is not black", () => {
    expect(FAIL_HZ).toBe(60);
    expect(DIM).toBeGreaterThan(0);
  });

  it("differs for every seed from 1 to 50", () => {
    const seen = new Set<string>();
    for (let s = 1; s <= 50; s++) seen.add(curve(s, 58).join(","));
    expect(seen.size).toBe(50);
  });

  it("is 55 % to 100 % of the most frames, ends in at least 12 frames at the dark, and stays within the dark and 1", () => {
    for (const most of [29, 45, 58, 60, 120]) {
      let shortest = Infinity;
      let longest = 0;
      for (let s = 1; s <= 200; s++) {
        const v = curve(s, most);
        shortest = Math.min(shortest, v.length);
        longest = Math.max(longest, v.length);
        expect(v.length, `${most} seed ${s}`).toBeLessThanOrEqual(Math.max(most, 16));
        expect(v.length, `${most} seed ${s}`).toBeGreaterThanOrEqual(Math.min(Math.floor(most * 0.55), most));
        for (let i = v.length - 12; i < v.length; i++) expect(v[i], `${most} seed ${s} frame ${i}`).toBeCloseTo(DIM, 6);
        for (const x of v) {
          expect(x).toBeGreaterThanOrEqual(DIM - 1e-6);
          expect(x).toBeLessThanOrEqual(1);
        }
      }
      // The lengths are spread over the range, not one value.
      expect(longest - shortest, `${most}`).toBeGreaterThan(most * 0.2);
    }
  });

  it("starts at most three deep drops (runs under half, entered from half or more) in any 60 frames, over 500 seeds and several lengths", () => {
    for (const most of [45, 58, 60, 120, 240]) {
      for (let s = 1; s <= 500; s++) {
        const v = curve(s, most);
        const starts = new Int32Array(v.length + 1);
        for (let i = 0; i < v.length; i++) starts[i + 1] = (starts[i] as number) + ((v[i] as number) < 0.5 && (i === 0 || (v[i - 1] as number) >= 0.5) ? 1 : 0);
        for (let w = 0; w + 1 <= v.length; w++) {
          const end = Math.min(v.length, w + 60);
          expect((starts[end] as number) - (starts[w] as number), `${most} seed ${s} window ${w}`).toBeLessThanOrEqual(3);
        }
      }
    }
  });

  it("is not uniform: single-frame blinks and bursts both occur, and the first half is mostly steady near 1", () => {
    let singles = 0;
    let bursts = 0;
    let steadyShare = 0;
    let lowest = 1;
    let curves = 0;
    for (let s = 1; s <= 500; s++) {
      const v = curve(s, 58);
      const body = v.length - 14;
      for (let i = 1; i < body - 1; i++) {
        if ((v[i] as number) < 0.75 && (v[i - 1] as number) >= 0.8 && (v[i + 1] as number) >= 0.8) singles++;
        if (i + 5 < body) {
          let dips = 0;
          for (let k = 0; k < 6; k++) if ((v[i + k] as number) < 0.75) dips++;
          if (dips >= 3 && (v[i] as number) < 0.75) bursts++;
        }
      }
      const half = Math.floor(v.length / 2);
      let steady = 0;
      for (let i = 0; i < half; i++) if ((v[i] as number) >= 0.8) steady++;
      const share = steady / half;
      steadyShare += share;
      lowest = Math.min(lowest, share);
      curves++;
    }
    expect(singles).toBeGreaterThan(50);
    expect(bursts).toBeGreaterThan(20);
    expect(steadyShare / curves).toBeGreaterThan(0.6);
    expect(lowest).toBeGreaterThan(0.4);
  });

  it("drops deepen and crowd toward the end: more dipped frames in the second half than in the first", () => {
    let first = 0;
    let second = 0;
    for (let s = 1; s <= 300; s++) {
      const v = curve(s, 120);
      const body = v.length - 14;
      for (let i = 0; i < body; i++) {
        if ((v[i] as number) >= 0.75) continue;
        if (i < body / 2) first += 1;
        else second += 1;
      }
    }
    expect(second).toBeGreaterThan(first * 2);
  });
});

describe("the lamps striking back", () => {
  it("is a few frames of stutter that end at exactly 1, written at the offset given", () => {
    const counts = new Set<number>();
    for (let s = 1; s <= 200; s++) {
      BUF.fill(-1);
      const n = drawReturn(s, BUF, 7);
      counts.add(n);
      expect(n).toBeGreaterThanOrEqual(3);
      expect(n).toBeLessThanOrEqual(5);
      expect(BUF[6]).toBe(-1);
      expect(BUF[7 + n]).toBe(-1);
      expect(BUF[7 + n - 1]).toBe(1);
      for (let i = 7; i < 7 + n - 1; i++) {
        expect(BUF[i] as number).toBeGreaterThanOrEqual(DIM - 1e-6);
        expect(BUF[i] as number).toBeLessThan(1);
      }
    }
    expect(counts.size).toBeGreaterThan(1);
  });
});

describe("the calm failing", () => {
  it("falls smoothly from 1 to the dark in 24 frames and holds it, and never rises", () => {
    for (const most of [29, 45, 58]) {
      const n = calmFailing(most, BUF);
      expect(n).toBeGreaterThanOrEqual(24 + 12);
      expect(BUF[23]).toBeCloseTo(DIM, 6);
      for (let i = 24; i < n; i++) expect(BUF[i]).toBeCloseTo(DIM, 6);
      expect(BUF[0] as number).toBeLessThan(1);
      for (let i = 1; i < n; i++) expect(BUF[i] as number, `${most} frame ${i}`).toBeLessThanOrEqual(BUF[i - 1] as number);
    }
  });
});

describe("the failing, in source", () => {
  it("drawFailing, drawReturn, calmFailing and the helpers make nothing", () => {
    for (const name of ["drawFailing", "drawReturn", "calmFailing", "steadyAt", "dipFrom", "hash2"]) {
      const body = bodyOf(SOURCE, name);
      expect(body.length, name).toBeGreaterThan(60);
      for (const re of [/\bnew\b/, /(=|return|\(|,|:|\?)\s*\[/, /\.map\(/, /\.push\(/, /\bMath\.random\b|\bDate\b/]) expect(body, `${name} ${String(re)}`).not.toMatch(re);
    }
  });
});
