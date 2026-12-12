/**
 * The grocery: the town's shop room with aisles, written against the width and depth it is given (the building's depth less a metre, no more than 13.5 m), for the downtown's open groceries (`townShops.ts`).
 *
 * The family has three arrangements (below), picked by the unit's own hash and stepped down to the first that the room is big enough for. Every layout is written for the checkout on the left and mirrored when the hash
 * (or the door, which keeps the checkout out of its way) puts the checkout on the right, so the one set of numbers serves both sides.
 *
 * - **straight**: the checkout is a counter 2.0 m long down the side wall, 1.0 m out from it, with the clerk's aisle behind it shut by sideboards; free runs of stock (0.6 m deep) run front to back with aisles 1.4 m
 *   clear or wider between them, shelving down the right wall and across the back wall, and a back-room door in the back wall. From the door the aisles recede to the back wall.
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

const TOWARD_RIGHT: Spot = { s: 1, d: 0 };
const TOWARD_LEFT: Spot = { s: -1, d: 0 };
const TOWARD_FRONT: Spot = { s: 0, d: -1 };

/** The counter's middle from the side wall (1.0 m for the clerk's aisle and half the 0.65 m top), the customers' face of it, and the place a customer stands (0.55 m from it). */
const COUNTER_S = 1.33;
const COUNTER_FACE = 1.655;
const SPOT_S = 2.2;
/** A free run of stock is 0.6 m deep, and an aisle beside it is at least 1.4 m clear. */
const RUN_DEEP = 0.6;
const AISLE_MIN = 1.4;
/** Where the front hall ends: nothing stands in it but what the entry keeps (the door's zone and way). */
const HALL = 2.6;

/** The arrangement a site is made as: the hash's pick (`hash01(id, 11)`, thirds in `ARRANGEMENTS` order), stepped down (island, side counter, straight) to the first that fits. */
export function arrangementOf(site: AisleSite): Arrangement {
  let k = min(2, floor(hash01(site.id, 11) * 3));
  while (k > 0) {
    const [w, d] = ARRANGEMENT_MIN[ARRANGEMENTS[k] as Arrangement];
    if (site.width >= w && site.maxDepth >= d) break;
    k--;
  }
  return ARRANGEMENTS[k] as Arrangement;
}

/** The depth the room is made at: what the building has less a metre, no more than 13.5 m. */
export function aisleDepth(maxDepth: number): number {
  return cm(min(maxDepth, AISLE_DEPTH_MAX));
}

/** Whether the checkout is on the left: the hash's pick, unless the door is nearer than 2.5 m to that side, where the checkout would stand in the way in. */
function tillLeftOf(site: AisleSite): boolean {
  const left = hash01(site.id, 13) < 0.5;
  const near = left ? site.doorS : site.width - site.doorS;
  return near >= 2.5 ? left : !left;
}

