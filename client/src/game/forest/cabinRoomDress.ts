/**
 * What a forest cabin's room has besides what the plan says stands in it (stage 12, "richer rooms"): details drawn only, derived from the plan, the cell's hash and the plan's rules, never read by the simulation (`FOREST_GEN` stands, the
 * solid bars are the plan's alone). Every floor thing is a small one a walker may cross as it may a plan's own sack or boot, laid where nothing of the plan is, and clear of the way the plan keeps from the doorway to the standing spot,
 * of the door's sweep (a quarter circle of 0.9 m inside the door on the hinge side) and of the doorway. Wall things hang high and stay off the front wall and the window's.
 *
 * By story: lived in (0, 1, 4) a rag rug beside the way in, a wall shelf, hooks with a pan and a towel, a basin on a small stand with a bucket, a broom, a candle on a saucer; 0 "just left" a second mug, a short candle on the table and slippers
 * by the cot; 1 "left in a hurry" the rug's corner kicked up, a drawer emptied on the floor, dishes on the floor and the bucket on its side; 2 "long abandoned" a strip of sheathing hanging, a rotted patch of floor (drawn only), leaf drifts, a nest,
 * cobwebs; 3 "kept count" a worn patch of floor under the chair and an older fainter block of strokes low on another wall; 4 "stores" full hung shelves on a second wall, crates stacked, a coil of rope, a folded tarpaulin and a ladder in a corner
 * (drawn only, not climbable). Nothing drawn is a letter, numeral, symbol, label, weapon, drink or remains.
 */
import { hash01, type Rgb } from "../town/meshBuilder.js";
import type { Cx, Look } from "./cabinGeometry.js";
import {
  ROOM_CHAIR, ROOM_COT, ROOM_CRATE, ROOM_KIND_H, ROOM_KIND_ONTOP, ROOM_KIND_WALL, ROOM_STOVE, ROOM_TABLE, itemFootprint, type RoomItem, type RoomPlan,
} from "../../sim/forest/cabinRoom.js";
import {
  BLANKETS, DARKER, GLASS_COL, RING6, RING8, SCRATCH_OLD, bucketOf, bx, clothLook, cy, enamelLook, fc, frameOf, ironLook, litterLook, mugOf, plateOf, strokesOn, tinLook, woodLook, type Fr, type L3,
} from "./cabinRoomGeometry.js";
import { roomShellOf, type RoofUnder } from "./cabinRoomShell.js";
import { roomOf } from "./cabinRoomGeometry.js";

const WALL = 0.1;
const DOOR_W = 0.85;
const LEAF_SET = 0.04;
const TOP5: readonly boolean[] = [true, true, true, true, true, false];
const SIDES: readonly boolean[] = [true, true, true, true, false, false];

type Rect = readonly [number, number, number, number];

