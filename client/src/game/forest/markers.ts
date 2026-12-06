/**
 * Which trees carry a band of survey tape along a foot path (`pathRoute.ts`): pure, from the seed and one routed piece. Renderer only; nothing here is solid.
 *
 * What the engine says of a trunk (read from `node_modules/@csarkosh/engine/src`, never guessed):
 *  - `treeInCell` (`sim/vegetation.ts`) gives every tree its `x, z, groundH, scale, cohort, species`. Species 0 is the fir and 1 the pine (`wildlifeField.ts` `GIANT_MODEL_HEIGHT`), 2 (`SPECIES_ALDER`) the alder.
 *  - Only the canopy GIANTS (`COHORT_GIANT`, scale 2.8 to 4.1, times up to 1.25 on a valley floor) carry a marker. Their drawn trunk is measured in the engine: `GIANT_TRUNK_RADIUS_PER_SCALE` = 0.14
 *    (`game/wildlifeField.ts`: measured from tree.giant_fir.glb and tree.giant_pine.glb, fir 0.118 to 0.121 and pine 0.127 to 0.139 a unit of scale over the bands of the trunk above the root flare; 0.14 "clears both",
 *    and the trunk is very nearly a cylinder). The band rides at 1.45 to 1.85 m, which is the foot of the trunk, where the flare is widest, so the one constant (the larger) is taken for both species: radius = 0.14 * scale
 *    (0.39 m at the least giant, 0.72 m at the most). A band a hair outside the bark is better than one buried in it.
 *  - Tilt: the giants are drawn plumb (`game/forestInstances.ts` `treeMatrixBuffer`: only the understory is seated on the slope; a conifer's base is closed by the vertex-stage conform, not leaned). So the trunk's
 *    axis at any height is the vertical line through the tree's own (x, z), and the band's centre is (x, groundH + height, z) whatever the slope. `groundDx` and `groundDz` are not read.
 *  - NOT sized, so no marker: the saplings (`COHORT_SAPLING` conifers: the engine gives only a collider half-width, `TRUNK_HALF` 0.35 a unit of scale in `sim/passes/trees.ts`, a box and not a drawn radius, and
 *    far wider than the model), the alder (`ALDER_TRUNK_HALF` 0.09 a unit of scale is likewise a collider's, about twice the model's own trunk), and the snags and logs (`DEADWOOD_RADIUS` is for a lying or standing dead trunk only).
 */
import { TREE_CELL, treeInCell, COHORT_GIANT, SPECIES_COUNT, type TreeInstance } from "@csarkosh/engine/sim/vegetation";
import { GIANT_TRUNK_RADIUS_PER_SCALE } from "@csarkosh/engine/game/wildlifeField";
import { hash01 } from "../town/meshBuilder.js";
import type { PathPiece } from "./pathRoute.js";

export type Marker = {
  /** The trunk's axis at the band's height, world. */
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** The trunk's radius there. */
  readonly r: number;
  /** Unit direction in plan from the trunk toward the path: the knot and tails hang on this side. */
  readonly nx: number;
  readonly nz: number;
  /** The route station (index into the piece's arrays) it belongs to: a chunk draws the markers whose station is in its span. */
  readonly station: number;
  readonly hash: number;
};

export const MARKER_GAP_MIN = 24; // metres along the path between markers, least
export const MARKER_GAP_SPAN = 14; // and up to this much more, by hash
export const MARKER_REACH = 4.5; // a marker's tree stands within this of the path's line
export const MARKER_HEIGHT_MIN = 1.45; // the band's height over the tree's foot
export const MARKER_HEIGHT_SPAN = 0.4;
/** No marker this close (along the path) to either end of a piece. */
export const MARKER_END_CLEAR = 12;
/** The first marker is due this far in, from here up to `MARKER_FIRST_SPAN` more. */
const FIRST_MIN = 6;
const FIRST_SPAN = 8;
/** A trunk's own clearance from the path's line, besides its radius. */
const LINE_CLEAR = 0.5;

/** The trunk radius of a giant a unit of scale: see the header. */
export const MARKER_RADIUS_PER_SCALE = GIANT_TRUNK_RADIUS_PER_SCALE;

/** Whether the tree's trunk can be sized (a giant of one of the two canopy species). */
function sizable(t: TreeInstance): boolean {
  return t.cohort === COHORT_GIANT && t.species >= 0 && t.species < SPECIES_COUNT;
}

function stationHash(piece: PathPiece, k: number, salt: number): number {
  return hash01(Math.round((piece.xs[k] as number) * 64) + Math.imul(Math.round((piece.zs[k] as number) * 64), 7919), salt);
}

