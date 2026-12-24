/**
 * The Sextons' pose: the live game's `animate().pose` (`wood/figures.ts`) and its root (`wood/view.ts`: scale 1.35, rising from 6 m under the ground over 0.82 s of
 * `age`, `rotation.y = PI - facing`) written out as world matrices, ready for thin instances (column-major, 16 floats a matrix). The numbers are the live ones;
 * only the coordinates differ.
 *
 * Coordinates. The live game is three.js (right-handed) and puts a Sexton at (x, ground, -z) of the rules' point (x, z). The rebuild's engine is left-handed
 * and uses the rules' x and z as its own, so the same scene is the live one with its z negated. Every matrix here is `F * live`, F being that negation, so the
 * creature looks as the live one does from the same place (its local left and right come out mirrored in the engine's axes, which is the same picture). With
 * yaw `theta = PI - facing` the root's columns are x = 1.35 (cos t, 0, sin t), y = 1.35 (0, 1, 0), z = 1.35 (sin t, 0, -cos t) and its place is (x, ground - 6 rise, z);
 * so the creature's front (+z of its own frame) points along (sin facing, cos facing) in the rules, `facing` being the rules' `atan2(dx, dz)` (the hunt steps
 * `x += sin facing, z += cos facing`): facing PI/2 faces +x. As the matrices are mirrors (determinant -1), the parts' triangle winding has to be treated as the live
 * (right-handed) one seen mirrored: the renderer's concern, not this module's.
 *
 * The live retreat (a Sexton sinking back into the ground when the hunt ends) does not exist in the rules: the rise is from `age` only.
 * `body` is root * body; `head` is body * translate(HEAD_AT) * rotation(head) * scale(HEAD_SCALE); the legs' `upper`, `lower` and `hand` are children of the root
 * (not of the body). The leg order is `LEG_SIDE`, `LEG_PAIR`: the order of `sextonParts().legs`. Pure, and nothing is allocated per call.
 */
import { HEAD_AT, HEAD_SCALE } from "./sexton.js";

/** The live root's scale. */
export const SEXTON_SCALE = 1.35;
/** Metres under the ground a Sexton starts, and the seconds of `age` it takes to come up. */
export const RISE_DEPTH = 6;
export const RISE_SECONDS = 0.82;
/** The six legs, in the order of `sextonParts().legs`: side -1 then 1, pair -1, 0, 1 within each. */
export const LEG_SIDE = [-1, -1, -1, 1, 1, 1] as const;
export const LEG_PAIR = [-1, 0, 1, -1, 0, 1] as const;

export type SextonFrame = {
  root: Float32Array;
  body: Float32Array;
  head: Float32Array;
  /** Six matrices each, in leg order. */
  upper: Float32Array;
  lower: Float32Array;
  hand: Float32Array;
};

export const newSextonFrame = (): SextonFrame => ({
  root: new Float32Array(16),
  body: new Float32Array(16),
  head: new Float32Array(16),
  upper: new Float32Array(96),
  lower: new Float32Array(96),
  hand: new Float32Array(96),
});

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// Scratch, made once: the engine root, the body in root space, a part in root space.
const ROOT = new Float64Array(16),
  BODY = new Float64Array(16),
  PART = new Float64Array(16),
  WORLD = new Float64Array(16),
  SOCKET = new Float64Array(3),
  JOINT = new Float64Array(3),
  FOOT = new Float64Array(3);

/** `out[o..o+16] = a * b`, column-major. */
function mul(out: Float32Array, o: number, a: Float64Array, b: Float64Array): void {
  for (let c = 0; c < 4; c++)
    for (let r = 0; r < 4; r++)
      out[o + c * 4 + r] = a[r]! * b[c * 4]! + a[4 + r]! * b[c * 4 + 1]! + a[8 + r]! * b[c * 4 + 2]! + a[12 + r]! * b[c * 4 + 3]!;
}

/** `m` = translate(x, y, z) * Euler XYZ (three's order, `Rx * Ry * Rz`) * uniform scale `s`. */
function euler(m: Float64Array, x: number, y: number, z: number, rx: number, ry: number, rz: number, s: number): void {
  const a = Math.cos(rx), b = Math.sin(rx), c = Math.cos(ry), d = Math.sin(ry), e = Math.cos(rz), f = Math.sin(rz);
  const ae = a * e, af = a * f, be = b * e, bf = b * f;
  m[0] = c * e * s; m[1] = (af + be * d) * s; m[2] = (bf - ae * d) * s; m[3] = 0;
  m[4] = -c * f * s; m[5] = (ae - bf * d) * s; m[6] = (be + af * d) * s; m[7] = 0;
  m[8] = d * s; m[9] = -b * c * s; m[10] = a * c * s; m[11] = 0;
  m[12] = x; m[13] = y; m[14] = z; m[15] = 1;
}

