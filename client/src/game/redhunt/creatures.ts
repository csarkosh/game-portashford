/**
 * The hunt's creatures as numbers: what the renderer draws a frame, written into buffers it made once (`creatureParts.ts` copies them to the GPU). Pure (no engine, no clock, no random): the run's `crowd` and
 * `monsters` and the render's seconds in, instance matrices and a light out; nothing is allocated per frame.
 *
 * The Sextons. Each visible one (the live `age >= 0`) is posed by `poseSexton` (`sextonPose.ts`) at `t + 1.71 i` for its slot `i`, over the flat floor (`FLAT`: the ruling is that the floor is flat). The rules' record
 * has no facing or stride, so they are kept here, a slot each, in arrays made once: the facing is the way the Sexton last moved (`atan2(dx, dz)`), and it turns to face the player once it has stood still for
 * `STILL` seconds (or at once when first seen); the stride is the distance it has walked. A new run, or a slot whose Sexton is another object, starts again. The matrices are the live ones premultiplied by a
 * z-flip (determinant -1; `sextonPose.ts`), so the parts must be drawn two-sided and lit two-sided.
 *
 * The shadows. Those within `range` of the player and in the camera's view (a bounding sphere about the figure's middle, 1 m up, against the frustum, as the live view culls them), `cap` of them at most and the near ones first, stand as the live `shadow()` figures do (`wood/view.ts`): rising from `sink` metres under the ground over `rise + delay` seconds, with `delay = 0.17 (1 + sin 13.1 i)`
 * for crowd slot `i`, after the moment this render first saw the shadow (the rules do not tell when it rose; a slot's shadow is another object after a new run), scaled `(w, shadeHeight(i), w)` with
 * `w = 0.9 + 0.16 sin 9.7 i`, leaning and turned to the player as the live pose does, in the same z-flipped frame. The eyes' instances are the shadows' own matrices with the elements the plane does not need
 * carrying the flicker: `[3]` the slot's phase, `[7]` the intensity (0.21 to 1), so the shader reads no clock.
 *
 * The light: at the visible Sexton nearest the player, 1.13 m over its root, `8 (1 - rise)`; off when none.
 */
import { CROWD_LIMIT, GRIP_DEATH, SEXTON_LIMIT } from "../../wood/world/pursuit.js";
import type { Run } from "../../wood/world/run.js";
import { newSextonFrame, poseSexton, LEG_SIDE, RISE_DEPTH, RISE_SECONDS, type SextonFrame } from "./sextonPose.js";
import type { CreatureLook } from "./night.js";

/** The live `shadeHeight` (`wood/capture.ts`), the height of the shadow in crowd slot `i`. */
export const shadeHeight = (i: number): number => 0.94 + 0.21 * Math.sin(i * 15.12);

/** Seconds a Sexton must stand still before it turns to face the player. */
export const STILL = 0.25;

/** The flat floor. */
export const FLAT = (): number => 0;

/** The Sextons' mesh parts, and the legs' (a part's instance buffer holds a matrix for each visible Sexton). */
export const LEGS = LEG_SIDE.length;

/** The camera as plain numbers (`creatureRig.ts` fills it): its place, its forward, right and up axes, and the tangents of half the vertical and half the horizontal field of view. `on` false: no culling. */
export type CreatureView = { on: boolean; x: number; y: number; z: number; fx: number; fy: number; fz: number; rx: number; ry: number; rz: number; ux: number; uy: number; uz: number; tanH: number; tanW: number };

export const newCreatureView = (): CreatureView => ({ on: false, x: 0, y: 0, z: 0, fx: 0, fy: 0, fz: 1, rx: 1, ry: 0, rz: 0, ux: 0, uy: 1, uz: 0, tanH: 1, tanW: 1 });

const NO_VIEW = newCreatureView();

