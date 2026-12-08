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
  BACKING_F, BATTER, CAP_DROP, CAP_OVER, CAP_R, CAR_LEN, CAR_TOP, CAR_WIDE, CLOSURE_F, DUMP_SLOPE, GAUGE, LAG_R, LAG_SIDE, LAG_TOP, LEAN_EXTRA, LIP_OVER, OPEN_H, RAY_MOST, OPEN_W, POST_R, RAIL_H, RAIL_W, SET_F, SKIRT_N, THING_DRUM, THING_PIPES, THING_PROPS,
  THING_RAILS, TIE_H, TIE_L, TIE_W, dumpHalf, type MinePlan, type MineThing,
} from "../../sim/forest/mine.js";
import { GLASS_TINT, OPEN_SEED } from "../town/buildingKit.js";
import { MeshBuilder, hash01, type MeshArrays, type Rgb } from "../town/meshBuilder.js";
import { frameCx, type Cx, type Look } from "./cabinGeometry.js";
import { TOP5 } from "./cabinRoomGeometry.js";

export type MineLod = 0 | 1;
export type { MeshArrays };

/** The most vertices a mine has near and far. */
export const MINE_NEAR_MOST = 6000;
export const MINE_FAR_MOST = 260;

/** The black backing's colour (and the collar's dark inner faces): flat, nearly black. */
export const BACKING_COL: Rgb = [0.004, 0.004, 0.005];
const FLOOR_COL: Rgb = [0.035, 0.032, 0.028];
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

/** The lagging: poles over the caps and down the outsides, some missing, one hanging by an end. */
function lagging(c: Cx, p: MinePlan): void {
  const y = p.sill + OPEN_H + 0.1 + CAP_R + LAG_R - 0.01;
  for (let k = 0; k < LAG_TOP; k++) {
    if ((p.lagMissing & (1 << k)) !== 0) continue;
    const s = -0.9 + 0.225 * k;
    const drop = p.lagHang === k ? 0.4 : 0;
    pole(c, [s, -0.15, y], [s, SET_F[0] as number + 0.15, y - drop], LAG_R, 6, timber(p.hash + 100 + k, 0.95));
  }
  for (const sg of [-1, 1]) {
    const base = sg < 0 ? 0 : 1;
    for (let k = 0; k < LAG_SIDE; k++) {
      if ((p.lagMissing & (1 << (LAG_TOP + base * LAG_SIDE + k))) !== 0) continue;
      const h = 0.15 + 0.3 * k;
      const s = OPEN_W / 2 + 2 * POST_R - (BATTER * h) / OPEN_H + LAG_R;
      pole(c, [sg * s, -0.15, p.sill + h], [sg * s, SET_F[0] as number + 0.15, p.sill + h], LAG_R, 6, timber(p.hash + 140 + 6 * base + k, 0.95));
    }
  }
  if (p.crib !== 0) {
    for (let k = 0; k < 3; k++) pole(c, [p.crib * 1.3, 0.3, p.sill + 0.1 + 0.2 * k], [p.crib * 1.3, 1.9, p.sill + 0.1 + 0.2 * k], 0.1, 6, timber(p.hash + 170 + k, 0.9));
  }
}

/** The collar's inside: its floor and walls and roof dark, and the black backing in the third set (the opening's own posts hide its edges). */
function inside(c: Cx, p: MinePlan): void {
  const f0 = BACKING_F;
  const f1 = (SET_F[0] as number) + 0.1;
  const y = p.sill;
  c.face([[-0.7, f0, y], [0.7, f0, y], [0.7, f1, y], [-0.7, f1, y]], [0, 0, 1], FLOOR_COL);
  c.face([[-0.7, f0, y], [0.7, f0, y], [0.7, f0, y + OPEN_H], [-0.7, f0, y + OPEN_H]], [0, 1, 0], BACKING_COL);
  for (const sg of [-1, 1]) c.face([[sg * 0.82, f0, y], [sg * 0.82, f1, y], [sg * (0.82 - BATTER), f1, y + OPEN_H], [sg * (0.82 - BATTER), f0, y + OPEN_H]], [-sg, 0, 0], BACKING_COL);
  c.face([[-0.6, f0, y + OPEN_H + 0.03], [-0.6, f1, y + OPEN_H + 0.03], [0.6, f1, y + OPEN_H + 0.03], [0.6, f0, y + OPEN_H + 0.03]], [0, 0, -1], BACKING_COL);
}

