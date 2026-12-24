/**
 * The creatures' wiring for the renderer (`renderer.ts` hands each of its points to one of these): the Sexton's red light (made once with the scene's lights, put out when the creatures go), the creatures' meshes (`creatureParts.ts`, made
 * again at each `late` after letting the old go), the numbers written each frame (`creatures.ts`) from the run, the render's seconds and the camera, and what the loading screen waits on (the skull's portrait). Kept out of the renderer's closure so
 * a test can drive it with the GPU library stubbed. The camera is `look`'s (the pose and field of view the renderer's `shot` is given each frame), the aspect the canvas's.
 */
import { addToScene, createPointLight, setLightDiffuseColor, type EngineContext, type PointLight, type SceneContext } from "@babylonjs/lite";
import { cameraAxes, type CameraAxes, type CameraPose } from "@csarkosh/engine/game/lite/cameraPose";
import type { Run } from "../../wood/world/run.js";
import { linearOf } from "./colour.js";
import { newCreatureFrame, newCreatureState, newCreatureView, writeCreatures } from "./creatures.js";
import { createCreatures, type CreatureDeps, type Creatures } from "./creatureParts.js";
import { creaturesFor } from "./night.js";

export type RigDeps = Omit<CreatureDeps, "light">;

export type CreatureRig = {
  /** Makes the Sexton's light, once for a scene (the engine calls `lights` once for a renderer's scene). */
  lights(scene: SceneContext): void;
  /** Makes the creatures, letting any earlier go first. */
  late(engine: EngineContext, scene: SceneContext, deps: RigDeps): void;
  /** The camera of this frame. */
  look(pose: CameraPose, fov: number): void;
  /** Writes the frame from the run (null: none drawn). */
  frame(run: Run | null, seconds: number): void;
  /** Images still being decoded, and the promise that they are in. */
  waiting(): number;
  ready(): Promise<boolean> | undefined;
  /** Frees the creatures and puts the light out. */
  release(): void;
  /** The light, for a test. */
  readonly light: PointLight | undefined;
};

export function createCreatureRig(tier: string): CreatureRig {
  const look = creaturesFor(tier);
  const frame = newCreatureFrame();
  const state = newCreatureState();
  const view = newCreatureView();
  const axes: CameraAxes = { fx: 0, fy: 0, fz: 1, ux: 0, uy: 1, uz: 0, rx: 1, ry: 0, rz: 0 };
  let light: PointLight | undefined;
  let creatures: Creatures | undefined;
  let canvas: { width: number; height: number } | undefined;
  return {
    lights(scene) {
      const spill = look.light;
      // Low makes no light (its hunt is already red; a point light costs every lit fragment).
      if (spill === null) return;
      const made = createPointLight([0, 0, 0], 0);
      made.range = spill.range;
      const [r, g, b] = linearOf(spill.colour);
      setLightDiffuseColor(made, [r, g, b]);
      made.specular[0] = r; made.specular[1] = g; made.specular[2] = b;
      addToScene(scene, made);
      light = made;
    },
    late(engine, scene, deps) {
      creatures?.dispose();
      canvas = engine.canvas;
      creatures = createCreatures(engine, scene, tier, { ...deps, light });
    },
    look(pose, fov) {
      cameraAxes(pose.yaw, pose.pitch, pose.roll, axes);
      view.x = pose.x; view.y = pose.y; view.z = pose.z;
      view.fx = axes.fx; view.fy = axes.fy; view.fz = axes.fz;
      view.rx = axes.rx; view.ry = axes.ry; view.rz = axes.rz;
      view.ux = axes.ux; view.uy = axes.uy; view.uz = axes.uz;
      view.tanH = Math.tan(fov / 2);
      view.tanW = view.tanH * (canvas !== undefined && canvas.height > 0 ? canvas.width / canvas.height : 16 / 9);
      view.on = true;
    },
    frame(run, seconds) {
      writeCreatures(run, seconds, look, state, frame, view);
      creatures?.frame(frame);
    },
    waiting: () => creatures?.pending() ?? 0,
    ready: () => creatures?.done,
    release() {
      creatures?.dispose();
      creatures = undefined;
    },
    get light() {
      return light;
    },
  };
}
