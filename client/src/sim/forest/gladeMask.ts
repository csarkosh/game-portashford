/**
 * A glade's feature mask, and the band along the foot paths: the trees shut inside `GLADE_RADIUS` and open again over `GLADE_RAMP`, ground cover shut within `GLADE_CORE` and thinned out to `GLADE_COVER_RADIUS`, loose rock thinned beside it. Pure; asked by the
 * place's mask through a door. Where the point is in no glade's reach, or in the town's, the input mask itself is returned (nothing is allocated); the glade only ever multiplies, never raises.
 */
import type { FeatureMask } from "@csarkosh/engine/sim/features";
import { beyondTown } from "../town/clearing.js";
import { GLADE_R, gladeNear } from "./cells.js";
import { PATH_D, PATH_REACH, pathNear } from "./pathMask.js";
import { TRAIL_D, trailNear } from "./trailhead.js";
import { GLADE_CORE, GLADE_CORE_RAMP, GLADE_COVER, GLADE_COVER_RADIUS, GLADE_LOOSE, GLADE_RADIUS, GLADE_RAMP, PATH_BAND_COVER, PATH_BAND_COVER_RAMP, PATH_BAND_TREE, PATH_BAND_TREE_RAMP, SHELTER_CLEAR, SHELTER_COVER, SHELTER_RAMP } from "./tunables.js";

/** The hit's answer, one object written anew at every hit (see the note on `gladeFeatureMask`). */
const OUT: { tree: number; clutter: number; meadow: number; bare: number; loose: number } = { tree: 1, clutter: 1, meadow: 0, bare: 0, loose: 1 };

/**
 * `mask` with the glade at `(x, z)`, if there is one, laid over it, and then the band along a foot path's curve, if the point is within `PATH_REACH` of one. A hit of either returns `OUT`, one object for every hit, so a hit
 * allocates nothing (measured: 300,000 hits grew the heap 0.001 MB with no minor collection; a fresh object each hit grew it 5.5 MB with 2). That is safe because the engine reads a mask's fields at once and keeps none
 * (`vegetation.ts` `forestDensity`, `clutter.ts` `clutterDensity` and `groundCoverInto`, `beach.ts`), and where `clutterDensity` holds one across a nested `forestDensity` the nested ask is at the same point and writes the
 * same values. A caller that keeps a mask past its next ask must copy it. The input is never `OUT`: nothing hands this stage its own answer; and the fields of the input are all read into locals before `OUT` is written.
 * The trail stage (`trailhead.ts`) is the same: the route's band by the path band's numbers, the shelter's clearing by the glade's. All three stages only multiply, so the result never exceeds the input, and a point in a glade's disc on a path has each factor applied once. A miss of both, or either beyond the town's reach, returns the input itself.
 */
