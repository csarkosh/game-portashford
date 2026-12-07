/**
 * The valleys' villages, as numbers (`sim/villages/`): one record the place spreads into its tunables (`place.ts`), so that two builds whose villages differ in the ground, the mask or the surface do not meet. A file of
 * its own, with no import, so that the place can read it without reading the villages' code (which reads the town).
 *
 * - `VILLAGE_GEN` 1: the first villages (simulation only: where each stands, its buildings' footprints, the ground graded under them, the walls, the signs and lamps). Raise it whenever the same seed would give a village in another
 *   place, with other buildings, another shape or another ground (a change to a number below, to a stream's draws, to the fit's rules, to the plane or its blend).
 *
 * The frame is the road's own, as the turnouts' (`valleyStopTuning.ts`): `a` along the road in metres of world x from the village's centre (x grows inland), `b` out from the bed's edge (`ROAD_BED_HALF`) on a side (+1 at the road's +z
 * side, -1 at its -z side). The street is the road itself; lots stand on both sides of it.
 */
export const VILLAGE_GEN = 1;

/** Which valleys: a valley other than the cove's (0) has a village when its hash is under `VG_SHARE`. */
export const VG_SHARE = 0.5;
/** Where: up to `VG_CANDIDATES` hashed centres, each `VG_FROM` to `VG_TO` m of x past the road's start. */
export const VG_CANDIDATES = 12;
export const VG_FROM = 3000;
export const VG_TO = 12000;

/**
 * The fit, over `VG_REACH` m either way along the road from a candidate centre on a grid of `VG_STEP` m, on both sides at `VG_OUT` m out from the bed's edge: the engine's ground (before the place's shape) within `VG_TOL` of the road's grade,
 * `VG_DRY` over the river's level and `VG_RIVER_CLEAR` clear of its bed's edge; the road's lean and bend within the turnouts' (`VS_MAX_SLOPE`, `VS_MAX_CURVE`).
 */
export const VG_REACH = 150;
export const VG_STEP = 10;
export const VG_TOL = 3;
export const VG_DRY = 2.5;
export const VG_RIVER_CLEAR = 12;
export const VG_MAX_SLOPE = 0.25;
export const VG_MAX_CURVE = 0.002;
export const VG_OUT0 = 12;
export const VG_OUT1 = 26;
export const VG_OUT2 = 40;

/** The village's extent along the road: lots from `-VG_SPAN` to `VG_SPAN`; the signs at `VG_SIGN_A`; its record covers `VG_HALF` either way (the road's tables, the turnouts' cells it covers). */
export const VG_SPAN = 130;
export const VG_SIGN_A = 170;
export const VG_HALF = 200;
/** A side's lots: `VG_LOTS0` to `VG_LOTS0 + 2` of them, each `VG_LOT_W0` to `VG_LOT_W0 + VG_LOT_DW` m of frontage, `VG_LOT_DEEP` deep; empty ones: 1 or 2 of all. */
export const VG_LOTS0 = 6;
export const VG_LOT_W0 = 22;
export const VG_LOT_DW = 8;
export const VG_LOT_DEEP = 30;
/** A building stands back `VG_BACK0` to `VG_BACK0 + VG_BACK_D` m from the bed's edge (a shop, cafe or bar `VG_BACK_SHOP` to the same top, with a parking strip of `VG_PARK` m before it); it keeps `VG_SIDE_GAP` m of its lot's frontage free each side, and `VG_BED_CLEAR` m from the bed. */
export const VG_BACK0 = 6;
export const VG_BACK_D = 4;
export const VG_BACK_SHOP = 7;
export const VG_SIDE_GAP = 3;
export const VG_BED_CLEAR = 5;
export const VG_APART = 4;
export const VG_PARK = 6;
/** Footprints (m): a house `VG_HOUSE_L0` + `VG_HOUSE_DL` along by `VG_HOUSE_W0` + `VG_HOUSE_DW` deep; a shop (store or cafe) and the bar likewise. */
export const VG_HOUSE_L0 = 8;
export const VG_HOUSE_DL = 4;
export const VG_HOUSE_W0 = 7;
export const VG_HOUSE_DW = 3;
export const VG_SHOP_L0 = 12;
export const VG_SHOP_DL = 4;
export const VG_SHOP_W0 = 10;
export const VG_SHOP_DW = 2;
export const VG_BAR_L0 = 12;
export const VG_BAR_DL = 4;
export const VG_BAR_W0 = 10;
export const VG_BAR_DW = 2;

/** The ground: the apron round a building (m), the front path's width and what the ground takes round it, the blend to the natural ground (m). */
export const VG_APRON = 3;
export const VG_PATH_W = 1.2;
export const VG_PATH_PAD = 0.8;
export const VG_BLEND = 6;

