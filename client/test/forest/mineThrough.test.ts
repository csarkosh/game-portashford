/**
 * The dark behind a mine's closure, drawn as a shop's open doorway is (`game/forest/mineGeometry.ts` `mineThrough`, `dark`): one open pane (seed + `OPEN_SEED`, clear 1, no dirt, no glow) 5 cm behind the closure and in front
 * of the backing, inside the collar's walls and under its roof, in a layer of its own (`through`); the painted sheet, the rails, one more set and a heap of rock behind it, all inside the collar and on the near side of where
 * the land rises; none of it in front of the bars; the closure still its own group; the same bytes twice; and without the blur the mine is what it was.
 */
import "../../src/terrain.js";
import { elevationSampleAt } from "@csarkosh/engine/sim/terrain";
import { describe, expect, it } from "vitest";
import { OPEN_SEED } from "../../src/game/town/buildingKit.js";
import { PANE_F, PANE_TOP, mineGroups, mineGroupSlices, mineSlices, vertexCount, MINE_NEAR_MOST, type MeshArrays } from "../../src/game/forest/mineGeometry.js";
import { BACKING_F, CLOSURE_F, OPEN_H, POST_R, type MinePlan } from "../../src/sim/forest/mine.js";
import { manyMines } from "./mines.js";

const MINES = manyMines();
const run = (p: MinePlan, blurred: boolean): ReturnType<typeof mineGroups> => {
  const it = mineGroupSlices(p, 0, blurred);
  for (;;) {
    const r = it.next();
    if (r.done === true) return r.value;
  }
};
type V = { s: number; f: number; y: number };
const verts = (a: MeshArrays | null | undefined, p: MinePlan): V[] => {
  const out: V[] = [];
  if (a === null || a === undefined) return out;
  for (let i = 0; i < a.positions.length / 3; i++) {
    const dx = (a.positions[i * 3] as number) - p.x;
    const dz = (a.positions[i * 3 + 2] as number) - p.z;
    out.push({ s: -dx * p.fz + dz * p.fx, f: dx * p.fx + dz * p.fz, y: (a.positions[i * 3 + 1] as number) - p.sill });
  }
  return out;
};
const land = (p: MinePlan, s: number, f: number): number => elevationSampleAt(p.seed, p.x - p.fz * s + p.fx * f, p.z + p.fx * s + p.fz * f).h;
/** The vertices of `a` (with their colours) that `b` does not have: what the blur's dark things added (the track's own split into a dark and a lit stretch gives some, and the lit stretch's cut). */
const added = (a: MeshArrays, b: MeshArrays): { f: number; s: number; y: number; r: number; bl: number }[] => {
  const key = (m: MeshArrays, i: number): string => `${[0, 1, 2].map((k) => (m.positions[i * 3 + k] as number).toFixed(4)).join(",")}|${[0, 2].map((k) => (m.colors[i * 4 + k] as number).toFixed(4)).join(",")}`;
  const have = new Map<string, number>();
  for (let i = 0; i < b.positions.length / 3; i++) have.set(key(b, i), (have.get(key(b, i)) ?? 0) + 1);
  const out: { f: number; s: number; y: number; r: number; bl: number }[] = [];
  for (let i = 0; i < a.positions.length / 3; i++) {
    const k = key(a, i);
    const n = have.get(k) ?? 0;
    if (n > 0) have.set(k, n - 1);
    else out.push({ s: 0, f: 0, y: i, r: a.colors[i * 4] as number, bl: a.colors[i * 4 + 2] as number });
  }
  return out;
};
const bytes = (a: MeshArrays | null | undefined): string => (a === null || a === undefined ? "none" : `${Buffer.from(a.positions.buffer, a.positions.byteOffset, a.positions.byteLength).toString("base64")}${Buffer.from(a.surface.buffer, a.surface.byteOffset, a.surface.byteLength).toString("base64")}`);

