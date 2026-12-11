/**
 * The mine a player walks into, as a mesh: the renderer's side of `geometry.ts`. The rooms' own drawer (`game/town/insideParts.ts`) leaves a mine alone and writes nothing of whether it is drawn; this part is the mine's.
 *
 * - **When.** The mine wanted is the room the player is where, or the one being entered once the screen is dark (`wantedOf`), if it is a mine's (`isMinePlace`), else none. It is built whole, once, in the frame it is first wanted (a few thousand
 *   triangles, in the dark of the door's hold), and let go the frame none is wanted. A frame in which nothing changes does nothing and allocates nothing.
 * - **Drawn.** While a mine is wanted the part tells the session whether it is built (`setRoomDrawn`), which keeps the screen dark until it is; a mine with no room (a peer's id, a save's, naming a cell with no mine or a gated one) is "drawn" at once, so a player is
 *   never left in the dark (the sim puts them in the street).
 * - **Its material** is the cave's (`caveMaterial.ts`, made in `townParts.ts`): the town's textured material that keeps only the torch's beam. It is made only where the town's textures are, so on a screen without them there is no mine part, and the door and
 *   `goin mine` do nothing there.
 */
import { addToScene, disposeMeshGpu, removeFromScene, type EngineContext, type Mesh, type PbrMaterialProps, type SceneContext } from "@babylonjs/lite";
import type { RenderHost } from "@csarkosh/engine/game/lite/renderGame";
import { minePlan } from "../../../sim/forest/mine.js";
import { mineMaze } from "../../../sim/forest/mineMaze.js";
import { MINE_CELL_BIAS, MINE_PLACE, mineRoomOf } from "../../../sim/inside/mineRooms.js";
import { isMinePlace, type Inside } from "../../../sim/inside/rooms.js";
import { setRoomDrawn } from "../../insideReady.js";
import { wantedOf } from "../../town/insideParts.js";
import { packSurface } from "../../town/surfacePack.js";
import { createPackedMesh, packedBytes } from "../../town/vertexPack.js";
import { mineInsideMesh } from "./geometry.js";
import type { TownLayerName } from "../../town/townLayers.js";

export type MineInsideHost = { engine: EngineContext; scene: SceneContext; material: PbrMaterialProps; order: number; seed: number; uploads: RenderHost["uploads"] };
export type MineInsideParts = { frame(inside: Inside | undefined): void; built(): number; dispose(): void };

/** A mine id's two cell numbers (the room id is `MINE_PLACE + (mi + bias) * 32768 + (mj + bias)`). */
const SPAN = 32768;

export function createMineInsideParts(host: MineInsideHost): MineInsideParts {
  /** The id last handled (built, or found to have no room), 0 for none. */
  let tried = 0;
  /** The id of the mesh held, 0 for none. */
  let built = 0;
  let missing = false;
  let mesh: Mesh | null = null;

  const drop = (): void => {
    if (mesh !== null) {
      removeFromScene(host.scene, mesh);
      disposeMeshGpu(mesh);
      host.uploads.dropped();
    }
    mesh = null;
    built = 0;
    missing = false;
  };

  const build = (place: number): void => {
    const room = mineRoomOf(host.seed, place);
    const id = place - MINE_PLACE;
    const q = Math.floor(id / SPAN);
    const plan = room === undefined ? null : minePlan(host.seed, q - MINE_CELL_BIAS, id - q * SPAN - MINE_CELL_BIAS);
    if (room === undefined || plan === null) {
      missing = true;
      return;
    }
    // Development only: `__mineRock` names another layer for the rock, for comparing surfaces in stills.
    const rock = import.meta.env.DEV ? (globalThis as { __mineRock?: TownLayerName }).__mineRock : undefined;
    const a = mineInsideMesh(room, mineMaze(host.seed, plan.hash), plan, rock === undefined ? undefined : { rock }).arrays;
    const m = createPackedMesh(host.engine, `mine_inside_${place}`, a);
    m.pluginVertexData = packSurface(a.surface);
    m.material = host.material;
    m.renderOrder = host.order;
    addToScene(host.scene, m);
    host.uploads.count("geometry", packedBytes(a.positions.length / 3, a.indices.length, a.surface.byteLength), 4);
    host.uploads.made();
    mesh = m;
    built = place;
  };

  const change = (want: number): void => {
    drop();
    tried = want;
    if (want !== 0) build(want);
  };

  return {
    frame(inside) {
      const want = wantedOf(inside);
      const mine = isMinePlace(want) ? want : 0;
      if (mine !== tried) change(mine);
      if (mine !== 0) setRoomDrawn(built === mine || missing);
    },
    built() {
      return built;
    },
    dispose() {
      drop();
      if (tried !== 0) setRoomDrawn(true);
      tried = 0;
    },
  };
}
