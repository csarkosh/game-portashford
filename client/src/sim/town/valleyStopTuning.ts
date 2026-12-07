/**
 * The gravel turnouts along every valley's road inland, as numbers (`sim/valleyStops/`): one record the place spreads into its tunables (`place.ts`), so that two builds whose turnouts differ in the ground, the mask or the
 * surface do not meet. A file of its own, with no import, so that the place can read it without reading the turnouts' code (which reads the town).
 *
 * - `VALLEY_STOP_GEN` 1: the first turnouts. Raise it whenever the same seed would give a turnout in another place, another shape or another ground (a change to a number below, to the candidates' hash, to the fit's rules, to the lot's plane or its blend).
 * - `VALLEY_STOP_GEN` 2: a stop has a kind: 0 the turnout (as in 1), 1 a picnic ground (the lot, and a graded grass apron behind it holding three picnic tables the car cannot pass), 2 a river trail (the lot on the river's side of the road, a foot path
 *   over the natural ground to the river's bank, a bench at its end and a marker at its head); chosen from the cell's hash.
 *
 * - `VALLEY_STOP_GEN` 3: a cell that a valley's village covers (`villages/`, `VILLAGE_GEN`) has no turnout; every other cell's is as in 2, bit for bit.
 *
 * The frame is the road's own, as the engine gives it (`inlandRoadFrameAt`): `a` along the road in metres of world x from the lot's upstream end (x grows inland), `b` across from the bed's edge (`ROAD_BED_HALF`) outward on the lot's side.
 * The lot is a trapezoid in (a, b): `LEN` long on the road's edge (b = 0), `DEPTH` deep, its two ends cut back `TAPER` along the road over that depth, level across and on the road's grade along it.
 */
export const VALLEY_STOP_GEN = 3;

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

/**
 * The kinds (`record.ts`, `kind`): 0 a turnout, 1 a picnic ground, 2 a river trail. A cell's draw (`turnoutHash`, index `VS_DRAW_I`, as a fraction of 1) under `VS_TRAIL_SHARE` asks for a trail, under `VS_TRAIL_SHARE + VS_PICNIC_SHARE`
 * for a picnic ground; where the asked kind does not fit, the cell has the plain turnout.
 */
export const VS_DRAW_I = 4;
export const VS_TRAIL_SHARE = 0.25;
export const VS_PICNIC_SHARE = 0.25;

/**
 * The picnic ground's apron, in the lot's frame: a rectangle from `VS_APRON_A0` to `VS_APRON_A1` along the road and `VS_APRON_DEEP` m past the lot's back edge (b from `VS_DEPTH` to `VS_DEPTH + VS_APRON_DEEP`), graded to the lot's plane,
 * with the lot's own blend beyond. Its three tables stand at `VS_TABLE_A`, a hashed (`VS_TABLE_I`) `VS_TABLE_JIT` m either way across about `VS_TABLE_B`, each turned by a hashed tangent of up to `VS_TABLE_TURN` from the road's line;
 * a table's wall is the park's table box (`TABLE_LENGTH` 2.4 by `TABLE_WIDTH` 1.9), half along its long axis and half across.
 */
export const VS_APRON_A0 = 4;
export const VS_APRON_A1 = 28;
export const VS_APRON_DEEP = 9;
export const VS_TABLES = 3;
export const VS_TABLE_A0 = 8;
export const VS_TABLE_DA = 8;
export const VS_TABLE_B = 17.5;
export const VS_TABLE_JIT = 1.2;
export const VS_TABLE_TURN = 0.18;
export const VS_TABLE_HU = 1.2;
export const VS_TABLE_HV = 0.95;
export const VS_TABLE_I = 5;

/**
 * The river trail: its lot is placed at the x of the cell (searched every `VS_PATH_SCAN` m of the candidates' span) whose river is nearest, the `VS_PATH_TRIES` nearest tried; the path leaves the lot's back edge at `VS_PATH_A` along it,
 * walked over the natural ground with a node every `VS_PATH_STEP` m, swaying across (in x) by up to `VS_PATH_SWAY` m (a smooth hashed noise, `VS_PATH_I`, of lattice `VS_PATH_WAVE` m), to end `VS_PATH_STOP` m short of the first ground at or
 * under the water's level + `VS_PATH_WET`. It is taken only at `VS_PATH_MIN` to `VS_PATH_MAX` m long, with no step rising more than `VS_PATH_CLIMB` m (a walker's) or falling more than `VS_PATH_DROP` m (the river banks fall 0.5 to 0.7 in a step: a walker descends them), a metre or more past the road's bed and in the valley's strip. The mask shuts
 * trees within `VS_PATH_TREE_SHUT` m of it (opening over `VS_PATH_TREE_RAMP`) and ground cover within `VS_PATH_CLUTTER_SHUT` (over `VS_PATH_CLUTTER_RAMP`). The far bench stands at its end; the marker post at the lot's back edge,
 * `VS_MARK_A`, `VS_MARK_B` in the lot's frame.
 */
export const VS_PATH_SCAN = 16;
export const VS_PATH_TRIES = 6;
export const VS_PATH_A = 16;
export const VS_PATH_STEP = 2;
export const VS_PATH_SWAY = 3;
export const VS_PATH_WAVE = 16;
export const VS_PATH_STOP = 1.5;
export const VS_PATH_WET = 0.3;
export const VS_PATH_MIN = 60;
export const VS_PATH_MAX = 160;
export const VS_PATH_CLIMB = 0.5;
export const VS_PATH_DROP = 1;
export const VS_PATH_I = 6;
export const VS_PATH_TREE_SHUT = 1.2;
export const VS_PATH_TREE_RAMP = 1.8;
export const VS_PATH_CLUTTER_SHUT = 0.6;
export const VS_PATH_CLUTTER_RAMP = 1.4;
export const VS_MARK_A = 17.8;
export const VS_MARK_B = 12.2;

/** The ids of what stands on a turnout: `VS_ID_BASE + 8 * ((k + VS_K_BIAS) * 128 + c) + code` (code 0 the bench, 1 the bin, 2 the sign post, 3 a river trail's far bench; 4 to 7 free), for valleys |k| < `VS_K_BIAS` and cells c < 128: from 2^30 to under 2^30 + 2^21. */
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
  VS_DRAW_I,
  VS_TRAIL_SHARE,
  VS_PICNIC_SHARE,
  VS_APRON_A0,
  VS_APRON_A1,
  VS_APRON_DEEP,
  VS_TABLES,
  VS_TABLE_A0,
  VS_TABLE_DA,
  VS_TABLE_B,
  VS_TABLE_JIT,
  VS_TABLE_TURN,
  VS_TABLE_HU,
  VS_TABLE_HV,
  VS_TABLE_I,
  VS_PATH_SCAN,
  VS_PATH_TRIES,
  VS_PATH_A,
  VS_PATH_STEP,
  VS_PATH_SWAY,
  VS_PATH_WAVE,
  VS_PATH_STOP,
  VS_PATH_WET,
  VS_PATH_MIN,
  VS_PATH_MAX,
  VS_PATH_CLIMB,
  VS_PATH_DROP,
  VS_PATH_I,
  VS_PATH_TREE_SHUT,
  VS_PATH_TREE_RAMP,
  VS_PATH_CLUTTER_SHUT,
  VS_PATH_CLUTTER_RAMP,
  VS_MARK_A,
  VS_MARK_B,
  VS_ID_BASE,
  VS_K_BIAS,
  VS_SALT_PLACE,
  VS_SALT_NAME,
};