/** Distance in plan from (x, z) to the polyline of stations a..b (inclusive). */
function lineDistance(piece: PathPiece, a: number, b: number, x: number, z: number): number {
  let best = Infinity;
  for (let k = a; k < b; k++) {
    const x0 = piece.xs[k] as number;
    const z0 = piece.zs[k] as number;
    const dx = (piece.xs[k + 1] as number) - x0;
    const dz = (piece.zs[k + 1] as number) - z0;
    const l2 = dx * dx + dz * dz;
    const u = l2 < 1e-12 ? 0 : Math.max(0, Math.min(1, ((x - x0) * dx + (z - z0) * dz) / l2));
    best = Math.min(best, Math.hypot(x - (x0 + dx * u), z - (z0 + dz * u)));
  }
  return best;
}

function compute(seed: number, piece: PathPiece): Marker[] {
  const n = piece.xs.length;
  const out: Marker[] = [];
  if (n < 2) return out;
  const s = new Float64Array(n);
  for (let k = 1; k < n; k++) s[k] = (s[k - 1] as number) + Math.hypot((piece.xs[k] as number) - (piece.xs[k - 1] as number), (piece.zs[k] as number) - (piece.zs[k - 1] as number));
  const total = s[n - 1] as number;
  if (total < MARKER_GAP_MIN) return out;
  const used = new Set<number>();
  let due = Math.max(MARKER_END_CLEAR, FIRST_MIN + FIRST_SPAN * stationHash(piece, 0, 11));
  for (let k = 0; k < n; k++) {
    const sk = s[k] as number;
    if (sk < due) continue;
    if (sk < MARKER_END_CLEAR) continue;
    if (sk > total - MARKER_END_CLEAR) break;
    const x = piece.xs[k] as number;
    const z = piece.zs[k] as number;
    let best: TreeInstance | null = null;
    let bestD = Infinity;
    let bestKey = 0;
    const x0 = Math.floor((x - MARKER_REACH) / TREE_CELL);
    const x1 = Math.floor((x + MARKER_REACH) / TREE_CELL);
    const z0 = Math.floor((z - MARKER_REACH) / TREE_CELL);
    const z1 = Math.floor((z + MARKER_REACH) / TREE_CELL);
    const a = Math.max(0, k - 4);
    const b = Math.min(n - 1, k + 4);
    for (let cx = x0; cx <= x1; cx++) {
      for (let cz = z0; cz <= z1; cz++) {
        const key = cx * 1048576 + (cz + 524288);
        if (used.has(key)) continue;
        const t = treeInCell(seed, cx, cz);
        if (t === null || !sizable(t)) continue;
        const d = Math.hypot(t.x - x, t.z - z);
        if (d > MARKER_REACH || d >= bestD) continue;
        const r = MARKER_RADIUS_PER_SCALE * t.scale;
        if (lineDistance(piece, a, b, t.x, t.z) < r + LINE_CLEAR) continue;
        best = t;
        bestD = d;
        bestKey = key;
      }
    }
    if (best === null) continue;
    used.add(bestKey);
    // Toward the nearest station of the neighbourhood.
    let near = k;
    let nearD = Infinity;
    for (let q = a; q <= b; q++) {
      const d = Math.hypot((piece.xs[q] as number) - best.x, (piece.zs[q] as number) - best.z);
      if (d < nearD) {
        nearD = d;
        near = q;
      }
    }
    const vx = ((piece.xs[near] as number) - best.x) / nearD;
    const vz = ((piece.zs[near] as number) - best.z) / nearD;
    const height = MARKER_HEIGHT_MIN + MARKER_HEIGHT_SPAN * ((best.hash * 7.31) % 1);
    out.push({ x: best.x, y: best.groundH + height, z: best.z, r: MARKER_RADIUS_PER_SCALE * best.scale, nx: vx, nz: vz, station: k, hash: best.hash });
    due = sk + MARKER_GAP_MIN + MARKER_GAP_SPAN * stationHash(piece, k, 12);
  }
  return out;
}

const cache = new WeakMap<PathPiece, { seed: number; list: readonly Marker[] }>();

/** The markers of one piece, in order along it. Pure: the same for the same seed and piece. Allocates; called once per chunk build through a small cache keyed by the piece. */
export function markersOf(seed: number, piece: PathPiece): readonly Marker[] {
  const hit = cache.get(piece);
  if (hit !== undefined && hit.seed === seed) return hit.list;
  const list = compute(seed, piece);
  cache.set(piece, { seed, list });
  return list;
}
