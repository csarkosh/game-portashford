/**
 * A valley village's buildings drawn (`sim/villages/record.ts` says where each stands: `buildings`): one building at a time, a pure function of the world's seed, the village, the building's index and a level of detail, in
 * the town's own builders (`buildingGeometry`), as the gas station's store is (`padStation.ts`): the building and its use are made from the record, put in a plan of one building (`villagePlan`), and drawn in one synchronous call on
 * records of the builders' own (`withTownScratchAside`), so a village's building never reads, adds to or clears what the town's own build has laid.
 *
 * - **The building** stands at the record's place, axis (`B_UX`, `B_UZ`: the road's tangent) and half sizes (`B_HU` along, `B_HV` across), its front toward the road (`B_NX`, `B_NZ`). The ground under it is the village's
 *   plane (`villagePlaneAt`: the road's grade, level across), which is what the simulation grades the ground to under a building and its apron. Houses are the town's `house` (its storeys, roof, era and seed from the record:
 *   the town's porch, steps, chimney and walls by the building's id, which is made from the record's seed), the general store, the cafe and the bar a one-unit shop front (`storefront`).
 * - **The use** of a house is the town's own (`planUses` on a plan of the one building, the business stage's faked small input); a shop's is made as a station's store's is (`stationUse.ts`): one unit with a fixed trade, so
 *   that no random trade can come up. The general store is a **hardware** store and the cafe a **cafe**: the room's dressing for neither shows a bottle, a beer sign or a pull-tab (`roomDressing.ts`: the bar's wall list holds the beer
 *   sign and the bar's shelves the bottles; a grocery's and a liquor store's window holds bottles of drink, which a hardware store's and a cafe's does not). The bar is the town's **tavern** trade (`BAR`, by the owner's word, on that building alone): its room is the town's bar (`type` "bar": the back-bar's bottles and a wordless lit sign on a side wall, seen through the glass), with no tagline anywhere; `test/villages/words.test.ts` reads the rooms' strings over every building).
 *   No unit or building carries a sign: the atlas the builders are given places nothing, and its `place` is never asked.
 * - **Lettering** is geometry (`signFont.ts`): a dark board over the front's openings with white letters 30 cm tall, "GENERAL STORE", "CAFE" or "BAR" (`boardInto`), standing 8 cm off the wall.
 * - **Additions** are not drawn: the sides and the back of a house have phantom neighbours in the plan (not drawn: the town's own rule that no addition is built where it would stand in another building), so that no wall of the
 *   town's own is laid outside the simulation's box on those sides. The porch and its steps at the door, which the town draws, stand out from the box at the front.
 * - **The far level** (`villageFar`) is a box of the wall's colour with a pitched or flat roof and one band of window on the front.
 *
 * Faces of one kind stand 2 cm or more apart (`depthSeparation.test.ts`'s rule), as the town's do.
 */
import { roadCenterX } from "@csarkosh/engine/sim/olympic";
import { buildingLevels } from "../../sim/town/steps/levels.js";
import { COMPASS } from "../../sim/town/bearings.js";
import { coverAll, planUses } from "../../sim/town/port/business/index.js";
import { frontFrame } from "../../sim/town/port/business/frame.js";
import { dec, r1 } from "../../sim/town/port/business/ctx.js";
import { furnish, nameHash, partitionDepth } from "../../sim/town/port/business/interiors.js";
import { tradeDef } from "../../sim/town/port/business/trades.js";
import { bayGeo } from "../../sim/town/port/business/units.js";
import { range, type Rng } from "../../sim/town/rng.js";
import type { Building, BuildingUse, Lot, Material, TownPlan, Trade, Unit } from "../../sim/town/types.js";
import {
  B_ERA, B_HU, B_HV, B_KIND, B_NX, B_NZ, B_ROOF, B_SEED, B_STOREYS, B_UX, B_UZ, B_X, B_Z, BUILDING_STRIDE,
  KIND_BAR, KIND_CAFE, KIND_HOUSE, KIND_STORE, ROOF_GABLE, SITE_HIGHWAY, villagePlaneAt, type Village,
} from "../../sim/villages/record.js";
import { buildingGeometry } from "./buildingGeometry.js";
import { withMat } from "./materials.js";
import { MeshBuilder, scaled, type Rgb } from "./meshBuilder.js";
import { withTownScratchAside } from "./padScratch.js";
import { vary, wallColour } from "./palette.js";
import { GLYPH_H, textPixels, textRuns } from "./signFont.js";
import type { BuildingExtras, Detail, SignAtlasLike, TownGround } from "./townTypes.js";

