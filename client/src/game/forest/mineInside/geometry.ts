/**
 * The mine's rock, drawn (`sim/inside/designs/mine.ts` is what the hull is held by, `dress.ts` what stands in it): the floor, walls and roof of every open cell of the maze, as one mesh in the world's coordinates, the layers of the town on the
 * town's texture arrays, flat shaded facets. Pure: a function of the room, the maze and the plan.
 *
 * **The lattice.** The rock's corners are the points of a 1 m lattice `(i, j)` of the room's `(s, d)`: a cell of the maze is two squares by two, so a wall is two segments along each cell's edge, and every point has its own height of roof
 * (1.95 to 2.4 m over a passage, 3.2 to 4.5 m where a chamber is) and its own four rows of wall (the foot, a low and a high shoulder and a half height to the roof), so that no wall is one flat face from floor to roof. A point where open and rock squares meet
 * is pushed along the rock, away from the open squares, by 0 to 0.3 m a row (none at the foot, which is on the cell's edge: the floor and the hull's blocks end there), by a hash of the point alone, so the faces that share a point share its place and nothing cracks.
 * **Nothing is ever pushed into the passage**: a point's push has the direction of (rock squares minus open squares) round it, which never points into an open square. A face is seen from inside only, its normal turned to the open side.
 *
 * **What the rock looks like.** The surface of the rock is a layer of the town's (`ROCK_LAYER` for the walls and the roof, `FLOOR_LAYER` for the floor; `mineInsideMesh` takes another for the walls, for the lead to compare), tinted to the albedo of mid-dark
 * rock (0.2 to 0.35: the torch lights a surface by its own colour, so a near black one shows nothing), with grime over it, damp low on some walls and rust on the roof under the lamps. Nothing glows but the mouth's daylight (`dress.ts`) and the first 4 m
 * of floor and walls round it, which take a faint spill by their distance from it.
 *
 * Positions are in the world, so the mesh needs no placing; in `Float32` that is about a millimetre at the far side of a forest cell, which is why the tests that compare against the maze's cells allow 3 mm.
 */
import type { MinePlan } from "../../../sim/forest/mine.js";
import { CHAMBER, MAZE_COLS, MAZE_ROWS, MOUTH_COL, isOpen, type MineMaze } from "../../../sim/forest/mineMaze.js";
import type { InsideRoom } from "../../../sim/inside/rooms.js";
import { MeshBuilder, hash01, type MeshArrays, type Rgb, type Vec3 } from "../../town/meshBuilder.js";
import type { LayerName } from "../../town/townLayers.js";
import type { Surface } from "../../town/townSurface.js";
import { MOUTH_ROOF, MOUTH_S, dress, lampSites, raiseSquare, surf, type Ctx, type Lamp } from "./dress.js";

/** The layer the walls and the roof are drawn on (the lead compares `gravel`, `mud` and `asphalt_dark` in stills), and the floor's. */
export const ROCK_LAYER: LayerName = "mud";
export const FLOOR_LAYER: LayerName = "gravel";

/** The albedos a torch shows: mid-dark rock, a little warmer and lighter on the walls than on the floor it wears. */
export const WALL_ALBEDO: Rgb = [0.3, 0.28, 0.25];
export const FLOOR_ALBEDO: Rgb = [0.22, 0.205, 0.18];

export type MineInsideMesh = {
  readonly arrays: MeshArrays;
  readonly triangles: number;
  /** The rock's own vertices and triangles come first in the arrays (`rockVertices`, `rockTriangles`); the dressing follows. */
  readonly rockVertices: number;
  readonly rockTriangles: number;
  /** The dead lamps' bulbs, in the world. */
  readonly lamps: readonly Lamp[];
};

export type MineInsideOpts = { readonly rock?: LayerName };

const N = 80;
const P = N + 1;
/** How far a row of a wall is pushed along its point's direction, in shares of the point's amount: none at the foot, the roof's edge most. */
const PUSH: readonly number[] = [0, 0.55, 1, 1.1, 1.2];
/** The spill's reach from the door, and its peak. */
const SPILL_REACH = 4;
const SPILL_PEAK = 0.3;

const { max, min, sqrt } = Math;

