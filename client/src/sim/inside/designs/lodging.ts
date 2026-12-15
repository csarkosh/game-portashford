/**
 * The lodging: a hotel's lobby, the stair, the corridor over the lobby and the player's room off it; or, in a motel of one storey, the office and the corridor and room behind it. One design,
 * written against the unit's width, the building's depth and its storeys, and held from a 9.6 m inn to a 29.8 m hotel.
 *
 * The lobby is a coast motel's office, worn and warm: a timber counter across the room facing the street door a few steps in (nothing stands between them), the clerk between its two returns, and behind the clerk a wall
 * of knotty pine boards with the key board, an old photograph and the lodging's name painted on a board, and the shut door of a back office (a box of boards, where the building is deep enough). Round it: worn couches and
 * armchairs round wooden tables by the front windows under ceiling fans, a wood stove on the back wall, the coffee and square breakfast tables, a brochure rack and the papers by the door, a tide table, notices,
 * a king salmon, old photographs, glass floats in a net, a wainscot of boards and carpet. A small lodging (under 12 m wide) keeps the office, two armchairs, the coffee and the stair.
 *
 * A building of two storeys or more has a stair of two flights and a landing at the lobby's far end from the street door, rising through a slot in the floor slab to floor 2 (the lobby is not open to it: its ceiling is the corridor's floor).
 * Floor 2 is a corridor 1.8 m wide along `s` with shut numbered doors on both sides and the player's room, whose door is locked to a player without its key (`Design.lock`). At three storeys or more the corridor's other end has the flight above, eight steps built and a barrier across
 * it at the third (a step ladder, paint cans, a dust sheet, a sign), with the dark behind it. A motel of one storey has no stair: the corridor is on the ground floor behind the lobby, through an open doorway.
 *
 * The room is about 4.25 m wide and 6.5 m long: a short entry past a closet front and a shut bathroom door, a king bed with its head on the teal right wall between two wall lamps, a dresser with a television opposite
 * its foot and a desk beside it, a window with a heater under it in the back wall. Where the room is short it keeps the bed and gives up the rest.
 *
 * Simulation code: the arithmetic of AGENTS.md applies.
 */
import { arrivalOf } from "../convert.js";
import { DesignBuilder, FRONT_WALL, cm, mirrorDesign, onWall, type Design, type DeskZone, type RoomLock, type Slab, type Spot, type Surface, type WallOpening } from "../design.js";
import { footOf } from "../kinds.js";

const { abs, ceil, floor, max, min, round } = Math;

/** The office: how far in from the street the wall behind the clerk stands in a deep lobby, how far before it the counter's middle is, and how deep the back office behind it is (m). */
const OFFICE_BACK = 5.3;
const OFFICE_DEEP = 1.35;
const BOX_DEEP = 2.2;
/** The lobby's knotty pine: the oak layer lightened and yellowed, and the boards' width. */
const PINE: readonly [number, number, number] = [1.45, 1.2, 0.85];
const BOARD = 0.14;
/** The lobby's carpet: a worn brown-red. */
const LOBBY_CARPET: readonly [number, number, number] = [1.15, 0.85, 0.7];

/** The closed flight above the corridor: its steps and their tread, and how far its shaft goes up over the corridor's ceiling. */
const CLOSED_STEPS = 19;
const CLOSED_TREAD = 0.25;
const CLOSED_LANDING = 1.1;
const SHAFT = 3.0;

export type LodgingSite = {
  readonly id: number;
  readonly width: number;
  readonly maxDepth: number;
  readonly height: number;
  readonly storeys: number;
  readonly doorS: number;
  readonly doorWidth: number;
  readonly name: string;
};

const TOWARD_BACK: Spot = { s: 0, d: 1 };
const TOWARD_FRONT: Spot = { s: 0, d: -1 };
const TOWARD_RIGHT: Spot = { s: 1, d: 0 };
const TOWARD_LEFT: Spot = { s: -1, d: 0 };

/** The corridor's width between its walls, a wall's thickness, the width of a lane of the stair and the room's inner width and the standing height of the upper floor. */
const CORRIDOR = 1.8;
const WALL = 0.15;
const LANE = 1.6;
const ROOM_W = 4.25;
const UPPER = 3.0;
const RISER = 0.177;

/** A `d` that puts a row of the 0.5 m grid the walking is tested on in the middle of a corridor 1.8 m wide (the walls 15 cm thick): a corridor's `Dc`. */
const alignDc = (v: number): number => floor((v + 0.65) / 0.5) * 0.5 - 0.65;

/** The first word of a name, or its initials where the first word is short: what the lit letters say. */
export function shortName(name: string): string {
  const words = name.split(" ").filter((w) => w.length > 0);
  const first = words[0] ?? "HOTEL";
  if (first.length >= 4 && first.length <= 11) return first.toUpperCase();
  return words.map((w) => w[0]).join("").toUpperCase().slice(0, 4);
}

export function lodgingDesign(site: LodgingSite): Design {
  // The layout is written with the stair at the right end and the street door in the left half; a door in the right half has the whole of it reflected.
  const flipped = site.doorS > site.width / 2;
  // The layout is held to a grid of half metres (its walls and doors stand on cells of the walking grid), so it is reflected about a width on it.
  const about = floor(site.width * 2) / 2;
  const strip = { slabs: [] as Slab[], surfaces: [] as Surface[] };
  const laid = layout({ ...site, doorS: flipped ? cm(about - site.doorS) : site.doorS }, strip, flipped);
  const d = flipped ? mirrorDesign(laid, about) : laid;
  // What is left of the width past the grid of half metres is floor and ceiling and nothing else, at the right end: the ground floor's surface is carried out to it.
  const ground = d.surfaces[0];
  const surfaces = ground !== undefined && ground.kind === "floor" && site.width - about > 0.001 ? [{ ...ground, s1: site.width }, ...d.surfaces.slice(1)] : d.surfaces;
  return strip.slabs.length === 0 ? d : { ...d, slabs: [...d.slabs, ...strip.slabs], surfaces };
}

