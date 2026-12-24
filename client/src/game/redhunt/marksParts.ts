/**
 * The way marks as meshes (`marks.ts` holds the geometry): all the things as one mesh on the church's material (`churchParts.ts`: nothing is loaded twice), and the stakes' enamel tags, one picture
 * and one merged mesh of quads for each site that has stakes (so at most three more draws), painted once with the sign pipeline the switchboard's plaques use (`signPaint.ts`: the picture is
 * both the colour and the emissive, scaled by the tier's `signGlow`).
 */
import {
  addToScene, createMeshFromData, createPbrMaterial, createTexture2DFromPixels, disposeMeshGpu, releaseTexture, removeFromScene, setPbrEmissive,
  type EngineContext, type MaterialPlugin, type Mesh, type PbrMaterialProps, type SceneContext, type Texture2D,
} from "@babylonjs/lite";
import { DRAW_ORDER } from "@csarkosh/engine/game/lite/drawOrder";
import { packedBytes } from "../town/vertexPack.js";
import type { World } from "../../wood/world/types.js";
import { layMesh, type LayDeps } from "./churchParts.js";
import { linearOf } from "./colour.js";
import { markGeometry, markTags } from "./marks.js";
import { nightFor } from "./night.js";
import { paintSign } from "./signPaint.js";

export type Marks = { dispose(): void };

/** The live enamel's emissive (`yards.ts`: `0x8a7b65`), roughness and metalness, as the switchboard's plaques have them. */
const ENAMEL = { emissive: 0x8a7b65, roughness: 0.52, metalness: 0.16 } as const;

export function createMarks(engine: EngineContext, scene: SceneContext, material: PbrMaterialProps, deps: LayDeps & { readonly air: () => MaterialPlugin }, world: World, tier: string): Marks {
  const meshes: Mesh[] = [];
  const textures: Texture2D[] = [];
  const g = markGeometry(world, tier);
  if (g.positions.length > 0) meshes.push(layMesh(engine, scene, material, deps, "red_marks", g));
  const glow = linearOf(ENAMEL.emissive);
  const gain = nightFor(tier).church.signGlow;
  for (const tag of markTags(world)) {
    const painted = paintSign(tag.layout);
    const q = tag.geometry;
    const mesh = createMeshFromData(engine, "red_marks_tag_" + tag.theme, q.positions, q.normals, q.indices, q.uvs);
    const props: Partial<PbrMaterialProps> = { baseColorFactor: [1, 1, 1, 1], metallicFactor: ENAMEL.metalness, roughnessFactor: ENAMEL.roughness, doubleSided: true, usePhysicalLightFalloff: true };
    if (painted !== null) {
      const texture = createTexture2DFromPixels(engine, painted.pixels, painted.width, painted.height, { srgb: true, minFilter: "linear", magFilter: "linear", mipMaps: true });
      textures.push(texture);
      props.baseColorTexture = texture;
      props.emissiveTexture = texture;
    }
    const mat = createPbrMaterial(props as PbrMaterialProps);
    setPbrEmissive(mat, painted === null ? [0, 0, 0] : [glow[0]! * gain, glow[1]! * gain, glow[2]! * gain]);
    mat.plugins = [deps.air()];
    mesh.material = mat;
    mesh.renderOrder = DRAW_ORDER.scenery;
    deps.uploads.count("geometry", packedBytes(q.positions.length / 3, q.indices.length, 0), 4);
    addToScene(scene, mesh);
    meshes.push(mesh);
  }
  return {
    dispose() {
      for (const mesh of meshes) {
        removeFromScene(scene, mesh);
        disposeMeshGpu(mesh);
      }
      meshes.length = 0;
      for (const t of textures) releaseTexture(t);
      textures.length = 0;
    },
  };
}
