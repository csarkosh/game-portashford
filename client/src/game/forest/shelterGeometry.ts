/**
 * A trail shelter drawn (`sim/forest/shelter.ts` is where it stands and what lies in it, `shelterSteps.ts` what is walked and solid): a three-sided lean-to of round logs, open at the front toward the walker arriving, a pure function of its plan, in the one
 * standing layer, in the camp's and the mine's timber (weathered, silver-grey to brown, mossy). Never a word, a mark, a symbol, a person or remains.
 *
 * - **The frame** is the plan's `(s, f)`, `y` absolute (`cabinGeometry.ts`'s `frameCx`): `f` out of the open front, the origin the floor's middle.
 * - **The floor** is plank over joists on two round bearers on four corner posts, each from 5 cm into its own ground to the bearer: its top at `plan.floor`, planks 2 cm apart, the joists' ends showing at the front.
 * - **The walls** are rows of round logs 18 cm across (a hash varies each one's tint and length), the ends standing 15 cm proud at the corners, the back and side logs taking turns to run through; the side walls step up with the roof, a row beginning where the
 *   roof's underside is high enough over it. The back wall stands to the roof's underside.
 * - **The roof** is one pitch from the front eave (`roofFront`, over the floor's front edge) down to the back (`roofBack`), over-hanging 35 cm each way, on a front beam of round log and rafters, a sheathing under shake courses laid with a butt edge each. In state 2 the plan's `sag`
 *   lowers it, most at the front eave's middle, smoothly (a half cosine's worth of parabola across, the front's weight along), a few shakes are missing there, and the moss is heavier everywhere.
 * - **The bench** along the back wall on two supports; broken, its plank slopes from the support that stands to the floor at the end that is down, the other support lying on the floor.
 * - **The ramp** at the front is the plank ramp the steps hold the walker to (`shelterSteps.ts`): its top is the stand's line, to the centimetre, between the walls' width.
 * - **The ring** is 9 to 12 stones on the ground at the plan's ring, a dark disc of char inside it, and in state 1 a few half-burnt sticks.
 * - **The things** are the plan's, by kind, in their own frames (the wood, the broom, a pack with its flap and straps, boots, a mug, a bedroll with its ties, a drift of needles painted a centimetre or two over the floor).
 *
 * Budget: at most `SHELTER_NEAR_MOST` vertices near and `SHELTER_FAR_MOST` far (the far form is boxes and sheets).
 */
import { sliceDue, type Slices } from "@csarkosh/engine/game/syncJobs";
import {
  BENCH_HEIGHT, THING_BEDROLL, THING_BOOTS, THING_BROOM, THING_MUG, THING_NEEDLES, THING_PACK, THING_WOOD, WALL, type ShelterPlan, type ShelterThing,
} from "../../sim/forest/shelter.js";
import { shelterSteps } from "../../sim/forest/shelterSteps.js";
import { MeshBuilder, hash01, type MeshArrays, type Rgb, type Vec3 } from "../town/meshBuilder.js";
import { frameCx, type Cx, type Look } from "./cabinGeometry.js";
import { RING6, bootsOf, bx, clothLook, cy, enamelLook, fc, DARKER, SIDES, TOP5, type Fr } from "./cabinRoomGeometry.js";
import { extrude, halfProfile, pole, rectProfile, roundProfile, type P3, type Paint } from "./extrudeGeometry.js";

export type ShelterLod = 0 | 1;
export type { MeshArrays };

/** The most vertices a shelter has near and far. */
export const SHELTER_NEAR_MOST = 7000;
export const SHELTER_FAR_MOST = 300;

/** A log's radius, the sides of its section, the roof's overhang, the thickness of the sheathing and of the rafters under it, and how far a log end stands proud. */
export const LOG_R = 0.09;
const LOG_N = 8;
export const ROOF_OVER = 0.35;
const SHEATH = 0.045;
const RAFTER_H = 0.09;
const PROUD = 0.15;
const SINK = 0.05;
/** What the roof's underside lies under its top: the sheathing and the rafters. */
const UNDER = SHEATH + RAFTER_H;
const SHAKE_LIFT = 0.03;

