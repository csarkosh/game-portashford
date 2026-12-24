/**
 * What stands in a mine besides its rock (`geometry.ts` lays the rock): the timber sets and their lagging, the track (ties, two rails, a connector round each turn) with its ore car, loose rock at the caved ends and on the floor, an ore chute,
 * drill steels, plain boxes, a rotten ladder up a raise, puddles, the cable along the haulage's roof with its dead lamps, and the mouth (the collar's last set, and across the passage's whole width and height a pane of the rooms' through glass or a panel of daylight, with the track laid out to it). Pure: arrays in, polygons out.
 *
 * It follows how a small working was kept, 1890 to 1940, and stood 60 to 100 years: round poles a little out of true (a leaning set, a cracked cap), iron that is a dark rust, boards that are grey. Never a word, letter, number or symbol on
 * anything, and no glow but the mouth's panel (`geometry.ts` gives the rock near the mouth its daylight spill).
 *
 * **Everything here is laid in the room's frame** `(s, y, d)` (`sim/inside/rooms.ts`, `fromRoom`) and put into the world by `Ctx.p` and `Ctx.v`. Nothing here is solid: the hull is held by the rock's blocks alone.
 *
 * **The lamps' bulbs** (for the stage that lights them): every dead bulb is one run of vertices of its own, `Lamp.first` for `Lamp.count` vertices of the arrays, with its centre at `(x, y, z)` in the world. A bulb is a small frustum of
 * eight sides and a bottom face on the town's `shutter` layer; its guard, socket and wire are outside the run.
 */
import type { Footing } from "./footing.js";
import type { MinePlan } from "../../../sim/forest/mine.js";
import { CAP_R, GAUGE, POST_R, TIE_L, TIE_PITCH, BATTER } from "../../../sim/forest/mine.js";
import { inFissure, overWater } from "../../../sim/forest/descent.js";
import { CAVED, CHAMBER, DRIFT, HAULAGE, MAZE_CELL, MAZE_ROWS, MOUTH_COL, isOpen, type MineMaze } from "../../../sim/forest/mineMaze.js";
import { CHUTE_FAR, CHUTE_HALF, CHUTE_NEAR, type FittingCar, type FittingChute, type FittingHeap, type MineFittings } from "../../../sim/forest/mineFittings.js";
import { MeshBuilder, hash01, type Rgb, type Vec3 } from "../../town/meshBuilder.js";
import type { Fx } from "../../town/townSurface.js";
import { meanOf } from "../../town/materials.js";
import { relics } from "./relics.js";
import { glassSheet } from "../../town/roomGlass.js";
import type { LayerName } from "../../town/townLayers.js";
import type { Surface } from "../../town/townSurface.js";

/** One dead lamp's bulb: where it hangs in the world and which run of the arrays' vertices is its glass. */
export type Lamp = { readonly x: number; readonly y: number; readonly z: number; readonly first: number; readonly count: number; readonly intermediate?: boolean };

/** A run of vertices that draws one of the solid fittings (`sim/forest/mineFittings.ts`): the car, the fall's body (not its toe or its loose stones) or the chute's trough; `i` is the heap's number. */
export type DrawnFitting = { readonly kind: "car" | "heap" | "chute"; readonly i: number; readonly first: number; readonly count: number; readonly intermediate?: boolean };

/** What the dressing is laid in. */
export type Ctx = {
  readonly footing: Footing | null;
  readonly b: MeshBuilder;
  readonly maze: MineMaze;
  readonly plan: MinePlan;
  /** A salt of this mine's own (its plan's hash), so no two mines are dressed alike. */
  readonly salt: number;
  readonly floorY: number;
  /** A point of the room's frame `(s, y, d)` in the world. */
  readonly p: (s: number, y: number, d: number) => Vec3;
  /** A direction of the room's frame in the world. */
  readonly v: (s: number, y: number, d: number) => Vec3;
  /** The roof's height at `(s, d)`, metres. */
  readonly roofAt: (i: number, j: number) => number;
  /** The highest the floor stands in the lattice square round `(s, d)`, metres (a relief of 4 cm, 2 cm either side of the walking plane): what a flat thing on the floor lies over. */
  readonly floorAt: (s: number, d: number) => number;
  readonly lamps: Lamp[];
  /** Where the solid fittings stand: the picture and the walking (`sim/inside/designs/mine.ts`) both come from this. */
  readonly fittings: MineFittings;
  /** Filled as the fittings are drawn. */
  readonly drawn: DrawnFitting[];
  /** The layer the rock's walls are on (the shaft of a raise is of it too). */
  readonly rock: LayerName;
  /** The builder of marked glass (`MeshBuilder.marked`'s kind), where the mouth lays a pane of the rooms' through glass in place of the white panel; null keeps the panel. */
  readonly glass: MeshBuilder | null;
};

/** Half the width of a passage (and of a cell), metres. */
export const PASSAGE_HALF = MAZE_CELL / 2;
/** The rock's lattice: the squares along a cell's edge, and a square's side, metres. */
export const SQ = 4;
export const Q = MAZE_CELL / SQ;
/** The mouth: the door's centre along the room's front, and its opening. */
export const MOUTH_S = MOUTH_COL * MAZE_CELL + PASSAGE_HALF;
export const DOOR_HALF = 0.7;
export const DOOR_HEAD = 1.9;
/** The daylight's pane: how far beyond the door plane it stands, its glow (just under 1: a lens is 1 or more), and its colour (a cool white past 1). */
export const MOUTH_BEHIND = 4.05;
export const PANEL_GLOW = 0.95;
const PANEL_COLOUR: Rgb = [1.5, 1.65, 1.8];
/** The roof over the mouth's front row of lattice points: over the door's head. */
export const MOUTH_ROOF = 2.3;
/** The sleeve of rock that runs from the mouth cell's front (d = 0) out to the pane (`geometry.ts`): its length (the pane stands 5 cm beyond its end), how much wider (a share of the passage's half width) and higher (a share of `MOUTH_ROOF`) it opens, and how far the pane overlaps the sleeve's widest and highest. */
export const SLEEVE_LEN = 4;
export const SLEEVE_FLARE = 0.28;
export const SLEEVE_RISE = 0.1;
const PANE_MARGIN = 0.15;
/** The pane: half its width about the door's centre, its top and its foot (the apron's level), room frame metres. */
export const PANE_HALF = PASSAGE_HALF * (1 + SLEEVE_FLARE) + PANE_MARGIN;
export const PANE_TOP = MOUTH_ROOF * (1 + SLEEVE_RISE) + PANE_MARGIN;
export const PANE_BOTTOM = -0.015;
/** The track runs out to the pane along the first leg (a hair short of it). */
const TRACK_OUT = MOUTH_BEHIND - 0.03;

const { abs, floor, min, max, sqrt } = Math;

/** A hash of `n` and `k` in 0 to 1, salted by this mine's own. */
export const h01 = (c: Ctx, n: number, k: number): number => hash01(n + c.salt, k);

/** The tint that makes a layer of mean colour `meanOf(layer)` come out as `albedo`. */
function tintFor(layer: LayerName, albedo: Rgb): Rgb {
  const m = meanOf(layer);
  const t = (k: 0 | 1 | 2): number => min(13.5, max(0.02, albedo[k] / max(m[k], 0.01)));
  return [t(0), t(1), t(2)];
}

/** A surface on a layer that comes out as `albedo`, its frame in the room's directions `u` and `v`. */
export function surf(c: Ctx, layer: LayerName, albedo: Rgb, u: Vec3, v: Vec3, more?: Partial<Pick<Surface, "wear" | "wearKind" | "wear2" | "wearKind2" | "scale">>): Surface {
  const o = c.p(0, 0, 0);
  return { layer, frame: { origin: o, u: c.v(u[0], u[1], u[2]), v: c.v(v[0], v[1], v[2]) }, tint: tintFor(layer, albedo), ...(more ?? {}) };
}

