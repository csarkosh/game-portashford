/**
 * The mine a player walks into, as a mesh: the renderer's side of `geometry.ts`. The rooms' own drawer (`game/town/insideParts.ts`) leaves a mine alone and writes nothing of whether it is drawn; this part is the mine's.
 *
 * - **When.** The mine wanted is the room the player is where, or the one being entered once the screen is dark (`wantedOf`), if it is a mine's (`isMinePlace`), else none. It is built whole, once, in the frame it is first wanted (a few thousand
 *   triangles, in the dark of the door's hold), and let go the frame none is wanted. A frame in which nothing changes does nothing and allocates nothing.
 * - **Drawn.** While a mine is wanted the part tells the session whether it is built (`setRoomDrawn`), which keeps the screen dark until it is; a mine with no room (a peer's id, a save's, naming a cell with no mine or a gated one) is "drawn" at once, so a player is
 *   never left in the dark (the sim puts them in the street).
 * - **The exit** is a pane of the rooms' through glass (`roomGlass.ts`: the blurred kept frame with its ink line, drawn opaque after the break) with the apron, track and forest beyond it on the town's solid material (lit by the day, read by no torch), each a mesh of its own built and let go with the mine; where the
 *   renderer keeps no frame for the glass (`through` null) the mouth is a plain white panel in the mine's own mesh.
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

export type MineInsideHost = {
  engine: EngineContext;
  scene: SceneContext;
  material: PbrMaterialProps;
  order: number;
  seed: number;
  uploads: RenderHost["uploads"];
  /** The rooms' through glass (`town/insideParts.ts`'s), null where the renderer keeps no frame for it to read. */
  through: { material: PbrMaterialProps; order: number } | null;
  /** The town's solid material, lit by the scene and read by no torch, which draws what stands beyond the pane (`mineOutside.ts`); null with `through`. */
  outside: { material: PbrMaterialProps; order: number } | null;
};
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
  /** The pane of through glass and the forest beyond it, held while the mine is. */
  let glass: Mesh | null = null;
  let outsideMesh: Mesh | null = null;

  const drop = (): void => {
    if (outsideMesh !== null) {
      removeFromScene(host.scene, outsideMesh);
      disposeMeshGpu(outsideMesh);
      host.uploads.dropped();
      outsideMesh = null;
    }
    if (glass !== null) {
      removeFromScene(host.scene, glass);
      disposeMeshGpu(glass);
      host.uploads.dropped();
      glass = null;
    }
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
    const lit = host.through !== null && host.outside !== null;
    const made = mineInsideMesh(room, mineMaze(host.seed, plan.hash), plan, { ...(rock === undefined ? {} : { rock }), through: lit });
    const a = made.arrays;
    const m = createPackedMesh(host.engine, `mine_inside_${place}`, a);
    m.pluginVertexData = packSurface(a.surface);
    m.material = host.material;
    m.renderOrder = host.order;
    addToScene(host.scene, m);
    host.uploads.count("geometry", packedBytes(a.positions.length / 3, a.indices.length, a.surface.byteLength), 4);
    host.uploads.made();
    mesh = m;
    // The exit: one pane of the rooms' through glass (an opaque draw after the break that reads the kept frame out of focus) and, beyond it, a small forest lit by the scene on the rooms' indoor material.
    const g = made.through;
    if (lit && g !== null && host.through !== null) {
      const sheet = createPackedMesh(host.engine, `mine_inside_${place}_glass`, g);
      sheet.pluginVertexData = packSurface(g.surface);
      sheet.material = host.through.material;
      sheet.renderOrder = host.through.order;
      sheet.afterBreak = true;
      addToScene(host.scene, sheet);
      host.uploads.count("geometry", packedBytes(g.positions.length / 3, g.indices.length, g.surface.byteLength), 4);
      host.uploads.made();
      glass = sheet;
    }
    const o = made.outside;
    if (lit && o !== null && host.outside !== null) {
      const scenery = createPackedMesh(host.engine, `mine_inside_${place}_outside`, o);
      scenery.pluginVertexData = packSurface(o.surface);
      scenery.material = host.outside.material;
      scenery.renderOrder = host.outside.order;
      addToScene(host.scene, scenery);
      host.uploads.count("geometry", packedBytes(o.positions.length / 3, o.indices.length, o.surface.byteLength), 4);
      host.uploads.made();
      outsideMesh = scenery;
    }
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
