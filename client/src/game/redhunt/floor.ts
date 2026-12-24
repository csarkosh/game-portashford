/**
 * The Red Hunt's floor: the wet forest ground under the whole world, as pure functions from a `World` to packed arrays. Nothing here touches
 * the GPU or the DOM; the scene turns each cell into a mesh on the town's surface material (`renderer.ts`).
 *
 * What is drawn follows the live game's ground (`wood/forest.ts`): worn earth where a trail runs and dark moss in the wood, the one blended into the
 * other over the same band, `smoothstep(1.12, 2.63, distance to the trail's centre line)` (`trailBlend`; the distance is `trails.ts`). Here both are the
 * town's `mud` layer: the trail is mud tinted to worn earth, the wood is mud tinted toward moss with the `moss` wear overlay's amount rising with the blend,
 * which breaks it into patches by the material's own noise. The tint blends between vertices, so the band's soft edge is one continuous ramp; no vertex
 * changes layer there. Only a site's cells change layer: they keep the town's `gravel` (darkened), within `CELL_LAYER` of a cell.
 *
 * The rules decide the world: the band is made from the paths' own centre lines, which the walking rule (`onGround`) keeps a body on, so
 * nothing is drawn as a trail where the rule refuses one. The glade is the wood's floor but for the tracks worn across it (`trails.ts`, `gladeTracks`) and the
 * trodden plate at the belfry's foot (`CHURCH_WORN`); the junctions and each area's cells are trail surface too (the cells darker). The firs' moon shadows are
 * baked into the colour (`moon.ts`). The same seed gives the same floor: no random number and no clock.
 */
import { layerIndex } from "../town/townLayers.js";
import { WEAR_KIND_NUMBER } from "../town/townSurface.js";
import type { Point } from "../../wood/region.js";
import { cellDist } from "../../wood/world/geom.js";
import type { World } from "../../wood/world/types.js";
import { shadeAt as moonShade } from "./moon.js";
import { linearOf } from "./colour.js";
import { NIGHT, nightFor } from "./night.js";
import { GROUND_Y } from "./redWorld.js";
import { woodOf, type Wood } from "./wood.js";
import { CHURCH_WORN, trailDistance } from "./trails.js";

/** A cell's side, metres. */
export const FLOOR_CELL = 32;
/** The grid step inside a cell, metres: 1 on the tiers above Low, 2 on Low. */
export const FLOOR_STEP = (low: boolean): number => (low ? 2 : 1);
/** How far past the world's farthest point the floor reaches, metres (the fog has taken it by then). */
export const FLOOR_MARGIN = 40;
/** A cell farther than this from the player is not drawn, metres: the fog has taken it. */
export const FLOOR_SHOWN = 66;

/** The floor's reach from the tower: the world's farthest point and the margin. */
export const floorReach = (world: World): number => world.radius + FLOOR_MARGIN;

/** The band the trail fades over, metres from its centre line (the live game's: `forest.ts`). */
export const TRAIL_EDGE = { near: 1.12, far: 2.63 } as const;

/** Packed mesh arrays as `createPackedMesh` takes them, with the surface records `packSurface` takes (twelve floats a vertex). */
export type FloorGeo = { positions: Float32Array; normals: Float32Array; colors: Float32Array; uvs: Float32Array; surface: Float32Array; indices: Uint32Array };

/** One cell of the floor: its grid place (`floor(x / FLOOR_CELL)`, `floor(z / FLOOR_CELL)`), its centre, and its arrays. */
export type FloorMesh = { i: number; j: number; x: number; z: number; geo: FloorGeo };

const smoothstep = (a: number, b: number, x: number): number => {
  const t = x <= a ? 0 : x >= b ? 1 : (x - a) / (b - a);
  return t * t * (3 - 2 * t);
};

/** How much of the wood a point has: 0 on the trail, 1 in the wood, by the distance `d` to the trail's centre line. */
export function trailBlend(d: number): number {
  return smoothstep(TRAIL_EDGE.near, TRAIL_EDGE.far, d);
}

// ---- the floor's colours ----

/**
 * The live game's two colours (`forest.ts`): worn earth on the trail, dark moss in the wood. They were tints on one texture whose mean the engine
 * divides out; the town's layers keep their own colour, so each is divided by the mean of the layer it tints (mud's, as decoded: linear 0.126,
 * 0.088, 0.046), which gives the same picture's mean. The trail is the wood's own `mud` layer, paler: no change of material, the blend between
 * the two is the tint and the moss wear amount, both continuous through `trailBlend`. A site's cells keep the gravel they had, darkened (`gravel`'s mean
 * is linear 0.142, 0.118, 0.091), until the sites are rebuilt.
 */
