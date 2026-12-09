/** A tape marker drawn: well formed, round the real trunk, tails hanging, plain tape with three retroreflective tacks over it, under 80 vertices, the same twice; and a path's chunks hold each marker once. */
import "../../src/terrain.js";
import { describe, expect, it } from "vitest";
import { LINK_EAST, LINK_NORTH, linkIn } from "../../src/sim/forest/path.js";
import { RETRO_BASE, RETRO_SPAN, SURFACE_FLOATS, MeshBuilder, type MeshArrays } from "../../src/game/town/meshBuilder.js";
import { BAND_FLARE, BAND_SIDES, MARKER_SHEETING, markerInto } from "../../src/game/forest/markerGeometry.js";
import { markersOf, type Marker } from "../../src/game/forest/markers.js";
import { clutterSlices } from "../../src/game/forest/pathClutter.js";
import { pathArrays, pathChunks } from "../../src/game/forest/pathGeometry.js";
import { routeLink, type PathPiece } from "../../src/game/forest/pathRoute.js";

const SEED = 20261121;
const PIECES: PathPiece[] = [];
for (let i = 0; i < 12 && PIECES.length < 60; i++) for (let j = -12; j < 12 && PIECES.length < 60; j++) for (const kind of [LINK_EAST, LINK_NORTH]) {
  if (!linkIn(SEED, i, j, kind)) continue;
  for (const p of routeLink(SEED, i, j, kind).pieces) if (PIECES.length < 60) PIECES.push(p);
}
const MARKERS: Marker[] = [];
for (const p of PIECES) for (const m of markersOf(SEED, p)) MARKERS.push(m);

function build(m: Marker): MeshArrays {
  const b = new MeshBuilder();
  markerInto(b, m);
  return b.take();
}

const BAND = BAND_SIDES * 4;
const KNOT = 9;

/** The vertices of the three tacks, laid last. */
const TACKS = 12;

describe("a tape marker", () => {
  it("has markers to draw", () => {
    expect(MARKERS.length).toBeGreaterThan(20);
  });

  it("is well formed: lengths agree, indices in range, no NaN, unit normals, under 80 vertices", () => {
    for (const m of MARKERS) {
      const a = build(m);
      const n = a.positions.length / 3;
      expect(n).toBeGreaterThan(40);
      expect(n).toBeLessThan(80);
      expect(a.normals.length).toBe(a.positions.length);
      expect(a.colors.length / 4).toBe(n);
      expect(a.uvs.length / 2).toBe(n);
      expect(a.surface.length / SURFACE_FLOATS).toBe(n);
      for (const idx of a.indices) expect(idx).toBeLessThan(n);
      for (const v of a.positions) expect(Number.isFinite(v)).toBe(true);
      for (let i = 0; i < n; i++) {
        const l = Math.hypot(a.normals[i * 3] as number, a.normals[i * 3 + 1] as number, a.normals[i * 3 + 2] as number);
        expect(Math.abs(l - 1)).toBeLessThan(1e-4);
      }
    }
  });

  it("wraps the band round the trunk at its height, and hangs the tails under it", () => {
    for (const m of MARKERS) {
      const a = build(m);
      const n = a.positions.length / 3;
      for (let i = 0; i < n; i++) {
        const x = a.positions[i * 3] as number;
        const y = a.positions[i * 3 + 1] as number;
        const z = a.positions[i * 3 + 2] as number;
        if (i < BAND) {
          const d = Math.hypot(x - m.x, z - m.z);
          expect(d).toBeGreaterThanOrEqual(m.r * BAND_FLARE - 1e-4);
          expect(d).toBeLessThanOrEqual(m.r * BAND_FLARE + 0.06);
          expect(Math.abs(y - m.y)).toBeLessThanOrEqual(0.06);
        } else if (i < BAND + KNOT) {
          expect(Math.abs(y - m.y)).toBeLessThanOrEqual(0.06);
        } else if (i < n - TACKS) {
          expect(y).toBeLessThanOrEqual(m.y + 1e-6);
          expect(y).toBeGreaterThanOrEqual(m.y - 0.5);
        } else {
          // The three tacks: just over the band, on the bark's side of it.
          expect(y).toBeGreaterThan(m.y + 0.03);
          expect(y).toBeLessThan(m.y + 0.2);
          expect(Math.hypot(x - m.x, z - m.z)).toBeLessThanOrEqual(m.r * BAND_FLARE + 0.09);
        }
      }
    }
  });

  it("is retroreflective on its three tacks and nowhere else (a retroreflective face takes no light but the lamp's, and the tape must show by day)", () => {
    for (const m of MARKERS.slice(0, 40)) {
      const a = build(m);
      const n = a.surface.length / SURFACE_FLOATS;
      for (let v = 0; v < n; v++) {
        const k = a.surface[v * SURFACE_FLOATS + 9] as number;
        if (v >= n - TACKS) expect((k - RETRO_BASE) / RETRO_SPAN).toBeCloseTo(MARKER_SHEETING, 6);
        else expect(k).toBeLessThan(RETRO_BASE - 0.1);
      }
    }
  });

  it("is built twice to the same bytes", () => {
    for (const m of MARKERS.slice(0, 20)) {
      const a = build(m);
      const b = build(m);
      expect(Array.from(a.positions)).toEqual(Array.from(b.positions));
      expect(Array.from(a.indices)).toEqual(Array.from(b.indices));
      expect(Array.from(a.colors)).toEqual(Array.from(b.colors));
    }
  });
});

/** The vertices of a chunk's clutter alone (the tape is laid after it into the same mesh). */
function clutterVertices(p: PathPiece, from: number, to: number): number {
  const b = new MeshBuilder();
  const it = clutterSlices(SEED, p, from, to, b);
  for (;;) if (it.next().done === true) break;
  return b.vertices;
}

describe("the markers in a path's chunks", () => {
  it("are all kept and none drawn twice: the chunks' vertices add up to the piece's markers", () => {
    let total = 0;
    for (const p of PIECES.slice(0, 20)) {
      const at = pathChunks(p);
      let verts = 0;
      let expected = 0;
      for (const m of markersOf(SEED, p)) expected += build(m).positions.length / 3;
      for (let c = 0; c + 1 < at.length; c++) {
        const s = pathArrays(SEED, p, at[c] as number, at[c + 1] as number).solid;
        // The solid mesh holds the chunk's clutter (`pathClutter.ts`) as well as its tape: take the clutter away.
        verts += (s === null ? 0 : s.positions.length / 3) - clutterVertices(p, at[c] as number, at[c + 1] as number);
      }
      expect(verts).toBe(expected);
      total += markersOf(SEED, p).length;
    }
    expect(total).toBeGreaterThan(0);
  });

  it("has solid null for a chunk with no markers, and the strip as it was", () => {
    let nulls = 0;
    for (const p of PIECES.slice(0, 20)) {
      const at = pathChunks(p);
      const ms = markersOf(SEED, p);
      for (let c = 0; c + 1 < at.length; c++) {
        const r = pathArrays(SEED, p, at[c] as number, at[c + 1] as number);
        const has = ms.some((m) => m.station >= (at[c] as number) && m.station < (at[c + 1] as number));
        if (!has && clutterVertices(p, at[c] as number, at[c + 1] as number) === 0) expect(r.solid).toBeNull();
        if (has) expect(r.solid).not.toBeNull();
        expect(r.flat).not.toBeNull();
        if (!has) nulls++;
      }
    }
    expect(nulls).toBeGreaterThan(0);
  });
});
