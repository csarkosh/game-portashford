/**
 * The gravel turnouts along every valley's road inland, as numbers (`sim/valleyStops/`): one record the place spreads into its tunables (`place.ts`), so that two builds whose turnouts differ in the ground, the mask or the
 * surface do not meet. A file of its own, with no import, so that the place can read it without reading the turnouts' code (which reads the town).
 *
 * - `VALLEY_STOP_GEN` 1: the first turnouts. Raise it whenever the same seed would give a turnout in another place, another shape or another ground (a change to a number below, to the candidates' hash, to the fit's rules, to the lot's plane or its blend).
 *
 * The frame is the road's own, as the engine gives it (`inlandRoadFrameAt`): `a` along the road in metres of world x from the lot's upstream end (x grows inland), `b` across from the bed's edge (`ROAD_BED_HALF`) outward on the lot's side.
 * The lot is a trapezoid in (a, b): `LEN` long on the road's edge (b = 0), `DEPTH` deep, its two ends cut back `TAPER` along the road over that depth, level across and on the road's grade along it.
 */
export const VALLEY_STOP_GEN = 1;

/** A cell of the road's x: one turnout at most. The candidates stand in its middle `CELL - 2 * MARGIN` metres, and no cell that begins within `SKIP` m of the road's start has one. */
export const VS_CELL = 2048;
export const VS_MARGIN = 384;
export const VS_SKIP = 600;
export const VS_CANDIDATES = 3;

/** The lot: metres along the road at its edge, out from the bed's edge, and how far each end is cut back over that depth; the blend to the natural ground outside it. */
export const VS_LEN = 32;
export const VS_DEPTH = 13;
export const VS_TAPER = 8;
export const VS_BLEND = 6;

/**
 * The fit: the most the engine's ground (`valleyGroundAt`, before the place's shape) may stand from the road's grade over the lot (m); the river's bed edge and the water's edge are kept this far from the lot (m) and
 * the ground must stand `VS_DRY` over the river's level; the steepest the road's centre line may lean across x and the sharpest it may bend (its second derivative), over the lot and its blend.
 */
export const VS_TOL = 2.5;
export const VS_RIVER_CLEAR = 8;
export const VS_DRY = 0.5;
export const VS_MAX_SLOPE = 0.25;
export const VS_MAX_CURVE = 0.002;

/** What grows near the lot: no tree within `TREE_SHUT` m of it, opening over `TREE_RAMP` more; ground cover and loose rock keep off by theirs. */
export const VS_TREE_SHUT = 3;
export const VS_TREE_RAMP = 5;
export const VS_CLUTTER_SHUT = 0.5;
export const VS_CLUTTER_RAMP = 3.5;

/**
 * What stands on it, in the lot's frame: (a, b) of the bench, the bin and the sign post. The sign stands at the lot's upstream end (the lower x, where traffic that goes inland comes to it first), just outside the lot's cut
 * (the lot is 0.6 m deep at a = 0.35, and the plate's near edge, `VS_SIGN_B - VS_SIGN_HV`, is 1.4 m from the bed's edge), clear of the lot's driving area and more than a metre past the bed.
 */
export const VS_BENCH_A = 12;
export const VS_BENCH_B = 11.6;
export const VS_BIN_A = 20;
export const VS_BIN_B = 11.6;
export const VS_SIGN_A = 0.3;
export const VS_SIGN_B = 2;
/**
 * The sign's knock box, half extents: along the road (the plate's thickness and the post: the plate's faces look along the road, so a driver of either direction reads one) and across it (half the plate's width, 1.2 m: the
 * drawn plate fills it, `turnoutGeometry.ts`).
 */
export const VS_SIGN_HU = 0.1;
export const VS_SIGN_HV = 0.6;

/** The ids of what stands on a turnout: `VS_ID_BASE + 8 * ((k + VS_K_BIAS) * 128 + c) + code` (code 0 the bench, 1 the bin, 2 the sign post), for valleys |k| < `VS_K_BIAS` and cells c < 128: from 2^30 to under 2^30 + 2^21. */
export const VS_ID_BASE = 1 << 30;
export const VS_K_BIAS = 1024;

/** The salts of the one hash stream a turnout is made from: the place of its candidates, and its name. */
export const VS_SALT_PLACE = 0x1f3d5b79;
export const VS_SALT_NAME = 0x2c9277b5;

/** What the turnouts declare of themselves for the level id: spread into the place's tunables (`place.ts`). */
export const VALLEY_STOP_TUNABLES: Readonly<Record<string, number>> = {
  VALLEY_STOP_GEN,
  VS_CELL,
  VS_MARGIN,
  VS_SKIP,
  VS_CANDIDATES,
  VS_LEN,
  VS_DEPTH,
  VS_TAPER,
  VS_BLEND,
  VS_TOL,
  VS_RIVER_CLEAR,
  VS_DRY,
  VS_MAX_SLOPE,
  VS_MAX_CURVE,
  VS_TREE_SHUT,
  VS_TREE_RAMP,
  VS_CLUTTER_SHUT,
  VS_CLUTTER_RAMP,
  VS_BENCH_A,
  VS_BENCH_B,
  VS_BIN_A,
  VS_BIN_B,
  VS_SIGN_A,
  VS_SIGN_B,
  VS_SIGN_HU,
  VS_SIGN_HV,
  VS_ID_BASE,
  VS_K_BIAS,
  VS_SALT_PLACE,
  VS_SALT_NAME,
};