function layout(site: LodgingSite, strip: { slabs: Slab[]; surfaces: Surface[] }, flipped: boolean): Design {
  const W = site.width;
  const Wm = floor(site.width * 2) / 2;
  const H = site.height;
  const id = site.id;
  const multi = site.storeys >= 2;
  const D = cm(multi ? min(site.maxDepth, 13) : min(site.maxDepth, 12));
  const F = cm(H + 0.3);
  const top = multi ? cm(F + min(H, UPPER)) : H;
  const yc = multi ? F : 0;
  const small = W < 12 || !multi;

  // ---- the corridor's place: `Dc` is its near edge, where a row of the walking grid runs down its middle.
  let Dc: number;
  if (multi) Dc = D < 8 ? 0.35 : max(0.35, alignDc(min(max(0.45, min(4.2, D * 0.33)), D - 3.45)));
  else Dc = alignDc(max(3.6, min(5.0, D * 0.38)) + 0.075 + 0.6) + 0.5;
  Dc = cm(Dc);
  const Fw = cm(Dc - WALL / 2);
  const Bw = cm(Dc + CORRIDOR + WALL / 2);
  const Rd0 = cm(Dc + CORRIDOR + WALL);
  const Ly = cm(D - Rd0);

  // ---- the stair: two flights and a landing at the right end, rising from the lobby to the corridor's floor.
  let Ss = Wm - 0.15 - LANE;
  const nTot = round(F / RISER);
  const nA = ceil(nTot / 2);
  const nB = nTot - nA;
  const ris = F / nTot;
  const yL = cm(nA * ris);
  let run = 0;
  if (multi) {
    const nMax = max(nA, nB);
    const avail = Wm - 0.15 - LANE - 5.3;
    run = cm(max(nMax * 0.2, min(nMax * 0.28, avail)));
    Ss = cm(Wm - 0.15 - LANE - run);
  }
  const Cs0 = 0.15;
  const Cs1 = multi ? Ss : cm(Wm - 0.15);
  // A building of three storeys or more has a flight at the corridor's far end that goes on up, shut for maintenance: `CLOSED_STEPS` steps of `CLOSED_TREAD` to the level above, through a slot in the ceiling, into a shaft `SHAFT` metres over it with a lit landing.
  // (The player's room stands beyond the barrier, on the stair's side: it is shut only where the corridor is long enough for the flight, the barrier and the room's door after it, so a narrow inn of three storeys has no closed flight.)
  const closed = multi && site.storeys >= 3 && Ss >= 11.3;
  const b = new DesignBuilder(W, D, closed ? cm(top + SHAFT) : top, id, footOf);

  // ---- the room: its left wall's place, so that its door's middle is on a cell of the walking grid.
  const Rs0 = multi ? Ss - 0.15 - (ROOM_W + WALL) : Wm - 0.35 - (ROOM_W + WALL);
  const sDoor = floor((Rs0 + 0.775 - 0.25) / 0.5) * 0.5 + 0.25;
  const Rs = cm(sDoor - 0.775);
  const X = (x: number): number => cm(Rs + WALL / 2 + x);
  const Y = (y: number): number => cm(Rd0 + y);
  // The rooms are numbered along the corridor from its far end: odd on the far side, even on the street's, in the 200s on floor 2 and the 100s on a motel's one floor.
  const numBase = multi ? 200 : 100;

  // ---- what is kept clear on the ground floor: the street door's zone and way in, and the stair's foot and its approach.
  const zoneL = site.doorS - site.doorWidth / 2 - 0.55;
  const zoneR = site.doorS + site.doorWidth / 2 + 0.55;
  b.reserve({ s0: zoneL, s1: zoneR, d0: 0, d1: 2.5 });
  b.reserve({ s0: site.doorS - 0.7, s1: site.doorS + 0.7, d0: 0, d1: min(3, D - 1) });
  if (multi) b.reserve({ s0: Ss - 1.3, s1: Wm, d0: Dc - 0.3, d1: Dc + 2 * LANE + 0.4 });

  // ---- the office, as a coast motel has it: a timber counter across the room facing the street door a few steps in, the clerk behind it between two short returns, and behind the clerk a wall of
  // upright boards with the key board on it and a shut door to the back office (a box of boards behind, where the building is deep enough; else the back wall or the corridor's wall is behind the clerk).
  const CL = small ? 2.4 : 3.0;
  const boxed = multi && D >= 8.5;
  const officeBack = cm(multi ? (boxed ? OFFICE_BACK : D) : Fw - WALL / 2);
  const cd = cm(officeBack - OFFICE_DEEP);
  const counterFront = cm(cd - 0.35);
  const csLo = CL / 2 + 0.75;
  const csHi = (multi ? Ss - 1.6 : Wm - 0.6) - CL / 2 - 0.5;
  const cs = cm(max(csLo, min(csHi, site.doorS)));
  const x0 = cm(cs - CL / 2 - 0.5);
  const x1 = cm(cs + CL / 2 + 0.5);
  const officeTo = boxed ? cm(officeBack + BOX_DEEP + WALL) : officeBack;
  // Nothing is put down on the office, and the way from the street door to the counter is kept clear: the guest walks straight to it.
  b.reserve({ s0: cm(x0 - 0.3), s1: cm(x1 + 0.3), d0: cm(counterFront - 0.1), d1: boxed ? cm(officeTo + 0.3) : officeTo });
  b.reserve({ s0: cm(min(site.doorS - 0.8, cs - CL / 2)), s1: cm(max(site.doorS + 0.8, cs + CL / 2)), d0: 0, d1: counterFront });

  // ---- floors and ceilings.
  b.slab({ kind: "floor", s0: 0, s1: Wm, d0: FRONT_WALL, d1: D, y: 0, thick: 0, mat: "carpet", tint: LOBBY_CARPET });
  if (multi) {
    // The corridor's floor, which is the lobby's ceiling: a slab 0.3 m thick over the whole plan, open over the lane that the flight up rises through.
    const hole = { s0: Ss, s1: cm(Ss + run), d0: Dc, d1: cm(Dc + LANE) };
    const piece = (s0: number, s1: number, d0: number, d1: number): void => {
      if (s1 - s0 > 0.01 && d1 - d0 > 0.01) b.slab({ kind: "floor", s0, s1, d0, d1, y: F, thick: 0.3, mat: "carpet", edge: "plaster", tint: [0.55, 0.45, 0.38] });
    };
    piece(0, hole.s0, FRONT_WALL, D);
    piece(hole.s1, Wm, FRONT_WALL, D);
    piece(hole.s0, hole.s1, FRONT_WALL, hole.d0);
    piece(hole.s0, hole.s1, hole.d1, D);
    const ceil1 = (s0: number, s1: number, d0: number, d1: number): void => {
      if (s1 - s0 > 0.01 && d1 - d0 > 0.01) b.slab({ kind: "ceiling", s0, s1, d0, d1, y: top, thick: 0, mat: "painted", tint: [1.15, 1.1, 1.0] });
    };
    if (closed) {
      // The slot over the closed flight: the ceiling is open there, up to the shaft's own.
      const sTop = cm(Cs0 + CLOSED_LANDING + CLOSED_STEPS * CLOSED_TREAD);
      ceil1(0, Cs0, FRONT_WALL, D);
      ceil1(sTop, Wm, FRONT_WALL, D);
      ceil1(Cs0, sTop, FRONT_WALL, Dc);
      ceil1(Cs0, sTop, cm(Dc + CORRIDOR), D);
    } else ceil1(0, Wm, FRONT_WALL, D);
  } else {
    b.slab({ kind: "ceiling", s0: 0, s1: Wm, d0: FRONT_WALL, d1: D, y: H, thick: 0, mat: "painted", tint: [1.15, 1.1, 1.0] });
  }

  // ---- the surfaces.
  const surf = (s0: number, s1: number, d0: number, d1: number, y: number): void => b.surface({ kind: "floor", s0, s1, d0, d1, y });
  if (multi) surf(0, Wm, 0, D, 0);
  else surf(0, Wm, 0, cm(Fw + 0.1), 0);
  if (W - Wm > 0.001) {
    strip.slabs.push({ kind: "floor", s0: Wm, s1: W, d0: FRONT_WALL, d1: D, y: 0, thick: 0, mat: "carpet", tint: LOBBY_CARPET });
    strip.slabs.push({ kind: "ceiling", s0: Wm, s1: W, d0: FRONT_WALL, d1: D, y: top, thick: 0, mat: "painted", tint: [1.15, 1.1, 1.0] });
    if (multi) strip.slabs.push({ kind: "floor", s0: Wm, s1: W, d0: FRONT_WALL, d1: D, y: F, thick: 0.3, mat: "carpet", edge: "plaster", tint: [0.55, 0.45, 0.38] });
  }

  // ---- the walls round the corridor and the room, and the doors in them.
  const level = yc;
  const wallTop = level + (multi ? UPPER : H);
  const cream: readonly [number, number, number] = [0.95, 0.82, 0.62];
  const beige: readonly [number, number, number] = [1.0, 0.88, 0.72];
  const teal: readonly [number, number, number] = [0.08, 0.95, 1.0];
  const opening = (centre: number, from: number, width: number, shut: boolean): WallOpening => ({ a0: cm(centre - width / 2 - from), a1: cm(centre + width / 2 - from), head: cm(level + 2.05), ...(shut ? { shut: true } : {}) });
  const byStart = (x: WallOpening, y: WallOpening): number => x.a0 - y.a0;
  const plate = (s: number, dd: number, face: Spot, n: number): void => b.decorate({ kind: "sign", s, d: dd, y: level + 1.55, face, w: 0.16, h: 0.07, text: String(n) });

  // Front wall of the corridor: shut doors to the rooms on the street's side, a niche for the ice machine, an open way to the lobby in a motel.
  const front: WallOpening[] = [];
  const doorsFront: number[] = [];
  const niche = cm(Cs1 - 3.3);
  if (multi) {
    for (let j = 0; j < 5; j++) {
      const s = cm(Cs1 - 2.4 - 4.4 * j);
      if (s < Cs0 + 1.0 || Math.abs(s - niche) < 1.5) continue;
      doorsFront.push(s);
    }
    for (const s of doorsFront) front.push(opening(s, Cs0, 1.0, true));
    if (niche > Cs0 + 1) front.push(opening(niche, Cs0, 1.2, false));
  } else {
    // A motel's way from the office to its corridor: in the middle, unless the clerk stands there, then past the office's end.
    const mid = cm(Wm * 0.5);
    const clear = CL / 2 + 1.6;
    const way = abs(mid - cs) >= clear ? mid : cs + clear <= Wm - 1.3 ? cm(cs + clear) : cm(max(1.3, cs - clear));
    front.push(opening(way, Cs0, 2.0, false));
  }
  front.sort(byStart);
  b.wall({ s0: Cs0, d0: Fw, s1: cm(Wm - 0.15), d1: Fw, thick: WALL, y0: level, y1: wallTop, mat: "painted", tint: beige, matBack: "painted", tintBack: cream, openings: front, skirt: "dark_wood" });
  if (multi) b.item("ice_machine", niche, cm(Dc - 0.55), TOWARD_BACK, [], { anywhere: true, y: yc });
  for (let j = 0; j < doorsFront.length; j++) plate(cm((doorsFront[j] as number) + 0.8), Dc + 0.02, TOWARD_BACK, numBase + 2 + 2 * doorsFront.filter((x) => x < (doorsFront[j] as number)).length);

  // Back wall of the corridor: shut doors, the player's open one, and the stair's side where the corridor ends.
  const back: WallOpening[] = [opening(sDoor, Cs0, 1.0, false)];
  const doorsBack: number[] = [];
  for (let j = 1; j < 5; j++) {
    const s = cm(sDoor - 4.4 * j);
    if (s < Cs0 + 1.0) break;
    doorsBack.push(s);
  }
  for (const s of doorsBack) back.push(opening(s, Cs0, 1.0, true));
  back.sort(byStart);
  const backTo = cm(Wm - 0.15);
  b.wall({ s0: Cs0, d0: Bw, s1: backTo, d1: Bw, thick: WALL, y0: level, y1: wallTop, mat: "painted", tint: beige, matBack: "painted", tintBack: cream, openings: back, skirt: "dark_wood" });
  const backNo = (s: number): number => numBase + 1 + 2 * [...doorsBack, sDoor].filter((x) => x < s).length;
  for (const s of doorsBack) plate(cm(s + 0.8), Dc + CORRIDOR - 0.02, TOWARD_FRONT, backNo(s));
  plate(cm(sDoor + 0.8), Dc + CORRIDOR - 0.02, TOWARD_FRONT, backNo(sDoor));
  if (multi) {
    // The corridor ends against the stair's slot: a short wall closes the 20 cm between the flight's lane and the back wall.
    b.wall({ s0: Ss, d0: cm(Dc + LANE - 0.03), s1: Ss, d1: cm(Dc + CORRIDOR + WALL), thick: 0.1, y0: F, y1: wallTop, mat: "painted", tint: cream, openings: [] });
  } else {
    b.wall({ s0: Cs0, d0: Dc, s1: Cs0, d1: Bw, thick: WALL, y0: 0, y1: H, mat: "painted", tint: cream, openings: [] });
  }

  // The corridor's surface, from its far end to where the stair's top meets it; and the flight above floor 2.
  let flightMark: { name: string; s: number; d: number; y: number } | null = null;
  const corrFrom = closed ? cm(Cs0 + CLOSED_LANDING + CLOSED_STEPS * CLOSED_TREAD) : 0;
  if (multi) surf(corrFrom, Ss, cm(Dc - 0.05), cm(Dc + CORRIDOR + 0.05), F);
  else surf(0, Wm, cm(Fw - 0.1), cm(Bw + 0.1), 0);
  if (closed) {
    // The flight goes on up to the level above (it is shut, and never walked): steps to a lit landing in a shaft over the corridor, a barrier across it near its foot, and what a maintenance crew leaves.
    const s0 = cm(Cs0 + CLOSED_LANDING);
    const s1 = cm(Cs0 + CLOSED_LANDING + CLOSED_STEPS * CLOSED_TREAD);
    const rise = CLOSED_STEPS * RISER;
    const mid = cm(Dc + CORRIDOR / 2);
    b.display({ s0, s1, d0: Dc, d1: cm(Dc + CORRIDOR), along: "s", y0: cm(F + rise), y1: F, base: F, mat: "oak", rails: ["lo", "hi"], glass: false });
    // The closure (`furniture/closure.ts`): the way games shut a way, with real mass in layers. Before the flight, on the corridor floor, a floor-protection sheet, a yellow A-frame sign and two cones; across the flight's foot a hoarding
    // of plywood sheets 2 m high with a shut door, a hasp, tape and its signs, solid the corridor's whole width; and beyond it, over the steps, what a crew leaves under a work light.
    const stepAt = (s: number): number => cm(F + (rise * (s1 - s)) / (s1 - s0));
    const sH = cm(s1 - 0.2);
    b.block({ s: sH, d: mid, ax: 1, ad: 0, ha: 0.12, hb: CORRIDOR / 2, y0: F, y1: F + 2.2 });
    b.item("hoarding", sH, mid, TOWARD_RIGHT, [cm(CORRIDOR - 0.04)], { anywhere: true, y: F });
    const hp = cm(CORRIDOR / 2 - 0.425);
    b.decorate({ kind: "sign", s: cm(sH + 0.12), d: cm(mid + hp), y: cm(F + 1.62), face: TOWARD_RIGHT, w: 0.45, h: 0.34, text: "DANGER|NO ENTRY" });
    b.decorate({ kind: "sign", s: cm(sH + 0.12), d: cm(mid + hp), y: cm(F + 1.3), face: TOWARD_RIGHT, w: 0.45, h: 0.2, text: "CAUTION|WORK AREA" });
    b.item("floor_sheet", cm(s1 + 2.2), mid, TOWARD_LEFT, [2.0], { anywhere: true, y: F });
    b.item("a_frame", cm(s1 + 1.6), cm(mid - 0.35), TOWARD_RIGHT, [], { anywhere: true, y: F });
    b.decorate({ kind: "sign", s: cm(s1 + 1.6 + 0.14), d: cm(mid - 0.35), y: cm(F + 0.6), face: TOWARD_RIGHT, w: 0.46, h: 0.3, text: "STAIR CLOSED|MAINTENANCE" });
    for (const dd of [-0.6, 0.6]) b.item("cone", cm(s1 + 1.3), cm(mid + dd), TOWARD_RIGHT, [], { anywhere: true, y: F });
    b.item("work_light", cm(s1 - 1.4), cm(mid + 0.3), TOWARD_RIGHT, [], { anywhere: true, y: stepAt(s1 - 1.4) });
    b.light({ s: cm(s1 - 1.0), d: cm(mid + 0.1), y: cm(stepAt(s1 - 1.0) + 2.9), kind: "tube", power: 0.4, reach: 3.4, tone: [0.82, 0.93, 1.1] });
    b.item("boards_stack", cm(s1 - 2.6), cm(Dc + 0.28), TOWARD_RIGHT, [], { anywhere: true, y: stepAt(s1 - 2.6) });
    b.item("bucket", cm(s1 - 1.0), cm(mid - 0.45), TOWARD_RIGHT, [], { anywhere: true, y: stepAt(s1 - 1.0) });
    b.item("tool_chest", cm(s1 - 2.0), cm(mid - 0.4), TOWARD_RIGHT, [], { anywhere: true, y: stepAt(s1 - 2.0) });
    b.item("rubble_sacks", cm(s1 - 3.2), cm(mid + 0.4), TOWARD_RIGHT, [], { anywhere: true, y: stepAt(s1 - 3.2) });
    b.item("extension_lead", cm(s1 - 0.5), cm(mid - 0.1), TOWARD_LEFT, [1.4], { anywhere: true, y: stepAt(s1 - 0.5) });
    b.item("polythene", cm(s1 - 3.6), mid, TOWARD_RIGHT, [cm(CORRIDOR - 0.2), 2.0], { anywhere: true, y: cm(stepAt(s1 - 3.6) + 0.8) });
    b.item("step_ladder", cm(s1 - 1.8), cm(Dc + 0.5), TOWARD_RIGHT, [stepAt(s1 - 1.8) + 0.9], { anywhere: true, y: stepAt(s1 - 1.8) });
    b.item("paint_cans", cm(s1 - 0.8), cm(Dc + 0.4), TOWARD_RIGHT, [stepAt(s1 - 0.8)], { anywhere: true, y: stepAt(s1 - 0.8) });
    b.item("dust_sheet", cm(s1 - 3.9), mid, TOWARD_RIGHT, [stepAt(s1 - 3.9), rise / CLOSED_STEPS], { anywhere: true, y: stepAt(s1 - 3.9) });
    // `goin lodging flight left`: the corridor a few metres from the closure, looking at it.
    flightMark = { name: "flight", s: cm(min(Ss - 1.2, s1 + 3.6)), d: mid, y: F };
    // The shaft: its two sides and its ceiling over the slot, the landing at the flight's head, the end wall in a pale paint with a door and a lit sign, and a lamp that lights the well.
    const topY = cm(F + rise);
    const shaftTop = cm(top + SHAFT);
    for (const dd of [Fw, Bw]) b.wall({ s0: Cs0, d0: dd, s1, d1: dd, thick: WALL, y0: top, y1: shaftTop, mat: "painted", tint: cream, matBack: "painted", tintBack: cream, openings: [] });
    b.wall({ s0: Cs0, d0: Dc, s1: Cs0, d1: Bw, thick: 0.1, y0: F, y1: shaftTop, mat: "painted", tint: [1.1, 1.05, 0.95], matBack: "painted", tintBack: [1.1, 1.05, 0.95], openings: [] });
    b.slab({ kind: "ceiling", s0: Cs0, s1, d0: Dc, d1: cm(Dc + CORRIDOR), y: shaftTop, thick: 0, mat: "painted", tint: [1.15, 1.1, 1.0] });
    b.slab({ kind: "floor", s0: Cs0, s1: s0, d0: Dc, d1: cm(Dc + CORRIDOR), y: topY, thick: 0.2, mat: "oak", edge: "dark_wood" });
    b.decorate({ kind: "door_leaf", s: cm(Cs0 + 0.12), d: mid, y: cm(topY + 1.0), face: TOWARD_RIGHT, w: 1.0, h: 2.0 });
    b.decorate({ kind: "sign", s: cm(Cs0 + 0.1), d: mid, y: cm(topY + 2.0), face: TOWARD_RIGHT, w: 0.9, h: 0.22, text: "ROOF ACCESS" });
    b.light({ s: cm(Cs0 + 1.5), d: mid, y: cm(topY + 1.9), kind: "tube", power: 0.9, reach: 3.6, tone: [1, 0.96, 0.88] });
  }

  // The stair itself: flight A up from the lobby, the landing, flight B back to the corridor's floor.
  if (multi) {
    b.stair({ s0: Ss, s1: cm(Ss + run), d0: cm(Dc + LANE + 0.1), d1: cm(Dc + 2 * LANE + 0.1), along: "s", y0: 0, y1: yL, base: 0, mat: "oak", rails: ["lo", "hi"] });
    b.stair({ s0: Ss, s1: cm(Ss + run), d0: Dc, d1: cm(Dc + LANE), along: "s", y0: F, y1: yL, base: 0, mat: "oak", rails: ["lo", "hi"] });
    const lend = cm(Wm - 0.15);
    b.surface({ kind: "floor", s0: cm(Ss + run), s1: lend, d0: Dc, d1: cm(Dc + 2 * LANE + 0.1), y: yL });
    b.slab({ kind: "floor", s0: cm(Ss + run), s1: lend, d0: Dc, d1: cm(Dc + 2 * LANE + 0.1), y: yL, thick: 0.2, mat: "oak", edge: "dark_wood" });
    // The landing's open side toward the lobby is railed: a hull on it is not to step off onto the floor under it.
    b.rail({ s0: cm(Ss + run), d0: Dc, s1: lend, d1: Dc, y: yL, h: 1.0, kind: "bars", mat: "steel" });
    // The shaft's back wall on the ground floor and the corridor's wall above it are the building's; a wall closes the lobby side of the stair's far side.
    b.wall({ s0: Ss, d0: cm(Dc + 2 * LANE + 0.2), s1: lend, d1: cm(Dc + 2 * LANE + 0.2), thick: 0.1, y0: 0, y1: F - 0.3, mat: "painted", tint: [0.9, 0.85, 0.75], openings: [] });
  }

  // ---- the player's room.
  const roomY = yc;
  const hasBath = Ly >= 5.6;
  const entry = hasBath ? 2.2 : 0.8;
  // The bathroom's door is 1.0 m wide, its middle on a line of the walk tests' 0.5 m grid (a cell's middle) so that a hull is not stopped by the grid's step in a door a hull's width wide.
  const doorA = cm((floor((Rd0 + 0.35) / 0.5) + 1) * 0.5 + 0.25 - Rd0 - 0.5);
  const roomWalls = (): void => {
    const sL = cm(Rs);
    const sR = cm(Rs + ROOM_W + WALL);
    b.wall({ s0: sL, d0: Bw, s1: sL, d1: D, thick: WALL, y0: roomY, y1: wallTop, mat: "painted", tint: cream, matBack: "painted", tintBack: beige, openings: [] });
    b.wall({ s0: sR, d0: Bw, s1: sR, d1: D, thick: WALL, y0: roomY, y1: wallTop, mat: "painted", tint: teal, matBack: "painted", tintBack: cream, openings: [] });
    if (hasBath) {
      const sB = X(2.45);
      b.wall({ s0: sB, d0: Rd0, s1: sB, d1: Y(entry), thick: 0.1, y0: roomY, y1: wallTop, mat: "painted", tint: beige, tintBack: beige, matBack: "painted", openings: [{ a0: doorA, a1: cm(doorA + 1.0), head: cm(roomY + 2.05) }] });
      b.wall({ s0: sB, d0: Y(entry), s1: cm(sR), d1: Y(entry), thick: 0.1, y0: roomY, y1: wallTop, mat: "painted", tint: beige, matBack: "painted", tintBack: beige, openings: [] });
    }
  };
  roomWalls();
  // The room's floor: the whole of it but the bathroom's block.
  surf(X(0), X(ROOM_W), cm(Bw - 0.1), D, roomY);
  // The bathroom's door stands open and its floor is the room's. Its fittings: the shower in the far corner (its glass toward the door side), the toilet against the corridor's wall and the basin on the front wall.
  // They are put down first so that the room's own things keep clear of them.
  if (hasBath) {
    const bs0 = cm(X(2.45) + 0.05);
    const bs1 = X(ROOM_W);
    const bd0 = Rd0;
    const bd1 = cm(Y(entry) - 0.05);
    b.item("shower", cm(bs1 - 0.4), cm(bd1 - 0.4), TOWARD_LEFT, [], { gap: 0, margin: 0, anywhere: true, y: roomY });
    b.item("toilet", cm(bs1 - 0.5), cm(bd0 + 0.35), TOWARD_BACK, [], { gap: 0, margin: 0, anywhere: true, y: roomY });
    b.item("basin", cm(bs0 + 0.45), cm(bd1 - 0.2), TOWARD_FRONT, [], { gap: 0, margin: 0, anywhere: true, y: roomY });
    b.light({ s: cm((bs0 + bs1) / 2), d: cm((bd0 + bd1) / 2), y: roomY + 2.3, kind: "lamp", power: 0.3, reach: 2.0, tone: [1, 0.95, 0.85] });
  } else {
    // No bathroom: a corner stall in the back corner on the side across from the bed (the bed's head is on the right wall).
    b.item("shower", X(0.5), cm(D - 0.5), TOWARD_FRONT, [], { gap: 0, margin: 0, anywhere: true, y: roomY });
  }
  b.slab({ kind: "floor", s0: cm(Rs), s1: cm(Rs + ROOM_W + WALL), d0: Bw, d1: D, y: cm(roomY + 0.012), thick: 0.0, mat: "carpet", tint: [0.5, 0.4, 0.3] });
  if (!multi) b.slab({ kind: "floor", s0: 0.15, s1: cm(Wm - 0.15), d0: Dc, d1: cm(Dc + CORRIDOR), y: 0.012, thick: 0.0, mat: "carpet", tint: [0.55, 0.45, 0.38] });
  // The door's leaf stands open against the closet wall, but it is not baked into the room: it is drawn as a mesh of its own, shut or open by the local player's key (`game/town/roomLeaf.ts`). The closet front goes in the room.
  const openLeaf = { kind: "door_leaf", s: X(0.22), d: Y(0.5), y: roomY + 1.0, face: TOWARD_RIGHT, w: 1.0, h: 2.0 };
  b.decorate({ kind: "closet_front", s: X(0), d: Y(hasBath ? 1.6 : 0.9), y: roomY + 1.05, face: TOWARD_RIGHT, w: hasBath ? 1.0 : 0.6, h: 2.1 });
  // The bed: its head on the right wall, its foot toward the left, between its two bedside tables.
  const yb = cm(min(entry + 0.55 + 0.5 + 0.97, Ly - 0.97 - 0.3));
  const bedS = X(ROOM_W - 1.08 - 0.02);
  b.item("bed", bedS, Y(yb), TOWARD_LEFT, [], { gap: 0, y: roomY });
  for (const sg of [-1, 1]) {
    const dd = Y(yb + sg * 1.2);
    // Both lamps hang over the head of the bed whether or not a bedside table has the room.
    if (yb + sg * 0.78 > entry + 0.2 && yb + sg * 0.78 < Ly - 0.2) {
      b.decorate({ kind: "wall_lamp", s: X(ROOM_W), d: Y(yb + sg * 0.78), y: roomY + 1.45, face: TOWARD_LEFT, w: 0.12, h: 0.2 });
      b.light({ s: X(ROOM_W - 0.2), d: Y(yb + sg * 0.78), y: roomY + 1.45, kind: "lamp", power: 0.35, reach: 1.5, tone: [1, 0.85, 0.6] });
    }
    if (Y(yb + sg * 1.2) > D - 0.4 || yb + sg * 1.2 < entry + 0.3) continue;
    b.item("bedside", X(ROOM_W - 0.27), dd, TOWARD_LEFT, [], { gap: 0, y: roomY + 0.0 });
  }
  if (Ly >= 4.6) {
    b.item("dresser", X(0.3), Y(yb - 0.55), TOWARD_RIGHT, [], { gap: 0, y: roomY });
    if (yb + 0.1 + 1.4 < Ly - 0.1) {
      b.item("desk", X(0.32), Y(yb + 0.85), TOWARD_RIGHT, [], { gap: 0, y: roomY });
      // The chair is drawn tucked under the desk, inside its footprint, so that it holds no more of the way past than the desk does.
      b.item("chair", X(0.32), Y(yb + 0.85), TOWARD_LEFT, [], { gap: -1, y: roomY, mat: "dark_wood" });
      b.decorate({ kind: "forest_picture", s: X(0), d: Y(yb + 0.85), y: roomY + 1.65, face: TOWARD_RIGHT, w: 0.9, h: 0.72 });
      b.light({ s: X(0.4), d: Y(yb + 0.6), y: roomY + 1.2, kind: "lamp", power: 0.35, reach: 1.4, tone: [1, 0.9, 0.7] });
    }
  }
  // The room's small things: a luggage rack with a suitcase, a waste bin, a tray with a kettle and cups on the dresser, an armchair with a floor lamp in the corner by the window, a full-length mirror by the closet.
  if (Ly >= 4.6) {
    for (const dd of [yb + 2.0, yb - 1.7]) if (dd > entry + 0.4 && dd < Ly - 0.4 && b.item("luggage_rack", X(0.35), Y(dd), TOWARD_RIGHT, [], { gap: 0.05, y: roomY })) break;
    b.item("waste_bin", X(0.25), Y(min(Ly - 0.3, yb + 1.75)), TOWARD_RIGHT, [], { gap: 0.02, y: roomY });
    b.item("kettle_tray", X(0.3), Y(yb - 0.85), TOWARD_RIGHT, [], { anywhere: true, y: cm(roomY + 0.85) });
    if (Ly >= 5.2 && b.item("armchair", X(0.7), cm(D - 0.6), TOWARD_RIGHT, [], { gap: 0.05, y: roomY, mat: "mustard" })) {
      b.item("floor_lamp", X(0.3), cm(D - 1.3), TOWARD_RIGHT, [], { gap: 0.02, y: roomY });
      b.light({ s: X(0.3), d: cm(D - 1.3), y: roomY + 1.4, kind: "lamp", power: 0.3, reach: 1.6, tone: [1, 0.85, 0.6] });
    }
    if (yb - 1.25 > (hasBath ? 3.2 : 1.8)) b.decorate({ kind: "mirror", s: X(0), d: Y(hasBath ? 2.7 : 1.7), y: cm(roomY + 1.0), face: TOWARD_RIGHT, w: 0.5, h: 1.7 });
  }
  if (Ly >= 5.2) b.item("footstool", X(2.5), Y(min(yb + 1.4, Ly - 0.7)), TOWARD_LEFT, [], { gap: 0.02, y: roomY });
  // The window in the back wall (a bright pane behind a half-drawn blind) with its heater under it, and what lights the room from it.
  const winX = ROOM_W / 2 + 0.2;
  b.decorate({ kind: "lit_pane", s: X(winX), d: D, y: roomY + 1.5, face: TOWARD_FRONT, w: 1.3, h: 1.25 });
  b.windows.push({ wall: "back", a0: cm(X(winX) - 0.65), a1: cm(X(winX) + 0.65), y0: cm(roomY + 1.5 - 0.625), y1: cm(roomY + 1.5 + 0.625) });
  b.item("heater", X(winX), cm(D - 0.12), TOWARD_FRONT, [], { gap: 0, y: roomY });
  b.decorate({ kind: "curtain_pair", s: X(winX), d: D, y: cm(roomY + (UPPER - 0.2) / 2 + 0.05), face: TOWARD_FRONT, w: 1.3, h: cm(UPPER - 0.2) });
  b.item("smoke_detector", X(ROOM_W / 2), Y(Ly * 0.5), TOWARD_RIGHT, [], { anywhere: true, y: roomY });
  b.item("cornice", 0, 0, TOWARD_RIGHT, [X(0), X(ROOM_W), cm(Rd0 + WALL / 2), D], { anywhere: true, y: roomY });
  b.decorate({ kind: "light_switch", s: X(0), d: Y(1.0), y: cm(roomY + 1.2), face: TOWARD_RIGHT, w: 0.08, h: 0.12 });
  b.decorate({ kind: "fire_plan", s: X(0.25), d: Y(0.5), y: cm(roomY + 1.5), face: TOWARD_RIGHT, w: 0.3, h: 0.4 });
  b.light({ s: X(winX), d: cm(D - 0.5), y: roomY + 1.5, kind: "glow", power: 0.6, reach: 2.6, tone: [0.85, 0.92, 1] });
  b.light({ s: X(2.0), d: Y(min(2.4, Ly * 0.4)), y: roomY + 2.5, kind: "lamp", power: 0.25, reach: 2.4, tone: [1, 0.92, 0.78] });

  // ---- the corridor's fittings: wall lamps every 4 m, an exit sign toward the stair.
  const lampY = level + 1.9;
  // No wall lamp over the closed flight: it is lit by the work light and the shaft's own (a lamp beside a leaning board lights it to white).
  const lampFrom = closed ? cm(Cs0 + CLOSED_LANDING + CLOSED_STEPS * CLOSED_TREAD + 0.6) : 0;
  for (let s = Cs0 + 2; s < Cs1 - 1; s += 4) {
    if (s < lampFrom) continue;
    b.decorate({ kind: "wall_lamp", s: cm(s), d: Dc, y: lampY, face: TOWARD_BACK, w: 0.12, h: 0.2 });
    b.light({ s: cm(s), d: cm(Dc + 0.3), y: lampY, kind: "lamp", power: 0.3, reach: 2.2, tone: [1, 0.82, 0.55] });
  }
  if (multi) {
    b.decorate({ kind: "sign", s: cm(Cs1 - 0.9), d: Dc, y: level + 2.45, face: TOWARD_BACK, w: 0.5, h: 0.2, text: "EXIT" });
    b.light({ s: cm(Cs1 - 0.9), d: cm(Dc + 0.3), y: level + 2.45, kind: "glow", power: 0.12, reach: 1.2, tone: [1, 0.2, 0.15] });
  }

  // ---- the lobby: a coast motel's office, worn and warm. Pine on the office's walls, a wainscot of boards round the room, carpet, bulbs and lamps, a ceiling fan.
  const lobbyBack = multi ? D : Fw - WALL;
  const backD = multi ? D : cm(lobbyBack);
  // The counter, its returns back to the wall behind the clerk (blocks of their own: the counter's footprint is its front), the clerk, and the counter's lamp.
  const ret = cm(officeBack - counterFront - 0.7);
  b.item("reception_desk", cs, cd, TOWARD_FRONT, [CL, ret], { gap: 0.05, anywhere: true });
  for (const e of [-1, 1]) b.block({ s: cm(cs + e * (CL / 2 - 0.1)), d: cm(cd + 0.35 + ret / 2), ax: 1, ad: 0, ha: 0.1, hb: cm(ret / 2), y0: 0, y1: 1.1 });
  b.person({ s: cm(cs - 0.3), d: cm(cd + 0.75), face: TOWARD_FRONT, activity: "till", role: "staff", sits: null, family: "chair" });
  b.light({ s: cm(cs - CL / 2 + 0.35), d: cd, y: 1.45, kind: "lamp", power: 0.6, reach: 1.6, tone: [1, 0.82, 0.55] });
  // A pendant over the guest's side of the counter: the brightest place on the floor, which the room's exposure is set by (`designLight.ts`), so the lobby's ceiling lights
  // and the floors above are brought to the level they were made for.
  b.item("pendant_lamp", cs, cm(cd - 0.4), TOWARD_RIGHT, [cm(H - 1.4)], { anywhere: true });
  b.light({ s: cs, d: cm(cd - 0.4), y: cm(H - 1.5), kind: "pendant", beam: 80, power: 2.6, reach: 2.4, tone: [1, 0.88, 0.68] });
  // The wall behind the clerk: the back office's boards in a deep lobby (its front with the shut door, its sides and back), else the room's back wall or the motel's corridor wall.
  const officeDoor = cm(cs + CL / 2 - 0.55);
  if (boxed) {
    const pine = { mat: "oak", matBack: "oak", tint: PINE, tintBack: PINE, boards: BOARD, skirt: "dark_wood" } as const;
    const fw = cm(officeBack + WALL / 2);
    const bw = cm(officeBack + BOX_DEEP + WALL / 2);
    b.wall({ s0: x0, d0: fw, s1: x1, d1: fw, thick: WALL, y0: 0, y1: H, ...pine, openings: [{ a0: cm(officeDoor - 0.45 - x0), a1: cm(officeDoor + 0.45 - x0), head: 2.05, shut: true }] });
    b.wall({ s0: x0, d0: bw, s1: x1, d1: bw, thick: WALL, y0: 0, y1: H, ...pine, openings: [] });
    for (const sx of [cm(x0 + WALL / 2), cm(x1 - WALL / 2)]) b.wall({ s0: sx, d0: cm(fw + WALL / 2), s1: sx, d1: cm(bw - WALL / 2), thick: WALL, y0: 0, y1: H, ...pine, openings: [] });
    // The office's own light, so its walls' inner faces are lit (a face no light reaches has no colour to lay a picture under).
    b.light({ s: cs, d: cm((fw + bw) / 2), y: cm(H - 0.3), kind: "bulb", power: 0.5, reach: 2.0, tone: [1, 0.88, 0.68] });
    // Outside the box: the tide table on its back, the notices on one side, a king salmon on the other.
    const backFace = cm(bw + WALL / 2);
    b.decorate({ kind: "tide_chart", s: cs, d: backFace, y: 1.65, face: TOWARD_BACK, w: min(2.0, CL), h: 1.3 });
    const sideMid = cm((fw + bw) / 2);
    b.decorate({ kind: "notice_board", s: x0, d: sideMid, y: 1.5, face: TOWARD_LEFT, w: 0.9, h: 0.7 });
    b.decorate({ kind: "mounted_fish", s: x1, d: sideMid, y: 1.7, face: TOWARD_RIGHT, w: 1.1, h: 0.44 });
  } else if (multi) {
    // The back wall is behind the clerk: boards on it the office's width.
    b.decorate({ kind: "wall_panelling", s: cs, d: officeBack, y: cm(min(H - 0.2, 2.6) / 2), face: TOWARD_FRONT, w: cm(CL + 1.0), h: cm(min(H - 0.2, 2.6)), text: "1:0" });
  }
  // On the wall behind the clerk: the key board with its tags, a calendar, and the lodging's name painted on a board over it all.
  const behind = boxed ? officeBack : cm(officeBack - 0.01);
  b.decorate({ kind: "key_board", s: cm(cs - CL / 2 + 0.6), d: behind, y: 1.55, face: TOWARD_FRONT, w: 0.7, h: 0.55 });
  b.decorate({ kind: "old_photo", s: cm(cs - CL / 2 + 1.35), d: behind, y: 1.6, face: TOWARD_FRONT, w: 0.4, h: 0.5 });
  b.decorate({ kind: "sign", s: cs, d: behind, y: cm(min(2.45, H - 0.35)), face: TOWARD_FRONT, w: min(1.6, CL - 0.4), h: 0.3, text: shortName(site.name) });

  // Walls round the room: a wainscot of boards to a metre on the side walls and the back, and a few things hung over it.
  // (A layout that is reflected is reflected about the width on the half-metre grid, so its side walls stand, in its own frame, at `Wm - W` and `Wm`; else at 0 and `W`.)
  const leftS = flipped ? cm(Wm - W) : 0;
  const rightS = flipped ? Wm : W;
  const wains = (wall: "left" | "right", a: number, z: number): void => {
    if (z - a < 0.6) return;
    b.decorate({ kind: "wall_panelling", s: wall === "left" ? leftS : rightS, d: cm((a + z) / 2), y: 0.5, face: wall === "left" ? TOWARD_RIGHT : TOWARD_LEFT, w: cm(z - a), h: 1.0, text: "1:0" });
  };
  wains("left", 0.4, cm(backD - 0.4));
  if (!multi) wains("right", 0.4, cm(backD - 0.4));
  else wains("right", 0.4, cm(Dc - 0.6));

  let loungeMark = cm(min(Ss - 3.5, max(4.5, Wm * 0.45)));
  /** A ceiling bulb in a flush shade and its light. */
  const bulb = (s: number, dd: number): void => {
    b.item("downlight", cm(s), cm(dd), TOWARD_RIGHT, [], { anywhere: true });
    b.light({ s: cm(s), d: cm(dd), y: cm(H - 0.1), kind: "bulb", beam: 80, power: 2.0, reach: 2.2, tone: [1, 0.92, 0.78] });
  };
  const seats = ["orange", "mustard", "grey", "green"];
  /** A sitting group facing the front windows' light: a worn couch with its back to the street, two armchairs across a wooden table, a rug, a lamp; a ceiling fan over it. Answers whether it was put down. */
  const group = (sx: number, k: number, person: boolean): boolean => {
    if (!b.fits("sofa", sx, 1.0, TOWARD_BACK, [2.4], { gap: 0.05 }) || !b.fits("armchair", cm(sx - 0.8), 3.5, TOWARD_FRONT, [], { gap: 0.05 }) || !b.fits("armchair", cm(sx + 0.8), 3.5, TOWARD_FRONT, [], { gap: 0.05 })) return false;
    b.item("sofa", sx, 1.0, TOWARD_BACK, [2.4], { gap: 0.05, mat: seats[k % seats.length] as string });
    b.item("armchair", cm(sx - 0.8), 3.5, TOWARD_FRONT, [], { gap: 0.05, mat: seats[(k + 2) % seats.length] as string });
    b.item("armchair", cm(sx + 0.8), 3.5, TOWARD_FRONT, [], { gap: 0.05, mat: seats[(k + 3) % seats.length] as string });
    b.item("oval_table", sx, 2.4, TOWARD_BACK, [], { gap: 0.05 });
    b.item("carpet_inset", sx, 2.3, TOWARD_BACK, [3.6, 3.2, 1], { anywhere: true });
    if (b.item("floor_lamp", cm(sx + 1.6), 0.6, TOWARD_BACK, [], { gap: 0.05 })) b.light({ s: cm(sx + 1.6), d: 0.6, y: 1.4, kind: "lamp", power: 0.7, reach: 1.7, tone: [1, 0.82, 0.55] });
    if (b.item("side_table", cm(sx - 1.6), 0.7, TOWARD_BACK, [], { gap: 0.05 })) b.light({ s: cm(sx - 1.6), d: 0.7, y: 1.0, kind: "lamp", power: 0.5, reach: 1.3, tone: [1, 0.82, 0.55] });
    b.item("ceiling_fan", sx, 2.2, TOWARD_RIGHT, [], { anywhere: true });
    b.light({ s: sx, d: 2.2, y: cm(H - 0.45), kind: "bulb", beam: 80, power: 2.0, reach: 2.2, tone: [1, 0.92, 0.78] });
    if (person) b.person({ s: cm(sx - 0.5), d: 0.95, face: TOWARD_BACK, activity: "sit_rest", role: "customer", sits: 0.45, family: "chair" });
    loungeMark = cm(sx);
    return true;
  };
  // By the street door: the brochure rack and the papers, a coat stand.
  if (!b.item("brochure_rack", cm(zoneR + 0.45), 0.4, TOWARD_BACK, [], { gap: 0.1 })) b.item("brochure_rack", cm(zoneL - 0.45), 0.4, TOWARD_BACK, [], { gap: 0.1 });
  if (!b.item("newspaper_rack", cm(zoneL - 0.45), 0.4, TOWARD_BACK, [], { gap: 0.1 })) b.item("newspaper_rack", cm(zoneR + 1.2), 0.4, TOWARD_BACK, [], { gap: 0.1 });
  b.item("coat_stand", cm(zoneL - 1.2), 0.4, TOWARD_BACK, [], { gap: 0.1 });

  if (!small) {
    // ---- the lounge by the front windows, on the side away from the office first, then the other side where it has the room.
    let placed = 0;
    for (let sx = cm(Ss - 2.6); sx >= cm(x1 + 2.0) && placed < 3; sx = cm(sx - 0.5)) if (group(sx, placed, placed === 0)) {
      placed++;
      sx = cm(sx - 4.4);
    }
    for (let sx = cm(x0 - 2.0); sx >= 2.2 && placed < 4; sx = cm(sx - 0.5)) if (group(sx, placed, placed === 0)) {
      placed++;
      sx = cm(sx - 4.4);
    }
    // ---- the wood stove on the back wall, its firewood, two armchairs drawn up to it, a salmon over it; the warmest corner.
    const stoveS = cm(min(Ss - 2.2, max(x1 + 2.2, Ss * 0.75)));
    if (b.item("wood_stove", stoveS, cm(D - 0.55), TOWARD_FRONT, [cm(H - 1.6)], { gap: 0.1 })) {
      b.light({ s: stoveS, d: cm(D - 0.9), y: 0.45, kind: "glow", power: 0.25, reach: 1.6, tone: [1, 0.45, 0.15] });
      b.item("firewood_stack", cm(stoveS + 1.0), cm(D - 0.35), TOWARD_FRONT, [], { gap: 0.1 });
      b.item("armchair", cm(stoveS - 0.75), cm(D - 2.2), TOWARD_BACK, [], { gap: 0.1, mat: "green" });
      b.item("armchair", cm(stoveS + 0.75), cm(D - 2.2), TOWARD_BACK, [], { gap: 0.1, mat: "orange" });
      b.item("carpet_inset", stoveS, cm(D - 1.9), TOWARD_BACK, [2.8, 2.4, 1], { anywhere: true });
      b.person({ s: cm(stoveS + 0.75), d: cm(D - 2.2), face: TOWARD_BACK, activity: "sit_rest", role: "customer", sits: 0.45, family: "chair" });
    }
    // ---- breakfast: the coffee on a counter against the back wall, and square tables with wooden chairs before it.
    const roomy = lobbyBack >= 10;
    const coffeeS = cm(max(x1 + 1.6, min(stoveS - 3.4, Ss * 0.45)));
    if (!b.item("coffee_station", coffeeS, cm(D - 0.38), TOWARD_FRONT, [1.8], { gap: 0.05 })) b.item("coffee_station", cm(x0 - 1.4), cm(D - 0.38), TOWARD_FRONT, [1.8], { gap: 0.05 });
    b.light({ s: coffeeS, d: cm(D - 0.9), y: 2.3, kind: "strip", power: 0.15, reach: 1.6, tone: [1, 0.86, 0.64] });
    // Two rows where the hall is deep (along the back, and a second row a table's room before it), on both sides of the office; each table with two wooden chairs and a bulb over it.
    const rows = roomy ? [cm(D - 2.9), cm(D - 5.4)] : [cm(D - 2.9)];
    const most = roomy ? 8 : 2;
    let put = 0;
    for (const tableD of rows) for (let s = 1.6; s <= Ss - 1.6 && put < most; s = cm(s + 0.5)) {
      if (!b.fits("square_table", s, tableD, TOWARD_BACK, [0.4], { gap: 1.0 }) || !b.fits("chair", cm(s - 0.72), tableD, TOWARD_RIGHT, [], { gap: 0.05 }) || !b.fits("chair", cm(s + 0.72), tableD, TOWARD_LEFT, [], { gap: 0.05 })) continue;
      b.item("square_table", s, tableD, TOWARD_BACK, [0.4], { gap: 1.0, mat: "oak" });
      for (const f of [TOWARD_LEFT, TOWARD_RIGHT]) b.item("chair", cm(s + f.s * 0.72), tableD, { s: -f.s, d: 0 }, [], { gap: 0.05, mat: "oak" });
      put++;
      // A walkway of over a metre between one table's chairs and the next's.
      s = cm(s + 2.6);
    }
    // ---- benches along the back wall where nothing else stands, plants, the stair hall's bench.
    for (let s = 1.2; s < Ss - 1; s += 2.4) b.item("window_bench", cm(s), cm(D - 0.35), TOWARD_FRONT, [1.6], { gap: 0.3 });
    b.item("plant", cm(Ss + 0.5), cm(D - 0.5), TOWARD_FRONT, [], { gap: 0.05 });
    // ---- the room's old timber posts, on a grid of 6 m in a deep hall.
    if (roomy) for (let s = 6; s < Ss - 2; s += 6) for (const dd of D >= 12.5 ? [9.6] : []) b.item("column", cm(s), cm(dd), TOWARD_BACK, [cm(H), 1], { gap: 0.6 });
    // Glass floats in a net under the ceiling over the middle of the room.
    if (H >= 2.9) b.item("float_net", cm((x1 + Ss) / 2), cm(min(D - 3.5, 6.0)), TOWARD_RIGHT, [1.2, 0.5], { anywhere: true });
    // ---- the ceiling: bulbs in rows where nothing else lights it.
    for (let s = 2.4; s <= Ss - 1.2; s += 3.0) for (let dd = 2.0; dd <= D - 1.0; dd += 3.0) if ((s < x0 - 0.5 || s > x1 + 0.5 || dd > officeTo + 0.5) && !b.items.some((i) => i.kind === "ceiling_fan" && abs(i.s - s) < 1.5 && abs(i.d - dd) < 1.5)) bulb(s, dd);
  } else {
    // ---- a small lodging: two armchairs and a low table in the room by the office, the coffee, a plant.
    const sx = cm(min(Ss - 2.2, max(x1 + 1.6, Wm * 0.6)));
    if (b.item("armchair", cm(sx - 0.8), 2.4, TOWARD_RIGHT, [], { gap: 0.05, mat: "orange" })) b.person({ s: cm(sx - 0.8), d: 2.4, face: TOWARD_RIGHT, activity: "sit_rest", role: "customer", sits: 0.45, family: "chair" });
    b.item("armchair", cm(sx + 0.8), 2.4, TOWARD_LEFT, [], { gap: 0.05, mat: "green" });
    b.item("oval_table", sx, 2.4, TOWARD_BACK, [], { gap: 0.05 });
    b.item("carpet_inset", sx, 2.4, TOWARD_BACK, [2.8, 2.0, 1], { anywhere: true });
    b.item("ceiling_fan", sx, 2.4, TOWARD_RIGHT, [], { anywhere: true });
    loungeMark = sx;
    b.item("coffee_station", cm(min(Ss - 1.4, sx + 0.2)), cm(backD - 0.38), TOWARD_FRONT, [1.6], { gap: 0.05 });
    for (let s = 2.4; s <= Ss - 1.2; s += 3.0) for (let dd = 1.8; dd <= backD - 1.0; dd += 3.0) if (s < x0 - 0.5 || s > x1 + 0.5 || dd > officeTo + 0.5) bulb(s, dd);
  }

  // ---- what fills the walls and the corners: plants, old photographs of the harbour hung in groups, a clock.
  const spots: readonly (readonly [number, number])[] = [[0.7, 0.7], [Wm - 0.7, 0.7], [Ss - 1.6, backD - 0.7], [0.7, backD - 0.7], [cm(Ss * 0.35), 3.0]];
  const nPlants = small ? 2 : 3;
  for (let k = 0, put = 0; k < spots.length && put < nPlants; k++) if (b.item("plant", (spots[k] as readonly [number, number])[0], (spots[k] as readonly [number, number])[1], TOWARD_BACK, [], { gap: 0.1 })) put++;
  let g = 0;
  for (let s = 1.6; s < Ss - 1.0; s += 3.0) {
    if (b.items.some((i) => ["coffee_station", "wood_stove"].includes(i.kind) && abs(i.s - s) < 1.6 && i.d > backD - 0.8)) continue;
    b.hang("back", cm(s), cm(1.9 + 0.1 * (g % 3)), g++ + id);
  }
  for (let k = 0; k < 3; k++) {
    b.decorate({ kind: "old_photo", s: leftS, d: cm(1.6 + k * 1.1), y: cm(1.75 + 0.1 * (k % 2)), face: TOWARD_RIGHT, w: 0.5, h: 0.4 });
  }
  if (!small) {
    const cl = onWall("back", cm(Ss * 0.5 + 1), W, D);
    b.decorate({ kind: "clock", s: cl.s, d: backD, y: min(H - 0.5, 2.6), face: cl.face, w: 0.35, h: 0.35 });
  }
  if (multi) {
    // The corridor: pictures between the doors, an extinguisher by the stair.
    const nearDoor = (s: number): boolean => [...doorsFront, ...doorsBack, sDoor, niche].some((x) => Math.abs(x - s) < 1.6);
    for (let s = Cs0 + 4.2; s < Cs1 - 2; s += 4.4) if (!nearDoor(s)) b.hang("front", cm(s), level + 1.6, 1 + (g++ % 2));
    b.decorate({ kind: "extinguisher", s: cm(Cs1 - 2.2), d: Dc, y: level + 1.3, face: TOWARD_BACK, w: 0.15, h: 0.5 });
    for (let s = Cs0 + 2.4; s < Cs1 - 2; s += 4.4) if (!nearDoor(s)) b.decorate({ kind: "art", s: cm(s), d: Dc + CORRIDOR, y: level + 1.6, face: TOWARD_FRONT, w: 0.6, h: 0.45 });
  }

  // ---- the people of the room: none; the room is the player's.
  // The named place at the back of the lobby: the first stretch of open floor along it from a third of the way across.
  let backMark = cm(max(2.5, Ss * 0.3));
  for (let s = backMark; s < Ss - 1; s = cm(s + 0.5)) if (b.fits("plant", s, cm(backD - 1.6), TOWARD_BACK, [], { gap: 0.6, anywhere: true })) {
    backMark = s;
    break;
  }
  const marks = [
    { name: "back", s: backMark, d: cm(backD - 1.6), y: 0 },
    { name: "corridor", s: cm(max(Cs0 + 1.2, min(Cs1 - 1.2, sDoor - 2.5))), d: cm(Dc + CORRIDOR / 2), y: yc },
    { name: "stair", s: cm(multi ? Ss - 0.9 : sDoor), d: cm(multi ? Dc + LANE + 1.0 : Fw - 1.0), y: 0 },
    { name: "lounge", s: loungeMark, d: cm(min(4.8, lobbyBack - 1.2)), y: 0 },
    ...(flightMark === null ? [] : [flightMark]),
    { name: "room", s: X(1.2), d: Y(entry + 0.3), y: roomY },
    ...(closed ? [{ name: "beyond", s: cm(Cs0 + 0.6), d: cm(Dc + CORRIDOR / 2), y: F + 1.0 }] : []),
  ];
  // The player's room's door, locked until they check in: a block across its doorway for a walker without the key, the room behind it, where the door's line is offered in the corridor, the leaf
  // open (as it stands against the closet wall) and shut (in the doorway, facing the corridor), its number as its plate says, and whether it is up the stairs.
  const lock: RoomLock = {
    block: { s: sDoor, d: Bw, ax: 1, ad: 0, ha: 0.55, hb: WALL / 2, y0: yc, y1: cm(yc + 2.05) },
    room: { s0: cm(Rs + WALL / 2), s1: X(ROOM_W), d0: cm(Bw + WALL / 2), d1: D, y: yc },
    at: { s: sDoor, d: cm(Bw - WALL / 2 - 0.5), y: yc },
    leaf: {
      open: { ...openLeaf, id: b.decor.length },
      shut: { kind: "door_leaf", s: sDoor, d: Bw, y: yc + 1.0, face: TOWARD_FRONT, w: 1.0, h: 2.0, id: b.decor.length + 1 },
    },
    number: backNo(sDoor),
    upstairs: multi,
  };
  // Where a guest stands to check in: the floor before the counter, its length less its ends, from a hand's breadth before its front back a metre.
  // The zone runs up to the counter's face: a guest who walks into the counter (a hull's centre `HULL_RADIUS` off it) is in it, and so is one a step back.
  const deskD1 = cm(counterFront - 0.2);
  const desk: DeskZone = { s0: cm(cs - CL / 2 + 0.3), s1: cm(cs + CL / 2 - 0.3), d0: cm(deskD1 - 1.4), d1: deskD1, y: 0 };
  const wallFinish = { mat: "painted", tint: [1.2, 1.08, 0.86] as [number, number, number], skirt: "dark_wood" };
  return b.build({
    name: "lodging",
    legacy: false,
    doorS: site.doorS,
    doorWidth: site.doorWidth,
    doorHead: min(2.05, H - 0.2),
    arrive: arrivalOf(W, site.doorS),
    shell: { front: wallFinish, left: wallFinish, right: wallFinish, back: wallFinish, floor: "carpet", ceiling: "painted" },
    mood: { exposure: 2.1, ambient: [1, 0.93, 0.8], ambientK: 0.01, day: 0.75, bounce: 1.55, fill: 0.7 },
    ...(multi ? { cuts: [cm(F - 0.15)] } : {}),
    frontCurtains: !small,
    marks,
    lock,
    desk,
  });
}