export type VillageLevel = "full" | "low" | "far";

/** The ids the simulation's box and the drawn building are named by in the builders' plan: 4 to 253 (the plan's arrays are indexed by id), 1 to 3 held by the phantom neighbours. */
const ID_FIRST = 4;
const ID_SPAN = 250;

/** The eras the record's `B_ERA` (0 to 3) draws: the decade the building was built. */
const ERA_YEAR: readonly number[] = [1900, 1930, 1960, 1990];

/** A building that is not one (a pier, which every neighbour search skips) and its use, at every id of the plan's arrays but the building's and the phantoms'. */
const NO_BUILDING: Building = { id: -1, lot: -1, centre: { x: 0, z: 0 }, halfAlong: 0, halfAcross: 0, bearing: COMPASS, storeys: 0, height: 0, roof: "flat", kind: "pier", era: 1900, material: "wood", state: "ruin", front: null };
const NO_USE: BuildingUse = { building: -1, street: "", frame: null, units: [], stair: null, upper: [], signs: [], windows: [], door: null };

/**
 * The atlas the builders are given: it places nothing (a village draws no atlas sign), so every ask is answered with none and nothing is painted: the town's window cards (an "open" card, the hours) and a neon sign ask it and are not drawn. The
 * count of asks is kept, and the lines of text asked while `record` is set (a test's: the words a card would have said).
 */
export const ATLAS_ASKS: { n: number; record: boolean; lines: string[] } = { n: 0, record: false, lines: [] };
const NO_ATLAS: SignAtlasLike = {
  place: (_w, _h, spec) => {
    ATLAS_ASKS.n++;
    if (ATLAS_ASKS.record) for (const l of (spec as { lines: readonly string[] }).lines) ATLAS_ASKS.lines.push(l);
    return null;
  },
};

/** The words a building's board says: nothing else is lettered on a village's buildings. "BAR" is allowed on the one building that is a bar, by the owner's word. */
export const BOARD_STORE = "GENERAL STORE";
export const BOARD_CAFE = "CAFE";
export const BOARD_BAR = "BAR";

/** The trades of the three shops: a hardware store, a cafe and a tavern (the town's own bar: its room is the bar's; no sign carries its tagline). */
export const TRADE_STORE: Trade = "hardware";
export const TRADE_CAFE: Trade = "cafe";
export const TRADE_BAR: Trade = "tavern";

/** What a building of the record is, as the board's words (null for a house). */
export function boardWords(kind: number): string | null {
  if (kind === KIND_STORE) return BOARD_STORE;
  if (kind === KIND_CAFE) return BOARD_CAFE;
  if (kind === KIND_BAR) return BOARD_BAR;
  return null;
}

/** One building of a village as the record has it. */
export type VillageBuilding = {
  readonly index: number;
  readonly kind: number;
  readonly x: number;
  readonly z: number;
  readonly ux: number;
  readonly uz: number;
  readonly nx: number;
  readonly nz: number;
  readonly hu: number;
  readonly hv: number;
  readonly storeys: number;
  readonly seed: number;
  readonly roof: number;
  readonly era: number;
};

export function recordOf(v: Village, index: number): VillageBuilding {
  const o = index * BUILDING_STRIDE;
  const f = (k: number): number => v.buildings[o + k] as number;
  return { index, kind: f(B_KIND), x: f(B_X), z: f(B_Z), ux: f(B_UX), uz: f(B_UZ), nx: f(B_NX), nz: f(B_NZ), hu: f(B_HU), hv: f(B_HV), storeys: f(B_STOREYS), seed: f(B_SEED) | 0, roof: f(B_ROOF), era: f(B_ERA) };
}

/** The id the town's builders know this building by (4 to 253, from the record's seed). */
export function planIdOf(r: VillageBuilding): number {
  return ID_FIRST + (((r.seed >>> 8) & 0xffffff) % ID_SPAN);
}

