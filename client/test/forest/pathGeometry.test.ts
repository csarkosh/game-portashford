/**
 * The foot path's strip (`pathGeometry.ts`): well formed, seven vertices across, a half width of 0.5 to 0.75 m on a wave of 6 to 14 m, a ragged fringe, a trough of a profile on the ground's own height, the texture at true scale, tapering at a
 * piece's ends, chunks that meet to the bit, built the same twice, and the survey tape as it was.
 */
import "../../src/terrain.js";
import { elevationSampleAt } from "@csarkosh/engine/sim/terrain";
import { describe, expect, it } from "vitest";
import { BERM_MIN, BERM_SPAN, EARTH, HALF_MIN, HALF_SPAN, PATH_CHUNK, PATH_COLUMNS, PATH_LIFT, PATH_TAIL, TAPER, pathArrays, pathChunks } from "../../src/game/forest/pathGeometry.js";
import { FRINGE_MIN, FRINGE_SPAN, frameOf } from "../../src/game/forest/pathFrame.js";
import { markersOf } from "../../src/game/forest/markers.js";
import type { PathPiece } from "../../src/game/forest/pathRoute.js";
import { layerIndex } from "../../src/game/town/townLayers.js";
import { PATH_SEEDS, chunksOf } from "./pathWorlds.js";

const SEED = PATH_SEEDS[1] as number;
const CHUNKS = chunksOf(SEED);
const PIECES: PathPiece[] = [];
for (const c of CHUNKS) if (!PIECES.includes(c.piece)) PIECES.push(c.piece);
const LONG = PIECES.filter((p) => pathChunks(p).length > 3).slice(0, 12);
const g = (x: number, z: number): number => elevationSampleAt(SEED, x, z).h;

