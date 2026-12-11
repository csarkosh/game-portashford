import { describe, expect, it } from "vitest";
import { CAVED, CHAMBER, DRIFT, HAULAGE, MAZE_COLS, MAZE_ROWS, MOUTH_COL, ROCK, dropMazes, fallbackMaze, isOpen, mineMaze, type MineMaze } from "../../src/sim/forest/mineMaze";

const SEED = 7;
const HASHES: number[] = [];
for (let h = 1; h <= 200; h++) HASHES.push(h);
// Large hashes: full 32-bit values from an integer mixer, as the real mine plans give, over three seeds.
const mix = (n: number): number => {
  let x = Math.imul(n, 0x9e3779b1) | 0;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  return (x ^ (x >>> 16)) >>> 0;
};
const LARGE: { seed: number; hash: number }[] = [{ seed: 7, hash: 1051857378 }];
for (let n = 1; n <= 1000; n++) for (const seed of [7, 99, 20261121]) LARGE.push({ seed, hash: mix(n + seed) });
const small = HASHES.map((h) => mineMaze(SEED, h));
const large = LARGE.map((x) => mineMaze(x.seed, x.hash));
const mazes: MineMaze[] = [...small, ...large];
const idx = (c: number, r: number): number => r * MAZE_COLS + c;
const NB = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

