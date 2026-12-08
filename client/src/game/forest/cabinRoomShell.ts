/**
 * The inside of a forest cabin's shell, drawn in the near form only (stage 12, "richer rooms"): over the shell's near-black inner faces (`DARK`, `UNDER_COL` of `cabinGeometry.ts`, which stay as the backing and show in the joints) a pass of
 * real, plain timber, in the cabin's own frame. A pure function of the plan, the room's story and the roof's underside; nothing here is per frame.
 *
 * - **Walls and gables.** Vertical boards about 18 cm wide, 1.2 cm off each inner face with a 1.2 cm joint between, on the weathered-timber layer at a dark warm brown (greyer for a long abandoned room); a horizontal rail at 0.9 m; the side walls'
 *   top plate as a thin timber under the eave. The door's and the window's openings are left as they are.
 * - **Roof.** Three or four pairs of rafters under the sheathing, a ridge board, and one tie beam across at eave height at the room's middle (its underside at the eave, which is never under 2.0 m).
 * - **Floor.** Boards along the room's length over the flat floor, mid-dark, paler along the clear way from the door.
 * - **Window.** An inner frame and a sill, and a curtain half drawn on a rod (stories 0, 1 and 4), a rag of one (2), none (3).
 *
 * Colours are a step lighter and warmer than the shell's near-black inner faces, with no glow. Nothing is a letter or a symbol.
 */
import { hash01, type Rgb, type Vec3 } from "../town/meshBuilder.js";
import type { Cx, Look } from "./cabinGeometry.js";
import type { RoomPlan } from "../../sim/forest/cabinRoom.js";
import { clothLook, type L3 } from "./cabinRoomGeometry.js";

/** What the shell's roof gives the pass: the height of its sheathing's underside at `(s, f)`. */
export type RoofUnder = { bottom(s: number, f: number): number };

const WALL = 0.1;
/** The boards' width and joint, and how far off the face they stand. */
const BOARD_W = 0.18;
const JOINT = 0.012;
const OFF = 0.012;
const DOOR_HALF = 0.425;
const DOOR_TOP = 1.95;
const WIN_HALF = 0.45;
const WIN_Y0 = 1.0;
const WIN_Y1 = 1.9;
const RAIL_Y0 = 0.86;
const RAIL_Y1 = 0.94;

/** The wall's, rail's and rafters' looks by story: dark warm brown, greyer where long abandoned. */
function timber(story: number, id: number, tintK: number, flat: Rgb): Look {
  const v = (0.85 + 0.3 * hash01(id, 3)) * tintK;
  const grey = story === 2;
  const tint: Rgb = grey ? [1.25 * v, 1.15 * v, 1.05 * v] : [1.4 * v, 1.1 * v, 0.85 * v];
  const colour: Rgb = grey ? [flat[0] * 0.85 * v, flat[1] * 0.85 * v, flat[2] * 0.85 * v] : [flat[0] * v, flat[1] * v, flat[2] * v];
  return { layer: "planks_weathered", tint, colour, wear: grey ? 0.5 : 0.3, kind: "grime", turned: true, shift: 2 * hash01(id, 4) };
}
const WALL_FLAT: Rgb = [0.2, 0.145, 0.1];
const RAFTER_FLAT: Rgb = [0.24, 0.17, 0.115];
const FLOOR_FLAT: Rgb = [0.27, 0.2, 0.14];

/** Boards along one run `[a0, a1]` of a wall, each from `yb(t)` to `yt(t)`; `at(t, y)` is the cabin-frame point; `out` faces into the room. */
function boardsAlong(c: Cx, story: number, idBase: number, a0: number, a1: number, yb: number, yt: (t: number) => number, at: (t: number, y: number) => L3, out: L3): void {
  if (a1 - a0 < 0.03) return;
  const n = Math.max(1, Math.round((a1 - a0) / BOARD_W));
  for (let k = 0; k < n; k++) {
    const t0 = a0 + ((a1 - a0) * k) / n + (k === 0 ? 0 : JOINT / 2);
    const t1 = a0 + ((a1 - a0) * (k + 1)) / n - (k === n - 1 ? 0 : JOINT / 2);
    const top0 = yt(t0);
    const top1 = yt(t1);
    if (top0 - yb < 0.02 && top1 - yb < 0.02) continue;
    c.face([at(t0, yb), at(t1, yb), at(t1, top1), at(t0, top0)], out, timber(story, idBase * 53 + k, 1, WALL_FLAT));
  }
}

