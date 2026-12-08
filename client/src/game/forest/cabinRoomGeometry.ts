/**
 * The inside of a forest cabin drawn (`sim/forest/cabinRoom.ts` is what stands there): the room's things as small low-poly models, built into the cabin's near form only, from the room's plan. A pure function of the plan and
 * the room, in the cabin's own frame (`Cx` of `cabinGeometry.ts`), in the materials the cabin, the camp and the tower use: weathered timber for what is wood (the chair's look), the town's `metal_aged` for iron and tin, `metal_painted`
 * for enamel, the camp's `stucco` as cloth for blankets, a coat, sacks and boots, and `mud` with leaf wear for litter. Never a letter, numeral, symbol, label, bottle that reads as drink, weapon or remains: the tins and jars
 * of the stores are plain, and the tally wall is strokes alone.
 *
 * What is drawn is seen by day through the doorway and the window and at night by the player's torch, so the colours stand a little above the shell's near-black inner faces (`DARK`), with no glow and no light.
 *
 * Budget: a room adds at most `ROOM_VERTEX_MOST` vertices to a cabin (a test builds the worst of the sample). The tally wall is a quad a stroke, at most `ROOM_TALLY_MOST` strokes, on a panel of boards that carries them (the inner
 * wall is near black, and a dark stroke on it would not be seen). Nothing leaves the inner box of the walls, the floor and the roof's underside but the tally strokes, 2.5 cm off a wall's face.
 */
import type { RoomItem, RoomPlan } from "../../sim/forest/cabinRoom.js";
import {
  ROOM_BLANKETS, ROOM_BLANKET_FLOOR, ROOM_BOARD, ROOM_BOOTS, ROOM_BUCKET, ROOM_BUNK, ROOM_CHAIR, ROOM_CHAIR_BROKEN, ROOM_CHAIR_SIDE, ROOM_COT, ROOM_CRATE, ROOM_CUP, ROOM_KIND_ONTOP, ROOM_LANTERN, ROOM_LEAVES, ROOM_MUG,
  ROOM_PEG, ROOM_PLATE, ROOM_RADIO, ROOM_SACK, ROOM_SHELVES, ROOM_STOOL, ROOM_STOVE, ROOM_TABLE, ROOM_TALLY,
} from "../../sim/forest/cabinRoom.js";
import { hash01, type Rgb, type Vec3 } from "../town/meshBuilder.js";
import type { Cx, Look } from "./cabinGeometry.js";

/** The most vertices a room adds to a cabin's near form. */
export const ROOM_VERTEX_MOST = 6000;

export type L3 = readonly [number, number, number];

// ---- Colours and looks: lighter than the shell's `DARK` (0.018), so that a thing reads by a torch, with no glow.
const CLOTH = (0.5 / 0.734) * 0.42;
export const clothTint = (rgb: Rgb): Rgb => [rgb[0] * CLOTH, rgb[1] * CLOTH, rgb[2] * CLOTH];
export const clothLook = (rgb: Rgb, id: number): Look => ({ layer: "stucco", tint: clothTint(rgb), colour: rgb, wear: 0.3, kind: "grime", shift: 2 * hash01(id, 5) });
export const woodLook = (id: number, k = 1): Look => ({ layer: "planks_weathered", tint: [2.8 * k, 2.5 * k, 2.2 * k], colour: [0.36 * k, 0.3 * k, 0.22 * k], wear: 0.45, kind: "grime", shift: 0.4 + hash01(id, 7) });
export const ironLook = (id: number): Look => ({ layer: "metal_aged", tint: [0.07, 0.07, 0.075], colour: [0.05, 0.05, 0.055], wear: 0.35, kind: "rust", shift: 2 * hash01(id, 8) });
export const tinLook = (id: number): Look => ({ layer: "metal_aged", tint: [1.5, 1.5, 1.45], colour: [0.3, 0.3, 0.28], wear: 0.25, kind: "rust", shift: 2 * hash01(id, 9) });
export const enamelLook = (rgb: Rgb, id: number): Look => ({ layer: "metal_painted", tint: [0.5, 0.5, 0.52], colour: rgb, wear: 0.3, kind: "rust", shift: 2 * hash01(id, 10) });
export const litterLook = (id: number): Look => ({ layer: "mud", tint: [0.95, 0.85, 0.72], colour: [0.24, 0.17, 0.1], wear: 0.2, kind: "leaf", shift: 2 * hash01(id, 6) });
export const GLASS_COL: Rgb = [0.1, 0.13, 0.12];
export const BLANKETS: readonly Rgb[] = [[0.2, 0.3, 0.2], [0.42, 0.18, 0.14], [0.2, 0.24, 0.36], [0.4, 0.36, 0.22]];
export const DARKER: Rgb = [0.05, 0.045, 0.04];
export const STROKE_COL: Rgb = [0.03, 0.026, 0.022];