/** Whether a sphere of radius `r` about (x, y, z) is wholly outside the camera's view: behind it, or past a side of its frustum (the live `frustum.intersectsSphere`, without the planes' far end). */
export function outOfView(v: CreatureView, x: number, y: number, z: number, r: number): boolean {
  if (!v.on) return false;
  const dx = x - v.x, dy = y - v.y, dz = z - v.z;
  const ahead = dx * v.fx + dy * v.fy + dz * v.fz;
  if (ahead < -r) return true;
  const across = dx * v.rx + dy * v.ry + dz * v.rz, above = dx * v.ux + dy * v.uy + dz * v.uz;
  return Math.abs(across) > ahead * v.tanW + r * Math.sqrt(1 + v.tanW * v.tanW) || Math.abs(above) > ahead * v.tanH + r * Math.sqrt(1 + v.tanH * v.tanH);
}

export type CreatureFrame = {
  /** The render's seconds this frame (the skull's veil drifts by it). */
  clock: number;
  /** Visible Sextons and shadows this frame, and the eyes (as many as the shadows). */
  sextons: number;
  shadows: number;
  /** How many of the shadows, the first in the buffers, are within `look.shadows.near` of the player (drawn with the whole figure). */
  close: number;
  /** The Sextons' instance matrices, `SEXTON_LIMIT` a buffer, the first `sextons` written. `head` is the hair's and the cranium's. */
  body: Float32Array;
  head: Float32Array;
  upper: Float32Array[];
  lower: Float32Array[];
  hand: Float32Array[];
  /** The shadows' matrices (with the slot's phase in `[3]` and the clock in `[7]`), and the eyes' (the same with the flicker in `[7]`), `CROWD_LIMIT` a buffer, the first `shadows` written. */
  bones: Float32Array;
  eyes: Float32Array;
  /** The Sexton's light: where, how strong (0 when none is near). */
  light: { x: number; y: number; z: number; intensity: number };
};

/** What is kept from one frame to the next. */
export type CreatureState = {
  run: Run | null;
  clock: number;
  seen: (object | undefined)[];
  lastX: Float64Array;
  lastZ: Float64Array;
  facing: Float64Array;
  stride: Float64Array;
  still: Float64Array;
  crowd: (object | undefined)[];
  born: Float64Array;
  /** How many slots held a shadow in the last frame. */
  known: number;
  pose: { x: number; z: number; facing: number; age: number };
  scratch: SextonFrame;
};

export const newCreatureState = (): CreatureState => ({
  run: null,
  clock: 0,
  seen: new Array<object | undefined>(SEXTON_LIMIT).fill(undefined),
  lastX: new Float64Array(SEXTON_LIMIT),
  lastZ: new Float64Array(SEXTON_LIMIT),
  facing: new Float64Array(SEXTON_LIMIT),
  stride: new Float64Array(SEXTON_LIMIT),
  still: new Float64Array(SEXTON_LIMIT),
  crowd: new Array<object | undefined>(CROWD_LIMIT).fill(undefined),
  born: new Float64Array(CROWD_LIMIT),
  known: 0,
  pose: { x: 0, z: 0, facing: 0, age: 0 },
  scratch: newSextonFrame(),
});

export const newCreatureFrame = (): CreatureFrame => ({
  clock: 0,
  sextons: 0,
  shadows: 0,
  close: 0,
  body: new Float32Array(SEXTON_LIMIT * 16),
  head: new Float32Array(SEXTON_LIMIT * 16),
  upper: Array.from({ length: LEGS }, () => new Float32Array(SEXTON_LIMIT * 16)),
  lower: Array.from({ length: LEGS }, () => new Float32Array(SEXTON_LIMIT * 16)),
  hand: Array.from({ length: LEGS }, () => new Float32Array(SEXTON_LIMIT * 16)),
  bones: new Float32Array(CROWD_LIMIT * 16),
  eyes: new Float32Array(CROWD_LIMIT * 16),
  light: { x: 0, y: 0, z: 0, intensity: 0 },
});

