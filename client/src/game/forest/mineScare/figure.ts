/**
 * The creature in a mine: the cold open's figure (`coldOpen/creature.ts`), scaled to stand 2.2 m at a lamp, one mesh on the mine's cave material so
 * that the lamp just before it lights its front, head and shoulders from above and the rest falls into the dark. Shown only while the lamps are out (`sequence.ts`), placed at a
 * lamp's foot facing the player, and hidden again.
 */
import { addToScene, disposeMeshGpu, removeFromScene, setMeshVisible, type EngineContext, type Mesh, type PbrMaterialProps, type SceneContext } from "@babylonjs/lite";
import { CREATURE_COLOUR, creatureGeometry } from "../../coldOpen/creature.js";
import { SURFACE_FLOATS } from "../../town/meshBuilder.js";
import { packSurface } from "../../town/surfacePack.js";
import { createPackedMesh } from "../../town/vertexPack.js";

/** Its height in a mine (m): the cold open's stands 10 m in the street. */
export const FIGURE_HEIGHT = 2.2;
/** How high the camera stands over the floor it walks on (m). A mine's floor is flat (`sim/inside/designs/mine.ts`), so the creature's soles are the camera's height less this, wherever it stands. */
export const EYE_OVER_FLOOR = 1.6;
/** Its colour: a grey the lamp's green can find, where the cold open's is near black against fog. */
const GREY = 0.32;
/**
 * How far beyond its lamp it stands, away from the player (m). The lamps throw their light straight down: right under one only the top of the head is lit and the side the player sees is black, so it
 * stands a step past the lamp, and the light falls on its front and shoulders from above.
 */
export const PAST_LAMP = 1.0;

export type Figure = { show(x: number, y: number, z: number, towardX: number, towardZ: number): void; hide(): void; dispose(): void; /** Where it stands while shown, for a measuring tool; null while hidden. */ at(): number[] | null };

export function createFigure(engine: EngineContext, scene: SceneContext, material: PbrMaterialProps, order: number): Figure {
  const g = creatureGeometry();
  let top = 0;
  for (let i = 1; i < g.positions.length; i += 3) top = Math.max(top, g.positions[i] as number);
  const k = FIGURE_HEIGHT / top;
  for (let i = 0; i < g.positions.length; i++) g.positions[i] = (g.positions[i] as number) * k;
  // Its colour is its surface's tint (floats 4 to 6 of each vertex's record), the cold open's near black: raised to the grey here.
  for (let i = 0; i < g.surface.length; i += SURFACE_FLOATS) {
    g.surface[i + 4] = (g.surface[i + 4] as number) * (GREY / CREATURE_COLOUR[0]);
    g.surface[i + 5] = (g.surface[i + 5] as number) * (GREY / CREATURE_COLOUR[1]);
    g.surface[i + 6] = (g.surface[i + 6] as number) * ((GREY * 1.05) / CREATURE_COLOUR[2]);
  }
  const mesh: Mesh = createPackedMesh(engine, "mine_figure", g);
  mesh.pluginVertexData = packSurface(g.surface);
  mesh.material = material;
  mesh.renderOrder = order;
  addToScene(scene, mesh);
  setMeshVisible(mesh, false);
  let shown = false;
  return {
    show(x, y, z, towardX, towardZ) {
      const ax = x - towardX;
      const az = z - towardZ;
      const al = Math.sqrt(ax * ax + az * az) || 1;
      x += (ax / al) * PAST_LAMP;
      z += (az / al) * PAST_LAMP;
      mesh.position.set(x, y, z);
      // Turned about y so that its +z, its facing, points at the player.
      const yaw = Math.atan2(towardX - x, towardZ - z);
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
