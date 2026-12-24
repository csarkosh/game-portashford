/**
 * What stands along the edge of the ground a walker may walk: the thing that stops them, made visible. The walking rule (`wood/world/walk.ts`) keeps a body to the paths, the glade and the sites, and the wood beside
 * them was open between its trunks, so the stop was a wall nobody could see. Here every stretch of that edge is given something a person would not walk through: a thicket of young firs and bramble canes, a ruined
 * stone wall, a fallen trunk, a rotten palisade, and now and then the shell of an abandoned hut set back among the trees. Stretches of some nine metres are of one kind, so an edge reads as a place and not as noise.
 *
 * Pure, and visual only (as `wood.ts`): the same seed gives the same edge, nothing that plays may read it, and nothing here is solid; it stands where the rule already stops the walker. Sites keep their own fences
 * and the church its wall, so nothing is put within them.
 */
import { hash01 } from "../town/meshBuilder.js";
import type { Point } from "../../wood/region.js";
import { cellDist } from "../../wood/world/geom.js";
import { dist } from "../../wood/world/rand.js";
import type { World } from "../../wood/world/types.js";
import { onGround } from "../../wood/world/walk.js";
import type { Fir, Plant } from "./wood.js";

/** The grid the edge is looked for on, metres, and how far past the edge a thing may stand. */
export const EDGE_STEP = 0.95;
export const EDGE_DEPTH = 1.5;
/** A stretch of one kind, metres. */
export const EDGE_RUN = 9;
/** The least distance between two huts, and a hut's half length along the path and half depth, metres. */
export const HUT_APART = 42;
export const HUT_HALF = { along: 2.2, deep: 1.6 } as const;
/** How far a hut's middle stands behind the edge, metres. */
export const HUT_BACK = 2.6;

export type EdgeKind = "bramble" | "wall" | "log" | "stakes";
/** One thing on the edge: where, the unit direction away from the walkable ground, and two numbers of its own, 0 to 1. */
export type EdgePiece = { kind: EdgeKind; x: number; z: number; nx: number; nz: number; a: number; b: number };
/** A hut: its middle, and the unit direction from the path to it. */
export type Hut = { x: number; z: number; nx: number; nz: number; a: number };
export type Edge = { pieces: EdgePiece[]; young: Fir[]; ferns: Plant[]; huts: Hut[] };

const RING = 12;
const DIRS: Point[] = Array.from({ length: RING }, (_, k) => ({ x: Math.cos((k / RING) * Math.PI * 2), z: Math.sin((k / RING) * Math.PI * 2) }));

/** The kind of the stretch a point is in. */
function runKind(x: number, z: number, seed: number): EdgeKind | "thicket" {
  const u = hash01((Math.floor(x / EDGE_RUN) + 4096) * 8192 + Math.floor(z / EDGE_RUN) + 4096, seed + 31);
  return u < 0.58 ? "thicket" : u < 0.74 ? "wall" : u < 0.88 ? "log" : "stakes";
}

/** Whether a hut at `h` covers `p`, with `by` metres to spare. */
export function inHut(h: Hut, p: Point, by = 0): boolean {
  const dx = p.x - h.x, dz = p.z - h.z;
  return Math.abs(dx * h.nx + dz * h.nz) < HUT_HALF.deep + by && Math.abs(-dx * h.nz + dz * h.nx) < HUT_HALF.along + by;
}

/**
 * The edge of a world. `reach` is a quick over-estimate of a point's distance to walkable ground (`wood.ts` `groundReach`), by which most of the grid is passed over. Low plants fewer young firs and ferns.
 */