// ---------------------------------------------------------------------------------------------------------------- the closure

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
  p.boards.forEach((b, k) => {
    const look = timber(p.hash + 200 + 7 * k, 0.95 + 0.2 * hash01(p.hash, 260 + k));
    if (b.fallen) {
      slab(c, [-0.55, 1.7 + 0.3 * hash01(p.hash, 270), p.sill + 0.04], [0.5, 2.0 + 0.3 * hash01(p.hash, 271), p.sill + 0.07], 0.025, b.h / 2 > 0.08 ? 0.07 : b.h / 2, look);
      return;
    }
    const h = half(b.y) + 0.12;
    slab(c, [-h, f + 0.01 * (k & 1), p.sill + b.y - b.tilt / 2], [h, f + 0.01 * (k & 1), p.sill + b.y + b.tilt / 2], 0.03, b.h / 2, look);
  });
}

// ---------------------------------------------------------------------------------------------------------------- the dark behind the closure

/**
 * Where the pane stands: 5 cm behind the closure's furthest face (the barricade's boards and the gate's bars are within 3 cm of `CLOSURE_F + POST_R + 0.03`), between the second set's posts, so the closure stays sharp in front of it.
 * The backing stands at `BACKING_F` and the land is never over the collar's floor from `f` = 0 out (`mine.test.ts`), so the depth behind the pane is this less `BACKING_F`, 1.13 m, at every mine.
 */
export const PANE_F = CLOSURE_F + POST_R + 0.03 - 0.03 - 0.05;
/** The pane's half width at the floor and its fall with height, as the collar's walls (and the second set's posts, which hide its edges), and its top. */
const PANE_HALF = 0.8;
export const PANE_TOP = OPEN_H - 0.05;
/** The painted sheet 3 cm in front of the backing: near black, a little less dark toward the floor (no picture). */
export const SHEET_F = BACKING_F + 0.03;
const SHEET_BANDS: readonly (readonly [number, number, Rgb])[] = [[0, 0.5, [0.016, 0.017, 0.024]], [0.5, 1.1, [0.01, 0.011, 0.017]], [1.1, OPEN_H, [0.006, 0.007, 0.012]]];
/** What is hinted at behind the pane: cold, near black, a little over the walls' own so that the blur has a shape to take. */
const HINT_RAIL: Rgb = [0.014, 0.014, 0.02];
const HINT_TIMBER: Rgb = [0.01, 0.011, 0.016];
const HINT_ROCK: Rgb = [0.014, 0.015, 0.021];
export const HINT_SET_F = 0.62;

/**
 * The open pane of the shops' doorways (`buildingKit.ts` `pane` with `look.open`, seed + `OPEN_SEED`): the room behind it is read from the kept frame out of focus, by how far behind it each place is; it has no film, dirt, reflection or sheen, and nothing at night.
 * It goes in the `through` layer, which the draw has only where the frame is kept (`townParts.ts`).
 */
export function mineThrough(c: Cx, p: MinePlan): void {
  const key = Math.round(p.hash % 9973);
  const seed = hash01(key, 8801);
  const half = (y: number): number => PANE_HALF - (BATTER * y) / OPEN_H;
  const y0 = p.sill;
  c.face([[-half(0), PANE_F, y0], [half(0), PANE_F, y0], [half(PANE_TOP), PANE_F, y0 + PANE_TOP], [-half(PANE_TOP), PANE_F, y0 + PANE_TOP]], [0, 1, 0], GLASS_TINT, {
    clear: 1, dirt: 0, seed: seed + OPEN_SEED, size: [PANE_TOP, 2 * PANE_HALF], tilt: [0, 0], uvs: [[0, 0], [1, 0], [1, 1], [0, 1]],
  });
}

