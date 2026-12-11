/**
 * An adit drawn (`sim/forest/mine.ts` is where it is and what is about it, `sim/forest/mineSteps.ts` what is walked and solid): one cell's mine at two levels of detail, a pure function of its plan, in the one standing layer,
 * in the tower's and the cabin's timber (weathered, silver-grey to dark brown, mossy), rust for the iron, and the palest gravel the town has for the waste rock. It follows how small prospects were built, 1890 to 1940, and stood
 * 60 to 100 years: a dark opening in a raw cut with no building or door-like frame; a **collar** of three round-pole sets standing proud of the hill (the posts batter in, the caps overhang, pole lagging over them and down the sides,
 * poles missing, one hanging, one post leaning further with its cap dropped); an earth-and-rock **mound** round and over the collar, tied into the hill (a horseshoe that starts at the first set); a long flat-topped tongue of
 * **waste rock** at the portal's level, its sides at the angle of repose, mossy and grown in toward the foot; **rails on ties** along its top to its lip, over it on a stub with a log stop and one rail end bent; a one-ton end-dump
 * **car**; a rust-orange **stain** from the portal down the slope; and, by hash, two pipes, a stack of pit props, a pile of rails and a drum. Never a word, letter, numeral, symbol, sign, explosive, bottle, remains or light.
 *
 * **The closure is a group of its own** (`mineGroups`): `boards` holds a rough barricade of poles and planks or a steel bat gate, set across the second set, and nothing else, so that a later stage that opens the mine may leave it
 * out or swap it; `body` is the rest, with the black backing (in the third set, just inside its posts) and the collar's dark inner faces. The stream (`mineSlices`) lays the two groups into the one standing mesh.
 *
 * The frame is the plan's `(s, f)` (`mine.ts`), `y` absolute. **What is drawn is solid, and the reverse** (`mineSteps.ts`): the top of the dump is the stands (the drawn top is at least as wide as they are), the first set's posts,
 * the closure, the collar's sides and the car on the rails are the bars. The far level is the same mine as boxes and sheets: near at most `MINE_NEAR_MOST` vertices, far at most `MINE_FAR_MOST`.
 */
import { sliceDue, type Slices } from "@csarkosh/engine/game/syncJobs";
import {
  BACKING_F, BATTER, CAP_DROP, CAP_OVER, CAP_R, CAR_LEN, CAR_TOP, CAR_WIDE, CLOSURE_F, DECLINE_HALF, DUMP_SLOPE, GAUGE, LAG_GAP_F, LAG_R, LAG_SIDE, LAG_TOP, LEAN_EXTRA, LIP_OVER, OPEN_H, RAY_MOST, OPEN_W, POST_R, RAIL_H, RAIL_W, SET_F, SKIRT_N, THING_DRUM, THING_PIPES, THING_PROPS,
  THING_RAILS, TIE_H, TIE_L, TIE_W, declineFloor, dumpHalf, type MineDecline, type MinePlan, type MineThing,
} from "../../sim/forest/mine.js";
import { MeshBuilder, hash01, type MeshArrays, type Rgb } from "../town/meshBuilder.js";
import { withMat } from "../town/materials.js";
import { flatNook } from "../town/skyShade.js";
import { frameCx, type Cx, type Look } from "./cabinGeometry.js";
import { TOP5 } from "./cabinRoomGeometry.js";

export type MineLod = 0 | 1;
export type { MeshArrays };

/** The most vertices a mine has near and far. */
export const MINE_NEAR_MOST = 7000;
export const MINE_FAR_MOST = 300;

/** The black backing's colour (and the collar's dark inner faces): flat, nearly black. */
export const BACKING_COL: Rgb = [0.004, 0.004, 0.005];
/** The collar's floor behind the closure, seen through the opened lower half: near black like the backing (at most 0.012, 0.012, 0.014). */
const FLOOR_COL: Rgb = [0.01, 0.01, 0.012];
/** The waste rock: the town's gravel layer, tinted paler and greyer than the hill's rock, a mossy green toward the skirt's foot. */
export const ROCK_COL: Rgb = [0.58, 0.56, 0.52];
export const ROCK_TINT: Rgb = [1.55, 1.5, 1.42];
const MOSS_COL: Rgb = [0.3, 0.38, 0.2];
const MOSS_TINT: Rgb = [0.9, 1.1, 0.7];
const SOIL: Rgb = [0.24, 0.18, 0.12];
const STONE: Rgb = [0.42, 0.41, 0.38];
/** Rust: the rails and ties' iron an orange-brown, the car, the gate and the drum a dark red-brown, the stain's overlay an orange. */
export const RAIL_RUST: Rgb = [0.075, 0.042, 0.025];
export const RAIL_TOP: Rgb = [0.13, 0.07, 0.035];
export const DARK_RUST: Rgb = [0.05, 0.03, 0.02];
export const STAIN_COL: Rgb = [0.3, 0.2, 0.1];
const FAR_ROCK: Rgb = [0.52, 0.5, 0.46];
const FAR_WOOD: Rgb = [0.3, 0.27, 0.23];
const FAR_EARTH: Rgb = [0.24, 0.18, 0.12];

type P3 = readonly [number, number, number];

/** The timber of every standing face lies lighter than a flat top in the sun (the same layer and tint route, times `LIFT`), so that a face in shade is not black. */
const LIFT = 1.3;

/** Weathered round timber, silver-grey to dark brown by `id`, mossy: the `planks_weathered` layer with its moss wear high. */
function timber(id: number, k = 1): Look {
  const v = (0.8 + 0.3 * hash01(id, 11)) * k * LIFT;
  const grey = hash01(id, 17) < 0.5;
  const tint: Rgb = grey ? [3.1 * v, 3.0 * v, 2.9 * v] : [2.7 * v, 2.3 * v, 1.9 * v];
  const colour: Rgb = grey ? [0.41 * v, 0.4 * v, 0.38 * v] : [0.36 * v, 0.29 * v, 0.22 * v];
  return { layer: "planks_weathered", tint, colour, wear: 0.3, kind: "grime", wear2: 0.55, kind2: "moss", turned: false, shift: 2 * hash01(id, 13) };
}
/**
 * Rust: the town's `metal_aged` layer, its tint twice the colour it is to be seen as (the layer's picture is about half bright; at five times, as the camp's steel, a dark red-brown was a salmon pink), and its wear dark
 * grime and not orange rust, so that the iron is a dark brown with darker patches.
 */
function rust(id: number, rgb: Rgb): Look {
  return { layer: "metal_aged", tint: [rgb[0] * 2, rgb[1] * 2, rgb[2] * 2], colour: rgb, wear: 0.45, kind: "grime", shift: 2 * hash01(id, 8) };
}
const rockLook = (id: number): Look => ({ layer: "gravel", tint: ROCK_TINT, colour: ROCK_COL, wear: 0.1, kind: "grime", shift: 2 * hash01(id, 9) });
const stoneLook = (id: number): Look => {
  const v = 0.85 + 0.3 * hash01(id, 41);
  return { layer: "stone", tint: [1.9 * v, 1.9 * v, 1.85 * v], colour: [STONE[0] * v, STONE[1] * v, STONE[2] * v], wear: 0.15, kind: "grime", wear2: 0.3, kind2: "moss", shift: 2 * hash01(id, 42) };
};

/** A box in the mine's frame: `s0..s1`, `f0..f1`, `y0..y1` (absolute), `faces` as `Cx.box`'s `[+s, -s, +f, -f, top, bottom]`. */
function bx(c: Cx, s0: number, s1: number, f0: number, f1: number, y0: number, y1: number, look: Look | Rgb, faces: readonly boolean[] = TOP5): void {
  c.box((s0 + s1) / 2, (f0 + f1) / 2, 1, 0, (s1 - s0) / 2, (f1 - f0) / 2, y0, y1, faces, look);
}

/** A box turned about the vertical by the unit direction `(as, af)` of its long axis. */
function turned(c: Cx, s: number, f: number, as: number, af: number, hu: number, hv: number, y0: number, y1: number, look: Look | Rgb, faces: readonly boolean[] = TOP5): void {
  c.box(s, f, as, af, hu, hv, y0, y1, faces, look);
}

