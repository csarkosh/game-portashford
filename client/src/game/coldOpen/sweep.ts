/**
 * The sweep: the opening's one camera move, from her eye at the end of the pier up over the town to home, a hold there, and back into her
 * eye facing home, with no cut anywhere along it. Pure: it reads the dock, home, the skyline and the ground, and draws nothing. The
 * cold open's renderer part writes its pose (`creatureParts.ts`'s `shot`, while `Stage.sweep` is set).
 *
 * - **The way** is two legs of a centripetal Catmull-Rom spline. The way out runs through her eye, a point `RISE_BACK` behind her and
 *   `RISE_SIDE` to one side, `homeUp` over her eye (the rise: over her shoulder, the dock and the town in front), two points on the line
 *   from the dock to home `high` over the ground (over the town: the second `ARRIVE_RUN` short of the hold), and the hold. `high` is low
 *   enough that the town reads through the fog as it passes under: in the scene's air a wall more than about 80 m off takes the fog's colour,
 *   and from 30 m up a building stands within 50 m (slant) in the middle of the frame for most of the way over the town (`sweep.test.ts`
 *   measures it over the worlds the tests name; from 70 m it was almost never). The hold stands
 *   `homeOut` from what she looks at on the house (`home.aim`), on the dock's side, and `homeUp` over it: from there the house is seen
 *   from the side she comes from, with no turn about. The way back runs from the hold through a point half way, `homeUp` over the ground,
 *   and a point `NEAR_IN` inland of her and `NEAR_UP` over her eye, into her eye. Where the way out from the rise's end to the hold would
 *   come within `roofClear` over a roof (the skyline's buildings, raised to their eaves) or `groundClear` of the ground, its points are
 *   lifted until it does not; the way back is lifted clear of the roofs, and of the ground as far as its half way point.
 * - **The speed** is eased by length along the way (a table of `SEG_SAMPLES` lengths a spline segment): the way out in three parts (the
 *   rise, over the town, the arrival), each a cubic in length from its start to its end, starting and stopping at no speed, with the
 *   speed matched at the joins; the hold still; the way back one smoothstep in length.
 * - **The times** are `SWEEP`'s, but for over the town and the way back: each is its `SWEEP` time, or longer where that would step more
 *   than `STEP_MOST` in 1/120 s or turn the view faster than `TURN_MOST`, in steps of `LENGTHEN` up to `LONGEST`. Towns differ by hundreds
 *   of metres between the dock and home, so a far home takes the longer.
 * - **The look** starts on the look it is handed (`from`, the town look), turns over the rise to straight on along the dock-to-home line
 *   and `AHEAD_DOWN` down, eases from there onto home's aim over the second half of over the town and the arrival, is on home's aim
 *   through the hold, and stays on it on the way back, so its last frame faces home from her eye exactly: the player's own view, handed
 *   over with no jump. Yaw and pitch are the engine's (`lookSteer.ts`'s `aimAt`: yaw 0 faces +z and grows toward +x, a positive pitch
 *   looks down); the yaw is kept near the dock-to-home bearing, so it never jumps by a turn.
 *
 * `eye` is her eye's height in the world at the dock start (what she stands on, the player's half height and the eye over it), so the
 * pose at the start and the end is the player's own camera. The beam starts its fade at `beamAt`, the arrival's start.
 */
import type { GroundField } from "@csarkosh/engine/sim/ground";
import type { DockStart } from "./dock.js";
import type { Home } from "./home.js";
import { LOOK_PITCH_LIMIT, type LookTarget } from "./lookSteer.js";
import { sightBlocked, type Skyline } from "./skyline.js";

/** The sweep's starting times (seconds), heights and distances (metres) and its fastest turn (degrees a second). */
export const SWEEP = Object.freeze({ rise: 2.5, over: 4, arrive: 1.5, hold: 1.5, back: 2.5, high: 30, homeUp: 25, homeOut: 20, roofClear: 8, groundClear: 10, turnMost: 60 });

/** A camera's place and look: the engine's yaw and pitch, radians. */
export type CameraPose = { x: number; y: number; z: number; yaw: number; pitch: number };

/** The seconds of each part of the sweep in one town: `rise`, `arrive` and `hold` are `SWEEP`'s; `over` and `back` at least `SWEEP`'s. */
export type SweepPhases = { readonly rise: number; readonly over: number; readonly arrive: number; readonly hold: number; readonly back: number };

/** One town's sweep: its length along the way (metres), its seconds, when the beam starts its fade, and its parts' seconds. */
export type SweepPath = { readonly length: number; readonly seconds: number; readonly beamAt: number; readonly phases: SweepPhases };