const LOG_END: Rgb = [0.4, 0.33, 0.24];
const FAR_LOG: Rgb = [0.3, 0.25, 0.19];
const FAR_ROOF: Rgb = [0.28, 0.26, 0.23];
const CHAR: Rgb = [0.03, 0.027, 0.024];
const STICK: Rgb = [0.3, 0.2, 0.1];
const STONE: Rgb = [0.42, 0.41, 0.38];
const NEEDLE: Rgb = [0.36, 0.17, 0.07];
const SHEATH_COL: Rgb = [0.1, 0.085, 0.07];

/** Weathered round timber, grey or brown by `id`, its moss wear `moss`; lighter faces than flat tops, as the mine's (a face in shade must not be black). */
function timber(id: number, k = 1, moss = 0.3): Look {
  const v = (0.8 + 0.3 * hash01(id, 11)) * k * 1.3;
  const grey = hash01(id, 17) < 0.5;
  const tint: Rgb = grey ? [3.1 * v, 3.0 * v, 2.9 * v] : [2.7 * v, 2.3 * v, 1.9 * v];
  const colour: Rgb = grey ? [0.41 * v, 0.4 * v, 0.38 * v] : [0.36 * v, 0.29 * v, 0.22 * v];
  return { layer: "planks_weathered", tint, colour, wear: 0.3, kind: "grime", wear2: moss, kind2: "moss", turned: false, shift: 2 * hash01(id, 13) };
}
/** Sawn boards for the floor, the bench and the ramp: a shade lighter and paler than the logs. */
function boardLook(id: number, k = 1): Look {
  const v = (0.85 + 0.25 * hash01(id, 31)) * k;
  return { layer: "planks_weathered", tint: [3.0 * v, 2.75 * v, 2.45 * v], colour: [0.38 * v, 0.32 * v, 0.25 * v], wear: 0.4, kind: "grime", wear2: 0.12, kind2: "moss", shift: 2 * hash01(id, 32) };
}
const stoneLook = (id: number): Look => {
  const v = 0.8 + 0.3 * hash01(id, 41);
  return { layer: "stone", tint: [1.9 * v, 1.9 * v, 1.85 * v], colour: [STONE[0] * v, STONE[1] * v, STONE[2] * v], wear: 0.15, kind: "grime", wear2: 0.2, kind2: "moss", shift: 2 * hash01(id, 42) };
};

/** The roof's measures, as every part that meets it reads them. */
class Roof {
  readonly hw: number;
  readonly hd: number;
  readonly slope: number;
  constructor(readonly p: ShelterPlan) {
    this.hw = p.width / 2;
    this.hd = p.depth / 2;
    this.slope = (p.roofFront - p.roofBack) / p.depth;
  }
  /** How far the roof is sagged at `(s, f)`: the plan's `sag` at the front eave's middle, nothing at the back or at the roof's side edges. */
  dip(s: number, f: number): number {
    const u = s / (this.hw + ROOF_OVER);
    const w = Math.min(1.15, Math.max(0, (f + this.hd) / this.p.depth));
    return this.p.sag * w * Math.max(0, 1 - u * u);
  }
  /** The roof's top (the shakes' butts) at `(s, f)`. */
  top(s: number, f: number): number {
    return this.p.roofBack + this.slope * (f + this.hd) - this.dip(s, f);
  }
  /** The roof's underside (the rafters' bottoms). */
  under(s: number, f: number): number {
    return this.top(s, f) - UNDER;
  }
}

// ---------------------------------------------------------------------------------------------------------------- floor, posts and bench