/** What the blur has to take: the painted sheet, the rails run on to it, one more set of dark prisms, a slumped heap of rock on one side. In the standing layer, dark, low in contrast. */
function dark(c: Cx, p: MinePlan): void {
  const y = p.sill;
  for (const [a, b, col] of SHEET_BANDS) c.face([[-0.7, SHEET_F, y + a], [0.7, SHEET_F, y + a], [0.7, SHEET_F, y + b], [-0.7, SHEET_F, y + b]], [0, 1, 0], col);
  // Liners: what the blur would read of the lit timber behind the pane's plane (the sets' posts and caps) is hidden by black faces, so that none of it is spread over the opening. A jamb on each side, following the posts' lean, and a ceiling under the caps.
  const jamb = 0.69;
  for (const sg of [-1, 1]) c.face([[sg * jamb, SHEET_F, y], [sg * jamb, PANE_F - 0.01, y], [sg * (jamb - BATTER), PANE_F - 0.01, y + PANE_TOP], [sg * (jamb - BATTER), SHEET_F, y + PANE_TOP]], [-sg, 0, 0], BACKING_COL);
  c.face([[-0.54, SHEET_F, y + PANE_TOP], [-0.54, PANE_F - 0.01, y + PANE_TOP], [0.54, PANE_F - 0.01, y + PANE_TOP], [0.54, SHEET_F, y + PANE_TOP]], [0, 0, -1], BACKING_COL);
  const h = OPEN_H - 0.2;
  for (const sg of [-1, 1]) bx(c, sg * 0.6 - 0.07, sg * 0.6 + 0.07, HINT_SET_F - 0.07, HINT_SET_F + 0.07, y, y + h, HINT_TIMBER, [true, true, true, true, false, false]);
  bx(c, -0.72, 0.72, HINT_SET_F - 0.08, HINT_SET_F + 0.08, y + h, y + h + 0.16, HINT_TIMBER, [true, true, true, true, true, false]);
  const sg = hash01(p.hash, 3300) < 0.5 ? -1 : 1;
  bx(c, sg * 0.18, sg * 0.64, 0.35, 0.95, y, y + 0.26, HINT_ROCK, [true, true, true, true, true, false]);
  bx(c, sg * 0.34, sg * 0.64, 0.5, 0.85, y + 0.26, y + 0.46, HINT_ROCK, [true, true, true, true, true, false]);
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
  for (let k = 0; k < 5; k++) {
    const sg = hash01(p.hash + 740, k) < 0.5 ? -1 : 1;
    const s = sg * (0.75 + 0.8 * hash01(p.hash + 750, k));
    const f = 3 + (len - 5) * hash01(p.hash + 760, k);
    // None where a thing lies.
    if (p.things.some((t) => Math.abs(s - t.s) < t.hs + 0.4 && Math.abs(f - t.f) < t.hf + 0.4)) continue;
    const a = hash01(p.hash + 770, k) * 3.14159;
    const r = 0.08 + 0.1 * hash01(p.hash + 780, k);
    turned(c, s, f, Math.cos(a), Math.sin(a), r, r * 0.7, y - 0.02, y + 0.05 + r * 0.6, stoneLook(p.hash + 90 + k));
  }
}

