/** Depth-clipped ground fog. Each instance bounds a bank. Its inward faces cover rays even inside the mist. */
import {
  addToScene, createMeshFromData, createPbrMaterial, disposeMeshGpu, markMaterialUboDirty, removeFromScene, setMeshVisible, setThinInstanceCount,
  setThinInstances, flushThinInstances, type Mesh, type MaterialPlugin, type SceneContext,
} from "@babylonjs/lite";
import type { RenderMakeLate } from "@csarkosh/engine/game/lite/renderGame";
import { FRAME_BLOCK, FRAME_PROJECTION_NAME } from "@csarkosh/engine/game/lite/frameBlock";
import { SEE_THROUGH_ORDER } from "@csarkosh/engine/game/lite/drawOrder";
import type { Point } from "../../wood/region.js";
import type { World } from "../../wood/world/types.js";
import { GROUND_Y } from "./redWorld.js";
import { mistBands, nearestBands, type Band } from "./mistPlace.js";
import { mistCap, MIST } from "./night.js";
import { mistCode } from "./mistCode.js";
import { linearOf } from "./colour.js";
import source from "./shaders/mist.wgsl?raw";

/** The eye moves this far (metres) before the nearest bands are chosen again: a cost setting (how often the instance buffer is rewritten), not a look value, so it stays here. */
const REMAKE = 3;

export type Mist = {
  /** Places the nearest bands to `eye` (when it has moved) and advances the clock. */
  frame(eye: Point, seconds: number): void;
  /** The mist's colour (linear) from the next frame: the night's cold grey at no hunt, the cinder at full hell (`hell.ts`). Read, not kept. */
  colour(c: { r: number; g: number; b: number }, strength: number): void;
  /** Bands drawn by the last frame. */
  readonly shown: number;
  dispose(scene: SceneContext): void;
};

