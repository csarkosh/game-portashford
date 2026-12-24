/**
 * Where the ground mist's bands stand: pure, from the world's seed (its own stream, `KIND.glade` with `MIST_SALT`), no clock and no random number.
 * Candidates lie on a jittered grid over the whole world, none inside the church's own ground (the wall's circle and a margin); each frame the
 * `capped` nearest to the eye are drawn (`mist.ts`).
 */
import type { Point } from "../../wood/region.js";
import { KIND, stream } from "../../wood/world/rand.js";
import type { World } from "../../wood/world/types.js";
import { MIST } from "./night.js";

/** The salt of the mist's stream, apart from every other draw on `KIND.glade` (the tracks' is 7301). */
export const MIST_SALT = 9157;
/** The grid's side, metres: about one band in each. */
const CELL = 16;
/** How far past the church's wall no band stands, metres. */
export const CHURCH_CLEAR = 3;

/** A band: its centre on the ground, its yaw (radians), its width in metres, its height in metres (to 2.4), its own phase for the drifting texture. */
export type Band = { x: number; z: number; yaw: number; width: number; height: number; phase: number };

const bandsOf = new WeakMap<World, Band[]>();

/** Every band of the world, in a fixed order. */
export function mistBands(world: World): Band[] {
  const known = bandsOf.get(world);
  if (known !== undefined) return known;
  const next = stream(world.seed, KIND.glade, MIST_SALT);
  const reach = world.radius;
  const list: Band[] = [];
  const n = Math.ceil(reach / CELL);
  for (let i = -n; i <= n; i++) {
    for (let j = -n; j <= n; j++) {
      // Every draw is made for every cell, kept or not, so a cell's band does not depend on its neighbours' being kept.
      const jx = next(), jz = next(), yaw = next() * Math.PI, w = next(), h = next(), phase = next(), keep = next();
      const x = world.tower.x + (i + jx) * CELL, z = world.tower.z + (j + jz) * CELL;
      const d = Math.hypot(x - world.tower.x, z - world.tower.z);
      if (d > reach || d < world.wall + CHURCH_CLEAR) continue;
      // A band in two cells (the mist lies in drifts, not on a lattice).
      if (keep < 0.45) continue;
      list.push({ x, z, yaw, width: MIST.width * (0.7 + 0.8 * w), height: MIST.height * (0.55 + 0.45 * h), phase: phase * 100 });
    }
  }
  bandsOf.set(world, list);
  return list;
}

/** The nearest `cap` bands within `MIST.reach` of `p`, nearest first (ties by their order in the list). */
export function nearestBands(bands: readonly Band[], p: Point, cap: number): Band[] {
  const r2 = MIST.reach * MIST.reach;
  const scored: { b: Band; d: number; i: number }[] = [];
  bands.forEach((b, i) => {
    const d = (b.x - p.x) ** 2 + (b.z - p.z) ** 2;
    if (d <= r2) scored.push({ b, d, i });
  });
  scored.sort((a, c) => a.d - c.d || a.i - c.i);
  return scored.slice(0, cap).map((s) => s.b);
}