export function mineInsideMesh(room: InsideRoom, maze: MineMaze, plan: MinePlan, opts?: MineInsideOpts): MineInsideMesh {
  const wallLayer = opts?.rock ?? ROCK_LAYER;
  const b = new MeshBuilder(false);
  const salt = plan.hash | 0;
  const h = (i: number, j: number, k: number): number => hash01(Math.imul(i, 97) + Math.imul(j, 8191) + salt, k);
  const p = (s: number, y: number, d: number): Vec3 => [room.ox + room.tx * s - room.nx * d, room.floorY + y, room.oz + room.tz * s - room.nz * d];
  const v = (s: number, y: number, d: number): Vec3 => [room.tx * s - room.nx * d, y, room.tz * s - room.nz * d];

  const openSq = (i: number, j: number): boolean => i >= 0 && j >= 0 && i < N && j < N && isOpen(maze, i >> 1, j >> 1);
  const chamberSq = (i: number, j: number): boolean => i >= 0 && j >= 0 && i < N && j < N && (maze.kind[(j >> 1) * MAZE_COLS + (i >> 1)] as number) === CHAMBER;

  // The lattice points: their push, and their four heights.
  const dirS = new Float32Array(P * P);
  const dirD = new Float32Array(P * P);
  const amp = new Float32Array(P * P);
  const ys = new Float32Array(P * P * 5);
  for (let j = 0; j < P; j++) {
    for (let i = 0; i < P; i++) {
      const n = j * P + i;
      let sx = 0;
      let sd = 0;
      let tall = false;
      for (let a = 0; a < 2; a++) {
        for (let e = 0; e < 2; e++) {
          const o = openSq(i - 1 + a, j - 1 + e) ? -1 : 1;
          sx += o * (a - 0.5);
          sd += o * (e - 0.5);
          if (chamberSq(i - 1 + a, j - 1 + e)) tall = true;
        }
      }
      // The mouth's front (the plane across the portal) is straight: the jambs and the lintel are laid on it.
      const front = j === 0 && i >= MOUTH_S - 1 && i <= MOUTH_S + 1;
      dirS[n] = front ? 0 : sx / 2;
      dirD[n] = front ? 0 : sd / 2;
      amp[n] = 0.1 + 0.2 * h(i, j, 1);
      const top = front ? MOUTH_ROOF : tall ? 3.2 + 1.3 * h(i, j, 2) : 1.95 + 0.45 * h(i, j, 2);
      const low = 0.3 + 0.35 * h(i, j, 3);
      const high = 1.05 + 0.45 * h(i, j, 4);
      const mid = high + (top - high) * (0.45 + 0.2 * h(i, j, 5));
      ys[n * 5] = 0;
      ys[n * 5 + 1] = low;
      ys[n * 5 + 2] = high;
      ys[n * 5 + 3] = mid;
      ys[n * 5 + 4] = top;
    }
  }
  /** The corner `(i, j)` of row `k`, in the room's frame. */
  const at = (i: number, j: number, k: number): Vec3 => {
    const n = j * P + i;
    const push = (amp[n] as number) * (PUSH[k] as number);
    return [i + (dirS[n] as number) * push, ys[n * 5 + k] as number, j + (dirD[n] as number) * push];
  };
  const roofAt = (i: number, j: number): number => ys[Math.round(j) * P * 5 + Math.round(i) * 5 + 4] as number;

  const lamps: Lamp[] = [];
  const ctx: Ctx = { b, maze, plan, salt, floorY: room.floorY, p, v, roofAt, lamps, rock: wallLayer };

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

  for (let r = 0; r < MAZE_ROWS; r++) {
    for (let c = 0; c < MAZE_COLS; c++) {
      if (!isOpen(maze, c, r)) continue;
      const cell = r * MAZE_COLS + c;
      const i0 = c * 2;
      const j0 = r * 2;
      // Floor and roof, a square at a time.
      for (let dj = 0; dj < 2; dj++) {
        for (let di = 0; di < 2; di++) {
          const i = i0 + di;
          const j = j0 + dj;
          const id = j * N + i;
          const fv = 0.88 + 0.24 * h(i, j, 6);
          const floorSurface = surf(ctx, FLOOR_LAYER, vary(FLOOR_ALBEDO, fv), [1, 0, 0], [0, 0, 1], { wear: 0.25, wearKind: "grime" });
          const f00: Vec3 = [i, 0, j];
          const f10: Vec3 = [i + 1, 0, j];
          const f11: Vec3 = [i + 1, 0, j + 1];
          const f01: Vec3 = [i, 0, j + 1];
          const fx = spill(i + 0.5, j + 0.5);
          b.poly([p(f00[0], 0, f00[2]), p(f10[0], 0, f10[2]), p(f11[0], 0, f11[2]), p(f01[0], 0, f01[2])], v(0, 1, 0), [fv, fv, fv], floorSurface, fx);
          if (raiseAt !== null && raiseAt.i === i && raiseAt.j === j) continue;
          const rv = 0.88 + 0.24 * h(i, j, 7);
          const roofSurface = surf(ctx, wallLayer, vary(WALL_ALBEDO, rv), [1, 0, 0], [0, 0, 1], { wear: 0.3, wearKind: "grime", wear2: rustNear, wearKind2: "rust" });
          rockQuad(at(i, j, 4), at(i + 1, j, 4), at(i + 1, j + 1, 4), at(i, j + 1, 4), [0, -1, 0], roofSurface, id + 6400 * 3, false);
        }
      }
      // Walls: along each edge that has rock beyond it, two segments of four bands.
      const edges: readonly (readonly [number, number, boolean, number, number])[] = [
        // [dc, dr, alongS, side (the lattice line), hint toward the open side (-1 or +1 along the normal axis)]
        [1, 0, false, i0 + 2, -1],
        [-1, 0, false, i0, 1],
        [0, 1, true, j0 + 2, -1],
        [0, -1, true, j0, 1],
      ];
      for (const [dc, dr, alongS, line, toward] of edges) {
        if (isOpen(maze, c + dc, r + dr)) continue;
        // The mouth's front wall is the jambs and the lintel (`dress.ts`).
        if (c === MOUTH_COL && r === 0 && dr === -1) continue;
        const damp = h(c, r, 8 + (dc + 1) * 3 + (dr + 1)) < 0.4;
        const hint: Vec3 = alongS ? [0, 0, toward] : [toward, 0, 0];
        const u: Vec3 = alongS ? [1, 0, 0] : [0, 0, 1];
        for (let seg = 0; seg < 2; seg++) {
          const along = (alongS ? i0 : j0) + seg;
          const pt = (a: number, k: number): Vec3 => (alongS ? at(a, line, k) : at(line, a, k));
          for (let k = 0; k < 4; k++) {
            const id = cell * 64 + (dc + 2) * 16 + (dr + 2) * 4 + seg * 2 + (k & 1) + 100000 * (k + 1);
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
  dress(ctx, raiseAt, (i, j) => at(i, j, 4));
  const arrays = b.take();
  return { arrays, triangles: arrays.indices.length / 3, rockVertices, rockTriangles, lamps };
}
