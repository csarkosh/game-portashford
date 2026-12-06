/** Which trees carry a tape marker: over the pieces of the first 30 links of seed 20261121. */
import "../../src/terrain.js";
import { COHORT_GIANT, TREE_CELL, treeInCell } from "@csarkosh/engine/sim/vegetation";
import { describe, expect, it } from "vitest";
import { LINK_EAST, LINK_NORTH, linkIn } from "../../src/sim/forest/path.js";
import { routeLink, type PathPiece } from "../../src/game/forest/pathRoute.js";
import { MARKER_GAP_MIN, MARKER_HEIGHT_MIN, MARKER_HEIGHT_SPAN, MARKER_REACH, markersOf } from "../../src/game/forest/markers.js";

const SEED = 20261121;
type Link = { i: number; j: number; kind: number };
const LINKS: Link[] = [];
for (let i = 0; i < 12 && LINKS.length < 30; i++) for (let j = -12; j < 12 && LINKS.length < 30; j++) for (const kind of [LINK_EAST, LINK_NORTH]) if (LINKS.length < 30 && linkIn(SEED, i, j, kind)) LINKS.push({ i, j, kind });

const pieces: PathPiece[] = [];
for (const l of LINKS) for (const p of routeLink(SEED, l.i, l.j, l.kind).pieces) pieces.push(p);

const along = (p: PathPiece): number[] => {
  const s = [0];
  for (let k = 1; k < p.xs.length; k++) s.push((s[k - 1] as number) + Math.hypot((p.xs[k] as number) - (p.xs[k - 1] as number), (p.zs[k] as number) - (p.zs[k - 1] as number)));
  return s;
};

function treeAt(x: number, z: number) {
  for (let cx = Math.floor((x - 0.5) / TREE_CELL); cx <= Math.floor((x + 0.5) / TREE_CELL); cx++) {
    for (let cz = Math.floor((z - 0.5) / TREE_CELL); cz <= Math.floor((z + 0.5) / TREE_CELL); cz++) {
      const t = treeInCell(SEED, cx, cz);
      if (t !== null && Math.hypot(t.x - x, t.z - z) < 1e-6) return t;
    }
  }
  return null;
}

describe("the tape markers' trees", () => {
  it("has pieces and more than 40 markers", () => {
    expect(pieces.length).toBeGreaterThan(20);
    expect(pieces.reduce((n, p) => n + markersOf(SEED, p).length, 0)).toBeGreaterThan(40);
  });

  it("puts each on a real, sizable tree within reach of the path, facing it", () => {
    for (const p of pieces) for (const m of markersOf(SEED, p)) {
      const t = treeAt(m.x, m.z);
      expect(t).not.toBeNull();
      if (t === null) continue;
      expect(t.cohort).toBe(COHORT_GIANT);
      expect(t.species).toBeLessThan(2);
      let near = Infinity;
      let nx = 0;
      let nz = 0;
      for (let k = 0; k < p.xs.length; k++) {
        const d = Math.hypot((p.xs[k] as number) - m.x, (p.zs[k] as number) - m.z);
        if (d < near) {
          near = d;
          nx = ((p.xs[k] as number) - m.x) / d;
          nz = ((p.zs[k] as number) - m.z) / d;
        }
      }
      expect(near).toBeLessThanOrEqual(MARKER_REACH + 1);
      expect(Math.abs(m.nx * m.nx + m.nz * m.nz - 1)).toBeLessThan(1e-9);
      expect(m.nx * nx + m.nz * nz).toBeGreaterThan(0.5);
      expect(m.r).toBeGreaterThanOrEqual(0.05);
      expect(m.r).toBeLessThanOrEqual(1.2);
      expect(m.y).toBeGreaterThanOrEqual(t.groundH + MARKER_HEIGHT_MIN - 1e-9);
      expect(m.y).toBeLessThanOrEqual(t.groundH + MARKER_HEIGHT_MIN + MARKER_HEIGHT_SPAN + 1e-9);
      expect(m.y).toBeGreaterThanOrEqual(t.groundH + 1.4);
      expect(m.y).toBeLessThanOrEqual(t.groundH + 1.9);
    }
  });

  it("keeps markers 20 m or more apart along a piece, and never a tree twice, nor near an end", () => {
    for (const p of pieces) {
      const s = along(p);
      const ms = markersOf(SEED, p);
      const seen = new Set<string>();
      for (let i = 0; i < ms.length; i++) {
        const m = ms[i]!;
        const key = `${m.x},${m.z}`;
        expect(seen.has(key)).toBe(false);
        seen.add(key);
        expect(s[m.station] as number).toBeGreaterThanOrEqual(12 - 1e-9);
        expect(s[m.station] as number).toBeLessThanOrEqual((s[s.length - 1] as number) - 12 + 1e-9);
        if (i > 0) {
          expect((s[m.station] as number) - (s[ms[i - 1]!.station] as number)).toBeGreaterThanOrEqual(20);
          expect((s[m.station] as number) - (s[ms[i - 1]!.station] as number)).toBeGreaterThanOrEqual(MARKER_GAP_MIN - 1e-9);
        }
      }
    }
  });

  it("is the same twice, and none on a piece under 24 m", () => {
    for (const p of pieces.slice(0, 20)) {
      const copy: PathPiece = { xs: p.xs.slice(), zs: p.zs.slice(), hs: p.hs.slice() };
      expect(markersOf(SEED, copy)).toEqual(markersOf(SEED, p));
    }
    const short: PathPiece = { xs: Float64Array.from([0, 3, 6, 9, 12, 15]), zs: new Float64Array(6), hs: new Float64Array(6) };
    expect(markersOf(SEED, short)).toHaveLength(0);
  });
});