function materialOf(r: VillageBuilding): Material {
  const era = ERA_YEAR[r.era] as number;
  const h = (r.seed >>> 3) & 7;
  if (r.kind === KIND_HOUSE) return era < 1950 ? "wood" : h < 5 ? "stucco" : "wood";
  // (A brick block of two storeys and an old date has the town's iron fire escape on a side or back wall, outside the box: a two-storey shop is of wood.)
  return era < 1950 ? (h < 4 && r.storeys < 2 ? "brick" : "wood") : h < 4 ? "stucco" : "concrete";
}

/**
 * What the town's `height` of a house holds over its walls: the roof's rise (`sim/town/port/buildings.ts` `heightFor`: `2.8 * storeys + 0.3` plus 2.2 for a gable and 1.9 for a hip). The drawing (`roofHeights`) takes the rise off the height
 * again to find the walls' top, so a house given the walls' height alone is built with walls `rise` lower: a one-storey house's eave stood 0.4 m to 1.1 m over the ground.
 */
export const HOUSE_RISE_GABLE = 2.2;
export const HOUSE_RISE_HIP = 1.9;

/** The height of a house's walls over its floor (the town's `2.8 * storeys + 0.3`), which the far level's box is built to. */
export function houseWallHeight(storeys: number): number {
  return 2.8 * storeys + 0.3;
}

/** The town's `Building` for a record, at plan id `id`. */
export function buildingOf(r: VillageBuilding, id: number): Building {
  const era = ERA_YEAR[r.era] as number;
  const kind = r.kind === KIND_HOUSE ? "house" : "storefront";
  const storeys = r.kind === KIND_HOUSE || r.kind === KIND_BAR ? Math.max(1, Math.min(2, r.storeys)) : 1;
  const roof = r.kind === KIND_HOUSE ? (r.roof === ROOF_GABLE ? "gable" : "hip") : "flat";
  const height = r.kind === KIND_HOUSE ? houseWallHeight(storeys) + (roof === "gable" ? HOUSE_RISE_GABLE : HOUSE_RISE_HIP) : 4.2 + 3 * (storeys - 1);
  return {
    id, lot: 0, centre: { x: r.x, z: r.z }, halfAlong: r.hu, halfAcross: r.hv, bearing: { a: r.ux, b: r.uz, c: 1, deg: 0 }, storeys, height, roof, kind,
    era, material: materialOf(r), state: "open", front: { x: r.nx, z: r.nz },
  } as Building;
}

/** The lot of the building in its plan: its footprint and a metre round it, 3 m deeper in front (as a station's: no canopy or awning of the town's own is laid over the road). */
function lotOf(b: Building, r: VillageBuilding, district: string): Lot {
  const corner = (a: number, s: number): { x: number; z: number } => {
    const along = a * (r.hu + 1);
    const across = s > 0 ? r.hv + 3 : -(r.hv + 1);
    return { x: r.x + r.ux * along + r.nx * across, z: r.z + r.uz * along + r.nz * across };
  };
  return { id: 0, block: 0, polygon: [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)], district, front: { x: r.nx, z: r.nz }, role: null } as Lot;
}

const NAMES = { founder: "Hale", founderGiven: "A", claimant: "B", kinGiven: "C", town: { founder: "Hale", kin: "x", home: "y", survey: "z", descriptive: "w" } };
const HISTORY = { founding: { purpose: "sawmill", year: 1890, founder: "Hale" }, port: { year: 1900, handles: "timber" }, mill: { company: "Hale Lumber", fate: "closed" }, present: { vacantShare: 0.1, highwayStrip: false }, countySeat: { isSeat: false, seatTown: "", county: "", year: 1900 } };

/** The town's use of a house: the business stage run on a plan of the one building (at id 0 in its own small input), its signs cleared (a village draws none of the atlas's). */
function townUse(b: Building, lot: Lot, district: string, id: number): BuildingUse {
  const b0: Building = { ...b, id: 0, lot: 0 };
  const lot0: Lot = { ...lot, id: 0 };
  const input = {
    history: HISTORY, townName: "Village", names: NAMES, buildings: [b0], lots: [lot0], blocks: [{ id: 0, plat: "", polygon: lot0.polygon, district, cell: null }],
    streets: [], landmarks: [], harbour: { boats: [] }, downtown: [],
  } as unknown as Parameters<typeof planUses>[0];
  const use = planUses(input, { state: (id * 0x9e3779b1) | 0 })[0] as BuildingUse;
  return { ...use, building: id, signs: [], units: use.units.map((u): Unit => ({ ...u, signs: [] })) };
}

