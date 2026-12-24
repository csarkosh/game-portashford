import { describe, expect, it } from "vitest";
import { makeWorld } from "../../../client/src/wood/world/place.ts";
import { cellCentre, GATE_HALF } from "../../../client/src/wood/world/geom.ts";
import { structuresGeometry, wallBoxes } from "../../../client/src/game/redhunt/greyWorld.ts";

const worlds = new Map();
const worldOf = (seed) => {
  if (!worlds.has(seed)) worlds.set(seed, makeWorld(seed));
  return worlds.get(seed);
};
const T = 60000;

describe("grey world", () => {
  it("every gateway is open and its jambs are walled", () => {
    const inside = (boxes, p, y) =>
      boxes.some((b) => {
        const dx = p.x - b.x,
          dz = p.z - b.z;
        return Math.abs(dx * b.ux + dz * b.uz) <= b.hu && Math.abs(dx * b.uz - dz * b.ux) <= b.hv && y >= b.y0 && y <= b.y0 + b.h;
      });
    for (const seed of [1, 7, 17]) {
      const w = worldOf(seed);
      const walls = wallBoxes(w);
      let n = 0;
      const check = (at) => {
        n++;
        for (const f of [0, 0.8, -0.8]) expect(inside(walls, at(f), 1)).toBe(false);
        for (const f of [1.2, -1.2]) expect(inside(walls, at(f), 1)).toBe(true);
      };
      for (const area of w.areas) {
        const cells = area.layout.cells;
        const dirs = [area.ahead, area.right, { x: -area.ahead.x, z: -area.ahead.z }, { x: -area.right.x, z: -area.right.z }];
        const DU = [0, 1, 0, -1],
          DV = [1, 0, -1, 0];
        cells.forEach((c, ci) => {
          for (let s = 0; s < 4; s++) {
            const nb = cells.findIndex((o) => o.u === c.u + DU[s] && o.v === c.v + DV[s]);
            if (nb >= 0 && nb < ci) continue;
            if (!["entrance", "locked", "shortcut"].includes(c.edges[s])) continue;
            const ctr = cellCentre(area, ci),
              h = area.cell / 2,
              t = (s & 1) === 0 ? area.right : area.ahead;
            const mx = ctr.x + dirs[s].x * h,
              mz = ctr.z + dirs[s].z * h;
            check((f) => ({ x: mx + t.x * f * GATE_HALF, z: mz + t.z * f * GATE_HALF }));
          }
        });
      }
      // The church's gateways are `church.ts`'s (pillars, no boxes).
      expect(n).toBeGreaterThanOrEqual(3);
    }
  }, T);

  it("every geometry array is consistent", () => {
    const w = worldOf(1);
    for (const g of [structuresGeometry(w)]) {
      const n = g.positions.length / 3;
      expect(n).toBeGreaterThan(0);
      expect(g.normals.length).toBe(g.positions.length);
      expect(g.colors.length / 4).toBe(n);
      expect(g.uvs.length / 2).toBe(n);
      expect(g.uvs.every((v) => v === 0)).toBe(true);
      expect(g.indices.length % 3).toBe(0);
      for (const i of g.indices) expect(i).toBeLessThan(n);
      for (const arr of [g.positions, g.normals, g.colors, g.indices]) for (const v of arr) expect(Number.isFinite(v)).toBe(true);
    }
  }, T);

  it("the structures hold no gateway (the frames and leaves are `gates.ts`'s) and no box at the tower or on the church ring", () => {
    for (const seed of [1, 7, 17]) {
      const w = worldOf(seed);
      const s = structuresGeometry(w);
      for (let i = 0; i < s.positions.length; i += 3) expect(Math.hypot(s.positions[i] - w.tower.x, s.positions[i + 2] - w.tower.z)).toBeGreaterThan(w.wall + 0.3);
      // Nothing is as tall as a gateway's lintel: the grey boxes left are the mechanisms, at most 1.2 m high.
      let high = 0;
      for (let i = 1; i < s.positions.length; i += 3) high = Math.max(high, s.positions[i]);
      expect(high).toBeLessThan(2);
    }
  }, T);

  it("vertex count stays under 150k for 24 seeds", () => {
    const over = [];
    for (let seed = 1; seed <= 24; seed++) {
      const n = structuresGeometry(worldOf(seed)).positions.length / 3;
      if (!(n < 150000)) over.push(seed + ": " + n);
    }
    expect(over).toEqual([]);
  }, 600000);
});