export function edgeOf(world: World, low: boolean, reach: (p: Point) => number): Edge {
  const out: Edge = { pieces: [], young: [], ferns: [], huts: [] };
  const seed = world.seed;
  const span = world.radius + 6;
  const n = Math.ceil((2 * span) / EDGE_STEP);
  const hutSpots: { p: Point; nx: number; nz: number; a: number }[] = [];
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const at = j * n + i;
      const x = world.tower.x - span + (i + 0.5 + 0.5 * (hash01(at, seed + 1) - 0.5)) * EDGE_STEP;
      const z = world.tower.z - span + (j + 0.5 + 0.5 * (hash01(at, seed + 2) - 0.5)) * EDGE_STEP;
      const p = { x, z };
      if (reach(p) > EDGE_DEPTH + 1.2 || dist(p, world.tower) < world.wall + 1) continue;
      let sited = false;
      for (const area of world.areas) if (dist(p, area.origin) < 100 && cellDist(area, p) < 1.3) sited = true;
      if (sited || onGround(world, p, 0)) continue;
      // The walkable ground about it: how near, and on which side.
      let sx = 0, sz = 0, near = 0;
      for (const depth of [0.3, 0.52, 0.95, EDGE_DEPTH]) {
        for (const d of DIRS) {
          if (!onGround(world, { x: x + d.x * depth, z: z + d.z * depth }, 0)) continue;
          sx += d.x;
          sz += d.z;
        }
        if (sx !== 0 || sz !== 0) { near = depth; break; }
      }
      if (near === 0) continue;
      let poled = false;
      for (const line of world.poles) for (const q of line) if (dist(q, p) < 0.7) poled = true;
      if (poled) continue;
      const l = Math.hypot(sx, sz);
      const nx = l < 1e-6 ? 1 : -sx / l, nz = l < 1e-6 ? 0 : -sz / l;
      const a = hash01(at, seed + 3), b = hash01(at, seed + 4), c = hash01(at, seed + 5);
      const kind = runKind(x, z, seed);
      const front = near <= 0.52;
      if (c < (low ? 0.25 : 0.6)) out.ferns.push({ x: x + nx * 0.2, z: z + nz * 0.2, size: 1.5 + 1.1 * a, turn: b * Math.PI * 2, flat: 0.8 + 0.4 * c });
      if (front && hash01(at, seed + 6) < 0.05) hutSpots.push({ p, nx, nz, a });
      if (kind === "thicket" || !front) {
        if (b < (low ? 0.4 : 0.7)) {
          const width = 0.26 + 0.24 * a;
          out.young.push({ x: x + nx * 0.45, z: z + nz * 0.45, r: 0.04 + 0.05 * a, width, height: width * (1.15 + 0.6 * c), turn: c * Math.PI * 2 });
        } else out.pieces.push({ kind: "bramble", x, z, nx, nz, a, b });
      } else if (kind === "log") out.pieces.push({ kind: b < 0.2 ? "log" : "bramble", x, z, nx, nz, a, b: c });
      else if (kind === "wall") out.pieces.push({ kind: "wall", x, z, nx, nz, a, b: c }); else out.pieces.push({ kind: "stakes", x, z, nx, nz, a, b: c });
    }
  }
  // The huts: set back from the edge where the whole of one stands clear of every place a walker can be, far from one another.
  for (const s of hutSpots) {
    const h: Hut = { x: s.p.x + s.nx * (HUT_BACK + HUT_HALF.deep - 1), z: s.p.z + s.nz * (HUT_BACK + HUT_HALF.deep - 1), nx: s.nx, nz: s.nz, a: s.a };
    if (out.huts.some((q) => dist(q, h) < HUT_APART) || dist(h, world.tower) < world.glade + 6) continue;
    let clear = true;
    for (let u = -1; u <= 1 && clear; u++) {
      for (let v = -1; v <= 1 && clear; v++) {
        const q = { x: h.x + h.nx * v * (HUT_HALF.deep + 0.4) - h.nz * u * (HUT_HALF.along + 0.4), z: h.z + h.nz * v * (HUT_HALF.deep + 0.4) + h.nx * u * (HUT_HALF.along + 0.4) };
        if (onGround(world, q, 0.3)) clear = false;
        for (const area of world.areas) if (dist(q, area.origin) < 100 && cellDist(area, q) < 2) clear = false;
      }
    }
    if (clear) out.huts.push(h);
  }
  // Nothing of the edge stands in a hut.
  if (out.huts.length > 0) {
    const free = (p: Point): boolean => !out.huts.some((h) => inHut(h, p, 0.5));
    out.pieces = out.pieces.filter(free);
    out.young = out.young.filter(free);
    out.ferns = out.ferns.filter(free);
  }
  return out;
}