// ---- The item's frame: `x` across it (to its right), `z` along the way it faces, `y` up from its base.
export type Fr = { readonly c: Cx; readonly os: number; readonly of: number; readonly ds: number; readonly df: number; readonly rs: number; readonly rf: number; readonly y: number; readonly id: number };
export const DIRS: readonly (readonly [number, number])[] = [[0, 1], [1, 0], [0, -1], [-1, 0]];

export function frameOf(c: Cx, it: RoomItem, index: number, onTop: boolean): Fr {
  const d = DIRS[it.turn] as readonly [number, number];
  return { c, os: it.s, of: it.f, ds: d[0], df: d[1], rs: d[1], rf: -d[0], y: c.floor + (onTop ? it.state / 100 : 0), id: index * 131 + it.kind };
}

export const TOP5: readonly boolean[] = [true, true, true, true, true, false];
export const SIDES: readonly boolean[] = [true, true, true, true, false, false];
export const ALL: readonly boolean[] = [true, true, true, true, true, true];

/** A box in the item's frame from `x0..x1`, `z0..z1`, `y0..y1` over its base. */
export function bx(f: Fr, x0: number, x1: number, z0: number, z1: number, y0: number, y1: number, look: Look | Rgb, faces: readonly boolean[] = TOP5): void {
  const cx = (x0 + x1) / 2;
  const cz = (z0 + z1) / 2;
  f.c.box(f.os + f.rs * cx + f.ds * cz, f.of + f.rf * cx + f.df * cz, f.rs, f.rf, (x1 - x0) / 2, (z1 - z0) / 2, f.y + y0, f.y + y1, faces, look);
}

/** A face from points `[x, z, y]` in the item's frame, with its outward direction `[x, z, y]` in it. */
export function fc(f: Fr, pts: readonly L3[], out: L3, look: Look | Rgb): void {
  f.c.face(pts.map((q): L3 => [f.os + f.rs * q[0] + f.ds * q[1], f.of + f.rf * q[0] + f.df * q[1], f.y + q[2]]), [f.rs * out[0] + f.ds * out[1], f.rf * out[0] + f.df * out[1], out[2]], look);
}

export const RING6: readonly (readonly [number, number])[] = [[1, 0], [0.5, 0.866], [-0.5, 0.866], [-1, 0], [-0.5, -0.866], [0.5, -0.866]];
const k8 = 0.7071067811865476;
export const RING8: readonly (readonly [number, number])[] = [[1, 0], [k8, k8], [0, 1], [-k8, k8], [-1, 0], [-k8, -k8], [0, -1], [k8, -k8]];

/** A frustum standing in the item's frame at `(x, z)` from `y0` to `y1`, radius `r0` at the foot and `r1` at the top, in `ring`'s sides; the top laid in `top` where it is not null, the foot never. */
export function cy(f: Fr, x: number, z: number, y0: number, y1: number, r0: number, r1: number, ring: readonly (readonly [number, number])[], look: Look | Rgb, top: Look | Rgb | null): void {
  const n = ring.length;
  for (let i = 0; i < n; i++) {
    const a = ring[i] as readonly [number, number];
    const b = ring[(i + 1) % n] as readonly [number, number];
    fc(f, [[x + a[0] * r0, z + a[1] * r0, y0], [x + b[0] * r0, z + b[1] * r0, y0], [x + b[0] * r1, z + b[1] * r1, y1], [x + a[0] * r1, z + a[1] * r1, y1]], [a[0] + b[0], a[1] + b[1], 0], look);
  }
  if (top !== null) fc(f, ring.map((q): L3 => [x + q[0] * r1, z + q[1] * r1, y1]), [0, 0, 1], top);
}

// ---------------------------------------------------------------------------------------------------------------- the things

/** A part of a chair: `[x0, x1, z0, z1, y0, y1, top]` in the chair's own frame. The standing chair, and the same parts laid on its side. */
export type Part = readonly [number, number, number, number, number, number, boolean];
export const CHAIR_PARTS: readonly Part[] = [
  [-0.192, -0.148, 0.148, 0.192, 0, 0.45, false],
  [0.148, 0.192, 0.148, 0.192, 0, 0.45, false],
  [-0.192, -0.148, -0.192, -0.148, 0, 0.85, true],
  [0.148, 0.192, -0.192, -0.148, 0, 0.85, true],
  [-0.2, 0.2, -0.2, 0.2, 0.45, 0.48, true],
  [-0.17, 0.17, -0.19, -0.17, 0.8, 0.86, true],
  [-0.1, -0.06, -0.19, -0.17, 0.52, 0.8, true],
  [0.06, 0.1, -0.19, -0.17, 0.52, 0.8, true],
];

