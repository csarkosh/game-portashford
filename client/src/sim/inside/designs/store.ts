/**
 * The village general store: a shop room written against the width and depth it is given (a village store's is 12.5 to 15.3 m wide and 8.6 to 10.6 m deep in the building, so a room 7.6 to 9.5 m deep), with the counter across the back.
 *
 * The counter is the cafe's (`cafe_counter`, a marble top 0.65 m deep at 1.0 m) set across the room 1.5 m from the back wall, its customers' side toward the street door, with a screen of slats from each end of it to the side wall so that
 * the clerk's aisle behind it (1.0 m) is shut. Along the back wall are sideboards for stock with open wall shelves over them and a chalkboard over those; the pastry case and the till stand on the counter. Between the door and the counter
 * run rows of low stock (crates, planters) 2.3 m apart, and open shelves (no television) stand down both side walls. The way from the door to the customer's place at the counter and the way along the counter's front are kept clear.
 * No new kinds, and no bottles: the cafe's back counter and the bar's back bar are left out for that reason. The room is lit by round flush lights in three rows, under a pale ceiling, over a plain timber floor, the walls painted.
 *
 * The street door's zone and the way in are reserved. The customer's place at the counter (the mark `counter`) is 0.55 m in front of the counter's face, in the middle of it.
 *
 * Simulation code: the arithmetic of AGENTS.md applies.
 */
import { DesignBuilder, FRONT_WALL, cm, onWall, type Design, type Spot } from "../design.js";
import { arrivalOf } from "../convert.js";
import { footOf } from "../kinds.js";

const { floor, max, min } = Math;

export type StoreSite = { readonly id: number; readonly width: number; readonly maxDepth: number; readonly height: number; readonly doorS: number; readonly doorWidth: number };

/** The sections of the room from the back wall: the stock sideboards, the clerk's aisle and the counter's top. */
export const SHELF_D = 0.45;
export const AISLE = 1.0;
export const TOP_D = 0.65;
/** The smallest depth a store room is made at: the least that holds the counter, a way in and a customer's place. */
export const STORE_DEPTH_MIN = 7.0;

const TOWARD_RIGHT: Spot = { s: 1, d: 0 };
const TOWARD_LEFT: Spot = { s: -1, d: 0 };
const TOWARD_FRONT: Spot = { s: 0, d: -1 };

/** The depth the store is made: what the building has less a metre, no more than 9.5 m. */
export function storeDepth(maxDepth: number): number {
  return cm(min(maxDepth, 9.5));
}

