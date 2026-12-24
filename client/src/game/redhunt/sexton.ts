/**
 * The Sexton (the live game's `stalkers`, `wood/figures.ts`) as pure geometry: the same ovals, hair limbs, beaked skull and six legs, from the same `seedStream(1637)` draws in the same order.
 * Each part is kept in the frame the live group or mesh holds it in. The pose (a later module) applies, per frame and per Sexton:
 *   - body:    the body group's position (0.085 sway, 2.29 + bob, 0), rotation and the root's scale and yaw.
 *   - hair and cranium: the head group, a child of the body, at (0.139, 0.42, 0.865) scaled 1.65, then the head's own rotation.
 *   - upper, lower: the span from one joint to the next: position at the start, y scaled to the span's length, turned from +y onto it (the limb is built 1 long along +y).
 *   - hand:    the foot's position, rotated about y by 0.48 * side.
 * Nothing per-frame is baked in; the fixed head offset is not baked in either. Colours are linear light with the patina rule. The cranium carries white vertex colours and the UVs of `wood.beak.png`.
 * `"low"` keeps every second limb of both hair loops (the random draws are still made, so the legs come out the same). Pure.
 */
import { seedStream } from "../../wood/region.js";
import { Form, type Part, type V } from "./form.js";

export type { Part } from "./form.js";

export type Leg = { side: -1 | 1; pair: -1 | 0 | 1; upper: Part; lower: Part; hand: Part };
export type Sexton = { body: Part; hair: Part; cranium: Part; legs: Leg[] };

const flesh = 0x21171a,
  black = 0x070709,
  rag = 0x141416;

/** Where the head group sits under the body, and its scale (the pose applies these). */
export const HEAD_AT: V = [0.139, 0.42, 0.865];
export const HEAD_SCALE = 1.65;

// Contour rings from the crown to the bill: portrait height, half-width, front, depth.
const PROFILE = [
  [0, 0.04, 0.01, 0.07],
  [0.04, 0.105, 0.118, 0.16],
  [0.12, 0.164, 0.185, 0.201],
  [0.18, 0.195, 0.215, 0.215],
  [0.226, 0.18, 0.214, 0.204],
  [0.27, 0.171, 0.239, 0.186],
  [0.304, 0.159, 0.278, 0.171],
  [0.36, 0.112, 0.325, 0.125],
  [0.43, 0.076, 0.395, 0.083],
  [0.5, 0.052, 0.464, 0.057],
  [0.59, 0.04, 0.565, 0.036],
  [0.75, 0.022, 0.735, 0.018],
  [0.975, 0.001, 0.952, 0.001],
] as const;
const STEPS = 48;

/** The skull: indexed rings with the live UVs (u = 0.51 + x, v = 1 - height) and smooth normals as three's `computeVertexNormals` makes them (area-weighted, seam not shared). */
function cranium(): Part {
  const pos: number[] = [],
    uv: number[] = [],
    idx: number[] = [];
  for (const [i, [v, rx, z, rz]] of PROFILE.entries())
    for (let j = 0; j <= STEPS; j++) {
      const angle = (j / STEPS - 0.5) * Math.PI * 2;
      const x = rx * Math.sin(angle),
        front = Math.cos(angle);
      const socket = Math.exp(-(((v - 0.243) / 0.055) ** 2 + ((Math.abs(x) - 0.116) / 0.06) ** 2));
      pos.push(x, 0.24 - v, z + rz * (front - 1) - 0.086 * socket * Math.max(0, front));
      uv.push(0.51 + x, 1 - v);
      if (i && j) {
        const k = i * (STEPS + 1) + j;
        idx.push(k - STEPS - 2, k - 1, k, k - STEPS - 2, k, k - STEPS - 1);
      }
    }
  const p = Float32Array.from(pos),
    n = new Float32Array(pos.length);
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t]! * 3,
      b = idx[t + 1]! * 3,
      c = idx[t + 2]! * 3;
    const cbx = p[c]! - p[b]!,
      cby = p[c + 1]! - p[b + 1]!,
      cbz = p[c + 2]! - p[b + 2]!,
      abx = p[a]! - p[b]!,
      aby = p[a + 1]! - p[b + 1]!,
      abz = p[a + 2]! - p[b + 2]!;
    const nx = cby * abz - cbz * aby,
      ny = cbz * abx - cbx * abz,
      nz = cbx * aby - cby * abx;
    for (const o of [a, b, c]) {
      n[o]! += nx;
      n[o + 1]! += ny;
      n[o + 2]! += nz;
    }
  }
  for (let i = 0; i < n.length; i += 3) {
    const l = Math.hypot(n[i]!, n[i + 1]!, n[i + 2]!) || 1;
    n[i]! /= l;
    n[i + 1]! /= l;
    n[i + 2]! /= l;
  }
  return { positions: p, normals: n, colours: new Float32Array(pos.length).fill(1), uvs: Float32Array.from(uv), indices: Uint32Array.from(idx) };
}

