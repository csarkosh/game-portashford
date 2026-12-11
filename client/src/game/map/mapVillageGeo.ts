/**
 * A village up close, as the map draws and routes it: the footprints of its buildings (shops apart from houses), the gravel lane of a highway village or the side street of a valley village as street segments, and the three shops' doors, each with the way
 * from the door to the road (`shopsOf`). Made from a village's record (`sim/villages/record.ts`) and nothing else, pure, and cached by village: the drawing keeps a village's geometry only while the village is near, and the shops' doors are kept as long as the record is.
 *
 * - **Made in slices** (`villageJob`): each step does at most `VILLAGE_STEP` units of work (a unit is a sample of a lane, a building, or three for a shop's door), the coast chunk's `STEP_BUDGET`, and the last gives the same geometry `villageGeo` makes whole.
 * - **The valley's road is not here**: the main street of a valley village is the valley's road, which the coast layer draws. The side street starts at the road's edge.
 * - **A shop's door** is the point `arriveOut` puts a player at, 0.9 m in front of the door (the rooms' own: `sim/inside/villageRooms.ts`), made from the same front frame and bays (`shopFrame.ts`), so a pin stands where the room's door is. A building too shallow for its room has none.
 */
import { ARRIVE_OUT } from "../../sim/inside/rooms.js";
import { STORE_DEPTH_MIN } from "../../sim/inside/designs/store.js";
import { VILLAGE_PLACE } from "../../sim/inside/villageRooms.js";
import { VG_STREET_W, VH_LANE_HI, VH_LANE_LO } from "../../sim/town/villageTuning.js";
import {
  B_HU, B_HV, B_ID, B_KIND, B_UX, B_UZ, B_X, B_Z, BUILDING_STRIDE, KIND_BAR, KIND_CAFE, KIND_STORE, PATH_STRIDE, SITE_HIGHWAY, highwayCentreAt, villageCentreAt, type Village,
} from "../../sim/villages/record.js";
import { buildingOf, planIdOf, recordOf, shopOpening } from "../../sim/villages/shopFrame.js";
import { STEP_BUDGET } from "./mapCoast.js";
import { ALLEY, STREET, type Poly, type Seg } from "./mapData.js";
import { MAP_BAR_NAME, MAP_CAFE_NAME, MAP_STORE_NAME } from "../words.js";

/** The most work one step of a village's making does, in units: a coast chunk's `STEP_BUDGET`. */
export const VILLAGE_STEP = STEP_BUDGET;
/** A lane is cut into pieces this long, metres. */
const LANE_PIECE = 16;

export type ShopKind = "store" | "cafe" | "bar";

/** Where on a road a way meets it: the highway at a z, or a valley's road at an x. */
export type Joint = { readonly kind: "hw"; readonly z: number } | { readonly kind: "valley"; readonly k: number; readonly x: number };

export type VillageShop = {
  readonly kind: ShopKind;
  /** The room's id (`VILLAGE_PLACE + B_ID`): what a destination holds. */
  readonly place: number;
  /** The word the shop is called by (the game's, before it is said in the player's language). */
  readonly name: string;
  /** The point in the street at its door. */
  readonly x: number;
  readonly z: number;
  /** The way from the door to the road, x, z pairs from the door point to the road's centre, and where it meets it. */
  readonly tail: readonly number[];
  readonly joint: Joint;
};

export type VillageGeo = {
  readonly village: Village;
  /** The houses' footprints, and the shops'. */
  readonly houses: readonly Poly[];
  readonly shopFootprints: readonly Poly[];
  /** The lane or the side street as street segments. */
  readonly ways: readonly Seg[];
  readonly shops: readonly VillageShop[];
};

const SHOP_WORDS: Readonly<Record<ShopKind, string>> = { store: MAP_STORE_NAME, cafe: MAP_CAFE_NAME, bar: MAP_BAR_NAME };

const SHOPS = new WeakMap<Village, readonly VillageShop[]>();

function kindOf(code: number): ShopKind | null {
  return code === KIND_STORE ? "store" : code === KIND_CAFE ? "cafe" : code === KIND_BAR ? "bar" : null;
}

/** The shops of a village (those with a room), made on first asking and kept with the record. */
export function shopsOf(v: Village): readonly VillageShop[] {
  let s = SHOPS.get(v);
  if (s === undefined) {
    s = makeShops(v);
    SHOPS.set(v, s);
  }
  return s;
}

function pathOf(v: Village, index: number): number {
  for (let p = 0; p < v.pathCount; p++) if (v.paths[p * PATH_STRIDE] === index) return p;
  return -1;
}