export function chairOf(f: Fr, lying: boolean, broken: boolean): void {
  const look = woodLook(f.id);
  for (let k = 0; k < CHAIR_PARTS.length; k++) {
    const p = CHAIR_PARTS[k] as Part;
    // A broken chair has three legs (the front right is gone, lying by it) and one back slat missing.
    if (broken && (k === 1 || k === 7)) {
      // The leg, on the floor under the chair.
      if (k === 1) bx(f, 0.1, 0.144, -0.19, 0.19, 0, 0.044, look, ALL);
      continue;
    }
    if (!lying) bx(f, p[0], p[1], p[2], p[3], p[4], p[5], look, p[6] ? TOP5 : SIDES);
    else {
      // Over on its side about the facing axis: the chair's height runs along `x`, its right side down.
      const x0 = p[4] - 0.44;
      const x1 = p[5] - 0.44;
      bx(f, x0, x1, p[2], p[3], 0.2 - p[1], 0.2 - p[0], look, ALL);
    }
  }
}

function tableOf(f: Fr): void {
  const look = woodLook(f.id);
  bx(f, -0.55, 0.55, -0.35, 0.35, 0.71, 0.75, look, ALL);
  for (const [x, z] of [[-0.5, -0.3], [0.5, -0.3], [-0.5, 0.3], [0.5, 0.3]] as const) bx(f, x - 0.025, x + 0.025, z - 0.025, z + 0.025, 0, 0.71, look, SIDES);
}

function radioOf(f: Fr, wall: number): void {
  const body: Look = woodLook(f.id, 0.85);
  bx(f, -0.15, 0.15, -0.09, 0.09, 0, 0.17, body, TOP5);
  // The round grille: five slats across a disc on the front, dark between, a few millimetres proud.
  const slat: Rgb = [0.07, 0.065, 0.055];
  for (const dy of [-0.05, -0.025, 0, 0.025, 0.05]) {
    const hw = Math.sqrt(0.065 * 0.065 - dy * dy);
    fc(f, [[-0.06 - hw, 0.093, 0.085 + dy - 0.008], [-0.06 + hw, 0.093, 0.085 + dy - 0.008], [-0.06 + hw, 0.093, 0.085 + dy + 0.008], [-0.06 - hw, 0.093, 0.085 + dy + 0.008]], [0, 1, 0], slat);
  }
  // Two knobs on the front.
  for (const x of [0.085, 0.125]) bx(f, x - 0.012, x + 0.012, 0.09, 0.115, 0.07, 0.094, enamelLook([0.45, 0.4, 0.3], f.id), SIDES);
  // The aerial: a thin wire from the back of the set up to the wall.
  const c = f.c;
  const a = c.w(f.os + f.rs * 0.1 - f.ds * 0.09, f.of + f.rf * 0.1 - f.df * 0.09, f.y + 0.17);
  const b = c.w(f.os + f.rs * 0.1 - f.ds * (wall - 0.015), f.of + f.rf * 0.1 - f.df * (wall - 0.015), f.y + 0.17 + 0.6);
  c.m.prism(a as Vec3, b as Vec3, 0.005, 4, [0.06, 0.055, 0.05], null);
}

export function mugOf(f: Fr): void {
  const look = enamelLook([0.5, 0.5, 0.46], f.id);
  cy(f, 0, 0, 0, 0.09, 0.04, 0.042, RING6, look, DARKER);
  bx(f, 0.04, 0.056, -0.007, 0.007, 0.02, 0.07, look, SIDES);
}

export function plateOf(f: Fr): void {
  const look = enamelLook([0.5, 0.5, 0.46], f.id);
  cy(f, 0, 0, 0, 0.03, 0.08, 0.1, RING6, look, [0.22, 0.2, 0.17]);
}

export function cupOf(f: Fr): void {
  cy(f, 0, 0, 0, 0.09, 0.034, 0.04, RING6, tinLook(f.id), DARKER);
}

export function lanternOf(f: Fr): void {
  const iron = ironLook(f.id);
  cy(f, 0, 0, 0, 0.03, 0.065, 0.065, RING6, iron, iron);
  cy(f, 0, 0, 0.03, 0.17, 0.05, 0.05, RING6, GLASS_COL, null);
  cy(f, 0, 0, 0.17, 0.2, 0.065, 0.04, RING6, iron, iron);
  bx(f, -0.03, 0.03, -0.004, 0.004, 0.2, 0.235, iron, SIDES);
}