/** `m` = the live `span`: translate(a) * the turn of +y onto b - a * scale y by |b - a|. */
function span(m: Float64Array, a: Float64Array, b: Float64Array): void {
  const dx0 = b[0]! - a[0]!, dy0 = b[1]! - a[1]!, dz0 = b[2]! - a[2]!;
  const len = Math.hypot(dx0, dy0, dz0);
  const dx = dx0 / len, dy = dy0 / len, dz = dz0 / len;
  // Rodrigues: I + K + K^2 / (1 + dy), K the cross product with (+y x d); straight down is a half turn about z (as three picks).
  if (dy < -1 + 1e-9) {
    m[0] = -1; m[1] = 0; m[2] = 0; m[4] = 0; m[5] = -len; m[6] = 0; m[8] = 0; m[9] = 0; m[10] = 1;
  } else {
    const k = 1 / (1 + dy);
    m[0] = 1 - k * dx * dx; m[1] = -dx; m[2] = -k * dx * dz;
    m[4] = dx * len; m[5] = dy * len; m[6] = dz * len;
    m[8] = -k * dx * dz; m[9] = -dz; m[10] = 1 - k * dz * dz;
  }
  m[3] = 0; m[7] = 0; m[11] = 0;
  m[12] = a[0]!; m[13] = a[1]!; m[14] = a[2]!; m[15] = 1;
}

/**
 * Writes the pose of one Sexton at `at` (the rules' point, its facing and its age in seconds), at time `t` (the live passes `time + 1.71 * i` for Sexton i) and
 * having walked `stride` metres, over a floor of height `ground(x, z)`; returns `out`.
 */
export function poseSexton(
  at: { x: number; z: number; facing: number; age: number },
  t: number,
  stride: number,
  ground: (x: number, z: number) => number,
  out: SextonFrame,
): SextonFrame {
  const s = SEXTON_SCALE;
  const rise = 1 - smooth(0, RISE_SECONDS, at.age);
  const theta = Math.PI - at.facing,
    cos = Math.cos(theta),
    sin = Math.sin(theta);
  const floor = ground(at.x, at.z);
  ROOT[0] = s * cos; ROOT[1] = 0; ROOT[2] = s * sin; ROOT[3] = 0;
  ROOT[4] = 0; ROOT[5] = s; ROOT[6] = 0; ROOT[7] = 0;
  ROOT[8] = s * sin; ROOT[9] = 0; ROOT[10] = -s * cos; ROOT[11] = 0;
  ROOT[12] = at.x; ROOT[13] = floor - RISE_DEPTH * rise; ROOT[14] = at.z; ROOT[15] = 1;
  for (let i = 0; i < 16; i++) out.root[i] = ROOT[i]!;

  const cycle = stride / (s * 2.66);
  const sway = Math.sin(cycle * Math.PI * 2);
  euler(BODY, 0.085 * sway, 2.29 + 0.067 * Math.cos(4 * Math.PI * cycle), 0, -0.09 + 0.03 * sway, 0.435 + 0.11 * Math.sin(t * 0.9), -0.07 * sway, 1);
  mul(out.body, 0, ROOT, BODY);
  // The head, in the body's frame, then the body's, then the root's.
  euler(PART, HEAD_AT[0], HEAD_AT[1], HEAD_AT[2], 0.49 + 0.105 * Math.sin(2.07 * t), 0.29 + 0.26 * Math.sin(t * 0.81), -0.015 + 0.14 * Math.sin(t * 0.65), HEAD_SCALE);
  mul(out.head, 0, ROOT, BODY);
  for (let i = 0; i < 16; i++) WORLD[i] = out.head[i]!;
  mul(out.head, 0, WORLD, PART);

  for (let n = 0; n < 6; n++) {
    const side = LEG_SIDE[n]!, pair = LEG_PAIR[n]!;
    const phase = (cycle + 1 + (side < 0 ? 0.5 : 0) + pair * 0.36) % 1;
    const lift = Math.max(0, -Math.sin(phase * Math.PI * 2));
    const swing = phase < 0.5 ? 0.665 - 2.66 * phase : 0.665 * Math.cos(phase * Math.PI * 2);
    const sx = 0.39 * side, sy = -0.19 + pair * 0.24, sz = pair * 0.56;
    SOCKET[0] = BODY[0]! * sx + BODY[4]! * sy + BODY[8]! * sz + BODY[12]!;
    SOCKET[1] = BODY[1]! * sx + BODY[5]! * sy + BODY[9]! * sz + BODY[13]!;
    SOCKET[2] = BODY[2]! * sx + BODY[6]! * sy + BODY[10]! * sz + BODY[14]!;
    JOINT[0] = side * (1.34 + 0.19 * pair + 0.18 * lift + 0.094 * sway);
    JOINT[1] = 1.155 + 0.185 * pair + 0.29 * lift - 0.07 * side * sway;
    JOINT[2] = pair * 1.07 - 0.41 + 0.48 * swing;
    FOOT[0] = side * (0.876 + 0.205 * pair);
    FOOT[1] = 0.28 * lift;
    FOOT[2] = 1.54 * pair + swing;
    const x = at.x + s * (cos * FOOT[0] + sin * FOOT[2]);
    const z = at.z + s * (sin * FOOT[0] - cos * FOOT[2]);
    FOOT[1] += (ground(x, z) - floor) / s;
    span(PART, SOCKET, JOINT);
    mul(out.upper, n * 16, ROOT, PART);
    span(PART, JOINT, FOOT);
    mul(out.lower, n * 16, ROOT, PART);
    // The hand: at the foot, turned about y by 0.48 * side.
    euler(PART, FOOT[0]!, FOOT[1]!, FOOT[2]!, 0, 0.48 * side, 0, 1);
    mul(out.hand, n * 16, ROOT, PART);
  }
  return out;
}