/** A shop's use (without the bar's wall "machine": a box against the wall that could read as a gaming machine): one unit of a fixed trade, made as a station's store's is (`sim/roadside/stationUse.ts`), with no sign. */
function shopUse(b: Building, trade: Trade, name: string, seed: number): BuildingUse {
  const frame = frontFrame(b);
  if (frame === null) throw new Error("a shop has a front");
  const rng: Rng = { state: (seed ^ 0x6a09e667) | 0 };
  const def = tradeDef(trade);
  const geo = bayGeo(rng, 0, frame.width, 0, frame.width, b.era, false);
  const openings = coverAll(rng, geo, "open", def);
  const deep = r1(Math.min(frame.depth - 0.3, Math.max(4, Math.min(24, frame.depth - range(rng, 1.5, 4)))));
  const ceiling = r1(Math.min(3.1, b.height - 0.7));
  const type = def.interior;
  const sig = (Math.imul(seed, 0x9e3779b1) ^ nameHash(name)) | 0;
  const roomDepth = partitionDepth(type, sig, deep);
  const room = furnish({ rng: { state: (sig ^ 0x726f6f6d) | 0 }, type, trade, lit: true, s0: geo.s0, s1: geo.s1, depth: roomDepth, ceiling, doorS: geo.door.s, doorW: geo.door.width, openings, sig, opened: dec(b.era), remodel: geo.remodel?.decade ?? 0 });
  const unit: Unit = {
    id: 0, s0: geo.s0, s1: geo.s1, door: geo.door, openings, fascia: geo.fascia, state: "open", tenant: { trade, name, opened: dec(b.era) }, lit: true,
    vacantSince: null, past: [], remodel: geo.remodel, interior: { type, depth: roomDepth, ceiling, furnishings: room.furnishings.filter((f) => f.kind !== "machine"), lights: room.lights, thin: room.thin }, signs: [],
  };
  return { building: b.id, street: "", frame, units: [unit], stair: null, upper: [], signs: [], windows: [], door: null };
}

/** What the builders are given for one building of a village: the building and its lot and use, and the plan of one building (with the phantom neighbours). */
export type VillageRecords = { readonly building: Building; readonly lot: Lot; readonly use: BuildingUse; readonly plan: TownPlan; readonly id: number };

/** A neighbour that is not drawn: a rectangle 1 m to 5 m off the building's side or back wall, which the town's builders read as another building (no addition is built into it). */
function phantom(id: number, r: VillageBuilding, cu: number, cv: number, hu: number, hv: number): Building {
  return {
    id, lot: -1, centre: { x: r.x + r.ux * cu - r.nx * cv, z: r.z + r.uz * cu - r.nz * cv }, halfAlong: hu, halfAcross: hv, bearing: { a: r.ux, b: r.uz, c: 1, deg: 0 }, storeys: 1, height: 3, roof: "flat",
    kind: "garage", era: 1950, material: "wood", state: "open", front: null,
  } as Building;
}

/** The records of building `index` of a village. */
export function villageRecords(seed: number, v: Village, index: number): VillageRecords {
  const r = recordOf(v, index);
  const id = planIdOf(r);
  const b = buildingOf(r, id);
  const district = r.kind === KIND_HOUSE ? "residential" : "highway strip";
  const lot = lotOf(b, r, district);
  const use =
    r.kind === KIND_STORE ? shopUse(b, TRADE_STORE, BOARD_STORE, r.seed) : r.kind === KIND_CAFE ? shopUse(b, TRADE_CAFE, BOARD_CAFE, r.seed) : r.kind === KIND_BAR ? shopUse(b, TRADE_BAR, BOARD_BAR, r.seed) : townUse(b, lot, district, id);
  const buildings: Building[] = new Array<Building>(id).fill(NO_BUILDING);
  const uses: BuildingUse[] = new Array<BuildingUse>(id).fill(NO_USE);
  // The sides and the back of the building, 1 m to 5 m off its walls (a window is blocked by a neighbour within 0.7 m and an addition by one over 0.2 m out).
  buildings[1] = phantom(1, r, r.hu + 3, 0, 2, r.hv + 4);
  buildings[2] = phantom(2, r, -(r.hu + 3), 0, 2, r.hv + 4);
  buildings[3] = phantom(3, r, 0, r.hv + 3, r.hu + 4, 2);
  buildings.push(b);
  uses.push(use);
  const plan = {
    version: 0, kind: "port", seed, name: "", lots: [lot], buildings, uses, streets: [], landmarks: [], blocks: [], edges: [], yards: [], gaps: [], junctions: [], ends: [], roads: [], woods: [], downtown: [], downtownEdge: [], outskirts: [], plats: [], seams: [],
    props: { vehicles: [], parks: [], trailers: [], poles: [], drops: [], fences: [], bins: [], mailboxes: [], gear: [], furniture: [], litter: [], solids: [] },
    rail: { drives: [], crossings: [] },
  } as unknown as TownPlan;
  return { building: b, lot, use, plan, id };
}

