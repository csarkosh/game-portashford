/**
 * The mine's rock, drawn (`sim/inside/designs/mine.ts` is what the hull is held by, `dress.ts` what stands in it): the floor, walls and roof of every open cell of the maze, as one mesh in the world's coordinates, the layers of the town on the
 * town's texture arrays, smooth shaded. Pure: a function of the room, the maze and the plan.
 *
 * **The lattice.** The rock's corners are the points of a 0.5 m lattice `(i, j)` of the room's `(s, d)`: a cell of the maze is four squares by four, so a wall is four segments along each cell's edge, and every point has its own height of roof (a smooth noise: 1.95 to 2.4 m over a passage, 3.2 to
 * 4.5 m where a chamber is, then up to 0.55 m more) and its own six bands of wall, from the foot to the roof's edge. The foot is the floor's own height (a relief of 4 cm, 2 cm either way of the walking plane, none at the door); the rows above lean into the rock.
 * **The roughness.** A point of a wall is pushed along the way the rock lies from it (the normal on a straight wall, each axis of it by its own wall's noise at a corner: never toward an open square) by a smooth value noise of its place at two scales (wavelengths 2.2 m and 0.7 m, the hashes of lattice points blended
 * bilinearly), up to 0.55 m, less toward the floor line (none at the foot, which is on the cell's edge: the floor and the hull's blocks end there). A corner where a passage opens off another or a room ends is pushed back a further 0.2 to 0.4 m on each axis, and the points along its walls follow, less at each
 * half metre, so that no straight arris runs from floor to roof. The pushes are of the point alone, so the faces that share a point share its place and nothing cracks. **Nothing is ever pushed into the passage.** A face is seen from inside only, its normal turned to the open side, and
 * the rock's normals are smooth (`smoothRock`): the mean of the faces that meet at a point, so light falls off across a wall and over its corner into the roof.
 *
 * **What the rock looks like.** The surface of the rock is a layer of the town's (`ROCK_LAYER` for the walls and the roof, `FLOOR_LAYER` for the floor; `mineInsideMesh` takes another for the walls, for the lead to compare), tinted to the albedo of mid-dark
 * rock (0.22 to 0.30: the torch lights a surface by its own colour, so a near black one shows nothing), with grime over it, damp low on some walls and rust on the roof under the lamps. Nothing glows but the mouth's daylight (`dress.ts`) and the first 4 m
 * of floor and walls round it, which take a faint spill by their distance from it.
 *
 * **The exit.** The mouth's opening is shown as the rooms' windows are (`town/roomGlass.ts`): one pane of through glass 0.6 m beyond the door plane, facing into the mine, returned as `through` for the rooms' glass material to draw (the blurred kept frame with its ink line), with a small
 * forest standing beyond it (`mineOutside.ts`, returned as `outside`), so that the glass shows a place. With `opts.through` off there is no pane: the opening is a plain white panel of glow 0.95 (where the renderer keeps no frame to read), and `through` and `outside` are null.
 *
 * Positions are in the world, so the mesh needs no placing; in `Float32` that is about a millimetre at the far side of a forest cell, which is why the tests that compare against the maze's cells allow 3 mm.
 */
import type { MinePlan } from "../../../sim/forest/mine.js";
import { CHAMBER, MAZE_COLS, MAZE_ROWS, MOUTH_COL, isOpen, type MineMaze } from "../../../sim/forest/mineMaze.js";
import type { InsideRoom } from "../../../sim/inside/rooms.js";
import { MeshBuilder, hash01, type MeshArrays, type Rgb, type Vec3 } from "../../town/meshBuilder.js";
import type { LayerName } from "../../town/townLayers.js";
import type { Surface } from "../../town/townSurface.js";
import { MOUTH_ROOF, MOUTH_S, dress, lampSites, raiseSquare, surf, type Ctx, type DrawnFitting, type Lamp } from "./dress.js";
import { mineOutside } from "./mineOutside.js";
import { mineFittings } from "../../../sim/forest/mineFittings.js";

/** The layer the walls, the roof, the mouth's sleeve and the raise are drawn on (a dark fractured rock face, mean linear colour 0.034, which the tint lifts), and the floor's. */
export const ROCK_LAYER: LayerName = "rock";
export const FLOOR_LAYER: LayerName = "gravel";

/** The albedos a torch shows: mid-dark rock, neutral grey with a slight warm cast (mean 0.257; `surf` divides by the layer's mean, so this is what the surface comes out), a little lighter on the walls than on the floor it wears. */
export const WALL_ALBEDO: Rgb = [0.27, 0.26, 0.24];
export const FLOOR_ALBEDO: Rgb = [0.22, 0.205, 0.18];

