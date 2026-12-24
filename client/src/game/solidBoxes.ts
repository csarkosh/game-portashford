/**
 * Oriented boxes a walker is held out of, kept apart from the cold open so play's game (`sim.ts`) can hold the walk to them without reaching any of the
 * cold open's files. It knows nothing of what the boxes are: the Ascent's night hands in its cover and clears it with the cold side. It is under
 * `game/`, not `sim/`, because it holds module-level state, which `sim/`'s rules do not allow.
 */
import { HULL_RADIUS } from "../sim/town/hull.js";

/** A box: its centre, its long axis as a unit vector, and its half sizes along and across it. */
export type SolidBox = { readonly x: number; readonly z: number; readonly ux: number; readonly uz: number; readonly halfLong: number; readonly halfWide: number };

/** The boxes the walk is held by: set by the Ascent's night (its cover, `coldOpen/cover.ts`), empty otherwise (so the main game's cold open walks as ever). */
let solids: readonly SolidBox[] = [];
export function setSolids(pieces: readonly SolidBox[]): void { solids = pieces; }

const CLEAR = 1e-6;
const PASSES = 4;

/** Move a hull at `pos` out of the solid pieces, and take from `vel` what points into them, like the town's own walls (`sim/town/solid.ts`). */
export function constrainCover(pos: { x: number; z: number }, vel: { x: number; z: number }): boolean {
  if (!solids.length) return false;
  let any = false;
  for (let pass = 0; pass < PASSES; pass++) {
    let moved = false;
    for (const c of solids) {
      const reach = c.halfLong + c.halfWide + HULL_RADIUS;
      if (Math.abs(pos.x - c.x) > reach || Math.abs(pos.z - c.z) > reach) continue;
      const dx = pos.x - c.x, dz = pos.z - c.z, vx = -c.uz, vz = c.ux;
      const lu = dx * c.ux + dz * c.uz, lv = dx * vx + dz * vz;
      const cu = Math.max(-c.halfLong, Math.min(c.halfLong, lu)), cv = Math.max(-c.halfWide, Math.min(c.halfWide, lv));
      let nu = lu - cu, nv = lv - cv, d = Math.sqrt(nu * nu + nv * nv);
      if (d >= HULL_RADIUS) continue;
      if (d < 1e-9) {
        // The centre is inside: out by the nearest side.
        const du = c.halfLong - Math.abs(lu), dv = c.halfWide - Math.abs(lv);
        if (du < dv) { nu = lu < 0 ? -1 : 1; nv = 0; d = -du; } else { nu = 0; nv = lv < 0 ? -1 : 1; d = -dv; }
      } else { nu /= d; nv /= d; }
      const push = HULL_RADIUS + CLEAR - d;
      const mx = (nu * c.ux + nv * vx) * push, mz = (nu * c.uz + nv * vz) * push;
      pos.x += mx;
      pos.z += mz;
      const nx = nu * c.ux + nv * vx, nz = nu * c.uz + nv * vz, into = vel.x * nx + vel.z * nz;
      if (into < 0) { vel.x -= nx * into; vel.z -= nz * into; }
      moved = any = true;
    }
    if (!moved) break;
  }
  return any;
}