/** The mask: clutter shut within `VG_CLUTTER_SHUT` m of a building's footprint (opening over `VG_CLUTTER_RAMP`), of a parking strip within 0 (over the ramp), and of a front path's band `VG_PATH_BAND` wide; trees shut within `VG_TREE_SHUT` m of a building (over `VG_TREE_RAMP`) and `VG_PARK_TREE_SHUT` m of a strip. */
export const VG_CLUTTER_SHUT = 2;
export const VG_CLUTTER_RAMP = 2;
export const VG_PATH_BAND = 1.5;
export const VG_PATH_RAMP = 1;
export const VG_TREE_SHUT = 8;
export const VG_TREE_RAMP = 4;
export const VG_PARK_TREE_SHUT = 3;

/** The speed limit (m/s) in the village (its centre either way `VG_LIMIT_HALF`), and the length over which it eases to the road's own at each end. */
export const VG_LIMIT = 12;
export const VG_LIMIT_HALF = 180;
export const VG_LIMIT_EASE = 80;
/** How far from the road's centre (m) the limit is held. */
export const VG_LIMIT_ACROSS = 40;

/** The lamps: `VG_LAMPS0` to `VG_LAMPS0 + 2` of them over `VG_LAMP_SPAN` either way of the centre, `VG_LAMP_OUT` m out from the bed's edge; the end signs `VG_SIGN_OUT` m out; the junction sign `VG_JUNCTION_A` m of x past the road's start (past the join's deck, `JOIN_LEN` 36, and the bridge's end), its middle `VG_JUNCTION_OUT` m out from the bed's edge on the driver's right (the plate is 3.2 m wide: its near edge stands 2 m or more off the bed). */
export const VG_LAMPS0 = 4;
export const VG_LAMP_SPAN = 120;
export const VG_LAMP_OUT = 3;
export const VG_SIGN_OUT = 2;
export const VG_JUNCTION_A = 45;
export const VG_JUNCTION_OUT = 3.8;
/** The knock boxes' half extents (m) of an end sign's plate (along the road, across it) and of a lamp post's radius. */
export const VG_SIGN_HU = 0.1;
export const VG_SIGN_HV = 0.6;
export const VG_LAMP_R = 0.1;

/** The ids of what stands in a village: `VG_ID_BASE + 64 * (k + VG_K_BIAS) + code` (0 and 1 the end signs, 2 to 7 the lamps, 8 the junction sign): from 2^30 + 2^22 to under 2^30 + 2^22 + 2^17, above the turnouts' (under 2^30 + 2^21). */
export const VG_ID_BASE = (1 << 30) + (1 << 22);
export const VG_K_BIAS = 1024;

/** The salts of the village's three streams: its place, its layout, its names. */
export const VG_SALT_PLACE = 0x3b9c5a21;
export const VG_SALT_LAYOUT = 0x5d1f7e43;
export const VG_SALT_NAME = 0x7a2b9c65;

/** What the villages declare of themselves for the level id: spread into the place's tunables (`place.ts`). */
export const VILLAGE_TUNABLES: Readonly<Record<string, number>> = {
  VILLAGE_GEN,
  VG_SHARE,
  VG_CANDIDATES,
  VG_FROM,
  VG_TO,
  VG_REACH,
  VG_STEP,
  VG_TOL,
  VG_DRY,
  VG_RIVER_CLEAR,
  VG_MAX_SLOPE,
  VG_MAX_CURVE,
  VG_OUT0,
  VG_OUT1,
  VG_OUT2,
  VG_SPAN,
  VG_SIGN_A,
  VG_HALF,
  VG_LOTS0,
  VG_LOT_W0,
  VG_LOT_DW,
  VG_LOT_DEEP,
  VG_BACK0,
  VG_BACK_D,
  VG_BACK_SHOP,
  VG_SIDE_GAP,
  VG_BED_CLEAR,
  VG_APART,
  VG_PARK,
  VG_HOUSE_L0,
  VG_HOUSE_DL,
  VG_HOUSE_W0,
  VG_HOUSE_DW,
  VG_SHOP_L0,
  VG_SHOP_DL,
  VG_SHOP_W0,
  VG_SHOP_DW,
  VG_BAR_L0,
  VG_BAR_DL,
  VG_BAR_W0,
  VG_BAR_DW,
  VG_APRON,
  VG_PATH_W,
  VG_PATH_PAD,
  VG_BLEND,
  VG_CLUTTER_SHUT,
  VG_CLUTTER_RAMP,
  VG_PATH_BAND,
  VG_PATH_RAMP,
  VG_TREE_SHUT,
  VG_TREE_RAMP,
  VG_PARK_TREE_SHUT,
  VG_LIMIT,
  VG_LIMIT_HALF,
  VG_LIMIT_EASE,
  VG_LIMIT_ACROSS,
  VG_LAMPS0,
  VG_LAMP_SPAN,
  VG_LAMP_OUT,
  VG_SIGN_OUT,
  VG_JUNCTION_A,
  VG_JUNCTION_OUT,
  VG_SIGN_HU,
  VG_SIGN_HV,
  VG_LAMP_R,
  VG_ID_BASE,
  VG_K_BIAS,
  VG_SALT_PLACE,
  VG_SALT_LAYOUT,
  VG_SALT_NAME,
};