/** A polygon of the room's frame, facing `hint` (a room direction). The vertex colour is near white: the surface's tint is the colour. */
export function face(c: Ctx, pts: readonly Vec3[], hint: Vec3, surface: Surface, k = 1, fx?: Fx): void {
  c.b.poly(pts.map((q) => c.p(q[0], q[1], q[2])), c.v(hint[0], hint[1], hint[2]), [k, k, k], surface, fx);
}

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: Vec3): Vec3 => {
  const l = sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const add = (a: Vec3, b: Vec3, k = 1): Vec3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];

/** Weathered timber: grey or brown by `id`, a few percent each way. The albedo a torch shows (the layer's own picture is dark). */
export function woodAlbedo(c: Ctx, id: number): Rgb {
  const v = 0.85 + 0.3 * h01(c, id, 11);
  return h01(c, id, 17) < 0.5 ? [0.3 * v, 0.285 * v, 0.26 * v] : [0.33 * v, 0.26 * v, 0.19 * v];
}
const IRON: Rgb = [0.2, 0.115, 0.07];
const DARK_IRON: Rgb = [0.13, 0.09, 0.07];
/** Rock for stones and heaps: as the walls. */
export const STONE_ALBEDO: Rgb = [0.27, 0.26, 0.24];

/** A round pole of `n` sides and radius `r` from `a` to `b` (room points), its ends capped. */
export function pole(c: Ctx, a: Vec3, b: Vec3, r: number, n: number, layer: LayerName, albedo: Rgb, more?: Partial<Pick<Surface, "wear" | "wearKind" | "wear2" | "wearKind2">>): void {
  const d = norm(sub(b, a));
  const ref: Vec3 = abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
  const e1 = norm(cross(d, ref));
  const e2 = cross(d, e1);
  const at = (p: Vec3, k: number): Vec3 => {
    const t = (2 * Math.PI * k) / n;
    return add(add(p, e1, Math.cos(t) * r), e2, Math.sin(t) * r);
  };
  for (let k = 0; k < n; k++) {
    const t = (2 * Math.PI * (k + 0.5)) / n;
    const out = add([0, 0, 0], e1, Math.cos(t));
    const out2 = add(out, e2, Math.sin(t));
    const tangent = norm(cross(d, out2));
    face(c, [at(a, k), at(a, k + 1), at(b, k + 1), at(b, k)], out2, surf(c, layer, albedo, d, tangent, more), 0.97 + 0.06 * h01(c, k, 5));
  }
  const capSurface = surf(c, layer, albedo, e1, e2, more);
  face(c, Array.from({ length: n }, (_, k) => at(b, k)), d, capSurface);
  face(c, Array.from({ length: n }, (_, k) => at(a, n - 1 - k)), [-d[0], -d[1], -d[2]], capSurface);
}

/**
 * A box standing on `y0` up to `y1`, centred `(cs, cd)`, its long axis along the unit `(as, ad)` of the floor, half lengths `hu` along it and `hv` across: its four sides and its top (no bottom).
 */
export function obox(c: Ctx, cs: number, cd: number, as: number, ad: number, hu: number, hv: number, y0: number, y1: number, layer: LayerName, albedo: Rgb, more?: Partial<Pick<Surface, "wear" | "wearKind">>): void {
  // Sleeper, bridge plank, incline tread or catwalk, including skew and jitter.
  if (layer === "planks_weathered" && y1 > 0 && y1 <= .15) c.footing?.board(cs, cd, as, ad, hu, hv);
  const xs = -ad;
  const xd = as;
  const pt = (u: number, v: number, y: number): Vec3 => [cs + as * u + xs * v, y, cd + ad * u + xd * v];
  const along: Vec3 = [as, 0, ad];
  const across: Vec3 = [xs, 0, xd];
  const up: Vec3 = [0, 1, 0];
  const sideU = surf(c, layer, albedo, along, up, more);
  const sideV = surf(c, layer, albedo, across, up, more);
  face(c, [pt(hu, -hv, y0), pt(hu, hv, y0), pt(hu, hv, y1), pt(hu, -hv, y1)], along, sideV);
  face(c, [pt(-hu, hv, y0), pt(-hu, -hv, y0), pt(-hu, -hv, y1), pt(-hu, hv, y1)], [-as, 0, -ad], sideV);
  face(c, [pt(-hu, hv, y0), pt(hu, hv, y0), pt(hu, hv, y1), pt(-hu, hv, y1)], across, sideU);
  face(c, [pt(hu, -hv, y0), pt(-hu, -hv, y0), pt(-hu, -hv, y1), pt(hu, -hv, y1)], [-xs, 0, -xd], sideU);
  face(c, [pt(-hu, -hv, y1), pt(hu, -hv, y1), pt(hu, hv, y1), pt(-hu, hv, y1)], up, surf(c, layer, albedo, along, across, more));
}

/** An angular stone: a box of eight corners each jittered, six faces. `(s, d)` its centre on the floor, `y` its centre's height, half sizes `hs`, `hy`, `hd`. */
export function stone(c: Ctx, s: number, yIn: number, d: number, hs: number, hy: number, hd: number, id: number, tone = 1): void {
  // Its corners are jittered by up to 1.2 of its half height: its centre is lifted so that none is under the floor.
  if (yIn <= hy) c.footing?.rock(s, d, hs);
  const y = max(yIn, hy * 1.2);
  const j = (k: number): number => 0.7 + 0.5 * h01(c, id, 40 + k);
  // Turned a little about the vertical by its own hash, so that no two stones lie face to face in one plane.
  const yaw = (h01(c, id, 60) - 0.5) * 1.5;
  const cy = Math.cos(yaw);
  const sy = Math.sin(yaw);
  const corner = (a: number, b: number, e: number): Vec3 => {
    const k = (a + 1) * 2 + (b + 1) + (e + 1) / 2;
    const dx = a * hs * j(k);
    const dz = e * hd * j(k + 16);
    return [s + dx * cy - dz * sy, y + b * hy * j(k + 8), d + dx * sy + dz * cy];
  };
  const q = (a: number, b: number, e: number): Vec3 => corner(a, b, e);
  const albedo: Rgb = [STONE_ALBEDO[0] * tone * (0.85 + 0.3 * h01(c, id, 3)), STONE_ALBEDO[1] * tone * (0.85 + 0.3 * h01(c, id, 3)), STONE_ALBEDO[2] * tone * (0.85 + 0.3 * h01(c, id, 3))];
  const sf = surf(c, c.rock, albedo, [1, 0, 0], [0, 1, 0], { wear: 0.3, wearKind: "grime" });
  const sfTop = surf(c, c.rock, albedo, [1, 0, 0], [0, 0, 1], { wear: 0.3, wearKind: "grime" });
  face(c, [q(1, -1, -1), q(1, -1, 1), q(1, 1, 1), q(1, 1, -1)], [1, 0, 0], sf);
  face(c, [q(-1, -1, 1), q(-1, -1, -1), q(-1, 1, -1), q(-1, 1, 1)], [-1, 0, 0], sf);
  face(c, [q(-1, 1, -1), q(1, 1, -1), q(1, 1, 1), q(-1, 1, 1)], [0, 1, 0], sfTop);
  face(c, [q(-1, -1, 1), q(1, -1, 1), q(1, 1, 1), q(-1, 1, 1)], [0, 0, 1], sf);
  face(c, [q(1, -1, -1), q(-1, -1, -1), q(-1, 1, -1), q(1, 1, -1)], [0, 0, -1], sf);
}

/** The cell's centre in metres. */
export const cs = (c: number): number => c * MAZE_CELL + PASSAGE_HALF;

export const cellOf = (cols: number, idx: number): { c: number; r: number } => ({ c: idx % cols, r: floor(idx / cols) });

/** Whether a cell is open and not part of the haulage's track (a place for a puddle, a stone, a box). */
export const kindAt = (m: MineMaze, c: number, r: number): number => (c < 0 || r < 0 || c >= m.cols || r >= MAZE_ROWS ? 0 : (m.kind[r * m.cols + c] as number));

