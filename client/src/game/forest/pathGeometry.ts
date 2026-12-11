/**
 * A foot path drawn: a worn earth tread laid on the ground along a piece of a route (`pathRoute.ts`), in the town's flat layer (drawn ahead of the terrain, as the pull-offs' gravel is), in the mud layer's dark wet umber.
 * A cross-section is seven vertices: the centre, a shoulder and the tread's edge on each side, and a ragged fringe beyond each edge (its reach hashed per station and side, 0.05 to 0.35 m, darker and mossier). The tread's half width runs
 * from 0.5 to 0.75 m on a wave of 6 to 14 m and tapers to nothing over the first and last 3 m of a piece; its profile is a trough, the centre `PATH_LIFT` (2 cm) over the ground and a low berm 3 to 5 cm higher at the shoulders; each vertex is at the
 * ground's own height at its own place. The texture is laid at true scale (U along the path, V across, in metres); the tint drifts on a 9 m wave and from station to station. The stones, roots, log steps and logs and stumps beside it
 * are the solid layer of the same chunk (`pathClutter.ts`), with the survey tape on the trees. A piece is cut into chunks of about `PATH_CHUNK` metres that share their end station, so that the chunks are built apart and no gap shows
 * between them: what a station gives (its width, its vertices' heights, tints and wear) is a function of the station alone (and the piece's), so both chunks give the same bits.
 *
 * What the flat layer can carry per vertex, and does: a tint and two wears (leaf and moss, on the outermost fringe vertices only). Not carried: the damp of the middle (the wet umber tint stands for it), and a depth rank
 * (the grid has none; the whole layer is drawn `FLAT_AHEAD_UNITS` = 120 steps of the depth buffer ahead of the terrain, 1.4e-4 d^2 metres: 1.4 cm at 10 m, 5.7 cm at 20 m, 36 cm at 50 m, so the 2 cm of lift is what holds at close range).
 */
import { sliceDue, type Slices } from "@csarkosh/engine/game/syncJobs";
import { elevationSampleAt } from "@csarkosh/engine/sim/terrain";
import { MeshBuilder, hash01, type MeshArrays, type Rgb, type Vec3 } from "../town/meshBuilder.js";
import { clutterSlices } from "./pathClutter.js";
import { drawnGroundAt, type DrawnCache } from "./drawnGround.js";
import { FRINGE_MIN, FRINGE_SPAN, HALF_MIN, HALF_SPAN, PATH_LIFT, TAPER, frameOf, stationHash } from "./pathFrame.js";
import { surfaceOf } from "./cabinGeometry.js";
import { markerInto } from "./markerGeometry.js";
import { markersOf } from "./markers.js";
import type { PathPiece } from "./pathRoute.js";

export { HALF_MIN, HALF_SPAN, PATH_LIFT, TAPER };

/** A chunk spans this many metres of a piece, to the next station. */
export const PATH_CHUNK = 48;
/** The least a chunk may leave of a piece's end: less is taken into the chunk before. */
export const PATH_TAIL = 10;
/** The cross-section's vertices, from the left fringe to the right. */
export const PATH_COLUMNS = 7;
/** The shoulders' share of the half width, and the berm over the centre (3 to 5 cm). */
export const SHOULDER = 0.62;
export const BERM_MIN = 0.03;
export const BERM_SPAN = 0.02;
/** The tread's tint: wet umber, darker than the town's bare soil (1.0, 0.9, 0.8); it drifts by `DRIFT_WAVE` on a 9 m wave and `DRIFT_STATION` from station to station; the fringe is at `FRINGE_TINT` of it. */
export const EARTH: Rgb = [0.28, 0.215, 0.155];
export const DRIFT_WAVE = 0.15;
export const DRIFT_STATION = 0.06;
export const FRINGE_TINT = 0.65;
/** The most wear the outermost fringe vertex has: leaf and moss. */
export const FRINGE_LEAF = 0.25;
export const FRINGE_MOSS = 0.3;
/** A damp quad (one in nine) is at this share of the tint, a gravelly one (one in fourteen, on the gravel layer) at this multiple. The texture's frame is set back by the distance along the piece modulo this, metres. */
export const DAMP = 0.7;
export const GRAVEL_LIGHT = 1.25;
export const UV_PERIOD = 64;