describe("mineMaze", () => {
  it("same seed and hash, same maze", () => {
    for (const h of [1, 2, 3, 50, 200]) {
      const a = mineMaze(SEED, h);
      const copy = { ...a, kind: a.kind.slice(), depth: a.depth.slice() };
      dropMazes();
      const b = mineMaze(SEED, h);
      expect(b).toEqual(copy);
    }
  });

  it("every open cell is reached from the mouth", () => {
    for (const m of mazes) {
      expect(m.depth[idx(MOUTH_COL, 0)]).toBe(0);
      for (let r = 0; r < MAZE_ROWS; r++) {
        for (let c = 0; c < MAZE_COLS; c++) {
          const d = m.depth[idx(c, r)]!;
          if (!isOpen(m, c, r)) {
            expect(d).toBe(-1);
            continue;
          }
          expect(d).toBeGreaterThanOrEqual(0);
          if (r === 0 && c === MOUTH_COL) continue;
          expect(NB.some(([dc, dr]) => isOpen(m, c + dc!, r + dr!) && m.depth[idx(c + dc!, r + dr!)] === d - 1)).toBe(true);
        }
      }
    }
  });

  it("is 150 to 300 m,", () => {
    for (const m of mazes) {
      expect(m.open).toBeGreaterThanOrEqual(75);
      expect(m.open).toBeLessThanOrEqual(150);
    }
  });

  it("3 to 5 chambers, the deepest one named", () => {
    for (const m of mazes) {
      expect(m.chambers.length).toBeGreaterThanOrEqual(3);
      expect(m.chambers.length).toBeLessThanOrEqual(5);
      let best = m.chambers[0]!;
      for (const ch of m.chambers) if (ch.depth > best.depth) best = ch;
      expect(best.depth).toBeGreaterThanOrEqual(25);
      const { c, r } = m.deepest;
      expect(c >= best.c0 && c <= best.c1 && r >= best.r0 && r <= best.r1).toBe(true);
      for (const ch of m.chambers) {
        const w = ch.c1 - ch.c0 + 1;
        const h = ch.r1 - ch.r0 + 1;
        expect(Math.min(w, h)).toBeGreaterThanOrEqual(2);
        expect(Math.min(w, h)).toBeLessThanOrEqual(3);
        expect(Math.max(w, h)).toBeLessThanOrEqual(4);
        for (let rr = ch.r0; rr <= ch.r1; rr++) for (let cc = ch.c0; cc <= ch.c1; cc++) expect(m.kind[idx(cc, rr)]).toBe(CHAMBER);
      }
    }
  });

  it("the haulage starts at the mouth and is connected", () => {
    for (const m of mazes) {
      expect(m.haulage[0]).toBe(MOUTH_COL);
      for (let i = 0; i < m.haulage.length; i++) {
        const k = m.kind[m.haulage[i]!]!;
        expect(k === HAULAGE || k === CHAMBER).toBe(true);
        if (i === 0) continue;
        const a = m.haulage[i - 1]!;
        const b = m.haulage[i]!;
        const dist = Math.abs((a % MAZE_COLS) - (b % MAZE_COLS)) + Math.abs(Math.floor(a / MAZE_COLS) - Math.floor(b / MAZE_COLS));
        expect(dist).toBe(1);
      }
    }
  });

  it("stays two cells inside the edge but at the mouth, and holds no open block outside chambers", () => {
    for (const m of mazes) {
      for (let r = 0; r < MAZE_ROWS; r++) {
        for (let c = 0; c < MAZE_COLS; c++) {
          if (m.kind[idx(c, r)] === ROCK) continue;
          if (!(c === MOUTH_COL && r < 2)) {
            expect(c >= 2 && r >= 2 && c < MAZE_COLS - 2 && r < MAZE_ROWS - 2).toBe(true);
          }
        }
      }
      for (let r = 0; r + 1 < MAZE_ROWS; r++) {
        for (let c = 0; c + 1 < MAZE_COLS; c++) {
          const ks = [m.kind[idx(c, r)]!, m.kind[idx(c + 1, r)]!, m.kind[idx(c, r + 1)]!, m.kind[idx(c + 1, r + 1)]!];
          if (ks.every((k) => k === DRIFT || k === HAULAGE || k === CHAMBER)) {
            expect(ks.some((k) => k === CHAMBER)).toBe(true);
            // An open block is inside a chamber: every one of its cells is one.
            expect(ks.every((k) => k === CHAMBER)).toBe(true);
          }
        }
      }
    }
  });

  it("the fallback is not a bare mouth and passes the rules itself", () => {
    const f = fallbackMaze();
    expect(f.open).toBeGreaterThanOrEqual(75);
    expect(f.open).toBeLessThanOrEqual(150);
    expect(f.chambers.length).toBe(3);
    expect(f.attempt).toBe(99);
    expect(f.haulage[0]).toBe(MOUTH_COL);
    expect(Math.max(...f.chambers.map((c) => c.depth))).toBeGreaterThanOrEqual(25);
    let caved = 0;
    for (const k of f.kind) if (k === CAVED) caved++;
    expect(caved).toBeGreaterThanOrEqual(1);
    expect(caved).toBeLessThanOrEqual(2);
  });

  it("the hand-laid fallback is under 0.5 percent of large-hash mazes", () => {
    const n = large.filter((m) => m.attempt === 99).length;
    expect(n / large.length).toBeLessThan(0.005);
    expect(mineMaze(7, 1051857378).attempt).not.toBe(99);
  });

  it("mazes differ", () => {
    const keys = new Set(mazes.map((m) => Array.from(m.kind).join("")));
    expect(new Set(small.map((m) => Array.from(m.kind).join(""))).size).toBeGreaterThanOrEqual(190);
    expect(new Set(mazes.map((m) => m.drifts)).size).toBeGreaterThanOrEqual(3);
    expect(new Set(mazes.map((m) => m.legs)).size).toBeGreaterThanOrEqual(3);
  });

  it("one or two caved ends, each with exactly one open neighbour", () => {
    for (const m of mazes) {
      let n = 0;
      for (let r = 0; r < MAZE_ROWS; r++) {
        for (let c = 0; c < MAZE_COLS; c++) {
          if (m.kind[idx(c, r)] !== CAVED) continue;
          n++;
          expect(m.depth[idx(c, r)]).toBe(-1);
          expect(NB.filter(([dc, dr]) => isOpen(m, c + dc!, r + dr!)).length).toBe(1);
        }
      }
      expect(n === 1 || n === 2).toBe(true);
    }
  });
});