function walls(c: Cx, room: RoomPlan, roof: RoofUnder): void {
  const story = room.story;
  const iw = c.hw - WALL;
  const id = c.hd - WALL;
  const y0 = c.floor;
  const eave = c.eave;
  const rail = timber(story, 77, 1.1, RAFTER_FLAT);
  const plate = timber(story, 78, 1.0, RAFTER_FLAT);
  // The side walls, the window's with its opening left bare.
  for (const sg of [-1, 1] as const) {
    const x = sg * (iw - OFF);
    const at = (t: number, y: number): L3 => [x, t, y];
    const out: L3 = [-sg, 0, 0];
    const idb = sg > 0 ? 3 : 4;
    if (sg === c.p.windowSide) {
      boardsAlong(c, story, idb * 10 + 1, -id, -WIN_HALF, y0, () => eave, at, out);
      boardsAlong(c, story, idb * 10 + 2, WIN_HALF, id, y0, () => eave, at, out);
      boardsAlong(c, story, idb * 10 + 3, -WIN_HALF, WIN_HALF, y0, () => y0 + WIN_Y0, at, out);
      boardsAlong(c, story, idb * 10 + 4, -WIN_HALF, WIN_HALF, y0 + WIN_Y1, () => eave, at, out);
    } else boardsAlong(c, story, idb * 10 + 1, -id, id, y0, () => eave, at, out);
    // The rail along it, and the top plate under the eave.
    c.box(sg * (iw - 0.0155), 0, 0, 1, id, 0.0035, y0 + RAIL_Y0, y0 + RAIL_Y1, [false, false, sg > 0, sg < 0, true, true], rail);
    c.box(sg * (iw - 0.03), 0, 0, 1, id, 0.03, eave - 0.07, eave, [false, false, sg > 0, sg < 0, false, true], plate);
  }
  // The gables: the front with the door's opening, the back whole; boards up to the sheathing, which is higher toward the ridge.
  for (const fs of [-1, 1] as const) {
    const f = fs * (id - OFF);
    const at = (t: number, y: number): L3 => [t, f, y];
    const out: L3 = [0, -fs, 0];
    const top = (t: number): number => roof.bottom(t, fs * id);
    const idb = fs > 0 ? 1 : 2;
    if (fs > 0) {
      boardsAlong(c, story, idb * 10 + 1, -iw, -DOOR_HALF, y0, top, at, out);
      boardsAlong(c, story, idb * 10 + 2, DOOR_HALF, iw, y0, top, at, out);
      boardsAlong(c, story, idb * 10 + 3, -DOOR_HALF, 0, y0 + DOOR_TOP, top, at, out);
      boardsAlong(c, story, idb * 10 + 4, 0, DOOR_HALF, y0 + DOOR_TOP, top, at, out);
      for (const [a, b] of [[-iw, -DOOR_HALF], [DOOR_HALF, iw]] as const) c.box((a + b) / 2, fs * (id - 0.0155), 1, 0, (b - a) / 2, 0.0035, y0 + RAIL_Y0, y0 + RAIL_Y1, [false, false, fs < 0, fs > 0, true, true], rail);
    } else {
      boardsAlong(c, story, idb * 10 + 1, -iw, 0, y0, top, at, out);
      boardsAlong(c, story, idb * 10 + 2, 0, iw, y0, top, at, out);
      c.box(0, fs * (id - 0.0155), 1, 0, iw, 0.0035, y0 + RAIL_Y0, y0 + RAIL_Y1, [false, false, fs < 0, fs > 0, true, true], rail);
    }
  }
}