function cotOf(f: Fr, story: number): void {
  const wood = woodLook(f.id);
  for (const x of [-0.37, 0.37]) bx(f, x - 0.02, x + 0.02, -0.93, 0.93, 0.2, 0.25, wood, TOP5);
  for (const [x, z] of [[-0.37, -0.9], [0.37, -0.9], [-0.37, 0.9], [0.37, 0.9]] as const) bx(f, x - 0.02, x + 0.02, z - 0.02, z + 0.02, 0, 0.2, wood, SIDES);
  const sheet = clothLook([0.36, 0.34, 0.28], f.id);
  bx(f, -0.35, 0.35, -0.9, 0.9, 0.25, 0.29, sheet, TOP5);
  const wool = clothLook(BLANKETS[f.id % BLANKETS.length] as Rgb, f.id);
  if (story === 3) {
    // A thin folded blanket at the foot.
    bx(f, -0.33, 0.33, 0.3, 0.55, 0.29, 0.33, wool, TOP5);
    return;
  }
  const pillow = clothLook([0.42, 0.4, 0.34], f.id + 1);
  bx(f, -0.2, 0.2, -0.85, -0.55, 0.29, 0.35, pillow, TOP5);
  if (story === 1) {
    // The blanket half on the floor: over the bed's right edge and down to the boards.
    bx(f, -0.35, 0.1, -0.5, 0.75, 0.29, 0.33, wool, TOP5);
    fc(f, [[0.1, -0.5, 0.33], [0.1, 0.75, 0.33], [0.38, 0.75, 0.1], [0.38, -0.5, 0.1]], [1, 0, 1], wool);
    fc(f, [[0.1, -0.5, 0.29], [0.38, -0.5, 0.1], [0.38, 0.75, 0.1], [0.1, 0.75, 0.29]], [-1, 0, -1], wool);
  } else if (story === 0) {
    // Turned back: the blanket from the foot to the middle, its top end folded down over itself in a lighter cuff, the sheet showing under the pillow.
    bx(f, -0.36, 0.36, -0.05, 0.88, 0.29, 0.34, wool, TOP5);
    bx(f, -0.34, 0.34, -0.3, -0.05, 0.29, 0.31, wool, TOP5);
    bx(f, -0.36, 0.36, -0.14, -0.02, 0.34, 0.375, clothLook([0.46, 0.42, 0.34], f.id + 2), TOP5);
  } else bx(f, -0.36, 0.36, -0.5, 0.88, 0.29, 0.34, wool, TOP5);
}

/** A kettle on the stove's top at `(x, z)`: a squat body, a lid with a knob, a spout and a handle over the top. */
function kettleOf(f: Fr, x: number, z: number): void {
  const look = enamelLook([0.34, 0.36, 0.38], f.id + 4);
  const y = 0.64;
  cy(f, x, z, y, y + 0.1, 0.085, 0.07, RING8, look, DARKER);
  cy(f, x, z, y + 0.1, y + 0.115, 0.06, 0.05, RING8, look, look);
  bx(f, x - 0.012, x + 0.012, z - 0.012, z + 0.012, y + 0.115, y + 0.13, ironLook(f.id), TOP5);
  // The spout, out the front and up, and the handle: a bar over the lid with two posts.
  fc(f, [[x + 0.07, z + 0.02, y + 0.05], [x + 0.07, z - 0.02, y + 0.05], [x + 0.13, z - 0.012, y + 0.11], [x + 0.13, z + 0.012, y + 0.11]], [1, 0, 0.5], look);
  bx(f, x - 0.075, x - 0.065, z - 0.004, z + 0.004, y + 0.08, y + 0.15, ironLook(f.id), TOP5);
  bx(f, x + 0.065, x + 0.075, z - 0.004, z + 0.004, y + 0.08, y + 0.15, ironLook(f.id), TOP5);
  bx(f, x - 0.075, x + 0.075, z - 0.005, z + 0.005, y + 0.15, y + 0.158, ironLook(f.id), TOP5);
}

