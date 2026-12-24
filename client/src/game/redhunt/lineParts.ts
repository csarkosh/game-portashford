/**
 * The phone line as meshes (`line.ts` holds the geometry): the poles and the cable between them as two meshes on the church's material (`churchParts.ts`: nothing is loaded twice),
 * and for each run the last span twice, whole and broken, of which one is shown: the whole one once the site is mended (as the switchboard's lamp reads it, `phone.ts`' `litMask`).
 */
import { disposeMeshGpu, removeFromScene, setMeshVisible, type EngineContext, type Mesh, type PbrMaterialProps, type SceneContext } from "@babylonjs/lite";
import type { Progress } from "../../wood/world/progress.js";
import type { World } from "../../wood/world/types.js";
import { layMesh, type LayDeps } from "./churchParts.js";
import { lineGeometry } from "./line.js";
import { litMask } from "./phone.js";

export type Line = {
  /** Shows each run's last span whole where its site is mended and broken where it is not. Writes nothing on a frame where no site's state changed. */
  frame(progress: Progress): void;
  dispose(): void;
};

export function createLine(engine: EngineContext, scene: SceneContext, material: PbrMaterialProps, deps: LayDeps, world: World, tier: string): Line {
  const g = lineGeometry(world, tier);
  const meshes: Mesh[] = [];
  const make = (name: string, arrays: Parameters<typeof layMesh>[5]): Mesh | undefined => {
    if (arrays.positions.length === 0) return undefined;
    const mesh = layMesh(engine, scene, material, deps, name, arrays);
    meshes.push(mesh);
    return mesh;
  };
  make("red_line_poles", g.poles);
  make("red_line_cable", g.cable);
  const last = g.last.map((l, i) => ({ broken: make(`red_line_broken_${i}`, l.broken), joined: make(`red_line_joined_${i}`, l.joined) }));
  let seen = -1;
  const show = (mask: number): void => {
    seen = mask;
    last.forEach((l, i) => {
      const mended = ((mask >> i) & 1) === 1;
      if (l.joined !== undefined) setMeshVisible(l.joined, mended);
      if (l.broken !== undefined) setMeshVisible(l.broken, !mended);
    });
  };
  show(0);
  return {
    frame(progress) {
      const mask = litMask(world, progress);
      if (mask !== seen) show(mask);
    },
    dispose() {
      for (const mesh of meshes) {
        removeFromScene(scene, mesh);
        disposeMeshGpu(mesh);
      }
      meshes.length = 0;
    },
  };
}