/** Where the lamps hang: every second cell of the haulage after the first, as cell centres, for the roof's rust and the cable. */
export function lampSites(maze: MineMaze): { s: number; d: number }[] {
  const out: { s: number; d: number }[] = [];
  for (let k = 1; k < maze.haulage.length; k += 2) {
    const { c, r } = cellOf(maze.cols, maze.haulage[k] as number);
    out.push({ s: cs(c), d: cs(r) });
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------- the mouth

/** The collar's last set, and the daylight: a pane of the rooms' through glass across the whole passage (`PANE_HALF`, `PANE_TOP`) `MOUTH_BEHIND` beyond the door plane (`roomGlass.ts`) or, where the renderer keeps no frame to read, a plain panel (a glow of 0.95, no hours). The tunnel's own rock runs out to it (`geometry.ts`, the sleeve), so no wall, jamb or lintel is drawn here. */
function mouth(c: Ctx): void {
  const out = -MOUTH_BEHIND;
  const l = MOUTH_S - PANE_HALF;
  const r = MOUTH_S + PANE_HALF;
  const pts: Vec3[] = [c.p(l, PANE_BOTTOM, out), c.p(r, PANE_BOTTOM, out), c.p(r, PANE_TOP, out), c.p(l, PANE_TOP, out)];
  if (c.glass !== null) glassSheet(c.glass, [pts[0] as Vec3, pts[1] as Vec3, pts[2] as Vec3, pts[3] as Vec3], c.v(0, 0, 1), c.salt, [PANE_TOP - PANE_BOTTOM, 2 * PANE_HALF]);
  else c.b.sheet(pts, [[0, 0], [1, 0], [1, 1], [0, 1]], [0, 1, 2, 0, 2, 3], c.v(0, 0, 1), PANEL_COLOUR, { glow: PANEL_GLOW });
  // The last set of the collar, a little out of true, round the light.
  const lean = (h01(c, 1, 61) - 0.5) * 0.06;
  const d = 0.2;
  const wood = woodAlbedo(c, 700);
  for (const sg of [-1, 1]) pole(c, [MOUTH_S + sg * (PASSAGE_HALF - 0.14), 0.02, d], [MOUTH_S + sg * (PASSAGE_HALF - 0.23) + lean, 1.98, d + 0.02], POST_R - 0.01, 6, "planks_weathered", woodAlbedo(c, 701 + sg), { wear: 0.3, wearKind: "grime" });
  pole(c, [MOUTH_S - (PASSAGE_HALF - 0.02), 2.04, d], [MOUTH_S + (PASSAGE_HALF - 0.02), 2.0 + lean, d + 0.02], CAP_R, 8, "planks_weathered", wood, { wear: 0.3, wearKind: "grime" });
}

// ---------------------------------------------------------------------------------------------------------------- timber

/** One set across a passage: two battered posts and a cap, a little out of true; now and then one leans on with its cap dropped, or the cap is cracked. Lagging poles over the cap. */
function timberSet(c: Ctx, s: number, d: number, alongS: boolean, id: number, feet: Foot[]): void {
  const as = alongS ? 1 : 0;
  const ad = alongS ? 0 : 1;
  const xs = alongS ? 0 : 1;
  const xd = alongS ? 1 : 0;
  const o = (h01(c, id, 1) - 0.5) * 0.5;
  const at = (q: number, y: number, along: number): Vec3 => [s + xs * q + as * (o + along), y, d + xd * q + ad * (o + along)];
  const hc = (c.maze.descent ? 5.84 : 1.86) + 0.08 * h01(c, id, 2);
  const leanSide = h01(c, id, 3) < 0.18 ? (h01(c, id, 4) < 0.5 ? -1 : 1) : 0;
  const more = { wear: 0.3, wearKind: "grime" } as const;
  for (const sg of [-1, 1]) {
    const extra = sg === leanSide ? 0.22 : 0;
    const jit = (h01(c, id, 5 + sg) - 0.5) * 0.1;
    const topY = hc - 0.1 - (sg === leanSide ? 0.14 : 0);
    const foot = at(sg * (PASSAGE_HALF - 0.17), 0.025, (h01(c, id, 9 + sg) - 0.5) * 0.05);
    feet.push({ s: foot[0], d: foot[2] });
    pole(c, foot, at(sg * (PASSAGE_HALF - 0.17 - BATTER - extra) + jit, topY, (h01(c, id, 7 + sg) - 0.5) * 0.12), POST_R - 0.01, 6, "planks_weathered", woodAlbedo(c, id + sg + 3), more);
  }
  const drop = leanSide === 0 ? 0 : 0.14;
  const yL = hc - (leanSide < 0 ? drop : 0);
  const yR = hc - (leanSide > 0 ? drop : 0);
  const tilt = (h01(c, id, 12) - 0.5) * 0.12;
  if (h01(c, id, 13) < 0.2) {
    // A cracked cap: two pieces, the one end sagging, a gap and a skew between them.
    const cut = -0.25 + 0.5 * h01(c, id, 14);
    const yCut = hc - 0.04;
    pole(c, at(-(PASSAGE_HALF - 0.08), yL, 0), at(cut - 0.02, yCut, tilt * 0.4), CAP_R, 7, "planks_weathered", woodAlbedo(c, id + 20), more);
    pole(c, at(cut + 0.02, yCut - 0.07, tilt * 0.4 + 0.03), at(PASSAGE_HALF - 0.08, yR - 0.05, tilt), CAP_R - 0.01, 7, "planks_weathered", woodAlbedo(c, id + 21), more);
  } else {
    pole(c, at(-(PASSAGE_HALF - 0.08), yL, 0), at(PASSAGE_HALF - 0.08, yR, tilt), CAP_R, 8, "planks_weathered", woodAlbedo(c, id + 22), more);
  }
  // Lagging: short poles laid along the passage over the cap.
  const top = hc + CAP_R + 0.03;
  for (let k = 0; k < 4; k++) {
    if (h01(c, id, 30 + k) < 0.2) continue;
    const q = (-0.62 + 0.41 * k) * PASSAGE_HALF + (h01(c, id, 34 + k) - 0.5) * 0.1;
    const l = 0.35 + 0.15 * h01(c, id, 38 + k);
    pole(c, at(q, top + (h01(c, id, 42 + k) - 0.5) * 0.04, -l), at(q, top, l), 0.035, 5, "planks_weathered", woodAlbedo(c, id + 50 + k), more);
  }
}

/** Where a timber post stands, on the floor (room frame). */
export type Foot = { readonly s: number; readonly d: number };
/** A puddle's floor: its middle and the radius that holds all of it. */
export type Pool = { readonly s: number; readonly d: number; readonly r: number };
/** What the dressing stands on the floor that loose rock must keep off (the fittings are read from `Ctx.fittings`). */
export type Kept = { readonly posts: readonly Foot[]; readonly pools: readonly Pool[] };

/** The sets of the haulage and some of the drifts: across a straight stretch with rock on both sides, every second or third cell by a count of the mine's own, and about a third of a drift's cells. */
function sets(c: Ctx): Foot[] {
  const feet: Foot[] = [];
  const m = c.maze;
  const hl = m.haulage;
  let next = 1 + floor(2 * h01(c, 1, 70));
  for (let k = 1; k < hl.length - 1; k++) {
    if (k < next) continue;
    const a = cellOf(m.cols, hl[k - 1] as number);
    const b = cellOf(m.cols, hl[k] as number);
    const e = cellOf(m.cols, hl[k + 1] as number);
    if (kindAt(m, b.c, b.r) !== HAULAGE) continue;
    // Keep the final sightline clear from the lift to the upper ramp.
    const cage = m.descent?.landings[3];
    if (cage && cs(b.r) === cage.d && cage.s - cs(b.c) < 46) continue;
    const alongS = b.r === a.r && b.r === e.r;
    const alongD = b.c === a.c && b.c === e.c;
    if (!alongS && !alongD) continue;
    const sideOpen = alongS ? isOpen(m, b.c, b.r - 1) || isOpen(m, b.c, b.r + 1) : isOpen(m, b.c - 1, b.r) || isOpen(m, b.c + 1, b.r);
    if (sideOpen || (m.descent && inFissure(m.descent, cs(b.c), cs(b.r)))) continue;
    timberSet(c, cs(b.c), cs(b.r), alongS, 1000 + k, feet);
    next = k + 2 + floor(2 * h01(c, k, 71));
  }
  for (let r = 0; r < MAZE_ROWS; r++) {
    for (let col = 0; col < m.cols; col++) {
      if (kindAt(m, col, r) !== DRIFT) continue;
      const w = isOpen(m, col - 1, r);
      const e = isOpen(m, col + 1, r);
      const n = isOpen(m, col, r - 1);
      const s = isOpen(m, col, r + 1);
      const alongS = w && e && !n && !s;
      const alongD = n && s && !w && !e;
      if (!alongS && !alongD) continue;
      if (h01(c, r * 64 + col, 72) < 0.68) continue;
      timberSet(c, cs(col), cs(r), alongS, 2000 + r * 64 + col, feet);
    }
  }
  return feet;
}

// ---------------------------------------------------------------------------------------------------------------- track

type Leg = { a: number; b: number; ds: number; dd: number };

/** The track: ties and two rails along the haulage from the mouth to its end, each turn cut by a connector of rail, the ore car in the end chamber. */
function track(c: Ctx): void {
  const hl = c.maze.haulage;
  const n = hl.length;
  if (n < 2) return;
  const pts = hl.map((i) => {
    const q = cellOf(c.maze.cols, i);
    return { s: cs(q.c), d: cs(q.r) };
  });
  const legs: Leg[] = [];
  for (let k = 1; k < n; k++) {
    const ds = (pts[k] as { s: number }).s - (pts[k - 1] as { s: number }).s;
    const dd = (pts[k] as { d: number }).d - (pts[k - 1] as { d: number }).d;
    const last = legs[legs.length - 1];
    if (last !== undefined && last.b === k - 1 && last.ds === ds && last.dd === dd) {
      last.b = k;
      continue;
    }
    legs.push({ a: k - 1, b: k, ds, dd });
  }
  const iron = (id: number): Rgb => [IRON[0] * (0.85 + 0.3 * h01(c, id, 80)), IRON[1] * (0.85 + 0.3 * h01(c, id, 80)), IRON[2] * (0.85 + 0.3 * h01(c, id, 80))];
  const tieY1 = 0.1;
  const railY = 0.135;
  const ends: { s: Vec3; e: Vec3 }[][] = [];
  legs.forEach((leg, li) => {
    const us = leg.ds === 0 ? 0 : leg.ds > 0 ? 1 : -1;
    const ud = leg.dd === 0 ? 0 : leg.dd > 0 ? 1 : -1;
    const ps = pts[leg.a] as { s: number; d: number };
    const pe = pts[leg.b] as { s: number; d: number };
    const turnStart = li > 0;
    const turnEnd = li < legs.length - 1;
    const back = li === 0 ? PASSAGE_HALF + TRACK_OUT : 0;
    const sStart = ps.s + us * (turnStart ? 0.45 : -back);
    const dStart = ps.d + ud * (turnStart ? 0.45 : -back);
    const sEnd = pe.s - us * (turnEnd ? 0.45 : 0);
    const dEnd = pe.d - ud * (turnEnd ? 0.45 : 0);
    const length = abs(sEnd - sStart) + abs(dEnd - dStart);
    const px = -ud;
    const pd = us;
    const rails: { s: Vec3; e: Vec3 }[] = [];
    for (const sg of [-1, 1]) {
      const s: Vec3 = [sStart + px * sg * (GAUGE / 2), railY, dStart + pd * sg * (GAUGE / 2)];
      const e: Vec3 = [sEnd + px * sg * (GAUGE / 2), railY, dEnd + pd * sg * (GAUGE / 2)];
      rails.push({ s, e });
      c.footing?.rail(s, e);
      // Break the rails at grade changes so they stay on the sleepers.
      let start = s;
      if (c.maze.descent && us !== 0) {
        const incline = c.maze.descent.floors.find(f => f.kind==="ramp" && dStart >= f.d0 && dStart < f.d1);
        // A flooded dip bends the grade at four more places: the rails sink into it with the floor.
        const bends = [incline?.s0 ?? 0, incline?.s1 ?? 0];
        for (const dip of c.maze.descent.dips ?? [])
          if (dStart > dip.d0 && dStart < dip.d1) for (const x of dip.s) if ((x - sStart) * (x - sEnd) < 0) bends.push(x);
        bends.sort((a, b) => (a - b) * us);
        if (incline) for (const x of bends) {
          const next:Vec3=[x,railY,s[2]];
          pole(c,start,next,0.032,5,"metal_aged",iron(li*2+sg));
          start=next;
        }
      }
      pole(c, start, e, 0.032, 5, "metal_aged", iron(li * 2 + sg), { wear: 0.35, wearKind: "grime" });
    }
    ends.push(rails);
    const count = max(1, floor(length / TIE_PITCH));
    for (let t = 0; t < count; t++) {
      const f = (t + 0.5) / count;
      const jit = (h01(c, li * 100 + t, 82) - 0.5) * 0.06;
      const ts = sStart + (sEnd - sStart) * f + us * jit;
      const td = dStart + (dEnd - dStart) * f + ud * jit;
      if (c.maze.descent?.vaults.some(v=>v.hunt?.theme==="split" && abs(ts-v.s)<1.55 && abs(td-v.d)<1.5)) continue;
      const skew = (h01(c, li * 100 + t, 83) - 0.5) * 0.12;
      const as = px * 1 + us * skew;
      const ad = pd * 1 + ud * skew;
      const l = sqrt(as * as + ad * ad);
      obox(c, ts, td, as / l, ad / l, TIE_L / 2 - 0.03 * h01(c, li * 100 + t, 84), 0.045, 0, tieY1 - 0.01 * h01(c, li * 100 + t, 85), "planks_weathered", woodAlbedo(c, 3000 + li * 100 + t) as Rgb, { wear: 0.25, wearKind: "grime" });
    }
  });
  // Round each turn: the rails join by a straight piece, and one tie lies across it.
  for (let li = 1; li < legs.length; li++) {
    const A = ends[li - 1] as { s: Vec3; e: Vec3 }[];
    const B = ends[li] as { s: Vec3; e: Vec3 }[];
    const dist = (p: Vec3, q: Vec3): number => (p[0] - q[0]) * (p[0] - q[0]) + (p[2] - q[2]) * (p[2] - q[2]);
    const straight = dist((A[0] as { e: Vec3 }).e, (B[0] as { s: Vec3 }).s) + dist((A[1] as { e: Vec3 }).e, (B[1] as { s: Vec3 }).s);
    const crossed = dist((A[0] as { e: Vec3 }).e, (B[1] as { s: Vec3 }).s) + dist((A[1] as { e: Vec3 }).e, (B[0] as { s: Vec3 }).s);
    for (let k = 0; k < 2; k++) {
      const from = (A[k] as { e: Vec3 }).e;
      const to = (B[straight <= crossed ? k : 1 - k] as { s: Vec3 }).s;
      c.footing?.rail(from, to);
      pole(c, from, to, 0.032, 5, "metal_aged", iron(900 + li * 2 + k), { wear: 0.35, wearKind: "grime" });
    }
    const f0 = (A[0] as { e: Vec3 }).e;
    const f1 = (A[1] as { e: Vec3 }).e;
    const t0 = (B[straight <= crossed ? 0 : 1] as { s: Vec3 }).s;
    const t1 = (B[straight <= crossed ? 1 : 0] as { s: Vec3 }).s;
    const ms = (f0[0] + f1[0] + t0[0] + t1[0]) / 4;
    const md = (f0[2] + f1[2] + t0[2] + t1[2]) / 4;
    const cs0 = (f0[0] + t0[0]) / 2 - (f1[0] + t1[0]) / 2;
    const cd0 = (f0[2] + t0[2]) / 2 - (f1[2] + t1[2]) / 2;
    const cl = sqrt(cs0 * cs0 + cd0 * cd0) || 1;
    obox(c, ms, md, cs0 / cl, cd0 / cl, TIE_L / 2 - 0.05, 0.045, 0, tieY1 - 0.005, "planks_weathered", woodAlbedo(c, 3900 + li), { wear: 0.25, wearKind: "grime" });
  }
  if (c.fittings.car !== null) oreCar(c, c.fittings.car);
}

/** The ore car on the rails, where `mineFittings` puts it: a tapering body of rust with an open top full of ore, on four small wheels. */
function oreCar(c: Ctx, car: FittingCar): void {
  const first = c.b.vertices;
  const us = car.as;
  const ud = car.ad;
  const cs0 = car.s;
  const cd0 = car.d;
  const px = -ud;
  const pd = us;
  const hu = car.hu;
  const hv = car.hv;
  const y0 = 0.27;
  const y1 = 0.27 + car.h - 0.2;
  const rust: Rgb = [0.17, 0.095, 0.06];
  const pt = (u: number, v: number, y: number): Vec3 => [cs0 + us * u + px * v, y, cd0 + ud * u + pd * v];
  const taper = 0.8;
  const quad = (a: Vec3, b: Vec3, d: Vec3, e: Vec3, hint: Vec3): void => face(c, [a, b, d, e], hint, surf(c, "metal_aged", rust, [us, 0, ud], [0, 1, 0], { wear: 0.4, wearKind: "grime" }));
  quad(pt(hu * taper, -hv * taper, y0), pt(hu * taper, hv * taper, y0), pt(hu, hv, y1), pt(hu, -hv, y1), [us, 0, ud]);
  quad(pt(-hu * taper, hv * taper, y0), pt(-hu * taper, -hv * taper, y0), pt(-hu, -hv, y1), pt(-hu, hv, y1), [-us, 0, -ud]);
  quad(pt(-hu * taper, hv * taper, y0), pt(hu * taper, hv * taper, y0), pt(hu, hv, y1), pt(-hu, hv, y1), [px, 0, pd]);
  quad(pt(hu * taper, -hv * taper, y0), pt(-hu * taper, -hv * taper, y0), pt(-hu, -hv, y1), pt(hu, -hv, y1), [-px, 0, -pd]);
  // The rim, and the ore heaped in it (four angular facets).
  const ore = surf(c, "gravel", [0.27, 0.25, 0.22], [1, 0, 0], [0, 0, 1], { wear: 0.3, wearKind: "grime" });
  const top = y1 - 0.05;
  face(c, [pt(-hu + 0.06, -hv + 0.06, top), pt(hu - 0.06, -hv + 0.06, top + 0.05), pt(hu - 0.1, 0, top + 0.13), pt(-hu + 0.1, 0, top + 0.1)], [0, 1, 0], ore);
  face(c, [pt(-hu + 0.06, hv - 0.06, top), pt(-hu + 0.1, 0, top + 0.1), pt(hu - 0.1, 0, top + 0.13), pt(hu - 0.06, hv - 0.06, top + 0.05)], [0, 1, 0], ore);
  for (const sgU of [-1, 1]) {
    for (const sgV of [-1, 1]) {
      const wc = pt(sgU * hu * 0.55, sgV * (GAUGE / 2), 0.12);
      pole(c, [wc[0] - px * sgV * 0.045, wc[1], wc[2] - pd * sgV * 0.045], [wc[0] + px * sgV * 0.04, wc[1], wc[2] + pd * sgV * 0.04], 0.12, 8, "metal_aged", DARK_IRON, { wear: 0.4, wearKind: "grime" });
    }
  }
  c.drawn.push({ kind: "car", i: 0, first, count: c.b.vertices - first });
}

// ---------------------------------------------------------------------------------------------------------------- the cable and its lamps

/** The cable along the haulage's roof, hung from it, and a dead bulb in a wire guard every second cell. */
function cable(c: Ctx): void {
  const hl = c.maze.haulage;
  if (hl.length < 2) return;
  const nodes: Vec3[] = [];
  for (let k = 0; k < hl.length; k++) {
    const q = cellOf(c.maze.cols, hl[k] as number);
    const s = cs(q.c);
    const d = cs(q.r);
    if (k > 0) {
      const p = cellOf(c.maze.cols, hl[k - 1] as number);
      // The lattice point between the two cells: the roof is known exactly there.
      const ms = (cs(p.c) + s) / 2;
      const md = (cs(p.r) + d) / 2;
      nodes.push([ms, c.roofAt(ms, md) - 0.09, md]);
    }
    nodes.push([s, c.roofAt(s, d) - 0.09 - (k % 2 === 1 ? 0.02 : 0), d]);
  }
  const sheath: Rgb = [0.1, 0.09, 0.085];
  for (let k = 1; k < nodes.length; k++) pole(c, nodes[k - 1] as Vec3, nodes[k] as Vec3, 0.013, 5, "rust", sheath);
  for (let k = 1; k < hl.length; k += 2) {
    const q = cellOf(c.maze.cols, hl[k] as number);
    const cage = c.maze.descent?.landings[3];
    // Keep three actual lamp sockets at 18, 12 and 6 m from the cage
    // for both parities of the rail run. The figure stands 1 m past them.
    const last = hl.length - 3 - (hl.length & 1);
    const s = !c.maze.descent?.finale && cage && k >= last - 4 && k <= last ? cage.s - cage.dir * (6 + 3 * (last - k)) : cs(q.c);
    const d = cs(q.r);
    const y = c.roofAt(s, d) - 0.11;
    const drop = 7.52;
    lamp(c, s, c.maze.descent ? Math.min(drop, y) : y, d, k);
    if (c.maze.descent && y > drop) pole(c, [s, y, d], [s, drop, d], 0.014, 5, "rust", sheath);
  }
}

/** One dead bulb hung from the cable at `(s, y, d)`: a wire, a socket, the glass, and a guard of four thin rods. */
function lamp(c: Ctx, s: number, y: number, d: number, id: number): void {
  const metal = (n: number): Rgb => [0.13 * (0.9 + 0.2 * h01(c, id, n)), 0.1, 0.08];
  pole(c, [s, y + 0.1, d], [s, y, d], 0.006, 4, "rust", DARK_IRON);
  pole(c, [s, y, d], [s, y - 0.06, d], 0.03, 6, "metal_aged", metal(1), { wear: 0.4, wearKind: "grime" });
  // The glass: a frustum of eight sides, wide at the bottom, its bottom face laid: one run of vertices.
  const y1 = y - 0.06;
  const y0 = y1 - 0.1;
  const r0 = 0.05;
  const r1 = 0.02;
  const first = c.b.vertices;
  const ring = (rad: number, yy: number, k: number): Vec3 => [s + Math.cos((2 * Math.PI * k) / 8) * rad, yy, d + Math.sin((2 * Math.PI * k) / 8) * rad];
  const glass: Rgb = [0.3, 0.31, 0.33];
  for (let k = 0; k < 8; k++) {
    const t = (2 * Math.PI * (k + 0.5)) / 8;
    face(c, [ring(r0, y0, k), ring(r0, y0, k + 1), ring(r1, y1, k + 1), ring(r1, y1, k)], [Math.cos(t), 0.4, Math.sin(t)], surf(c, "shutter", glass, [Math.cos(t + 1.5708), 0, Math.sin(t + 1.5708)], [0, 1, 0], { wear: 0.25, wearKind: "grime" }));
  }
  face(c, Array.from({ length: 8 }, (_, k) => ring(r0, y0, 7 - k)), [0, -1, 0], surf(c, "shutter", glass, [1, 0, 0], [0, 0, 1], { wear: 0.25, wearKind: "grime" }));
  const count = c.b.vertices - first;
  const w = c.p(s, (y0 + y1) / 2, d);
  c.lamps.push({ x: w[0], y: w[1], z: w[2], first, count });
  // The guard: four rods round the glass from the socket's ring to a ring under it.
  for (let k = 0; k < 4; k++) {
    const t = (Math.PI * 2 * k) / 4 + 0.4;
    const px = s + Math.cos(t) * 0.075;
    const pz = d + Math.sin(t) * 0.075;
    pole(c, [px, y0 - 0.025, pz], [s + Math.cos(t) * 0.04, y1 + 0.005, d + Math.sin(t) * 0.04], 0.006, 4, "rust", DARK_IRON);
  }
}

// ---------------------------------------------------------------------------------------------------------------- clutter

/** Every open cell that has one open neighbour (a dead end): its neighbour's direction. */
export function deadEnds(m: MineMaze): { c: number; r: number; ds: number; dd: number }[] {
  const out: { c: number; r: number; ds: number; dd: number }[] = [];
  for (let r = 0; r < MAZE_ROWS; r++) {
    for (let col = 0; col < m.cols; col++) {
      if (!isOpen(m, col, r) || (col === MOUTH_COL && r === 0)) continue;
      let n = 0;
      let ds = 0;
      let dd = 0;
      for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        if (isOpen(m, col + a, r + b)) {
          n++;
          ds = -a;
          dd = -b;
        }
      }
      // (ds, dd) points from the open neighbour at the cell's end wall, away from the passage.
      if (n === 1) out.push({ c: col, r, ds, dd });
    }
  }
  return out;
}

/**
 * A fall of rock shutting a caved end: a slope of angular facets from the floor at the passage's open side up to the roof at the end wall, the whole width of the passage, 1.6 to 2.2 m deep along it (under 2 m when the passage turns behind the cell), a few
 * larger blocks on it, a broken post or two sticking out, and loose stones run out on the floor. `(s, d)` the open cell's centre, `(ds, dd)` the direction of the caved cell.
 */
function heap(c: Ctx, f: FittingHeap, n: number): void {
  const s = cs(f.c);
  const d = cs(f.r);
  const ds = f.ds;
  const dd = f.dd;
  const straight = f.straight;
  const id = 5000 + f.r * 64 + f.c;
  const px = -dd;
  const pd = ds;
  const roof = c.roofAt(s + ds, d + dd);
  const depth = f.depth;
  // The body of the fall (solid) runs to `body` from the end wall, ending at knee height; the toe beyond it is under it.
  const body = f.solid;
  const bodyRows = Math.ceil(body / 0.35);
  const toeRows = 2;
  const rows = bodyRows + toeRows;
  const rowT = (row: number): number => (row <= bodyRows ? (row * body) / bodyRows : body + ((row - bodyRows) * (depth - body)) / toeRows);
  // The slope's height at a distance `t` from the end wall: from over the roof down to knee height (0.3) at the body's end, then to the floor.
  const top = (t: number): number => (t <= body ? 0.3 + (roof + 0.3 - 0.3) * Math.pow(max(0, 1 - t / body), 0.9) : 0.3 * (1 - (t - body) / (depth - body)) + 0.05);
  const at = (t: number, q: number): { s: number; d: number } => ({ s: s + ds * (PASSAGE_HALF - t) + px * q, d: d + dd * (PASSAGE_HALF - t) + pd * q });
  // The slope itself: one sheet of angular facets, from a little over the floor where the passage is open up to over the roof at the end wall, wide enough to run into the walls on both sides (the rock hides its edge).
  const cols = 10;
  const first = c.b.vertices;
  let bodyEnd = first;
  const sheet: Vec3[][] = [];
  for (let row = 0; row <= rows; row++) {
    const line: Vec3[] = [];
    for (let col = 0; col <= cols; col++) {
      const k = id + 700 + row * 16 + col;
      const free = row !== 0 && row !== bodyRows && row !== rows;
      const t = row === 0 ? -0.15 : free ? rowT(row) + (h01(c, k, 98) - 0.5) * 0.14 : rowT(row);
      // The edge columns are wide enough to run into the walls and are not jittered: the drawn fall is the passage's width and a little.
      const wide = PASSAGE_HALF + 0.38;
      const q = col === 0 ? -wide : col === cols ? wide : -wide + (col * 2 * wide) / cols + (h01(c, k, 91) - 0.5) * 0.14;
      const hgt = row === rows ? 0.05 : row === 0 ? roof + 0.4 : row === bodyRows ? 0.3 : top(t) * (0.82 + 0.36 * h01(c, k, 92));
      const o = at(t, q);
      line.push([o.s, hgt, o.d]);
    }
    sheet.push(line);
  }
  const toward: Vec3 = [-ds * 0.5, 1, -dd * 0.5];
  for (let row = 0; row < rows; row++) {
    if (row === bodyRows) bodyEnd = c.b.vertices;
    for (let col = 0; col < cols; col++) {
      const k = id + 700 + row * 16 + col;
      const a0 = (sheet[row] as Vec3[])[col] as Vec3;
      const a1 = (sheet[row] as Vec3[])[col + 1] as Vec3;
      const b1 = (sheet[row + 1] as Vec3[])[col + 1] as Vec3;
      const b0 = (sheet[row + 1] as Vec3[])[col] as Vec3;
      const tone = 0.8 + 0.4 * h01(c, k, 110);
      const albedo: Rgb = [STONE_ALBEDO[0] * tone, STONE_ALBEDO[1] * tone, STONE_ALBEDO[2] * tone];
      const sf = surf(c, c.rock, albedo, [1, 0, 0], [0, 0, 1], { wear: 0.3, wearKind: "grime" });
      if (h01(c, k, 111) < 0.5) {
        face(c, [a0, a1, b1], toward, sf);
        face(c, [a0, b1, b0], toward, sf, 0.94 + 0.12 * h01(c, k, 112));
      } else {
        face(c, [a0, a1, b0], toward, sf);
        face(c, [a1, b1, b0], toward, sf, 0.94 + 0.12 * h01(c, k, 112));
      }
    }
  }
  c.drawn.push({ kind: "heap", i: n, first, count: bodyEnd - first });
  const onTop = c.b.vertices;
  // A few larger blocks on the slope (within the body).
  for (let k = 0; k < 3; k++) {
    const t = body * (0.3 + 0.3 * h01(c, id + k, 99));
    const q = (h01(c, id + k, 100) - 0.5) * 1.5 * PASSAGE_HALF;
    const size = 0.36 + 0.14 * h01(c, id + k, 101);
    const o = at(t, q);
    const y = max(size * 0.8, top(t) - size * 0.45);
    stone(c, o.s, y, o.d, size, size * 0.8, size * 0.9, id + 260 + k, 1.05);
  }
  // A broken timber post or two, standing out of the fall at a slant, ends splintered flat.
  const posts = 1 + (h01(c, id, 102) < 0.6 ? 1 : 0);
  for (let k = 0; k < posts; k++) {
    const t = body * (0.2 + 0.3 * h01(c, id + k, 103));
    const q = (h01(c, id + k, 104) - 0.5) * 1.3 * PASSAGE_HALF;
    const o = at(t, q);
    const base = max(0.2, top(t) - 0.45);
    const lean = (h01(c, id + k, 105) - 0.5) * 0.8;
    const rise = 0.7 + 0.5 * h01(c, id + k, 106);
    const away = 0.25 + 0.2 * h01(c, id + k, 107);
    pole(c, [o.s, base, o.d], [o.s + ds * -away + px * lean * 0.5, base + rise, o.d + dd * -away + pd * lean * 0.5], POST_R - 0.015, 6, "planks_weathered", woodAlbedo(c, 5200 + id + k), { wear: 0.3, wearKind: "grime" });
  }
  c.drawn.push({ kind: "heap", i: n, first: onTop, count: c.b.vertices - onTop });
  // Loose stones run out on the floor toward the passage.
  for (let k = 0; k < 6; k++) {
    const out = depth + 0.15 + (straight ? 0.9 : 0.05) * h01(c, id + k, 94);
    const q = (h01(c, id + k, 95) - 0.5) * 1.5 * PASSAGE_HALF;
    const size = 0.05 + 0.06 * h01(c, id + k, 96);
    const o = at(min(out, straight ? MAZE_CELL + 0.9 : MAZE_CELL - 0.03), q);
    stone(c, o.s, size * 0.8, o.d, size, size * 0.8, size, id + 40 + k);
  }
}

/** An ore chute against a chamber's wall: a hopper of boards on four legs and a trough sloping from it to the floor. */
function chute(c: Ctx, w: FittingChute): void {
  const s = cs(w.c);
  const d = cs(w.r);
  const px = -w.dd;
  const pd = w.ds;
  const at = (out: number, q: number, y: number): Vec3 => [s + w.ds * (PASSAGE_HALF - out) + px * q, y, d + w.dd * (PASSAGE_HALF - out) + pd * q];
  const wood = woodAlbedo(c, 4100);
  const more = { wear: 0.3, wearKind: "grime" } as const;
  const sf = (u: Vec3, v: Vec3): Surface => surf(c, "planks_weathered", wood, u, v, more);
  const out = [w.ds, 0, w.dd] as Vec3;
  const side: Vec3 = [px, 0, pd];
  // The hopper: a box against the wall (1.0 wide, 0.6 out, 0.7 tall) on legs at 1.5 m.
  const y0 = 1.5;
  const y1 = 2.2;
  const hs = 0.5;
  const dep = 0.62;
  face(c, [at(dep, -hs, y0), at(dep, hs, y0), at(dep, hs, y1), at(dep, -hs, y1)], [-w.ds, 0, -w.dd], sf(side, [0, 1, 0]));
  face(c, [at(0, hs, y0), at(dep, hs, y0), at(dep, hs, y1), at(0, hs, y1)], side, sf(out, [0, 1, 0]));
  face(c, [at(dep, -hs, y0), at(0, -hs, y0), at(0, -hs, y1), at(dep, -hs, y1)], [-px, 0, -pd], sf(out, [0, 1, 0]));
  // The trough from the hopper's foot down and out to the floor, with its two side boards.
  const xf = CHUTE_FAR;
  const first = c.b.vertices;
  face(c, [at(CHUTE_NEAR, -CHUTE_HALF, y0), at(CHUTE_NEAR, CHUTE_HALF, y0), at(xf, 0.4, 0.4), at(xf, -0.4, 0.4)], [-w.ds * 0.5, 1, -w.dd * 0.5], sf(side, out));
  face(c, [at(0.1, 0.4, y0), at(xf, 0.4, 0.4), at(xf, 0.4, 0.62), at(0.1, 0.4, y0 + 0.22)], side, sf(out, [0, 1, 0]));
  face(c, [at(xf, -0.4, 0.4), at(0.1, -0.4, y0), at(0.1, -0.4, y0 + 0.22), at(xf, -0.4, 0.62)], [-px, 0, -pd], sf(out, [0, 1, 0]));
  c.drawn.push({ kind: "chute", i: 0, first, count: c.b.vertices - first });
  for (const sg of [-1, 1]) pole(c, at(dep - 0.15, sg * 0.3, 0.02), at(dep - 0.17 - 0.02 * sg, sg * 0.29, y0 - 0.02), 0.06, 6, "planks_weathered", woodAlbedo(c, 4101 + sg), more);
}

/** Three or four drill steels leaning in a corner of a dead end, each thin and a little bent. */
function steels(c: Ctx, e: { c: number; r: number; ds: number; dd: number }, id: number): void {
  const s = cs(e.c);
  const d = cs(e.r);
  const px = -e.dd;
  const pd = e.ds;
  const n = 3 + floor(2 * h01(c, id, 110));
  for (let k = 0; k < n; k++) {
    const q = PASSAGE_HALF - 0.5 + 0.1 * k + 0.05 * h01(c, id + k, 111);
    const foot: Vec3 = [s + e.ds * (PASSAGE_HALF - 0.22) + px * q, 0.02, d + e.dd * (PASSAGE_HALF - 0.22) + pd * q];
    const top: Vec3 = [s + e.ds * (PASSAGE_HALF - 0.03) + px * (q + 0.02), 1.15 + 0.35 * h01(c, id + k, 112), d + e.dd * (PASSAGE_HALF - 0.03) + pd * (q + 0.02)];
    pole(c, foot, top, 0.014, 5, "metal_aged", DARK_IRON, { wear: 0.5, wearKind: "grime" });
  }
}

/** A few plain boxes at a dead end: wood, no mark of any kind, one on another and askew, standing against the end wall in its corners (their outer face within 0.45 m of the wall) and out of the walking line. */
function boxes(c: Ctx, e: { c: number; r: number; ds: number; dd: number }, id: number): void {
  const s = cs(e.c);
  const d = cs(e.r);
  const px = -e.dd;
  const pd = e.ds;
  const n = 2 + floor(2 * h01(c, id, 120));
  const hv = 0.13;
  const hu = 0.22;
  for (let k = 0; k < n; k++) {
    const turn = (h01(c, id + k, 121) - 0.5) * 0.4;
    const as = px * Math.cos(turn) + e.ds * Math.sin(turn);
    const ad = pd * Math.cos(turn) + e.dd * Math.sin(turn);
    // Across the wall, in a corner: the walking line down the passage's middle stays clear.
    const q = (k % 2 === 0 ? -(PASSAGE_HALF - 0.38) : PASSAGE_HALF - 0.4) + (h01(c, id + k, 122) - 0.5) * 0.1;
    // How far the box's corners reach out from the wall, and its centre's distance: its outer face is at most 0.42 m from the wall.
    const reach = hv * Math.cos(turn) + hu * abs(Math.sin(turn));
    const out = PASSAGE_HALF - reach - 0.02 - 0.05 * h01(c, id + k, 123);
    const y0 = k === 2 ? 0.27 : 0;
    obox(c, s + e.ds * out + px * q, d + e.dd * out + pd * q, as, ad, hu, hv, y0, y0 + 0.26, "planks_weathered", woodAlbedo(c, 4200 + id + k), { wear: 0.3, wearKind: "grime" });
  }
}

/** A raise in a chamber's roof (a dark shaft up from one lattice square of it, at the middle cell's near corner) and the rotten ladder leaning up into it. Returns the roof square (lattice indices) it took, or null. */
export function raiseSquare(c: Ctx): { i: number; j: number } | null {
  const ch = c.maze.chambers.find((q) => q.depth === max(...c.maze.chambers.map((z) => z.depth)));
  if (ch === undefined) return null;
  const cm = floor((ch.c0 + ch.c1) / 2);
  const rm = floor((ch.r0 + ch.r1) / 2);
  if (kindAt(c.maze, cm, rm) !== CHAMBER) return null;
  return { i: SQ * cm, j: SQ * rm };
}

/** The shaft's four walls and its dark cap over a roof square, and the ladder up into it. */
function raise(c: Ctx, sq: { i: number; j: number }, corner: (i: number, j: number) => Vec3): void {
  const k = [corner(sq.i, sq.j), corner(sq.i + 1, sq.j), corner(sq.i + 1, sq.j + 1), corner(sq.i, sq.j + 1)];
  const up = 2.6;
  const top = k.map((q): Vec3 => [q[0], q[1] + up, q[2]]);
  const centre: Vec3 = [(k[0] as Vec3)[0] / 2 + (k[2] as Vec3)[0] / 2, 0, (k[0] as Vec3)[2] / 2 + (k[2] as Vec3)[2] / 2];
  const dark = surf(c, c.rock, [0.1, 0.095, 0.085], [1, 0, 0], [0, 1, 0], { wear: 0.3, wearKind: "grime" });
  for (let e = 0; e < 4; e++) {
    const a = k[e] as Vec3;
    const b = k[(e + 1) % 4] as Vec3;
    const ta = top[e] as Vec3;
    const tb = top[(e + 1) % 4] as Vec3;
    const mid: Vec3 = [(a[0] + b[0]) / 2, 0, (a[2] + b[2]) / 2];
    face(c, [a, b, tb, ta], [centre[0] - mid[0], 0, centre[2] - mid[2]], dark);
  }
  face(c, top, [0, -1, 0], surf(c, c.rock, [0.04, 0.04, 0.04], [1, 0, 0], [0, 0, 1]));
  // The ladder: from the floor, a long way off to one side, up to the shaft's mouth.
  const roofY = max(...k.map((q) => q[1]));
  const cx = centre[0];
  const cz = centre[2];
  for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
    const fs = cx + a * 1.5;
    const fd = cz + b * 1.5;
    if (!isOpen(c.maze, floor(fs / MAZE_CELL), floor(fd / MAZE_CELL))) continue;
    const tipY = roofY + 0.7;
    const px = -b;
    const pd = a;
    const rail = (sg: number): { foot: Vec3; tip: Vec3 } => ({ foot: [fs + px * sg * 0.2, 0.03, fd + pd * sg * 0.2], tip: [cx - a * 0.1 + px * sg * 0.2, tipY, cz - b * 0.1 + pd * sg * 0.2] });
    const r0 = rail(-1);
    const r1 = rail(1);
    pole(c, r0.foot, r0.tip, 0.028, 5, "planks_weathered", woodAlbedo(c, 4300), { wear: 0.5, wearKind: "grime" });
    pole(c, r1.foot, r1.tip, 0.028, 5, "planks_weathered", woodAlbedo(c, 4301), { wear: 0.5, wearKind: "grime" });
    const rungs = floor(roofY / 0.33);
    for (let t = 1; t < rungs; t++) {
      if (h01(c, t, 130) < 0.22) continue;
      const f = t / rungs;
      const broken = h01(c, t, 131) < 0.2;
      const lerp = (p: Vec3, q: Vec3, w: number): Vec3 => [p[0] + (q[0] - p[0]) * w, p[1] + (q[1] - p[1]) * w, p[2] + (q[2] - p[2]) * w];
      const a0 = lerp(r0.foot, r0.tip, f);
      const a1 = lerp(r1.foot, r1.tip, f);
      pole(c, a0, broken ? lerp(a0, a1, 0.45) : a1, 0.016, 5, "planks_weathered", woodAlbedo(c, 4310 + t), { wear: 0.5, wearKind: "grime" });
    }
    return;
  }
}