/** The floor's and the walls' free places, from the plan. */
class Layout {
  readonly iw: number;
  readonly id: number;
  readonly rects: Rect[] = [];
  /** The wall items' footprints and heights, for what hangs. */
  readonly tall: Rect[] = [];
  /** Wall runs claimed: wall index and the range along it. */
  readonly claims: [number, number, number][] = [];
  readonly hingeS: number;
  readonly hingeSgn: number;
  readonly hingeF: number;
  constructor(readonly c: Cx, readonly room: RoomPlan) {
    this.iw = c.hw - WALL;
    this.id = c.hd - WALL;
    this.hingeSgn = (c.p.hash >>> 17) & 1 ? 1 : -1;
    this.hingeS = this.hingeSgn * (DOOR_W / 2 - 0.01);
    this.hingeF = c.hd - LEAF_SET;
    for (const it of room.items) {
      if (ROOM_KIND_ONTOP[it.kind] === true) continue;
      const fp = itemFootprint(it);
      this.rects.push([fp.s0 - 0.04, fp.s1 + 0.04, fp.f0 - 0.04, fp.f1 + 0.04]);
      if (ROOM_KIND_WALL[it.kind] === true || (ROOM_KIND_H[it.kind] as number) >= 120 || it.kind === ROOM_STOVE) this.tall.push([fp.s0 - 0.15, fp.s1 + 0.15, fp.f0 - 0.15, fp.f1 + 0.15]);
    }
  }
  /** Whether a floor footprint of half sizes `hs`, `hf` at `(s, f)` is clear of the walls, the plan's things, the clear way, the doorway, the door's sweep and (if `high`) the window's view, and of what has been put. */
  ok(s: number, f: number, hs: number, hf: number, high: boolean): boolean {
    const { iw, id } = this;
    const s0 = s - hs;
    const s1 = s + hs;
    const f0 = f - hf;
    const f1 = f + hf;
    if (s0 < -iw + 0.02 || s1 > iw - 0.02 || f0 < -id + 0.02 || f1 > id - 0.02) return false;
    if (s0 < 0.5 && s1 > -0.5 && f1 > -0.5) return false;
    if (s0 < 1.1 && s1 > -1.1 && f1 > id - 0.65) return false;
    // The sweep: from the hinge across the doorway, and 0.9 m in.
    const a = Math.min(this.hingeS, this.hingeS - this.hingeSgn * 0.95);
    const b = Math.max(this.hingeS, this.hingeS - this.hingeSgn * 0.95);
    if (s0 < b && s1 > a && f1 > this.hingeF - 0.95) return false;
    if (high && s * this.c.p.windowSide + hs > iw - 0.95 && f0 < 0.6 && f1 > -0.6) return false;
    for (const r of this.rects) if (s0 < r[1] && s1 > r[0] && f0 < r[3] && f1 > r[2]) return false;
    return true;
  }
  /** The place nearest `(ts, tf)` (with a jitter) on a grid of 10 cm, taken: null where there is none. */
  put(hs: number, hf: number, ts: number, tf: number, salt: number, high = false, spread = 0.3): [number, number] | null {
    let best = Infinity;
    let bs = 0;
    let bf = 0;
    const hash = this.c.p.hash;
    for (let s = -this.iw; s <= this.iw; s += 0.1) {
      for (let f = -this.id; f <= this.id; f += 0.1) {
        const d = (s - ts) * (s - ts) + (f - tf) * (f - tf) + spread * hash01(hash, salt * 977 + Math.round(s * 10) * 61 + Math.round(f * 10));
        if (d >= best) continue;
        if (!this.ok(s, f, hs, hf, high)) continue;
        best = d;
        bs = s;
        bf = f;
      }
    }
    if (best === Infinity) return null;
    this.rects.push([bs - hs - 0.03, bs + hs + 0.03, bf - hf - 0.03, bf + hf + 0.03]);
    return [bs, bf];
  }
  /**
   * A place on a wall (0 the back, 1 and 2 the sides at `s = -iw` and `+iw`; never the front, the window's run, nor a wall's run beside a plan thing that hangs or stands tall): the frame at the wall's face looking into the room, centred on
   * the run, which is `width` wide.
   */
  wall(width: number, salt: number, depth = 0.3): Fr | null {
    const { c, iw, id } = this;
    const k0 = Math.floor(hash01(c.p.hash, salt) * 3);
    for (let w = 0; w < 3; w++) {
      const wi = (k0 + w) % 3;
      const len = wi === 0 ? iw : id;
      const win = wi !== 0 && (wi === 1 ? -1 : 1) === c.p.windowSide;
      const cands: number[] = [];
      for (let t = -len + width / 2 + 0.15; t <= len - width / 2 - 0.15 + 1e-9; t += 0.1) cands.push(t);
      const startK = Math.floor(hash01(c.p.hash, salt + 7 + w) * Math.max(1, cands.length));
      for (let q = 0; q < cands.length; q++) {
        const along = cands[(startK + q) % cands.length] as number;
        const a0 = along - width / 2;
        const a1 = along + width / 2;
        if (win && a1 > -0.65 && a0 < 0.65) continue;
        if (wi !== 0 && a1 > id - 0.8) continue;
        let clash = false;
        for (const cl of this.claims) if (cl[0] === wi && a0 < cl[2] + 0.1 && a1 > cl[1] - 0.1) clash = true;
        for (const r of this.tall) {
          const near = wi === 0 ? r[2] < -id + depth + 0.1 && r[1] > a0 && r[0] < a1 : (wi === 1 ? r[0] < -iw + depth + 0.1 : r[1] > iw - depth - 0.1) && r[3] > a0 && r[2] < a1;
          if (near) clash = true;
        }
        if (clash) continue;
        this.claims.push([wi, a0, a1]);
        const it: RoomItem = wi === 0 ? { kind: 0, s: along, f: -id + 0.005, turn: 0, state: 0 } : { kind: 0, s: wi === 1 ? -iw + 0.005 : iw - 0.005, f: along, turn: wi === 1 ? 1 : 3, state: 0 };
        return frameOf(this.c, it, 700 + salt, false);
      }
    }
    return null;
  }
}

function clothRgb(id: number): Rgb {
  return BLANKETS[id % BLANKETS.length] as Rgb;
}

