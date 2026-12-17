import { machinery, pursue, toolHint } from "./pursuit.js";
import type { Descent } from "../../../sim/forest/descent.js";
import type { InsideRoom } from "../../../sim/inside/rooms.js";
import { MINE_WORDS as W } from "./words.js";

export const IDLE = 0,
  REVEAL = 1,
  FETCH = 2,
  TURN = 3,
  RETURN = 4,
  RIDE = 5,
  GRAB = 6;
export const GEAR_BACK = 16,
  GEAR_SIDE = 0.87,
  SOCKET = 1.83;
export const SHAFT = -54,
  RISE = 36,
  IMPACT = 1.03;
const START_BACK = 44,
  REACH = 2.6;
const stride = [3.0, 2.7, 3.1, 2.9];
const interval = [1.06, 0.91, 1.08, 0.98];

export const RACE = {
  phase: IDLE,
  time: 0,
  elapsed: 0,
  gap: 0,
  pulse: 0,
  distance: 0,
  dawn: 0,
  escape: false,
  beat: -1,
  cue: -1,
  light: 1,
  calm: false,
  firstYaw: 0,
  firstPitch: 0,
  yaw: 0,
  pitch: 0,
  zoom: 1,
  roll: 0,
  x: 0,
  y: 0,
  z: 0,
  camera: false,
  dark: 0,
  rise: 0,
  stage: false,
  monster: false,
  mx: 0,
  my: 0,
  mz: 0,
  ms: 0,
  md: 0,
  step: 0,
  grabBack: 0,
  grabSide: 0,
  fall: 0,
  gateDrop: 0,
  changed: false,
  carrierGuest: false,
  waiting: false,
  rang: false,
  vented: false,
  braked: false,
  bait: 0,
  steam: 0,
  delay: 0,
  lastS: 0,
  peerS: 0,
  goalS: 0,
  goalD: 0,
  memory: 0,
  exposed: 0,
  relief: 0,
  retry: false,
  done: false,
};

export function resetRace(): void {
  const r = RACE;
  r.gap = r.fall = r.gateDrop = 0;
  r.changed = r.carrierGuest = r.waiting = r.rang = r.vented = r.braked = false;
  r.bait = r.steam = r.delay = r.memory = r.exposed = r.relief = 0;
  r.lastS = r.peerS = r.goalS = r.goalD = 0;
  r.phase = IDLE;
  r.time = r.elapsed = r.dark = r.roll = r.rise = r.step = 0;
  r.beat = r.cue = -1;
  r.pulse = r.distance = r.dawn = 0;
  r.escape = false;
  r.light = r.zoom = 1;
  r.monster = r.camera = r.stage = r.done = r.retry = false;
}

function cut(phase: number, yaw: number, pitch: number): void {
  const r = RACE;
  r.phase = phase;
  r.time = 0;
  r.firstYaw = r.yaw = yaw;
  r.firstPitch = r.pitch = pitch;
}

export function startRace(yaw: number, pitch: number, calm: boolean, repaired = false): void {
  resetRace();
  RACE.calm = calm;
  RACE.escape = !repaired;
  cut(repaired ? RIDE : REVEAL, yaw, pitch);
  RACE.cue = repaired ? -1 : 10;
}

export function racing(): boolean {
  return RACE.phase === FETCH || RACE.phase === RETURN;
}