function stoveOf(f: Fr, hanging: boolean): void {
  const iron = ironLook(f.id);
  for (const [x, z] of [[-0.18, -0.18], [0.18, -0.18], [-0.18, 0.18], [0.18, 0.18]] as const) bx(f, x - 0.02, x + 0.02, z - 0.02, z + 0.02, 0, 0.12, iron, SIDES);
  bx(f, -0.2, 0.2, -0.2, 0.2, 0.12, 0.6, iron, TOP5);
  bx(f, -0.215, 0.215, -0.215, 0.215, 0.6, 0.64, iron, TOP5);
  cy(f, 0, -0.1, 0.64, 0.85, 0.05, 0.05, RING6, iron, null);
  // The door in the front: shut, a dark plate with a latch; hanging, the opening dark and the door swung out and down on its lower hinge.
  fc(f, [[-0.1, 0.2005, 0.2], [0.1, 0.2005, 0.2], [0.1, 0.2005, 0.5], [-0.1, 0.2005, 0.5]], [0, 1, 0], [0.09, 0.085, 0.08]);
  if (!hanging) {
    bx(f, 0.06, 0.09, 0.2005, 0.216, 0.32, 0.38, iron, SIDES);
    kettleOf(f, 0.02, 0.06);
  }
  else {
    fc(f, [[-0.1, 0.2, 0.2], [0.1, 0.2, 0.2], [0.1, 0.32, 0.1], [-0.1, 0.32, 0.1]], [0, 0.6, 1], iron);
    fc(f, [[-0.1, 0.2, 0.2], [-0.1, 0.32, 0.1], [0.1, 0.32, 0.1], [0.1, 0.2, 0.2]], [0, -0.6, -1], iron);
  }
}

function pegOf(f: Fr, empty: boolean): void {
  const wood = woodLook(f.id);
  bx(f, -0.18, 0.18, -0.06, -0.04, 1.4, 1.55, wood, TOP5);
  for (const x of [-0.12, 0, 0.12]) bx(f, x - 0.01, x + 0.01, -0.04, 0.0, 1.45, 1.47, wood, TOP5);
  if (empty) return;
  // A coat on it: a body wider at the hem, sleeves hanging, a collar.
  const coat = clothLook([0.26, 0.28, 0.2], f.id);
  const body: readonly L3[] = [[-0.16, -0.02, 1.42], [0.16, -0.02, 1.42], [0.2, -0.02, 0.72], [-0.2, -0.02, 0.72]];
  fc(f, body, [0, -1, 0], coat);
  fc(f, body.map((q): L3 => [q[0] * 1.0, q[1] + 0.07, q[2]]).reverse(), [0, 1, 0], coat);
  fc(f, [[-0.16, -0.02, 1.42], [-0.16, 0.05, 1.42], [-0.2, 0.05, 0.72], [-0.2, -0.02, 0.72]], [-1, 0, 0], coat);
  fc(f, [[0.16, 0.05, 1.42], [0.16, -0.02, 1.42], [0.2, -0.02, 0.72], [0.2, 0.05, 0.72]], [1, 0, 0], coat);
  fc(f, [[-0.2, -0.02, 0.72], [0.2, -0.02, 0.72], [0.2, 0.05, 0.72], [-0.2, 0.05, 0.72]], [0, 0, -1], coat);
  fc(f, [[-0.16, -0.02, 1.42], [0.16, -0.02, 1.42], [0.16, 0.05, 1.42], [-0.16, 0.05, 1.42]], [0, 0, 1], coat);
}

export function bootsOf(f: Fr): void {
  const leather = clothLook([0.2, 0.14, 0.09], f.id);
  for (const x of [-0.08, 0.08]) {
    bx(f, x - 0.05, x + 0.05, -0.13, 0.13, 0, 0.03, [0.06, 0.05, 0.04], TOP5);
    bx(f, x - 0.045, x + 0.045, -0.12, -0.02, 0.03, 0.18, leather, TOP5);
    bx(f, x - 0.045, x + 0.045, -0.02, 0.12, 0.03, 0.09, leather, TOP5);
  }
}

function stoolOf(f: Fr): void {
  const wood = woodLook(f.id);
  bx(f, -0.15, 0.15, -0.15, 0.15, 0.42, 0.45, wood, ALL);
  for (const [x, z] of [[-0.11, -0.11], [0.11, -0.11], [-0.11, 0.11], [0.11, 0.11]] as const) bx(f, x - 0.02, x + 0.02, z - 0.02, z + 0.02, 0, 0.42, wood, SIDES);
}

