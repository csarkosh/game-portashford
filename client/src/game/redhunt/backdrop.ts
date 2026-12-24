/**
 * The Low tier's backdrop: one unlit sphere that rides with the player, seen from inside, drawn in the engine's air so that it takes the fog's own colour (the frame's air
 * record, so the hunt's red cast reaches it as it reaches every fir). Its base colour is black and no light touches it, so what is left after the air is the air itself.
 * Low has no post chain: its sky is the bare dome and the floor and wood simply stop. The sphere stands beyond everything drawn (`backdropRadius`), from far below the floor to
 * far above the tallest fir, behind every nearer surface by the depth test.
 */
import { addToScene, createPbrMaterial, createSphere, disposeMeshGpu, flushThinInstances, markMaterialUboDirty, removeFromScene, setPbrEmissive, setThinInstances, type EngineContext, type MaterialPlugin, type Mesh, type SceneContext } from "@babylonjs/lite";
import { DRAW_ORDER } from "@csarkosh/engine/game/lite/drawOrder";
import type { Point } from "../../wood/region.js";
import { backdropMatrix, backdropRadius } from "./backdropPlace.js";

export type Backdrop = {
  /** Moves the sphere to the player. */
  frame(at: Point): void;
  /** The sphere's glow (linear, black at no hunt): the far fog's colour at full hell (`hell.ts`), written in place and sent when it changed. */
  glow(c: { r: number; g: number; b: number }): void;
  dispose(scene: SceneContext): void;
};

/** The sphere is made at `at` (the player's start), so it never stands at the origin before the first frame moves it. */
export function createBackdrop(engine: EngineContext, scene: SceneContext, air: MaterialPlugin, at: Point = { x: 0, z: 0 }): Backdrop {
  const mesh: Mesh = createSphere(engine, { diameter: 2 * backdropRadius(), segments: 24 });
  const material = createPbrMaterial({ baseColorFactor: [0, 0, 0, 1], metallicFactor: 0, roughnessFactor: 1, doubleSided: true, directIntensity: 0, environmentIntensity: 0 });
  const emissive: [number, number, number] = [0, 0, 0];
  setPbrEmissive(material, emissive);
  material.plugins = [air];
  mesh.material = material;
  mesh.renderOrder = DRAW_ORDER.scenery;
  const matrix = backdropMatrix(at);
  const placed = { x: at.x, z: at.z };
  setThinInstances(mesh, matrix, 1);
  addToScene(scene, mesh);
  return {
    glow(c) {
      if (emissive[0] === c.r && emissive[1] === c.g && emissive[2] === c.b) return;
      emissive[0] = c.r;
      emissive[1] = c.g;
      emissive[2] = c.b;
      markMaterialUboDirty(material);
    },
    frame(to) {
      // Written to the GPU only when the player has moved.
      if (to.x === placed.x && to.z === placed.z) return;
      placed.x = to.x;
      placed.z = to.z;
      backdropMatrix(to, matrix);
      flushThinInstances(mesh, 0, 1);
    },
    dispose(s) {
      removeFromScene(s, mesh);
      disposeMeshGpu(mesh);
      material.plugins = [];
    },
  };
}
