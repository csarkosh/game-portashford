/**
 * Where the mine's scare can happen: three lamps ahead of the player on one straight run of the haulage, for the creature's three places. Any lamp will do, lit or dead (every second one is dead): a dead lamp the creature stands under comes on with it
 * (`lampLight.ts`, `nearestLamps`'s `extra`), so the creature is only ever seen under a lit lamp. The lamps hang 6 m apart, so the run needs about 18 m. The hit's lamp is the nearest lamp 6 to 10 m off and within about 37 degrees of straight ahead; the next lamp
 * beyond it is the nearer place and the one beyond that the far place; the three lie on a line to within half a metre.
 * Nothing here allocates: the three indices are written into the array the caller hands in.
 */

/** Nearest and farthest the hit's lamp may stand from the player, in metres. */
export const HIT_NEAREST = 6;
export const HIT_FARTHEST = 10;
/** How far off the line the middle lamp may lie, in metres. */
export const LINE_TOLERANCE = 0.5;
/** How straight ahead a lamp must be: its distance along the facing, as a share of its distance. */
export const AHEAD = 0.8;

/**
 * Picks the three lamps and writes their indices into `out` (`out[0]` the far one, `out[1]` the nearer, `out[2]` the hit's), returning whether there is such a run. The player stands at (`ex`, `ez`) facing the unit vector (`fx`, `fz`). Of the runs that
 * qualify the one whose hit lamp is nearest is taken.
 */
export function scareStage(lamps: readonly { readonly x: number; readonly y: number; readonly z: number }[], ex: number, ez: number, fx: number, fz: number, out: Int32Array, nearest = HIT_NEAREST, farthest = HIT_FARTHEST): boolean {
  let bestD = 1e9;
  let found = false;
  const count = lamps.length;
  for (let a = 0; a < count; a++) {
    const la = lamps[a] as { readonly x: number; readonly z: number };
    const ax = la.x - ex;
    const az = la.z - ez;
    const da = Math.sqrt(ax * ax + az * az);
    if (da < nearest || da > farthest || da >= bestD) continue;
    if (ax * fx + az * fz <= AHEAD * da) continue;
    // The run goes on from the hit lamp one way along the list or the other.
    for (let step = -2; step <= 2; step += 4) {
      const ib = a + step / 2;
      const ic = a + step;
      if (ib < 0 || ic < 0 || ib >= count || ic >= count) continue;
      const lb = lamps[ib] as { readonly x: number; readonly z: number };
      const lc = lamps[ic] as { readonly x: number; readonly z: number };
      const bx = lb.x - ex;
      const bz = lb.z - ez;
      const cx = lc.x - ex;
      const cz = lc.z - ez;
      const db = Math.sqrt(bx * bx + bz * bz);
      const dc = Math.sqrt(cx * cx + cz * cz);
      if (db <= da || dc <= db) continue;
      if (bx * fx + bz * fz <= AHEAD * db || cx * fx + cz * fz <= AHEAD * dc) continue;
      // The middle lamp's distance from the line through the first and third.
      const lx = lc.x - la.x;
      const lz = lc.z - la.z;
      const ll = Math.sqrt(lx * lx + lz * lz);
      if (ll < 1e-6) continue;
      const off = Math.abs((lb.x - la.x) * lz - (lb.z - la.z) * lx) / ll;
      if (off > LINE_TOLERANCE) continue;
      bestD = da;
      found = true;
      out[0] = ic;
      out[1] = ib;
      out[2] = a;
      break;
    }
  }
  return found;
}
