/**
 * The village general store: a shop room written against the width and depth it is given (a village store's is 12.5 to 15.3 m wide and 8.6 to 10.6 m deep in the building, so a room 7.6 to 9.5 m deep), with the counter across the back.
 *
 * The counter is the cafe's (`cafe_counter`, a marble top 0.65 m deep at 1.0 m) set across the room 1.5 m from the back wall, its customers' side toward the street door. Behind it is the clerk's aisle (1.0 m) and a row of
 * low sideboards against the back wall with open wall shelves over them and a chalkboard over those; the pastry case and the till stand on the counter. Down the side walls are crates, sideboards for stock, a plant and a newspaper rack
 * (no new kinds: the store is made of what the cafe and the bar already have, and shows no bottles: the cafe's back counter and the bar's back bar are left out for that reason). The room is lit by round flush lights in
 * three rows, under a pale ceiling, over a plain timber floor, the walls painted.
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
const TOWARD_BACK: Spot = { s: 0, d: 1 };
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

  // ---- the counter, across the room 1.5 m from the back wall, facing the street door.
  const counterD = cm(D - SHELF_D - AISLE - TOP_D / 2);
  const frontEdge = cm(D - SHELF_D - AISLE - TOP_D);
  const L = cm(min(5.4, W - 5));
  const counterS = cm(W / 2);
  const left = cm(counterS - L / 2);
  b.item("cafe_counter", counterS, counterD, TOWARD_FRONT, [L], { gap: 0, anywhere: true });

  // ---- behind it: sideboards for stock against the back wall, shelves over them, a chalkboard over those.
  const shelfD = cm(D - SHELF_D / 2 - 0.02);
  const nBack = max(2, floor(L / 1.3));
  const pitch = L / nBack;
  for (let i = 0; i < nBack; i++) {
    const s = cm(left + (i + 0.5) * pitch);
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
  b.item("tabletop", cm(left + L - 0.5), counterD, TOWARD_FRONT, [2], { anywhere: true, y: 1.0 });
  b.item("tabletop", cm(counterS + 0.2), counterD, TOWARD_FRONT, [4], { anywhere: true, y: 1.0 });

  // ---- the lights: round flush lights, three rows down the room, 2.4 m apart.
  const rows = [cm(W * 0.2), cm(W * 0.5), cm(W * 0.8)];
  const lightsD = [cm(2.4), cm(min(4.2, frontEdge - 0.9))];
  for (const s of rows) {
    for (const d of lightsD) {
      b.item("flush_light", s, d, TOWARD_RIGHT, [], { anywhere: true });
      b.light({ s, d, y: cm(H - 0.1), kind: "pendant", beam: 40, power: 3.5, reach: 3.4, tone: [1, 0.94, 0.82] });
    }
  }
  b.light({ s: counterS, d: cm(D - 1.0), y: 2.2, kind: "strip", power: 0.8, reach: 2.0, tone: [1, 0.88, 0.62] });

  // ---- down the left wall: crates, in a row clear of the way in; down the right: stock sideboards and a newspaper rack.
  for (let k = 0; k < 3; k++) b.item("crate_stack", cm(0.4), cm(3.4 + k * 1.0), TOWARD_RIGHT, [], { gap: 0.1 });
  for (let k = 0; k < 3; k++) b.item("sideboard", cm(W - 0.3), cm(3.3 + k * 1.3), TOWARD_LEFT, [], { gap: 0.1 });
  b.item("newspaper_rack", cm(W - 0.3), cm(1.0), TOWARD_LEFT, [], { gap: 0.1 });
  b.item("plant", cm(W - 0.45), cm(frontEdge - 0.6), TOWARD_LEFT, [], { gap: 0.1 });
  b.item("plant", cm(0.5), cm(frontEdge - 0.6), TOWARD_RIGHT, [], { gap: 0.1 });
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

  // ---- the people: the clerk behind the counter, and two who browse the stock (the village draws none or one of them: `villagePeople.ts`).
  b.person({ s: cm(counterS + roll(1) * 0.8 - 0.4), d: cm(D - SHELF_D - AISLE / 2), face: TOWARD_FRONT, activity: "till", role: "staff", sits: null, family: "chair" });
  b.person({ s: cm(W * 0.78), d: cm(frontEdge - 1.0), face: TOWARD_RIGHT, activity: "browse", role: "customer", sits: null, family: "chair" });
  b.person({ s: cm(1.6), d: cm(frontEdge - 1.0), face: TOWARD_LEFT, activity: "browse", role: "customer", sits: null, family: "chair" });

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
    marks: [{ name: "counter", s: counterS, d: cm(frontEdge - 0.55), y: 0 }],
  });
}