function floorOf(c: Cx, p: ShelterPlan): void {
  const hw = p.width / 2;
  const hd = p.depth / 2;
  const post = timber(p.hash + 5, 0.9, 0.15);
  const mid = p.floor - 0.22;
  for (const sg of [-1, 1] as const) {
    for (const fg of [-1, 1] as const) {
      const s = sg * (hw - 0.12);
      const f = fg * (hd - 0.12);
      pole(c, [s, f, c.ground(s, f) - SINK], [s, f, mid], 0.09, 6, post, LOG_END);
    }
    // The bearers across the front and the back, over the posts.
    const f = sg * (hd - 0.12);
    pole(c, [-(hw + 0.05), f, mid], [hw + 0.05, f, mid], 0.1, 8, timber(p.hash + 6 + sg, 0.9, 0.15), LOG_END);
  }
  // The joists along f, their front ends showing.
  const nj = Math.round((2 * hw) / 0.6) + 1;
  for (let k = 0; k < nj; k++) {
    const s = -(hw - 0.05) + ((2 * (hw - 0.05)) * k) / (nj - 1);
    const a: P3 = [s, -hd, p.floor - 0.09];
    const b: P3 = [s, hd + 0.04, p.floor - 0.09];
    extrude(c, a, b, [0, 0, 1], rectProfile(0.04, 0.05), boardLook(p.hash + 20 + k, 0.8), null, boardLook(p.hash + 20 + k, 0.7), [2]);
  }
  // The planks along s, 2 cm apart (their ends are under the walls; their undersides are not laid).
  const np = Math.floor(p.depth / 0.16);
  const pitch = p.depth / np;
  for (let k = 0; k < np; k++) {
    const f = -hd + pitch * (k + 0.5);
    extrude(c, [-(hw - 0.02), f, p.floor - 0.02], [hw - 0.02, f, p.floor - 0.02], [0, 0, 1], rectProfile((pitch - 0.02) / 2, 0.02), boardLook(p.hash + 60 + k), null, null, [0]);
  }
}

function benchOf(c: Cx, p: ShelterPlan): void {
  const b = p.bench;
  const fm = (b.f0 + b.f1) / 2;
  const half = (b.f1 - b.f0) / 2;
  const top = p.floor + BENCH_HEIGHT;
  const look = boardLook(p.hash + 90);
  const post = (s: number, y0: number, y1: number): void => extrude(c, [s, fm, y0], [s, fm, y1], [1, 0, 0], rectProfile(0.05, 0.12), boardLook(p.hash + 91), null, null);
  if (b.broken === 0) {
    extrude(c, [b.s0, fm, top - 0.025], [b.s1, fm, top - 0.025], [0, 0, 1], rectProfile(half, 0.025), look, look);
    for (const s of [b.s0 + 0.3, b.s1 - 0.3]) post(s, p.floor, top - 0.05);
    return;
  }
  // One end down: the plank runs from the support that still stands (its top at the bench's height) to the floor at the broken end.
  const lo = b.broken < 0 ? b.s0 : b.s1;
  const hi = b.broken < 0 ? b.s1 : b.s0;
  const sup = hi + (b.broken < 0 ? -0.3 : 0.3);
  extrude(c, [hi, fm, top - 0.025], [lo, fm, p.floor + 0.04], [0, 0, 1], rectProfile(half, 0.025), look, look);
  post(sup, p.floor, top - 0.05);
  // The other support fallen on the floor in front of the plank's low end.
  const s = lo + (b.broken < 0 ? 0.55 : -0.55);
  extrude(c, [s - 0.12, b.f1 + 0.25, p.floor + 0.05], [s + 0.12, b.f1 + 0.3, p.floor + 0.05], [0, 0, 1], rectProfile(0.12, 0.05), boardLook(p.hash + 92), look, look, [0]);
}

// ---------------------------------------------------------------------------------------------------------------- walls

/** The f at which the roof's underside over `s` reaches `y` (the roof rises toward the front), by bisection. */
function fOfUnder(r: Roof, s: number, y: number): number {
  let lo = -r.hd - 0.2;
  let hi = r.hd + 0.4;
  for (let k = 0; k < 24; k++) {
    const m = (lo + hi) / 2;
    if (r.under(s, m) < y) lo = m;
    else hi = m;
  }
  return hi;
}

/** A log of the walls from `a` to `b`: its ends varied a little by the hash, its tint and moss its own. */
function log(c: Cx, id: number, a: P3, b: P3, moss: number): void {
  const d: P3 = [b[0] - a[0], b[1] - a[1], 0];
  const l = Math.hypot(d[0], d[1]);
  if (l < 0.12) return;
  const u: P3 = [d[0] / l, d[1] / l, 0];
  const ja = (hash01(id, 3) - 0.5) * 0.08;
  const jb = (hash01(id, 4) - 0.5) * 0.08;
  pole(c, [a[0] - u[0] * ja, a[1] - u[1] * ja, a[2]], [b[0] + u[0] * jb, b[1] + u[1] * jb, b[2]], LOG_R, LOG_N, timber(id, 1, moss), LOG_END);
}

