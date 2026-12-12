/**
 * The grocery: the town's shop room with aisles, written against the width and depth it is given (the building's depth less a metre, no more than 13.5 m), for the downtown's open groceries (`townShops.ts`).
 *
 * The family has three arrangements, picked by the unit's own hash (`dressingOf`) and stepped down to the first that the room is big enough for. Every layout is written for the checkout on the left and mirrored when the
 * hash (or the door, which keeps the checkout out of its way) puts the checkout on the right, so the one set of numbers serves both sides. A free run of stock is 0.6 m deep and every aisle beside one is 1.4 m clear or more.
 *
 * - **straight** (6.5 by 7.0 m and up): the checkout is a counter 2.0 m long down the side wall behind the front hall, 1.0 m out from it, the clerk's aisle behind shut by sideboards. Runs of stock go front to back, with shelving
 *   down the right wall and across the back wall. From the door the aisles recede to the back wall.
 * - **side counter** (8.0 by 9.0 m): a long counter, 3.5 m, down the side wall from the hall to the middle of the room, with the till at its front end, and a deli counter with a pastry case in the back half of the opposite wall. The
 *   stock stands in rows across the room, in pairs back to back, behind a front hall and a main aisle along each wall. From the door the rows are seen end on, and the long counter is at your elbow.
 * - **island** (9.0 by 10.0 m): the checkout across the front corner, its clerk's aisle at the front wall, shelving along the side wall and the back wall in an L, low sideboards down the other side wall, and a free island of stock
 *   in the middle with a lane all round it. From the door the island stands in the open floor, and the till is beside you.
 *
 * The street door's zone and the way in are reserved. The customer's place at the checkout (the mark `counter`) is 0.55 m in front of its customers' face.
 *
 * Simulation code: the arithmetic of AGENTS.md applies.
 */
import { DesignBuilder, FRONT_WALL, cm, hash01, onWall, type Design, type Spot } from "../design.js";
import { arrivalOf } from "../convert.js";
import { footOf } from "../kinds.js";
import { groceryFits } from "../townShops.js";

const { floor, max, min } = Math;

export type AisleSite = { readonly id: number; readonly width: number; readonly maxDepth: number; readonly height: number; readonly doorS: number; readonly doorWidth: number; readonly name: string };
export type Arrangement = "straight" | "side-counter" | "island";
export const ARRANGEMENTS: readonly Arrangement[] = ["straight", "side-counter", "island"];
/** The smallest (width, depth) each arrangement is made at, metres. */
export const ARRANGEMENT_MIN: Readonly<Record<Arrangement, readonly [number, number]>> = { straight: [6.5, 7.0], "side-counter": [8.0, 9.0], island: [9.0, 10.0] };
/** The deepest a grocery room is made. */
export const AISLE_DEPTH_MAX = 13.5;

/** What the unit's hash decides about its room: the arrangement, the palette (0 to 3), the stock (0 to 2) and whether the checkout is on the left. Pure, so that a test and the furniture agree. */
export type Dressing = { readonly arrangement: Arrangement; readonly palette: number; readonly goods: number; readonly tillLeft: boolean };

const TOWARD_RIGHT: Spot = { s: 1, d: 0 };
const TOWARD_LEFT: Spot = { s: -1, d: 0 };
const TOWARD_BACK: Spot = { s: 0, d: 1 };
const TOWARD_FRONT: Spot = { s: 0, d: -1 };

/** The counter's middle from the side wall (1.0 m for the clerk's aisle and half the 0.65 m top), the customers' face of it, and the place a customer stands (0.55 m from it). */
const COUNTER_S = 1.33;
const COUNTER_FACE = 1.655;
const SPOT_S = 2.2;
/** A free run of stock is 0.6 m deep, a pair back to back 1.22 m, and an aisle beside one is at least 1.4 m clear. */
const RUN_DEEP = 0.6;
const PAIR_DEEP = 1.22;
const AISLE_MIN = 1.4;
/** The shelving down a side wall takes 0.48 m. */
const WALL_SHELF = 0.48;
/** Where the front hall ends: nothing stands in it but what the entry keeps (the door's zone and way). */
const HALL = 2.6;