/** Copies one 16-float matrix of `from` (at `s`) into `to` (at `o`), with no view made. */
const copy16 = (to: Float32Array, o: number, from: Float32Array, s: number): void => {
  for (let j = 0; j < 16; j++) to[o + j] = from[s + j]!;
};
const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** The shadow in crowd slot `i` as a column-major matrix at `o` of `m`: the live pose (`wood/view.ts`) in the z-flipped frame, `F * T * Ry Rx Rz * S` (three's `YXZ`). */
export function shadowMatrix(m: Float32Array, o: number, x: number, z: number, y: number, i: number, t: number, toX: number, toZ: number): void {
  const a = 0.13 + 0.15 * Math.sin(t * 0.83 + i), c = 0.16 * Math.sin(t * 0.91 + i * 4);
  // The live yaw atan2(px - x, z - pz) in its own (z-negated) frame is, in the rules', the bearing to the player.
  const b = Math.atan2(toX - x, -(toZ - z));
  const width = 0.9 + 0.16 * Math.sin(i * 9.7), height = shadeHeight(i);
  const ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b), cc = Math.cos(c), sc = Math.sin(c);
  // R = Ry Rx Rz, rows 0 to 2; the z row is negated by the flip.
  m[o] = (cb * cc + sb * sa * sc) * width; m[o + 1] = ca * sc * width; m[o + 2] = -(-sb * cc + cb * sa * sc) * width; m[o + 3] = 0;
  m[o + 4] = (-cb * sc + sb * sa * cc) * height; m[o + 5] = ca * cc * height; m[o + 6] = -(sb * sc + cb * sa * cc) * height; m[o + 7] = 0;
  m[o + 8] = sb * ca * width; m[o + 9] = -sa * width; m[o + 10] = -(cb * ca) * width; m[o + 11] = 0;
  m[o + 12] = x; m[o + 13] = y; m[o + 14] = z; m[o + 15] = 1;
}

/** The eyes' flicker: the live `0.21 + 0.79 smoothstep(.11, .59, smoke)` with a cheap smooth noise for `smoke` (0 to 1), and no allocation. */
export function flicker(phase: number, t: number, rate: number): number {
  const u = t * rate + phase * 1.7;
  const n = 0.5 + 0.28 * Math.sin(u * 2.9 + phase) + 0.15 * Math.sin(u * 7.3 + phase * 3.1) + 0.07 * Math.sin(u * 13.7 + phase * 5.3);
  return 0.21 + 0.79 * smooth(0.11, 0.59, n);
}

/**
 * Writes the frame. `run` is the run drawn (null: nothing), `t` the render's seconds, `look` the tier's creatures. With no run, or a run that reports no Sextons and no shadows, the counts are 0 in the same call.
 * The state is the one kept between frames; `out` the buffers made once. `view` is the camera (null-equivalent: `on` false draws all in range). Returns `out`.
 */
