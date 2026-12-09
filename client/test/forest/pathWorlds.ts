/** The foot paths of a few worlds for the strip's and the clutter's tests: every piece of every link in cells i 0..7, j -8..7, cut into chunks as the stream cuts them, made once for the file. */
import "../../src/terrain.js";
import { LINK_EAST, LINK_NORTH, linkIn } from "../../src/sim/forest/path.js";
import { pathChunks } from "../../src/game/forest/pathGeometry.js";
import { routeLink, type PathPiece } from "../../src/game/forest/pathRoute.js";

export type PathChunk = { readonly seed: number; readonly piece: PathPiece; readonly from: number; readonly to: number };

/** The world the owner plays in, and a few more. */
export const PATH_SEEDS: readonly number[] = [-140166046, 20261121, 424242, 99];

const KEPT = new Map<number, PathChunk[]>();

export function chunksOf(seed: number): PathChunk[] {
  const hit = KEPT.get(seed);
  if (hit !== undefined) return hit;
  const out: PathChunk[] = [];
  for (let i = 0; i < 8; i++) for (let j = -8; j < 8; j++) for (const kind of [LINK_EAST, LINK_NORTH]) {
    if (!linkIn(seed, i, j, kind)) continue;
    for (const piece of routeLink(seed, i, j, kind).pieces) {
      const at = pathChunks(piece);
      for (let c = 0; c + 1 < at.length; c++) out.push({ seed, piece, from: at[c] as number, to: at[c + 1] as number });
    }
  }
  KEPT.set(seed, out);
  return out;
}

export const metres = (c: PathChunk): number => {
  let s = 0;
  for (let k = c.from + 1; k <= c.to; k++) s += Math.hypot((c.piece.xs[k] as number) - (c.piece.xs[k - 1] as number), (c.piece.zs[k] as number) - (c.piece.zs[k - 1] as number));
  return s;
};
