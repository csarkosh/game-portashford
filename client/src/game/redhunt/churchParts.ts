/**
 * The church as meshes (`church.ts` holds the geometry): the belfry and the churchyard wall as one mesh on the town's surface layers, the bell as a mesh of its own so that it can swing.
 * The meshes are made the way the floor's are (`renderer.ts`): `createPackedMesh`, the surface records packed by `packSurface`, a material of the town's surface plugin
 * over the textures the floor already loads (nothing is loaded twice), under the engine's air, lit by the moon and the torch as the floor is. The moon's baked floor shade
 * is not carried to the church.
 */
import { yardGeometry } from "./yard.js";
import {
  addToScene, createPbrMaterial, disposeMeshGpu, markMaterialUboDirty, removeFromScene, setPbrMetallicReflectance,
  type EngineContext, type MaterialPlugin, type Mesh, type PbrMaterialProps, type SceneContext,
} from "@babylonjs/lite";
import { baseColourPlugin } from "@csarkosh/engine/game/lite/forestPlugins";
import { DRAW_ORDER } from "@csarkosh/engine/game/lite/drawOrder";
import { PROP_ROUGHNESS } from "@csarkosh/engine/game/propBoxes";
import { createPackedMesh, packedBytes } from "../town/vertexPack.js";
import { packSurface } from "../town/surfacePack.js";
import { townSurfacePlugin, type TownReady } from "../town/townMaterial.js";
import type { TownTextures } from "../town/townTextures.js";
import type { World } from "../../wood/world/types.js";
import type { MeshArrays } from "../town/meshBuilder.js";
import { BELL_HANG, bellGeometry, bellQuaternionInto, belfryGeometry, flatColours, joinArrays, wallGeometry } from "./church.js";
import { churchFrame, churchPoint } from "./churchFrame.js";
import { GROUND_Y } from "./redWorld.js";
import { nightFor } from "./night.js";

/** What the church's meshes need from the scene: the floor's textures and readiness record (so nothing is loaded twice), the engine's air and the loading screen's counters. */
export type ChurchDeps = {
  readonly textures: TownTextures;
  readonly ready: TownReady;
  readonly air: () => MaterialPlugin;
  readonly uploads: { count(kind: string, bytes: number, ...rest: number[]): void };
};

export type Church = {
  /** The bell, hung from the yoke: `swing(angle)` turns it about the axis through the hang point along the church's `forward` (radians, positive toward `right`). */
  readonly bell: { swing(angle: number): void };
  /** The material the church's meshes wear, which the floor's `markMaterialUboDirty` must also reach when the textures land. */
  readonly material: PbrMaterialProps;
  dispose(): void;
};

/** What a church-material mesh needs from the scene (`ChurchDeps` less what only the church reads). */
export type LayDeps = { readonly uploads: ChurchDeps["uploads"] };

/** A mesh of the town's surface records on the church's material, added to the scene: the one way the church's pieces (and the phone's) become meshes. */
export function layMesh(engine: EngineContext, scene: SceneContext, material: PbrMaterialProps, deps: LayDeps, name: string, g: MeshArrays): Mesh {
  flatColours(g);
  const mesh = createPackedMesh(engine, name, g);
  mesh.pluginVertexData = packSurface(g.surface);
  mesh.material = material;
  mesh.renderOrder = DRAW_ORDER.scenery;
  deps.uploads.count("geometry", packedBytes(g.positions.length / 3, g.indices.length, g.surface.byteLength), 4);
  addToScene(scene, mesh);
  return mesh;
}

export function createChurch(engine: EngineContext, scene: SceneContext, world: World, tier: string, deps: ChurchDeps): Church {
  const low = tier === "low";
  const material = createPbrMaterial({ baseColorFactor: [1, 1, 1, 1], metallicFactor: 0, roughnessFactor: PROP_ROUGHNESS, usePhysicalLightFalloff: true });
  setPbrMetallicReflectance(material, { color: [1, 1, 1], f0Factor: nightFor(tier).floorSpecular });
  material.plugins = [baseColourPlugin(), townSurfacePlugin(deps.textures, deps.ready, low, undefined, false, undefined, true), deps.air()];
  if (deps.ready.townReady[0] === 1) markMaterialUboDirty(material);
  const meshes: Mesh[] = [];
  const make = (name: string, g: MeshArrays): Mesh => {
    const mesh = layMesh(engine, scene, material, deps, name, g);
    meshes.push(mesh);
    return mesh;
  };
  make("red_church", joinArrays([belfryGeometry(world, tier), wallGeometry(world, tier)]));
  make("red_churchyard", yardGeometry(world, tier));
  const bell = make("red_bell", bellGeometry(tier));
  const frame = churchFrame(world);
  // The hang point never moves: set once. Each swing only writes the quaternion's four numbers in place (nothing allocated per frame).
  const hang = churchPoint(frame, BELL_HANG.x, BELL_HANG.z);
  bell.position.set(hang.x, GROUND_Y + BELL_HANG.y, hang.z);
  const q: [number, number, number, number] = [0, 0, 0, 1];
  const swing = (angle: number): void => {
    bellQuaternionInto(q, frame, angle);
    bell.rotationQuaternion.set(q[0], q[1], q[2], q[3]);
  };
  return {
    bell: { swing },
    material,
    dispose() {
      for (const mesh of meshes) {
        removeFromScene(scene, mesh);
        disposeMeshGpu(mesh);
      }
      meshes.length = 0;
    },
  };
}