/** How far down the look is over the town, radians: the ground ahead in the middle of the frame (50 m ahead from 30 m up), the horizon still in its top. */
const AHEAD_DOWN = (35 * Math.PI) / 180;
/** The rise's end: how far behind her and to her side, metres. */
const RISE_BACK = 12;
const RISE_SIDE = 4;
/** How far short of the hold, along the ground, the over the town ends and the arrival starts, metres. */
const ARRIVE_RUN = 70;
/** The way back's last point before her eye: how far inland of her and how far over her eye, metres. */
const NEAR_IN = 30;
const NEAR_UP = 6;
/** The lengths kept a spline segment, for easing by length. */
const SEG_SAMPLES = 64;
/** The points a segment is checked at for the clearances, and the margin the lifting keeps over them, metres. */
const CHECK_SAMPLES = 128;
const CLEAR_MARGIN = 1;
/** How far a roof too near lifts the points each round, metres, and the most rounds. */
const LIFT_STEP = 2;
const LIFT_ROUNDS = 80;
/** The frame the bars are kept at, seconds; the most a frame steps, metres; the fastest turn, radians a second (each a little under the bar). */
const FRAME = 1 / 120;
const STEP_MOST = 1.9;
const TURN_MOST = ((SWEEP.turnMost - 3) * Math.PI) / 180;
/** How much longer over the town or the way back is tried each time, and the longest either may be, seconds. */
const LENGTHEN = 0.1;
const LONGEST = 12;

type Vec = { x: number; y: number; z: number };

/** A leg of the way: its points with a phantom at each end (x, y, z each), its segments, and the length along it at each of its samples. */
type Leg = { readonly c: Float64Array; readonly segs: number; readonly table: Float64Array };

/** One part in time: from `t0` for `T` seconds, along the leg from `s0` for `L` metres, at speeds `v0` and `v1` at its ends. */
type Part = { t0: number; T: number; s0: number; L: number; v0: number; v1: number };

type Sweep = SweepPath & {
  length: number;
  seconds: number;
  beamAt: number;
  phases: { rise: number; over: number; arrive: number; hold: number; back: number };
  readonly out: Leg;
  readonly home: Leg;
  /** The way out's parts (the rise, over the town, the arrival) and the way back's one. */
  readonly outParts: [Part, Part, Part];
  readonly backPart: Part;
  readonly hold: Vec;
  readonly aim: Vec;
  /** The dock-to-home bearing the yaw is kept near, and the start look's yaw from it and its pitch. */
  readonly base: number;
  readonly fromOff: number;
  readonly fromPitch: number;
};

/** The signed angle from `a` to `b`, in (-pi, pi]. */
function shortWay(a: number, b: number): number {
  return Math.atan2(Math.sin(b - a), Math.cos(b - a));
}

const smooth = (u: number): number => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u));

/** The leg through `pts`, with a phantom at each end mirrored through its end point. */
function legOf(pts: readonly Vec[]): Leg {
  const m = pts.length;
  const c = new Float64Array((m + 2) * 3);
  pts.forEach((p, i) => {
    c[(i + 1) * 3] = p.x;
    c[(i + 1) * 3 + 1] = p.y;
    c[(i + 1) * 3 + 2] = p.z;
  });
  for (let k = 0; k < 3; k++) {
    c[k] = 2 * (c[3 + k] as number) - (c[6 + k] as number);
    c[(m + 1) * 3 + k] = 2 * (c[m * 3 + k] as number) - (c[(m - 1) * 3 + k] as number);
  }
  const segs = m - 1;
  const table = new Float64Array(segs * SEG_SAMPLES + 1);
  const at = { x: 0, y: 0, z: 0 };
  let px = c[3] as number, py = c[4] as number, pz = c[5] as number;
  for (let i = 1; i < table.length; i++) {
    legAt(c, segs, i / SEG_SAMPLES, at);
    table[i] = (table[i - 1] as number) + Math.hypot(at.x - px, at.y - py, at.z - pz);
    px = at.x;
    py = at.y;
    pz = at.z;
  }
  return { c, segs, table };
}

/** The knot gap between two points of `c` (their distance's square root: the centripetal spline). */
function gap(c: Float64Array, a: number, b: number): number {
  return Math.sqrt(Math.hypot((c[b * 3] as number) - (c[a * 3] as number), (c[b * 3 + 1] as number) - (c[a * 3 + 1] as number), (c[b * 3 + 2] as number) - (c[a * 3 + 2] as number))) || 1e-9;
}

