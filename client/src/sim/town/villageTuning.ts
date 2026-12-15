/**
 * The valleys' villages, as numbers (`sim/villages/`): one record the place spreads into its tunables (`place.ts`), so that two builds whose villages differ in the ground, the mask or the surface do not meet. A file of
 * its own, with no import, so that the place can read it without reading the villages' code (which reads the town).
 *
 * - `VILLAGE_GEN` 1: the first villages (simulation only: where each stands, its buildings' footprints, the ground graded under them, the walls, the signs and lamps). Raise it whenever the same seed would give a village in another
 *   place, with other buildings, another shape or another ground (a change to a number below, to a stream's draws, to the fit's rules, to the plane or its blend).
 * - `VILLAGE_GEN` 2: villages on the coast highway (`VH_*` below, `villages/highway.ts`): a terrace graded to the highway's grade plane on its land side, a single row of buildings facing the highway, a gravel frontage lane.
 *   The valleys' villages are bit for bit as in generation 1 (`test/villages/highway.test.ts`, against digests taken before).
 *
 * The frame is the road's own, as the turnouts' (`valleyStopTuning.ts`): `a` along the road in metres of world x from the village's centre (x grows inland), `b` out from the bed's edge (`ROAD_BED_HALF`) on a side (+1 at the road's +z
 * side, -1 at its -z side). The street is the road itself; lots stand on both sides of it.
 * - `VILLAGE_GEN` 3: a valley village's side street (`VG_STREET_*` below, `villages/record.ts` `sideStreet`): a dead-end gravel street off the road with 4 to 6 houses and two lamps, where the ground allows it.
 * - `VILLAGE_GEN` 4: the mixed coast (`foothill.ts`): a highway village's site reads the ground and the stops' tables, which change in a foothill stretch, so a window gains a village, loses one or has one standing elsewhere or laid differently. A valley village is as it was.
 * - `VILLAGE_GEN` 5 adds settlements along the pass routes and reserves their junctions.
 */
export const VILLAGE_GEN = 5;

/** The beach crossing adds a walking surface, handrails and a gap in
 * the guardrail. Keep that choice in the world identity on every thread.
 * A build without crossings retains the original set of tunables. */
export function villageBeachEnabled(): boolean {
  return import.meta.env?.VITE_HIGHWAY_TOWNS === "1";
}

/** Which valleys: a valley other than the cove's (0) has a village when its hash is under `VG_SHARE`. */
export const VG_SHARE = 0.54;
export const VG_SERVED_SHARE = 0.85;
export const VG_RETRIES = 32;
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
/** The salt of the side street's stream (a village's fourth: the others never change). */
export const VG_SALT_STREET = 0x1c8e5b37;

/**
 * A valley village's side street (`sideStreet` in `villages/record.ts`): it leaves the road at the widest gap of the row within `VG_STREET_WIN` m of the centre, `VG_STREET_W` wide, runs `VG_STREET_L0` to `VG_STREET_L0 + VG_STREET_LD` m
 * straight out along the road's normal and ends in a turnaround `2 * VG_STREET_TURN_HU` long and `2 * VG_STREET_TURN_HV` wide; its mouth is flared `VG_STREET_FLARE` m each side over `VG_STREET_FLARE_L` m. A mouth needs `VG_STREET_CLEAR` m
 * of free road edge beyond the flare. `VG_STREET_PER0` to `VG_STREET_PER0 + 1` houses stand on each side, `VG_STREET_BACK0` to `VG_STREET_BACK0 + VG_STREET_BACK_D` m from the street's edge, none nearer the road than `VG_STREET_FIRST` m along the street
 * and none farther than `VG_STREET_PAST` m past its end; a house is moved on by `VG_STREET_STEP` m until it clears the row, the aprons, the strips and the others. Lamps: at the mouth `VG_STREET_LAMP_IN` m along and `VG_STREET_LAMP_OUT` m
 * outside the flare, and in the turnaround. No village has more than `VG_MAX_BUILDINGS` buildings (the id has room for 32).
 */