/** The ground a village's building is built on: the village's plane (the road's grade at x, level across), and the plan of one building (the plan's frame is the world's: its anchor is 0). */
export function villageGround(seed: number, v: Village, plan: TownPlan): TownGround {
  return { seed, plan, anchor: { x: 0, z: 0 }, heightAt: (x: number, z: number): number => villagePlaneAt(v, x, z), roadX: (z: number): number => roadCenterX(seed, z), deckAt: () => -Infinity, rails: [] };
}

/** The ground of the flat layers (no plan is read): the plane. */
export function planeGround(seed: number, v: Village): TownGround {
  return { seed, plan: {} as TownPlan, anchor: { x: 0, z: 0 }, heightAt: (x: number, z: number): number => villagePlaneAt(v, x, z), roadX: (z: number): number => roadCenterX(seed, z), deckAt: () => -Infinity, rails: [] };
}

/** The standing arrays of the building, from the town's builders at `detail`, laid into `out` in one synchronous call on records of their own. */
export function buildingInto(out: MeshBuilder, seed: number, v: Village, index: number, detail: Detail, sinks: { readonly glass?: MeshBuilder; readonly sign?: MeshBuilder } = {}): VillageRecords {
  const rec = villageRecords(seed, v, index);
  const g = villageGround(seed, v, rec.plan);
  // The town's window cards (an "open" sign, the hours, a "no smoking" card: `shopSigns.ts` `windowLife`) are painted on the atlas, which a village has none of: its switch is held off for this synchronous call, and put back.
  const flags = globalThis as { NOLIFE?: boolean };
  const nolife = flags.NOLIFE;
  flags.NOLIFE = true;
  withTownScratchAside(() => {
    const scrap = new MeshBuilder();
    const glass = sinks.glass ?? scrap;
    const sign = sinks.sign ?? scrap;
    const extras: BuildingExtras = { glass: () => glass, sign: () => sign, atlas: NO_ATLAS };
    try {
      buildingGeometry(g, rec.building, null, () => out, detail, extras);
    } finally {
      if (nolife === undefined) delete flags.NOLIFE;
      else flags.NOLIFE = nolife;
    }
  });
  boardInto(out, seed, v, index, rec);
  return rec;
}

const BOARD_COLOUR: Rgb = [0.1, 0.085, 0.075];
const LETTER_COLOUR: Rgb = [0.86, 0.85, 0.8];
/** The board's letters are 30 cm tall (a pixel of the sign font is a seventh), the board a margin 10 cm taller than them, standing `BOARD_OUT` off the wall and its letters `LETTER_OFF` further. */
export const LETTER_HEIGHT = 0.3;
export const BOARD_THICK = 0.06;
export const LETTER_OFF = 0.014;

/** The height of the top of the highest opening of the front (the door's and the windows') over the floor: the board stands over it. */
function openingsTop(use: BuildingUse, fallback: number): number {
  let top = fallback;
  void use.door;
  for (const u of use.units) {
    top = Math.max(top, u.fascia - 0.1);
    for (const o of u.openings) top = Math.max(top, o.head);
  }
  return top;
}