/** The point at `g` along a leg (0 its start, one a segment), by the Barry and Goldman pyramid. Fills and returns `out`. */
function legAt(c: Float64Array, segs: number, g: number, out: Vec): Vec {
  const k = Math.min(segs - 1, Math.max(0, Math.floor(g)));
  const u = Math.min(1, Math.max(0, g - k));
  // Points k..k+3 of `c` are the segment's four: the phantom-padded points before, at its ends and after.
  const t1 = gap(c, k, k + 1);
  const t2 = t1 + gap(c, k + 1, k + 2);
  const t3 = t2 + gap(c, k + 2, k + 3);
  const t = t1 + u * (t2 - t1);
  for (let a = 0; a < 3; a++) {
    const p0 = c[k * 3 + a] as number, p1 = c[(k + 1) * 3 + a] as number, p2 = c[(k + 2) * 3 + a] as number, p3 = c[(k + 3) * 3 + a] as number;
    const a1 = ((t1 - t) * p0 + t * p1) / t1;
    const a2 = ((t2 - t) * p1 + (t - t1) * p2) / (t2 - t1);
    const a3 = ((t3 - t) * p2 + (t - t2) * p3) / (t3 - t2);
    const b1 = ((t2 - t) * a1 + t * a2) / t2;
    const b2 = ((t3 - t) * a2 + (t - t1) * a3) / (t3 - t1);
    const v = ((t2 - t) * b1 + (t - t1) * b2) / (t2 - t1);
    if (a === 0) out.x = v;
    else if (a === 1) out.y = v;
    else out.z = v;
  }
  return out;
}

/** The point `s` metres along a leg (clamped), by its table. Fills and returns `out`. */
function legAlong(leg: Leg, s: number, out: Vec): Vec {
  const t = leg.table;
  const last = t.length - 1;
  if (s <= 0) return legAt(leg.c, leg.segs, 0, out);
  if (s >= (t[last] as number)) return legAt(leg.c, leg.segs, leg.segs, out);
  let lo = 0;
  let hi = last;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if ((t[mid] as number) <= s) lo = mid;
    else hi = mid;
  }
  const a = t[lo] as number;
  const b = t[hi] as number;
  const f = b > a ? (s - a) / (b - a) : 0;
  return legAt(leg.c, leg.segs, (lo + f) / SEG_SAMPLES, out);
}

/** The length along a leg at the end of segment `k`. */
const lengthTo = (leg: Leg, k: number): number => leg.table[k * SEG_SAMPLES] as number;

/** The length along a part at `t`: a cubic from its start to its end with its end speeds (no speed at a stop). */
function partAlong(p: Part, t: number): number {
  const u = p.T > 0 ? Math.min(1, Math.max(0, (t - p.t0) / p.T)) : 1;
  const u2 = u * u;
  const u3 = u2 * u;
  return p.s0 + p.L * (3 * u2 - 2 * u3) + p.v0 * p.T * (u3 - 2 * u2 + u) + p.v1 * p.T * (u3 - u2);
}

/** The speed at a join of two parts of these mean speeds: their mean, held to twice the slower so neither part ever runs backwards. */
const joinSpeed = (a: number, b: number): number => Math.min((a + b) / 2, 2 * Math.min(a, b));

/**
 * Lift the points of `pts` that `liftable` allows until the segments `checked` keep clear: `roofClear` (and `CLEAR_MARGIN`) over any roof,
 * and, on the segments `grounded` names, `groundClear` (and the margin) over the ground. Changes `pts` in place.
 */
function lift(pts: Vec[], liftable: readonly boolean[], checked: readonly number[], grounded: readonly number[], sky: Skyline, ground: Pick<GroundField, "heightAt">): void {
  const at = { x: 0, y: 0, z: 0 };
  const need = new Float64Array(pts.length - 1);
  for (let round = 0; round < LIFT_ROUNDS; round++) {
    const { c, segs } = legOf(pts);
    let any = false;
    need.fill(0);
    for (const k of checked) {
      for (let i = 0; i <= CHECK_SAMPLES; i++) {
        legAt(c, segs, k + i / CHECK_SAMPLES, at);
        let deficit = 0;
        if (sightBlocked(sky, at.x, at.y, at.z, at.x, at.y - SWEEP.roofClear - CLEAR_MARGIN, at.z)) deficit = LIFT_STEP;
        if (grounded.includes(k)) deficit = Math.max(deficit, SWEEP.groundClear + CLEAR_MARGIN - (at.y - ground.heightAt(at.x, at.z)));
        if (deficit > 0) need[k] = Math.max(need[k] as number, deficit);
      }
    }
    for (let k = 0; k < need.length; k++) {
      const d = need[k] as number;
      if (d <= 0) continue;
      for (const j of [k, k + 1]) {
        if (!liftable[j]) continue;
        pts[j] = { x: pts[j]!.x, y: pts[j]!.y + d, z: pts[j]!.z };
        any = true;
      }
    }
    if (!any) return;
  }
}

