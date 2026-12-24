/**
 * Where the Low backdrop stands: pure, with no engine import (`purity.test.mjs` keeps it so). A sphere centred on the player's place on the ground plane, its radius beyond the farthest
 * floor cell's centre drawn (`floorShown`: 66 m plus the cell's half diagonal) and the farthest wood cell (40 m on Low), so it hides no cell's centre, no fir and no stone; it does cut the
 * far corners of the floor's farthest cells (their corners are up to a half diagonal farther than the 102.6 m the sphere stands at, a stretch the fog has taken). It reaches far below the floor and far above the tallest fir.
 */
import { FLOOR_CELL, FLOOR_SHOWN } from "./floor.js";
import { BACKDROP_MARGIN } from "./night.js";
import type { Point } from "../../wood/region.js";

/** The sphere's radius, metres. */
export const backdropRadius = (): number => FLOOR_SHOWN + FLOOR_CELL * Math.SQRT1_2 + BACKDROP_MARGIN;

/** The one instance's matrix, column-major: the unit sphere at the player's x and z, on y 0. */
export function backdropMatrix(at: Point, out: Float32Array = new Float32Array(16)): Float32Array {
  out.fill(0);
  out[0] = out[5] = out[10] = out[15] = 1;
  out[12] = at.x;
  out[14] = at.z;
  return out;
}