export function storeDesign(site: StoreSite): Design {
  const W = site.width;
  const D = storeDepth(site.maxDepth);
  const H = site.height;
  const b = new DesignBuilder(W, D, H, site.id, footOf);
  const roll = (salt: number): number => b.roll(salt);

  // ---- what is kept clear: the door's zone and the way in.
  const zoneL = site.doorS - site.doorWidth / 2 - 0.55;
  const zoneR = site.doorS + site.doorWidth / 2 + 0.55;
  const way = max(2.5, min(3, D * 0.4));
  b.reserve({ s0: zoneL - 0.01, s1: zoneR + 0.01, d0: 0, d1: 2.5 });
  b.reserve({ s0: site.doorS - 0.7, s1: site.doorS + 0.7, d0: 0, d1: way });

  b.slab({ kind: "floor", s0: 0, s1: W, d0: FRONT_WALL, d1: D, y: 0, thick: 0, mat: "oak", tint: [0.95, 0.85, 0.75] });
  b.slab({ kind: "ceiling", s0: 0, s1: W, d0: FRONT_WALL, d1: D, y: H, thick: 0, mat: "painted", tint: [1.0, 0.97, 0.9] });
  b.surface({ kind: "floor", s0: 0, s1: W, d0: 0, d1: D, y: 0 });

  // ---- the counter, across the room 1.5 m from the back wall, facing the street door; a screen of slats from each end of it to the side wall shuts the clerk's aisle, so that nobody walks round the counter.
  const counterD = cm(D - SHELF_D - AISLE - TOP_D / 2);
  const frontEdge = cm(D - SHELF_D - AISLE - TOP_D);
  const L = cm(min(6, W - 6));
  const counterS = cm(W / 2);
  const left = cm(counterS - L / 2);
  const right = cm(counterS + L / 2);
  // The customer's place at the counter, and the lane the way in keeps clear to it (a straight walk from the arrival at the door).
  const spotD = cm(frontEdge - 0.55);
  const from = arrivalOf(W, site.doorS);
  const steps = 16;
  for (let k = 0; k <= steps; k++) {
    const s = from.s + ((counterS - from.s) * k) / steps;
    const d = from.d + ((spotD - from.d) * k) / steps;
    b.reserve({ s0: s - 0.7, s1: s + 0.7, d0: d - 0.7, d1: d + 0.7 });
  }
  // The way along the front of the counter stays open its whole length.
  b.reserve({ s0: 0, s1: W, d0: cm(frontEdge - 1.5), d1: frontEdge });
  b.item("cafe_counter", counterS, counterD, TOWARD_FRONT, [L], { gap: 0, anywhere: true });
  if (left > 0.3) b.item("slat_screen", cm(left / 2 + 0.01), counterD, TOWARD_FRONT, [cm(left - 0.08)], { gap: 0, anywhere: true, margin: 0.01 });
  if (W - right > 0.3) b.item("slat_screen", cm((right + W) / 2 - 0.01), counterD, TOWARD_FRONT, [cm(W - right - 0.08)], { gap: 0, anywhere: true, margin: 0.01 });

  // ---- behind it: sideboards for stock along the back wall, shelves over them, a chalkboard over those.
  const shelfD = cm(D - SHELF_D / 2 - 0.04);
  const nBack = max(3, floor((W - 0.4) / 1.3));
  const pitch = (W - 0.4) / nBack;
  for (let i = 0; i < nBack; i++) {
    const s = cm(0.2 + (i + 0.5) * pitch);
    b.item("sideboard", s, shelfD, TOWARD_FRONT, [], { gap: 0.02, anywhere: true });
    const at = onWall("back", s, W, D);
    b.decorate({ kind: "wall_shelf", s: at.s, d: at.d, y: 1.45, face: at.face, w: cm(min(1.1, pitch - 0.2)), h: 0.4 });
    if (H >= 2.9) b.decorate({ kind: "wall_shelf", s: at.s, d: at.d, y: 1.95, face: at.face, w: cm(min(1.1, pitch - 0.2)), h: 0.4 });
  }
  if (H >= 3.0) {
    const at = onWall("back", counterS, W, D);
    b.decorate({ kind: "chalkboard", s: at.s, d: at.d, y: min(H - 0.45, 2.6), face: at.face, w: cm(min(2.6, L * 0.5)), h: 0.55, text: "GENERAL STORE|WATER  PRETZELS|PASTRY  SANDWICHES" });
  }

  // ---- on the counter: the pastry case and the till at one end, a tip jar and flowers along it.
  b.item("pastry_case", cm(left + 0.8), counterD, TOWARD_FRONT, [1.1], { anywhere: true, y: 1.0 });
  b.item("tabletop", cm(right - 0.5), counterD, TOWARD_FRONT, [2], { anywhere: true, y: 1.0 });
  b.item("tabletop", cm(counterS + 0.2), counterD, TOWARD_FRONT, [4], { anywhere: true, y: 1.0 });

  // ---- the lights: round flush lights, three rows down the room.
  const rows = [cm(W * 0.2), cm(W * 0.5), cm(W * 0.8)];
  const lightsD = [cm(2.4), cm(min(4.2, frontEdge - 0.9))];
  for (const s of rows) {
    for (const d of lightsD) {
      b.item("flush_light", s, d, TOWARD_RIGHT, [], { anywhere: true });
      b.light({ s, d, y: cm(H - 0.1), kind: "pendant", beam: 40, power: 3.5, reach: 3.4, tone: [1, 0.94, 0.82] });
    }
  }
  b.light({ s: counterS, d: cm(D - 1.0), y: 2.2, kind: "strip", power: 0.8, reach: 2.0, tone: [1, 0.88, 0.62] });

  // ---- shelving down both side walls (open shelves with no television), the way in kept clear.
  const lastD = frontEdge - 1.5;
  for (let d = 2.1; d + 1.0 <= lastD; d += 2.1) {
    b.item("shelf_wall", cm(0.26), cm(d), TOWARD_RIGHT, [2.0, 1], { gap: 0.1 });
    b.item("shelf_wall", cm(W - 0.26), cm(d), TOWARD_LEFT, [2.0, 1], { gap: 0.1 });
  }
  b.item("newspaper_rack", cm(W - 0.3), cm(1.0), TOWARD_LEFT, [], { gap: 0.1 });
  b.item("brochure_rack", cm(0.3), cm(1.0), TOWARD_RIGHT, [], { gap: 0.1 });

  // ---- rows of low stock between the door and the counter, 2.4 m apart so that every aisle is 1.4 m or more clear: crates, planters and stock tables, each row running from the front toward the counter.
  const rowsAt: number[] = [];
  for (let s = 2.6; s <= W - 2.6 + 0.01; s += 2.4) rowsAt.push(cm(s));
  const kinds: readonly (readonly [string, readonly number[], number])[] = [["crate_stack", [], 0.9], ["planter", [1.0], 1.1], ["crate_stack", [], 0.9], ["crate_stack", [], 0.9]];
  for (let r = 0; r < rowsAt.length; r++) {
    const s = rowsAt[r] as number;
    let d = 1.0;
    for (let k = 0; d < lastD; k++) {
      const [kind, p, len] = kinds[(k + r) % kinds.length] as (typeof kinds)[number];
      if (b.item(kind, s, cm(d + len / 2), TOWARD_RIGHT, p, { gap: 0.1 })) d += len + 0.1;
      else d += 0.4;
    }
  }

  // ---- more of the room: fans, pictures and shelves on the bare stretches of the side walls.
  for (let k = 0; k < 2; k++) b.item("ceiling_fan", cm(W * (0.35 + 0.3 * k)), cm(D * 0.45), TOWARD_RIGHT, [], { anywhere: true });
  const wallSpecs = [
    { kind: "wall_shelf", w: 1.1, h: 0.4, y: 1.5 },
    { kind: "frame_art", w: 0.7, h: 0.9, y: 1.6 },
    { kind: "chalkboard", w: 1.2, h: 0.8, y: 1.6, text: "FRESH BREAD|EVERY MORNING" },
    { kind: "wall_shelf", w: 1.1, h: 0.4, y: 1.7 },
    { kind: "frame_art", w: 0.5, h: 0.6, y: 1.5 },
  ];
  b.fillWall("left", 1.4, wallSpecs);
  b.fillWall("right", 1.4, wallSpecs);

  // ---- the people: the clerk behind the counter, and two who browse the stock in an aisle (the village draws none or one of them: `villagePeople.ts`).
  b.person({ s: cm(counterS + roll(1) * 0.8 - 0.4), d: cm(D - SHELF_D - AISLE / 2), face: TOWARD_FRONT, activity: "till", role: "staff", sits: null, family: "chair" });
  const aisleOf = (k: number): number => cm(rowsAt.length === 0 ? (k === 0 ? 1.6 : W - 1.6) : k === 0 ? (rowsAt[0] as number) - 1.15 : (rowsAt[rowsAt.length - 1] as number) + 1.15);
  b.person({ s: aisleOf(0), d: cm(min(3.4, lastD - 0.4)), face: TOWARD_LEFT, activity: "browse", role: "customer", sits: null, family: "chair" });
  b.person({ s: aisleOf(1), d: cm(min(3.0, lastD - 0.4)), face: TOWARD_RIGHT, activity: "browse", role: "customer", sits: null, family: "chair" });

  const white: [number, number, number] = [1.15, 1.1, 1.0];
  const green: [number, number, number] = [0.3, 0.45, 0.35];
  return b.build({
    name: "store",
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
    marks: [{ name: "counter", s: counterS, d: spotD, y: 0 }],
  });
}