function shopAt(v: Village, i: number): VillageShop | null {
  const kind = kindOf(v.buildings[i * BUILDING_STRIDE + B_KIND] as number);
  if (kind === null) return null;
  const r = recordOf(v, i);
  const b = buildingOf(r, planIdOf(r));
  const { frame: fr, geo } = shopOpening(b, r.seed);
  // A building too shallow for its room has none (`villageRooms.ts` `make`).
  if (fr.depth - 1 < (kind === "bar" ? 8 : kind === "store" ? STORE_DEPTH_MIN : 7.5)) return null;
  const x = fr.origin.x + fr.t.x * geo.door.s + fr.n.x * ARRIVE_OUT;
  const z = fr.origin.z + fr.t.z * geo.door.s + fr.n.z * ARRIVE_OUT;
  const p = pathOf(v, i);
  let tail: number[];
  let joint: Joint;
  if (p < 0) {
    // No path: straight to the road's nearest centre.
    if (v.site === SITE_HIGHWAY) {
      tail = [x, z, highwayCentreAt(v, z), z];
      joint = { kind: "hw", z };
    } else {
      tail = [x, z, x, villageCentreAt(v, x)];
      joint = { kind: "valley", k: v.k, x };
    }
  } else {
    const ex = v.paths[p * PATH_STRIDE + 3] as number;
    const ez = v.paths[p * PATH_STRIDE + 4] as number;
    if (v.site === SITE_HIGHWAY) {
      tail = [x, z, ex, ez, highwayCentreAt(v, ez), ez];
      joint = { kind: "hw", z: ez };
    } else {
      tail = [x, z, ex, ez, ex, villageCentreAt(v, ex)];
      joint = { kind: "valley", k: v.k, x: ex };
    }
  }
  return { kind, place: VILLAGE_PLACE + (v.buildings[i * BUILDING_STRIDE + B_ID] as number), name: SHOP_WORDS[kind], x, z, tail, joint };
}

function makeShops(v: Village): readonly VillageShop[] {
  const out: VillageShop[] = [];
  for (let i = 0; i < v.buildingCount; i++) {
    const s = shopAt(v, i);
    if (s !== null) out.push(s);
  }
  return out;
}

function footprint(v: Village, i: number): Poly {
  const o = i * BUILDING_STRIDE;
  const cx = v.buildings[o + B_X] as number;
  const cz = v.buildings[o + B_Z] as number;
  const ux = v.buildings[o + B_UX] as number;
  const uz = v.buildings[o + B_UZ] as number;
  const hu = v.buildings[o + B_HU] as number;
  const hv = v.buildings[o + B_HV] as number;
  const out: Poly = [];
  for (const [su, sv] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) out.push(cx + su * hu * ux + sv * hv * uz, cz + su * hu * uz - sv * hv * ux);
  return out;
}

/** The lane or side street of a village as street segments: a highway village's gravel lane (`VH_LANE_LO` to `VH_LANE_HI` inland, along the whole length), a valley village's side street (its mouth to its turnaround), none for a valley village without one. */
export function* waysJob(v: Village): Generator<number, Seg[]> {
  const out: Seg[] = [];
  if (v.site === SITE_HIGHWAY) {
    const pieces = Math.max(1, Math.ceil((v.zB - v.zA) / LANE_PIECE));
    const u = (VH_LANE_LO + VH_LANE_HI) / 2;
    let px = highwayCentreAt(v, v.zA) + u;
    let pz = v.zA;
    for (let i = 1; i <= pieces; i++) {
      const z = v.zA + ((v.zB - v.zA) * i) / pieces;
      const x = highwayCentreAt(v, z) + u;
      out.push({ x0: px, z0: pz, x1: x, z1: z, w: VH_LANE_HI - VH_LANE_LO, cls: ALLEY, name: "" });
      px = x;
      pz = z;
      yield 1;
    }
  } else if (v.street) {
    const g = v.streetGeo;
    out.push({ x0: g[1] as number, z0: g[2] as number, x1: (g[1] as number) + (g[3] as number) * (g[7] as number), z1: (g[2] as number) + (g[4] as number) * (g[7] as number), w: VG_STREET_W, cls: STREET, name: "" });
    yield 1;
  }
  return out;
}

/**
 * A village's geometry in steps: each `next()` does at most `VILLAGE_STEP` units of work and yields the units it did; the last answers the geometry. A generator, so that a drawing that is behind makes one step a frame
 * (`MapDrawer.makeExtra`).
 */
export function* villageJob(v: Village): Generator<number, VillageGeo, void> {
  let units = 0;
  const flush = function* (n: number): Generator<number, void, void> {
    if (units + n > VILLAGE_STEP) {
      yield units;
      units = 0;
    }
    units += n;
  };
  const ways: Seg[] = [];
  for (const g = waysJob(v); ;) {
    const r = g.next();
    if (r.done === true) {
      ways.push(...r.value);
      break;
    }
    yield* flush(1);
  }
  const houses: Poly[] = [];
  const fronts: Poly[] = [];
  const shops: VillageShop[] = [];
  for (let i = 0; i < v.buildingCount; i++) {
    const shop = kindOf(v.buildings[i * BUILDING_STRIDE + B_KIND] as number) !== null;
    yield* flush(shop ? 4 : 1);
    (shop ? fronts : houses).push(footprint(v, i));
    if (shop) {
      const s = shopAt(v, i);
      if (s !== null) shops.push(s);
    }
  }
  yield units;
  SHOPS.set(v, shops);
  return { village: v, houses, shopFootprints: fronts, ways, shops };
}

/** A village's geometry, made at once (a test's, and a draw that makes what it lacks). */
export function villageGeo(v: Village): VillageGeo {
  const job = villageJob(v);
  for (;;) {
    const r = job.next();
    if (r.done === true) return r.value;
  }
}

/** A shop as the map's goals have it: the door's point, the name and the way to the road. */
export type ShopGoal = { readonly x: number; readonly z: number; readonly name: string; readonly kind: ShopKind; readonly tail: readonly number[]; readonly joint: Joint };
