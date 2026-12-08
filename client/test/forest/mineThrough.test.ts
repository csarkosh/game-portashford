/**
 * The dark behind a mine's closure (`game/forest/mineGeometry.ts` `dark`): a painted sheet of near black 3 cm before the backing, black jamb and ceiling liners, the track's ties and rails behind the closure near black, one more set of dark prisms and a
 * heap of rock, all cold, all behind the closure's furthest face (none in front of the bars), in front of the backing, inside the collar, and where the land is under the collar's floor; the closure its own group; the same bytes twice.
 * (A blurred open pane was tried and read pale: see `ARCHITECTURE.md`'s Mines paragraph.)
 */
import "../../src/terrain.js";
import { elevationSampleAt } from "@csarkosh/engine/sim/terrain";
import { describe, expect, it } from "vitest";
import { PANE_F, PANE_TOP, mineGroups, vertexCount, MINE_NEAR_MOST, type MeshArrays } from "../../src/game/forest/mineGeometry.js";
import { BACKING_F, OPEN_H, type MinePlan } from "../../src/sim/forest/mine.js";
import { manyMines } from "./mines.js";

const MINES = manyMines();
const land = (p: MinePlan, s: number, f: number): number => elevationSampleAt(p.seed, p.x - p.fz * s + p.fx * f, p.z + p.fx * s + p.fz * f).h;
type V = { s: number; f: number; y: number; r: number; b: number };
const verts = (a: MeshArrays | null, p: MinePlan): V[] => {
  const out: V[] = [];
  if (a === null) return out;
  for (let i = 0; i < a.positions.length / 3; i++) {
    const dx = (a.positions[i * 3] as number) - p.x;
    const dz = (a.positions[i * 3 + 2] as number) - p.z;
    out.push({ s: -dx * p.fz + dz * p.fx, f: dx * p.fx + dz * p.fz, y: (a.positions[i * 3 + 1] as number) - p.sill, r: a.colors[i * 4] as number, b: a.colors[i * 4 + 2] as number });
  }
  return out;
};
/** The dark things: the body's vertices coloured near black (under 0.05) that stand between the backing and the closure, inside the collar's width. */
const darkThings = (p: MinePlan): V[] => verts(mineGroups(p, 0).body, p).filter((v) => Math.max(v.r, v.b) < 0.05 && Math.abs(v.s) < 0.8 && v.f > BACKING_F + 0.01 && v.f < 1.3 && v.y > -0.2 && v.y < OPEN_H + 0.04);

describe("the dark behind a mine's closure", () => {
  it("has its things (the sheet, the jambs and ceiling, the dark set and heap, the rails run on) behind the closure's furthest face, in front of the backing, inside the collar", () => {
    for (const { plan: p } of MINES) {
      const g = mineGroups(p, 0);
      const closureBack = Math.min(...verts(g.boards, p).map((v) => v.f));
      const things = darkThings(p).filter((v) => v.f < PANE_F + 1e-3);
      expect(things.length, "the dark things").toBeGreaterThan(60);
      for (const v of things) {
        expect(v.f).toBeLessThanOrEqual(closureBack - 0.04);
        expect(v.f).toBeGreaterThan(BACKING_F);
        expect(Math.abs(v.s)).toBeLessThanOrEqual(0.8 + 1e-3);
        expect(v.y).toBeLessThanOrEqual(PANE_TOP + 0.3);
        expect(v.b, "cold, never warm").toBeGreaterThanOrEqual(v.r);
      }
      for (let f = 0; f <= PANE_F + 1e-9; f += 0.25) for (let s = -0.8; s <= 0.8 + 1e-9; s += 0.4) expect(land(p, s, f), `v${p.variant}`).toBeLessThanOrEqual(p.sill - 0.05 + 1e-9);
      expect(vertexCount(g.body) + vertexCount(g.boards)).toBeLessThanOrEqual(MINE_NEAR_MOST);
    }
  }, 280_000);

  it("keeps the closure its own group, and is the same bytes twice", () => {
    for (const { plan: p } of MINES.slice(0, 8)) {
      const a = mineGroups(p, 0);
      const b = mineGroups(p, 0);
      expect(a.boards).not.toBeNull();
      expect(Buffer.from((a.body as MeshArrays).positions.buffer).equals(Buffer.from((b.body as MeshArrays).positions.buffer))).toBe(true);
      expect(mineGroups(p, 1).boards).toBeNull();
    }
  });
});