describe("the open pane and the dark behind a mine's closure", () => {
  it("is one open pane, tagged as a shop doorway's is: seed + OPEN_SEED, clear 1, no dirt, no glow, no tilt", () => {
    for (const { plan: p } of MINES) {
      const t = run(p, true).through as MeshArrays;
      expect(vertexCount(t)).toBe(4);
      for (let i = 0; i < 4; i++) {
        const q = t.surface.subarray(i * 12, i * 12 + 12);
        expect(q[2] as number, "seed").toBeGreaterThanOrEqual(OPEN_SEED);
        expect(q[2] as number).toBeLessThan(OPEN_SEED + 1);
        expect(q[7], "clear").toBe(1);
        expect(q[1], "dirt").toBe(0);
        expect(q[3], "glow").toBe(0);
        expect(q[10], "tilt").toBe(0);
      }
    }
  }, 280_000);

  it("stands behind the closure and in front of the backing, inside the opening's width and height, and under the land's rise", () => {
    for (const { plan: p } of MINES) {
      const g = run(p, true);
      const closureBack = Math.min(...verts(g.boards, p).map((v) => v.f));
      for (const v of verts(g.through, p)) {
        expect(v.f, "behind the bars").toBeLessThanOrEqual(closureBack - 0.04);
        expect(v.f, "in front of the backing").toBeGreaterThan(BACKING_F);
        expect(Math.abs(v.s), "inside the collar's walls").toBeLessThanOrEqual(0.8 + 1e-3);
        expect(v.y).toBeGreaterThanOrEqual(-1e-3);
        expect(v.y).toBeLessThanOrEqual(PANE_TOP + 1e-3);
        expect(v.y).toBeLessThanOrEqual(OPEN_H + 0.03);
      }
      // Never behind the land: the land from the old face out to the pane is under the collar's floor.
      for (let f = 0; f <= PANE_F + 1e-9; f += 0.25) for (let s = -0.8; s <= 0.8 + 1e-9; s += 0.4) expect(land(p, s, f), `v${p.variant}`).toBeLessThanOrEqual(p.sill - 0.05 + 1e-9);
      expect(CLOSURE_F + POST_R + 0.03 - PANE_F).toBeGreaterThanOrEqual(0.05);
    }
  }, 280_000);

  it("lays the sheet, the rails, the set and the heap behind the pane and in front of the backing, inside the collar, none in front of the bars; the closure is still its own group", () => {
    for (const { plan: p } of MINES) {
      const plain = run(p, false);
      const g = run(p, true);
      expect(g.boards, "the closure is the same group").toEqual(plain.boards);
      const idx = added(g.body as MeshArrays, plain.body as MeshArrays).map((v) => v.y);
      const all = verts(g.body, p);
      // The lit stretch of the rails is the same iron cut at the pane; only the dark things are held to lie behind it.
      const add = idx.filter((i) => (all[i] as V).f < PANE_F - 1e-3).map((i) => all[i] as V);
      expect(add.length).toBeGreaterThan(40);
      for (const v of add) {
        expect(v.f, "behind the pane").toBeLessThanOrEqual(PANE_F);
        expect(v.f, "in front of the backing").toBeGreaterThan(BACKING_F);
        expect(Math.abs(v.s)).toBeLessThanOrEqual(0.8 + 1e-3);
        expect(v.y).toBeGreaterThanOrEqual(-0.2);
        expect(v.y).toBeLessThanOrEqual(OPEN_H + 0.03);
      }
      expect(Math.min(...add.map((v) => v.f))).toBeGreaterThan(BACKING_F);
      // The stream's near level: the added vertices keep it inside the budget.
      expect(vertexCount(g.body) + vertexCount(g.boards)).toBeLessThanOrEqual(MINE_NEAR_MOST);
    }
  }, 280_000);

  it("is dark and cold: every added face near black and never warm", () => {
    for (const { plan: p } of MINES.slice(0, 6)) {
      const plain = run(p, false).body as MeshArrays;
      const g = run(p, true).body as MeshArrays;
      const all = verts(g, p);
      for (const v of added(g, plain)) {
        // The track's lit stretch, cut at the pane, is the same iron in a new length: only what stands behind the pane is held to be dark.
        if ((all[v.y] as V).f > PANE_F - 1e-3) continue;
        expect(Math.max(v.r, v.bl)).toBeLessThan(0.05);
        expect(v.bl).toBeGreaterThanOrEqual(v.r);
      }
    }
  });

  it("is the same bytes twice, and without the blur is exactly the mine it was, with no pane", () => {
    for (const { plan: p } of MINES.slice(0, 8)) {
      expect(bytes(run(p, true).through)).toBe(bytes(run(p, true).through));
      expect(bytes(run(p, true).body)).toBe(bytes(run(p, true).body));
      expect(run(p, false).through).toBeUndefined();
      const s = mineSlices(p, 0).next();
      expect(s.done === true && (s.value as { through?: unknown }).through === undefined).toBe(true);
    }
  });

  it("gives the far level no pane and no hints even where the blur is on", () => {
    const p = (MINES[0] as { plan: MinePlan }).plan;
    const it = mineGroupSlices(p, 1, true);
    const r = it.next();
    expect(r.done === true && (r.value as { through?: unknown }).through === undefined).toBe(true);
  });
});