// ---------------------------------------------------------------------------------------------------------------- the small things

const POT: Rgb = [0.1, 0.1, 0.1];

function rugOf(f: Fr, kicked: boolean, seed: number): void {
  const hw = 0.3;
  const hl = 0.45;
  const y = 0.012;
  const main = clothLook(clothRgb(seed), seed);
  const band = clothLook(clothRgb(seed + 1), seed + 1);
  const mid = clothLook([0.36, 0.32, 0.26], seed + 2);
  const rect = (x0: number, x1: number, z0: number, z1: number, lk: Look, yy: number, cut: boolean): void => {
    const pts: L3[] = [[x0, z0, yy], [x1, z0, yy], [x1, z1, yy], [x0, z1, yy]];
    if (cut) pts.splice(2, 1, [x1, z1 - 0.2, yy], [x1 - 0.2, z1, yy]);
    fc(f, pts, [0, 0, 1], lk);
  };
  rect(-hw, hw, -hl, hl, main, y, kicked);
  rect(-hw + 0.05, hw - 0.05, -hl + 0.05, hl - 0.05, band, y + 0.003, false);
  rect(-hw + 0.11, hw - 0.11, -hl + 0.11, hl - 0.11, mid, y + 0.006, false);
  if (kicked) {
    // The corner thrown up and back: its underside shows.
    fc(f, [[hw, hl - 0.2, y], [hw - 0.2, hl, y], [hw - 0.1, hl - 0.1, 0.08]], [0, 0, 1], main);
    fc(f, [[hw - 0.2, hl, y], [hw, hl - 0.2, y], [hw - 0.1, hl - 0.1, 0.08]], [0, 0, -1], [0.15, 0.12, 0.09]);
  }
}

function shelfBoard(f: Fr, x0: number, x1: number, y: number, depth: number, look: Look): void {
  bx(f, x0, x1, 0.0, depth, y, y + 0.025, look, [true, true, true, true, true, true]);
  for (const x of [x0 + 0.06, x1 - 0.06]) bx(f, x - 0.012, x + 0.012, 0.0, depth * 0.8, y - 0.1, y, look, SIDES);
}

function lyingBucket(f: Fr, x: number, z: number): void {
  // On its side, its mouth toward +x: eight sides about the x axis.
  const iron = ironLook(f.id);
  const r0 = 0.11;
  const r1 = 0.14;
  const ring = RING8;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i] as readonly [number, number];
    const b = ring[(i + 1) % ring.length] as readonly [number, number];
    fc(f, [[x - 0.15, z + a[0] * r0, r0 + a[1] * r0], [x - 0.15, z + b[0] * r0, r0 + b[1] * r0], [x + 0.15, z + b[0] * r1, r1 + b[1] * r1], [x + 0.15, z + a[0] * r1, r1 + a[1] * r1]], [0, a[0] + b[0], a[1] + b[1]], iron);
  }
  fc(f, ring.map((q): L3 => [x + 0.15, z + q[0] * r1, r1 + q[1] * r1]), [1, 0, 0], DARKER);
}

function slippersOf(f: Fr): void {
  const lk = clothLook([0.3, 0.2, 0.2], f.id);
  for (const x of [-0.07, 0.07]) {
    bx(f, x - 0.045, x + 0.045, -0.11, 0.1, 0, 0.025, lk, TOP5);
    bx(f, x - 0.04, x + 0.04, 0.0, 0.1, 0.025, 0.06, lk, TOP5);
  }
}

function candleOf(f: Fr, x: number, z: number, y: number, tall: number): void {
  const saucer = enamelLook([0.5, 0.5, 0.46], f.id);
  cy(f, x, z, y, y + 0.012, 0.055, 0.045, RING6, saucer, [0.4, 0.38, 0.33]);
  cy(f, x, z, y + 0.012, y + 0.012 + tall, 0.016, 0.014, RING6, [0.62, 0.58, 0.46], [0.66, 0.62, 0.5]);
  bx(f, x - 0.002, x + 0.002, z - 0.002, z + 0.002, y + 0.012 + tall, y + 0.012 + tall + 0.012, [0.04, 0.03, 0.03], TOP5);
}

function panOf(f: Fr, x: number, y: number): void {
  const iron = ironLook(f.id);
  const pts: L3[] = RING8.map((q): L3 => [x + q[0] * 0.11, 0.03, y + q[1] * 0.11 - 0.2]);
  fc(f, pts, [0, 1, 0], iron);
  bx(f, x - 0.012, x + 0.012, 0.015, 0.04, y - 0.1, y + 0.08, iron, SIDES);
}