/** The lettered board over a shop's front: a dark slab with white letters, geometry only. */
function boardInto(out: MeshBuilder, seed: number, v: Village, index: number, rec: VillageRecords): void {
  const r = recordOf(v, index);
  const words = boardWords(r.kind);
  if (words === null) return;
  const pixel = LETTER_HEIGHT / GLYPH_H;
  const width = textPixels(words) * pixel;
  const hw = Math.max(width / 2 + 0.25, 0.9);
  const hh = LETTER_HEIGHT / 2 + 0.1;
  // A valley village's floor is the plane at the building's x; a highway village's plane is the grade at z (it climbs along the front, and the town stands a building on the highest ground under it): the floor is the one the builders drew at the front door.
  const floor = v.site === SITE_HIGHWAY ? buildingLevels(villageGround(seed, v, rec.plan), rec.building).frontFloorY : villagePlaneAt(v, r.x);
  const frontZ = r.hv;
  const wallTop = rec.building.height;
  const bottom = Math.min(openingsTop(rec.use, 2.7) + 0.1, wallTop - 2 * hh - 0.3);
  // The wall's front: the box's centre + n * hv. The board's slab lies against it, outward.
  const fx = r.x + r.nx * frontZ;
  const fz = r.z + r.nz * frontZ;
  const cx = fx + r.nx * (BOARD_THICK / 2);
  const cz = fz + r.nz * (BOARD_THICK / 2);
  // The slab: axis along the road, half width hw along it, half BOARD_THICK / 2 out.
  withMat("painted", () => out.box(cx, cz, floor + bottom, r.ux, r.uz, hw, BOARD_THICK / 2, 2 * hh, BOARD_COLOUR, scaled(BOARD_COLOUR, 1.2), true, BOARD_COLOUR));
  // The letters read left to right as seen from the road: their right is (-nz, nx) of the face's normal (n).
  const face = { x: fx + r.nx * (BOARD_THICK + LETTER_OFF), z: fz + r.nz * (BOARD_THICK + LETTER_OFF) };
  const rx = -r.nz;
  const rz = r.nx;
  const top = floor + bottom + hh + LETTER_HEIGHT / 2;
  for (const run of textRuns(words)) {
    const u0 = run.c0 * pixel - width / 2;
    const u1 = run.c1 * pixel - width / 2;
    const y0 = top - run.r1 * pixel;
    const y1 = top - run.r0 * pixel;
    out.poly([[face.x + rx * u0, y0, face.z + rz * u0], [face.x + rx * u1, y0, face.z + rz * u1], [face.x + rx * u1, y1, face.z + rz * u1], [face.x + rx * u0, y1, face.z + rz * u0]], [r.nx, 0, r.nz], LETTER_COLOUR);
  }
}

/**
 * The building at the far level: a box of the wall's colour with a pitched roof (a house: gable or hip, as the record says) or a flat one with a parapet, and one band of dark window on its front. Inset 5 cm from the
 * simulation's box, so that at the seam of the near and the far level (the far one is let go a few metres after the near one is built) the near one's walls cover it.
 */