/** The room across the front a checkout may take from the wall, to the door's zone (0.55 m either side of the door's width, and a centimetre). */
function frontSpace(site: AisleSite, left: boolean): number {
  return (left ? site.doorS : site.width - site.doorS) - site.doorWidth / 2 - 0.56;
}

/** The arrangement a site is made as: the hash's pick (`hash01(id, 11)`, thirds in `ARRANGEMENTS` order), stepped down (island, side counter, straight) to the first that fits (the island's checkout across the front also needs 2.0 m of the front wall beside the door's zone). */
export function arrangementOf(site: AisleSite): Arrangement {
  let k = min(2, floor(hash01(site.id, 11) * 3));
  while (k > 0) {
    const [w, d] = ARRANGEMENT_MIN[ARRANGEMENTS[k] as Arrangement];
    const room = site.width >= w && site.maxDepth >= d;
    if (room && (k < 2 || max(frontSpace(site, true), frontSpace(site, false)) >= 2.0)) break;
    k--;
  }
  return ARRANGEMENTS[k] as Arrangement;
}

/** The depth the room is made at: what the building has less a metre, no more than 13.5 m. */
export function aisleDepth(maxDepth: number): number {
  return cm(min(maxDepth, AISLE_DEPTH_MAX));
}

/** Whether the checkout is on the left: the hash's pick, unless the door is where the checkout would stand in the way in (nearer than 2.5 m to that side along the wall; for the island, less than 2.5 m of the front wall free of the door's zone). */
function tillLeftOf(site: AisleSite, arrangement: Arrangement): boolean {
  const left = hash01(site.id, 13) < 0.5;
  if (arrangement === "island") {
    const here = frontSpace(site, left);
    return here >= 2.5 || here >= frontSpace(site, !left) ? left : !left;
  }
  const near = left ? site.doorS : site.width - site.doorS;
  return near >= 2.5 ? left : !left;
}

export function dressingOf(site: AisleSite): Dressing {
  const arrangement = arrangementOf(site);
  return { arrangement, palette: min(3, floor(hash01(site.id, 12) * 4)), goods: min(2, floor(hash01(site.id, 14) * 3)), tillLeft: tillLeftOf(site, arrangement) };
}

type Rgb = [number, number, number];
/** The four palettes: walls, wainscot, ceiling and the lamps' tone. White and green (the village store's), cream and navy, pale blue and red, sage and tan. */
const PALETTES: readonly { readonly wall: Rgb; readonly wainscot: Rgb; readonly ceiling: Rgb; readonly tone: Rgb }[] = [
  { wall: [1.15, 1.1, 1.0], wainscot: [0.3, 0.45, 0.35], ceiling: [1.0, 0.97, 0.9], tone: [1, 0.94, 0.82] },
  { wall: [1.12, 1.03, 0.84], wainscot: [0.2, 0.27, 0.5], ceiling: [1.0, 0.95, 0.85], tone: [1, 0.92, 0.78] },
  { wall: [0.84, 0.95, 1.15], wainscot: [0.62, 0.2, 0.2], ceiling: [0.95, 0.98, 1.05], tone: [0.96, 0.97, 1] },
  { wall: [0.86, 1.0, 0.86], wainscot: [0.72, 0.58, 0.38], ceiling: [1.0, 0.98, 0.9], tone: [1, 0.95, 0.8] },
];

/** The pieces a free run is made of (a kind and its length), by the stock: dry goods, tins and jars, and a mix. */
const STOCK: readonly (readonly (readonly [string, number])[])[] = [
  [["planter", 1.6], ["crate_stack", 0.8], ["crate_stack", 0.8], ["planter", 1.2]],
  [["crate_stack", 0.8], ["crate_stack", 0.8], ["planter", 2.0], ["crate_stack", 0.8]],
  [["planter", 1.0], ["crate_stack", 0.8], ["planter", 1.6], ["crate_stack", 0.8]],
];

/** A browsing customer's place: where they stand and the way they face. */
type Place = { readonly s: number; readonly d: number; readonly face: Spot };
/** What a layout hands back: the keeper's place at the till, the customer's place at the counter (the mark), and the places a customer may stand to browse. */
type Layout = { readonly keeper: Place; readonly spot: Spot; readonly browse: readonly Place[] };