const GRAVEL_MEAN = [0.142, 0.118, 0.091] as const;
const MUD_MEAN = [0.126, 0.088, 0.046] as const;
/** How much of the live colour the floor takes is the tier's (`night.ts`: the live game lit it by day-bright lights; this one is lit by the moon and the torch). */
const tintOver = (hex: number, mean: readonly number[], gain: number): [number, number, number] =>
  linearOf(hex).map((v, k) => (v / (mean[k] as number)) * gain) as [number, number, number];
type Tints = { wear: number; earth: [number, number, number]; moss: [number, number, number]; cellEarth: [number, number, number] };
const tintsOf = (trail: number, wood: number, wear: number): Tints => ({ wear, earth: tintOver(0xaca499, MUD_MEAN, trail), moss: tintOver(0x414744, MUD_MEAN, wood), cellEarth: tintOver(0xaca499, GRAVEL_MEAN, trail) });
const TINTS = { high: tintsOf(NIGHT.high.floorTrail, NIGHT.high.floorWood, NIGHT.high.mossWear), low: tintsOf(NIGHT.low.floorTrail, NIGHT.low.floorWood, NIGHT.low.mossWear) };
/** An area's cells are gravel darkened this much. */
const CELL_DARKEN = 0.15;
/** How far into an area's cells a vertex wears the gravel of the cells (a cell's own edge is a layer change, by the tint's blend). */
const CELL_LAYER = 0.75;
/** One texture tile's side, metres, for both layers (gravel is 2.1 and mud 2.0 in the manifest; one value keeps the UV continuous where a site's cells change layer). */
const TILE = 2;

/**
 * The trail surface's distance from `p`: a path's centre line, a junction's disc on a path, or a glade track (`gladeTracks`),
 * whichever is nearest. The glade and the church's ground are the wood's floor but for the tracks and the belfry's plate (`CHURCH_WORN`). Beside it, how far into an area's cells `p` stands.
 */
function groundOf(world: World, p: Point): { d: number; cell: number } {
  let d = trailDistance(world, p);
  for (const j of world.junctions) {
    if (j.r > world.half && j.kind !== "glade") d = Math.min(d, Math.max(0, Math.hypot(p.x - j.at.x, p.z - j.at.z) - j.r));
  }
  let cell = Infinity;
  for (const area of world.areas) {
    if (Math.hypot(p.x - area.origin.x, p.z - area.origin.z) > 80) continue;
    cell = Math.min(cell, cellDist(area, p));
  }
  return { d, cell };
}

/** The wobble's amplitude, and the factor it is applied to the band's distance with, metres. */
const WOBBLE_AMPLITUDE = 0.5, WOBBLE_SCALE = 0.4;
/** How far the wobble moves the band's edge, metres: the two above multiplied. */
export const WOBBLE_REACH = WOBBLE_AMPLITUDE * WOBBLE_SCALE;
/** A slow, deterministic wobble of the band's edge, from the position alone (the live game's has a noise term too). */
const wobble = (x: number, z: number): number => WOBBLE_AMPLITUDE * Math.sin(x * 0.83 + Math.sin(z * 0.31) * 1.7) * Math.sin(z * 0.71 + Math.sin(x * 0.27) * 1.3);
const shadeAt = (x: number, z: number): number => 0.86 + 0.08 * Math.sin(x * 0.21 + Math.sin(z * 0.13) * 2) + 0.06 * Math.sin(z * 0.27 + Math.sin(x * 0.17) * 2.3);

const GRAVEL = layerIndex("gravel");
const MUD = layerIndex("mud");
const MOSS_KIND = WEAR_KIND_NUMBER.moss;

