/** One depth-tested draw shared by both headlights. Only the entry faces
 * of the small hull run the volume integral, and only while driving lit. */
import { addToScene, createMeshFromData, createPbrMaterial, disposeMeshGpu, flushThinInstances, markMaterialUboDirty, removeFromScene, setMeshVisible, setThinInstances, type MaterialPlugin } from "@babylonjs/lite";
import { FRAME_BLOCK, FRAME_PROJECTION_NAME } from "@csarkosh/engine/game/lite/frameBlock";
import type { RenderLamp, RenderMakeLate } from "@csarkosh/engine/game/lite/renderGame";
import { SEE_THROUGH_ORDER } from "@csarkosh/engine/game/lite/drawOrder";
import { BEAM_SPREAD } from "./headlights.js";
import source from "./shaders/beamMist.wgsl?raw";

const REACH = 44, UP = 0.076, X = 1.02, Y = 0.18;

export function beamCode(low: boolean): string {
  const taps = low ? 6 : 10;
  return source.replaceAll("__P__", `${FRAME_BLOCK}.${FRAME_PROJECTION_NAME}`)
    .replaceAll("__W__", String(BEAM_SPREAD)).replaceAll("__H__", String(UP))
    .replaceAll("__X__", String(X)).replaceAll("__Y__", String(Y))
    .replaceAll("__FAR__", REACH.toFixed(1)).replaceAll("__N__", String(taps)).replaceAll("__NF__", taps.toFixed(1));
}

/** Orthonormal frame with +z along the pitched beam. */
export function placeBeam(m: Float32Array, at: RenderLamp["at"]): void {
  const c = Math.hypot(at.dx, at.dz);
  const hx = at.dx / c, hz = at.dz / c;
  m[0] = hz; m[1] = 0; m[2] = -hx;
  m[4] = -hx * at.dy; m[5] = c; m[6] = -hz * at.dy;
  m[8] = at.dx; m[9] = at.dy; m[10] = at.dz;
  m[12] = at.x; m[13] = at.y; m[14] = at.z; m[15] = 1;
}

// Lite normally adds squared specular and sky highlights to a transparent
// surface's alpha *after* the last plugin. On the hull the headlights
// themselves can push that to 1. Keep the graded colour, but output the
// integrated opacity directly. The depth sampler still binds at the pass
// break, including when the renderer replaces it on a resize.
export function beamOutput(afterAir: number): MaterialPlugin {
  return {
    name: "BeamScattering", priority: afterAir + 1,
    getCustomCode: stage => stage === "fragment" ? {
      CUSTOM_FRAGMENT_BEFORE_FRAGCOLOR: "if (bmOpacity < 1.0) { return vec4<f32>(color, bmOpacity); }",
    } : null,
  };
}

type Host = Pick<RenderMakeLate, "engine" | "scene" | "shared" | "air" | "behind">;
export function createBeamMist({ engine, scene, shared, air, behind }: Host, low: boolean) {
  if (!behind) return null;
  const code = beamCode(low);
  const plugin: MaterialPlugin = {
    name: "HeadlightMist", priority: 200,
    getVaryings: () => [{ name: "vBeam", type: "vec4<f32>" }, { name: "vBeamEye", type: "vec4<f32>" }],
    getCustomCode: stage => stage === "vertex" ? {
      CUSTOM_VERTEX_MAIN_END: `
        let bmEye=scene.vEyePosition.xyz-finalWorld[3].xyz;
        out.vBeam=vec4<f32>(position,1.0);
        out.vBeamEye=vec4<f32>(dot(bmEye,finalWorld[0].xyz),dot(bmEye,finalWorld[1].xyz),dot(bmEye,finalWorld[2].xyz),1.0);`,
    } : {
      CUSTOM_FRAGMENT_BEFORE_LIGHTS: code,
      CUSTOM_FRAGMENT_BEFORE_FINALCOLORCOMPOSITION: "color=vec3<f32>(0.56,0.52,0.44);",
    },
    getUniformBlocks: () => [shared],
    getSamplers: () => [{ texture: "beamDepth", sampleType: "unfilterable-float" as const }],
    bindTextures(out) { out.push({ texture: behind.depth(), sampler: false }); },
  };
  const w = X + REACH * BEAM_SPREAD, h = Y + REACH * UP;
  const positions = new Float32Array([
    -X,-Y,0, X,-Y,0, X,Y,0, -X,Y,0,
    -w,-h,REACH, w,-h,REACH, w,h,REACH, -w,h,REACH,
  ]);
  const indices = [0,1,2, 0,2,3, 4,6,5, 4,7,6];
  const normals = new Float32Array(24);
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    indices.push(i, i + 4, j + 4, i, j + 4, j);
    normals[i * 3 + 2] = -1;
    normals[i * 3 + 14] = 1;
  }
  const mesh = createMeshFromData(engine, "headlight_mist", positions, normals, new Uint32Array(indices), new Float32Array(16));
  const material = createPbrMaterial({ baseColorFactor: [1, 1, 1, 1], metallicFactor: 0, roughnessFactor: 1, alphaBlend: true });
  const atmosphere = air();
  material.plugins = [plugin, atmosphere, beamOutput(atmosphere.priority ?? 500)];
  mesh.material = material;
  mesh.afterBreak = true;
  mesh.renderOrder = SEE_THROUGH_ORDER.mist;
  const m = new Float32Array(16);
  setThinInstances(mesh, m, 1);
  setMeshVisible(mesh, false);
  addToScene(scene, mesh);
  let shown = false;
  return {
    frame(at: RenderLamp["at"] | null, night: number) {
      const visible = at !== null && night > 0.001;
      if (shown !== visible) setMeshVisible(mesh, visible);
      shown = visible;
      if (!visible || !at) return;
      if (material.baseColorFactor?.[3] !== night) {
        material.baseColorFactor = [1, 1, 1, night];
        markMaterialUboDirty(material);
      }
      placeBeam(m, at);
      flushThinInstances(mesh, 0, 1);
    },
    dispose() {
      removeFromScene(scene, mesh);
      disposeMeshGpu(mesh);
    },
  };
}