/** Flat dark patches of water on the floor of cells the track does not run through. */
function puddles(c: Ctx): Pool[] {
  const pools: Pool[] = [];
  const m = c.maze;
  const track = new Uint8Array(m.cols * MAZE_ROWS);
  for (const i of m.haulage) track[i] = 1;
  let count = 0;
  for (let r = 0; r < MAZE_ROWS && count < 9; r++) {
    for (let col = 0; col < m.cols && count < 9; col++) {
      const i = r * m.cols + col;
      if (!isOpen(m, col, r) || track[i] === 1 || (col === MOUTH_COL && r < 2)) continue;
      if (m.descent && overWater(m.descent, cs(col),cs(r)))continue;
      if (h01(c, i, 140) > 0.09) continue;
      count++;
      const rad = 0.3 + 0.3 * h01(c, i, 141);
      const sc = cs(col) + (h01(c, i, 142) - 0.5) * 0.5 * PASSAGE_HALF;
      const dc = cs(r) + (h01(c, i, 143) - 0.5) * 0.5 * PASSAGE_HALF;
      const pts: Vec3[] = [];
      for (let k = 0; k < 8; k++) {
        const t = (Math.PI * 2 * k) / 8;
        const rr = rad * (0.75 + 0.35 * h01(c, i * 8 + k, 144));
        const ps = sc + Math.cos(t) * rr;
        const pd = dc + Math.sin(t) * rr * 0.85;
        pts.push([ps, c.floorAt(ps, pd) + 0.015, pd]);
      }
      face(c, pts, [0, 1, 0], surf(c, "asphalt_dark", [0.045, 0.05, 0.055], [1, 0, 0], [0, 0, 1]));
      c.footing?.puddle(sc, dc, rad);
      pools.push({ s: sc, d: dc, r: rad * 1.1 });
    }
  }
  return pools;
}