function rafters(c: Cx, room: RoomPlan, roof: RoofUnder): void {
  const story = room.story;
  const iw = c.hw - WALL;
  const id = c.hd - WALL;
  const look = timber(story, 91, 1.15, RAFTER_FLAT);
  const pairs = c.p.depth > 4.5 ? 4 : 3;
  const dn = 0.09;
  const hw = 0.025;
  const stations: number[] = [];
  for (let k = 0; k < pairs; k++) stations.push(-id + ((k + 0.5) * 2 * id) / pairs);
  for (const f of stations) {
    for (const sg of [-1, 1] as const) {
      const a: L3 = [sg * iw, f, roof.bottom(sg * iw, f)];
      const b: L3 = [0, f, roof.bottom(0, f)];
      const d = (q: L3, df: number): L3 => [q[0], q[1] + df, q[2] - dn];
      // The underside, and the two sides.
      c.face([[a[0], f - hw, a[2] - dn], [a[0], f + hw, a[2] - dn], [b[0], f + hw, b[2] - dn], [b[0], f - hw, b[2] - dn]], [0, 0, -1], look);
      c.face([[a[0], f - hw, a[2]], [b[0], f - hw, b[2]], [b[0], f - hw, b[2] - dn], [a[0], f - hw, a[2] - dn]], [0, -1, 0], look);
      c.face([[a[0], f + hw, a[2]], [b[0], f + hw, b[2]], [b[0], f + hw, b[2] - dn], [a[0], f + hw, a[2] - dn]], [0, 1, 0], look);
      void d;
    }
  }
  // The ridge board, in a run between the stations and the gables.
  const marks = [-id, ...stations, id];
  for (let k = 0; k + 1 < marks.length; k++) {
    const f0 = marks[k] as number;
    const f1 = marks[k + 1] as number;
    const y0 = roof.bottom(0, f0);
    const y1 = roof.bottom(0, f1);
    const w = 0.035;
    c.face([[-w, f0, y0 - 0.1], [w, f0, y0 - 0.1], [w, f1, y1 - 0.1], [-w, f1, y1 - 0.1]], [0, 0, -1], look);
    c.face([[-w, f0, y0], [-w, f1, y1], [-w, f1, y1 - 0.1], [-w, f0, y0 - 0.1]], [-1, 0, 0], look);
    c.face([[w, f0, y0], [w, f1, y1], [w, f1, y1 - 0.1], [w, f0, y0 - 0.1]], [1, 0, 0], look);
  }
  // The tie beam across at the eave, at the room's middle.
  const mid = 0.25 * (hash01(c.p.hash, 61) - 0.5);
  c.box(0, mid, 1, 0, iw, 0.05, c.eave, c.eave + 0.1, [true, true, true, true, false, true], look);
}

function floorBoards(c: Cx, room: RoomPlan): void {
  const story = room.story;
  const iw = c.hw - WALL;
  const id = c.hd - WALL;
  const y = c.floor + 0.004;
  const n = Math.max(2, Math.round((2 * iw) / 0.17));
  const grey = story === 2;
  for (let k = 0; k < n; k++) {
    const s0 = -iw + ((2 * iw) * k) / n + (k === 0 ? 0 : JOINT / 2);
    const s1 = -iw + ((2 * iw) * (k + 1)) / n - (k === n - 1 ? 0 : JOINT / 2);
    const v = 0.8 + 0.4 * hash01(c.p.hash, 500 + k);
    const sm = (s0 + s1) / 2;
    const base: Look = {
      layer: "planks_weathered",
      tint: grey ? [1.6 * v, 1.5 * v, 1.4 * v] : [2.0 * v, 1.65 * v, 1.3 * v],
      colour: [FLOOR_FLAT[0] * v, FLOOR_FLAT[1] * v, FLOOR_FLAT[2] * v],
      wear: 0.35,
      kind: "grime",
      shift: 2 * hash01(c.p.hash, 600 + k),
    };
    // Worn paler along the clear way from the door to the room's middle.
    const worn: Look = { ...base, tint: [base.tint[0] * 1.45, base.tint[1] * 1.45, base.tint[2] * 1.45], colour: [base.colour[0] * 1.4, base.colour[1] * 1.4, base.colour[2] * 1.4], wear: 0.1 };
    if (Math.abs(sm) < 0.5) {
      const fm = -0.45;
      c.face([[s0, -id, y], [s1, -id, y], [s1, fm, y], [s0, fm, y]], [0, 0, 1], base);
      c.face([[s0, fm, y], [s1, fm, y], [s1, id, y], [s0, id, y]], [0, 0, 1], worn);
    } else c.face([[s0, -id, y], [s1, -id, y], [s1, id, y], [s0, id, y]], [0, 0, 1], base);
  }
}