function wallsOf(c: Cx, p: ShelterPlan, roof: Roof): void {
  const hw = roof.hw;
  const hd = roof.hd;
  const base = p.state === 2 ? 0.55 : p.state === 1 ? 0.3 : 0.18;
  const f0 = -hd + LOG_R;
  // The back wall stands to the roof's underside at its middle.
  const topBack = roof.under(0, f0) - p.floor;
  const kb = Math.max(2, Math.round((topBack - 2 * LOG_R) / 0.16) + 1);
  const pitch = (topBack - 2 * LOG_R) / (kb - 1);
  const yAt = (k: number): number => p.floor + LOG_R + k * pitch;
  for (let k = 0; k < kb; k++) {
    const y = yAt(k);
    const moss = base + (k >= kb - 1 ? 0.3 : 0);
    // Even rows: the back log runs through the corners; odd rows it stops at the side logs.
    const e = k % 2 === 0 ? hw - LOG_R + PROUD : hw - 2 * LOG_R + 0.02;
    log(c, p.hash + 200 + k, [-e, f0, y], [e, f0, y], moss);
  }
  // The side walls, stepping up with the roof.
  const sEnd = hd + 0.12;
  for (const sg of [-1, 1] as const) {
    const s = sg * (hw - LOG_R);
    const wallTop = (f: number): number => roof.under(sg * hw, f);
    for (let k = 0; ; k++) {
      const y = yAt(k);
      if (y + LOG_R > wallTop(sEnd)) break;
      const parity = k % 2 === 0 ? -hd + 2 * LOG_R - 0.02 : -hd - PROUD;
      const rise = y + LOG_R <= wallTop(-hd + 0.5) ? -Infinity : fOfUnder(roof, sg * hw, y + LOG_R);
      const start = Math.max(parity, rise);
      const moss = base + (k >= kb - 1 ? 0.3 : 0);
      log(c, p.hash + 300 + 40 * (sg + 1) + k, [s, start, y], [s, sEnd, y], moss);
    }
  }
}

// ---------------------------------------------------------------------------------------------------------------- roof

function roofOf(c: Cx, p: ShelterPlan, roof: Roof): void {
  const hw = roof.hw;
  const hd = roof.hd;
  const s0 = -(hw + ROOF_OVER);
  const s1 = hw + ROOF_OVER;
  const fb = -hd - ROOF_OVER;
  const ft = hd + ROOF_OVER;
  const base = p.state === 2 ? 0.6 : p.state === 1 ? 0.35 : 0.22;
  const top = (s: number, f: number): number => roof.top(s, f);
  // The sheathing, which shows through where a shake is gone and from below: in cells where the roof sags.
  const cellsS = p.sag > 0 ? 8 : 1;
  const cellsF = p.sag > 0 ? 4 : 1;
  for (let i = 0; i < cellsS; i++) {
    for (let j = 0; j < cellsF; j++) {
      const sa = s0 + ((s1 - s0) * i) / cellsS;
      const sb = s0 + ((s1 - s0) * (i + 1)) / cellsS;
      const fa = fb + ((ft - fb) * j) / cellsF;
      const fz = fb + ((ft - fb) * (j + 1)) / cellsF;
      const y = (s: number, f: number): number => top(s, f) - SHEATH;
      c.face([[sa, fa, y(sa, fa)], [sb, fa, y(sb, fa)], [sb, fz, y(sb, fz)], [sa, fz, y(sa, fz)]], [0, -roof.slope, 1], SHEATH_COL, { both: true });
    }
  }
  // The rafters, from the back edge to the front edge.
  const nr = Math.round((s1 - s0 - 0.2) / 0.6) + 1;
  for (let k = 0; k < nr; k++) {
    const s = s0 + 0.1 + ((s1 - s0 - 0.2) * k) / (nr - 1);
    const y = (f: number): number => top(s, f) - SHEATH - RAFTER_H / 2;
    extrude(c, [s, fb + 0.05, y(fb + 0.05)], [s, ft - 0.05, y(ft - 0.05)], [0, 0, 1], rectProfile(0.04, RAFTER_H / 2), boardLook(p.hash + 120 + k, 0.7), boardLook(p.hash + 120, 0.6), boardLook(p.hash + 120, 0.6), [2]);
  }
  // The front beam, a log under the rafters a little behind the eave, following the sag in segments.
  const fBeam = hd - 0.1;
  const segs = 8;
  const bs0 = -(hw + 0.15);
  const bs1 = hw + 0.15;
  const beam = timber(p.hash + 140, 1, base);
  for (let k = 0; k < segs; k++) {
    const sa = bs0 + ((bs1 - bs0) * k) / segs;
    const sb = bs0 + ((bs1 - bs0) * (k + 1)) / segs;
    const a: P3 = [sa, fBeam, roof.under(sa, fBeam) - LOG_R];
    const b: P3 = [sb, fBeam, roof.under(sb, fBeam) - LOG_R];
    extrude(c, a, b, [0, 0, 1], roundProfile(LOG_N, LOG_R), beam, k === 0 ? LOG_END : null, k === segs - 1 ? LOG_END : null);
  }
  // The shake courses, a butt edge each, laid from the back edge toward the front; in state 2 a few shakes missing about the sag.
  const nc = Math.round((ft - fb) / 0.34);
  const fe = (ft - fb) / nc;
  let gone = 0;
  for (let j = 0; j < nc; j++) {
    const fl = fb + j * fe;
    const fu = fl + fe;
    let s = s0;
    for (let q = 0; s < s1 - 1e-6; q++) {
      const w = 0.35 + 0.45 * hash01(p.hash + j * 31, 400 + q);
      // The first piece of a course is cut short, so the joints do not line up.
      const sb = Math.min(s1, s + (q === 0 ? w * (0.4 + 0.6 * hash01(p.hash, 450 + j)) : w));
      const mid = (s + sb) / 2;
      const near = Math.abs(mid) < hw * 0.6 && j >= nc - 4 && j < nc;
      if (p.state === 2 && near && gone < 4 && hash01(p.hash + j, 500 + q) < 0.35) {
        gone++;
        s = sb;
        continue;
      }
      const look = timber(p.hash + 600 + j * 17 + q, 0.85, Math.min(1, base + 0.3 * hash01(p.hash + q, 7 + j)));
      const lift = SHAKE_LIFT;
      c.face([[s, fl, top(s, fl) + lift], [sb, fl, top(sb, fl) + lift], [sb, fu, top(sb, fu)], [s, fu, top(s, fu)]], [0, -roof.slope, 1], look);
      // The butt edge: the riser from the course under to this one's lower edge.
      c.face([[s, fl, top(s, fl)], [sb, fl, top(sb, fl)], [sb, fl, top(sb, fl) + lift], [s, fl, top(s, fl) + lift]], [0, -1, 0], look);
      s = sb;
    }
  }
}

