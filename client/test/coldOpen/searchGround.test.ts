import { describe, expect, it } from "vitest";
import { grounds } from "../../src/game/coldOpen/searchGround.js";
import { crossings, type RoutePoint } from "../../src/game/coldOpen/passage.js";

const route: RoutePoint[] = Array.from({ length: 226 }, (_, i) => ({ x: 0, z: i * 4, path: i * 4 }));   // 900 m, straight
const lamps = [{ path: 243 }, { path: 477 }, { path: 693 }];
const anywhere = () => true;

describe("where the monster searches", () => {
  const made = grounds(route, lamps, 7, anywhere);
  it("puts none before the first lantern, then one, two and one", () => {
    expect(made.map(g => g.leg)).toEqual([1, 2, 2, 3]);
    expect(made.map(g => g.index)).toEqual([0, 1, 2, 3]);
  });
  it("makes each 40 to 70 m, clear of every lantern and of each other", () => {
    for (const g of made) {
      expect(g.to - g.from).toBeGreaterThanOrEqual(40);
      expect(g.to - g.from).toBeLessThanOrEqual(70);
      for (const l of lamps) expect(l.path < g.from - 14 || l.path > g.to + 14).toBe(true);
    }
    expect(made[2]!.from).toBeGreaterThan(made[1]!.to);
    expect(made[3]!.to).toBeLessThanOrEqual(900 - 42 - 14);
  });
  it("gives each at least five spots, inside it and near the street", () => {
    for (const g of made) {
      expect(g.spots.length).toBeGreaterThanOrEqual(5);
      for (const s of g.spots) {
        expect(Math.abs(s.x)).toBeLessThanOrEqual(3.5);
        expect(s.z).toBeGreaterThanOrEqual(g.from);
        expect(s.z).toBeLessThanOrEqual(g.to);
      }
    }
  });
  it("keeps only spots a person can stand on, and falls back to the street", () => {
    const onStreet = grounds(route, lamps, 7, x => x === 0);
    for (const g of onStreet) expect(g.spots.every(s => s.x === 0)).toBe(true);
    const nowhere = grounds(route, lamps, 7, () => false);
    for (const g of nowhere) expect(g.spots.length).toBeGreaterThanOrEqual(5);
  });
  it("is the same for the same night and differs between nights", () => {
    expect(grounds(route, lamps, 7, anywhere)).toEqual(made);
    expect(grounds(route, lamps, 8, anywhere)).not.toEqual(made);
  });
  it("deals each ground a manner, a line of the road across it and, for a blocker, its place in the road", () => {
    for (let layout = 0; layout < 40; layout++) {
      for (const g of grounds(route, lamps, layout, anywhere)) {
        expect(["searcher", "statue", "blocker", "pair"]).toContain(g.manner);
        expect(g.line!.length).toBeGreaterThan(10);
        for (const p of g.line!) { expect(p.path).toBeGreaterThanOrEqual(g.from); expect(p.path).toBeLessThanOrEqual(g.to + 1e-9); expect(p.x).toBe(0); expect(p.z).toBe(p.path); }
        if (g.manner === "blocker") {
          expect(g.centre!.x).toBe(0);
          expect(Math.abs(g.centre!.z - (g.from + g.to) / 2)).toBeLessThanOrEqual(1);
          expect(g.spots.some(s => s.x === g.centre!.x && s.z === g.centre!.z)).toBe(true);
        } else expect(g.centre).toBeUndefined();
      }
    }
  });
  it("leaves out of the line the places nobody can stand, and keeps the spots' own rules", () => {
    const side = grounds(route, lamps, 7, (x, z) => !(x === 0 && z > 300 && z < 330));
    for (const g of side) for (const p of g.line!) expect(p.z > 300 && p.z < 330).toBe(false);
  });
  it("keeps the eyes' trials out of the grounds, and holds no patrol", () => {
    const glass = Array.from({ length: 44 }, (_, i) => { const side = i % 2 ? 1 : -1; return { x: 6 * side, y: 3, z: 20 + i * 20, nx: -side, nz: 0, width: 1.6, height: 1.6, open: 0 }; });
    const marks = lamps.map(l => ({ ...route[Math.round(l.path / 4)]! }));
    const inside = (path: number) => made.some(g => path >= g.from - 6 && path <= g.to + 6);
    const all = crossings(route, glass, marks, 20, 7);
    const kept = crossings(route, glass, marks, 20, 7, made);
    expect(all.some(r => inside(r.path))).toBe(true);
    for (const r of kept) {
      expect(r.kind).not.toBe("patrol");
      expect(inside(r.path)).toBe(false);
    }
    // The grounds take their rows first; kinds are dealt to the rows that are left, so only the places match.
    const key = (r: { path: number }) => r.path;
    expect(kept.map(key)).toEqual(all.filter(r => !inside(r.path)).map(key));
  });
});