function towelOf(f: Fr, x: number, y: number): void {
  const lk = clothLook([0.46, 0.44, 0.38], f.id);
  fc(f, [[x - 0.13, 0.035, y], [x + 0.13, 0.035, y], [x + 0.14, 0.04, y - 0.5], [x - 0.14, 0.04, y - 0.5]], [0, 1, 0], lk);
  bx(f, x - 0.13, x + 0.13, 0.02, 0.04, y - 0.03, y, lk, TOP5);
}

function hooksOf(f: Fr, x: number, hasPan: boolean, hasTowel: boolean): void {
  const wood = woodLook(f.id, 0.95);
  bx(f, x - 0.4, x + 0.4, 0, 0.02, 1.6, 1.68, wood, TOP5);
  for (const dx of [-0.3, 0, 0.3]) bx(f, x + dx - 0.008, x + dx + 0.008, 0.02, 0.06, 1.62, 1.64, wood, TOP5);
  if (hasPan) panOf(f, x - 0.3, 1.63);
  if (hasTowel) towelOf(f, x + 0.3, 1.6);
}

function wallShelfOf(f: Fr, x: number, story: number, seed: number): void {
  const wood = woodLook(f.id);
  shelfBoard(f, x - 0.45, x + 0.45, 1.25, 0.2, wood);
  const y = 1.275;
  const ena = enamelLook([0.5, 0.5, 0.46], f.id);
  const jar = (dx: number, col: Rgb, h: number): void => {
    cy(f, x + dx, 0.1, y, y + h, 0.04, 0.04, RING6, GLASS_COL, col);
    cy(f, x + dx, 0.1, y + h, y + h + 0.015, 0.036, 0.036, RING6, tinLook(seed), tinLook(seed));
  };
  if (story === 1) {
    // Half the dishes gone off it: two plates left at one end.
    cy(f, x - 0.32, 0.1, y, y + 0.025, 0.08, 0.1, RING6, ena, [0.22, 0.2, 0.17]);
    jar(0.05, [0.3, 0.24, 0.12], 0.12);
    return;
  }
  for (let k = 0; k < 3; k++) cy(f, x - 0.34, 0.1, y + k * 0.025, y + (k + 1) * 0.025, 0.08, 0.1, RING6, ena, [0.22, 0.2, 0.17]);
  jar(-0.1, [0.3, 0.24, 0.12], 0.13);
  jar(0.02, [0.26, 0.1, 0.08], 0.11);
  cy(f, x + 0.16, 0.1, y, y + 0.09, 0.04, 0.045, RING6, enamelLook([0.4, 0.46, 0.5], seed), DARKER);
  if (story !== 0) candleOf(f, x + 0.33, 0.1, y, 0.05);
}

function nestOf(f: Fr, x: number): void {
  const twig = litterLook(f.id + 9);
  cy(f, x, 0.1, 1.275, 1.325, 0.06, 0.09, RING8, twig, [0.08, 0.06, 0.04]);
  cy(f, x, 0.1, 1.325, 1.33, 0.09, 0.07, RING8, twig, null);
}

function broomOf(f: Fr, lean: number): void {
  // Its straw head on the floor, its handle leaning up against the wall behind (`lean` metres toward it).
  const wood = woodLook(f.id, 0.9);
  bx(f, -0.1, 0.1, -0.05, 0.05, 0, 0.2, [0.34, 0.27, 0.14], TOP5);
  fc(f, [[-0.012, 0, 0.2], [0.012, 0, 0.2], [0.012, -lean, 1.5], [-0.012, -lean, 1.5]], [0, 1, 0], wood);
  fc(f, [[-0.012, 0, 0.2], [-0.012, -lean, 1.5], [0.012, -lean, 1.5], [0.012, 0, 0.2]], [0, -1, 0], wood);
}

function standOf(f: Fr, withBasin: boolean): void {
  const wood = woodLook(f.id);
  bx(f, -0.2, 0.2, -0.2, 0.2, 0.7, 0.73, wood, ALLF);
  for (const [x, z] of [[-0.17, -0.17], [0.17, -0.17], [-0.17, 0.17], [0.17, 0.17]] as const) bx(f, x - 0.02, x + 0.02, z - 0.02, z + 0.02, 0, 0.7, wood, SIDES);
  if (withBasin) {
    const e = enamelLook([0.5, 0.5, 0.46], f.id);
    cy(f, 0, 0, 0.73, 0.82, 0.14, 0.18, RING8, e, [0.16, 0.2, 0.22]);
  }
}
const ALLF: readonly boolean[] = [true, true, true, true, true, true];