/** A few small stones on the floor of drifts and chambers, off the track. */
function litter(c: Ctx): void {
  const m = c.maze;
  const track = new Uint8Array(m.cols * MAZE_ROWS);
  for (const i of m.haulage) track[i] = 1;
  let count = 0;
  for (let r = 0; r < MAZE_ROWS && count < 14; r++) {
    for (let col = 0; col < m.cols && count < 14; col++) {
      const i = r * m.cols + col;
      if (!isOpen(m, col, r) || track[i] === 1) continue;
      if (m.descent && overWater(m.descent, cs(col),cs(r)))continue;
      if (h01(c, i, 150) > 0.1) continue;
      count++;
      for (let k = 0; k < 3; k++) {
        const size = 0.04 + 0.08 * h01(c, i * 3 + k, 151);
        stone(c, cs(col) + (h01(c, i * 3 + k, 152) - 0.5) * 1.5 * PASSAGE_HALF, size * 0.7, cs(r) + (h01(c, i * 3 + k, 153) - 0.5) * 1.5 * PASSAGE_HALF, size, size * 0.7, size * 0.9, i * 3 + k + 7000);
      }
    }
  }
}

/** Everything the mine holds beside its rock, and where its posts and puddles are. `corner` is a roof lattice point as laid (displaced), for the raise. */
export function dress(c: Ctx, raiseAt: { i: number; j: number } | null, corner: (i: number, j: number) => Vec3): Kept {
  mouth(c);
  const posts = sets(c);
  track(c);
  cable(c);
  // Independent task lights over the controls and the optional branches.
  if (c.maze.descent) {
    for (const q of [...c.maze.descent.landings,...c.maze.descent.spurs]){
      const x=q.s+(c.maze.descent.landings.includes(q)?q.dir*1.6:0);
      pole(c,[x,c.roofAt(x,q.d),q.d],[x,2.83,q.d],.021,6,"rust",DARK_IRON);
      lamp(c,x,2.83,q.d,5000+q.index);
    }
  }
  const m = c.maze;
  if(m.descent){
    // A sidelight grazing the formations gives scale to the vaults. Keep
    // these off the centreline and after every possible encounter lamp.
    const side=m.descent.spurs[0]!.dir;
    const hang=(s:number,d:number,y:number):void=>{
      const roof=c.roofAt(s,d);
      const top=Math.min(y,roof-.14);
      pole(c,[s,roof+.16,d],[s,top,d],.017,6,"rust",DARK_IRON);
      lamp(c,s,top,d,7000+c.lamps.length);
    };
    for(const {s,d,style} of m.descent.vaults){
      if(style==="curtain")hang(s+.5,d-side*3.3,3.65);
      if(style==="rift"){
        hang(s-1.9,d-2.76,2.73);
        hang(s+2.7,d+3.22,-.57);
      }
      if(style==="columns"){
        hang(s+1.3,d+side*2.85,4.16);
        hang(s-2.1,d-side*2.47,2.65);
      }
      if(style==="lake")hang(s+1.43,d+3.48,1.13);
      if(style==="teeth")hang(s-.62,d-side*2.2,2.92);
    }
    const lift = m.descent.landings[3]!;
    const hall=m.descent.finale;
    if(hall){
      for(const p of hall.lamps) hang(p.s,p.d,p.d===lift.d?4.7:3.36);
      hang(hall.gear.s,hall.gear.d,2.39);
      hang(hall.bell.s+.54,hall.bell.d,2.85);
      hang(hall.brake.s,hall.brake.d,2.82);
      hang(hall.vent.s,hall.vent.d,2.82);
    } else for (const side of [-1, 1]) {
      hang(lift.s - 6, lift.d + side * 4.3, 4.3);
      hang(lift.s - 18, lift.d + side * 4.7, 5.1);
    }
    // Stops between lamps have a pool only while occupied or telegraphed.
    for (const p of m.descent.posts) {
      if (!p.intermediate) hang(p.s, p.d, 7.55);
      else {
        const w = c.p(p.s, 7.55, p.d);
        c.lamps.push({ x: w[0], y: w[1], z: w[2], first: 0, count: 0, intermediate: true });
      }
    }
  }
  c.fittings.heaps.forEach((f, n) => heap(c, f, n));
  const ends = deadEnds(m);
  // Dead ends whose end wall is not a caved cell (a caved end has its heap).
  const chamberEnds = ends.filter((e) => kindAt(m, e.c + e.ds, e.r + e.dd) !== CAVED);
  let used = 0;
  for (let k = 0; k < chamberEnds.length && used < 3; k++) {
    const e = chamberEnds[k] as { c: number; r: number; ds: number; dd: number };
    const pick = h01(c, k, 160);
    if (pick < 0.4) steels(c, e, 6000 + k);
    else if (pick < 0.85) boxes(c, e, 6100 + k);
    else continue;
    used++;
  }
  if (c.fittings.chute !== null) chute(c, c.fittings.chute);
  if (raiseAt !== null) raise(c, raiseAt, corner);
  const pools = puddles(c);
  litter(c);
  relics(c);
  return { posts, pools };
}