export function writeCreatures(run: Run | null, t: number, look: CreatureLook, st: CreatureState, out: CreatureFrame, view: CreatureView = NO_VIEW): CreatureFrame {
  out.sextons = 0;
  out.shadows = 0;
  out.close = 0;
  out.clock = t;
  out.light.intensity = 0;
  const dt = Math.max(0, t - st.clock);
  st.clock = t;
  if (run !== st.run) {
    st.run = run;
    st.seen.fill(undefined);
    st.crowd.fill(undefined);
  }
  if (run === null) return out;
  const px = run.player.x, pz = run.player.z;

  // The Sextons.
  const sextons = run.monsters, nS = Math.min(sextons.length, SEXTON_LIMIT);
  let nearest = Infinity;
  for (let i = 0; i < SEXTON_LIMIT; i++) {
    const m = i < nS ? sextons[i] : undefined;
    if (m === undefined) {
      st.seen[i] = undefined;
      continue;
    }
    if (st.seen[i] !== m) {
      st.seen[i] = m;
      st.lastX[i] = m.x; st.lastZ[i] = m.z;
      st.stride[i] = 0;
      st.still[i] = STILL;
      st.facing[i] = Math.atan2(px - m.x, pz - m.z);
    }
    const dx = m.x - st.lastX[i]!, dz = m.z - st.lastZ[i]!, step = Math.hypot(dx, dz);
    if (step > 1e-9) {
      st.facing[i] = Math.atan2(dx, dz);
      st.stride[i] = st.stride[i]! + step;
      st.still[i] = 0;
    } else {
      st.still[i] = st.still[i]! + dt;
      if (st.still[i]! >= STILL) st.facing[i] = Math.atan2(px - m.x, pz - m.z);
    }
    st.lastX[i] = m.x; st.lastZ[i] = m.z;
    if (m.age < 0) continue;
    // Keep nearby light spill even when its owner is just behind the camera.
    const range = (m.x - px) ** 2 + (m.z - pz) ** 2;
    if (view.on && (range > 70 * 70 || (range > 12 * 12 && outOfView(view,m.x,2,m.z,5)))) continue;
    const n = out.sextons++;
    const at = st.pose;
    at.x = m.x; at.z = m.z; at.facing = st.facing[i]!; at.age = m.age;
    const f = poseSexton(at, t + 1.71 * i, st.stride[i]!, FLAT, st.scratch);
    const o = n * 16;
    out.body.set(f.body, o);
    out.head.set(f.head, o);
    for (let k = 0; k < LEGS; k++) {
      copy16(out.upper[k]!, o, f.upper, k * 16);
      copy16(out.lower[k]!, o, f.lower, k * 16);
      copy16(out.hand[k]!, o, f.hand, k * 16);
    }
    const rise = 1 - smooth(0, RISE_SECONDS, m.age);
    const d2 = (m.x - px) ** 2 + (m.z - pz) ** 2;
    if (d2 < nearest && look.light !== null) {
      nearest = d2;
      out.light.x = m.x; out.light.z = m.z;
      out.light.y = FLAT() - RISE_DEPTH * rise + look.light.lift;
      out.light.intensity = look.light.intensity * look.light.gain * (1 - rise);
    }
  }

  // The shadows: every slot's first sight is kept (a shadow that stands out of range keeps its age), those within range are drawn, the near ones first so that a cap takes the far.
  const crowd = run.crowd, nC = Math.min(crowd.length, CROWD_LIMIT), range2 = look.shadows.range * look.shadows.range, near2 = look.shadows.near * look.shadows.near;
  for (let i = nC; i < st.known; i++) st.crowd[i] = undefined;
  st.known = nC;
  const held = run.pulling;
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < nC; i++) {
      const a = crowd[i]!;
      if (pass === 0 && st.crowd[i] !== a) {
        st.crowd[i] = a;
        st.born[i] = t;
      }
      const d2 = (a.x - px) ** 2 + (a.z - pz) ** 2;
      if (d2 <= near2 !== (pass === 0) || out.shadows >= look.shadows.cap || d2 > range2 || outOfView(view, a.x, 1, a.z, look.shadows.radius)) continue;
      const delay = look.shadows.delay * (1 + Math.sin(i * 13.1));
      const rise = 1 - smooth(delay, look.shadows.rise + delay, t - st.born[i]!);
      const n = out.shadows++, o = n * 16;
      // The shadow that holds comes in on the player as its grip tightens.
      let ax = a.x, az = a.z;
      if (a === held && d2 > 1e-6) {
        const d = Math.sqrt(d2), k = smooth(0, GRIP_DEATH, run.exposure) * Math.max(0, d - look.shadows.lunge) / d;
        ax += (px - a.x) * k; az += (pz - a.z) * k;
      }
      shadowMatrix(out.bones, o, ax, az, FLAT() - look.shadows.sink * rise, i, t, px, pz);
      out.bones[o + 3] = i;
      out.bones[o + 7] = t;
      copy16(out.eyes, o, out.bones, o);
      out.eyes[o + 7] = flicker(i, t, look.eyes.flicker);
    }
    if (pass === 0) out.close = out.shadows;
  }
  return out;
}