/** Set the parts' times and speeds from the phases. */
function time(s: Sweep): void {
  const { rise, over, arrive, hold, back } = s.phases;
  const lr = lengthTo(s.out, 1);
  const lo = lengthTo(s.out, 3) - lr;
  const la = lengthTo(s.out, 4) - lr - lo;
  const j1 = joinSpeed(lr / rise, lo / over);
  const j2 = joinSpeed(lo / over, la / arrive);
  const [r, o, a] = s.outParts;
  Object.assign(r, { t0: 0, T: rise, s0: 0, L: lr, v0: 0, v1: j1 });
  Object.assign(o, { t0: rise, T: over, s0: lr, L: lo, v0: j1, v1: j2 });
  Object.assign(a, { t0: rise + over, T: arrive, s0: lr + lo, L: la, v0: j2, v1: 0 });
  const backLength = s.home.table[s.home.table.length - 1] as number;
  Object.assign(s.backPart, { t0: rise + over + arrive + hold, T: back, s0: 0, L: backLength, v0: 0, v1: 0 });
  s.seconds = rise + over + arrive + hold + back;
  s.beamAt = rise + over;
}

/** Whether every frame of 1/120 s from `t0` to `t1` steps at most `STEP_MOST` and turns at most `TURN_MOST`. */
function fits(s: Sweep, t0: number, t1: number): boolean {
  const a = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0 };
  const b = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0 };
  sweepPoseAt(s, t0, a);
  for (let t = t0; t < t1; ) {
    const next = Math.min(t1, t + FRAME);
    const dt = next - t;
    sweepPoseAt(s, next, b);
    if (Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) > (STEP_MOST * dt) / FRAME) return false;
    if (Math.abs(shortWay(a.yaw, b.yaw)) > TURN_MOST * dt || Math.abs(b.pitch - a.pitch) > TURN_MOST * dt) return false;
    a.x = b.x;
    a.y = b.y;
    a.z = b.z;
    a.yaw = b.yaw;
    a.pitch = b.pitch;
    t = next;
  }
  return true;
}

/**
 * The sweep in one town: from the dock start's eye (`eye`, its height in the world) with the look `from`, over the town to home and back,
 * clear of the skyline's roofs and the ground.
 */
export function sweepPath(dock: DockStart, home: Home, from: LookTarget, eye: number, sky: Skyline, ground: Pick<GroundField, "heightAt">): SweepPath {
  const start = { x: dock.x, y: eye, z: dock.z };
  const aim = { x: home.aim.x, y: home.aim.y, z: home.aim.z };
  const far = Math.hypot(aim.x - start.x, aim.z - start.z);
  // The dock-to-home line along the ground (inland where home stands on the dock itself), and its side.
  const dx = far > 1e-6 ? (aim.x - start.x) / far : dock.inland.x;
  const dz = far > 1e-6 ? (aim.z - start.z) / far : dock.inland.z;
  const along = (d: number, y: number): Vec => ({ x: start.x + dx * d, y, z: start.z + dz * d });
  const up = (p: Vec, h: number): Vec => ({ x: p.x, y: ground.heightAt(p.x, p.z) + h, z: p.z });

  const rise = { x: start.x - dx * RISE_BACK + dz * RISE_SIDE, y: eye + SWEEP.homeUp, z: start.z - dz * RISE_BACK - dx * RISE_SIDE };
  const holdAlong = far - SWEEP.homeOut;
  const overEnd = Math.max(holdAlong / 2, holdAlong - ARRIVE_RUN);
  const overMid = (overEnd - RISE_BACK) / 2;
  const hold0 = { x: aim.x - dx * SWEEP.homeOut, y: aim.y + SWEEP.homeUp, z: aim.z - dz * SWEEP.homeOut };
  const outPts = [start, rise, up(along(overMid, 0), SWEEP.high), up(along(overEnd, 0), SWEEP.high), hold0];
  // From the rise's end to the hold, clear of the roofs and the ground; the hold lifted only where it must be.
  lift(outPts, [false, true, true, true, true], [1, 2, 3], [1, 2, 3], sky, ground);
  const hold = outPts[4]!;
  const near = along(Math.min(NEAR_IN, far / 4), eye + NEAR_UP);
  const backPts = [hold, up({ x: (hold.x + start.x) / 2, y: 0, z: (hold.z + start.z) / 2 }, SWEEP.homeUp), near, start];
  lift(backPts, [false, true, true, false], [0, 1], [0], sky, ground);

  const out = legOf(outPts);
  const homeLeg = legOf(backPts);
  const base = Math.atan2(aim.x - start.x, aim.z - start.z);
  const blank = (): Part => ({ t0: 0, T: 0, s0: 0, L: 0, v0: 0, v1: 0 });
  const s: Sweep = {
    length: (out.table[out.table.length - 1] as number) + (homeLeg.table[homeLeg.table.length - 1] as number),
    seconds: 0,
    beamAt: 0,
    phases: { rise: SWEEP.rise, over: SWEEP.over, arrive: SWEEP.arrive, hold: SWEEP.hold, back: SWEEP.back },
    out,
    home: homeLeg,
    outParts: [blank(), blank(), blank()],
    backPart: blank(),
    hold,
    aim,
    base,
    fromOff: shortWay(base, from.yaw),
    fromPitch: from.pitch,
  };
  time(s);
  // Over the town and the way back each as long as their bars ask, and no shorter than `SWEEP`'s.
  while (s.phases.over < LONGEST && !fits(s, 0, s.phases.rise + s.phases.over + s.phases.arrive)) {
    s.phases.over += LENGTHEN;
    time(s);
  }
  while (s.phases.back < LONGEST && !fits(s, s.backPart.t0, s.seconds)) {
    s.phases.back += LENGTHEN;
    time(s);
  }
  return s;
}

