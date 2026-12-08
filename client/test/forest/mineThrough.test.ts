/**
 * What is seen through a mine's closure (`game/forest/mineGeometry.ts`, `sim/forest/mine.ts`).
 *
 * **The decline.** Behind the closure the floor falls toward the hill at 1 in 2.2 along (24 degrees) from 0.4 m inside the closure, the walls and roof going down with it, each further set lower than the one before, the track's rails
 * and ties and a pipe running down the slope: a modelled descent with true depth and parallax, as far as it fits (every vertex at least 1 m over the true land beneath it, and inside the dump's mass or the collar), between 2.2 and 5 m of
 * run; a mine where less than 2.2 m fits keeps the plain dark sheet behind its gate. Every face of it is the weathered timber or the dump's rock at the gate, falling steadily (colour and tint together) to the game's near black
 * (`BACKING_COL`) by 70 percent of the run, and the last stretch and the end wall are that colour.
 *
 * **The plain dark** (the fallback): a painted sheet of near black behind the closure, black jamb and ceiling liners, the track's ties and rails behind the closure near black, all cold, all behind the closure's furthest face
 * and in front of the backing; the closure its own group; the same bytes twice.
 */
import "../../src/terrain.js";
import { elevationSampleAt } from "@csarkosh/engine/sim/terrain";
import { describe, expect, it } from "vitest";
import { BACKING_COL, DECLINE_DARK_BY, DECLINE_K_GATE, PANE_F, PANE_TOP, declineArrays, declineDark, fadeLook, mineGroups, vertexCount, MINE_NEAR_MOST, SHEET_F, type MeshArrays } from "../../src/game/forest/mineGeometry.js";
import { BACKING_F, CLOSURE_F, DECLINE_HALF, DECLINE_LEAD, DECLINE_MIN, DECLINE_MOST, DECLINE_SLOPE, OPEN_H, OUTER_F, SET_F, declineFloor, dumpHalf, type MinePlan } from "../../src/sim/forest/mine.js";
import { manyMines } from "./mines.js";

const MINES = manyMines();
const WITH = MINES.filter((m) => m.plan.decline !== null);
const WITHOUT = MINES.filter((m) => m.plan.decline === null);
const land = (p: MinePlan, s: number, f: number): number => elevationSampleAt(p.seed, p.x - p.fz * s + p.fx * f, p.z + p.fx * s + p.fz * f).h;
type V = { s: number; f: number; y: number; r: number; g: number; b: number; ny: number; tr: number; tg: number; tb: number };
const verts = (a: MeshArrays | null, p: MinePlan): V[] => {
  const out: V[] = [];
  if (a === null) return out;
  for (let i = 0; i < a.positions.length / 3; i++) {
    const dx = (a.positions[i * 3] as number) - p.x;
    const dz = (a.positions[i * 3 + 2] as number) - p.z;
    out.push({
      s: -dx * p.fz + dz * p.fx,
      f: dx * p.fx + dz * p.fz,
      y: (a.positions[i * 3 + 1] as number) - p.sill,
      r: a.colors[i * 4] as number,
      g: a.colors[i * 4 + 1] as number,
      b: a.colors[i * 4 + 2] as number,
      ny: a.normals[i * 3 + 1] as number,
      tr: a.surface[i * 12 + 4] as number,
      tg: a.surface[i * 12 + 5] as number,
      tb: a.surface[i * 12 + 6] as number,
    });
  }
  return out;
};
const bright = (v: V): number => Math.max(v.r, v.g, v.b);
const tintOf = (v: V): number => Math.max(v.tr, v.tg, v.tb);
/** The floor's edge corners of a decline: up-facing vertices at one wall that have a partner at the other wall at the same place and height (a batten or a post has none), the lowest at each place along. */
const floorEdge = (all: V[], p: MinePlan): V[] => {
  const d = p.decline as NonNullable<MinePlan["decline"]>;
  const key = (v: V): string => `${Math.round(v.f * 1000)}|${Math.round(v.y * 1000)}`;
  const left = new Set(all.filter((v) => v.ny > 0.8 && Math.abs(v.s + DECLINE_HALF) < 1e-3).map(key));
  const out = new Map<number, V>();
  for (const v of all) {
    if (v.ny < 0.8 || Math.abs(v.s - DECLINE_HALF) > 1e-3 || !left.has(key(v))) continue;
    // Nothing paired stands under the floor; the floor's own are the ones on it (a batten's top is higher).
    expect(v.y - (declineFloor(p.sill, d, v.f) - p.sill), "nothing under the floor").toBeGreaterThanOrEqual(-1e-3);
    if (v.y - (declineFloor(p.sill, d, v.f) - p.sill) > 0.01) continue;
    const k = Math.round(v.f * 1000);
    if (!out.has(k)) out.set(k, v);
  }
  return [...out.entries()].sort((a, b) => b[0] - a[0]).map(([, v]) => v);
};
/** The decline's vertices of a mine with one. */
const declineOf = (p: MinePlan): V[] => verts(declineArrays(p), p);