/** The stations at which the piece's chunks begin and end: each chunk runs from one to the next, so a chunk's last cross-section is the next one's first. At least two entries for a piece of two stations or more. */
export function pathChunks(piece: PathPiece): number[] {
  const s = frameOf(piece).s;
  const last = s.length - 1;
  const out = [0];
  let at = 0;
  for (let k = 1; k <= last; k++) {
    // A chunk ends once it is `PATH_CHUNK` long, unless the piece's end is under `PATH_TAIL` further on: that is the chunk's own (so no sliver stands in the taper).
    if (k === last || ((s[k] as number) - (s[at] as number) >= PATH_CHUNK && (s[last] as number) - (s[k] as number) >= PATH_TAIL)) {
      out.push(k);
      at = k;
    }
  }
  return out;
}


/** The lateral offsets (left positive) of the seven vertices at station `k`, and their heights over the ground. */
export function crossSection(piece: PathPiece, k: number): { lat: number[]; lift: number[] } {
  const f = frameOf(piece);
  const w = f.half[k] as number;
  // The fringe tapers with the tread, to nothing at a piece's end.
  const t = Math.min(1, w / HALF_MIN);
  const reachL = (FRINGE_MIN + FRINGE_SPAN * stationHash(piece, k, 1)) * t;
  const reachR = (FRINGE_MIN + FRINGE_SPAN * stationHash(piece, k, 2)) * t;
  const bermL = BERM_MIN + BERM_SPAN * stationHash(piece, k, 3);
  const bermR = BERM_MIN + BERM_SPAN * stationHash(piece, k, 4);
  const lat = [w + reachL, w, w * SHOULDER, 0, -w * SHOULDER, -w, -(w + reachR)];
  const lift = [0.012, PATH_LIFT + 0.4 * bermL, PATH_LIFT + bermL, PATH_LIFT, PATH_LIFT + bermR, PATH_LIFT + 0.4 * bermR, 0.012];
  return { lat, lift };
}