function bunkOf(f: Fr): void {
  const wood = woodLook(f.id);
  // The high end (toward the way it faces) still on its posts; the other end down on the floor.
  const slab = (x0: number, x1: number, tint: Look | Rgb): void => {
    const lo = 0.06;
    const hi = 0.46;
    fc(f, [[x0, -0.93, lo], [x1, -0.93, lo], [x1, 0.93, hi], [x0, 0.93, hi]], [0, -0.4, 1], tint);
    fc(f, [[x0, -0.93, lo - 0.04], [x0, 0.93, hi - 0.04], [x1, 0.93, hi - 0.04], [x1, -0.93, lo - 0.04]], [0, 0.4, -1], tint);
    fc(f, [[x1, -0.93, lo - 0.04], [x1, 0.93, hi - 0.04], [x1, 0.93, hi], [x1, -0.93, lo]], [1, 0, 0], tint);
    fc(f, [[x0, -0.93, lo], [x0, 0.93, hi], [x0, 0.93, hi - 0.04], [x0, -0.93, lo - 0.04]], [-1, 0, 0], tint);
    fc(f, [[x0, 0.93, hi - 0.04], [x0, 0.93, hi], [x1, 0.93, hi], [x1, 0.93, hi - 0.04]], [0, 1, 0], tint);
    fc(f, [[x0, -0.93, lo - 0.04], [x1, -0.93, lo - 0.04], [x1, -0.93, lo], [x0, -0.93, lo]], [0, -1, 0], tint);
  };
  slab(-0.38, 0.38, wood);
  // A mattress, rotted flat, on it; and the two posts at the high end, one broken short.
  fc(f, [[-0.3, -0.7, 0.08], [0.3, -0.7, 0.08], [0.3, 0.7, 0.43], [-0.3, 0.7, 0.43]], [0, -0.4, 1], clothLook([0.3, 0.27, 0.2], f.id));
  bx(f, -0.38, -0.34, 0.86, 0.9, 0, 0.6, wood, TOP5);
  bx(f, 0.34, 0.38, 0.86, 0.9, 0, 0.3, wood, TOP5);
}

function boardOf(f: Fr): void {
  const wood = woodLook(f.id, 0.9);
  bx(f, -0.5, 0.5, -0.07, 0.07, 0, 0.03, wood, TOP5);
  bx(f, -0.3, 0.3, 0.1, 0.18, 0, 0.025, wood, TOP5);
}

export function leavesOf(f: Fr): void {
  // Three irregular fans on the floor, a centimetre or two up.
  const look = litterLook(f.id);
  for (let k = 0; k < 3; k++) {
    const cx = (hash01(f.id, 40 + k) - 0.5) * 0.36;
    const cz = (hash01(f.id, 50 + k) - 0.5) * 0.36;
    const pts: L3[] = [];
    for (let i = 0; i < 7; i++) {
      const r = 0.07 + 0.1 * hash01(f.id + k * 17, 60 + i);
      const a = (i / 7) * 6.2831853 + hash01(f.id, 70 + k) * 0.8;
      pts.push([cx + Math.cos(a) * r, cz + Math.sin(a) * r, 0.012 + 0.004 * k]);
    }
    fc(f, pts, [0, 0, 1], look);
  }
}

export function bucketOf(f: Fr): void {
  const iron = ironLook(f.id);
  cy(f, 0, 0, 0, 0.3, 0.11, 0.14, RING8, iron, DARKER);
  bx(f, -0.145, 0.145, -0.005, 0.005, 0.28, 0.3, iron, SIDES);
}

function shelvesOf(f: Fr, state: number): void {
  const wood = woodLook(f.id);
  for (const x of [-0.78, 0, 0.78]) bx(f, x - 0.02, x + 0.02, -0.18, 0.18, 0, 1.8, wood, TOP5);
  const levels = [0.25, 0.65, 1.05, 1.45];
  for (const y of levels) bx(f, -0.8, 0.8, -0.18, 0.18, y, y + 0.03, wood, ALL);
  bx(f, -0.8, 0.8, -0.18, 0.18, 1.77, 1.8, wood, TOP5);
  // Tins and jars, plain and unlabelled, along the front of each of the four shelves, by the hash.
  const tin = tinLook(f.id);
  const jarCol: readonly Rgb[] = [[0.3, 0.24, 0.12], [0.26, 0.1, 0.08], [0.18, 0.22, 0.12]];
  for (let li = 0; li < levels.length; li++) {
    const base = (levels[li] as number) + 0.03;
    let x = -0.7;
    for (let k = 0; k < 5 && x < 0.7; k++) {
      const h = hash01(state, li * 9 + k);
      if (h < 0.18) {
        x += 0.14;
        continue;
      }
      const jar = h > 0.62;
      const r = jar ? 0.045 : 0.037;
      const tall = jar ? 0.13 : 0.07 + 0.05 * hash01(state, li * 9 + k + 50);
      const sx = x + r;
      const z = 0.02 + 0.06 * hash01(state, li * 9 + k + 100);
      if (jar) {
        cy(f, sx, z, base, base + tall, r, r, RING6, GLASS_COL, jarCol[(state + li + k) % 3] as Rgb);
        cy(f, sx, z, base + tall, base + tall + 0.018, r * 0.9, r * 0.9, RING6, tin, tin);
      } else cy(f, sx, z, base, base + tall, r, r, RING6, tin, tin);
      x += 2 * r + 0.05 + 0.07 * hash01(state, li * 9 + k + 150);
    }
  }
}

