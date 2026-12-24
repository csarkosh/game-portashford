import { describe, expect, it } from "vitest";
import { fitted, gapBehind, towerSide } from "../../src/game/coldOpen/trialFit.js";
import { crossingAt, crossings, DECKS, REACH, type Crossing, type RoutePoint, type Trial } from "../../src/game/coldOpen/passage.js";
import type { Ground } from "../../src/game/coldOpen/searchGround.js";

// A street running along +z from (0, 0), the window on the +x side: across is x.
const pane = { x: 10, y: 3, z: 0, nx: -1, nz: 0, width: 1, height: 1, open: 0 };
const row = (kind: Trial, path = 20, leg = 2): Crossing => ({ x: 0, z: path, path, dx: 0, dz: 1, window: { ...pane, z: path }, leg, offset: 0, kind });
const ground = (from: number, to: number, leg = 2): Ground => ({ index: 0, leg, from, to, spots: [] });

describe("where a tower can stand", () => {
  const rightOnly = (_seed: number, x: number) => x > 0;
  const leftOnly = (_seed: number, x: number) => x < 0;
  it("takes the side away from the window when it is clear, and the other when it is not", () => {
    expect(towerSide(1, row("tower"), leftOnly)).toBe(-1);
    expect(towerSide(1, row("tower"), rightOnly)).toBe(1);
    expect(towerSide(1, row("tower"), () => true)).toBe(-1);
  });
  it("needs the strip clear along the band's whole run", () => {
    // Clear but for one stretch, 20 m behind the row, on the far side.
    const hole = (_seed: number, x: number, z: number) => !(x < 0 && Math.abs(z) < 1.5);
    expect(towerSide(1, row("tower"), hole)).toBe(1);
  });
  it("is 0 when neither side is clear, and turns that tower into a search", () => {
    expect(towerSide(1, row("tower"), () => false)).toBe(0);
    const rows = [row("duck", 10), row("tower", 20), row("crowd", 30)];
    const out = fitted(1, rows, () => false);
    expect(out.map(r => r.kind)).toEqual(["duck", "search", "crowd"]);
    expect(out[0]).toBe(rows[0]);
    expect(out[2]).toBe(rows[2]);
    expect(rows[1]!.kind).toBe("tower");
  });
  it("leaves a tower with a clear side as it is", () => {
    const rows = [row("tower")];
    expect(fitted(1, rows, rightOnly)[0]).toBe(rows[0]);
  });
});

describe("how far a band reaches behind its row", () => {
  it("is the reach each kind is drawn with", () => {
    const at = (kind: Trial) => ({ ...row(kind, 0), offset: .4 });
    for (const kind of ["wave", "tower"] as const) {
      let back = 0;
      for (let i = 0; i < 480; i++) { const r = crossingAt(at(kind), i * .025); back = Math.max(back, -(r.slide - r.half)); }
      expect(back).toBeLessThanOrEqual(REACH[kind]! + 1e-9);
      expect(back).toBeGreaterThan(REACH[kind]! - .3);
    }
    expect(REACH.wave).toBeCloseTo(18.6, 9);
    expect(REACH.tower).toBeCloseTo(23.5, 9);
  });
});

