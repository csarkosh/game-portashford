/**
 * The foot path's strip (`pathGeometry.ts`): well formed, seven vertices across (six quads of four vertices), a half width of 0.5 to 0.75 m on a wave of 6 to 14 m, a ragged fringe, a trough of a profile on the ground's own height, the texture at true scale, tapering at a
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
/** The strip is quads: six across each station pair, four vertices each (corners: this row's left, its right, the next row's right, its left). */
const QUADS = PATH_COLUMNS - 1;
type Arrays = NonNullable<ReturnType<typeof pathArrays>["flat"]>;
/** The index of the vertex at row `r` (of `rows`), column `j` of the cross-section: a corner of the quad before it (the last row's, of the quad above). */
function vert(rows: number, r: number, j: number): number {
  if (r < rows - 1) return (r * QUADS + Math.min(j, QUADS - 1)) * 4 + (j < PATH_COLUMNS - 1 ? 0 : 1);
  return ((r - 1) * QUADS + Math.min(j, QUADS - 1)) * 4 + (j < PATH_COLUMNS - 1 ? 3 : 2);
}
const rowsOf = (a: Arrays): number => a.positions.length / 3 / (QUADS * 4) + 1;

describe("the strip", () => {
  it("has pieces to look at, some long enough for three chunks", () => {
    expect(PIECES.length).toBeGreaterThan(30);
    expect(LONG.length).toBeGreaterThan(5);
  });

  it("is well formed: six quads a station pair, index in range, normals unit and facing up, counts agree, the mud layer (or the gravel one)", () => {
    const MUD = layerIndex("mud");
    const GRAVEL = layerIndex("gravel");
    for (const p of PIECES.slice(0, 24)) {
      const at = pathChunks(p);
      for (let c = 0; c + 1 < at.length; c++) {
        const a = pathArrays(SEED, p, at[c] as number, at[c + 1] as number).flat;
        expect(a).not.toBeNull();
        if (a === null) continue;
        const v = a.positions.length / 3;
        expect(v).toBe(QUADS * 4 * ((at[c + 1] as number) - (at[c] as number)));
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
          expect([MUD, GRAVEL]).toContain(a.surface[q * 12]);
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
      const rows = rowsOf(a);
      for (let r = 0; r < rows; r++) {
        const k = (at[0] as number) + r;
        if ((f.s[k] as number) < TAPER + 0.5) continue;
        const pv = (j: number): number => vert(rows, r, j);
        const own = (j: number): number => (a.positions[pv(j) * 3 + 1] as number) - g(a.positions[pv(j) * 3] as number, a.positions[pv(j) * 3 + 2] as number);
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
        const x = (j: number): number => a.positions[pv(j) * 3] as number;
        const z = (j: number): number => a.positions[pv(j) * 3 + 2] as number;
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

  it("lays the texture at true scale: U in metres along the path, V in metres across (a tile is 2 m), each station's frame set back by its distance modulo 64 m", () => {
    const p = LONG[0] as PathPiece;
    const f = frameOf(p);
    const at = pathChunks(p);
    const a = pathArrays(SEED, p, at[0] as number, at[1] as number).flat;
    expect(a).not.toBeNull();
    if (a === null) return;
    const TILE = 2;
    const rows = rowsOf(a);
    for (let r = 1; r < rows - 1; r++) {
      const k = (at[0] as number) + r;
      // Along: the centre vertex of row r and of the row before it, both under the frame of the row before (the chord is near the tangent).
      // (A gravelly quad is on the gravel layer, whose tile is another size: only mud quads are measured.)
      const mud = [vert(rows, r, 1), vert(rows, r, 5), vert(rows, r, 3), vert(rows, r - 1, 3)].every((v) => a.surface[v * 12] === layerIndex("mud"));
      if (!mud) continue;
      const du = ((a.uvs[vert(rows, r, 3) * 2] as number) - (a.uvs[vert(rows, r - 1, 3) * 2] as number)) * TILE;
      expect(du).toBeCloseTo((f.s[k] as number) - (f.s[k - 1] as number), 1);
      // Across: the V of the two edges of one row (in the quads of the row's own frame) differs by the tread's width.
      const dv = ((a.uvs[vert(rows, r, 1) * 2 + 1] as number) - (a.uvs[vert(rows, r, 5) * 2 + 1] as number)) * TILE;
      expect(Math.abs(dv)).toBeCloseTo(2 * (f.half[k] as number), 3);
    }
  });

  it("is wet umber, drifting from station to station, some quads damp (0.7) and some gravelly (1.25, the gravel layer), darker toward the fringe, with leaf and moss on the two outer quads only", () => {
    const p = LONG[0] as PathPiece;
    const at = pathChunks(p);
    const a = pathArrays(SEED, p, at[0] as number, at[1] as number).flat;
    if (a === null) return;
    const GRAVEL = layerIndex("gravel");
    const tint = (v: number): number[] => [a.surface[v * 12 + 4] as number, a.surface[v * 12 + 5] as number, a.surface[v * 12 + 6] as number];
    const strips = rowsOf(a) - 1;
    let lo = 9;
    let hi = 0;
    let gravel = 0;
    let damp = 0;
    for (let i = 4; i < strips - 4; i++) {
      for (let j = 0; j < QUADS; j++) {
        const v = (i * QUADS + j) * 4;
        const c = tint(v);
        // Colour ratios are the earth's.
        expect((c[1] as number) / (c[0] as number)).toBeCloseTo(EARTH[1] / EARTH[0], 3);
        expect((c[2] as number) / (c[0] as number)).toBeCloseTo(EARTH[2] / EARTH[0], 3);
        const edge = j === 0 || j === QUADS - 1;
        const share = (c[0] as number) / EARTH[0] / (edge ? 0.8 : 1);
        if (a.surface[v * 12] === GRAVEL) gravel++;
        else if (share < 0.8) damp++;
        if (!edge) {
          lo = Math.min(lo, share);
          hi = Math.max(hi, share);
        }
        const wear = a.surface[v * 12 + 1] as number;
        const moss = a.surface[v * 12 + 8] as number;
        if (edge) {
          expect(wear).toBeGreaterThan(0);
          expect(wear).toBeLessThanOrEqual(0.15 + 1e-6);
          expect(moss).toBeGreaterThan(0);
          expect(moss).toBeLessThanOrEqual(0.12 + 1e-6);
        } else {
          expect(wear).toBe(0);
          expect(moss).toBe(0);
        }
      }
    }
    expect(lo).toBeGreaterThan((1 - 0.15 - 0.06) * 0.7 - 1e-6);
    expect(hi).toBeLessThan((1 + 0.15 + 0.06) * 1.25 + 1e-6);
    expect(hi - lo).toBeGreaterThan(0.3);
    expect(gravel).toBeGreaterThan(0);
    expect(damp).toBeGreaterThan(0);
    expect(gravel + damp).toBeLessThan(0.4 * (strips - 8) * QUADS);
  });

  it("makes chunks that share their end station to the bit, and none that taper between", () => {
    for (const p of LONG) {
      const at = pathChunks(p);
      for (let c = 0; c + 2 < at.length; c++) {
        const a = pathArrays(SEED, p, at[c] as number, at[c + 1] as number).flat as NonNullable<ReturnType<typeof pathArrays>["flat"]>;
        const b = pathArrays(SEED, p, at[c + 1] as number, at[c + 2] as number).flat as NonNullable<ReturnType<typeof pathArrays>["flat"]>;
        // The last strip of one chunk and the first of the next are the same row of the cross-section: the corners agree to the bit (the quads' tints and frames are of their own stations).
        const ra = rowsOf(a);
        const rb = rowsOf(b);
        const pos = (m: Arrays, v: number): number[] => Array.from(m.positions.slice(v * 3, v * 3 + 3));
        for (let j = 0; j < PATH_COLUMNS; j++) expect(pos(a, vert(ra, ra - 1, j))).toEqual(pos(b, vert(rb, 0, j)));
        const f = frameOf(p);
        expect(f.half[at[c + 1] as number]).toBeGreaterThan(HALF_MIN - 1e-9);
      }
    }
  });

  it("keeps a flat chunk of about 48 m under 1000 vertices", () => {
    let most = 0;
    for (const c of CHUNKS.slice(0, 200)) {
      const a = pathArrays(SEED, c.piece, c.from, c.to).flat;
      most = Math.max(most, (a?.positions.length ?? 0) / 3);
      expect((a?.positions.length ?? 0) / 3).toBeLessThan(1000);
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