export type MineInsideMesh = {
  readonly arrays: MeshArrays;
  readonly triangles: number;
  /** The rock's own vertices and triangles come first in the arrays (`rockVertices`, `rockTriangles`); the dressing follows. */
  readonly rockVertices: number;
  readonly rockTriangles: number;
  /** The dead lamps' bulbs, in the world. */
  readonly lamps: readonly Lamp[];
  /** The runs of vertices that draw the solid fittings (the car, each fall's body, the chute's trough), for the tests that hold them to the walking's blocks. */
  readonly drawn: readonly DrawnFitting[];
  /** The mouth's pane of through glass, drawn by the rooms' glass material; null where the white panel is laid instead. */
  readonly through: MeshArrays | null;
  /** The apron, the forest floor and the trees seen through the pane, lit by the scene; null where the white panel is laid instead. */
  readonly outside: MeshArrays | null;
};

export type MineInsideOpts = {
  readonly rock?: LayerName;
  /** Lay the mouth's daylight as one pane of the rooms' through glass (`roomGlass.ts`) with a small forest outside it (`mineOutside.ts`), returned as `through` and `outside`, in place of the plain white panel. */
  readonly through?: boolean;
};

/** The lattice's step, its squares along the room's side, its points, and the rows of a wall (the foot, five between, the roof's edge). */
const Q = 0.5;
const N = 160;
const P = N + 1;
const SQ = 4;
const ROWS = 7;
const TOP = ROWS - 1;
/** Where each row stands between the foot and the roof's edge, as a share of the wall's height. */
const FR: readonly number[] = [0, 0.1, 0.26, 0.44, 0.62, 0.8, 1];
/** How far the rock may be pushed into itself by the noise (walls and roof), how far a corner is pushed back, and how a corner's push falls off along the wall (by lattice steps). */
const PUSH_MAX = 0.55;
const FALL: readonly number[] = [1, 0.55, 0.2];
/** The most a corner point is pushed on either axis. */
const CORNER_CAP = 0.4;
/** The most a point one step from a convex corner is pushed (it stays under the half metre of a step, or the two walls' surfaces cross and fold), and a concave corner's. */
const NEAR_CAP = 0.42;
const CONCAVE_CAP = 0.6;
/** The floor's relief: 4 cm, from 2 cm under the walking plane to 2 cm over it. */
const RELIEF = 0.04;
/** The spill's reach from the door, and its peak (a glow just under 1: the shader keeps it by day and puts it out at night). */
const SPILL_REACH = 4;
const SPILL_PEAK = 0.9;

const { max, min, sqrt, floor, abs } = Math;
const clamp01 = (x: number): number => (x < 0 ? 0 : x > 1 ? 1 : x);

