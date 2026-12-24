/**
 * The lanterns' cones of light in the air as one mesh (`cones.ts`): the unit cone, an instance for each of the nearest lanterns, drawn after the mist by a shader of the episode's own (`cone.wgsl`) on the engine's frame block, as
 * the halo cards are: added to the frame, tested against the depth and not written to it, front faces only. One draw call on every tier. Made once for a scene, written in place each frame, disposed with it.
 */
import { addToScene, createMeshFromData, createShaderMaterial, disposeMeshGpu, flushThinInstances, removeFromScene, setThinInstances, type EngineContext, type Mesh, type PluginUniformBlock, type SceneContext } from "@babylonjs/lite";
import { SEE_THROUGH_ORDER } from "@csarkosh/engine/game/lite/drawOrder";
import { DISPLAY_CURVE_WGSL, onColourPath } from "@csarkosh/engine/game/lite/displayCurve";
import { FRAME_BLOCK, FRAME_CONTRAST_NAME, FRAME_EXPOSURE_NAME, FRAME_PROJECTION_NAME } from "@csarkosh/engine/game/lite/frameBlock";
import { fill } from "@csarkosh/engine/game/shaders/shaderText";
import { CONE_STRIDE, coneChanged, coneUnit, newConeSeen, writeCones } from "./cones.js";
import { glowStages } from "./glowCode.js";
import type { Lamp } from "./lamps.js";
import { conesFor } from "./night.js";
import source from "./shaders/cone.wgsl?raw";

export type ConesDeps = {
  /** The engine's frame block (the projection, the exposure and contrast). */
  readonly shared: PluginUniformBlock;
  /** Whether the tier draws a post chain (every tier but Low): the stage hands on its linear colour. */
  readonly chained: boolean;
};

export type Cones = {
  /** Writes the frame: the nearest lanterns' cones, in the lens colour of `hell`, at `left` of the night. */
  frame(lamps: readonly Lamp[], eye: { x: number; z: number }, hell: number, left: number): void;
  dispose(): void;
};

const VARYINGS = "struct ConeOut{@builtin(position)position:vec4<f32>,@location(0)worldPos:vec3<f32>,@location(1)axis:vec4<f32>,@location(2)colour:vec4<f32>,@location(3)look:vec4<f32>,@location(4)shape:vec4<f32>}";

export function createCones(engine: EngineContext, scene: SceneContext, tier: string, deps: ConesDeps): Cones {
  const cone = conesFor(tier);
  const key = tier === "low" ? "low" : "high";
  const unit = coneUnit(cone);
  // The side's normals are the radial direction: the shader reads the place, but the mesh is made with them as the engine's meshes are.
  const normals = new Float32Array(unit.positions.length);
  for (let i = 0; i < unit.positions.length; i += 3) {
    const x = unit.positions[i] as number, z = unit.positions[i + 2] as number, l = Math.hypot(x, z) || 1;
    normals[i] = x / l; normals[i + 2] = z / l;
  }
  const mesh: Mesh = createMeshFromData(engine, "red_lantern_cones", unit.positions, normals, unit.indices);
  const { vertex, fragment } = glowStages(source.replaceAll("__CHORD_FLOOR__", cone.chordFloor.toFixed(3)).replaceAll("__FALL__", cone.fall.toFixed(3)).replaceAll("__MIST_POW__", cone.mistPow.toFixed(3)), {
    fill, onColourPath,
    slots: { varyings: VARYINGS, frameBlock: FRAME_BLOCK, frameProjectionName: FRAME_PROJECTION_NAME, frameExposureName: FRAME_EXPOSURE_NAME, frameContrastName: FRAME_CONTRAST_NAME, displayCurve: DISPLAY_CURVE_WGSL },
  }, deps.chained);
  mesh.material = createShaderMaterial({
    name: "redCones", vertexSource: vertex, fragmentSource: fragment, attributes: ["position"], uniformBlocks: [deps.shared],
    needAlphaBlending: true, blendMode: "additive", depthWrite: false, backFaceCulling: false,
  });
  // Back faces are dropped in the shader (`cone.wgsl`: the faces that face away from the eye), whatever the winding.
  // At the world's origin, as every see-through mesh stands: Lite orders them by their places; after the mist's, with the halo cards.
  mesh.renderOrder = SEE_THROUGH_ORDER.wayLight;
  const near = new Int32Array(cone.count);
  const data = new Float32Array(cone.count * CONE_STRIDE);
  setThinInstances(mesh, data, cone.count);
  addToScene(scene, mesh);
  let shown = true;
  const seen = newConeSeen();
  return {
    frame(lamps, eye, hell, left) {
      // The same lanterns, eye, strength and night as the last frame: the instances are as they were, so nothing is written or sent.
      if (!coneChanged(seen, lamps, eye, hell, left)) return;
      const n = writeCones(data, near, lamps, eye, key, hell, left, cone);
      // When none shows this frame and none did last there is nothing to send.
      if (n > 0 || shown) flushThinInstances(mesh, 0, cone.count);
      shown = n > 0;
    },
    dispose() {
      removeFromScene(scene, mesh);
      disposeMeshGpu(mesh);
      // A shader material has no plugins to drop (its blocks are the engine's shared ones); what this holds of the world, the last frame's lanterns, is let go.
      seen.lamps = null;
    },
  };
}