function drawerOf(f: Fr): void {
  const wood = woodLook(f.id, 0.9);
  bx(f, -0.25, 0.25, -0.17, -0.15, 0, 0.12, wood, TOP5);
  bx(f, -0.25, 0.25, 0.15, 0.17, 0, 0.12, wood, TOP5);
  bx(f, -0.25, -0.23, -0.15, 0.15, 0, 0.12, wood, TOP5);
  bx(f, 0.23, 0.25, -0.15, 0.15, 0, 0.12, wood, TOP5);
  bx(f, -0.23, 0.23, -0.15, 0.15, 0, 0.01, wood, TOP5);
}

function clothScraps(f: Fr, seed: number): void {
  const cl = clothLook(clothRgb(seed + 2), seed);
  fc(f, [[-0.1, -0.08, 0.014], [0.05, -0.1, 0.014], [0.12, 0.04, 0.014], [-0.04, 0.1, 0.014]], [0, 0, 1], cl);
  fc(f, [[0.14, 0.1, 0.014], [0.26, 0.06, 0.014], [0.24, 0.2, 0.014]], [0, 0, 1], clothLook(clothRgb(seed + 3), seed));
}

function spoonOf(f: Fr): void {
  const tin = tinLook(f.id);
  bx(f, -0.012, 0.012, -0.08, 0.06, 0, 0.008, tin, TOP5);
  cy(f, 0, 0.09, 0, 0.012, 0.03, 0.03, RING6, tin, [0.22, 0.22, 0.2]);
}

function tinOf(f: Fr): void {
  const tin = tinLook(f.id + 3);
  cy(f, 0, 0, 0, 0.09, 0.04, 0.04, RING6, tin, tin);
}

function upsideDownPlate(f: Fr): void {
  const e = enamelLook([0.5, 0.5, 0.46], f.id);
  cy(f, 0, 0, 0, 0.03, 0.1, 0.07, RING6, e, e);
}

function woodStack(f: Fr): void {
  // Split logs in two rows, ends toward the room.
  const wood = woodLook(f.id, 1.15);
  const end: Rgb = [0.34, 0.26, 0.17];
  for (let row = 0; row < 3; row++) {
    for (let k = 0; k < 4 - (row === 2 ? 1 : 0); k++) {
      const x = -0.2 + k * 0.11 + (row === 2 ? 0.055 : 0);
      cy(f, x, 0, row * 0.1, row * 0.1 + 0.1, 0.05, 0.05, RING6, wood, end);
    }
  }
}

function ropeOf(f: Fr): void {
  const rope = clothLook([0.38, 0.32, 0.2], f.id);
  cy(f, 0, 0, 0, 0.05, 0.16, 0.16, RING8, rope, null);
  cy(f, 0, 0, 0.05, 0.1, 0.16, 0.14, RING8, rope, [0.2, 0.17, 0.11]);
  cy(f, 0, 0, 0.03, 0.08, 0.06, 0.06, RING8, [0.1, 0.08, 0.06], null);
}

function tarpOf(f: Fr): void {
  const t = clothLook([0.2, 0.28, 0.3], f.id);
  for (let k = 0; k < 3; k++) bx(f, -0.3 + k * 0.01, 0.3 - k * 0.01, -0.2, 0.2, k * 0.045, (k + 1) * 0.045, t, TOP5);
}

function ladderOf(f: Fr, lean: number): void {
  // Leaning against the wall behind it: the rails run from the floor up to 1.9 m, `lean` metres toward the wall.
  const wood = woodLook(f.id, 1.05);
  for (const x of [-0.2, 0.2]) {
    fc(f, [[x - 0.025, 0, 0], [x + 0.025, 0, 0], [x + 0.025, -lean, 1.9], [x - 0.025, -lean, 1.9]], [0, 1, 0.15], wood);
    fc(f, [[x - 0.025, 0, 0], [x - 0.025, -lean, 1.9], [x + 0.025, -lean, 1.9], [x + 0.025, 0, 0]], [0, -1, -0.15], wood);
  }
  for (let k = 0; k < 6; k++) {
    const y = 0.25 + k * 0.3;
    const z = (-lean * y) / 1.9;
    bx(f, -0.2, 0.2, z, z + 0.03, y, y + 0.03, wood, TOP5);
  }
}