/** The design; throws for a site under the straight minimum (callers asked `groceryFits` first). */
export function aisleDesign(site: AisleSite): Design {
  if (!groceryFits(site.width, site.maxDepth)) throw new Error(`a grocery of ${site.width} by ${site.maxDepth} m is under the smallest arrangement`);
  const W = site.width;
  const D = aisleDepth(site.maxDepth);
  const H = site.height;
  const b = new DesignBuilder(W, D, H, site.id, footOf);
  const roll = (salt: number): number => b.roll(salt);
  const { arrangement, palette, goods, tillLeft: left } = dressingOf(site);
  const look = PALETTES[palette] as (typeof PALETTES)[number];

  // The layouts are written for the checkout on the left: `X` turns a place into the room's, `F` a facing.
  const X = (s: number): number => (left ? s : cm(W - s));
  const F = (f: Spot): Spot => (left ? f : { s: f.s === 0 ? 0 : -f.s, d: f.d });
  const put = (kind: string, s: number, d: number, face: Spot, p: readonly number[] = [], opts: { readonly gap?: number; readonly margin?: number; readonly anywhere?: boolean; readonly y?: number } = {}): boolean => b.item(kind, X(s), cm(d), F(face), p, opts);
  const keep = (s0: number, s1: number, d0: number, d1: number): void => b.reserve(left ? { s0, s1, d0, d1 } : { s0: cm(W - s1), s1: cm(W - s0), d0, d1 });

  // ---- what is kept clear: the door's zone and the way in.
  const zoneL = site.doorS - site.doorWidth / 2 - 0.55;
  const zoneR = site.doorS + site.doorWidth / 2 + 0.55;
  const way = max(2.5, min(3, D * 0.4));
  b.reserve({ s0: zoneL - 0.01, s1: zoneR + 0.01, d0: 0, d1: 2.5 });
  b.reserve({ s0: site.doorS - 0.7, s1: site.doorS + 0.7, d0: 0, d1: way });

  b.slab({ kind: "floor", s0: 0, s1: W, d0: FRONT_WALL, d1: D, y: 0, thick: 0, mat: "oak", tint: [0.95, 0.85, 0.75] });
  b.slab({ kind: "ceiling", s0: 0, s1: W, d0: FRONT_WALL, d1: D, y: H, thick: 0, mat: "painted", tint: look.ceiling });
  b.surface({ kind: "floor", s0: 0, s1: W, d0: 0, d1: D, y: 0 });

  // ---- shared parts of the layouts.
  const pieces = STOCK[goods] as (typeof STOCK)[number];
  /** A free run of stock along `d` (at `s`, from `d0` to `d1`) or along `s` (at `d`, from `s0` to `s1`), facing `face`, pieces in turn from `k`. */
  const run = (along: "d" | "s", at: number, from: number, to: number, face: Spot, k: number, gap = 0.1): void => {
    let t = from;
    for (let i = 0; t + 0.5 <= to; i++) {
      const [kind, len] = pieces[(i + k) % pieces.length] as (typeof pieces)[number];
      const l = min(len, to - t);
      const p = kind === "planter" ? [cm(l)] : [];
      const ok = along === "d" ? put(kind, at, t + l / 2, face, p, { gap }) : put(kind, t + l / 2, at, face, p, { gap });
      t += ok ? l + 0.1 : 0.4;
    }
  };
  /** Shelving down the left wall (`s` 0.26) from `d0` to `d1`, and the right wall's, in pieces of 2.0 m. */
  const sideShelves = (d0: number, d1: number, leftWall: boolean, rightWall: boolean): void => {
    for (let d = d0 + 1.0; d + 1.0 <= d1; d += 2.1) {
      if (leftWall) put("shelf_wall", 0.26, d, TOWARD_RIGHT, [2.0, 1], { gap: 0.1 });
      if (rightWall) put("shelf_wall", cm(W - 0.26), d, TOWARD_LEFT, [2.0, 1], { gap: 0.1 });
    }
  };
  /** The shelving across the back wall, from the left corner's shelving to the right corner's, with the back-room door between. */
  const archS = cm(W / 2 + (roll(19) - 0.5) * min(4, W - 5));
  const backShelves = (): void => {
    b.item("archway", archS, cm(D - 0.12), TOWARD_FRONT, [1.1], { gap: 0.02 });
    for (let s = 0.55 + 1.0; s + 1.0 <= W - 0.55; s += 2.1) b.item("shelf_wall", cm(s), cm(D - 0.26), TOWARD_FRONT, [2.0, 1], { gap: 0.1, margin: 0.02 });
  };
  /** A counter with the clerk's aisle behind it, down the left wall: `len` long at `d`, shut by sideboards, with the pastry case and a till's things on it. */
  const wallCounter = (len: number, d: number): void => {
    put("cafe_counter", COUNTER_S, d, TOWARD_RIGHT, [len], { gap: 0, anywhere: true });
    for (let t = d - len / 2 + 0.6; t <= d + len / 2; t += 1.2) put("sideboard", 0.25, t, TOWARD_RIGHT, [], { gap: 0, anywhere: true });
    put("pastry_case", COUNTER_S, d - len / 2 + 0.6, TOWARD_RIGHT, [1.1], { anywhere: true, y: 1.0 });
    put("tabletop", COUNTER_S, d - len / 2 + 1.5, TOWARD_RIGHT, [2], { anywhere: true, y: 1.0 });
    b.light({ s: X(0.9), d: cm(d - len / 2 + 0.8), y: 2.2, kind: "strip", power: 0.8, reach: 2.0, tone: [1, 0.88, 0.62] });
  };

  let layout: Layout;
  if (arrangement === "straight") {
    // ---- the checkout 2.0 m long down the left wall behind the front hall, at a depth the hash picks.
    const tillD = cm(3.7 + 0.5 * floor(roll(18) * min(4, 1 + floor((D - 7.4) / 0.5))));
    keep(COUNTER_FACE, COUNTER_FACE + AISLE_MIN, 2.0, tillD + 1.2);
    wallCounter(2.0, tillD);
    sideShelves(HALL, D - 0.5, true, true);
    backShelves();
    // Free runs, front to back, with aisles between them and the shelving.
    const xL = COUNTER_FACE;
    const xR = W - WALL_SHELF;
    const n = max(0, floor((xR - xL - AISLE_MIN) / (RUN_DEEP + AISLE_MIN)));
    const aisle = (xR - xL - RUN_DEEP * n) / (n + 1);
    const runEnd = D - 2.4;
    for (let k = 0; k < n; k++) run("d", cm(xL + aisle * (k + 1) + RUN_DEEP * k + RUN_DEEP / 2), HALL, runEnd, TOWARD_RIGHT, k);
    // Customers browse in the aisles after the checkout's own, at the front or the back of them.
    const browse: Place[] = [];
    for (let j = 1; j <= n; j++) {
      const s = cm(xL + (aisle + RUN_DEEP) * j + aisle / 2);
      browse.push({ s, d: cm(HALL + 0.4), face: j % 2 === 0 ? TOWARD_RIGHT : TOWARD_LEFT });
      browse.push({ s, d: cm(runEnd - 0.4), face: j % 2 === 0 ? TOWARD_LEFT : TOWARD_RIGHT });
    }
    layout = { keeper: { s: 0.75, d: tillD, face: TOWARD_RIGHT }, spot: { s: SPOT_S, d: tillD }, browse };
  } else if (arrangement === "side-counter") {
    // ---- a counter 3.5 m long down the left wall from the front hall, the till at its front end; across the room the deli counter with its pastry case in the back half of the right wall.
    const len = 3.5;
    const counterD = cm(HALL + 0.1 + len / 2);
    keep(COUNTER_FACE, COUNTER_FACE + AISLE_MIN, 2.0, counterD + len / 2 + 0.3);
    wallCounter(len, counterD);
    const deliD = cm(D - 4.2);
    put("cafe_counter", cm(W - COUNTER_S), deliD, TOWARD_LEFT, [2.5], { gap: 0, anywhere: true });
    for (const t of [deliD - 0.6, deliD + 0.6]) put("sideboard", cm(W - 0.25), t, TOWARD_LEFT, [], { gap: 0, anywhere: true });
    put("pastry_case", cm(W - COUNTER_S), deliD - 0.5, TOWARD_LEFT, [1.1], { anywhere: true, y: 1.0 });
    put("tabletop", cm(W - COUNTER_S), deliD + 0.5, TOWARD_LEFT, [4], { anywhere: true, y: 1.0 });
    sideShelves(HALL, D - 0.5, false, true);
    // The left wall's shelving past the long counter, to the back corner.
    for (let d = counterD + len / 2 + 0.5 + 1.0; d + 1.0 <= D - 0.5; d += 2.1) put("shelf_wall", 0.26, d, TOWARD_RIGHT, [2.0, 1], { gap: 0.1 });
    backShelves();
    // Rows of stock across the room, in pairs back to back: each pair 1.22 m deep with 1.4 m aisles, from the first lane beside the counter to the lane before the deli.
    const xa = COUNTER_FACE + AISLE_MIN;
    const xb = cm(W - COUNTER_FACE - AISLE_MIN);
    const rows = floor((D - 1.9 - PAIR_DEEP / 2 - 3.72) / (PAIR_DEEP + AISLE_MIN)) + 1;
    const spanAt = min(xb - xa, 9.6);
    const from = cm(xa + (xb - xa - spanAt) / 2);
    const browse: Place[] = [];
    for (let r = 0; r < rows; r++) {
      const dc = cm(3.72 + r * (PAIR_DEEP + AISLE_MIN));
      run("s", cm(dc - 0.31), from, from + spanAt, TOWARD_FRONT, r, 0.02);
      run("s", cm(dc + 0.31), from, from + spanAt, TOWARD_BACK, r, 0.02);
      browse.push({ s: cm(from + spanAt * 0.25), d: cm(dc + PAIR_DEEP / 2 + AISLE_MIN / 2), face: TOWARD_FRONT });
      browse.push({ s: cm(from + spanAt * 0.75), d: cm(dc + PAIR_DEEP / 2 + AISLE_MIN / 2), face: TOWARD_BACK });
    }
    layout = { keeper: { s: 0.75, d: cm(counterD - len / 2 + 0.6), face: TOWARD_RIGHT }, spot: { s: SPOT_S, d: counterD }, browse };
  } else {
    // ---- the checkout across the front corner, its customers' side to the room, the clerk's aisle between it and the front wall shut by a slat screen at its far end.
    const space = frontSpace(site, left);
    const len = cm(min(2.0, space - 0.53));
    const tillS = cm(0.4 + len / 2);
    const tillD = 1.475;
    put("cafe_counter", tillS, tillD, TOWARD_BACK, [len], { gap: 0, anywhere: true });
    put("slat_screen", cm(0.4 + len + 0.07), 0.66, TOWARD_RIGHT, [0.96], { gap: 0, anywhere: true, margin: 0.01 });
    put("pastry_case", tillS - len / 2 + 0.6, tillD, TOWARD_BACK, [1.1], { anywhere: true, y: 1.0 });
    put("tabletop", tillS + len / 2 - 0.5, tillD, TOWARD_BACK, [2], { anywhere: true, y: 1.0 });
    b.light({ s: X(tillS), d: 0.9, y: 2.2, kind: "strip", power: 0.8, reach: 2.0, tone: [1, 0.88, 0.62] });
    keep(0.3, cm(tillS + 1.4), 1.9, 3.1);
    // Shelving down the left wall past the checkout and across the back wall, an L; low sideboards down the right wall.
    for (let d = 4.1; d + 1.0 <= D - 0.5; d += 2.1) put("shelf_wall", 0.26, d, TOWARD_RIGHT, [2.0, 1], { gap: 0.1 });
    backShelves();
    for (let d = 3.6; d + 0.6 <= D - 0.9; d += 1.3) put("sideboard", cm(W - 0.25), d, TOWARD_LEFT, [], { gap: 0.1 });
    // The island: two runs of stock back to back, 1.22 m deep, with a lane of 1.4 m round it, in the open floor.
    const sa = WALL_SHELF + AISLE_MIN;
    const sb = W - WALL_SHELF - AISLE_MIN;
    const length = cm(min(8.0, sb - sa));
    const s0 = cm(sa + (sb - sa - length) / 2);
    const dc = cm(4.2 + (D - 6.8) * (0.3 + 0.4 * roll(18)));
    run("s", cm(dc - 0.31), s0, s0 + length, TOWARD_FRONT, 0, 0.02);
    run("s", cm(dc + 0.31), s0, s0 + length, TOWARD_BACK, 0, 0.02);
    const browse: Place[] = [
      { s: cm(sa - AISLE_MIN / 2 - 0.1), d: cm(dc - 0.5), face: TOWARD_LEFT },
      { s: cm(sa - AISLE_MIN / 2 - 0.1), d: cm(dc + 0.7), face: TOWARD_LEFT },
      { s: cm(s0 + length * 0.4), d: cm(dc + PAIR_DEEP / 2 + AISLE_MIN / 2), face: TOWARD_FRONT },
      { s: cm(s0 + length + 0.7), d: dc, face: TOWARD_RIGHT },
    ];
    layout = { keeper: { s: tillS, d: 0.65, face: TOWARD_BACK }, spot: { s: tillS, d: cm(tillD + 0.325 + 0.55) }, browse };
  }

  // ---- the lights: round flush lights over the room.
  const cols = max(2, min(6, floor(W / 3)));
  const lightRows = D < 9 ? [2.4, D - 2.2] : [2.4, cm(D / 2), D - 2.2];
  for (let i = 0; i < cols; i++) {
    for (const d of lightRows) {
      const s = cm((W * (i + 0.5)) / cols);
      b.item("flush_light", s, cm(d), TOWARD_RIGHT, [], { anywhere: true });
      b.light({ s, d: cm(d), y: cm(H - 0.1), kind: "pendant", beam: 40, power: 3.5, reach: 3.4, tone: look.tone });
    }
  }

  // ---- the walls: a board over the back wall's shelving, and pictures and shelves on the bare stretches of the side walls.
  if (H >= 3.0) {
    const at = onWall("back", cm(W / 2), W, D);
    b.decorate({ kind: "chalkboard", s: at.s, d: at.d, y: min(H - 0.45, 2.6), face: at.face, w: cm(min(2.6, W * 0.35)), h: 0.55, text: `${site.name.toUpperCase().slice(0, 24)}|WATER  PRETZELS|PASTRY  SANDWICHES` });
  }
  b.item("ceiling_fan", cm(W * 0.5), cm(D * 0.5), TOWARD_RIGHT, [], { anywhere: true });
  const wallSpecs = [
    { kind: "frame_art", w: 0.7, h: 0.9, y: 1.6 },
    { kind: "wall_shelf", w: 1.1, h: 0.4, y: 1.5 },
    { kind: "frame_art", w: 0.5, h: 0.6, y: 1.5 },
  ];
  b.fillWall("left", 1.4, wallSpecs);
  b.fillWall("right", 1.4, wallSpecs);

  // ---- the people: the clerk at the till, and up to two who browse (a third of the groceries have none, two in five one, the rest two).
  b.person({ s: X(layout.keeper.s), d: layout.keeper.d, face: F(layout.keeper.face), activity: "till", role: "staff", sits: null, family: "chair" });
  const heard = roll(15);
  const customers = heard < 0.3 ? 0 : heard < 0.7 ? 1 : 2;
  const u = roll(16);
  const count = layout.browse.length;
  const first = min(count - 1, floor(u * count));
  const second = (first + 1 + floor((u * count - floor(u * count)) * max(1, count - 1))) % count;
  for (let c = 0; c < min(customers, count); c++) {
    const at = layout.browse[c === 0 ? first : second] as Place;
    b.person({ s: X(at.s), d: at.d, face: F(at.face), activity: "browse", role: "customer", sits: null, family: "chair" });
  }

  return b.build({
    name: "grocery",
    legacy: false,
    doorS: site.doorS,
    doorWidth: site.doorWidth,
    doorHead: min(2.05, H - 0.2),
    arrive: arrivalOf(W, site.doorS),
    shell: {
      front: { mat: "painted", tint: look.wall, skirt: "oak" },
      left: { mat: "painted", tint: look.wall, wainscot: { h: min(1.1, H - 1.2), mat: "painted", tint: look.wainscot }, skirt: "oak" },
      right: { mat: "painted", tint: look.wall, wainscot: { h: min(1.1, H - 1.2), mat: "painted", tint: look.wainscot }, skirt: "oak" },
      back: { mat: "painted", tint: look.wall, skirt: "oak" },
      floor: "oak",
      ceiling: "painted",
    },
    mood: { exposure: 1.25, ambient: [1, 0.94, 0.84], ambientK: 0.08, day: 1.05, bounce: 1.5 },
    marks: [{ name: "counter", s: X(layout.spot.s), d: layout.spot.d, y: 0 }],
  });
}