// ---------------------------------------------------------------------------------------------------------------- ramp and ring

/** The ramp's reach, from the steps the walker is held to. */
export function rampOf(p: ShelterPlan): { readonly reach: number } {
  const st = shelterSteps(p).stands[1];
  const top = st?.top[1];
  return { reach: top === undefined ? 0 : top[0] };
}

function rampDraw(c: Cx, p: ShelterPlan): void {
  const hs = p.width / 2 - WALL;
  const hd = p.depth / 2;
  const { reach } = rampOf(p);
  if (reach <= 0.05) return;
  const g = 0.7;
  // The surface: y = floor - g (f - hd). Planks across, 0.16 of f each (0.02 apart), their tops on the line.
  const n = Math.max(1, Math.round(reach / 0.16));
  const pitch = reach / n;
  const nrm: P3 = [0, g, 1];
  const len = Math.sqrt(1 + g * g);
  for (let k = 0; k < n; k++) {
    const fa = hd + pitch * k + 0.01;
    const fb = hd + pitch * (k + 1) - 0.01;
    const ya = p.floor - g * (fa - hd);
    const yb = p.floor - g * (fb - hd);
    // The board's top is the line; its centre line is 2 cm under it along the normal.
    const fm = (fa + fb) / 2 - (0.02 * g) / len;
    const ym = (ya + yb) / 2 - 0.02 / len;
    const a: P3 = [-hs, fm, ym];
    const b: P3 = [hs, fm, ym];
    extrude(c, a, b, nrm, rectProfile(((fb - fa) / 2) * len, 0.02), boardLook(p.hash + 700 + k), boardLook(p.hash + 700), boardLook(p.hash + 700), [0]);
  }
  // Two stringers under the ends.
  for (const sg of [-1, 1] as const) {
    const s = sg * (hs - 0.1);
    const a: P3 = [s, hd, p.floor - 0.04 - 0.07 / Math.cos(Math.atan(g)) + 0.0];
    const b: P3 = [s, hd + reach, p.floor - g * reach - 0.04 - 0.07 / Math.cos(Math.atan(g))];
    extrude(c, a, b, [0, 0, 1], roundProfile(6, 0.06), timber(p.hash + 720 + sg, 0.9, 0.2), LOG_END, LOG_END);
  }
}