// The race uses the last rail run in chamber coordinates. Sight lines,
// reach and the monster's footing follow the generated ramp on every seed.
export function stepRace(
  work: Descent,
  room: InsideRoom,
  at: Float64Array,
  eye: { yaw: number; pitch: number },
  dt: number,
  press: boolean,
  other?: Float64Array,
  partnerPress?: Float64Array | null,
  stance = 0,
  partnerStance = 0,
  companion?: Float64Array,
): string | null {
  const r = RACE;
  const s = at[0]!,
    d = at[1]!;
  const yaw = eye.yaw,
    pitch = eye.pitch;
  const q = work.landings[3]!;
  // Each run has a floor, ramp and landing. Only the final ramp
  // connects the gear and the cage, so use its local grade directly.
  const ramp = work.floors[work.floors.length - 2]!;
  if (ramp.kind !== "ramp") throw Error("missing lift ramp");
  const f = work.finale;
  const slope = f ? 0 : (ramp.y0 - ramp.y1) / (ramp.s1 - ramp.s0);
  const back = q.s - s,
    side = d - q.d;
  const left = Math.atan2(-room.tx, -room.tz),
    right = Math.atan2(room.tx, room.tz);
  const base = room.floorY + q.y;
  r.time += dt;
  const t = f && r.phase === REVEAL ? r.time * 0.7 : r.time;
  const gearBack = f ? q.s - f.gear.s : GEAR_BACK;
  const gearSide = f ? f.gear.d - q.d : GEAR_SIDE;
  const startBack = f ? q.s - 124.5 : START_BACK;
  if (f) machinery(f, r);
  const pickup = (press && nearGear(at, q, work)) || (partnerPress && nearGear(partnerPress, q, work));
  const install = (press && nearSocket(at, q)) || (partnerPress && nearSocket(partnerPress, q));
  // Accumulate the shot locally so the frame loop keeps fractional
  // angles unboxed even when V8 disables function inlining.
  let blackout = -1;
  let target = 0,
    tilt = 0,
    blend = -1,
    pan = 0,
    sweep = 0,
    lower = 0;
  if (r.phase === REVEAL) {
    const a = 0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, Math.max(0, t / 1.04))),
      b = 0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, Math.max(0, (t - 1.02) / 1.37)));
    const dist = Math.sqrt((gearBack - back) ** 2 + (gearSide - side) ** 2);
    const drop = 1.6 - slope * Math.max(0, ramp.s1 - q.s + gearBack) - 0.84;
    const socket = right + Math.atan2(side, SOCKET + back);
    const gear = left + Math.atan2(gearSide - side, gearBack - back);
    pan = 0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, Math.max(0, (t - 1.25) / 1.23)));
    target = socket;
    tilt = Math.atan2(0.42, SOCKET + back);
    blend = a;
    sweep = Math.atan2(Math.sin(gear - socket), Math.cos(gear - socket)) * pan;
    lower = Math.atan2(drop, dist);
    r.zoom =
      1 -
      0.33 * a * (1 - b) -
      (r.calm ? 0.5 : 0.74) *
        (0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, Math.max(0, (t - 2) / 0.82)))) *
        (1 - (0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, Math.max(0, (t - 5.11) / 0.86)))));
    // The player sees two advances before getting control of the run.
    const gap = t - 3.62;
    blackout = Math.min(Math.abs(gap), Math.abs(gap - 0.86), Math.abs(gap - 1.72));
    const beat = gap < 0 ? -1 : gap < 0.86 ? 0 : gap < 1.72 ? 1 : 2;
    if (beat > r.beat) {
      r.monster = true;
      r.beat = beat;
      r.ms = q.s - startBack + beat * (f ? 3 : 4);
      r.md = f ? q.d : q.d + (beat === 1 ? 0.26 : -0.32);
      r.cue = 13;
    }
    const lift = 0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, Math.max(0, (t - 3.24) / 0.67)));
    const align = 0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, Math.max(0, (t - 5.4) / 0.6)));
    sweep -= Math.atan2(gearSide - side, gearBack - back) * lift;
    sweep += Math.atan2(-side, startBack - back) * lift * (1 - align);
    lower = lower * (1 - lift) - (0.055 + slope * 0.65) * lift * (1 - align);
    if (t >= 6) {
      r.zoom = 1;
      cut(FETCH, left, 0);
    }
  } else if (r.phase === TURN) {
    target = right + Math.atan2(side, SOCKET + back);
    blend = 0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, Math.max(0, t / 0.73)));
    if (t >= 0.73) cut(RETURN, target, 0);
  } else if (f && racing()) {
    // The remote body remains a boarding constraint even while its tab
    // is paused. Only live bodies attract attention or take damage.
    const mate = companion ?? other;
    if (!mate) r.carrierGuest = false;
    pursue(f, r, at, other, dt, press, partnerPress, stance, partnerStance, mate);
    blackout = r.gap;
    if (r.exposed > 0 && r.cue < 0 && r.exposed <= dt) r.cue = 14;
    r.waiting = !!mate && ((mate[0]! - q.s) ** 2 + (mate[1]! - q.d) ** 2 > 3.8 ** 2 || (s - q.s) ** 2 + (d - q.d) ** 2 > 3.8 ** 2);
    if (r.exposed > 0.53 + r.relief * 0.075) {
      cut(GRAB, yaw, pitch);
      r.grabBack = s - r.ms;
      r.grabSide = r.md - d;
      r.light = 0.14;
      r.cue = 14;
    } else if (pickup && r.phase === FETCH) {
      cut(RETURN, yaw, pitch);
      r.changed = true;
      r.exposed = 0;
      r.delay = 1;
      r.carrierGuest = !!partnerPress && nearGear(partnerPress, q, work);
      r.memory = 4;
      r.goalS = f.gear.s;
      r.goalD = f.gear.d;
      r.cue = 19;
    } else if (
      install &&
      r.phase === RETURN &&
      !r.waiting &&
      (r.carrierGuest ? partnerPress && nearSocket(partnerPress, q) : press && nearSocket(at, q))
    ) {
      cut(RIDE, yaw, pitch);
      r.monster = false;
      r.light = 1;
      r.cue = 15;
    }
  } else if (racing()) {
    r.elapsed += dt;
    // Footing drives capture. Staying by the gear is riskier than
    // retreating to the lift. The scripted turn freezes the pursuit.
    r.pulse += dt;
    const period = interval[r.beat % interval.length]!;
    if (r.pulse >= period) {
      r.pulse -= period;
      // Longer bounds once it reaches the open floor of the hall.
      const bound = q.s - r.ms < GEAR_BACK + 3 ? 1.5 : 1;
      r.ms = Math.min(Math.min(s, other?.[0] ?? s) - 2.4, r.ms + bound * stride[r.beat % stride.length]!);
      r.beat++;
      r.md = other && other[0]! - r.ms < 3 ? other[1]! : s - r.ms < 3 ? d : q.d + (r.beat & 1 ? 0.26 : -0.32);
      r.cue = s - r.ms < 4 ? 14 : 13;
    }
    const gap = Math.min(r.beat === 2 ? 1 : r.pulse, interval[r.beat % interval.length]! - r.pulse);
    blackout = gap;
    if (
      (s - r.ms) ** 2 + (d - r.md) ** 2 <= REACH ** 2 ||
      (other && (other[0]! - r.ms) ** 2 + (other[1]! - r.md) ** 2 <= REACH ** 2)
    ) {
      cut(GRAB, yaw, pitch);
      r.grabBack = Math.max(2.4, s - r.ms);
      r.grabSide = Math.max(-0.32, Math.min(0.32, r.md - d));
      r.light = 0.14;
      r.cue = 14;
    } else if (pickup && r.phase === FETCH) {
      cut(TURN, yaw, pitch);
      r.cue = 15;
    } else if (install && r.phase === RETURN) {
      cut(RIDE, yaw, pitch);
      r.monster = false;
      r.light = 1;
      r.cue = 15;
    }
  } else if (r.phase === GRAB) {
    // Snap towards the real figure before it lunges into the full-frame cut.
    const reach = 0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, Math.max(0, (t - 0.47) / 0.54)));
    if (f) {
      const scale = 1 + reach * (2 / Math.max(0.01, Math.hypot(r.grabBack, r.grabSide)) - 1);
      r.ms = s - r.grabBack * scale;
      r.md = d + r.grabSide * scale;
    } else {
      r.ms = s - r.grabBack + (r.grabBack - 2) * reach;
      r.md = d + r.grabSide * (1 - reach);
    }
    r.light = 0.17 + 0.83 * (0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, Math.max(0, t / 0.27))));
    target = left + Math.atan2(r.md - d, s - r.ms);
    tilt = -0.98 - 0.24 * reach;
    blend = 0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, Math.max(0, t / 0.52)));
    r.zoom = 1 - 0.28 * reach;
    r.roll = r.calm ? 0 : -0.16 * reach;
    if (t >= IMPACT && !r.step) {
      r.step = 1;
      r.cue = 5;
    }
    // Black out the 3D view underneath the close cut. The pattern and
    // reduced-motion fade would otherwise expose the inside of the mesh.
    r.dark = t >= IMPACT ? 1 : 0;
    r.retry = t >= 3.32;
  } else if (r.phase === RIDE) {
    if (t >= 0.67 && !r.step) {
      r.step = 1;
      r.cue = 10;
    }
    const board = 0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, Math.max(0, (t - 0.48) / 1.05)));
    r.camera = true;
    r.x = room.ox + room.tx * (s + (back + 2.7) * board) - room.nx * (d - side * board);
    r.z = room.oz + room.tz * (s + (back + 2.7) * board) - room.nz * (d - side * board);
    r.y = base + 1.6 + 0.16 * board;
    target = right + Math.atan2(side, SOCKET + back);
    tilt = 0.26;
    blend = 0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, Math.max(0, t / 0.49)));
    r.dark =
      (0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, Math.max(0, (t - 0.73) / 0.58)))) *
      (1 - (0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, Math.max(0, (t - 1.6) / 0.67)))));
    if (t >= 1.5) {
      r.stage = true;
      r.rise = RISE * (0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, Math.max(0, (t - 2) / 6.6))));
      r.y += SHAFT + r.rise;
      r.yaw = left + (r.calm ? 0 : 0.11 * Math.sin((t - 1.5) * 0.76));
      r.pitch =
        -0.08 -
        1.12 * (0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, Math.max(0, (t - 1.5) / 3.4)))) +
        0.82 * (0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, Math.max(0, (t - 6.7) / 2.6))));
      r.roll = r.calm ? 0 : 0.014 * Math.sin(11 * t) * Math.exp(-0.42 * (t - 1.5));
      if (t >= 7.88 && r.step === 1) {
        r.cue = 10;
        r.step = 2;
      }
    }
    if (r.escape) {
      const u = Math.min(1, Math.max(0, (t - 5.9) / 3.55));
      r.dawn = u * u * (3 - 2 * u);
    }
    r.done = t >= 10.1;
  }
  // Keep fractional timing in the frame loop, including reduced flash.
  if (blackout >= 0 && r.phase !== GRAB && r.phase !== RIDE) {
    const x = Math.min(1, blackout / (r.calm ? 0.38 : 0.21));
    r.light = 1 - (r.calm ? 0.32 : 0.94) * (1 - x * x * (3 - 2 * x));
  }
  if (blend >= 0 && !r.stage && !racing()) {
    const delta = target - r.firstYaw;
    r.yaw = r.firstYaw + Math.atan2(Math.sin(delta), Math.cos(delta)) * blend + sweep;
    const pitchNow = r.firstPitch + (tilt - r.firstPitch) * blend;
    r.pitch = pitchNow + (lower - pitchNow) * pan;
  }
  if (r.monster) {
    r.distance = Math.sqrt((s - r.ms) ** 2 + (d - r.md) ** 2);
    r.mx = room.ox + room.tx * r.ms - room.nx * r.md;
    r.mz = room.oz + room.tz * r.ms - room.nz * r.md;
    r.my = base + slope * Math.max(0, ramp.s1 - r.ms);
  }
  return raceHint(work, at);
}
function nearGear(at: Float64Array, q: { s: number; d: number }, work: Descent) {
  const g = work.finale?.gear;
  if (g) return (g.s - at[0]!) ** 2 + (g.d - at[1]!) ** 2 < 1.75 ** 2;
  return (q.s - at[0]! - GEAR_BACK) ** 2 + (at[1]! - q.d - GEAR_SIDE) ** 2 < 1.75 ** 2;
}
function nearSocket(at: Float64Array, q: { s: number; d: number }) {
  return (q.s - at[0]! + SOCKET) ** 2 + (at[1]! - q.d) ** 2 < 2.45 ** 2;
}
export function raceHint(work: Descent, at: Float64Array, guest = false) {
  const r = RACE,
    q = work.landings[3]!;
  if (r.phase === REVEAL && r.time < 1.83) return W.missing;
  if (r.phase === FETCH && nearGear(at, q, work)) return W.take;
  if (r.phase === RETURN && nearSocket(at, q)) return work.finale && (r.waiting || r.carrierGuest !== guest) ? W.gather : W.fit;
  if (work.finale && r.phase === RETURN) {
    const tool = toolHint(work.finale, r, at);
    if (tool) return tool;
    if (r.time < 3) return W.openRail;
  }
  if (r.phase === FETCH || r.phase === REVEAL) return W.fetch;
  if (r.phase === TURN || r.phase === RETURN) return W.run;
  return null;
}