export const VG_STREET_W = 6.5;
export const VG_STREET_L0 = 45;
export const VG_STREET_LD = 20;
export const VG_STREET_WIN = 60;
export const VG_STREET_FLARE = 2.5;
export const VG_STREET_FLARE_L = 3;
export const VG_STREET_CLEAR = 1.5;
export const VG_STREET_TURN_HU = 5;
export const VG_STREET_TURN_HV = 5.5;
export const VG_STREET_PER0 = 2;
export const VG_STREET_BACK0 = 6;
export const VG_STREET_BACK_D = 4;
export const VG_STREET_FIRST = 9;
/** A house's footprint keeps this far (m) from the street's gravel, so that its front strip (3 m) has none. */
export const VG_STREET_YARD = 3.5;
export const VG_STREET_PAST = 8;
export const VG_STREET_STEP = 2;
export const VG_STREET_LAMP_IN = 2;
export const VG_STREET_LAMP_OUT = 0.5;
export const VG_MAX_BUILDINGS = 32;

/**
 * Villages on the coast highway (`villages/highway.ts`), in the highway's own frame: z along, `u` metres inland of the centre line `roadCenterX(z)` (the engine's offset: across in x). The highway is cut into windows of `VH_WINDOW` m of z (the far
 * windows' lattice, `FAR_LENGTH`); a window has a village when a hash is under `VH_SHARE` and a site fits.
 * Where: `VH_CANDIDATES` hashed starts at least `VH_EDGE` m from the window's edges, a length `VH_LEN0` to `VH_LEN0 + VH_LEN_D`; every `VH_STEP` m along and at `VH_US` m inland the ground less the grade is from `-VH_FILL` to `VH_CUT` and dry
 * (`VH_WET`); the grade leans at most `VH_GRADE` and the centre line bends at most `VH_CURVE` (the turnouts' and the valley villages': 0.002, a radius of 500 m; the highway wobbles to 1 / 340); the stretch and `VH_CLEAR_TOWN` m either side clear of the town's reach and the cove, of every bridge `VH_CLEAR_BRIDGE` m past each
 * end and of every valley road's join `VH_CLEAR_JOIN` m (the engine's pad of the bend cuts there); `VH_CLEAR_STOP` m from every stop's pad, mouths and sign ahead; the face behind (u from `VH_FLAT` out) has to close within `VH_BLEND_MAX` m.
 * The terrace: the highway's grade plane level across from the bed's edge to `VH_FLAT` m inland over the length, easing to the land at each end over `VH_END` m (more where the cut is deeper) and behind over `VH_BLEND_K` x the cut (at least
 * `VH_BLEND_MIN`), nodes every `VH_NODE` m of z.
 */
export const VH_WINDOW = 8192;
export const VH_SHARE = 1.0;
export const VH_CANDIDATES = 48;
export const VH_EDGE = 600;
export const VH_LEN0 = 150;
export const VH_LEN_D = 110;
export const VH_STEP = 8;
export const VH_US: readonly number[] = [12, 17, 22, 27, 32];
export const VH_CUT = 15;
export const VH_FILL = 4;
export const VH_WET = 0.4;
export const VH_GRADE = 0.05;
export const VH_CURVE = 0.01;
export const VH_CLEAR_TOWN = 60;
export const VH_CLEAR_BRIDGE = 60;
export const VH_CLEAR_JOIN = 292;
export const VH_CLEAR_STOP = 30;
export const VH_FLAT = 32;
export const VH_END = 12;
export const VH_BLEND_MIN = 6;
export const VH_BLEND_K = 1.1;
export const VH_BLEND_MAX = 18;
export const VH_BLEND_STEP = 2;
export const VH_NODE = 4;
export const VH_FACE_MARGIN = 40;
/** The row: the gravel lane `VH_LANE_LO` to `VH_LANE_HI` inland, fronts at `VH_FRONT0` to `VH_FRONT0 + VH_FRONT_D`, a building keeps `VH_BACK_CLEAR` m from the terrace's back edge, `VH_APART` from the next. */
export const VH_LANE_LO = 11;
export const VH_LANE_HI = 17;
export const VH_FRONT0 = 19.5;
export const VH_FRONT_D = 1.5;
export const VH_BACK_CLEAR = 2;
export const VH_APART = 4;
export const VH_BUILDINGS0 = 6;
export const VH_BUILDINGS_D = 5;
export const VH_LOT_W0 = 22;
export const VH_LOT_DW = 8;
export const VH_STRIP = 16;
/** The signs `VH_SIGN_IN` m inland of the bed's edge, `VH_SIGN_OUT` m of z past the village's ends (past the taper), `VH_POLE_SIGN` m from a pole at least; the lamps `VH_LAMPS0` to `VH_LAMPS0 + 2` of them at `VH_LAMP_U` inland, `VH_POLE_LAMP` m from a pole. */
export const VH_SIGN_IN = 2.5;
export const VH_SIGN_OUT = 20;
export const VH_POLE_SIGN = 3;
export const VH_LAMPS0 = 3;
export const VH_LAMP_U = 10.2;
export const VH_POLE_LAMP = 4;
/** A highway village's `k`: `VH_K0 + window` (far from any valley's), its items' ids `VG_ID_BASE + 64 * (window + VG_K_BIAS) + VH_ID_CODE + code`: in the codes a valley's block leaves unused (a valley's are 0 to 8). */
export const VH_K0 = 1 << 20;
export const VH_ID_CODE = 16;
/** The salts of a highway village's streams: its place, its layout, its names. */
export const VH_SALT_PLACE = 0x2e7a91c3;
export const VH_SALT_LAYOUT = 0x4b6d3f85;
export const VH_SALT_NAME = 0x6c18e2d7;
export const VH_SALT_SITE = 0x1f93b5a9;