/** The Sexton's parts. `"high"` is the live recipe; `"low"` drops every second hair limb of both loops. */
export function sextonParts(detail: "high" | "low"): Sexton {
  const rand = seedStream(1637),
    keep = (i: number) => detail === "high" || i % 2 === 0;
  const f = new Form(),
    hair = new Form();
  f.oval(black, [0, -0.23, -0.24], [0.545, 0.635, 1.03], 0, -0.35);
  f.oval(flesh, [0, -0.08, 0.23], [0.62, 0.665, 0.54], 0, -0.43);
  f.oval(black, [0, 0.22, 0.55], [0.34, 0.362, 0.46], 0, -0.43);
  // Clumped wet guard hairs, with fine filaments below the jaw.
  for (let i = 0; i < 224; i++) {
    const a = rand() * Math.PI * 2,
      z = rand() * 1.45 - 0.9;
    const x = Math.sin(a),
      y = Math.cos(a);
    const drop = 0.38 + rand() * 0.82;
    const radius = 0.019 + rand() ** 3 * 0.085;
    const points: V[] = [
      [0.42 * x, 0.37 * y + 0.26 * z, z],
      [0.626 * x, 0.56 * y + 0.31 * z, z - 0.19],
      [0.706 * x, 0.58 * y + 0.27 * z - drop * 0.35, z - 0.41],
      [0.56 * x, 0.44 * y + 0.28 * z - drop, z - 0.54 - rand() * 0.32],
    ];
    if (keep(i)) f.limb(i % 5 ? black : rag, points, [radius, radius * 0.88, radius * 0.35, 0.001]);
  }
  for (let i = 0; i < 79; i++) {
    const s = i % 2 ? 1 : -1;
    const x = (0.103 + rand() * 0.09) * s,
      z = rand() * 0.31 - 0.13;
    const points: V[] = [
      [x * 0.51, 0.177, z * 0.4],
      [x * 1.15, 0.024, z],
      [x * 1.4, -0.27, z - 0.12],
      [x * 1.7, -0.36 - rand() * 0.43, z - 0.31],
    ];
    if (keep(i)) hair.limb(black, points, [0.026, 0.028, 0.012, 0.001]);
    if (i % 3 === 0) {
      const tip: V = [x * 0.65, -0.28 - rand() * 0.61, 0.17];
      if (keep(i)) hair.rod(0x6d6258, [x * 0.74, -0.076, 0.209], tip, 0.004, 0.0004);
    }
  }
  const legs: Leg[] = [];
  for (const side of [-1, 1] as const)
    for (const pair of [-1, 0, 1] as const) {
      const arm = new Form(),
        wrist = new Form(),
        claw = new Form();
      arm.limb(
        flesh,
        [
          [0, 0, 0],
          [0.03 * side, 0.18, -0.032],
          [0.086 * side, 0.38, -0.047],
          [0.065 * side, 0.65, -0.017],
          [0.027 * side, 0.84, 0.014],
          [0, 1, 0],
        ],
        [0.189, 0.144, 0.131, 0.079, 0.053, 0.068],
      );
      for (let j = 0; j < 11; j++) {
        const x = (rand() - 0.5) * 0.192,
          z = (rand() - 0.5) * 0.191;
        arm.limb(
          j % 3 ? rag : 0x453737,
          [
            [x * 1.64, 0, z],
            [x + 0.078 * side, 0.41, z - 0.029],
            [x * 0.8 + 0.049 * side, 0.62, z],
            [x * 0.58, 0.89 + rand() * 0.29, z * 0.75],
          ],
          [0.047, 0.033, 0.016, 0.001],
        );
        wrist.limb(
          j % 2 ? rag : 0x554640,
          [
            [0.65 * x, 0.05, z * 0.63],
            [x - 0.036 * side, 0.24, z * 0.71 + 0.045],
            [x * 0.41, 0.64, z * 0.48],
            [x * 0.45, 0.93, z * 0.29],
          ],
          [0.019, 0.013, 0.01, 0.003],
        );
      }
      arm.oval(rag, [0, 0.98, 0], [0.084, 0.092, 0.096]);
      wrist.limb(
        0x403538,
        [
          [0, 0, 0],
          [-0.05 * side, 0.24, 0.049],
          [-0.039 * side, 0.47, 0.026],
          [0, 0.93, 0],
          [0, 1, 0],
        ],
        [0.056, 0.065, 0.042, 0.032, 0.054],
      );
      wrist.rod(0x716960, [0.048 * side, 0.04, 0.012], [0.026 * side, 0.98, 0.035], 0.018, 0.006);
      claw.oval(flesh, [0, 0.14, 0.05], [0.085, 0.16, 0.055], 0, -0.55);
      for (let j = 0; j < 5; j++) {
        const x = (j - 2) * 0.047;
        claw.limb(
          0x534944,
          [
            [x * 0.49, 0.109, 0.091],
            [x, 0.072, 0.202],
            [x * 1.24, 0, 0.38 - Math.abs(x)],
          ],
          [0.024, 0.016, 0.002],
        );
      }
      legs.push({ side, pair, upper: arm.finish(), lower: wrist.finish(), hand: claw.finish() });
    }
  return { body: f.finish(), hair: hair.finish(), cranium: cranium(), legs };
}
