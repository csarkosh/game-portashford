/**
 * The height the terrain is drawn at near the camera, as against the ground's own (`elevationSampleAt`): the engine's finest ring (`game/clipmap.ts`, 1 m on the medium and high tiers) has a vertex at every whole metre, lifted by the most
 * the ground rises over the chord to any of its six drawn neighbours at the chord's middle (`liftOf`), and draws each cell as two triangles split on the diagonal from `(ix + 1, iz)` to `(ix, iz + 1)`. Where the ground curves (a pad's bank) that
 * surface stands centimetres over the ground, and a decal laid at the ground's own height is under it. This is that surface, for a decal to be laid on; made when a mesh is built, never per frame. On the low tier the finest ring is at 2 m (`sp`) and stands higher still; the
 * coarser rings farther out stand higher again, which the flat layer's depth lead covers from a distance.
 */
import { elevationSampleAt } from "@csarkosh/engine/sim/terrain";

/** As the engine's `LIFT_EDGES` and `LIFT_DEADBAND`. */
const EDGES: readonly (readonly [number, number])[] = [[1, 0], [-1, 0], [0, 1], [0, -1], [-1, 1], [1, -1]];
const DEADBAND = 1e-3;

export type DrawnCache = Map<string, number>;

/** The lifted height of the finest ring's vertex `(ix, iz)`, at `(ix, iz) * sp` metres. */
function vertexOf(seed: number, ix: number, iz: number, sp: number, kept: DrawnCache): number {
  const key = `${sp},${ix},${iz}`;
  const hit = kept.get(key);
  if (hit !== undefined) return hit;
  const own = Math.fround(elevationSampleAt(seed, ix * sp, iz * sp).h);
  let lift = DEADBAND;
  for (const [ex, ez] of EDGES) {
    const mid = Math.fround(elevationSampleAt(seed, (ix + ex / 2) * sp, (iz + ez / 2) * sp).h);
    const excess = mid - (own + Math.fround(elevationSampleAt(seed, (ix + ex) * sp, (iz + ez) * sp).h)) / 2;
    if (excess > lift) lift = excess;
  }
  const out = lift > DEADBAND ? own + lift : own;
  kept.set(key, out);
  return out;
}

/** The drawn terrain's height at `(x, z)` on the finest ring, whose spacing is `sp` metres (1; 2 on the low tier: `BASE_SPACING_BY_TIER`). `kept` holds the vertices read so far (one per build). */
export function drawnGroundAt(seed: number, x: number, z: number, kept: DrawnCache, sp = 1): number {
  const ix = Math.floor(x / sp);
  const iz = Math.floor(z / sp);
  const fx = x / sp - ix;
  const fz = z / sp - iz;
  const b = vertexOf(seed, ix + 1, iz, sp, kept);
  const c = vertexOf(seed, ix, iz + 1, sp, kept);
  if (fx + fz <= 1) {
    const a = vertexOf(seed, ix, iz, sp, kept);
    return a + (b - a) * fx + (c - a) * fz;
  }
  const d = vertexOf(seed, ix + 1, iz + 1, sp, kept);
  return d + (c - d) * (1 - fx) + (b - d) * (1 - fz);
}