/** The mist of `world` on `tier`, in `scene`, under the engine's `air` plugin. */
export function createMist(make: RenderMakeLate, world: World, tier: string): Mist | undefined {
  const { engine, scene, behind } = make;
  if (!behind) return undefined;
  const air = make.air();
  const cap = mistCap(tier);
  const bands = mistBands(world);
  const [definitions, body] = source.split("/*@body*/") as [string, string];
  const tint = linearOf(MIST.colour);
  const code = mistCode(body).replaceAll("mistProjection", FRAME_BLOCK + "." + FRAME_PROJECTION_NAME)
    .replaceAll("mistSteps", tier === "low" ? "2" : "4");
  let clock = 0, soot = 0;
  const mistPlugin: MaterialPlugin = {
    name: "RedMist", priority: 200,
    getUniformBlocks: () => [make.shared],
    getSamplers: () => [{ texture:"mistDepth", sampleType:"unfilterable-float" as const }],
    bindTextures(out) { out.push({ texture:behind.depth(), sampler:false }); },
    getVaryings: () => [{name:"vMist",type:"vec4<f32>"}],
    getUniforms: () => ({ ubo: [{ name: "mistTime", type: "f32" }, { name: "mistSoot", type: "f32" }, { name: "mistR", type: "f32" }, { name: "mistG", type: "f32" }, { name: "mistB", type: "f32" }] }),
    writeUbo(data, offsets) {
      const at = offsets.get("mistTime"), r = offsets.get("mistR"), g = offsets.get("mistG"), b = offsets.get("mistB");
      const level = offsets.get("mistSoot");
      if (level !== undefined) data[level / 4] = soot;
      if (at !== undefined) data[at / 4] = clock;
      if (r !== undefined) data[r / 4] = tint[0];
      if (g !== undefined) data[g / 4] = tint[1];
      if (b !== undefined) data[b / 4] = tint[2];
    },
    getCustomCode: stage => stage === "fragment" ? {
      CUSTOM_FRAGMENT_DEFINITIONS: definitions,
      CUSTOM_FRAGMENT_BEFORE_LIGHTS: code,
      CUSTOM_FRAGMENT_BEFORE_FINALCOLORCOMPOSITION: `alpha=mistAlpha;color=mistLight*vec3<f32>(material.mistR,material.mistG,material.mistB);`,
    } : {
      CUSTOM_VERTEX_MAIN_END: `
        out.vMist=vec4<f32>(finalWorld[3].xz,length(finalWorld[0].xyz),finalWorld[1].y);
        out.clipPos.z=0.5*out.clipPos.w;`,
    },
  };
  // The lighting's specular is added to alpha after the material's shading: the colour is returned with the band's own alpha, after the air.
  const output: MaterialPlugin = {
    name: "RedMistOpacity", priority: (air.priority ?? 500) + 1,
    getCustomCode: stage => stage === "fragment" ? { CUSTOM_FRAGMENT_BEFORE_FRAGCOLOR: "if(mistAlpha<1.0){return vec4<f32>(color,mistAlpha);}" } : null,
  };
  const material = createPbrMaterial({ baseColorFactor: [1, 1, 1, 1], metallicFactor: 0, roughnessFactor: 1, alphaBlend: true, directIntensity: 0, environmentIntensity: 0 });
  material.plugins = [mistPlugin, air, output];
  const pos=new Float32Array([-1,-1,-1, 1,-1,-1, 1,1,-1, -1,1,-1, -1,-1,1, 1,-1,1, 1,1,1, -1,1,1]);
  const indices=new Uint32Array([2,1,0,3,2,0, 5,6,4,6,7,4, 5,4,0,1,5,0, 6,5,1,2,6,1, 7,6,2,3,7,2, 4,7,3,0,4,3]);
  const mesh: Mesh = createMeshFromData(engine,"red_mist",pos,pos.slice(),indices,new Float32Array(16));
  mesh.afterBreak = true;
  mesh.material = material;
  mesh.renderOrder = SEE_THROUGH_ORDER.mist;
  mesh.sortOrigin = [0, 0, 0];
  const matrices = new Float32Array(Math.max(cap, 1) * 16);
  setThinInstances(mesh, matrices, cap);
  setThinInstanceCount(mesh, 0);
  setMeshVisible(mesh, false);
  addToScene(scene, mesh);
  let shown = 0;
  let at: Point | undefined;
  const write = (near: readonly Band[]): void => {
    near.forEach((band, i) => {
      const o = i * 16;
      const radius = band.width * 0.5;
      matrices.fill(0, o, o + 16);
      matrices[o] = matrices[o + 10] = radius;
      matrices[o + 5] = band.height;
      matrices[o + 12] = band.x; matrices[o + 13] = GROUND_Y; matrices[o + 14] = band.z; matrices[o + 15] = 1;
    });
    if (near.length !== shown) {
      shown = near.length;
      setThinInstanceCount(mesh, shown);
      setMeshVisible(mesh, shown > 0);
    }
    if (shown > 0) flushThinInstances(mesh, 0, shown);
  };
  return {
    frame(eye, seconds) {
      clock = seconds;
      markMaterialUboDirty(material);
      if (at !== undefined && Math.hypot(eye.x - at.x, eye.z - at.z) < REMAKE) return;
      at = { x: eye.x, z: eye.z };
      write(nearestBands(bands, eye, cap));
    },
    colour(c, strength) {
      soot=strength;
      tint[0] = c.r;
      tint[1] = c.g;
      tint[2] = c.b;
    },
    get shown() { return shown; },
    dispose(s) {
      removeFromScene(s, mesh);
      disposeMeshGpu(mesh);
      // The lite API has no call that frees a PBR material (its pipeline and uniform block are the engine's, shared by key and released with the mesh's last claim),
      // and a mesh's `material` is not optional, so the mesh is let go with it; the material's plugins, which close over this mist's clock, are dropped.
      material.plugins = [];
    },
  };
}
