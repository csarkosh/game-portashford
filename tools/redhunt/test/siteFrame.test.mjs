import { describe, expect, it } from "vitest";
import { makeWorld } from "../../../client/src/wood/world/place.ts";
import { wallSegments, GATE_HALF } from "../../../client/src/wood/world/walk.ts";
import { edgeLine, siteFrame, sitePoint } from "../../../client/src/game/redhunt/siteFrame.ts";

const SEEDS = [1, 7, 13, 17, 29, 48];
const T = 120000;
const DU = [0, 1, 0, -1];
const DV = [1, 0, -1, 0];

describe("the site frame", () => {
  for (const seed of SEEDS) {
    it("seed " + seed + ": right and ahead are unit and perpendicular, (0, 0) is the origin, and sitePoint is origin + right u + ahead v", () => {
      const w = makeWorld(seed);
      for (const area of w.areas) {
        const f = siteFrame(area);
        expect(Math.hypot(f.right.x, f.right.z)).toBeCloseTo(1, 9);
        expect(Math.hypot(f.ahead.x, f.ahead.z)).toBeCloseTo(1, 9);
        expect(f.right.x * f.ahead.x + f.right.z * f.ahead.z).toBeCloseTo(0, 9);
        expect(f.origin).toEqual(area.origin);
        expect(sitePoint(f, 0, 0)).toEqual(area.origin);
        const p = sitePoint(f, 3, 5);
        expect(p.x).toBeCloseTo(area.origin.x + f.right.x * 3 + f.ahead.x * 5, 12);
        expect(p.z).toBeCloseTo(area.origin.z + f.right.z * 3 + f.ahead.z * 5, 12);
      }
    }, T);

    it("seed " + seed + ": every edge line is the rules' own segment (a wall edge whole, a gateway edge in its two pieces), its normal pointing out of the cell", () => {
      const w = makeWorld(seed);
      const segs = wallSegments(w);
      const near = (p, x, z) => Math.hypot(p.x - x, p.z - z) < 1e-9;
      const has = (a, b) => segs.some((s) => (near(a, s.ax, s.az) && near(b, s.bx, s.bz)) || (near(b, s.ax, s.az) && near(a, s.bx, s.bz)));
      let walls = 0, gates = 0, bad = 0, badOut = 0;
      for (const area of w.areas) {
        const cells = area.layout.cells;
        cells.forEach((c, ci) => {
          for (const side of [0, 1, 2, 3]) {
            const nb = cells.findIndex((o) => o.u === c.u + DU[side] && o.v === c.v + DV[side]);
            const e = edgeLine(area, ci, side);
            expect(Math.hypot(e.b.x - e.a.x, e.b.z - e.a.z)).toBeCloseTo(area.cell, 9);
            const dx = e.b.x - e.a.x, dz = e.b.z - e.a.z;
            if (Math.abs(e.out.x * dx + e.out.z * dz) > 1e-9 || Math.abs(Math.hypot(e.out.x, e.out.z) - 1) > 1e-9) badOut++;
            const centre = { x: area.origin.x + area.right.x * c.u * area.cell + area.ahead.x * (c.v + 0.5) * area.cell, z: area.origin.z + area.right.z * c.u * area.cell + area.ahead.z * (c.v + 0.5) * area.cell };
            if ((((e.a.x + e.b.x) / 2 - centre.x) * e.out.x + ((e.a.z + e.b.z) / 2 - centre.z) * e.out.z) <= 0) badOut++;
            const kind = c.edges[side];
            if (kind === "wall" || (kind === "open" && nb < 0)) {
              walls++;
              if (!has(e.a, e.b)) bad++;
            } else if (kind !== "open") {
              gates++;
              // The rules cut the edge at the gateway: a piece from `a` to the gateway's start and one from its end to `b`.
              const hx = (e.b.x - e.a.x) / 2, hz = (e.b.z - e.a.z) / 2, mx = e.a.x + hx, mz = e.a.z + hz;
              const k = GATE_HALF / area.cell * 2;
              const g0 = { x: mx - hx * k, z: mz - hz * k }, g1 = { x: mx + hx * k, z: mz + hz * k };
              if (!has(e.a, g0) || !has(g1, e.b)) bad++;
            }
          }
        });
      }
      expect(walls).toBeGreaterThan(10);
      expect(gates).toBeGreaterThan(2);
      expect(bad, "edges the rules do not hold as drawn").toBe(0);
      expect(badOut, "normals not unit, not square to the edge, or not pointing out").toBe(0);
    }, T);
  }
});