function webOf(c: Cx, cs: number, cf: number, df: number, yTop: number): void {
  // A thin pale triangle in an upper corner, in the plane of the side wall: one leg along the eave, one down the corner.
  const web: Rgb = [0.5, 0.5, 0.47];
  c.face([[cs, cf, yTop], [cs, cf + df, yTop], [cs, cf, yTop - 0.45]], [-Math.sign(cs), 0, 0], web, { both: true });
}

function patch(c: Cx, s: number, f: number, rs: number, rf: number, col: Rgb | Look, y: number, seed: number, n = 7): void {
  const pts: L3[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * 6.2831853;
    const k = 0.8 + 0.2 * hash01(seed, 20 + i);
    pts.push([s + Math.cos(a) * rs * k, f + Math.sin(a) * rf * k, y]);
  }
  c.face(pts, [0, 0, 1], col);
}

// ---------------------------------------------------------------------------------------------------------------- the story's things

function table(room: RoomPlan): RoomItem | null {
  for (const it of room.items) if (it.kind === ROOM_TABLE) return it;
  return null;
}

/** Draws what a room has beside its plan's things. */
export function roomDressOf(c: Cx, room: RoomPlan, roof: RoofUnder): void {
  const story = room.story;
  const hash = c.p.hash;
  const L = new Layout(c, room);
  const lived = story === 0 || story === 1 || story === 4;
  const turnOf = (t: number): 0 | 1 | 2 | 3 => (t & 3) as 0 | 1 | 2 | 3;
  const at = (s: number, f: number, turn: number, salt: number): Fr => frameOf(c, { kind: 0, s, f, turn: turnOf(turn), state: 0 }, 800 + salt, false);
  const id = L.id;
  const iw = L.iw;
  // The rug, beside the way in.
  if (lived) {
    const sd = hash01(hash, 1) < 0.5 ? 1 : -1;
    const p = L.put(0.3, 0.45, sd * 0.95, id - 1.3, 1) ?? L.put(0.3, 0.45, -sd * 0.95, id - 1.3, 2);
    if (p !== null) rugOf(at(p[0], p[1], 0, 1), story === 1, hash & 255);
  }
  if (story === 0) {
    const t = table(room);
    if (t !== null) {
      // A second mug and a short candle on its top, at the first places clear of what the plan stands there.
      const fp = itemFootprint(t);
      const cand: [number, number][] = [];
      for (let ds = -0.45; ds <= 0.451; ds += 0.1) for (let df = -0.25; df <= 0.251; df += 0.1) cand.push([t.s + ds, t.f + df]);
      const mine: [number, number][] = [];
      const off = hash % cand.length;
      for (let k = 0; k < cand.length && mine.length < 2; k++) {
        const sp = cand[(k * 3 + off) % cand.length] as [number, number];
        if (sp[0] < fp.s0 + 0.08 || sp[0] > fp.s1 - 0.08 || sp[1] < fp.f0 + 0.08 || sp[1] > fp.f1 - 0.08) continue;
        let clash = false;
        for (const o of room.items) if (ROOM_KIND_ONTOP[o.kind] === true && Math.hypot(o.s - sp[0], o.f - sp[1]) < 0.22) clash = true;
        for (const o of mine) if (Math.hypot(o[0] - sp[0], o[1] - sp[1]) < 0.22) clash = true;
        if (clash) continue;
        mine.push(sp);
        const fr = frameOf(c, { kind: 0, s: sp[0], f: sp[1], turn: turnOf(hash >>> 4), state: 75 }, 900 + k, true);
        if (mine.length === 1) mugOf(fr);
        else candleOf(fr, 0, 0, 0, 0.04);
      }
    }
    const cot = room.items.find((o) => o.kind === ROOM_COT);
    if (cot !== undefined) {
      const fp = itemFootprint(cot);
      const p = L.put(0.12, 0.08, (fp.s0 + fp.s1) / 2 + (cot.s > 0 ? -0.8 : 0.8), (fp.f0 + fp.f1) / 2 + 0.7, 3);
      if (p !== null) slippersOf(at(p[0], p[1], hash >>> 6, 3));
    }
  }
  if (lived) {
    // A basin on a stand and a bucket.
    const bs = L.put(0.25, 0.25, (hash & 1 ? 1 : -1) * (iw - 0.4), -id * 0.2, 4);
    if (bs !== null) {
      standOf(at(bs[0], bs[1], 0, 4), true);
      const bk = L.put(0.15, 0.15, bs[0] + (bs[0] > 0 ? -0.35 : 0.35), bs[1], 5);
      if (bk !== null) {
        if (story === 1) lyingBucket(at(bk[0], bk[1], 0, 5), 0, 0);
        else bucketOf(at(bk[0], bk[1], 0, 5));
      }
    }
    // A broom in a back corner.
    const bm = L.put(0.12, 0.12, (hash & 2 ? 1 : -1) * (iw - 0.2), -id + 0.15, 6, true);
    if (bm !== null) {
      broomOf(at(bm[0], bm[1], 0, 6), Math.min(0.4, bm[1] + id - 0.02));
    }
    // Wall: a shelf with dishes, hooks with a pan and towel.
    const sh = L.wall(0.95, 7);
    if (sh !== null) wallShelfOf(sh, 0, story, hash & 1023);
    const hk = L.wall(0.85, 8);
    if (hk !== null) hooksOf(hk, 0, true, true);
    if (story === 1) {
      // Dishes on the floor under the shelf, one plate upside down; the drawer emptied.
      const dp = L.put(0.12, 0.12, 0, 0.3, 9);
      if (dp !== null) upsideDownPlate(at(dp[0], dp[1], 0, 9));
      const d2 = L.put(0.1, 0.1, (dp?.[0] ?? 0) + 0.3, (dp?.[1] ?? 0) + 0.1, 10);
      if (d2 !== null) plateOf(at(d2[0], d2[1], 0, 10));
      const dw = L.put(0.3, 0.25, -1.0, -id * 0.4, 11);
      if (dw !== null) {
        const fr = at(dw[0], dw[1], hash >>> 8, 11);
        drawerOf(fr);
        clothScraps(fr, hash);
        const sp = L.put(0.1, 0.1, dw[0] + 0.1, dw[1] + 0.45, 12);
        if (sp !== null) spoonOf(at(sp[0], sp[1], hash >>> 9, 12));
        const tn = L.put(0.06, 0.06, dw[0] - 0.4, dw[1] + 0.3, 13);
        if (tn !== null) tinOf(at(tn[0], tn[1], 0, 13));
      }
    }
  }
  if (story === 0) {
    const stove = room.items.find((o) => o.kind === ROOM_STOVE);
    if (stove !== undefined) {
      const fp = itemFootprint(stove);
      const toward = stove.s > 0 ? -1 : 1;
      const p = L.put(0.25, 0.15, (fp.s0 + fp.s1) / 2 + toward * 0.5, (fp.f0 + fp.f1) / 2, 14);
      if (p !== null) woodStack(at(p[0], p[1], 0, 14));
    }
  }
  if (story === 2) {
    // The roof's sheathing hanging in a strip on one slope, off the clear way.
    const sg = hash & 1 ? 1 : -1;
    const fa = -id + 0.5 + hash01(hash, 30) * (id * 0.7);
    const grey: Look = { layer: "planks_weathered", tint: [1.5, 1.45, 1.4], colour: [0.26, 0.24, 0.21], wear: 0.5, kind: "grime", shift: hash01(hash, 31) };
    const s0 = sg * (iw * 0.75);
    const y0 = roof.bottom(s0, fa);
    c.face([[s0, fa, y0], [s0, fa + 0.9, roof.bottom(s0, fa + 0.9)], [s0 - sg * 0.25, fa + 0.95, roof.bottom(s0, fa + 0.9) - 0.5], [s0 - sg * 0.2, fa + 0.05, y0 - 0.6]], [-sg, 0, -1], grey, { both: true });
    c.face([[s0, fa + 0.45, y0], [s0 - sg * 0.1, fa + 0.45, y0 - 0.3], [s0 - sg * 0.1, fa + 0.55, y0 - 0.3], [s0, fa + 0.55, y0]], [0, 0, -1], grey, { both: true });
    // The rotted patch: dark, flat, drawn only.
    const rp = L.put(0.45, 0.35, sg * -0.9, -id * 0.45, 20);
    if (rp !== null) patch(c, rp[0], rp[1], 0.4, 0.3, [0.02, 0.016, 0.012], c.floor + 0.007, hash);
    // Leaf drifts and cobwebs.
    for (let k = 0; k < 2; k++) {
      const lp = L.put(0.28, 0.28, (k === 0 ? -1 : 1) * (iw - 0.3), (k === 0 ? 1 : -1) * (id - 0.5), 21 + k);
      if (lp !== null) {
        const look = litterLook(hash + k);
        const fr = at(lp[0], lp[1], 0, 21 + k);
        for (let q = 0; q < 3; q++) patch(c, lp[0] + (hash01(hash, 40 + q + k * 5) - 0.5) * 0.3, lp[1] + (hash01(hash, 50 + q + k * 5) - 0.5) * 0.3, 0.1, 0.1, look, c.floor + 0.012 + 0.003 * q, hash + q * 7 + k, 6);
        void fr;
      }
    }
    const sh = L.wall(0.9, 24);
    if (sh !== null) {
      const wood = woodLook(sh.id, 0.8);
      shelfBoard(sh, -0.45, 0.45, 1.25, 0.2, wood);
      nestOf(sh, -0.1);
    }
    const top = c.eave - 0.08;
    const e = 0.5;
    const c1 = hash & 1 ? 1 : -1;
    webOf(c, c1 * (iw - 0.017), id - 0.017, -e, top);
    webOf(c, -c1 * (iw - 0.017), -id + 0.017, e, top);
  }
  if (story === 3) {
    // Worn bare boards under the chair where feet rested, and an older fainter block of strokes low on another wall.
    const ch = room.items.find((o) => o.kind === ROOM_CHAIR);
    if (ch !== undefined) patch(c, ch.s, ch.f, 0.38, 0.3, { layer: "planks_weathered", tint: [2.9, 2.5, 2.1], colour: [0.32, 0.26, 0.2], wear: 0.05, kind: "grime", shift: 0.3 }, c.floor + 0.008, hash, 8);
    const win = c.p.windowSide;
    strokesOn(c, win * iw, win, 0.55, id - 0.1, c.floor + 0.32, 0.2, 3, 30 + (hash & 7), 7, SCRATCH_OLD);
  }
  if (story === 4) {
    // A second wall of hung shelves, full; a crate stacked on the plan's; rope, a tarpaulin, a ladder.
    const hs = L.wall(1.2, 40, 0.34);
    if (hs !== null) {
      const f = hs;
      const wood = woodLook(f.id);
      const tin = tinLook(f.id);
      const jarCol: readonly Rgb[] = [[0.3, 0.24, 0.12], [0.26, 0.1, 0.08], [0.18, 0.22, 0.12]];
      for (const y of [1.05, 1.5]) {
        shelfBoard(f, -0.58, 0.58, y, 0.28, wood);
        let x = -0.5;
        for (let k = 0; k < 6 && x < 0.5; k++) {
          const h = hash01(hash, (y > 1.2 ? 20 : 10) + k);
          const jar = h > 0.5;
          const r = jar ? 0.04 : 0.035;
          if (jar) {
            cy(f, x + r, 0.12, y + 0.025, y + 0.15, r, r, RING6, GLASS_COL, jarCol[k % 3] as Rgb);
            cy(f, x + r, 0.12, y + 0.15, y + 0.165, r * 0.9, r * 0.9, RING6, tin, tin);
          } else cy(f, x + r, 0.12, y + 0.025, y + 0.025 + 0.07 + 0.04 * h, r, r, RING6, tin, tin);
          x += 2 * r + 0.07 + 0.05 * hash01(hash, k + 3);
        }
      }
    }
    const crates = room.items.filter((o) => o.kind === ROOM_CRATE);
    for (const cr of crates) {
      const fr = frameOf(c, { kind: 20, s: cr.s, f: cr.f, turn: cr.turn, state: 45 }, 960, true);
      const hasTop = room.items.some((o) => ROOM_KIND_ONTOP[o.kind] === true && Math.hypot(o.s - cr.s, o.f - cr.f) < 0.15);
      if (hasTop) continue;
      const wood = woodLook(fr.id, 1.05);
      bx(fr, -0.17, 0.17, -0.17, 0.17, 0, 0.32, wood, TOP5);
      break;
    }
    const rp = L.put(0.2, 0.2, hash & 1 ? 0.9 : -0.9, id * 0.5, 41);
    if (rp !== null) ropeOf(at(rp[0], rp[1], 0, 41));
    const tp = L.put(0.32, 0.22, hash & 2 ? 1.0 : -1.0, -id * 0.2, 42);
    if (tp !== null) tarpOf(at(tp[0], tp[1], hash >>> 3, 42));
    const lp = L.put(0.22, 0.17, (hash & 4 ? 1 : -1) * (iw - 0.35), -id + 0.2, 43, true);
    if (lp !== null) ladderOf(at(lp[0], lp[1], 0, 43), Math.min(0.3, lp[1] + id - 0.02));
  }
}

/** The room's whole drawing: the shell's inside, then what the plan stands in it, then the details. */
export function roomDressedOf(c: Cx, room: RoomPlan, roof: RoofUnder): void {
  roomShellOf(c, room, roof);
  roomOf(c, room);
  roomDressOf(c, room, roof);
}

void POT;