export function villageFar(m: MeshBuilder, v: Village, index: number): void {
  const r = recordOf(v, index);
  const b = buildingOf(r, planIdOf(r));
  const wall = vary(wallColour(b.material, b.id), b.id);
  const roofColour: Rgb = b.roof === "flat" ? [0.1, 0.1, 0.11] : vary([0.2, 0.19, 0.2], b.id, 5);
  const inset = 0.05;
  const hu = r.hu - inset;
  const hv = r.hv - inset;
  const at = (su: number, sv: number): [number, number] => [r.x + r.ux * hu * su - r.nx * hv * sv, r.z + r.uz * hu * su - r.nz * hv * sv];
  // The lowest plane under the corners, less 0.3 m: a wall stands to it.
  const ys = [at(-1, -1), at(1, -1), at(1, 1), at(-1, 1)].map(([x, z]) => villagePlaneAt(v, x, z));
  const y0 = Math.min(...ys) - 0.3;
  const H = (r.kind === KIND_HOUSE ? houseWallHeight(b.storeys) : b.height) - 0.3 + (Math.max(...ys) - Math.min(...ys));
  withMat("painted", () => {
    m.box(r.x, r.z, y0, r.ux, r.uz, hu, hv, H, wall, roofColour, b.roof === "flat", null);
    if (b.roof !== "flat") {
      const base = y0 + H;
      const rise = Math.min(2.6, hv * 0.55);
      const [p00, p10, p11, p01] = [at(-1, -1), at(1, -1), at(1, 1), at(-1, 1)];
      if (b.roof === "gable") {
        // A ridge along the road's axis; the two slopes and the two gable ends.
        const ra = at(-1, 0);
        const rb = at(1, 0);
        const ridge = base + rise;
        m.poly([[p00[0], base, p00[1]], [p10[0], base, p10[1]], [rb[0], ridge, rb[1]], [ra[0], ridge, ra[1]]], [r.nx, 1, r.nz], roofColour);
        m.poly([[p11[0], base, p11[1]], [p01[0], base, p01[1]], [ra[0], ridge, ra[1]], [rb[0], ridge, rb[1]]], [-r.nx, 1, -r.nz], roofColour);
        m.poly([[p00[0], base, p00[1]], [ra[0], ridge, ra[1]], [p01[0], base, p01[1]]], [-r.ux, 0, -r.uz], wall);
        m.poly([[p10[0], base, p10[1]], [p11[0], base, p11[1]], [rb[0], ridge, rb[1]]], [r.ux, 0, r.uz], wall);
      } else {
        // A hip: four slopes to a ridge a third of the length long.
        const ra = [r.x - r.ux * hu * 0.35, r.z - r.uz * hu * 0.35] as const;
        const rb = [r.x + r.ux * hu * 0.35, r.z + r.uz * hu * 0.35] as const;
        const ridge = base + rise;
        m.poly([[p00[0], base, p00[1]], [p10[0], base, p10[1]], [rb[0], ridge, rb[1]], [ra[0], ridge, ra[1]]], [r.nx, 1, r.nz], roofColour);
        m.poly([[p11[0], base, p11[1]], [p01[0], base, p01[1]], [ra[0], ridge, ra[1]], [rb[0], ridge, rb[1]]], [-r.nx, 1, -r.nz], roofColour);
        m.poly([[p00[0], base, p00[1]], [ra[0], ridge, ra[1]], [p01[0], base, p01[1]]], [-r.ux, 0.8, -r.uz], roofColour);
        m.poly([[p10[0], base, p10[1]], [p11[0], base, p11[1]], [rb[0], ridge, rb[1]]], [r.ux, 0.8, r.uz], roofColour);
      }
    }
    // One band of window on the front: the width less a pier at each end, 1.2 m tall, its middle 1.6 m up.
    const half = Math.max(0.5, hu - 1);
    const fx = r.x + r.nx * (r.hv - inset + 0.03);
    const fz = r.z + r.nz * (r.hv - inset + 0.03);
    const y = villagePlaneAt(v, r.x, r.z) + 1.7;
    const rx = -r.nz;
    const rz = r.nx;
    const pts: [number, number, number][] = [[fx - rx * half, y - 0.6, fz - rz * half], [fx + rx * half, y - 0.6, fz + rz * half], [fx + rx * half, y + 0.6, fz + rz * half], [fx - rx * half, y + 0.6, fz - rz * half]];
    m.poly(pts, [r.nx, 0, r.nz], [0.05, 0.07, 0.1]);
  });
}

const DOORS = new WeakMap<Village, (number | undefined)[]>();

/**
 * Where the building's door is along its front, metres from the front wall's middle along the road's axis (`B_UX`, `B_UZ`): the unit's door of a shop, the plan's door of a house; 0 for a building with no door in its record. Made once for a village's building (it is the building's use).
 */
export function doorOffsetOf(seed: number, v: Village, index: number): number {
  let list = DOORS.get(v);
  if (list === undefined) {
    list = [];
    DOORS.set(v, list);
  }
  const kept = list[index];
  if (kept !== undefined) return kept;
  const r = recordOf(v, index);
  const rec = villageRecords(seed, v, index);
  const frame = rec.use.frame;
  let s: number | null = null;
  const unit = rec.use.units[0];
  if (unit !== undefined) s = unit.door.s;
  else if (rec.use.door !== null) s = rec.use.door.s;
  let off = 0;
  if (s !== null && frame !== null) {
    const px = frame.origin.x + frame.t.x * s;
    const pz = frame.origin.z + frame.t.z * s;
    const cx = r.x + r.nx * r.hv;
    const cz = r.z + r.nz * r.hv;
    off = (px - cx) * r.ux + (pz - cz) * r.uz;
  }
  list[index] = off;
  return off;
}