/** What the villages declare of themselves for the level id: spread into the place's tunables (`place.ts`). */
export const VILLAGE_TUNABLES: Readonly<Record<string, number>> = {
  VILLAGE_GEN,
  ...(villageBeachEnabled() ? { VH_BEACH_ACCESS: 1 } : {}),
  VG_SHARE,
  VG_SERVED_SHARE,
  VG_RETRIES,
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
  VG_SALT_STREET,
  VG_STREET_W,
  VG_STREET_L0,
  VG_STREET_LD,
  VG_STREET_WIN,
  VG_STREET_FLARE,
  VG_STREET_FLARE_L,
  VG_STREET_CLEAR,
  VG_STREET_TURN_HU,
  VG_STREET_TURN_HV,
  VG_STREET_PER0,
  VG_STREET_BACK0,
  VG_STREET_BACK_D,
  VG_STREET_FIRST,
  VG_STREET_YARD,
  VG_STREET_PAST,
  VG_STREET_STEP,
  VG_STREET_LAMP_IN,
  VG_STREET_LAMP_OUT,
  VG_MAX_BUILDINGS,
  VH_WINDOW,
  VH_SHARE,
  VH_CANDIDATES,
  VH_EDGE,
  VH_LEN0,
  VH_LEN_D,
  VH_STEP,
  VH_CUT,
  VH_FILL,
  VH_WET,
  VH_GRADE,
  VH_CURVE,
  VH_CLEAR_TOWN,
  VH_CLEAR_BRIDGE,
  VH_CLEAR_JOIN,
  VH_CLEAR_STOP,
  VH_FLAT,
  VH_END,
  VH_BLEND_MIN,
  VH_BLEND_K,
  VH_BLEND_MAX,
  VH_BLEND_STEP,
  VH_NODE,
  VH_FACE_MARGIN,
  VH_LANE_LO,
  VH_LANE_HI,
  VH_FRONT0,
  VH_FRONT_D,
  VH_BACK_CLEAR,
  VH_APART,
  VH_BUILDINGS0,
  VH_BUILDINGS_D,
  VH_LOT_W0,
  VH_LOT_DW,
  VH_STRIP,
  VH_SIGN_IN,
  VH_SIGN_OUT,
  VH_POLE_SIGN,
  VH_LAMPS0,
  VH_LAMP_U,
  VH_POLE_LAMP,
  VH_K0,
  VH_ID_CODE,
  VH_SALT_PLACE,
  VH_SALT_LAYOUT,
  VH_SALT_NAME,
  VH_SALT_SITE,
  VH_US_0: VH_US[0] as number,
  VH_US_1: VH_US[1] as number,
  VH_US_2: VH_US[2] as number,
  VH_US_3: VH_US[3] as number,
  VH_US_4: VH_US[4] as number,
};