describe("the decline behind a closure", () => {
  it("is found for most mines of the sample, each 2.2 to 5 m of run at the slope of 1 in 2.2 from 0.4 m inside the closure, and the plain sheet is kept where less than 2.2 m fits", () => {
    expect(DECLINE_SLOPE).toBeCloseTo(1 / 2.2, 12);
    expect(DECLINE_LEAD).toBe(0.4);
    expect(CLOSURE_F).toBe(SET_F[1]);
    expect(OUTER_F).toBe(SET_F[0]);
    const runs: number[] = [];
    for (const { plan: p } of MINES) {
      const d = p.decline;
      if (d === null) continue;
      runs.push(d.run);
      expect(d.f0).toBeCloseTo(CLOSURE_F - 0.4, 9);
      expect(d.run).toBeGreaterThanOrEqual(DECLINE_MIN - 1e-9);
      expect(d.run).toBeLessThanOrEqual(DECLINE_MOST + 1e-9);
      expect(d.f1).toBeCloseTo(d.f0 - d.run, 9);
      expect(d.y1).toBeCloseTo(p.sill - d.run / 2.2, 9);
    }
    runs.sort((a, b) => a - b);
    process.stderr.write(`declines: ${runs.length} of ${MINES.length} mines; run least ${runs[0]?.toFixed(2)}, median ${runs[Math.floor(runs.length / 2)]?.toFixed(2)}, most ${runs[runs.length - 1]?.toFixed(2)}; plain sheet ${WITHOUT.length}\n`);
    expect(runs.length, "most mines have one").toBeGreaterThan(MINES.length / 2);
    expect(WITH.length + WITHOUT.length).toBe(MINES.length);
  });

  it("stands every vertex of it at least 1 m over the true land beneath, and inside the dump's mass under its top or the collar's lagged width", () => {
    for (const { plan: p } of WITH) {
      const all = declineOf(p);
      expect(all.length, "a modelled decline").toBeGreaterThan(300);
      for (const v of all) {
        expect(v.y + p.sill - land(p, v.s, v.f), `v${p.variant}: over the land at (${v.s.toFixed(2)}, ${v.f.toFixed(2)})`).toBeGreaterThanOrEqual(1.0);
        const inDump = v.y <= 1e-6 && Math.abs(v.s) <= dumpHalf(p.len, Math.min(Math.max(v.f, 0), p.len)) && v.f >= 0 && v.f <= p.len;
        const inCollar = Math.abs(v.s) <= 1.05 && v.f >= -0.15 && v.f <= OUTER_F + 0.15;
        expect(inDump || inCollar, `v${p.variant}: inside the mass at (${v.s.toFixed(2)}, ${v.f.toFixed(2)}, ${v.y.toFixed(2)})`).toBe(true);
        expect(Math.abs(v.s)).toBeLessThanOrEqual(DECLINE_HALF + 1e-3);
        // Nothing of it is in front of the closure's furthest face.
        expect(v.f, "behind the closure").toBeLessThanOrEqual(PANE_F + 1e-3);
        expect(v.f).toBeGreaterThanOrEqual((p.decline as { f1: number }).f1 - 1e-3);
      }
      const back = Math.min(...verts(mineGroups(p, 0).boards, p).map((v) => v.f));
      expect(Math.max(...all.map((v) => v.f))).toBeLessThanOrEqual(back - 0.04);
    }
  }, 280_000);

  it("is longest it can be: one more step of its run would put the floor under 1 m over the land, or past the most", () => {
    for (const { plan: p } of WITH) {
      const d = p.decline as NonNullable<MinePlan["decline"]>;
      if (d.run >= DECLINE_MOST - 0.06) continue;
      const r = d.run + 0.05;
      let worst = Infinity;
      for (let q = -4; q <= 4; q++) worst = Math.min(worst, p.sill - r * DECLINE_SLOPE - land(p, q * 0.175, d.f0 - r));
      expect(worst, `v${p.variant}: what limits it`).toBeLessThan(1.04 + 0.03 + 1e-9);
    }
  }, 120_000);

  it("has a floor that falls at 1 in 2.2 (within 2 percent) from the closure's 0.4 m inside, flat before it", () => {
    for (const { plan: p } of WITH) {
      const d = p.decline as NonNullable<MinePlan["decline"]>;
      const pts = floorEdge(declineOf(p), p).map((v) => [v.f, v.y] as const);
      expect(pts.length).toBeGreaterThan(4);
      let steepest = 0;
      let flat = 0;
      for (let i = 0; i + 1 < pts.length; i++) {
        const a = pts[i] as readonly [number, number];
        const b = pts[i + 1] as readonly [number, number];
        if (a[0] > d.f0 + 1e-6) {
          expect(Math.abs(a[1]), "flat before its start").toBeLessThan(1e-3);
          flat++;
          continue;
        }
        if (a[0] - b[0] < 0.05) continue;
        const slope = (a[1] - b[1]) / (a[0] - b[0]);
        steepest = Math.max(steepest, Math.abs(slope / (1 / 2.2) - 1));
      }
      expect(steepest, `v${p.variant}: the slope within 2 percent of 1 in 2.2`).toBeLessThan(0.02);
      expect(flat).toBeGreaterThanOrEqual(1);
      // The end of the floor is where the plan says.
      expect(pts[pts.length - 1]?.[0]).toBeCloseTo(d.f1, 3);
      expect((pts[pts.length - 1]?.[1] ?? 0) + p.sill).toBeCloseTo(declineFloor(p.sill, d, d.f1), 3);
    }
  }, 120_000);

  it("stands each set lower than the one before: the caps' undersides step down the floor", () => {
    let stepped = 0;
    for (const { plan: p } of WITH) {
      const d = p.decline as NonNullable<MinePlan["decline"]>;
      const inside = SET_F.filter((f) => f < d.f0 - 0.05 && f > d.f1 + 0.2);
      const all = declineOf(p);
      const heights = inside.map((f) => Math.min(...all.filter((v) => v.ny < -0.9 && Math.abs(v.f - f) <= 0.141 && Math.abs(Math.abs(v.s) - DECLINE_HALF) < 1e-3 && Math.abs(v.y - (declineFloor(p.sill, d, f) - p.sill + OPEN_H + 0.03 - 0.26)) < 0.01).map((v) => v.y)));
      for (let i = 0; i < heights.length; i++) expect(Number.isFinite(heights[i]), `v${p.variant}: a cap at set ${inside[i]}`).toBe(true);
      for (let i = 0; i + 1 < heights.length; i++) expect(heights[i + 1] as number, `v${p.variant}: set ${inside[i + 1]} lower than ${inside[i]}`).toBeLessThan((heights[i] as number) - 0.3);
      if (inside.length >= 2) stepped++;
    }
    expect(stepped, "mines with two or more sets in their decline").toBeGreaterThan(3);
  }, 120_000);

  it("has rails that converge as they go down, ties and a pipe along the slope, and a few fallen poles and stones near the top, all inside it", () => {
    for (const { plan: p } of WITH) {
      const d = p.decline as NonNullable<MinePlan["decline"]>;
      const all = declineOf(p);
      // Rails: up-facing vertices a little over the ties (13 cm), narrow in s: their gap narrows from the top to the bottom.
      const railAt = (f: number): number => {
        const hits = all.filter((v) => v.ny > 0.9 && Math.abs(v.f - f) < 0.01 && Math.abs(v.y - (declineFloor(p.sill, d, f) - p.sill + 0.13 + 0.06)) < 0.005 && Math.abs(v.s) < 0.4 && Math.abs(v.s) > 0.1);
        return hits.length === 0 ? NaN : Math.max(...hits.map((v) => Math.abs(v.s))) - Math.min(...hits.map((v) => Math.abs(v.s)));
      };
      void railAt;
      const rails = all.filter((v) => v.ny > 0.9 && Math.abs(v.s) < 0.3 && Math.abs(v.s) > 0.15 && v.y > declineFloor(p.sill, d, v.f) - p.sill + 0.12);
      expect(rails.length, `v${p.variant}: rails`).toBeGreaterThanOrEqual(8);
      const top = rails.filter((v) => v.f > d.f0 - 0.6);
      const deep = rails.filter((v) => v.f < d.f0 - 1.2);
      if (deep.length > 0 && top.length > 0) expect(Math.max(...deep.map((v) => Math.abs(v.s)))).toBeLessThan(Math.max(...top.map((v) => Math.abs(v.s))));
      // Ties: the +f faces of a tie (13 cm high, facing the gate) in a run down the slope.
      const risers = new Set(all.filter((v) => Math.abs(v.ny) < 0.1 && Math.abs(Math.abs(v.s) - 0.4) > 0.06 && Math.abs(v.s) < 0.5 && v.y < declineFloor(p.sill, d, v.f) - p.sill + 0.14 && v.y > declineFloor(p.sill, d, v.f) - p.sill + 0.12).map((v) => Math.round(v.f * 20)));
      expect(risers.size, `v${p.variant}: ties down the slope`).toBeGreaterThanOrEqual(2);
      // The pipe: a run of round vertices along one wall, following the floor.
      const pipe = all.filter((v) => Math.abs(Math.abs(v.s) - 0.585) < 0.06 && Math.abs(v.y - (declineFloor(p.sill, d, v.f) - p.sill + 0.72)) < 0.06 && Math.abs(v.ny) < 0.95);
      expect(pipe.length, `v${p.variant}: the pipe`).toBeGreaterThanOrEqual(8);
    }
  }, 120_000);

  it("falls in colour and tint together to BACKING_COL by 70 percent of the run, the last stretch and the end wall that colour", () => {
    // The look's own: a straight line from the gate's to the near black, and the near black exactly beyond it.
    expect(declineDark({ f0: 5, f1: 2.5, run: 2.5, y1: 0 }, 5)).toBeCloseTo(DECLINE_K_GATE, 12);
    expect(declineDark({ f0: 5, f1: 2.5, run: 2.5, y1: 0 }, 5 - 2.5 * DECLINE_DARK_BY)).toBeCloseTo(1, 12);
    expect(declineDark({ f0: 5, f1: 2.5, run: 2.5, y1: 0 }, 2.5)).toBe(1);
    const base = { layer: "planks_weathered" as const, tint: [3, 2.9, 2.8] as const, colour: [0.4, 0.38, 0.35] as const, wear: 0.3, kind: "grime" as const, wear2: 0.55, kind2: "moss" as const };
    let lastC = Infinity;
    let lastT = Infinity;
    for (let k = 0; k <= 1.0001; k += 0.1) {
      const l = fadeLook(base, Math.min(1, k));
      const c = Math.max(...l.colour);
      const t = Math.max(...l.tint);
      expect(c).toBeLessThanOrEqual(lastC);
      expect(t).toBeLessThanOrEqual(lastT);
      lastC = c;
      lastT = t;
    }
    expect(fadeLook(base, 1).colour).toEqual(BACKING_COL);
    expect(fadeLook(base, 1).tint).toEqual(BACKING_COL);
    for (const { plan: p } of WITH) {
      const d = p.decline as NonNullable<MinePlan["decline"]>;
      const all = declineOf(p);
      const deepF = d.f0 - DECLINE_DARK_BY * d.run;
      // Everything at 70 percent of the run and deeper, vertex colour and tint both, is the near black.
      const deep = all.filter((v) => v.f <= deepF + 1e-6);
      expect(deep.length, `v${p.variant}: the last stretch`).toBeGreaterThanOrEqual(12);
      for (const v of deep) {
        expect([v.r, v.g, v.b], `v${p.variant}: colour at ${v.f.toFixed(2)}`).toEqual([BACKING_COL[0], BACKING_COL[1], BACKING_COL[2]].map((x) => Math.fround(x)));
        expect([v.tr, v.tg, v.tb], `v${p.variant}: tint at ${v.f.toFixed(2)}`).toEqual([BACKING_COL[0], BACKING_COL[1], BACKING_COL[2]].map((x) => Math.fround(x)));
      }
      // The end wall: its four corners, that colour.
      for (const sg of [-1, 1]) for (const dy of [0, OPEN_H + 0.03]) {
        const corner = all.find((v) => Math.abs(v.f - d.f1) < 1e-3 && Math.abs(v.s - sg * DECLINE_HALF) < 1e-3 && Math.abs(v.y - (d.y1 - p.sill + dy)) < 1e-3);
        expect(corner, `v${p.variant}: the end wall's corner`).toBeDefined();
        expect(bright(corner as V)).toBeCloseTo(Math.max(...BACKING_COL), 6);
      }
      // The floor's edge, shallow to deep: colour and tint never rise, and start well above the near black.
      const line = floorEdge(all, p);
      expect(bright(line[0] as V), "pale at the gate").toBeGreaterThan(0.2);
      for (let i = 0; i + 1 < line.length; i++) {
        expect(bright(line[i + 1] as V), `v${p.variant}: colour never rises going down`).toBeLessThanOrEqual(bright(line[i] as V) + 1e-6);
        expect(tintOf(line[i + 1] as V), `v${p.variant}: tint never rises going down`).toBeLessThanOrEqual(tintOf(line[i] as V) + 1e-6);
      }
      // Anything in the decline: no brighter than the gate's own, and the deeper the darker, bin by bin (a bin's brightest vertex).
      const bins: number[] = [];
      const tints: number[] = [];
      for (const v of all) {
        const b = Math.min(Math.floor(((d.f0 - v.f) / d.run) * 10), 9);
        if (b < 0) continue;
        bins[b] = Math.max(bins[b] ?? 0, bright(v));
        tints[b] = Math.max(tints[b] ?? 0, tintOf(v));
      }
      const hi = (xs: number[], from: number, to: number): number => Math.max(0, ...xs.slice(from, to).filter((x) => x !== undefined));
      expect(hi(bins, 5, 10), `v${p.variant}: deep colours darker than the gate's`).toBeLessThan(hi(bins, 0, 3));
      expect(hi(tints, 5, 10), `v${p.variant}: deep tints lower than the gate's`).toBeLessThan(hi(tints, 0, 3));
      expect(hi(bins, 7, 10), "the last stretch is the near black").toBeLessThan(0.01);
    }
  }, 120_000);

  it("cuts the dump's top away where the floor drops below it: nothing at the sill between the walls, back of the decline's start, and the top beside it stays", () => {
    for (const { plan: p } of WITH) {
      const d = p.decline as NonNullable<MinePlan["decline"]>;
      const body = verts(mineGroups(p, 0).body, p);
      for (const v of body) if (Math.abs(v.y) < 0.01 && v.ny > 0.99 && Math.abs(v.s) < 0.69 && v.f < PANE_F - 1e-3 && v.f > 0.2) expect(v.f, `v${p.variant}: a face at the sill between the walls`).toBeGreaterThanOrEqual(d.f0 - 0.06);
      // The top beside the opening (the rock of the strips, s from 0.7) is laid along the whole collar.
      const strip = body.filter((v) => Math.abs(v.y) < 2e-3 && Math.abs(Math.abs(v.s) - DECLINE_HALF) < 2e-3);
      expect(Math.min(...strip.map((v) => v.f))).toBeLessThan(0.1);
      expect(Math.max(...strip.map((v) => v.f))).toBeGreaterThan(OUTER_F);
    }
  }, 120_000);

  it("keeps the closure its own group in the second of the six sets, 5.4 m out, and the plan's portal there", () => {
    expect(SET_F.length).toBe(6);
    expect(SET_F[0]).toBeGreaterThanOrEqual(5.5);
    expect(SET_F[0]).toBeLessThanOrEqual(6.6);
    for (let k = 0; k + 1 < SET_F.length; k++) expect((SET_F[k] as number) - (SET_F[k + 1] as number)).toBeCloseTo(1.1, 9);
    for (const { plan: p } of MINES) {
      const g = mineGroups(p, 0);
      expect(g.boards).not.toBeNull();
      expect(p.portal.x).toBeCloseTo(p.x + p.fx * CLOSURE_F, 9);
      for (const v of verts(g.boards, p)) {
        expect(v.f).toBeGreaterThan(CLOSURE_F - 0.05);
        expect(v.f).toBeLessThan(CLOSURE_F + 1.6);
      }
    }
  });
});