/**
 * The sweep's way as places on the ground's plane, `every` metres apart along it (and its ends): out from her eye to the hold and back. What
 * the town's streamed parts are asked to hold under the loading cover (`streamedPart.ts`'s `hold`), so that nothing is built on the sweep's
 * frames. The places are where the camera passes, whatever its look.
 */
export function sweepPlaces(p: SweepPath, every: number): { x: number; z: number }[] {
  const s = p as Sweep;
  const out: { x: number; z: number }[] = [];
  const at = { x: 0, y: 0, z: 0 };
  for (const leg of [s.out, s.home]) {
    const length = leg.table[leg.table.length - 1] as number;
    const n = Math.max(1, Math.ceil(length / every));
    for (let i = leg === s.out ? 0 : 1; i <= n; i++) {
      legAlong(leg, (length * i) / n, at);
      out.push({ x: at.x, z: at.z });
    }
  }
  return out;
}

/** The sweep's seconds, from its start to her eye. */
export function sweepEnd(p: SweepPath): number {
  return p.seconds;
}

/** Writes into `out` the look at home's aim from `out`'s place, its yaw kept near `s.base`. */
function lookHome(s: Sweep, out: CameraPose): void {
  const dx = s.aim.x - out.x, dy = s.aim.y - out.y, dz = s.aim.z - out.z;
  out.yaw = s.base + shortWay(s.base, Math.atan2(dx, dz));
  out.pitch = Math.max(-LOOK_PITCH_LIMIT, Math.min(LOOK_PITCH_LIMIT, Math.atan2(-dy, Math.sqrt(dx * dx + dz * dz))));
}

/** The sweep's pose `t` seconds from its start (clamped to its start and end). Fills and returns `out`; allocates nothing. */
export function sweepPoseAt(p: SweepPath, t: number, out: CameraPose): CameraPose {
  const s = p as Sweep;
  const { rise, over, arrive, hold } = s.phases;
  const tc = Math.min(s.seconds, Math.max(0, t));
  const outEnd = rise + over + arrive;
  if (tc <= outEnd) {
    const part = tc <= rise ? s.outParts[0] : tc <= rise + over ? s.outParts[1] : s.outParts[2];
    legAlong(s.out, partAlong(part, tc), out);
  } else if (tc <= outEnd + hold) {
    out.x = s.hold.x;
    out.y = s.hold.y;
    out.z = s.hold.z;
  } else {
    legAlong(s.home, partAlong(s.backPart, tc), out);
  }
  if (tc <= rise) {
    // From the town look to straight on and down.
    const w = smooth(tc / rise);
    out.yaw = s.base + s.fromOff * (1 - w);
    out.pitch = s.fromPitch * (1 - w) + AHEAD_DOWN * w;
  } else if (tc <= outEnd) {
    // Straight on and down, eased onto home over the second half of over the town and the arrival.
    const w = smooth((tc - rise - over / 2) / (over / 2 + arrive));
    lookHome(s, out);
    out.yaw = s.base + (out.yaw - s.base) * w;
    out.pitch = AHEAD_DOWN * (1 - w) + out.pitch * w;
  } else {
    lookHome(s, out);
  }
  return out;
}