/** A squat stone: a ring of `n` sides about `(s, f)`, base at the ground under each vertex (less `sink`), top flat at `top`. */
function lump(c: Cx, s: number, f: number, n: number, r0: number, r1: number, rot: number, top: number, sink: number, id: number, look: Paint, topLook: Paint): void {
  const at = (k: number, r: number): [number, number] => {
    const a = rot + (k / n) * Math.PI * 2;
    const rr = r * (1 + 0.18 * (hash01(id, 100 + (k % n)) * 2 - 1));
    return [s + Math.cos(a) * rr, f + Math.sin(a) * rr];
  };
  for (let k = 0; k < n; k++) {
    const a0 = at(k, r0);
    const a1 = at(k + 1, r0);
    const t0 = at(k, r1);
    const t1 = at(k + 1, r1);
    c.face([[a0[0], a0[1], c.ground(a0[0], a0[1]) - sink], [a1[0], a1[1], c.ground(a1[0], a1[1]) - sink], [t1[0], t1[1], top], [t0[0], t0[1], top]], [(a0[0] + a1[0]) / 2 - s, (a0[1] + a1[1]) / 2 - f, 0], look);
  }
  c.face(Array.from({ length: n }, (_, k): P3 => {
    const q = at(k, r1);
    return [q[0], q[1], top];
  }), [0, 0, 1], topLook);
}

function ringOf(c: Cx, p: ShelterPlan): void {
  const r = p.ring;
  const n = 9 + ((p.hash >>> 3) % 4);
  for (let k = 0; k < n; k++) {
    const a = ((k + 0.3 * (hash01(p.hash, 800 + k) - 0.5)) / n) * Math.PI * 2;
    const rr = r.radius + 0.04 * (hash01(p.hash, 820 + k) - 0.5);
    const s = r.s + Math.cos(a) * rr;
    const f = r.f + Math.sin(a) * rr;
    const rb = 0.09 + 0.04 * hash01(p.hash, 840 + k);
    const hh = 0.1 + 0.07 * hash01(p.hash, 860 + k);
    lump(c, s, f, 6, rb, rb * 0.78, hash01(p.hash, 880 + k) * 6.28, c.ground(s, f) + hh, 0.1, p.hash + k, stoneLook(p.hash + k), stoneLook(p.hash + 50 + k));
  }
  // The char: a dark disc inside the ring, following the ground.
  const m = 10;
  const pts: P3[] = [];
  for (let k = 0; k < m; k++) {
    const a = (k / m) * Math.PI * 2;
    const s = r.s + Math.cos(a) * (r.radius - 0.17);
    const f = r.f + Math.sin(a) * (r.radius - 0.17);
    pts.push([s, f, c.ground(s, f) + 0.02]);
  }
  c.face(pts, [0, 0, 1], CHAR);
  if (p.state === 1) {
    // A few half-burnt sticks lying toward the middle, the burnt ends dark.
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * Math.PI * 2 + 0.9 * hash01(p.hash, 900 + k);
      const at = (rad: number, y: number): Vec3 => c.w(r.s + Math.cos(a) * rad, r.f + Math.sin(a) * rad, c.ground(r.s + Math.cos(a) * rad, r.f + Math.sin(a) * rad) + y);
      c.m.prism(at(r.radius - 0.1, 0.045), at(0.28, 0.04), 0.022, 5, STICK, STICK);
      c.m.prism(at(0.28, 0.04), at(0.04, 0.035), 0.024, 5, CHAR, CHAR);
    }
  }
}

// ---------------------------------------------------------------------------------------------------------------- the things

function frameOf(c: Cx, t: ShelterThing, id: number, y = t.y): Fr {
  return { c, os: t.s, of: t.f, ds: t.ds, df: t.df, rs: t.df, rf: -t.ds, y, id };
}

