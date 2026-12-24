/**
 * The Ascent's cover, drawn (`coverGeometry.ts` lays it; `game/coldOpen/cover.ts` says where it stands and what it hides).
 *
 * - **The town's own light.** The meshes wear the town's solid material and draw order (`RailDraw`, handed from `townParts.ts`), so each piece sits in the
 *   same wet look, lamps, mist and ink edges as the town's props. Nothing here is a silhouette or a flat box.
 * - **Made behind the loading screen.** All the night's pieces are laid at once, one mesh for each search ground, when the renderer makes its late parts
 *   (the walk's `cover` is dealt when the night is planned, before). A frame only shows or hides a ground's mesh when the eye comes within
 *   `SHOW_REACH` of it or leaves; it builds, uploads and allocates nothing.
 * - **Only the Ascent's.** `journey.ts` hands the maker on; the main game never calls it, so it makes no mesh there.
 */
import { addToScene, disposeMeshGpu, removeFromScene, setMeshVisible, type Mesh } from "@babylonjs/lite";
import type { FrameUploads } from "@csarkosh/engine/game/lite/frameUploads";
import type { Cover } from "../game/coldOpen/cover.js";
import { leanMesh } from "../game/town/leanMesh.js";
import type { RailDraw } from "../game/town/railParts.js";
import type { TownGround } from "../game/town/townTypes.js";
import { createPackedMesh, packedBytes } from "../game/town/vertexPack.js";
import type { MeshArrays } from "../game/town/meshBuilder.js";
import { packSurface } from "../game/town/surfacePack.js";
import { coverGeometry } from "./coverGeometry.js";

/** How near the eye must be to a ground's pieces for its mesh to be drawn (m): the mist closes the night's road well inside it. */
export const SHOW_REACH = 90;

export type CoverStats = { meshes: number; pieces: number; vertices: number; triangles: number; bytes: number };

/** What the drawing calls on the engine: replaced in tests. */
export type CoverDeps = {
  create(draw: RailDraw, name: string, a: MeshArrays): Mesh;
  add(draw: RailDraw, mesh: Mesh): void;
  remove(draw: RailDraw, mesh: Mesh): void;
  show(mesh: Mesh, on: boolean): void;
  lean(mesh: Mesh): boolean;
};
export const ENGINE_DEPS: CoverDeps = {
  create(draw, name, a) {
    const mesh = createPackedMesh(draw.engine, name, a);
    if (draw.textured) mesh.pluginVertexData = packSurface(a.surface);
    mesh.material = draw.materials.solid;
    mesh.renderOrder = draw.orders.solid;
    return mesh;
  },
  add: (draw, mesh) => addToScene(draw.scene, mesh),
  remove(draw, mesh) {
    removeFromScene(draw.scene, mesh);
    disposeMeshGpu(mesh);
  },
  show: setMeshVisible,
  lean: leanMesh,
};

type Ground = { mesh: Mesh; x0: number; x1: number; z0: number; z1: number; shown: boolean; lean: boolean };

export type CoverDraw = {
  /** Each frame: makes the night's pieces the first time `pieces` is a list (a new list is a new night, and replaces them), and shows the grounds the eye is near. */
  frame(pieces: readonly Cover[] | undefined, eye: { readonly x: number; readonly z: number }): void;
  stats(): CoverStats;
  dispose(): void;
};

/** The distance from a point to a box on the ground plane. */
const away = (g: { x0: number; x1: number; z0: number; z1: number }, x: number, z: number): number => {
  const dx = Math.max(g.x0 - x, 0, x - g.x1), dz = Math.max(g.z0 - z, 0, z - g.z1);
  return Math.sqrt(dx * dx + dz * dz);
};

export function cover(draw: RailDraw, host: { uploads: FrameUploads }, ground: TownGround, deps: CoverDeps = ENGINE_DEPS): CoverDraw {
  let grounds: Ground[] = [];
  let built: readonly Cover[] | undefined;
  let gone = false;
  const stats: CoverStats = { meshes: 0, pieces: 0, vertices: 0, triangles: 0, bytes: 0 };
  let unlean = 0;

  const release = (): void => {
    for (const g of grounds) {
      deps.remove(draw, g.mesh);
      host.uploads.dropped();
    }
    grounds = [];
    stats.meshes = stats.pieces = stats.vertices = stats.triangles = stats.bytes = 0;
    unlean = 0;
  };

  const make = (pieces: readonly Cover[]): void => {
    release();
    built = pieces;
    const by = new Map<number, Cover[]>();
    for (const c of pieces) {
      const list = by.get(c.ground);
      if (list === undefined) by.set(c.ground, [c]);
      else list.push(c);
    }
    for (const [index, list] of by) {
      const { arrays } = coverGeometry(ground, list);
      const mesh = deps.create(draw, `ascent.cover.${index}`, arrays);
      deps.add(draw, mesh);
      const bytes = packedBytes(arrays.positions.length / 3, arrays.indices.length, draw.textured ? arrays.surface.length / 12 * 16 : 0);
      host.uploads.count("geometry", bytes, 4);
      host.uploads.made();
      let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
      for (let i = 0; i < arrays.positions.length; i += 3) {
        x0 = Math.min(x0, arrays.positions[i] as number); x1 = Math.max(x1, arrays.positions[i] as number);
        z0 = Math.min(z0, arrays.positions[i + 2] as number); z1 = Math.max(z1, arrays.positions[i + 2] as number);
      }
      // Hidden until the eye comes near.
      deps.show(mesh, false);
      grounds.push({ mesh, x0, x1, z0, z1, shown: false, lean: false });
      stats.meshes++;
      stats.pieces += list.length;
      stats.vertices += arrays.positions.length / 3;
      stats.triangles += arrays.indices.length / 3;
      stats.bytes += bytes;
    }
    unlean = grounds.length;
  };

  return {
    frame(pieces, eye) {
      if (gone) return;
      if (pieces !== undefined && pieces.length > 0 && pieces !== built) make(pieces);
      for (const g of grounds) {
        // Its arrays are let go once the GPU has them (`leanMesh.ts`).
        if (!g.lean && unlean > 0) {
          g.lean = deps.lean(g.mesh);
          if (g.lean) unlean--;
        }
        const want = away(g, eye.x, eye.z) <= SHOW_REACH;
        if (want !== g.shown) {
          g.shown = want;
          deps.show(g.mesh, want);
        }
      }
    },
    stats: () => ({ ...stats }),
    dispose() {
      gone = true;
      release();
      built = undefined;
    },
  };
}
