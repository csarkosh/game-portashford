/**
 * The eye's clearance, as pure geometry. The camera's near plane is 0.05 m and a walker's body 0.29 m (`BODY_R`): no drawn solid that reaches
 * eye height may come within `EYE_CLEAR` of a place the rules' `constrain` lets a walker's centre stand. A thing that stands by walkable ground
 * exports its footprint (an oriented rectangle or a circle, in the plan) and is tested against `standsNear` with `gap`.
 */
import type { Point } from "../../wood/region.js";
import { BODY_R } from "../../wood/world/step.js";
import { constrain, onGround, type Doors } from "../../wood/world/walk.js";
import type { World } from "../../wood/world/types.js";

/** An oriented rectangle (`along` a unit vector, half sizes along it and across it) or a disc, in the plan. */
export type Footprint =
  | { kind: "box"; centre: Point; along: Point; halfAlong: number; halfAcross: number }
  | { kind: "disc"; centre: Point; r: number };

/** How near the stone the eye may come: the near plane (0.05 m) and a margin. */
export const EYE_CLEAR = 0.09;

/** The distance from `p` to the footprint's edge: negative inside (by how far in), 0 on the edge. */
export function gap(f: Footprint, p: Point): number {
  const dx = p.x - f.centre.x;
  const dz = p.z - f.centre.z;
  if (f.kind === "disc") return Math.hypot(dx, dz) - f.r;
  const u = Math.abs(dx * f.along.x + dz * f.along.z) - f.halfAlong;
  const w = Math.abs(-dx * f.along.z + dz * f.along.x) - f.halfAcross;
  return Math.hypot(Math.max(u, 0), Math.max(w, 0)) + Math.min(Math.max(u, w), 0);
}

const corners = (f: Extract<Footprint, { kind: "box" }>): Point[] => {
  const nx = -f.along.z, nz = f.along.x;
  const out: Point[] = [];
  for (const [u, w] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) out.push({ x: f.centre.x + f.along.x * u * f.halfAlong + nx * w * f.halfAcross, z: f.centre.z + f.along.z * u * f.halfAlong + nz * w * f.halfAcross });
  return out;
};

/**
 * The distance between two footprints' edges: 0 or more apart, negative (minus the least depth to push one out of the other) where they overlap. Two boxes that do not overlap are as far apart as the
 * nearest corner of one is from the other.
 */
export function footGap(a: Footprint, b: Footprint): number {
  if (a.kind === "disc" && b.kind === "disc") return Math.hypot(a.centre.x - b.centre.x, a.centre.z - b.centre.z) - a.r - b.r;
  if (a.kind === "disc") return gap(b, a.centre) - a.r;
  if (b.kind === "disc") return gap(a, b.centre) - b.r;
  // Two boxes: the least overlap over the four edge directions (separating axis), or the corners' distance where one axis separates them.
  let depth = Infinity;
  for (const f of [a, b]) {
    for (const d of [f.along, { x: -f.along.z, z: f.along.x }]) {
      const ra = Math.abs(d.x * a.along.x + d.z * a.along.z) * a.halfAlong + Math.abs(d.x * -a.along.z + d.z * a.along.x) * a.halfAcross;
      const rb = Math.abs(d.x * b.along.x + d.z * b.along.z) * b.halfAlong + Math.abs(d.x * -b.along.z + d.z * b.along.x) * b.halfAcross;
      const dist = Math.abs((b.centre.x - a.centre.x) * d.x + (b.centre.z - a.centre.z) * d.z);
      depth = Math.min(depth, ra + rb - dist);
    }
  }
  if (depth > 0) return -depth;
  let m = Infinity;
  for (const p of corners(a)) m = Math.min(m, gap(b, p));
  for (const p of corners(b)) m = Math.min(m, gap(a, p));
  return m;
}

/** Every door open: `gates` and `done` are bit sets (bit k = door k open), and 7 sets bits 0 to 2, the three locked gateways and the three shortcut gateways of the three sites. */
export const OPEN: Doors = { gates: 7, done: 7 };
/** Every door shut: the gateways' leaves stand, and a walker is held off them. */
export const SHUT: Doors = { gates: 0, done: 0 };

/**
 * The places a walker's centre can stand within `reach` of `at`, as the rules put it there: the walk is a rule about steps (a point asked for from where it already stands,
 * inside a wall, is no answer), so a walker is walked along every row and every column of a grid of `step` metres over the square of side `2 * reach` about `at`, each way,
 * `constrain` (`doors`, every door open unless said otherwise, a body's radius) answering each step from where the last left him. The answers on ground and within `reach` of `at` are the stands.
 */
export function standsNear(world: World, at: Point, reach: number, step: number, doors: Doors = OPEN): Point[] {
  const out: Point[] = [];
  const n = Math.ceil(reach / step);
  const walk = (x0: number, z0: number, dx: number, dz: number): void => {
    let prev = { x: x0 - dx * 5, z: z0 - dz * 5 };
    for (let k = 0; k <= 2 * n; k++) {
      const want = { x: x0 + dx * k, z: z0 + dz * k };
      prev = constrain(world, doors, want, prev, BODY_R);
      if (Math.hypot(prev.x - at.x, prev.z - at.z) <= reach && onGround(world, prev, BODY_R)) out.push(prev);
    }
  };
  for (let i = -n; i <= n; i++) {
    const off = i * step;
    walk(at.x - n * step, at.z + off, step, 0);
    walk(at.x + n * step, at.z + off, -step, 0);
    walk(at.x + off, at.z - n * step, 0, step);
    walk(at.x + off, at.z + n * step, 0, -step);
  }
  return out;
}