/** The grid of the mound: 5 rows (back to front) by 7 columns (`-s` to `+s`), a horseshoe that starts at the first set, wraps both sides and the top and runs back into the hill; its places in the frame and heights in the world. */
export function moundGrid(c: Cx, p: MinePlan): { s: number[]; f: number[][]; y: number[][] } {
  const cols = [-3.4, -1.9, -0.95, 0, 0.95, 1.9, 3.4];
  const first = SET_F[0] as number;
  const front = [0.3, 1.2, first + 0.1, first + 0.1, first + 0.1, 1.2, 0.3];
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
      if (i === 4) return top + 0.1;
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
function track(c: Cx, p: MinePlan, blurred: boolean): void {
  const y = p.sill;
  const len = p.len;
  const tie = (s: number, f: number, as: number, af: number, sunk: number, id: number, lift = 0): void => turned(c, s, f, as, af, TIE_L / 2, TIE_W / 2, y - 0.02 - sunk + lift, y + TIE_H - 0.02 - sunk + lift, timber(id, 0.85), TOP5);
  p.ties.forEach((t, k) => {
    const a = t.skew / (TIE_L / 2);
    // Behind the pane the blur reads the lit timber and spreads it over the opening: black there.
    if (blurred && t.f < PANE_F) turned(c, 0, t.f, Math.cos(a), Math.sin(a), TIE_L / 2, TIE_W / 2, y - 0.02 - t.sunk, y + TIE_H - 0.02 - t.sunk, HINT_TIMBER, TOP5);
    else tie(0, t.f, Math.cos(a), Math.sin(a), t.sunk, p.hash + 400 + k);
  });
  const iron = rust(p.hash + 410, RAIL_RUST);
  const ironTop = rust(p.hash + 411, RAIL_TOP);
  const top = y + TIE_H - 0.02;
  for (const sg of [-1, 1]) {
    const end = sg < 0 ? len + 0.3 : len + LIP_OVER;
    const s0 = sg * GAUGE / 2 - RAIL_W / 2;
    const s1 = sg * GAUGE / 2 + RAIL_W / 2;
    let from = 0.2;
    if (blurred) {
      bx(c, s0, s1, 0.2, PANE_F, top, top + RAIL_H, HINT_RAIL, [true, true, true, true, true, false]);
      from = PANE_F;
    }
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
  let f = 0.4;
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
      pole(c, [t.s + p.thingSide * 0.17, a + 0.3, y + 0.06], [t.s + p.thingSide * 0.17, t.f + t.hf - 1.6, y + 0.06], 0.06, 6, iron);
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

export type MineGroups = { readonly body: MeshArrays | null; readonly boards: MeshArrays | null; /** The marked pane (`blurred` only). */ readonly through?: MeshArrays | null };

/** One mine's two groups at a level of detail, in slices: the body (everything but the closure) and the closure (called `boards`: the barricade's planks or the gate's bars), each its own mesh arrays (the far level has none: the opening is dark). */
export function* mineGroupSlices(plan: MinePlan, lod: MineLod, blurred = false): Slices<MineGroups> {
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
  track(c, plan, blurred);
  car(c, plan);
  things(c, plan);
  stain(c, plan);
  // Where the frame behind the glass is kept (`blurred`): the dark things behind the closure and the pane that blurs them. Elsewhere the opening is the plain backing.
  if (blurred) dark(c, plan);
  const body = m.vertices > 0 ? m.take() : null;
  const mb = new MeshBuilder();
  closureOf(frameCx(mb, plan), plan);
  if (!blurred) return { body, boards: mb.vertices > 0 ? mb.take() : null };
  const tb = new MeshBuilder();
  mineThrough(frameCx(tb, plan), plan);
  return { body, boards: mb.vertices > 0 ? mb.take() : null, through: tb.take() };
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
export function* mineSlices(plan: MinePlan, lod: MineLod, blurred = false): Slices<{ solid: MeshArrays | null; flat: MeshArrays | null; through?: MeshArrays | null }> {
  const g = yield* mineGroupSlices(plan, lod, blurred);
  return blurred && g.through !== undefined ? { solid: joinArrays(g.body, g.boards), flat: null, through: g.through } : { solid: joinArrays(g.body, g.boards), flat: null };
}

/** One mine's arrays, built at once. */
export function mineArrays(plan: MinePlan, lod: MineLod): { solid: MeshArrays | null; flat: MeshArrays | null } {
  const it = mineSlices(plan, lod);
  for (;;) {
    const r = it.next();
    if (r.done === true) return r.value;
  }
}

/** The vertex count of an arrays value, for tests. */
export const vertexCount = (m: MeshArrays | null): number => (m === null ? 0 : m.positions.length / 3);