/** A stack of split billets, their cut ends toward the room: half discs with the bark on the round side. */
function woodOf(f: Fr, t: ShelterThing): void {
  const c = f.c;
  const bark = timber(f.id + 1, 0.7, 0.1);
  const split: Rgb = [0.55, 0.44, 0.3];
  const rows = 5;
  const r = 0.075;
  for (let row = 0; row < rows; row++) {
    const count = row % 2 === 0 ? 7 : 6;
    for (let k = 0; k < count; k++) {
      const x = ((k - (count - 1) / 2) * t.length) / 7.2;
      const flip = hash01(f.id, 10 * row + k) < 0.5;
      const y = row * 0.07 + (flip ? r : 0) * 0 + 0.002;
      const z0 = -0.23 + 0.03 * hash01(f.id, 100 + row * 7 + k);
      const z1 = 0.23 - 0.03 * hash01(f.id, 200 + row * 7 + k);
      const world = (z: number): P3 => [f.os + f.rs * x + f.ds * z, f.of + f.rf * x + f.df * z, f.y + y + (flip ? r : 0)];
      extrude(c, world(z0), world(z1), flip ? [0, 0, -1] : [0, 0, 1], halfProfile(2, r), (side) => (side === 2 ? split : bark), split);
    }
  }
}

/** A twig broom leaning against the wall behind it: a thin handle and a bundle of twigs at the foot. */
function broomOf(f: Fr, t: ShelterThing): void {
  const c = f.c;
  // Facing away from the wall: the top leans toward the wall, the foot out.
  const at = (z: number, y: number): P3 => [f.os + f.ds * z, f.of + f.df * z, f.y + y];
  void t;
  const foot = at(0.1, 0.02);
  const head = at(-0.12, 1.28);
  pole(c, foot, head, 0.013, 5, timber(f.id + 2, 0.8, 0.1), LOG_END);
  const tip = at(0.1 + (-0.12 - 0.1) * 0.22, 0.02 + 1.26 * 0.22);
  c.m.prism(c.w(foot[0], foot[1], foot[2]), c.w(tip[0], tip[1], tip[2]), 0.06, 6, [0.36, 0.28, 0.14], [0.3, 0.22, 0.1]);
}

function packOf(f: Fr): void {
  const canvas = clothLook([0.32, 0.29, 0.2], f.id);
  const strap = clothLook([0.1, 0.075, 0.05], f.id + 1);
  bx(f, -0.18, 0.18, -0.13, 0.13, 0, 0.38, canvas, TOP5);
  // The flap over the top, a little wider, with its edge hanging down the front.
  bx(f, -0.19, 0.19, -0.14, 0.15, 0.38, 0.46, canvas, TOP5);
  for (const x of [-0.08, 0.08]) bx(f, x - 0.015, x + 0.015, 0.13, 0.155, 0.08, 0.37, strap, TOP5);
}

function bedrollOf(f: Fr): void {
  const cloth = clothLook([0.35, 0.3, 0.2], f.id);
  const cord = clothLook([0.12, 0.09, 0.06], f.id + 1);
  const c = f.c;
  const at = (x: number, r: number): P3 => [f.os + f.rs * x, f.of + f.rf * x, f.y + r];
  extrude(c, at(-0.45, 0.11), at(0.45, 0.11), [0, 0, 1], roundProfile(8, 0.11), cloth, cloth);
  for (const x of [-0.24, 0.24]) extrude(c, at(x - 0.025, 0.11), at(x + 0.025, 0.11), [0, 0, 1], roundProfile(8, 0.14), cord, cord);
}

function mugOf(f: Fr): void {
  const pale = enamelLook([0.66, 0.64, 0.56], f.id);
  const rim: Rgb = [0.05, 0.045, 0.04];
  cy(f, 0, 0, 0, 0.09, 0.04, 0.042, RING6, pale, DARKER);
  cy(f, 0, 0, 0.09, 0.1, 0.046, 0.046, RING6, rim, rim);
  bx(f, 0.045, 0.065, -0.007, 0.007, 0.02, 0.07, pale, SIDES);
}