export function crateOf(f: Fr): void {
  const wood = woodLook(f.id, 1.1);
  bx(f, -0.24, 0.24, -0.24, 0.24, 0, 0.45, wood, TOP5);
  for (const [x, z] of [[-0.24, -0.24], [0.24, -0.24], [-0.24, 0.24], [0.24, 0.24]] as const) bx(f, x - 0.02, x + 0.02, z - 0.02, z + 0.02, 0, 0.45, woodLook(f.id + 3), TOP5);
}

export function sackOf(f: Fr): void {
  const cloth = clothLook([0.4, 0.34, 0.22], f.id);
  const rings: readonly (readonly [number, number])[] = [[0, 0.16], [0.16, 0.2], [0.3, 0.07]];
  for (let r = 0; r + 1 < rings.length; r++) {
    const a = rings[r] as readonly [number, number];
    const b = rings[r + 1] as readonly [number, number];
    cy(f, 0, 0, a[0], b[0], a[1], b[1], RING6, cloth, null);
  }
  // The gathered neck, tied, and flopped over a little.
  cy(f, 0, 0, 0.3, 0.35, 0.07, 0.035, RING6, cloth, cloth);
}

function blanketsOf(f: Fr): void {
  for (let k = 0; k < 3; k++) bx(f, -0.25 + 0.01 * k, 0.25 - 0.01 * (2 - k), -0.2, 0.2 - 0.01 * k, 0.07 * k, 0.07 * (k + 1), clothLook(BLANKETS[(f.id + k) % BLANKETS.length] as Rgb, f.id + k), TOP5);
}

export function blanketFloorOf(f: Fr): void {
  const cloth = clothLook(BLANKETS[f.id % BLANKETS.length] as Rgb, f.id);
  const pts: L3[] = [[-0.33, -0.2, 0.012], [-0.1, -0.29, 0.012], [0.25, -0.26, 0.012], [0.34, 0.05, 0.012], [0.2, 0.28, 0.012], [-0.1, 0.27, 0.012], [-0.34, 0.12, 0.012]];
  fc(f, pts, [0, 0, 1], cloth);
  // A fold standing up along one side.
  fc(f, [[-0.2, -0.05, 0.012], [0.15, -0.02, 0.012], [0.12, 0.02, 0.04], [-0.18, 0.0, 0.035]], [0, -1, 0.6], cloth);
  fc(f, [[-0.18, 0.0, 0.035], [0.12, 0.02, 0.04], [0.15, 0.06, 0.012], [-0.2, 0.04, 0.012]], [0, 1, 0.6], cloth);
}

/** Pale scratches cut into old dark boards. */
export const SCRATCH_COL: Rgb = [0.6, 0.54, 0.43];
/** The older, fainter block's. */
export const SCRATCH_OLD: Rgb = [0.3, 0.26, 0.2];

/**
 * A block of tally strokes on a wall's face, drawn as a quad a stroke 2 cm off it: rows of groups of five (four down and a slash across), each stroke 10 to 14 cm tall and ragged in height, lean and place. `along` is the wall's
 * run `[a0, a1]` (in `f` for a side wall, in `s` for the back), `y0` the lowest row's foot, `rows` the most rows; the strokes are laid in order, row after row, until `strokes` are spent.
 */