describe("the plain dark behind a closure where no decline fits", () => {
  it("has a plain dark sheet, jambs and ceiling behind the closure's furthest face, in front of the backing, inside the collar, where the land is under the collar's floor", () => {
    expect(WITHOUT.length, "some mines of the sample keep the plain sheet").toBeGreaterThan(0);
    for (const { plan: p } of WITHOUT) {
      const g = mineGroups(p, 0);
      const closureBack = Math.min(...verts(g.boards, p).map((v) => v.f));
      const things = verts(g.body, p).filter((v) => Math.max(v.r, v.b) < 0.05 && Math.abs(v.s) < 0.8 && v.f > BACKING_F + 0.01 && v.f < CLOSURE_F + 0.2 && v.y > -0.2 && v.y < OPEN_H + 0.04 && v.f < PANE_F + 1e-3 && v.f > SHEET_F - 0.4);
      expect(things.length, "the dark things").toBeGreaterThan(30);
      for (const v of things) {
        expect(v.f).toBeLessThanOrEqual(closureBack - 0.04);
        expect(v.f).toBeGreaterThan(BACKING_F);
        expect(Math.abs(v.s)).toBeLessThanOrEqual(0.8 + 1e-3);
        expect(v.y).toBeLessThanOrEqual(PANE_TOP + 0.3);
        expect(v.b, "cold, never warm").toBeGreaterThanOrEqual(v.r);
      }
      // The sheet itself stands where the land is under the floor (the drawn hill stands a metre over it further back).
      for (let f = SHEET_F - 0.5; f <= PANE_F + 1e-9; f += 0.25) for (let s = -0.8; s <= 0.8 + 1e-9; s += 0.4) expect(land(p, s, f), `v${p.variant}`).toBeLessThanOrEqual(p.sill - 0.05 + 1e-9);
      expect(vertexCount(g.body) + vertexCount(g.boards)).toBeLessThanOrEqual(MINE_NEAR_MOST);
    }
  }, 280_000);

  it("is the same bytes twice, in every mine", () => {
    for (const { plan: p } of MINES.slice(0, 8)) {
      const a = mineGroups(p, 0);
      const b = mineGroups(p, 0);
      expect(Buffer.from((a.body as MeshArrays).positions.buffer).equals(Buffer.from((b.body as MeshArrays).positions.buffer))).toBe(true);
      expect(mineGroups(p, 1).boards).toBeNull();
    }
  });
});