/** One cell's arrays: a grid of `FLOOR_CELL / step + 1` vertices a side, the cell's own corner first. */
function cellOf(world: World, wood: Wood, ci: number, cj: number, step: number, tints: Tints, yard: number): FloorGeo {
  const n = FLOOR_CELL / step + 1;
  const count = n * n;
  const positions = new Float32Array(count * 3), normals = new Float32Array(count * 3), colors = new Float32Array(count * 4);
  const uvs = new Float32Array(count * 2), surface = new Float32Array(count * 12);
  const indices = new Uint32Array((n - 1) * (n - 1) * 6);
  for (let a = 0; a < n; a++) {
    for (let b = 0; b < n; b++) {
      const v = a * n + b;
      const x = ci * FLOOR_CELL + a * step, z = cj * FLOOR_CELL + b * step;
      const { d, cell } = groundOf(world, { x, z });
      // A site's cells are trail surface (distance 0) and keep their gravel.
      const wob = wobble(x, z) * WOBBLE_SCALE;
      // Pale where a trail surface or the belfry's trodden plate is: the paler of the two.
      const blend = Math.min(trailBlend(Math.min(d, cell) + wob), smoothstep(CHURCH_WORN, CHURCH_WORN + 1.5, Math.hypot(x - world.tower.x, z - world.tower.z) + wob));
      const cells = cell < CELL_LAYER;
      const dark = 1 - CELL_DARKEN * (1 - smoothstep(0, 1.5, cell));
      // The moon's shadows of the firs are baked into the colour (the engine has no shadow map): see `moon.ts`.
      const shade = shadeAt(x, z) * dark * moonShade(wood, { x, z });
      // Inside the church's wall the yard is darker; the gain is back to 1 over the last metre before the wall, so no seam shows at the gateways.
      const inner = 1 - (1 - yard) * (1 - smoothstep(world.wall - 1, world.wall, Math.hypot(x - world.tower.x, z - world.tower.z)));
      const tint: [number, number, number] = [0, 0, 0];
      const earth = cells ? tints.cellEarth : tints.earth;
      for (let k = 0; k < 3; k++) tint[k] = ((earth[k] as number) * (1 - blend) + (tints.moss[k] as number) * blend) * shade * inner;
      positions.set([x, GROUND_Y, z], v * 3);
      normals.set([0, 1, 0], v * 3);
      // Before the textures land the floor is the flat colour the tint would give a layer of mean colour.
      const flat = cells ? GRAVEL_MEAN : MUD_MEAN;
      colors.set([tint[0] * flat[0], tint[1] * flat[1], tint[2] * flat[2], 1], v * 4);
      uvs.set([x / TILE, z / TILE], v * 2);
      surface.set([cells ? GRAVEL : MUD, tints.wear * blend, MOSS_KIND, 0, tint[0], tint[1], tint[2], 0, 0, 0, 0, 0], v * 12);
    }
  }
  let t = 0;
  for (let a = 0; a < n - 1; a++) {
    for (let b = 0; b < n - 1; b++) {
      const p = a * n + b;
      // Wound as the town's polygons are (`MeshBuilder.poly`): against the right-handed turn of the corners, so the front face looks up (+y).
      indices.set([p, p + n + 1, p + 1, p, p + n, p + n + 1], t);
      t += 6;
    }
  }
  return { positions, normals, colors, uvs, surface, indices };
}

/** The floor's cells: every `FLOOR_CELL` square that touches the disc of `floorReach` round the tower, shaded by the shadows of `wood`'s firs. */
export function floorGeometry(world: World, low: boolean, wood: Wood = woodOf(world, low), yard: number = nightFor(low ? "low" : "high").floorYard): FloorMesh[] {
  const reach = floorReach(world), step = FLOOR_STEP(low);
  const cells: FloorMesh[] = [];
  const i0 = Math.floor((world.tower.x - reach) / FLOOR_CELL), i1 = Math.floor((world.tower.x + reach) / FLOOR_CELL);
  const j0 = Math.floor((world.tower.z - reach) / FLOOR_CELL), j1 = Math.floor((world.tower.z + reach) / FLOOR_CELL);
  for (let i = i0; i <= i1; i++) {
    for (let j = j0; j <= j1; j++) {
      // The nearest point of the square to the tower is inside the disc.
      const nx = Math.max(i * FLOOR_CELL, Math.min(world.tower.x, (i + 1) * FLOOR_CELL));
      const nz = Math.max(j * FLOOR_CELL, Math.min(world.tower.z, (j + 1) * FLOOR_CELL));
      if (Math.hypot(nx - world.tower.x, nz - world.tower.z) > reach) continue;
      cells.push({ i, j, x: (i + 0.5) * FLOOR_CELL, z: (j + 0.5) * FLOOR_CELL, geo: cellOf(world, wood, i, j, step, low ? TINTS.low : TINTS.high, yard) });
    }
  }
  return cells;
}

/** Whether a cell is drawn for a player at `p`: its centre is within the shown range plus the cell's own half-diagonal. */
export function floorShown(cell: { x: number; z: number }, p: Point): boolean {
  return Math.hypot(cell.x - p.x, cell.z - p.z) <= FLOOR_SHOWN + FLOOR_CELL * Math.SQRT1_2;
}