/** The strip of a piece between stations `from` and `to` (inclusive), in slices of the scheduler; tape only on the stations from `markFrom` on (a trail's tape begins past the graded reach); `spacing`: the terrain's finest ring's, metres, for the stations laid on the drawn terrain (`piece.drawn`). */
export function* pathSlices(seed: number, piece: PathPiece, from: number, to: number, markFrom = 0, spacing = 1): Slices<{ flat: MeshArrays | null; solid: MeshArrays | null }> {
  const n = piece.xs.length;
  if (n < 2 || to <= from) return { flat: null, solid: null };
  const f = frameOf(piece);
  const rows: Vec3[][] = [];
  const tints: Rgb[][] = [];
  const reach: number[][] = [];
  const phase = 2 * Math.PI * hash01(f.key, 23);
  const kept: DrawnCache = new Map();
  for (let k = from; k <= to; k++) {
    const x = piece.xs[k] as number;
    const z = piece.zs[k] as number;
    const nx = -(f.tz[k] as number);
    const nz = f.tx[k] as number;
    const { lat, lift } = crossSection(piece, k);
    const rise = piece.rise === undefined ? 0 : (piece.rise[k] as number);
    const on = piece.drawn === undefined ? 0 : (piece.drawn[k] as number);
    const row: Vec3[] = [];
    for (let j = 0; j < PATH_COLUMNS; j++) {
      const px = x + nx * (lat[j] as number);
      const pz = z + nz * (lat[j] as number);
      let h = elevationSampleAt(seed, px, pz).h;
      // Over a pad's bank the vertex stands on the terrain as it is drawn (never under the ground's own height).
      if (on > 0) h += on * Math.max(0, drawnGroundAt(seed, px, pz, kept, spacing) - h);
      row.push([px, h + rise + (lift[j] as number) * Math.min(1, (f.half[k] as number) / 0.1), pz]);
    }
    rows.push(row);
    const sk = f.s[k] as number;
    const drift = (1 + DRIFT_WAVE * Math.sin((2 * Math.PI * sk) / 9 + phase)) * (1 + DRIFT_STATION * (2 * stationHash(piece, k, 5) - 1));
    tints.push(Array.from({ length: PATH_COLUMNS }, (_, j) => {
      const edge = j === 0 || j === 1 || j === 5 || j === 6 ? FRINGE_TINT : 1;
      return [EARTH[0] * drift * edge, EARTH[1] * drift * edge, EARTH[2] * drift * edge] as Rgb;
    }));
    reach.push([stationHash(piece, k, 6), stationHash(piece, k, 7)]);
    if (sliceDue()) yield;
  }
  // The tread is laid as polygons (`MeshBuilder.poly`, as the log steps' mud wedge is: proven to draw dark wet brown in the flat layer), not as a layered `grid`: six quads across each station pair. Each quad has a tint of its own
  // (the station's drift; one in nine damp, one in fourteen gravelly, on the gravel layer; the two outer quads on the fringe at `FRINGE_TINT` with a little leaf and moss), and the texture is laid at true scale by a frame of the
  // station's own: U along the path, V across, in metres, its origin set back by the station's distance along the piece modulo `UV_PERIOD`, so the picture runs on over each station and chunk seam.
  const b = new MeshBuilder();
  for (let i = 0; i + 1 < rows.length; i++) {
    const k = from + i;
    const sk = f.s[k] as number;
    const tx = f.tx[k] as number;
    const tz = f.tz[k] as number;
    const back = sk % UV_PERIOD;
    const centre = (rows[i] as Vec3[])[3] as Vec3;
    const frame = {
      origin: [centre[0] - tx * back, centre[1], centre[2] - tz * back] as Vec3,
      u: [tx, 0, tz] as Vec3,
      v: [-tz, 0, tx] as Vec3,
    };
    for (let j = 0; j < PATH_COLUMNS - 1; j++) {
      const roll = stationHash(piece, k, 10 + j);
      const edge = j === 0 || j === PATH_COLUMNS - 2;
      // (No leaf or moss on the fringe over a pad's bank: on its short grass the wear shows as yellow patches.)
      const worn = edge && (piece.drawn === undefined || (piece.drawn[k] as number) === 0);
      // (No gravelly quad where the stations stand close, over a pad's bank: a quad there is a small pale square.)
      const damp = roll < 1 / 9 ? DAMP : roll > 1 - 1 / 14 && (piece.drawn === undefined || (piece.drawn[k] as number) === 0) ? GRAVEL_LIGHT : 1;
      const gravel = damp === GRAVEL_LIGHT;
      const centreTint = (tints[i] as Rgb[])[3] as Rgb;
      const k0 = (edge ? FRINGE_TINT : 1) * damp;
      const tint: Rgb = [centreTint[0] * k0, centreTint[1] * k0, centreTint[2] * k0];
      const r = reach[i] as number[];
      b.poly(
        [(rows[i] as Vec3[])[j] as Vec3, (rows[i] as Vec3[])[j + 1] as Vec3, (rows[i + 1] as Vec3[])[j + 1] as Vec3, (rows[i + 1] as Vec3[])[j] as Vec3],
        [0, 1, 0],
        [tint[0] * 0.55, tint[1] * 0.55, tint[2] * 0.55],
        surfaceOf(
          {
            layer: gravel ? "gravel" : "mud",
            tint,
            colour: tint,
            ...(worn ? { wear: FRINGE_LEAF * (0.7 + 0.3 * (r[0] as number)), kind: "leaf" as const, wear2: FRINGE_MOSS * (0.7 + 0.3 * (r[1] as number)), kind2: "moss" as const } : {}),
          },
          frame,
        ),
      );
    }
    if (sliceDue()) yield;
  }
  const flat = b.vertices > 0 ? b.take() : null;
  // The solid layer: stones, roots, log steps and what lies beside, then the survey tape on the trees beside the path: the markers whose station lies in [from, to), so that neighbouring chunks never draw one twice.
  const solid = new MeshBuilder();
  yield* clutterSlices(seed, piece, from, to, solid);
  for (const m of markersOf(seed, piece)) {
    if (m.station < from || m.station >= to || m.station < markFrom) continue;
    markerInto(solid, m);
    if (sliceDue()) yield;
  }
  return { flat, solid: solid.vertices > 0 ? solid.take() : null };
}

/** The strip's arrays, built at once. */
export function pathArrays(seed: number, piece: PathPiece, from: number, to: number): { flat: MeshArrays | null; solid: MeshArrays | null } {
  const it = pathSlices(seed, piece, from, to);
  for (;;) {
    const r = it.next();
    if (r.done === true) return r.value;
  }
}