export function strokesOn(c: Cx, face: number, side: 0 | 1 | -1, a0: number, a1: number, y0: number, pitch: number, rows: number, strokes: number, salt: number, col: Rgb): number {
  const hash = c.p.hash ^ salt;
  const at = (t: number, y: number): L3 => (side === 0 ? [t, face, y] : [face, t, y]);
  // The face's outward normal into the room: a side wall `side` (its sign) looks toward `-side`; the back (side 0) looks toward `+f`.
  const out: L3 = side === 0 ? [0, 1, 0] : [-side, 0, 0];
  const off = side === 0 ? 0.02 : -0.02 * side;
  const sx = (q: L3): L3 => (side === 0 ? [q[0], q[1] + off, q[2]] : [q[0] + off, q[1], q[2]]);
  let drawn = 0;
  for (let row = 0; row < rows && drawn < strokes; row++) {
    let t = a0 + 0.12 + 0.18 * hash01(hash, 200 + row);
    const yRow = y0 + row * pitch + (hash01(hash, 250 + row) - 0.5) * 0.03;
    const reach = a1 - 0.1;
    const groups = Math.max(3, Math.ceil(strokes / 5 / rows) + Math.floor(hash01(hash, 260 + row) * 3)) + (row === rows - 1 ? 8 : 0);
    const adv = Math.min(0.42, Math.max(0.3, (reach - t) / groups));
    for (let g = 0; drawn < strokes && g < groups; g++) {
      const per = 5;
      const gx = t;
      if (gx + 0.2 > reach) break;
      for (let k = 0; k < per && drawn < strokes; k++) {
        const n = row * 211 + g * 13 + k;
        const w = 0.011 + 0.003 * hash01(hash, 300 + n);
        const len = 0.1 + 0.04 * hash01(hash, 400 + n);
        const lean = (hash01(hash, 500 + n) - 0.5) * 0.02;
        const yb = yRow + (hash01(hash, 700 + n) - 0.5) * 0.02;
        const tk = gx + k * 0.04 + (hash01(hash, 600 + n) - 0.5) * 0.008;
        if (k < 4) c.face([sx(at(tk, yb)), sx(at(tk + w, yb)), sx(at(tk + w + lean, yb + len)), sx(at(tk + lean, yb + len))], out, col);
        else {
          // The fifth stroke slashes across the four.
          const x0 = gx - 0.015;
          const x1 = gx + 0.16 + 0.015;
          const ym = yb + len * (0.35 + 0.3 * hash01(hash, 800 + n));
          c.face([sx(at(x0, ym - 0.01)), sx(at(x0 + 0.012, ym - 0.01)), sx(at(x1, ym + 0.025)), sx(at(x1 - 0.012, ym + 0.025))], out, col);
        }
        drawn++;
      }
      t = gx + adv * (0.85 + 0.3 * hash01(hash, 900 + row * 31 + g));
    }
  }
  return drawn;
}

/** The tally wall: strokes in ragged rows of groups over most of the wall opposite the window, from knee height to as high as an arm reaches, cut pale into the dark boards. */
function tallyOf(c: Cx, it: RoomItem, strokes: number): void {
  const sgn = it.s < 0 ? -1 : 1;
  const face = (c.hw - 0.1) * sgn;
  const id = c.hd - 0.1;
  strokesOn(c, face, sgn as 1 | -1, -id, id, c.floor + 0.5, 0.21, 7, strokes, 0, SCRATCH_COL);
}

/** How far a thing's back is from the wall behind it (centre to the inner face), metres. */
function wallBehind(c: Cx, it: RoomItem): number {
  const d = DIRS[it.turn] as readonly [number, number];
  return d[0] !== 0 ? d[0] * it.s + (c.hw - 0.1) : d[1] * it.f + (c.hd - 0.1);
}

/** Draws a cabin's room into the cabin's builder. */
export function roomOf(c: Cx, room: RoomPlan): void {
  const story = room.story;
  for (let k = 0; k < room.items.length; k++) {
    const it = room.items[k] as RoomItem;
    if (it.kind === ROOM_TALLY) {
      tallyOf(c, it, it.state);
      continue;
    }
    const f = frameOf(c, it, k + (c.p.hash & 255), ROOM_KIND_ONTOP[it.kind] === true);
    switch (it.kind) {
      case ROOM_TABLE: tableOf(f); break;
      case ROOM_RADIO: radioOf(f, wallBehind(c, it)); break;
      case ROOM_MUG: mugOf(f); break;
      case ROOM_CHAIR: chairOf(f, false, false); break;
      case ROOM_CHAIR_SIDE: chairOf(f, true, false); break;
      case ROOM_CHAIR_BROKEN: chairOf(f, false, true); break;
      case ROOM_COT: cotOf(f, story); break;
      case ROOM_STOVE: stoveOf(f, it.state === 1); break;
      case ROOM_PEG: pegOf(f, it.state === 1); break;
      case ROOM_LANTERN: lanternOf(f); break;
      case ROOM_PLATE: plateOf(f); break;
      case ROOM_BOOTS: bootsOf(f); break;
      case ROOM_STOOL: stoolOf(f); break;
      case ROOM_BUNK: bunkOf(f); break;
      case ROOM_BOARD: boardOf(f); break;
      case ROOM_LEAVES: leavesOf(f); break;
      case ROOM_BUCKET: bucketOf(f); break;
      case ROOM_CUP: cupOf(f); break;
      case ROOM_SHELVES: shelvesOf(f, it.state); break;
      case ROOM_CRATE: crateOf(f); break;
      case ROOM_SACK: sackOf(f); break;
      case ROOM_BLANKETS: blanketsOf(f); break;
      case ROOM_BLANKET_FLOOR: blanketFloorOf(f); break;
      default: break;
    }
  }
}