describe("a long band needs clear street behind its row", () => {
  const need = (kind: "wave" | "tower") => REACH[kind]! + 8;
  it("measures to the previous row on the leg and to the end of a ground behind it; the leg's start is clear", () => {
    const rows = [row("duck", 20), row("crowd", 50), row("search", 120, 3), row("crowd", 200, 3)];
    expect(gapBehind(rows, [ground(150, 180, 3)])).toEqual([Infinity, 30, Infinity, 20]);
    expect(gapBehind(rows, [ground(20, 40, 2), ground(60, 70, 2)])).toEqual([Infinity, 10, Infinity, 80]);
  });
  it("never lets a row too close behind another hold a wave or a tower", () => {
    for (const kind of ["wave", "tower"] as const) {
      const rows = [row("duck", 20), row(kind, 30), row("crowd", 100)];
      const out = fitted(1, rows, () => true);
      expect(out[1]!.kind).not.toBe(kind);
      expect(gapBehind(out, [])[out.findIndex(r => r.kind === kind)]!).toBeGreaterThanOrEqual(need(kind));
    }
  });
  it("swaps with the nearest passing row that holds a short kind, the earlier one on a tie, and keeps the counts", () => {
    // The wave at 130 is 10 m behind the crowd at 120. Rows at 100 (a tie with 160 is not at play) and 160 are both clear: 160 is 30 m away, 100 is 30 m away.
    const rows = [row("duck", 20), row("search", 100), row("crowd", 120), row("wave", 130), row("duck", 160)];
    const out = fitted(1, rows, () => true);
    expect(out.map(r => r.kind)).toEqual(["duck", "wave", "crowd", "search", "duck"]);
    expect([...out.map(r => r.kind)].sort()).toEqual([...rows.map(r => r.kind)].sort());
    // Rows keep their place: only the kinds trade.
    expect(out.map(r => r.path)).toEqual(rows.map(r => r.path));
  });
  it("does not hand the long kind to a row that fails it too, nor to a different leg", () => {
    const rows = [row("duck", 20), row("crowd", 30), row("wave", 40), row("crowd", 500, 3)];
    const out = fitted(1, rows, () => true);
    // Row 0 (leg start, clear) is the only passing short row on leg 2.
    expect(out.map(r => r.kind)).toEqual(["wave", "crowd", "duck", "crowd"]);
  });
  it("takes the leg's first known short kind when no row passes", () => {
    const rows = [row("crowd", 20), row("wave", 40)];
    expect(fitted(1, rows, () => true, [ground(0, 15)]).map(r => r.kind)).toEqual(["crowd", "search"]);
    const tower = [row("crowd", 20, 3), row("tower", 40, 3)];
    expect(fitted(1, tower, () => true, [ground(0, 15, 3)]).map(r => r.kind)).toEqual(["crowd", DECKS[3]!.known.find(k => k !== "tower")]);
    const first = [row("watch", 20, 0), row("wave", 40, 0)];
    expect(fitted(1, first, () => true).map(r => r.kind)).toEqual(["watch", "duck"]);
  });
  it("counts a ground on the same leg only, and a tower only where a side is clear", () => {
    const rows = [row("crowd", 100), row("tower", 200)];
    expect(fitted(1, rows, () => true, [ground(150, 190, 1)])[1]!.kind).toBe("tower");
    // A swap would hand the tower to a row with no clear side: such a row is passed over for one that has one.
    const sides = (_s: number, _x: number, z: number) => (z >= 47 && z <= 75) || z >= 277;
    const mixed = [row("search", 40), row("crowd", 60), row("tower", 70), row("search", 300)];
    expect(fitted(1, mixed, sides).map(r => r.kind)).toEqual(["search", "crowd", "search", "tower"]);
  });
  it("holds over the checker's layouts", () => {
    const route: RoutePoint[] = Array.from({ length: 226 }, (_, i) => ({ x: 0, z: i * 4, path: i * 4 }));
    const lamps = [243, 477, 693].map(p => ({ x: 0, z: p, path: p }));
    const glass = Array.from({ length: 44 }, (_, i) => { const side = i % 2 ? 1 : -1; return { x: 6 * side, y: 3, z: 20 + i * 20, nx: -side, nz: 0, width: 1.6, height: 1.6, open: 0 }; });
    const grounds = [ground(565, 605, 2), ground(300, 340, 1)];
    const mine = (rs: Crossing[], leg: number, kind: Trial) => rs.filter(r => r.leg === leg && r.kind === kind).length;
    let long = 0;
    for (let layout = 0; layout < 40; layout++) {
      const rows = crossings(route, glass, lamps, 20, layout, grounds);
      const out = fitted(layout, rows, () => true, grounds);
      const gaps = gapBehind(out, grounds);
      out.forEach((r, i) => {
        if (r.kind === "wave" || r.kind === "tower") { long++; expect(gaps[i]!).toBeGreaterThanOrEqual(need(r.kind)); }
      });
      // A swap trades kinds on a leg, so the leg's count of each kind stays unless a row had no partner and took the fallback.
      for (const leg of [0, 1, 2, 3]) for (const kind of ["wave", "tower"] as const) expect(mine(out, leg, kind)).toBeLessThanOrEqual(mine(rows, leg, kind));
    }
    expect(long).toBeGreaterThan(0);
  });
});