/** A smooth value noise of a plane position, 0 to 1: the hashes of the lattice points of `scale` metres blended bilinearly (smoothstep). No trigonometry. */
function vnoise(x: number, y: number, scale: number, salt: number): number {
  const gx = x / scale;
  const gy = y / scale;
  const ix = floor(gx);
  const iy = floor(gy);
  const fx = gx - ix;
  const fy = gy - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const lat = (a: number, b: number): number => hash01(Math.imul(a, 73856093) ^ Math.imul(b, 19349663), salt);
  const a = lat(ix, iy);
  const b = lat(ix + 1, iy);
  const c = lat(ix, iy + 1);
  const d = lat(ix + 1, iy + 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}
/** The two scales together (wavelengths 2.2 m and 0.7 m), 0 to 1. */
const rough = (x: number, y: number, salt: number): number => 0.65 * vnoise(x, y, 2.2, salt) + 0.35 * vnoise(x, y, 0.7, salt + 101);
/** The same, with more spread: 0 to 1 over most of its range. */
const spread = (x: number, y: number, salt: number): number => clamp01((rough(x, y, salt) - 0.15) / 0.7);

export function mineInsideMesh(room: InsideRoom, maze: MineMaze, plan: MinePlan, opts?: MineInsideOpts): MineInsideMesh {
  const wallLayer = opts?.rock ?? ROCK_LAYER;
  const b = new MeshBuilder(false);
  const glass = opts?.through === true ? new MeshBuilder() : null;
  const salt = plan.hash | 0;
  const h = (i: number, j: number, k: number): number => hash01(Math.imul(i, 97) + Math.imul(j, 8191) + salt, k);
  const p = (s: number, y: number, d: number): Vec3 => [room.ox + room.tx * s - room.nx * d, room.floorY + y, room.oz + room.tz * s - room.nz * d];
  const v = (s: number, y: number, d: number): Vec3 => [room.tx * s - room.nx * d, y, room.tz * s - room.nz * d];

  const openSq = (i: number, j: number): boolean => i >= 0 && j >= 0 && i < N && j < N && isOpen(maze, i >> 2, j >> 2);
  const chamberSq = (i: number, j: number): boolean => i >= 0 && j >= 0 && i < N && j < N && (maze.kind[(j >> 2) * MAZE_COLS + (i >> 2)] as number) === CHAMBER;

  // The lattice points (every half metre): which are used, which way the rock lies from each, the roof's height, the floor's.
  const used = new Uint8Array(P * P);
  const dirS = new Float32Array(P * P);
  const dirD = new Float32Array(P * P);
  const corner = new Float32Array(P * P);
  const convex = new Uint8Array(P * P);
  const capAt = new Float32Array(P * P).fill(9);
  const bonus = new Float32Array(P * P);
  const roofH = new Float32Array(P * P);
  const floorH = new Float32Array(P * P);
  const front = (i: number, j: number): boolean => j === 0 && i >= 2 * (MOUTH_S - 1) && i <= 2 * (MOUTH_S + 1);
  for (let j = 0; j < P; j++) {
    for (let i = 0; i < P; i++) {
      const n = j * P + i;
      let sx = 0;
      let sd = 0;
      let open = 0;
      let tall = 0;
      for (let a = 0; a < 2; a++) {
        for (let e = 0; e < 2; e++) {
          const isO = openSq(i - 1 + a, j - 1 + e);
          const o = isO ? -1 : 1;
          sx += o * (a - 0.5);
          sd += o * (e - 0.5);
          if (isO) open++;
          if (chamberSq(i - 1 + a, j - 1 + e)) tall++;
        }
      }
      if (open === 0) continue;
      used[n] = 1;
      const s0 = i * Q;
      const d0 = j * Q;
      const fr = front(i, j);
      // Which way the rock lies from the point, on each axis alone: along the wall's normal on a straight wall, along both at a corner (the point is pushed on each axis by that axis's own wall's push, so it stays on the meeting of the two walls' surfaces and nothing
      // folds). Never toward an open square.
      if (!fr) {
        dirS[n] = abs(sx) > 1e-6 ? Math.sign(sx) : 0;
        dirD[n] = abs(sd) > 1e-6 ? Math.sign(sd) : 0;
        if (dirS[n] !== 0 && dirD[n] !== 0) {
          corner[n] = 0.2 + 0.15 * h(i, j, 1);
          if (open === 3) convex[n] = 1;
        }
      }
      const t = tall / open;
      const calm = 1.95 + 0.45 * spread(s0, d0, 2);
      const big = 3.2 + 1.3 * spread(s0, d0, 2);
      roofH[n] = fr ? MOUTH_ROOF : calm + (big - calm) * t + PUSH_MAX * spread(s0, d0, 3);
      floorH[n] = fr ? 0 : RELIEF * (0.5 - rough(s0, d0, 4));
    }
  }
  // A corner is pushed back a further 0.2 to 0.4 m on each axis, and the points along its walls follow, less at each step.
  for (let j = 0; j < P; j++) {
    for (let i = 0; i < P; i++) {
      const n = j * P + i;
      if (used[n] === 0 || (dirS[n] === 0 && dirD[n] === 0)) continue;
      let best = 0;
      for (let dj = -2; dj <= 2; dj++) {
        for (let di = -2; di <= 2; di++) {
          const steps = abs(di) + abs(dj);
          if (steps > 2 || i + di < 0 || j + dj < 0 || i + di >= P || j + dj >= P) continue;
          best = max(best, (corner[(j + dj) * P + i + di] as number) * (FALL[steps] as number));
        }
      }
      bonus[n] = best;
      for (let dj = -1; dj <= 1; dj++) {
        for (let di = -1; di <= 1; di++) {
          const steps = abs(di) + abs(dj);
          if (steps > 1 || i + di < 0 || j + dj < 0 || i + di >= P || j + dj >= P) continue;
          if (convex[(j + dj) * P + i + di] === 1) capAt[n] = min(capAt[n] as number, steps === 0 ? CORNER_CAP : NEAR_CAP);
        }
      }
      if ((corner[n] as number) > 0 && convex[n] === 0) capAt[n] = CONCAVE_CAP;
    }
  }
  // The points, row by row (room frame): the foot is the floor's own, the rows above lean into the rock by the noise.
  const at3 = new Float32Array(P * P * ROWS * 3);
  for (let j = 0; j < P; j++) {
    for (let i = 0; i < P; i++) {
      const n = j * P + i;
      if (used[n] === 0) continue;
      const s0 = i * Q;
      const d0 = j * Q;
      const fl = floorH[n] as number;
      const top = roofH[n] as number;
      const moves = dirS[n] !== 0 || dirD[n] !== 0;
      for (let k = 0; k < ROWS; k++) {
        const y = k === 0 ? fl : k === TOP ? top : fl + (top - fl) * (FR[k] as number) + (h(i, j, 10 + k) - 0.5) * 0.08 * (top - fl);
        let ps = s0;
        let pd = d0;
        if (moves) {
          const ramp = clamp01((y - fl) / 0.25);
          // A convex corner's own push on each axis, and its neighbours', stay under the half metre the lattice's step is (it moves along its neighbours' walls by it), so that nothing folds.
          const cap = capAt[n] as number;
          const gain = convex[n] === 1 ? 0.1 : PUSH_MAX;
          ps += (dirS[n] as number) * ramp * min(cap, gain * spread(s0 + d0, y, 5) + (bonus[n] as number));
          pd += (dirD[n] as number) * ramp * min(cap, gain * spread(s0 + d0, y, 6) + (bonus[n] as number));
        }
        const o = (n * ROWS + k) * 3;
        at3[o] = ps;
        at3[o + 1] = y;
        at3[o + 2] = pd;
      }
    }
  }
  /** The point `(i, j)` (half metres) of row `k`, in the room's frame. */
  const at = (i: number, j: number, k: number): Vec3 => {
    const o = ((j * P + i) * ROWS + k) * 3;
    return [at3[o] as number, at3[o + 1] as number, at3[o + 2] as number];
  };
  /** The roof's height at `(s, d)` metres, as the lattice's four points bear it. */
  const roofAt = (s: number, d: number): number => {
    const gi = clamp01(s / (N * Q)) * N;
    const gj = clamp01(d / (N * Q)) * N;
    const i = min(N - 1, floor(gi));
    const j = min(N - 1, floor(gj));
    const fx = gi - i;
    const fy = gj - j;
    const r = (a: number, c: number): number => roofH[(j + c) * P + i + a] as number;
    return (r(0, 0) * (1 - fx) + r(1, 0) * fx) * (1 - fy) + (r(0, 1) * (1 - fx) + r(1, 1) * fx) * fy;
  };

  const lamps: Lamp[] = [];
  /** The highest the floor stands in the half-metre square round `(s, d)`: what a flat thing laid on the floor stands over. */
  const floorAt = (s: number, d: number): number => {
    const i = min(N - 1, max(0, floor(s / Q)));
    const j = min(N - 1, max(0, floor(d / Q)));
    return max(floorH[j * P + i] as number, floorH[j * P + i + 1] as number, floorH[(j + 1) * P + i] as number, floorH[(j + 1) * P + i + 1] as number);
  };

  const drawn: DrawnFitting[] = [];
  const ctx: Ctx = { b, maze, plan, salt, floorY: room.floorY, p, v, roofAt, floorAt, lamps, fittings: mineFittings(maze, plan.hash), drawn, rock: wallLayer, glass };

  // Rust on the roof under the lamps.
  const sites = lampSites(maze).map((q) => p(q.s, 0, q.d));
  const rustNear = (q: Vec3): number => {
    let best = 9;
    for (const l of sites) {
      const dx = q[0] - l[0];
      const dz = q[2] - l[2];
      best = min(best, dx * dx + dz * dz);
    }
    return best > 0.8 ? 0 : 0.75 * (1 - sqrt(best) / 0.9);
  };
  const dampLow = (q: Vec3): number => max(0, 0.9 - (q[1] - room.floorY) * 0.85) * 0.7;

  const vary = (a: Rgb, k: number): Rgb => [a[0] * k, a[1] * k, a[2] * k];
  /** The spill of the day at the door: the glow of a polygon by its distance from the door's centre, none past its reach. */
  const spill = (s: number, d: number): { glow: number } | undefined => {
    const dx = s - MOUTH_S;
    const t = sqrt(dx * dx + d * d) / SPILL_REACH;
    return t >= 1 ? undefined : { glow: SPILL_PEAK * (1 - t) * (1 - t) };
  };
  const tri = (a: Vec3, c0: Vec3, e: Vec3, hint: Vec3, surface: Surface, k: number): void => {
    const fx = spill((a[0] + c0[0] + e[0]) / 3, (a[2] + c0[2] + e[2]) / 3);
    b.poly([p(a[0], a[1], a[2]), p(c0[0], c0[1], c0[2]), p(e[0], e[1], e[2])], v(hint[0], hint[1], hint[2]), [k, k, k], surface, fx);
  };
  /** A quad of rock as two triangles, the diagonal by hash. */
  const rockQuad = (q0: Vec3, q1: Vec3, q2: Vec3, q3: Vec3, hint: Vec3, surface: Surface, id: number, spilled: boolean): void => {
    const k = 0.95 + 0.1 * hash01(id, salt + 3);
    const diag = hash01(id, salt + 4) < 0.5;
    const t = spilled ? tri : (x: Vec3, y: Vec3, z: Vec3, hh: Vec3, ss: Surface, kk: number): void => b.poly([p(x[0], x[1], x[2]), p(y[0], y[1], y[2]), p(z[0], z[1], z[2])], v(hh[0], hh[1], hh[2]), [kk, kk, kk], ss);
    if (diag) {
      t(q0, q1, q2, hint, surface, k);
      t(q0, q2, q3, hint, surface, k * (0.97 + 0.06 * hash01(id, salt + 5)));
    } else {
      t(q0, q1, q3, hint, surface, k);
      t(q1, q2, q3, hint, surface, k * (0.97 + 0.06 * hash01(id, salt + 5)));
    }
  };

  const raiseAt = raiseSquare(ctx);
  /** Whether the roof's half-metre square `(i, j)` is under the raise's shaft (the raise takes a square metre). */
  const underRaise = (i: number, j: number): boolean => raiseAt !== null && (i >> 1) === raiseAt.i && (j >> 1) === raiseAt.j;

  for (let r = 0; r < MAZE_ROWS; r++) {
    for (let c = 0; c < MAZE_COLS; c++) {
      if (!isOpen(maze, c, r)) continue;
      const cell = r * MAZE_COLS + c;
      const i0 = c * SQ;
      const j0 = r * SQ;
      // Floor and roof, a square at a time.
      for (let dj = 0; dj < SQ; dj++) {
        for (let di = 0; di < SQ; di++) {
          const i = i0 + di;
          const j = j0 + dj;
          const id = j * N + i;
          const fv = 0.88 + 0.24 * h(i, j, 6);
          const floorSurface = surf(ctx, FLOOR_LAYER, vary(FLOOR_ALBEDO, fv), [1, 0, 0], [0, 0, 1], { wear: 0.25, wearKind: "grime" });
          rockQuad(at(i, j, 0), at(i, j + 1, 0), at(i + 1, j + 1, 0), at(i + 1, j, 0), [0, 1, 0], floorSurface, id + 25600 * 2, true);
          if (underRaise(i, j)) continue;
          const rv = 0.88 + 0.24 * h(i, j, 7);
          const roofSurface = surf(ctx, wallLayer, vary(WALL_ALBEDO, rv), [1, 0, 0], [0, 0, 1], { wear: 0.3, wearKind: "grime", wear2: rustNear, wearKind2: "rust" });
          rockQuad(at(i, j, TOP), at(i + 1, j, TOP), at(i + 1, j + 1, TOP), at(i, j + 1, TOP), [0, -1, 0], roofSurface, id + 25600 * 3, false);
        }
      }
      // Walls: along each edge that has rock beyond it, four segments of six bands.
      const edges: readonly (readonly [number, number, boolean, number, number])[] = [
        // [dc, dr, alongS, side (the lattice line), hint toward the open side (-1 or +1 along the normal axis)]
        [1, 0, false, i0 + SQ, -1],
        [-1, 0, false, i0, 1],
        [0, 1, true, j0 + SQ, -1],
        [0, -1, true, j0, 1],
      ];
      for (const [dc, dr, alongS, line, toward] of edges) {
        if (isOpen(maze, c + dc, r + dr)) continue;
        // The mouth's front wall is the jambs and the lintel (`dress.ts`).
        if (c === MOUTH_COL && r === 0 && dr === -1) continue;
        const damp = h(c, r, 8 + (dc + 1) * 3 + (dr + 1)) < 0.4;
        const hint: Vec3 = alongS ? [0, 0, toward] : [toward, 0, 0];
        const u: Vec3 = alongS ? [1, 0, 0] : [0, 0, 1];
        for (let seg = 0; seg < SQ; seg++) {
          const along = (alongS ? i0 : j0) + seg;
          const pt = (a: number, k: number): Vec3 => (alongS ? at(a, line, k) : at(line, a, k));
          for (let k = 0; k < TOP; k++) {
            const id = ((cell * 16 + (dc + 1) * 3 + (dr + 1)) * 4 + seg) * 8 + k + 1000000;
            const wv = 0.86 + 0.28 * hash01(id, salt + 9);
            const surface = surf(ctx, wallLayer, vary(WALL_ALBEDO, wv), u, [0, 1, 0], { wear: 0.3, wearKind: "grime", ...(damp ? { wear2: dampLow, wearKind2: "damp" as const } : {}) });
            rockQuad(pt(along, k), pt(along + 1, k), pt(along + 1, k + 1), pt(along, k + 1), hint, surface, id, true);
          }
        }
      }
    }
  }
  const rockVertices = b.vertices;
  const rockTriangles = b.triangles;
  dress(ctx, raiseAt, (i, j) => at(2 * i, 2 * j, TOP));
  const arrays = b.take();
  smoothRock(arrays, rockTriangles, room.floorY);
  return { arrays, triangles: arrays.indices.length / 3, rockVertices, rockTriangles, lamps, drawn, through: glass === null ? null : glass.take(), outside: glass === null ? null : mineOutside(room) };
}

/**
 * The rock's normals, smooth: at every point the rock's triangles share, the area-weighted mean of their (flat, into-the-passage) normals, so that light falls off across a wall and over its corner into the roof instead of flipping facet by facet. The floor is
 * averaged with itself alone (its edge with a wall's foot is a real turn). Timber, track and clutter keep their flat normals: only the first `rockTriangles` are touched.
 */
function smoothRock(a: MeshArrays, rockTriangles: number, floorY: number): void {
  const pos = a.positions;
  const sum = new Map<string, [number, number, number]>();
  const keys: string[] = [];
  for (let t = 0; t < rockTriangles; t++) {
    const i0 = a.indices[t * 3] as number;
    const i1 = a.indices[t * 3 + 1] as number;
    const i2 = a.indices[t * 3 + 2] as number;
    const ux = (pos[i1 * 3] as number) - (pos[i0 * 3] as number);
    const uy = (pos[i1 * 3 + 1] as number) - (pos[i0 * 3 + 1] as number);
    const uz = (pos[i1 * 3 + 2] as number) - (pos[i0 * 3 + 2] as number);
    const wx = (pos[i2 * 3] as number) - (pos[i0 * 3] as number);
    const wy = (pos[i2 * 3 + 1] as number) - (pos[i0 * 3 + 1] as number);
    const wz = (pos[i2 * 3 + 2] as number) - (pos[i0 * 3 + 2] as number);
    const area = sqrt((uy * wz - uz * wy) ** 2 + (uz * wx - ux * wz) ** 2 + (ux * wy - uy * wx) ** 2);
    const nx = a.normals[i0 * 3] as number;
    const ny = a.normals[i0 * 3 + 1] as number;
    const nz = a.normals[i0 * 3 + 2] as number;
    const flat = ny > 0.9 && [i0, i1, i2].every((q) => (pos[q * 3 + 1] as number) - floorY < 0.06);
    for (const q of [i0, i1, i2]) {
      const key = `${flat ? "f" : "w"}${pos[q * 3]},${pos[q * 3 + 1]},${pos[q * 3 + 2]}`;
      keys.push(key);
      const acc = sum.get(key);
      if (acc === undefined) sum.set(key, [nx * area, ny * area, nz * area]);
      else {
        acc[0] += nx * area;
        acc[1] += ny * area;
        acc[2] += nz * area;
      }
    }
  }
  for (let t = 0; t < rockTriangles; t++) {
    for (let c = 0; c < 3; c++) {
      const acc = sum.get(keys[t * 3 + c] as string) as [number, number, number];
      const l = sqrt(acc[0] * acc[0] + acc[1] * acc[1] + acc[2] * acc[2]);
      if (!(l > 1e-9)) continue;
      const q = a.indices[t * 3 + c] as number;
      a.normals[q * 3] = acc[0] / l;
      a.normals[q * 3 + 1] = acc[1] / l;
      a.normals[q * 3 + 2] = acc[2] / l;
    }
  }
}
