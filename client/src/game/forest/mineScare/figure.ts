/** The mine figure stands under the failed lamp, facing the approaching player. */
import { addToScene, disposeMeshGpu, removeFromScene, setMeshVisible, type EngineContext, type Mesh, type PbrMaterialProps, type SceneContext } from "@babylonjs/lite";
import { brineGeometry } from "./brine.js";
import { packSurface } from "../../town/surfacePack.js";
import { createPackedMesh } from "../../town/vertexPack.js";

import { BIND_HEIGHT, STATURE } from "../mineInside/stature.js";
export { STANDING as FIGURE_HEIGHT } from "../mineInside/stature.js";
export const EYE_OVER_FLOOR = 1.6;
/**
 * How far beyond its lamp it stands, away from the player (m). The lamps throw their light straight down: right under one only the top of the head is lit and the side the player sees is black, so it
 * stands a step past the lamp, and the light falls on its front and shoulders from above.
 */
export const PAST_LAMP = 1.0;

export type Figure = { yaw: number; show(x: number, y: number, z: number, towardX: number, towardZ: number, fixed?: boolean, descent?: boolean): void; hide(): void; dispose(): void; /** Where it stands while shown, for a measuring tool; null while hidden. */ at(): number[] | null };

export function createFigure(engine: EngineContext, scene: SceneContext, material: PbrMaterialProps, order: number): Figure {
  const g = brineGeometry();
  let top = 0;
  for (let i = 1; i < g.positions.length; i += 3) top = Math.max(top, g.positions[i] as number);
  const k = BIND_HEIGHT / top;
  for (let i = 0; i < g.positions.length; i++) g.positions[i] = (g.positions[i] as number) * k;
  const mesh: Mesh = createPackedMesh(engine, "mine_figure", g);
  mesh.pluginVertexData = packSurface(g.surface);
  mesh.material = material;
  mesh.renderOrder = order;
  addToScene(scene, mesh);
  setMeshVisible(mesh, false);
  let shown = false;
  return {
    yaw: 0,
    show(x, y, z, towardX, towardZ, fixed = false, descent = false) {
      const ax = x - towardX;
      const az = z - towardZ;
      const al = Math.sqrt(ax * ax + az * az) || 1;
      // A sentry turns on its heels directly under the high vault lamp.
      if (!fixed) {
        x += (ax / al) * PAST_LAMP;
        z += (az / al) * PAST_LAMP;
      }
      // Keep the feet planted and the shoulders inside the rail corridor.
      const width = descent && fixed ? 1.2 : 1;
      mesh.scaling.set(width, descent ? STATURE : 1, width);
      mesh.position.set(x, y, z);
      // Turned about y so that its +z, its facing, points at the player.
      const yaw = Math.atan2(towardX - x, towardZ - z);
      this.yaw = yaw;
      mesh.rotationQuaternion.x = 0;
      mesh.rotationQuaternion.y = Math.sin(yaw / 2);
      mesh.rotationQuaternion.z = 0;
      mesh.rotationQuaternion.w = Math.cos(yaw / 2);
      if (!shown) setMeshVisible(mesh, true);
      shown = true;
    },
    at: () => (shown ? [mesh.position.x, mesh.position.y, mesh.position.z] : null),
    hide() {
      if (shown) setMeshVisible(mesh, false);
      shown = false;
    },
    dispose() {
      removeFromScene(scene, mesh);
      disposeMeshGpu(mesh);
    },
  };
}