/** A drift of needles: a thin irregular patch, wedges from its middle (1.8 cm up) to its edge (4 mm), painted so that it lies on the planks. */
function needlesOf(f: Fr, t: ShelterThing): void {
  const n = 9;
  const pts: P3[] = [];
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2;
    const r = 0.78 + 0.22 * hash01(f.id, 20 + k);
    const x = Math.cos(a) * (t.length / 2) * r;
    const z = Math.sin(a) * (t.width / 2) * r;
    pts.push([x, z, 0.004]);
  }
  const look: Look = { layer: "mud", tint: [0.95, 0.85, 0.72], colour: NEEDLE, wear: 0.2, kind: "leaf", shift: 2 * hash01(f.id, 6) };
  for (let k = 0; k < n; k++) {
    const a = pts[k] as P3;
    const b = pts[(k + 1) % n] as P3;
    fc(f, [[0, 0, 0.018], a, b], [0, 0, 1], look);
  }
}

function things(c: Cx, p: ShelterPlan): void {
  p.things.forEach((t, k) => {
    const f = frameOf(c, t, p.hash + 131 * (k + 1), t.kind === THING_MUG ? t.y - 0.01 : t.y);
    if (t.kind === THING_WOOD) woodOf(f, t);
    else if (t.kind === THING_BROOM) broomOf(f, t);
    else if (t.kind === THING_PACK) packOf(f);
    else if (t.kind === THING_BOOTS) bootsOf(f);
    else if (t.kind === THING_MUG) mugOf(f);
    else if (t.kind === THING_BEDROLL) bedrollOf(f);
    else if (t.kind === THING_NEEDLES) needlesOf(f, t);
  });
}

// ---------------------------------------------------------------------------------------------------------------- the far form

function far(c: Cx, p: ShelterPlan, roof: Roof): void {
  const hw = roof.hw;
  const hd = roof.hd;
  const lo = Math.min(...p.ground) - SINK;
  // The floor, the back wall and the two side walls as boxes, and the roof in eight strips across.
  c.box(0, 0, 1, 0, hw, hd, lo, p.floor, [true, true, true, true, true, false], FAR_LOG);
  c.box(0, -hd + 0.1, 1, 0, hw - 0.2, 0.1, p.floor, roof.under(0, -hd + 0.2), [false, false, false, true, true, false], FAR_LOG);
  for (const sg of [-1, 1] as const) {
    c.box(sg * (hw - 0.1), 0, 0, 1, hd, 0.1, p.floor, roof.under(sg * hw, 0) , [true, true, true, true, false, false], FAR_LOG);
  }
  const s0 = -(hw + ROOF_OVER);
  const s1 = hw + ROOF_OVER;
  const fb = -hd - ROOF_OVER;
  const ft = hd + ROOF_OVER;
  for (let i = 0; i < 8; i++) {
    const sa = s0 + ((s1 - s0) * i) / 8;
    const sb = s0 + ((s1 - s0) * (i + 1)) / 8;
    c.face([[sa, fb, roof.top(sa, fb)], [sb, fb, roof.top(sb, fb)], [sb, ft, roof.top(sb, ft)], [sa, ft, roof.top(sa, ft)]], [0, -roof.slope, 1], FAR_ROOF, { both: true });
  }
}

// ---------------------------------------------------------------------------------------------------------------- entry points

/** One shelter's arrays at a level of detail, in slices of the scheduler. */
export function* shelterSlices(plan: ShelterPlan, lod: ShelterLod): Slices<{ solid: MeshArrays | null; flat: MeshArrays | null }> {
  const m = new MeshBuilder();
  const c = frameCx(m, plan);
  const roof = new Roof(plan);
  if (lod === 1) {
    far(c, plan, roof);
    return { solid: m.vertices > 0 ? m.take() : null, flat: null };
  }
  floorOf(c, plan);
  benchOf(c, plan);
  if (sliceDue()) yield;
  wallsOf(c, plan, roof);
  if (sliceDue()) yield;
  roofOf(c, plan, roof);
  if (sliceDue()) yield;
  rampDraw(c, plan);
  ringOf(c, plan);
  things(c, plan);
  return { solid: m.vertices > 0 ? m.take() : null, flat: null };
}

/** One shelter's arrays, built at once. */
export function shelterArrays(plan: ShelterPlan, lod: ShelterLod): { solid: MeshArrays | null; flat: MeshArrays | null } {
  const it = shelterSlices(plan, lod);
  for (;;) {
    const r = it.next();
    if (r.done === true) return r.value;
  }
}

/** The plan's roof as the drawing reads it: the top at `(s, f)` of the frame (for tests). */
export function shelterRoofTop(plan: ShelterPlan, s: number, f: number): number {
  return new Roof(plan).top(s, f);
}