const sub = (a: P3, b: P3): P3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: P3, b: P3): P3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: P3): P3 => {
  const l = Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/** A round pole of `n` sides and radius `r` from `a` to `b` (frame points `[s, f, y]`), its ends capped. */
function pole(c: Cx, a: P3, b: P3, r: number, n: number, look: Look | Rgb): void {
  const d = norm(sub(b, a));
  const ref: P3 = Math.abs(d[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1];
  const e1 = norm(cross(d, ref));
  const e2 = cross(d, e1);
  const at = (p: P3, k: number): P3 => {
    const t = (2 * Math.PI * k) / n;
    const cs = Math.cos(t) * r;
    const sn = Math.sin(t) * r;
    return [p[0] + e1[0] * cs + e2[0] * sn, p[1] + e1[1] * cs + e2[1] * sn, p[2] + e1[2] * cs + e2[2] * sn];
  };
  for (let k = 0; k < n; k++) {
    const t = (2 * Math.PI * (k + 0.5)) / n;
    const out: P3 = [e1[0] * Math.cos(t) + e2[0] * Math.sin(t), e1[1] * Math.cos(t) + e2[1] * Math.sin(t), e1[2] * Math.cos(t) + e2[2] * Math.sin(t)];
    c.face([at(a, k), at(a, k + 1), at(b, k + 1), at(b, k)], out, look);
  }
  c.face(Array.from({ length: n }, (_, k) => at(b, k)), d, look);
  c.face(Array.from({ length: n }, (_, k) => at(a, n - 1 - k)), [-d[0], -d[1], -d[2]], look);
}

/** A slanted plank or bar between two end centres `a` and `b` (the same `f`, across the opening): thickness `hf` in `f`, height `hh` each way; its front, back, top and bottom. */
function slab(c: Cx, a: P3, b: P3, hf: number, hh: number, look: Look | Rgb): void {
  const q = (p: P3, df: number, dy: number): P3 => [p[0], p[1] + df, p[2] + dy];
  c.face([q(a, hf, -hh), q(b, hf, -hh), q(b, hf, hh), q(a, hf, hh)], [0, 1, 0], look);
  c.face([q(a, -hf, -hh), q(a, -hf, hh), q(b, -hf, hh), q(b, -hf, -hh)], [0, -1, 0], look);
  c.face([q(a, -hf, hh), q(a, hf, hh), q(b, hf, hh), q(b, -hf, hh)], [0, 0, 1], look);
  c.face([q(a, -hf, -hh), q(b, -hf, -hh), q(b, hf, -hh), q(a, hf, -hh)], [0, 0, -1], look);
}

/** A wheel with its axis along `s`: centre `(s, f, y)`, radius `r`, width `w`, eight sides. */
function wheel(c: Cx, s: number, f: number, y: number, r: number, w: number, look: Look | Rgb): void {
  const pt = (k: number, ds: number): P3 => {
    const t = (2 * Math.PI * k) / 8;
    return [s + ds, f + Math.cos(t) * r, y + Math.sin(t) * r];
  };
  for (let k = 0; k < 8; k++) c.face([pt(k, -w / 2), pt(k + 1, -w / 2), pt(k + 1, w / 2), pt(k, w / 2)], [0, (pt(k, 0)[1] + pt(k + 1, 0)[1]) / 2 - f, (pt(k, 0)[2] + pt(k + 1, 0)[2]) / 2 - y], look);
  c.face(Array.from({ length: 8 }, (_, k) => pt(k, w / 2)), [1, 0, 0], look);
  c.face(Array.from({ length: 8 }, (_, k) => pt(7 - k, -w / 2)), [-1, 0, 0], look);
}

// ---------------------------------------------------------------------------------------------------------------- shared measures

/** The top of the lagging over the sill: the highest timber of the collar. */
export const capTop = (p: MinePlan): number => p.sill + OPEN_H + 0.1 + 2 * CAP_R + 2 * LAG_R;

/** The height of the skirt's foot at ring point `k`: on the side's line where the side meets the land, and on the land where the ground falls away steeper than the side and no ray meets it (the skirt is steeper there). */
export function footY(p: MinePlan, k: number): number {
  const d = Math.max(p.skirt.d[k] as number, 0.05);
  const g = p.skirt.g[k] as number;
  return d >= RAY_MOST - 1e-9 ? g + 0.02 : Math.max(p.sill - DUMP_SLOPE * d, g + 0.02);
}

/**
 * The height of the dump's surface at `(s, f)`: the top's level inside its outline, and beyond it the side falling at `DUMP_SLOPE` for each metre out (the nearer edge's distance), never under the land.
 */
export function dumpY(c: Cx, p: MinePlan, s: number, f: number): number {
  const over = Math.max(Math.abs(s) - dumpHalf(p.len, Math.min(Math.max(f, 0), p.len)), f - p.len, 0);
  const sideF = f < 0 ? -f : 0;
  const out = Math.sqrt(over * over + sideF * sideF);
  return Math.max(p.sill - DUMP_SLOPE * out, c.ground(s, f) + 0.02);
}

// ---------------------------------------------------------------------------------------------------------------- the collar

/** The three sets: two battered round posts and a round cap each, the first's lean and cap drop by variant. */
function sets(c: Cx, p: MinePlan): void {
  const floor = OPEN_W / 2 + POST_R;
  const top = p.sill + OPEN_H;
  SET_F.forEach((f, k) => {
    // Behind the closure of a mine with a decline the sets are the decline's own dark prisms on its descending floor.
    if (p.decline !== null && f < CLOSURE_F - 0.01) return;
    const leanExtra = (side: number): number => (k === 0 && p.lean === side ? LEAN_EXTRA : 0);
    for (const sg of [-1, 1]) {
      const sTop = floor - BATTER - leanExtra(sg);
      pole(c, [sg * floor, f, p.sill - 0.05], [sg * sTop, f, top], POST_R, 6, timber(p.hash + 10 * k + sg + 3));
    }
    const capS = floor - BATTER + POST_R + CAP_OVER;
    const drop = (side: number): number => (k === 0 && p.lean === side ? CAP_DROP : 0);
    pole(c, [-capS, f, top + 0.1 - drop(-1)], [capS, f, top + 0.1 - drop(1)], CAP_R, 8, timber(p.hash + 20 + k, 1.05));
  });
}

/**
 * The lagging: poles over the caps and down the outsides, the whole length of the collar. Poles are missing, and one hangs by an end, only from `LAG_GAP_F` out (the outer two sets): behind that the lagging is whole (and the mound is over it), so that nobody sees
 * into the decline from the side or above. A rear stretch is a pole of its own, from where the mound's shoulder hides it.
 */
function lagging(c: Cx, p: MinePlan): void {
  const y = p.sill + OPEN_H + 0.1 + CAP_R + LAG_R - 0.01;
  const out = SET_F[0] as number + 0.15;
  const rear = LAG_GAP_F - 2;
  for (let k = 0; k < LAG_TOP; k++) {
    const s = -0.9 + 0.225 * k;
    pole(c, [s, rear, y], [s, LAG_GAP_F, y], LAG_R, 5, timber(p.hash + 110 + k, 0.95));
    if ((p.lagMissing & (1 << k)) !== 0) continue;
    const drop = p.lagHang === k ? 0.4 : 0;
    pole(c, [s, LAG_GAP_F, y], [s, out, y - drop], LAG_R, 6, timber(p.hash + 100 + k, 0.95));
  }
  for (const sg of [-1, 1]) {
    const base = sg < 0 ? 0 : 1;
    for (let k = 0; k < LAG_SIDE; k++) {
      const h = 0.15 + 0.3 * k;
      const s = OPEN_W / 2 + 2 * POST_R - (BATTER * h) / OPEN_H + LAG_R;
      pole(c, [sg * s, rear, p.sill + h], [sg * s, LAG_GAP_F, p.sill + h], LAG_R, 5, timber(p.hash + 150 + 6 * base + k, 0.95));
      if ((p.lagMissing & (1 << (LAG_TOP + base * LAG_SIDE + k))) !== 0) continue;
      pole(c, [sg * s, LAG_GAP_F, p.sill + h], [sg * s, out, p.sill + h], LAG_R, 6, timber(p.hash + 140 + 6 * base + k, 0.95));
    }
  }
  if (p.crib !== 0) {
    for (let k = 0; k < 3; k++) pole(c, [p.crib * 1.3, out - 2.0, p.sill + 0.1 + 0.2 * k], [p.crib * 1.3, out - 0.3, p.sill + 0.1 + 0.2 * k], 0.1, 6, timber(p.hash + 170 + k, 0.9));
  }
}

/** The collar's inside: its floor and walls and roof dark, and the black backing in the last set (the opening's own posts hide its edges). Where a decline runs back from the closure, the collar in front of it is lined as the decline's first stretch is (`gateLining`). */
function inside(c: Cx, p: MinePlan): void {
  const f1 = (SET_F[0] as number) + 0.1;
  const y = p.sill;
  if (p.decline !== null) {
    gateLining(c, p, f1);
    return;
  }
  const f0 = BACKING_F;
  shutOut(c, () => {
    c.face([[-0.7, f0, y], [0.7, f0, y], [0.7, f1, y], [-0.7, f1, y]], [0, 0, 1], FLOOR_COL);
    c.face([[-0.7, f0, y], [0.7, f0, y], [0.7, f0, y + OPEN_H], [-0.7, f0, y + OPEN_H]], [0, 1, 0], BACKING_COL);
    for (const sg of [-1, 1]) c.face([[sg * 0.82, f0, y], [sg * 0.82, f1, y], [sg * (0.82 - BATTER), f1, y + OPEN_H], [sg * (0.82 - BATTER), f0, y + OPEN_H]], [-sg, 0, 0], BACKING_COL);
    c.face([[-0.6, f0, y + OPEN_H + 0.03], [-0.6, f1, y + OPEN_H + 0.03], [0.6, f1, y + OPEN_H + 0.03], [0.6, f0, y + OPEN_H + 0.03]], [0, 0, -1], BACKING_COL);
  });
}

/**
 * Runs `lay` with what it lays shut out from the sky and the sun (`flatNook(1)`, `skyShade.ts`: the share of the light a recess takes) and on the town's tar, whose layer is the darkest the
 * material table has: a flat colour is otherwise laid on the fallback material's (sidewalk) layer, which the sky lights pale, and the sheet behind a boarded mine's boards read as pale by day and bright under the torch.
 */
function shutOut(c: Cx, lay: () => void): void {
  withMat("tar", () => c.m.withShade(flatNook(1), lay));
}

// ---------------------------------------------------------------------------------------------------------------- the closure

/** The boards whose centres are under this height over the sill are the lower ones: they lie on the collar's floor (`closureOf`). */
export const LOWER_BOARD = 1.25;
/** The least thickness of a board lying on the collar's floor: its top stands over the track's rails (0.19 m), the ties' tops (0.13 m or less) and every other lying board's by at least 2 cm, since the track runs through the collar under them. */
const LYING_T = 0.22;
/** The tangents of the turns of the boards lying on the collar's floor, in order. */
const LYING_TAN: readonly number[] = [0.5, -0.6, 0.85, -0.7, 1.1, -1.3];

/** The closure, a group of its own: a rough barricade across the second set, or a steel bat gate. */
function closureOf(c: Cx, p: MinePlan): void {
  const f = CLOSURE_F + POST_R + 0.03;
  const half = (y: number): number => OPEN_W / 2 - (BATTER * y) / OPEN_H;
  if (p.closure === 1) {
    const iron = rust(p.hash + 300, DARK_RUST);
    for (let k = 0; k < 13; k++) {
      const y = 0.08 + 0.15 * k;
      const h = half(y) + 0.05;
      bx(c, -h, h, f - 0.0125, f + 0.0125, p.sill + y - 0.0125, p.sill + y + 0.0125, iron, [false, false, true, false, true, true]);
    }
    for (const sg of [-1, 1]) slab(c, [sg * (half(0) + 0.03), f + 0.02, p.sill], [sg * (half(OPEN_H) + 0.03), f + 0.02, p.sill + OPEN_H], 0.025, 0.03, iron);
    return;
  }
  // The lower boards are off: every board that stood under `LOWER_BOARD` m, and the one that had fallen, lies flat on the collar's floor in front of the closure, each skewed by its own hash and a little thicker than the one before (so that no two
  // tops are within the depth buffer's reach where they cross). The boards above are left where they stand, and the black backing behind the closure stays, so the opening is dark.
  const lying = p.boards.filter((b) => b.fallen || b.y < LOWER_BOARD).length;
  let at = 0;
  p.boards.forEach((b, k) => {
    const look = timber(p.hash + 200 + 7 * k, 0.95 + 0.2 * hash01(p.hash, 260 + k));
    if (b.fallen || b.y < LOWER_BOARD) {
      // Each lies at its own turn, 26 to 50 degrees off the opening's across (the ties run across it, up to 17 degrees off, and their faces must not be alike), no two within 9 degrees of one another or of a right angle apart,
      // a little shorter and thinner than the one after and in its own place along `f`.
      const tan = (LYING_TAN[at % LYING_TAN.length] as number) + (hash01(p.hash, 270 + k) - 0.5) * 0.04;
      const as = 1 / Math.sqrt(1 + tan * tan);
      const t = LYING_T + 0.03 * at;
      turned(c, 0, CLOSURE_F + 0.65 + (0.4 * (at + 0.5)) / lying, as, tan * as, 0.25 + 0.04 * at, Math.min(b.h / 2, 0.3), p.sill + 0.002, p.sill + 0.002 + t, look);
      at++;
      return;
    }
    const h = half(b.y) + 0.12;
    slab(c, [-h, f + 0.01 * (k & 1), p.sill + b.y - b.tilt / 2], [h, f + 0.01 * (k & 1), p.sill + b.y + b.tilt / 2], 0.03, b.h / 2, look);
  });
}

// ---------------------------------------------------------------------------------------------------------------- the dark behind the closure

/**
 * How far in the dark things stand: 5 cm behind the closure's furthest face (the boards and bars are within 3 cm of `CLOSURE_F + POST_R + 0.03`), so that none is in front of the bars.
 * The backing stands at `BACKING_F` and the land is never over the collar's floor from `f` = 0 out (`mine.test.ts`), so the dark stands this far in, 1.13 m, at every mine. (A shop's blurred open pane was tried here and reads the kept frame, where the opening came out pale grey; it is not used.)
 */
export const PANE_F = CLOSURE_F + POST_R + 0.03 - 0.03 - 0.05;
/** The top of the dark things, under the caps. */
export const PANE_TOP = OPEN_H - 0.05;
/** The painted sheet 3 cm in front of the backing: near black, a little less dark toward the floor (no picture). */
/**
 * How far behind the closure the dark sheet stands. The land itself is under the collar's floor here (`mine.test.ts`), but the DRAWN land is a coarser mesh: on a bank this steep its faces span from the low ground in front
 * to the high ground behind and so stand up to a metre over the true land near the back of the collar, where the hill's pale rock showed through the bars. The sheet stands well in front of that.
 */
export const SHEET_BEHIND = 0.38;
export const SHEET_F = PANE_F - SHEET_BEHIND;
const SHEET_BANDS: readonly (readonly [number, number, Rgb])[] = [[0, 0.5, [0.012, 0.012, 0.014]], [0.5, 1.1, [0.009, 0.009, 0.011]], [1.1, OPEN_H, [0.006, 0.006, 0.008]]];
/** What is hinted at behind the closure: cold, near black, a little over the walls' own. */
const HINT_TIMBER: Rgb = [0.01, 0.01, 0.012];
const HINT_RAIL: Rgb = [0.012, 0.012, 0.014];

/** What gives the dark its depth: the painted sheet, the rails run on to it, one more set of dark prisms, a slumped heap of rock on one side. In the standing layer, dark, low in contrast. */
function dark(c: Cx, p: MinePlan): void {
  shutOut(c, () => darkSheet(c, p));
}

function darkSheet(c: Cx, p: MinePlan): void {
  const y = p.sill;
  for (const [a, b, col] of SHEET_BANDS) c.face([[-0.7, SHEET_F, y + a], [0.7, SHEET_F, y + a], [0.7, SHEET_F, y + b], [-0.7, SHEET_F, y + b]], [0, 1, 0], col);
  // Liners: the lit timber of the sets' posts and caps behind the closure is hidden by black faces. A jamb on each side, following the posts' lean, and a ceiling under the caps.
  const jamb = 0.69;
  for (const sg of [-1, 1]) c.face([[sg * jamb, SHEET_F, y], [sg * jamb, PANE_F - 0.01, y], [sg * (jamb - BATTER), PANE_F - 0.01, y + PANE_TOP], [sg * (jamb - BATTER), SHEET_F, y + PANE_TOP]], [-sg, 0, 0], BACKING_COL);
  c.face([[-0.54, SHEET_F, y + PANE_TOP], [-0.54, PANE_F - 0.01, y + PANE_TOP], [0.54, PANE_F - 0.01, y + PANE_TOP], [0.54, SHEET_F, y + PANE_TOP]], [0, 0, -1], BACKING_COL);
  // Nothing else stands in the recess: a hinted set and a heap of rock were tried and read pale through the bars, so the dark is left plain.
}

// ---------------------------------------------------------------------------------------------------------------- the decline

/** How dark the decline is at its gate (a little under the collar's timber and the dump's rock: in shade), and the share of its run by which it is the game's near black (`BACKING_COL`) and stays so to the end wall. */
export const DECLINE_K_GATE = 0.2;
export const DECLINE_DARK_BY = 0.7;
/** The height the decline's walls and roof stand to over its floor (the collar's ceiling is 3 cm over the opening). */
const DECLINE_H = OPEN_H + 0.03;
/** How far in the gauge narrows toward the end (a share), and the ties' pitch in `f`. */
const NARROW = 0.25;
const DECLINE_TIE_PITCH = 0.55;

const mix = (a: Rgb, b: Rgb, k: number): Rgb => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];

/** How dark the decline is at `f` (0 pale, 1 `BACKING_COL`): `DECLINE_K_GATE` out to its start, falling in a straight line to 1 at `DECLINE_DARK_BY` of its run, and 1 from there on. */
export function declineDark(d: MineDecline, f: number): number {
  const t = Math.min(1, Math.max(0, (d.f0 - f) / d.run) / DECLINE_DARK_BY);
  return DECLINE_K_GATE + (1 - DECLINE_K_GATE) * t;
}

/**
 * A look lowered toward the game's near black by `k`: in this renderer the vertex colour and the layer's tint multiply, so a dark colour with a pale tint still renders pale; both are lowered together, and the wear (moss, grime, which carry colours of their own)
 * with them. At 1 it is `BACKING_COL` for both, with no wear.
 */
export function fadeLook(look: Look, k: number): Look {
  if (k >= 1 - 1e-9) return { layer: look.layer, tint: BACKING_COL, colour: BACKING_COL, turned: look.turned === true, ...(look.shift === undefined ? {} : { shift: look.shift }) };
  const w = (x: unknown): number | undefined => (typeof x === "number" ? x * (1 - k) : undefined);
  const wear = w(look.wear);
  const wear2 = w(look.wear2);
  return { ...look, colour: mix(look.colour, BACKING_COL, k), tint: mix(look.tint, BACKING_COL, k), ...(wear === undefined ? {} : { wear }), ...(wear2 === undefined ? {} : { wear2 }) };
}

/** The decline's cuts from its start to its end at about `step` m, with one exactly where it is dark (`DECLINE_DARK_BY` of the run), so that no stretch is part dark and part not. */
function cuts(d: MineDecline, step: number): number[] {
  const dark = d.run * DECLINE_DARK_BY;
  const n1 = Math.max(1, Math.ceil(dark / step));
  const n2 = Math.max(1, Math.ceil((d.run - dark) / step));
  const out: number[] = [];
  for (let i = 0; i < n1; i++) out.push(d.f0 - (dark * i) / n1);
  for (let i = 0; i <= n2; i++) out.push(d.f0 - dark - ((d.run - dark) * i) / n2);
  return out;
}

type Sec = { readonly s0: number; readonly s1: number; readonly y0: number; readonly y1: number };

/**
 * A prism between two sections of the decline, `a` at `fa` (nearer the gate) and `b` at `fb` (deeper): its heights follow the floor's slope, so a post stands on the floor and a rail lies on it. `faces` is `[+s, -s, top, bottom, the end toward the gate, the end away]`.
 */
function prism(c: Cx, fa: number, fb: number, a: Sec, b: Sec, look: Look | Rgb, faces: readonly boolean[]): void {
  if (faces[0] === true) c.face([[a.s1, fa, a.y0], [b.s1, fb, b.y0], [b.s1, fb, b.y1], [a.s1, fa, a.y1]], [1, 0, 0], look);
  if (faces[1] === true) c.face([[a.s0, fa, a.y0], [a.s0, fa, a.y1], [b.s0, fb, b.y1], [b.s0, fb, b.y0]], [-1, 0, 0], look);
  if (faces[2] === true) c.face([[a.s0, fa, a.y1], [a.s1, fa, a.y1], [b.s1, fb, b.y1], [b.s0, fb, b.y1]], [0, 0, 1], look);
  if (faces[3] === true) c.face([[a.s0, fa, a.y0], [b.s0, fb, b.y0], [b.s1, fb, b.y0], [a.s1, fa, a.y0]], [0, 0, -1], look);
  if (faces[4] === true) c.face([[a.s0, fa, a.y0], [a.s1, fa, a.y0], [a.s1, fa, a.y1], [a.s0, fa, a.y1]], [0, 1, 0], look);
  if (faces[5] === true) c.face([[b.s0, fb, b.y0], [b.s0, fb, b.y1], [b.s1, fb, b.y1], [b.s1, fb, b.y0]], [0, -1, 0], look);
}

/** The first stretch behind the closure (`PANE_F`) out to the first set, flat at the sill and lined as the decline's gate is: the floor in the dump's rock, timber on the walls and roof, a little in shade. */
function gateLining(c: Cx, p: MinePlan, f1: number): void {
  const y = p.sill;
  const W = DECLINE_HALF;
  const f0 = PANE_F;
  c.face([[-W, f0, y], [W, f0, y], [W, f1, y], [-W, f1, y]], [0, 0, 1], fadeLook(rockLook(p.hash + 3), DECLINE_K_GATE));
  for (const sg of [-1, 1]) c.face([[sg * W, f0, y], [sg * W, f1, y], [sg * W, f1, y + DECLINE_H], [sg * W, f0, y + DECLINE_H]], [-sg, 0, 0], fadeLook(timber(p.hash + 330 + sg, 0.9), DECLINE_K_GATE));
  c.face([[-W, f0, y + DECLINE_H], [-W, f1, y + DECLINE_H], [W, f1, y + DECLINE_H], [W, f0, y + DECLINE_H]], [0, 0, -1], fadeLook(timber(p.hash + 333, 0.85), DECLINE_K_GATE));
}

/**
 * The decline seen through the gate: from `PANE_F` (behind the closure's furthest face) the floor stays at the sill to `f0`, 0.4 m inside the closure, and then falls at `DECLINE_SLOPE` (1 in 2.2) to the end wall at `f1`, the walls and roof going down with it, each
 * further set lower than the one before (posts and caps as prisms on the floor), pole lagging on the roof and walls, the track's ties and two rails (converging as they go down), a pipe along one wall, a few fallen lagging poles and stones near the top. Every face is
 * the weathered timber or the dump's rock at the gate, falling in a straight line to `BACKING_COL` by `DECLINE_DARK_BY` of the run (`fadeLook`: colour and tint together); the end wall and the last stretch are that colour, so that the eye cannot find the end.
 * Everything stands at least 1 m over the true land (the plan found the run for that) and within `DECLINE_HALF` of the axis.
 */
function decline(c: Cx, p: MinePlan, d: MineDecline): void {
  const sill = p.sill;
  const W = DECLINE_HALF;
  const fl = (f: number): number => declineFloor(sill, d, f);
  const kAt = (f: number): number => declineDark(d, f);
  const tAt = (f: number): number => Math.min(1, Math.max(0, (d.f0 - f) / d.run));
  // The sections: the flat stretch to the descent's start, then equal segments to the end.
  const edges: number[] = [PANE_F, ...cuts(d, 0.3)];
  const rock = rockLook(p.hash + 3);
  const wallL = [timber(p.hash + 329, 0.9), timber(p.hash + 331, 0.9)];
  const roofL = timber(p.hash + 333, 0.85);
  for (let i = 0; i + 1 < edges.length; i++) {
    const fa = edges[i] as number;
    const fb = edges[i + 1] as number;
    const k = kAt(fb);
    const ya = fl(fa);
    const yb = fl(fb);
    c.face([[-W, fa, ya], [W, fa, ya], [W, fb, yb], [-W, fb, yb]], [0, 0, 1], fadeLook(rock, k));
    for (const sg of [-1, 1]) c.face([[sg * W, fa, ya], [sg * W, fb, yb], [sg * W, fb, yb + DECLINE_H], [sg * W, fa, ya + DECLINE_H]], [-sg, 0, 0], fadeLook(wallL[sg < 0 ? 0 : 1] as Look, k));
    c.face([[-W, fa, ya + DECLINE_H], [-W, fb, yb + DECLINE_H], [W, fb, yb + DECLINE_H], [W, fa, ya + DECLINE_H]], [0, 0, -1], fadeLook(roofL, k));
  }
  // The end wall: the game's near black.
  const yEnd = fl(d.f1);
  c.face([[-W, d.f1, yEnd], [W, d.f1, yEnd], [W, d.f1, yEnd + DECLINE_H], [-W, d.f1, yEnd + DECLINE_H]], [0, 1, 0], fadeLook(rock, 1));
  // The sets: two posts and a cap on the floor, each lower than the one before, at the collar's own places that fall in the decline.
  for (const f of SET_F) {
    if (f > d.f0 - 0.05 || f < d.f1 + 0.2) continue;
    const k = kAt(f - 0.14);
    const fa = f + 0.13;
    const fb = f - 0.13;
    const top = fl(f) + DECLINE_H - 0.26;
    for (const sg of [-1, 1]) {
      const sa = sg < 0 ? -W : W - 0.2;
      const look = fadeLook(timber(p.hash + 340 + sg + 7 * f, 1), k);
      prism(c, fa, fb, { s0: sa, s1: sa + 0.2, y0: fl(fa), y1: top }, { s0: sa, s1: sa + 0.2, y0: fl(fb), y1: top }, look, [sg < 0, sg > 0, false, false, true, false]);
    }
    prism(c, f + 0.14, f - 0.14, { s0: -W, s1: W, y0: top, y1: top + 0.3 }, { s0: -W, s1: W, y0: top, y1: top + 0.3 }, fadeLook(timber(p.hash + 350 + 7 * f, 1.05), k), [false, false, false, true, true, false]);
  }
  // Lagging poles along the walls and roof, and the pipe, rails and ties, in stretches of about half a metre, while there is light to see them by.
  const be = cuts(d, 0.5);
  const nb = be.length - 1;
  const iron = rust(p.hash + 411, RAIL_TOP);
  const pipe = rust(p.hash + 600, DARK_RUST);
  const lag = timber(p.hash + 360, 0.9);
  const pipeS = p.thingSide * 0.585;
  for (let i = 0; i < nb; i++) {
    const fa = be[i] as number;
    const fb = be[i + 1] as number;
    const k = kAt(fb);
    if (k >= 1 - 1e-9) continue;
    const L = fadeLook(lag, k);
    for (const sg of [-1, 1]) {
      for (const h of [0.45, 1.0, 1.55]) {
        prism(c, fa, fb, { s0: sg < 0 ? -W : W - 0.09, s1: sg < 0 ? -W + 0.09 : W, y0: fl(fa) + h - 0.045, y1: fl(fa) + h + 0.045 }, { s0: sg < 0 ? -W : W - 0.09, s1: sg < 0 ? -W + 0.09 : W, y0: fl(fb) + h - 0.045, y1: fl(fb) + h + 0.045 }, L, [sg < 0, sg > 0, true, true, false, false]);
      }
    }
    for (const sc of [-0.5, -0.17, 0.17, 0.5]) {
      prism(c, fa, fb, { s0: sc - 0.045, s1: sc + 0.045, y0: fl(fa) + DECLINE_H - 0.09, y1: fl(fa) + DECLINE_H }, { s0: sc - 0.045, s1: sc + 0.045, y0: fl(fb) + DECLINE_H - 0.09, y1: fl(fb) + DECLINE_H }, L, [true, true, false, true, false, false]);
    }
    // The pipe, a pole along one wall following the floor.
    pole(c, [pipeS, fa, fl(fa) + 0.72], [pipeS, fb, fl(fb) + 0.72], 0.05, 5, fadeLook(pipe, k));
    // The rails, converging as they go down.
    for (const sg of [-1, 1]) {
      const sec = (f: number): Sec => {
        const g = (GAUGE * (1 - NARROW * tAt(f))) / 2;
        const y0 = fl(f) + TIE_H - 0.02;
        return { s0: sg * g - RAIL_W / 2, s1: sg * g + RAIL_W / 2, y0, y1: y0 + RAIL_H };
      };
      prism(c, fa, fb, sec(fa), sec(fb), fadeLook(iron, k), [true, true, true, false, false, false]);
    }
  }
  // The ties, steps of rhythm down the slope.
  for (let f = d.f0 - 0.25, n = 0; f > d.f1 + 0.15; f -= DECLINE_TIE_PITCH, n++) {
    const k = kAt(f - TIE_W / 2);
    if (k >= 1 - 1e-9) break;
    const half = (TIE_L / 2) * (1 - 0.2 * tAt(f));
    const sec = (ff: number): Sec => ({ s0: -half, s1: half, y0: fl(ff), y1: fl(ff) + TIE_H - 0.02 });
    prism(c, f + TIE_W / 2, f - TIE_W / 2, sec(f + TIE_W / 2), sec(f - TIE_W / 2), fadeLook(timber(p.hash + 370 + n, 0.85), k), [true, true, true, false, true, false]);
  }
  // Fallen lagging poles lying across the ties by the wall on one side, and stones between the ties on the other, near the top (kept off the sets' posts, the rails and the ties, so that no two faces of one way lie within the depth buffer's reach).
  let cursor = d.f0 - 0.4;
  for (let i = 0; i < 3; i++) {
    const len = 0.7 + 0.4 * hash01(p.hash + 380, i);
    const f = cursor - len / 2;
    cursor -= len + 0.3;
    if (f - len / 2 < d.f1 + 0.3) continue;
    const s = p.thingSide * 0.43;
    const ds = (hash01(p.hash + 383, i) - 0.5) * 0.06;
    const r = 0.055;
    const lift = TIE_H - 0.02 + r + 0.035;
    pole(c, [s - ds / 2, f + len / 2, fl(f + len / 2) + lift], [s + ds / 2, f - len / 2, fl(f - len / 2) + lift], r, 5, fadeLook(timber(p.hash + 390 + i, 0.9), kAt(f - len / 2)));
  }
  let stones = 0;
  for (let n = 0; stones < 4; n++) {
    const f = d.f0 - 0.25 - DECLINE_TIE_PITCH * (n + 0.5);
    const r = 0.12 + 0.04 * hash01(p.hash + 400, n);
    if (f - r < d.f1 + 0.3) break;
    if (SET_F.some((q) => Math.abs(q - f) < 0.36)) continue;
    const s = -p.thingSide * (0.62 - r);
    const sec = (ff: number): Sec => ({ s0: s - r, s1: s + r, y0: fl(ff), y1: fl(ff) + 0.22 + 0.4 * r });
    prism(c, f + r, f - r, sec(f + r), sec(f - r), fadeLook(stoneLook(p.hash + 410 + n), kAt(f - r)), [true, true, true, false, true, false]);
    stones++;
  }
}

// ---------------------------------------------------------------------------------------------------------------- the dump

/** The dump's top (the collar's floor is its own dark quad; beside it the top runs back under the mound) and the skirt: a grid from the top's edge to where each side meets the land, mossy toward the foot. */
function dump(c: Cx, p: MinePlan): void {
  const y = p.sill;
  const len = p.len;
  const f0 = 0.05;
  const f1 = (SET_F[0] as number) + 0.1;
  const look = rockLook(p.hash);
  c.face([[-dumpHalf(len, f1), f1, y], [dumpHalf(len, f1), f1, y], [dumpHalf(len, len), len, y], [-dumpHalf(len, len), len, y]], [0, 0, 1], look);
  for (const sg of [-1, 1]) c.face([[sg * 0.7, f0, y], [sg * dumpHalf(len, f0), f0, y], [sg * dumpHalf(len, f1), f1, y], [sg * 0.7, f1, y]], [0, 0, 1], look);
  const sk = p.skirt;
  const rows: P3[][] = [[], [], []];
  for (let k = 0; k < SKIRT_N; k++) {
    const d = Math.max(sk.d[k] as number, 0.05);
    const s = sk.s[k] as number;
    const f = sk.f[k] as number;
    const ns = sk.ns[k] as number;
    const nf = sk.nf[k] as number;
    const yFoot = footY(p, k);
    rows[0]?.push(c.w(s, f, y));
    rows[1]?.push(c.w(s + ns * d * 0.5, f + nf * d * 0.5, (y + yFoot) / 2));
    rows[2]?.push(c.w(s + ns * d, f + nf * d, yFoot));
  }
  const mid = c.w(0, len / 2, y - 12);
  const moss = (i: number): number => (i === 0 ? 0 : i === 1 ? 0.3 : 0.7);
  c.m.grid(rows, mid, {
    colour: (i, j) => {
      const m = moss(i) * (0.8 + 0.4 * hash01(p.hash + 600, j));
      return [ROCK_COL[0] * (1 - m) + MOSS_COL[0] * m, ROCK_COL[1] * (1 - m) + MOSS_COL[1] * m, ROCK_COL[2] * (1 - m) + MOSS_COL[2] * m];
    },
    layer: "gravel",
    tint: (i) => {
      const m = moss(i);
      return [ROCK_TINT[0] * (1 - m) + MOSS_TINT[0] * m, ROCK_TINT[1] * (1 - m) + MOSS_TINT[1] * m, ROCK_TINT[2] * (1 - m) + MOSS_TINT[2] * m];
    },
    uv: (i, j) => [(rows[i] as P3[])[j]?.[0] ?? 0, (rows[i] as P3[])[j]?.[2] ?? 0],
    wear: (i) => [0.1 + 0.25 * moss(i), "moss"],
  });
  // Angular stones on the slopes, half sunk, 14 of them; and a few spilled on the top beside the track.
  for (let k = 0; k < 14; k++) {
    const j = 1 + Math.floor(hash01(p.hash + 700, k) * (SKIRT_N - 2));
    const d = sk.d[j] as number;
    if (d < 0.8) continue;
    const t = 0.3 + 0.5 * hash01(p.hash + 710, k);
    const s = (sk.s[j] as number) + (sk.ns[j] as number) * d * t;
    const f = (sk.f[j] as number) + (sk.nf[j] as number) * d * t;
    const yy = y + (footY(p, j) - y) * t;
    const a = hash01(p.hash + 720, k) * 3.14159;
    const r = 0.15 + 0.2 * hash01(p.hash + 730, k);
    turned(c, s, f, Math.cos(a), Math.sin(a), r, r * 0.7, yy - 0.12, yy + 0.08 + r * 0.5, stoneLook(p.hash + k));
  }
  const spilled: [number, number][] = [];
  for (let k = 0; k < 5; k++) {
    const sg = hash01(p.hash + 740, k) < 0.5 ? -1 : 1;
    const s = sg * (0.75 + 0.8 * hash01(p.hash + 750, k));
    const f = (SET_F[0] as number) + 0.5 + (len - (SET_F[0] as number) - 1.2) * hash01(p.hash + 760, k);
    // None where a thing lies, nor on another.
    if (p.things.some((t) => Math.abs(s - t.s) < t.hs + 0.4 && Math.abs(f - t.f) < t.hf + 0.4)) continue;
    if (spilled.some((q) => Math.abs(s - q[0]) < 0.6 && Math.abs(f - q[1]) < 0.6)) continue;
    spilled.push([s, f]);
    const a = hash01(p.hash + 770, k) * 3.14159;
    const r = 0.08 + 0.1 * hash01(p.hash + 780, k);
    turned(c, s, f, Math.cos(a), Math.sin(a), r, r * 0.7, y - 0.02, y + 0.05 + r * 0.6, stoneLook(p.hash + 90 + k));
  }
}

/** The grid of the mound: 5 rows (back to front) by 7 columns (`-s` to `+s`), a horseshoe that starts at the first set, wraps both sides and the top and runs back into the hill; its places in the frame and heights in the world. */
export function moundGrid(c: Cx, p: MinePlan): { s: number[]; f: number[][]; y: number[][] } {
  const cols = [-3.4, -1.9, -0.95, 0, 0.95, 1.9, 3.4];
  const first = SET_F[0] as number;
  const grow = first - 2.2;
  const front = [0.3 + 0.13 * grow, 1.2 + 0.5 * grow, first + 0.1, first + 0.1, first + 0.1, 1.2 + 0.5 * grow, 0.3 + 0.13 * grow];
  const top = capTop(p);
  const f: number[][] = [];
  const y: number[][] = [];
  for (let i = 0; i < 5; i++) {
    f.push(cols.map((_, j) => -3 + ((front[j] as number) + 3) * (i / 4)));
    y.push(cols.map((s, j) => {
      const ff = (f[i] as number[])[j] as number;
      const g = c.ground(s, ff) + 0.05;
      const ring = i === 0 || j === 0 || j === 6 || (i === 4 && (j <= 1 || j >= 5));
      if (ring) return g;
      if (i === 4) return top - 0.25;
      if (j >= 2 && j <= 4) return Math.max(g, top + 0.35);
      return Math.max(g, p.sill + 1.2);
    }));
  }
  return { s: cols, f, y };
}

/** The raw cut's earth and rock over and round the collar, with a few half-buried stones. */
function mound(c: Cx, p: MinePlan): void {
  const { s, f, y } = moundGrid(c, p);
  const rows = f.map((row, i) => row.map((ff, j): P3 => c.w(s[j] as number, ff, (y[i] as number[])[j] as number)));
  c.m.grid(rows, c.w(0, -1.5, p.sill - 6), {
    colour: (i, j) => {
      const v = 0.85 + 0.3 * hash01(p.hash + 900, i * 7 + j);
      return [SOIL[0] * v, SOIL[1] * v, SOIL[2] * v];
    },
    layer: "mud",
    tint: [0.95, 0.85, 0.72],
    uv: (i, j) => [(rows[i] as P3[])[j]?.[0] ?? 0, (rows[i] as P3[])[j]?.[2] ?? 0],
    wear: () => [0.15, "leaf"],
  });
  const off = Math.floor(hash01(p.hash + 950, 1) * 15);
  for (let k = 0; k < 6; k++) {
    // Six of the fifteen interior vertices, no two the same (7 is prime to 15).
    const idx = (k * 7 + off) % 15;
    const i = 1 + Math.floor(idx / 5);
    const j = 1 + (idx % 5);
    const ys = (y[i] as number[])[j] as number;
    const a = hash01(p.hash + 960, k) * 3.14159;
    const r = 0.2 + 0.15 * hash01(p.hash + 970, k);
    turned(c, s[j] as number, (f[i] as number[])[j] as number, Math.cos(a), Math.sin(a), r, r * 0.75, ys - 0.1, ys + 0.1 + 0.1 * hash01(p.hash + 980, k), stoneLook(p.hash + 50 + k));
  }
}

// ---------------------------------------------------------------------------------------------------------------- the track, the car and the stain

/** The ties and the rails along the dump's top from the collar to the lip, over the lip on a stub with a log stop, a rail end bent down; a spur by variant. */
function track(c: Cx, p: MinePlan): void {
  const y = p.sill;
  const len = p.len;
  const tie = (s: number, f: number, as: number, af: number, sunk: number, id: number, lift = 0): void => turned(c, s, f, as, af, TIE_L / 2, TIE_W / 2, y - 0.02 - sunk + lift, y + TIE_H - 0.02 - sunk + lift, timber(id, 0.85), TOP5);
  const dl = p.decline;
  p.ties.forEach((t, k) => {
    const a = t.skew / (TIE_L / 2);
    // Behind the decline's start the ties are the decline's own; with no decline, behind the closure the lit timber would show (black there), and behind the dark sheet nothing is seen.
    if (dl !== null) {
      if (t.f < dl.f0 - 0.05) return;
      tie(0, t.f, Math.cos(a), Math.sin(a), t.sunk, p.hash + 400 + k);
    } else if (t.f < SHEET_F - 0.35) return;
    else if (t.f < PANE_F) shutOut(c, () => turned(c, 0, t.f, Math.cos(a), Math.sin(a), TIE_L / 2, TIE_W / 2, y - 0.02 - t.sunk, y + TIE_H - 0.02 - t.sunk, HINT_TIMBER, TOP5));
    else tie(0, t.f, Math.cos(a), Math.sin(a), t.sunk, p.hash + 400 + k);
  });
  const iron = rust(p.hash + 410, RAIL_RUST);
  const ironTop = rust(p.hash + 411, RAIL_TOP);
  const top = y + TIE_H - 0.02;
  for (const sg of [-1, 1]) {
    const end = sg < 0 ? len + 0.3 : len + LIP_OVER;
    const s0 = sg * GAUGE / 2 - RAIL_W / 2;
    const s1 = sg * GAUGE / 2 + RAIL_W / 2;
    const from = dl === null ? PANE_F : dl.f0;
    if (dl === null) shutOut(c, () => bx(c, s0, s1, SHEET_F - 0.3, PANE_F, top, top + RAIL_H, HINT_RAIL, [true, true, true, true, true, false]));
    c.box((s0 + s1) / 2, (from + end) / 2, 1, 0, (s1 - s0) / 2, (end - from) / 2, top, top + RAIL_H, [true, true, true, true, true, false], ironTop, iron);
  }
  // The left rail's end, bent down over the lip.
  slab(c, [-GAUGE / 2, len + 0.3, top + RAIL_H / 2], [-GAUGE / 2, len + 0.6, top - 0.2], 0.02, RAIL_H / 2, iron);
  // The stub: two timbers out over the lip and a log stop block across them.
  for (const sg of [-1, 1]) bx(c, sg * GAUGE / 2 - 0.07, sg * GAUGE / 2 + 0.07, len - 0.6, len + LIP_OVER + 0.1, y - 0.03, top, timber(p.hash + 420 + sg, 0.85), [true, true, true, true, false, true]);
  pole(c, [-0.45, len + LIP_OVER + 0.02, top + 0.11], [0.45, len + LIP_OVER + 0.02, top + 0.11], 0.11, 8, timber(p.hash + 425, 0.9));
  if (p.spur !== 0) {
    const sg = p.spur;
    const f0 = p.spurF;
    const ds = sg * 1.9;
    const df = 2.2;
    const l = Math.sqrt(ds * ds + df * df);
    const as = ds / l;
    const af = df / l;
    for (const side of [-1, 1]) {
      const ox = -af * side * (GAUGE / 2);
      const oz = as * side * (GAUGE / 2);
      turned(c, ds / 2 + ox, f0 + df / 2 + oz, as, af, l / 2, RAIL_W / 2, top + 0.035, top + 0.035 + RAIL_H, iron, [true, true, true, true, true, false]);
    }
    for (let k = 0; k < 4; k++) {
      const t = (k + 0.5) / 4;
      tie(ds * t, f0 + df * t, af, -as, 0, p.hash + 440 + k, 0.035);
    }
  }
}

/** A tapered open steel bin, for the car, in its own `(a, b, h)` frame (across, along, up) mapped into the mine's. */
function carBin(c: Cx, to: (a: number, b: number, h: number) => P3, dir: (a: number, b: number, h: number) => P3, look: Look, inner: Look): void {
  const wb = CAR_WIDE / 2 - 0.07;
  const lb = CAR_LEN / 2 - 0.1;
  const wt = CAR_WIDE / 2;
  const lt = CAR_LEN / 2;
  const yb = 0.2;
  const yt = CAR_TOP;
  const pb = (a: number, b: number): P3 => to(a * wb, b * lb, yb);
  const pt = (a: number, b: number, k = 0): P3 => to(a * (wt - k), b * (lt - k), yt);
  const quad = (p0: P3, p1: P3, p2: P3, p3: P3, h: P3, l: Look): void => c.face([p0, p1, p2, p3], h, l);
  quad(pb(1, -1), pb(1, 1), pt(1, 1), pt(1, -1), dir(1, 0, 0), look);
  quad(pb(-1, 1), pb(-1, -1), pt(-1, -1), pt(-1, 1), dir(-1, 0, 0), look);
  quad(pb(1, 1), pb(-1, 1), pt(-1, 1), pt(1, 1), dir(0, 1, 0), look);
  quad(pb(-1, -1), pb(1, -1), pt(1, -1), pt(-1, -1), dir(0, -1, 0), look);
  quad(pb(-1, -1), pb(-1, 1), pb(1, 1), pb(1, -1), dir(0, 0, -1), look);
  const k = 0.03;
  quad(pt(1, -1), pt(1, 1), pt(1, 1, k), pt(1, -1, k), dir(0, 0, 1), look);
  quad(pt(-1, 1), pt(-1, -1), pt(-1, -1, k), pt(-1, 1, k), dir(0, 0, 1), look);
  quad(pt(1, 1), pt(-1, 1), pt(-1, 1, k), pt(1, 1, k), dir(0, 0, 1), look);
  quad(pt(-1, -1), pt(1, -1), pt(1, -1, k), pt(-1, -1, k), dir(0, 0, 1), look);
  // The inside, 3 cm in, facing in, and a floor.
  quad(pt(1, -1, k), pt(1, 1, k), pb(1, 1), pb(1, -1), dir(-1, 0, 0), inner);
  quad(pt(-1, 1, k), pt(-1, -1, k), pb(-1, -1), pb(-1, 1), dir(1, 0, 0), inner);
  quad(pt(-1, 1, k), pb(-1, 1), pb(1, 1), pt(1, 1, k), dir(0, -1, 0), inner);
  quad(pt(1, -1, k), pb(1, -1), pb(-1, -1), pt(-1, -1, k), dir(0, 1, 0), inner);
}

/** The end-dump car: on the rails near the lip, or on its side on the dump's slope. */
function car(c: Cx, p: MinePlan): void {
  const k = p.car;
  const body = rust(p.hash + 500, DARK_RUST);
  const inner: Look = { ...body, tint: [0.04, 0.02, 0.014], colour: [0.02, 0.012, 0.008] };
  if (k.mode === 1) {
    const base = p.sill + TIE_H - 0.02 + RAIL_H;
    carBin(c, (a, b, h) => [a, k.f + b, base + h], (a, b, h) => [a, b, h], body, inner);
    for (const sg of [-1, 1]) for (const df of [-0.35, 0.35]) wheel(c, sg * GAUGE / 2, k.f + df, base + 0.15, 0.15, 0.05, rust(p.hash + 510, RAIL_RUST));
    return;
  }
  // On its side, its open side toward the way it rolled (the dump's side it lies on).
  const sg = k.s < 0 ? -1 : 1;
  const low = Math.min(dumpY(c, p, k.s - 0.4, k.f - 0.5), dumpY(c, p, k.s + 0.4, k.f - 0.5), dumpY(c, p, k.s - 0.4, k.f + 0.5), dumpY(c, p, k.s + 0.4, k.f + 0.5)) - 0.04;
  carBin(c, (a, b, h) => [k.s + sg * (h - 0.45), k.f + b, low + a + CAR_WIDE / 2], (a, b, h) => [sg * h, b, a], body, inner);
}

/** The rust-orange stain: a thin strip from the sill down one side of the track to the lip, a few centimetres wide in places and up to half a metre in others, fanning down the slope; laid as paint over the rock. */
function stain(c: Cx, p: MinePlan): void {
  const sg = p.stainSide;
  const rows: { s: number; f: number; w: number }[] = [];
  let f = CLOSURE_F + 0.2;
  let k = 0;
  while (f < p.len - 0.2) {
    rows.push({ s: sg * (0.62 + 0.12 * Math.sin(k * 1.7 + p.hash)), f, w: 0.02 + 0.22 * hash01(p.hash + 1000, k) * hash01(p.hash + 1010, k) * 2 });
    f += 0.9;
    k++;
  }
  for (let i = 0; i < 4; i++) rows.push({ s: sg * (0.6 + 0.2 * i) + 0.08 * Math.sin(p.hash + i * 2.3), f: p.len - 0.2 + 1.2 * i, w: 0.2 + 0.25 * i });
  const lift = 0.015;
  for (let i = 0; i + 1 < rows.length; i++) {
    const a = rows[i] as { s: number; f: number; w: number };
    const b = rows[i + 1] as { s: number; f: number; w: number };
    const q = (r: { s: number; f: number; w: number }, side: number): P3 => [r.s + side * r.w / 2, r.f, dumpY(c, p, r.s + side * r.w / 2, r.f) + lift];
    c.face([q(a, -1), q(a, 1), q(b, 1), q(b, -1)], [0, 0, 1], STAIN_COL, { paint: 1 });
  }
}

/** The things by hash: two pipes out of the collar along one side, a stack of pit props, a pile of rails, a drum on its side. */
function things(c: Cx, p: MinePlan): void {
  const y = p.sill;
  for (const t of p.things as readonly MineThing[]) {
    if (t.kind === THING_PIPES) {
      const iron = rust(p.hash + 600, DARK_RUST);
      const a = t.f - t.hf;
      pole(c, [t.s, a, y + 0.06], [t.s, t.f + t.hf, y + 0.06], 0.06, 6, iron);
      if (t.hf * 2 > 2.4) pole(c, [t.s + p.thingSide * 0.17, a + 0.3, y + 0.06], [t.s + p.thingSide * 0.17, t.f + t.hf - 1.6, y + 0.06], 0.06, 6, iron);
    } else if (t.kind === THING_PROPS) {
      const rows: readonly (readonly number[])[] = [[-0.2, 0, 0.2], [-0.1, 0.1], [0]];
      rows.forEach((row, k) => row.forEach((s, q) => pole(c, [t.s + s, t.f - t.hf + 0.04 * q, y + 0.1 + k * 0.18], [t.s + s, t.f + t.hf - 0.05 * q, y + 0.1 + k * 0.18], 0.1, 6, timber(p.hash + 650 + k * 5 + q, 0.9))));
    } else if (t.kind === THING_RAILS) {
      const iron = rust(p.hash + 700, RAIL_RUST);
      for (const [s, k] of [[-0.1, 0], [0, 0], [0.1, 0], [-0.05, 1], [0.05, 1]] as const) bx(c, t.s + s - 0.03, t.s + s + 0.03, t.f - t.hf + 0.1 * (s + 0.1), t.f + t.hf, y + k * 0.06, y + (k + 1) * 0.06, iron, [true, true, true, true, true, false]);
    } else if (t.kind === THING_DRUM) wheel(c, t.s, t.f, y + 0.28, 0.28, 0.8, rust(p.hash + 800, DARK_RUST));
  }
}

// ---------------------------------------------------------------------------------------------------------------- the far form

function far(c: Cx, p: MinePlan): void {
  const y = p.sill;
  const len = p.len;
  // The tongue: its top and its skirt, one pale sheet from the edge to the foot all round.
  c.face([[-dumpHalf(len, 0.05), 0.05, y], [dumpHalf(len, 0.05), 0.05, y], [dumpHalf(len, len), len, y], [-dumpHalf(len, len), len, y]], [0, 0, 1], FAR_ROCK);
  const sk = p.skirt;
  for (let k = 0; k + 1 < SKIRT_N; k++) {
    const pts = [k, k + 1].map((j): readonly [number, number, number, number, number] => {
      const d = Math.max(sk.d[j] as number, 0.05);
      return [sk.s[j] as number, sk.f[j] as number, (sk.ns[j] as number) * d, (sk.nf[j] as number) * d, footY(p, j)];
    });
    const [a, b] = pts as [readonly [number, number, number, number, number], readonly [number, number, number, number, number]];
    c.face([[a[0], a[1], y], [a[0] + a[2], a[1] + a[3], a[4]], [b[0] + b[2], b[1] + b[3], b[4]], [b[0], b[1], y]], [(a[2] + b[2]) / 2, (a[3] + b[3]) / 2, 1], FAR_ROCK);
  }
  // The collar: the dark opening between two posts and a cap, the mound over it.
  const floor = OPEN_W / 2 + POST_R;
  const f0 = SET_F[0] as number;
  c.face([[-0.7, f0 + 0.2, y], [0.7, f0 + 0.2, y], [0.7, f0 + 0.2, y + OPEN_H], [-0.7, f0 + 0.2, y + OPEN_H]], [0, 1, 0], BACKING_COL);
  for (const sg of [-1, 1]) bx(c, sg * (floor - POST_R), sg * (floor + POST_R), -POST_R, f0 + POST_R, y, y + OPEN_H, FAR_WOOD, [sg > 0, sg < 0, true, false, true, false]);
  bx(c, -1.05, 1.05, -CAP_R, f0 + CAP_R, y + OPEN_H, y + OPEN_H + 0.3, FAR_WOOD, [false, false, true, false, true, false]);
  const g = moundGrid(c, p);
  for (const [i0, i1] of [[0, 2], [2, 4]] as const) {
    for (let j = 0; j < 6; j++) {
      const q = (i: number, k: number): P3 => [g.s[k] as number, (g.f[i] as number[])[k] as number, (g.y[i] as number[])[k] as number];
      c.face([q(i0, j), q(i0, j + 1), q(i1, j + 1), q(i1, j)], [0, 0, 1], FAR_EARTH, { both: true });
    }
  }
  // The car as a box.
  const k = p.car;
  if (k.mode === 1) bx(c, -CAR_WIDE / 2, CAR_WIDE / 2, k.f - CAR_LEN / 2, k.f + CAR_LEN / 2, y + 0.2, y + CAR_TOP + 0.2, FAR_WOOD, TOP5);
}

// ---------------------------------------------------------------------------------------------------------------- entry points

/** Concatenates two meshes' arrays into one (the second's indices moved past the first's vertices). */
export function joinArrays(a: MeshArrays | null, b: MeshArrays | null): MeshArrays | null {
  if (a === null) return b;
  if (b === null) return a;
  const nv = a.positions.length / 3;
  const indices = new Uint32Array(a.indices.length + b.indices.length);
  indices.set(a.indices);
  for (let i = 0; i < b.indices.length; i++) indices[a.indices.length + i] = (b.indices[i] as number) + nv;
  const cat = (x: Float32Array, y: Float32Array): Float32Array => {
    const out = new Float32Array(x.length + y.length);
    out.set(x);
    out.set(y, x.length);
    return out;
  };
  return { positions: cat(a.positions, b.positions), normals: cat(a.normals, b.normals), colors: cat(a.colors, b.colors), uvs: cat(a.uvs, b.uvs), surface: cat(a.surface, b.surface), indices };
}

export type MineGroups = { readonly body: MeshArrays | null; readonly boards: MeshArrays | null };

/** One mine's two groups at a level of detail, in slices: the body (everything but the closure) and the closure (called `boards`: the barricade's planks or the gate's bars), each its own mesh arrays (the far level has none: the opening is dark). */
export function* mineGroupSlices(plan: MinePlan, lod: MineLod): Slices<MineGroups> {
  const m = new MeshBuilder();
  const c = frameCx(m, plan);
  if (lod === 1) {
    far(c, plan);
    return { body: m.vertices > 0 ? m.take() : null, boards: null };
  }
  sets(c, plan);
  lagging(c, plan);
  inside(c, plan);
  mound(c, plan);
  if (sliceDue()) yield;
  dump(c, plan);
  if (sliceDue()) yield;
  track(c, plan);
  car(c, plan);
  things(c, plan);
  stain(c, plan);
  if (plan.decline === null) dark(c, plan);
  else decline(c, plan, plan.decline);
  const body = m.vertices > 0 ? m.take() : null;
  const mb = new MeshBuilder();
  closureOf(frameCx(mb, plan), plan);
  return { body, boards: mb.vertices > 0 ? mb.take() : null };
}

/** The two groups, built at once. */
export function mineGroups(plan: MinePlan, lod: MineLod): MineGroups {
  const it = mineGroupSlices(plan, lod);
  for (;;) {
    const r = it.next();
    if (r.done === true) return r.value;
  }
}

/** One mine's arrays at a level of detail, in slices, the groups laid into the standing layer. */
export function* mineSlices(plan: MinePlan, lod: MineLod): Slices<{ solid: MeshArrays | null; flat: MeshArrays | null }> {
  const g = yield* mineGroupSlices(plan, lod);
  return { solid: joinArrays(g.body, g.boards), flat: null };
}

/** One mine's arrays, built at once. */
export function mineArrays(plan: MinePlan, lod: MineLod): { solid: MeshArrays | null; flat: MeshArrays | null } {
  const it = mineSlices(plan, lod);
  for (;;) {
    const r = it.next();
    if (r.done === true) return r.value;
  }
}

/** The decline alone (null where the mine has none), for tests. */
export function declineArrays(plan: MinePlan): MeshArrays | null {
  if (plan.decline === null) return null;
  const m = new MeshBuilder();
  decline(frameCx(m, plan), plan, plan.decline);
  return m.vertices > 0 ? m.take() : null;
}

/** The vertex count of an arrays value, for tests. */
export const vertexCount = (m: MeshArrays | null): number => (m === null ? 0 : m.positions.length / 3);