export function gladeFeatureMask(seed: number, x: number, z: number, mask: FeatureMask): FeatureMask {
  let tree = mask.tree;
  let clutter = mask.clutter;
  let meadow = mask.meadow;
  const bare = mask.bare;
  let loose = mask.loose ?? 1;
  let beyond = false;
  let hit = false;
  if (gladeNear(seed, x, z) && beyondTown(seed, x, z)) {
    beyond = true;
    hit = true;
    const d = Math.sqrt(GLADE_R[2] as number);
    let t = d <= GLADE_RADIUS ? 0 : (d - GLADE_RADIUS) / GLADE_RAMP;
    if (t > 1) t = 1;
    t = t * t * t * (t * (t * 6 - 15) + 10);
    let c = d <= GLADE_COVER_RADIUS ? 0 : (d - GLADE_COVER_RADIUS) / (GLADE_RADIUS - GLADE_COVER_RADIUS);
    if (c > 1) c = 1;
    c = c * c * c * (c * (c * 6 - 15) + 10);
    let k = d <= GLADE_CORE ? 0 : (d - GLADE_CORE) / GLADE_CORE_RAMP;
    if (k > 1) k = 1;
    k = k * k * k * (k * (k * 6 - 15) + 10);
    const cover = (GLADE_COVER + (1 - GLADE_COVER) * c) * k;
    loose = loose * (GLADE_LOOSE + (1 - GLADE_LOOSE) * t);
    tree = tree * t;
    clutter = clutter * cover;
    meadow = meadow * cover;
  }
  if (pathNear(seed, x, z) && (beyond || beyondTown(seed, x, z))) {
    hit = true;
    const pd = PATH_D[0] as number;
    let u = pd <= PATH_BAND_TREE ? 0 : (pd - PATH_BAND_TREE) / PATH_BAND_TREE_RAMP;
    if (u > 1) u = 1;
    u = u * u * u * (u * (u * 6 - 15) + 10);
    let v = pd <= PATH_BAND_COVER ? 0 : (pd - PATH_BAND_COVER) / PATH_BAND_COVER_RAMP;
    if (v > 1) v = 1;
    v = v * v * v * (v * (v * 6 - 15) + 10);
    tree = tree * u;
    clutter = clutter * v;
    meadow = meadow * v;
  }
  // The third stage: a trailhead's route from where the graded reach ends (the path band's own numbers) and its shelter's clearing (trees shut to `SHELTER_CLEAR`, cover thinned within `SHELTER_COVER`, as a glade's).
  if (trailNear(seed, x, z) !== null && ((TRAIL_D[0] as number) < PATH_REACH || (TRAIL_D[1] as number) < SHELTER_CLEAR + SHELTER_RAMP || (TRAIL_D[2] as number) < PATH_REACH) && (beyond || beyondTown(seed, x, z))) {
    hit = true;
    // Across the pad's graded reach (from 1 m outside the flat to where the reach ends) only the ground cover is thinned, by the path band's numbers: no tree, loose or ground rule changes there.
    const rd = TRAIL_D[2] as number;
    let rv = rd <= PATH_BAND_COVER ? 0 : (rd - PATH_BAND_COVER) / PATH_BAND_COVER_RAMP;
    if (rv > 1) rv = 1;
    rv = rv * rv * rv * (rv * (rv * 6 - 15) + 10);
    clutter = clutter * rv;
    meadow = meadow * rv;
    const td = TRAIL_D[0] as number;
    let u = td <= PATH_BAND_TREE ? 0 : (td - PATH_BAND_TREE) / PATH_BAND_TREE_RAMP;
    if (u > 1) u = 1;
    u = u * u * u * (u * (u * 6 - 15) + 10);
    let v = td <= PATH_BAND_COVER ? 0 : (td - PATH_BAND_COVER) / PATH_BAND_COVER_RAMP;
    if (v > 1) v = 1;
    v = v * v * v * (v * (v * 6 - 15) + 10);
    const sd = TRAIL_D[1] as number;
    let t = sd <= SHELTER_CLEAR ? 0 : (sd - SHELTER_CLEAR) / SHELTER_RAMP;
    if (t > 1) t = 1;
    t = t * t * t * (t * (t * 6 - 15) + 10);
    let c = sd <= SHELTER_COVER ? 0 : (sd - SHELTER_COVER) / (SHELTER_CLEAR - SHELTER_COVER);
    if (c > 1) c = 1;
    c = c * c * c * (c * (c * 6 - 15) + 10);
    let k = sd <= GLADE_CORE ? 0 : (sd - GLADE_CORE) / GLADE_CORE_RAMP;
    if (k > 1) k = 1;
    k = k * k * k * (k * (k * 6 - 15) + 10);
    const cover = (GLADE_COVER + (1 - GLADE_COVER) * c) * k;
    loose = loose * (GLADE_LOOSE + (1 - GLADE_LOOSE) * t);
    tree = tree * u * t;
    clutter = clutter * v * cover;
    meadow = meadow * v * cover;
  }
  if (!hit) return mask;
  OUT.tree = tree;
  OUT.clutter = clutter;
  OUT.meadow = meadow;
  OUT.bare = bare;
  OUT.loose = loose;
  return OUT;
}