function windowIn(c: Cx, room: RoomPlan): void {
  const story = room.story;
  const sg = c.p.windowSide;
  const iw = c.hw - WALL;
  const y0 = c.floor;
  const frame = timber(story, 120, 1.25, RAFTER_FLAT);
  const sx = sg * (iw - 0.022);
  const front = [false, false, sg > 0, sg < 0] as const;
  // Jambs and head, 6 cm wide and 2 cm proud of the boards; the sill 7 cm into the room.
  for (const sf of [-1, 1] as const) c.box(sx, sf * (WIN_HALF + 0.03), 0, 1, 0.03, 0.01, y0 + WIN_Y0, y0 + WIN_Y1 + 0.06, [true, true, front[2], front[3], false, false], frame);
  c.box(sx, 0, 0, 1, WIN_HALF + 0.06, 0.01, y0 + WIN_Y1, y0 + WIN_Y1 + 0.06, [false, false, front[2], front[3], false, true], frame);
  c.box(sg * (iw - 0.045), 0, 0, 1, WIN_HALF + 0.07, 0.033, y0 + WIN_Y0 - 0.035, y0 + WIN_Y0, [true, true, front[2], front[3], true, true], frame);
  if (story === 3) return;
  // The curtain on a rod over the head: half drawn on one side (folded, in strips), or a rag.
  const rod = clothLook([0.2, 0.17, 0.13], 5);
  void rod;
  const ry = y0 + WIN_Y1 + 0.07;
  const rodX = sg * (iw - 0.05);
  const w = (f: number, y: number, x = rodX): Vec3 => c.w(x, f, y);
  c.m.prism(w(-0.6, ry), w(0.6, ry), 0.01, 4, [0.1, 0.08, 0.06], [0.1, 0.08, 0.06]);
  const rgb: Rgb = ([[0.42, 0.34, 0.24], [0.3, 0.36, 0.3], [0.38, 0.26, 0.22], [0.36, 0.34, 0.28]] as const)[c.p.hash % 4] as Rgb;
  const cloth = clothLook(rgb, c.p.hash);
  const both = { both: true } as const;
  const side = hash01(c.p.hash, 71) < 0.5 ? -1 : 1;
  if (story === 2) {
    // A rag: two torn strips hanging from the rod, one longer.
    for (const [fa, fb, len] of [[side * 0.5, side * 0.3, 0.5], [side * 0.34, side * 0.2, 0.28]] as const) {
      const xs = sx - sg * 0.01;
      c.face([[sx, Math.min(fa, fb), ry - 0.03], [sx, Math.max(fa, fb), ry - 0.03], [xs, (fa + fb) / 2 + 0.01, ry - len]], [-sg, 0, 0], cloth, both);
    }
    return;
  }
  // Four folded strips from the jamb to the middle, a little in and out.
  const f0 = side * 0.56;
  const f1 = side * 0.02;
  const n = 4;
  for (let k = 0; k < n; k++) {
    const a = f0 + ((f1 - f0) * k) / n;
    const b = f0 + ((f1 - f0) * (k + 1)) / n;
    const dx0 = k % 2 === 0 ? 0.03 : 0.055;
    const dx1 = k % 2 === 0 ? 0.055 : 0.03;
    const hem = y0 + WIN_Y0 + 0.04 + 0.03 * hash01(c.p.hash, 80 + k);
    c.face([[sg * (iw - dx0), a, hem], [sg * (iw - dx1), b, hem], [sg * (iw - dx1), b, ry - 0.02], [sg * (iw - dx0), a, ry - 0.02]], [-sg, 0, 0], cloth, both);
  }
}

/** The shell's inside for a room: boards, rafters, floor, window. */
export function roomShellOf(c: Cx, room: RoomPlan, roof: RoofUnder): void {
  walls(c, room, roof);
  rafters(c, room, roof);
  floorBoards(c, room);
  windowIn(c, room);
}