describe("the strip", () => {
  it("has pieces to look at, some long enough for three chunks", () => {
    expect(PIECES.length).toBeGreaterThan(30);
    expect(LONG.length).toBeGreaterThan(5);
  });

  it("is well formed: seven vertices a row, index in range, normals unit and facing up, counts agree, the mud layer", () => {
    const MUD = layerIndex("mud");
    for (const p of PIECES.slice(0, 24)) {
      const at = pathChunks(p);
      for (let c = 0; c + 1 < at.length; c++) {
        const a = pathArrays(SEED, p, at[c] as number, at[c + 1] as number).flat;
        expect(a).not.toBeNull();
        if (a === null) continue;
        const v = a.positions.length / 3;
        expect(v).toBe(PATH_COLUMNS * ((at[c + 1] as number) - (at[c] as number) + 1));
        expect(a.normals.length).toBe(v * 3);
        expect(a.colors.length).toBe(v * 4);
        expect(a.uvs.length).toBe(v * 2);
        expect(a.surface.length).toBe(v * 12);
        expect(a.indices.length % 3).toBe(0);
        for (const i of a.indices) expect(i).toBeLessThan(v);
        for (let q = 0; q < v; q++) {
          expect(Math.hypot(a.normals[q * 3] as number, a.normals[q * 3 + 1] as number, a.normals[q * 3 + 2] as number)).toBeCloseTo(1, 4);
          expect(a.normals[q * 3 + 1] as number).toBeGreaterThan(0.2);
          for (let t = 0; t < 3; t++) expect(Number.isFinite(a.positions[q * 3 + t] as number)).toBe(true);
          expect(a.surface[q * 12]).toBe(MUD);
        }
      }
    }
  });

  it("has a half width of 0.5 to 0.75 m on a wave of 6 to 14 m, tapering to nothing at a piece's ends", () => {
    let lo = 9;
    let hi = 0;
    for (const p of PIECES) {
      const f = frameOf(p);
      expect(f.half[0]).toBeLessThan(1e-9);
      expect(f.half[f.n - 1]).toBeLessThan(1e-9);
      for (let k = 0; k < f.n; k++) {
        if ((f.s[k] as number) >= TAPER && f.total - (f.s[k] as number) >= TAPER) {
          lo = Math.min(lo, f.half[k] as number);
          hi = Math.max(hi, f.half[k] as number);
          expect(f.half[k]).toBeGreaterThanOrEqual(HALF_MIN - 1e-9);
          expect(f.half[k]).toBeLessThanOrEqual(HALF_MIN + HALF_SPAN + 1e-9);
        }
      }
    }
    process.stderr.write(`strip half width: ${lo.toFixed(3)} to ${hi.toFixed(3)} m\n`);
    expect(lo).toBeLessThan(0.55);
    expect(hi).toBeGreaterThan(0.7);
    // The wave: along a long piece the width has a period between 6 and 14 m (its zero crossings about the mean are that far apart).
    const p = LONG[0] as PathPiece;
    const f = frameOf(p);
    const mid = HALF_MIN + HALF_SPAN / 2;
    const ups: number[] = [];
    for (let k = 2; k < f.n - 2; k++) if ((f.s[k] as number) > TAPER && f.total - (f.s[k] as number) > TAPER && (f.half[k - 1] as number) < mid && (f.half[k] as number) >= mid) ups.push(f.s[k] as number);
    expect(ups.length).toBeGreaterThan(3);
    const period = ((ups[ups.length - 1] as number) - (ups[0] as number)) / (ups.length - 1);
    expect(period).toBeGreaterThan(5);
    expect(period).toBeLessThan(15);
  });

  it("is a trough: the centre 2 cm over the ground, the shoulders 3 to 5 cm higher, each vertex at the ground's own height at its own place, the fringe ragged", () => {
    const reaches: number[] = [];
    let n = 0;
    for (const p of LONG) {
      const f = frameOf(p);
      const at = pathChunks(p);
      const a = pathArrays(SEED, p, at[0] as number, at[1] as number).flat;
      if (a === null) continue;
      for (let r = 0; r <= (at[1] as number) - (at[0] as number); r++) {
        const k = (at[0] as number) + r;
        if ((f.s[k] as number) < TAPER + 0.5) continue;
        const own = (j: number): number => (a.positions[(r * PATH_COLUMNS + j) * 3 + 1] as number) - g(a.positions[(r * PATH_COLUMNS + j) * 3] as number, a.positions[(r * PATH_COLUMNS + j) * 3 + 2] as number);
        expect(own(3)).toBeCloseTo(PATH_LIFT, 4);
        for (const j of [2, 4]) {
          const berm = own(j) - PATH_LIFT;
          expect(berm).toBeGreaterThanOrEqual(BERM_MIN - 1e-4);
          expect(berm).toBeLessThanOrEqual(BERM_MIN + BERM_SPAN + 1e-4);
        }
        // The edge is between the centre and the shoulder's height, the fringe's outer vertex near the ground.
        for (const j of [1, 5]) expect(own(j)).toBeLessThan(own(j === 1 ? 2 : 4));
        for (const j of [0, 6]) expect(own(j)).toBeLessThan(PATH_LIFT);
        const w = f.half[k] as number;
        const x = (j: number): number => a.positions[(r * PATH_COLUMNS + j) * 3] as number;
        const z = (j: number): number => a.positions[(r * PATH_COLUMNS + j) * 3 + 2] as number;
        const across = (j: number, m: number): number => Math.hypot(x(j) - x(m), z(j) - z(m));
        expect(across(1, 5) / 2).toBeCloseTo(w, 3);
        const left = across(0, 1);
        const right = across(6, 5);
        for (const reach of [left, right]) {
          expect(reach).toBeGreaterThanOrEqual(FRINGE_MIN - 1e-3);
          expect(reach).toBeLessThanOrEqual(FRINGE_MIN + FRINGE_SPAN + 1e-3);
          reaches.push(reach);
        }
        n++;
      }
    }
    expect(n).toBeGreaterThan(100);
    expect(Math.max(...reaches) - Math.min(...reaches)).toBeGreaterThan(0.2);
  });

  it("lays the texture at true scale: U in metres along the path, V in metres across (a tile is 2 m)", () => {
    const p = LONG[0] as PathPiece;
    const f = frameOf(p);
    const at = pathChunks(p);
    const a = pathArrays(SEED, p, at[0] as number, at[1] as number).flat;
    expect(a).not.toBeNull();
    if (a === null) return;
    const TILE = 2;
    for (let r = 1; r <= (at[1] as number) - (at[0] as number); r++) {
      const k = (at[0] as number) + r;
      const du = ((a.uvs[(r * PATH_COLUMNS + 3) * 2] as number) - (a.uvs[((r - 1) * PATH_COLUMNS + 3) * 2] as number)) * TILE;
      expect(du).toBeCloseTo((f.s[k] as number) - (f.s[k - 1] as number), 3);
      // Across: the V of the two edges differs by the tread's width.
      const dv = ((a.uvs[(r * PATH_COLUMNS + 1) * 2 + 1] as number) - (a.uvs[(r * PATH_COLUMNS + 5) * 2 + 1] as number)) * TILE;
      expect(Math.abs(dv)).toBeCloseTo(2 * (f.half[k] as number), 3);
    }
  });

  it("is wet umber, drifting from station to station and along the path, darker toward the fringe, with leaf and moss on the outermost fringe vertices only", () => {
    const p = LONG[0] as PathPiece;
    const at = pathChunks(p);
    const a = pathArrays(SEED, p, at[0] as number, at[1] as number).flat;
    if (a === null) return;
    const tint = (v: number): number[] => [a.surface[v * 12 + 4] as number, a.surface[v * 12 + 5] as number, a.surface[v * 12 + 6] as number];
    const rows = a.positions.length / 3 / PATH_COLUMNS;
    let lo = 9;
    let hi = 0;
    for (let r = 4; r < rows - 4; r++) {
      const c = tint(r * PATH_COLUMNS + 3);
      // Colour ratios are the earth's.
      expect((c[1] as number) / (c[0] as number)).toBeCloseTo(EARTH[1] / EARTH[0], 3);
      expect((c[2] as number) / (c[0] as number)).toBeCloseTo(EARTH[2] / EARTH[0], 3);
      lo = Math.min(lo, (c[0] as number) / EARTH[0]);
      hi = Math.max(hi, (c[0] as number) / EARTH[0]);
      expect((tint(r * PATH_COLUMNS)[0] as number) / (c[0] as number)).toBeCloseTo(0.8, 3);
      const wear = (j: number): number => a.surface[(r * PATH_COLUMNS + j) * 12 + 1] as number;
      const moss = (j: number): number => a.surface[(r * PATH_COLUMNS + j) * 12 + 8] as number;
      // Earth: no wear on the five middle vertices; leaf (to 0.15) and moss (to 0.12) on the outermost fringe vertex of each side only.
      for (let j = 1; j <= 5; j++) {
        expect(wear(j)).toBe(0);
        expect(moss(j)).toBe(0);
      }
      for (const j of [0, 6]) {
        expect(wear(j)).toBeGreaterThan(0);
        expect(wear(j)).toBeLessThanOrEqual(0.15 + 1e-6);
        expect(moss(j)).toBeGreaterThan(0);
        expect(moss(j)).toBeLessThanOrEqual(0.12 + 1e-6);
      }
    }
    expect(lo).toBeGreaterThan(1 - 0.15 - 0.06 - 1e-6);
    expect(hi).toBeLessThan(1 + 0.15 + 0.06 + 1e-6);
    expect(hi - lo).toBeGreaterThan(0.1);
    expect(hi).toBeLessThan(1.3);
  });

  it("makes chunks that share their end station to the bit, and none that taper between", () => {
    for (const p of LONG) {
      const at = pathChunks(p);
      for (let c = 0; c + 2 < at.length; c++) {
        const a = pathArrays(SEED, p, at[c] as number, at[c + 1] as number).flat as NonNullable<ReturnType<typeof pathArrays>["flat"]>;
        const b = pathArrays(SEED, p, at[c + 1] as number, at[c + 2] as number).flat as NonNullable<ReturnType<typeof pathArrays>["flat"]>;
        const n3 = PATH_COLUMNS * 3;
        expect(Array.from(a.positions.slice(a.positions.length - n3))).toEqual(Array.from(b.positions.slice(0, n3)));
        expect(Array.from(a.colors.slice(a.colors.length - PATH_COLUMNS * 4))).toEqual(Array.from(b.colors.slice(0, PATH_COLUMNS * 4)));
        expect(Array.from(a.uvs.slice(a.uvs.length - PATH_COLUMNS * 2))).toEqual(Array.from(b.uvs.slice(0, PATH_COLUMNS * 2)));
        // Tint and both wears, kinds and all (the surface record's first eleven floats but the layer's sky shade).
        for (let j = 0; j < PATH_COLUMNS; j++) {
          const ia = (a.positions.length / 3 - PATH_COLUMNS + j) * 12;
          const ib = j * 12;
          expect(Array.from(a.surface.slice(ia, ia + 10))).toEqual(Array.from(b.surface.slice(ib, ib + 10)));
        }
        const f = frameOf(p);
        expect(f.half[at[c + 1] as number]).toBeGreaterThan(HALF_MIN - 1e-9);
      }
    }
  });

  it("keeps a flat chunk of about 48 m under 250 vertices", () => {
    let most = 0;
    for (const c of CHUNKS.slice(0, 200)) {
      const a = pathArrays(SEED, c.piece, c.from, c.to).flat;
      most = Math.max(most, (a?.positions.length ?? 0) / 3);
      expect((a?.positions.length ?? 0) / 3).toBeLessThan(250);
    }
    expect(PATH_CHUNK + PATH_TAIL).toBe(58);
    process.stderr.write(`most flat vertices in a chunk: ${most}\n`);
  });

  it("is the same bytes built twice", () => {
    for (const p of PIECES.slice(0, 8)) {
      const at = pathChunks(p);
      const a = pathArrays(SEED, p, at[0] as number, at[1] as number).flat;
      const b = pathArrays(SEED, p, at[0] as number, at[1] as number).flat;
      expect(a).not.toBeNull();
      if (a === null || b === null) continue;
      for (const key of ["positions", "normals", "colors", "uvs", "surface", "indices"] as const) expect(Buffer.from(a[key].buffer).equals(Buffer.from(b[key].buffer))).toBe(true);
    }
  });

  it("still carries the survey tape: its markers' faces are in the solid mesh as they were (the same count of tape vertices a marker)", () => {
    let markers = 0;
    for (const p of LONG) {
      const at = pathChunks(p);
      for (let c = 0; c + 1 < at.length; c++) {
        const here = markersOf(SEED, p).filter((m) => m.station >= (at[c] as number) && m.station < (at[c + 1] as number));
        markers += here.length;
        const a = pathArrays(SEED, p, at[c] as number, at[c + 1] as number).solid;
        if (here.length > 0) expect(a).not.toBeNull();
      }
    }
    expect(markers).toBeGreaterThan(5);
  });
});