/** The design; throws for a site under the straight minimum (callers asked `groceryFits` first). */
export function aisleDesign(site: AisleSite): Design {
  if (!groceryFits(site.width, site.maxDepth)) throw new Error(`a grocery of ${site.width} by ${site.maxDepth} m is under the smallest arrangement`);
  const W = site.width;
  const D = aisleDepth(site.maxDepth);
  const H = site.height;
  const b = new DesignBuilder(W, D, H, site.id, footOf);
  const roll = (salt: number): number => b.roll(salt);
  const left = tillLeftOf(site);

  // The layout is written for the checkout on the left: `X` turns a place into the room's, `F` a facing, `wall` a side wall's name.
  const X = (s: number): number => (left ? s : cm(W - s));
  const F = (f: Spot): Spot => (left ? f : { s: f.s === 0 ? 0 : -f.s, d: f.d });
  const wall = (w: "left" | "right"): "left" | "right" => (left ? w : w === "left" ? "right" : "left");
  const put = (kind: string, s: number, d: number, face: Spot, p: readonly number[] = [], opts: { readonly gap?: number; readonly margin?: number; readonly anywhere?: boolean; readonly y?: number } = {}): boolean => b.item(kind, X(s), cm(d), F(face), p, opts);

  // ---- what is kept clear: the door's zone and the way in.
  const zoneL = site.doorS - site.doorWidth / 2 - 0.55;
  const zoneR = site.doorS + site.doorWidth / 2 + 0.55;
  const way = max(2.5, min(3, D * 0.4));
  b.reserve({ s0: zoneL - 0.01, s1: zoneR + 0.01, d0: 0, d1: 2.5 });
  b.reserve({ s0: site.doorS - 0.7, s1: site.doorS + 0.7, d0: 0, d1: way });

  b.slab({ kind: "floor", s0: 0, s1: W, d0: FRONT_WALL, d1: D, y: 0, thick: 0, mat: "oak", tint: [0.95, 0.85, 0.75] });
  b.slab({ kind: "ceiling", s0: 0, s1: W, d0: FRONT_WALL, d1: D, y: H, thick: 0, mat: "painted", tint: [1.0, 0.97, 0.9] });
  b.surface({ kind: "floor", s0: 0, s1: W, d0: 0, d1: D, y: 0 });

  // ---- the checkout: a counter 2.0 m long down the left wall behind the front hall, the clerk's aisle between it and the wall shut by sideboards.
  const tillD = cm(3.7 + 0.5 * floor(roll(18) * min(4, 1 + floor((D - 7.4) / 0.5))));
  const spotD = tillD;
  const spotS = SPOT_S;
  // The lane to the customer's place, from the front hall down the side of the first run, stays open.
  const laneS = [COUNTER_FACE, COUNTER_FACE + AISLE_MIN] as const;
  b.reserve(left ? { s0: laneS[0], s1: laneS[1], d0: 2.0, d1: tillD + 1.2 } : { s0: cm(W - laneS[1]), s1: cm(W - laneS[0]), d0: 2.0, d1: tillD + 1.2 });
  put("cafe_counter", COUNTER_S, tillD, TOWARD_RIGHT, [2.0], { gap: 0, anywhere: true });
  put("sideboard", 0.25, tillD - 0.6, TOWARD_RIGHT, [], { gap: 0, anywhere: true });
  put("sideboard", 0.25, tillD + 0.6, TOWARD_RIGHT, [], { gap: 0, anywhere: true });
  put("pastry_case", COUNTER_S, tillD - 0.6, TOWARD_RIGHT, [1.1], { anywhere: true, y: 1.0 });
  put("tabletop", COUNTER_S, tillD + 0.4, TOWARD_RIGHT, [2], { anywhere: true, y: 1.0 });
  b.light({ s: X(0.9), d: tillD, y: 2.2, kind: "strip", power: 0.8, reach: 2.0, tone: [1, 0.88, 0.62] });

  // ---- the back room's door in the back wall, a little off the middle by the hash.
  const archS = cm(W / 2 + (roll(19) - 0.5) * min(4, W - 5));
  b.item("archway", archS, cm(D - 0.12), TOWARD_FRONT, [1.1], { gap: 0.02 });

  // ---- shelving down the right wall and across the back wall, and down the left wall past the checkout.
  for (let d = HALL + 1.0; d + 1.0 <= D - 0.5; d += 2.1) {
    put("shelf_wall", 0.26, d, TOWARD_RIGHT, [2.0, 1], { gap: 0.1 });
    put("shelf_wall", cm(W - 0.26), d, TOWARD_LEFT, [2.0, 1], { gap: 0.1 });
  }
  for (let s = 1.6; s + 1.0 <= W - 0.55; s += 2.1) b.item("shelf_wall", cm(s), cm(D - 0.26), TOWARD_FRONT, [2.0, 1], { gap: 0.1, margin: 0.02 });

  // ---- free runs of stock down the room, front to back, with aisles 1.4 m clear or more between them and the shelving.
  const xL = COUNTER_FACE;
  const xR = W - 0.48;
  const n = max(0, floor((xR - xL - AISLE_MIN) / (RUN_DEEP + AISLE_MIN)));
  const aisle = (xR - xL - RUN_DEEP * n) / (n + 1);
  const pieces: readonly (readonly [string, number])[] = [["planter", 1.6], ["crate_stack", 0.8], ["crate_stack", 0.8], ["planter", 1.2]];
  const runEnd = D - 2.4;
  for (let k = 0; k < n; k++) {
    const s = cm(xL + aisle * (k + 1) + RUN_DEEP * k + RUN_DEEP / 2);
    let d = HALL;
    for (let i = 0; d + 0.5 <= runEnd; i++) {
      const [kind, len] = pieces[(i + k) % pieces.length] as (typeof pieces)[number];
      const l = min(len, runEnd - d);
      const ok = put(kind, s, d + l / 2, TOWARD_RIGHT, kind === "planter" ? [l] : [], { gap: 0.1 });
      d += ok ? l + 0.1 : 0.4;
    }
  }

  // ---- the lights: round flush lights over the room, and a strip over the checkout.
  const cols = max(2, min(6, floor(W / 3)));
  const rows = D < 9 ? [2.4, D - 2.2] : [2.4, cm(D / 2), D - 2.2];
  for (let i = 0; i < cols; i++) {
    for (const d of rows) {
      const s = cm((W * (i + 0.5)) / cols);
      b.item("flush_light", s, cm(d), TOWARD_RIGHT, [], { anywhere: true });
      b.light({ s, d: cm(d), y: cm(H - 0.1), kind: "pendant", beam: 40, power: 3.5, reach: 3.4, tone: [1, 0.94, 0.82] });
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

  // ---- the people: the clerk at the till, and up to two who browse in an aisle (the first aisle is the checkout's lane, so they stand in the later ones).
  b.person({ s: X(0.75), d: tillD, face: F(TOWARD_RIGHT), activity: "till", role: "staff", sits: null, family: "chair" });
  const heard = roll(15);
  const customers = heard < 0.3 ? 0 : heard < 0.7 ? 1 : 2;
  const u = roll(16);
  const span = max(0.3, D - 5.8);
  for (let c = 0; c < customers; c++) {
    const j = 1 + ((floor(u * n) + c) % max(1, n));
    const v = c === 0 ? (u * 7) % 1 : 1 - ((u * 7) % 1);
    const at = c === 0 ? 3.0 + v * (span / 2 - 0.15) : 3.0 + span / 2 + 0.15 + v * (span / 2 - 0.15);
    const s = cm(xL + (aisle + RUN_DEEP) * j + aisle / 2);
    b.person({ s: X(s), d: cm(at), face: F(c === 0 ? TOWARD_LEFT : TOWARD_RIGHT), activity: "browse", role: "customer", sits: null, family: "chair" });
  }

  const white: [number, number, number] = [1.15, 1.1, 1.0];
  const green: [number, number, number] = [0.3, 0.45, 0.35];
  return b.build({
    name: "grocery",
    legacy: false,
    doorS: site.doorS,
    doorWidth: site.doorWidth,
    doorHead: min(2.05, H - 0.2),
    arrive: arrivalOf(W, site.doorS),
    shell: {
      front: { mat: "painted", tint: white, skirt: "oak" },
      left: { mat: "painted", tint: white, wainscot: { h: min(1.1, H - 1.2), mat: "painted", tint: green }, skirt: "oak" },
      right: { mat: "painted", tint: white, wainscot: { h: min(1.1, H - 1.2), mat: "painted", tint: green }, skirt: "oak" },
      back: { mat: "painted", tint: white, skirt: "oak" },
      floor: "oak",
      ceiling: "painted",
    },
    mood: { exposure: 1.25, ambient: [1, 0.94, 0.84], ambientK: 0.08, day: 1.05, bounce: 1.5 },
    marks: [{ name: "counter", s: X(spotS), d: spotD, y: 0 }],
  });
}
