/**
 * The mine a player walks into, as a mesh: the renderer's side of `geometry.ts`. The rooms' own drawer (`game/town/insideParts.ts`) leaves a mine alone and writes nothing of whether it is drawn; this part is the mine's.
 *
 * - **When.** The mine wanted is the room the player is where, or the one being entered once the screen is dark (`wantedOf`), if it is a mine's (`isMinePlace`), else none. It is built whole, once, in the frame it is first wanted (a few thousand
 *   triangles, in the dark of the door's hold), and let go the frame none is wanted. A frame in which nothing changes does nothing and allocates nothing.
 * - **Drawn.** While a mine is wanted the part tells the session whether it is built (`setRoomDrawn`), which keeps the screen dark until it is; a mine with no room (a peer's id, a save's, naming a cell with no mine or a gated one) is "drawn" at once, so a player is
 *   never left in the dark (the sim puts them in the street).
 * - **The exit** is a pane of the rooms' through glass (`roomGlass.ts`: the blurred kept frame with its ink line, drawn opaque after the break) with the apron, track and forest beyond it on the town's solid material (lit by the day, read by no torch), each a mesh of its own built and let go with the mine; where the
 *   renderer keeps no frame for the glass (`through` null) the mouth is a plain white panel in the mine's own mesh.
 * - **Its lamps' light.** Each frame a mine is drawn, the six lamps nearest the eye (the scene's camera) are written to the cave's material with their levels (`lampLight.ts`, `caveMaterial.ts`); the frame the mine is let go they are put out. Where the scene has no camera the lamps are left as they were.
 * - **The torch is barred** (`barTorch`) while a mine is wanted: a mine's dark is its own, and the switch's setting is kept for the street.
 * - **Its air.** The hum of the lamps, the drips and the tunnel's air play while a mine is drawn (`mineAir.ts`), the hum following the lamps' mean level and the nearest lamp's being overhead. Until audio is unlocked, and where a file is not there, nothing plays and nothing is loaded.
 * - **Its material** is the cave's (`caveMaterial.ts`, made in `townParts.ts`): the town's textured material that keeps only the torch's beam. It is made only where the town's textures are, so on a screen without them there is no mine part, and the door and
 *   `goin mine` do nothing there.
 */
import { addToScene, disposeMeshGpu, markMaterialUboDirty, removeFromScene, type EngineContext, type Mesh, type PbrMaterialProps, type SceneContext } from "@babylonjs/lite";
import type { RenderHost } from "@csarkosh/engine/game/lite/renderGame";
import { minePlan } from "../../../sim/forest/mine.js";
import { mineMaze } from "../../../sim/forest/mineMaze.js";
import { MINE_CELL_BIAS, MINE_PLACE, mineRoomOf } from "../../../sim/inside/mineRooms.js";
import { isMinePlace, type Inside } from "../../../sim/inside/rooms.js";
import { setRoomDrawn } from "../../insideReady.js";
import { barTorch } from "../../hand/handSwitch.js";
import { wantedOf } from "../../town/insideParts.js";
import { packSurface } from "../../town/surfacePack.js";
import { createPackedMesh, packedBytes } from "../../town/vertexPack.js";
import { mineInsideMesh } from "./geometry.js";
import type { Lamp } from "./dress.js";
import { mineAirRoute } from "./mineAirRoute.js";
import { EYE_FLOATS, LAMP_FLOATS, nearestLamps } from "./lampLight.js";
import { createMineAir, type MineAir } from "./mineAir.js";
import type { MineScare } from "../mineScare/mineScare.js";
import { MINE_AIR_URLS } from "./mineAirFiles.js";
import { CAVE_LAMPS_MOST, caveLampsOf, writeCaveLamps, type CaveLamps } from "../caveMaterial.js";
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
  /** The route to the game's sound: its context and the bus the mine's air joins, each null while audio is not unlocked; absent in play, where the forest's side of the sound bus gives it (`mineAirRoute.ts`); a test hands its own. */
  audio?: { ctx(): AudioContext | null; out(): AudioNode | null };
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
  /** The lamps of the mine held, and the cave material's lamp state (null where the material has none). */
  let lamps: readonly Lamp[] = [];
  let cave: CaveLamps | null = null;
  /** The six nearest lamps, as the material takes them. */
  const nearest = new Float32Array(CAVE_LAMPS_MOST * LAMP_FLOATS);
  /** The eye and the time, as `nearestLamps` takes them. */
  const at = new Float64Array(EYE_FLOATS);
  /** The mine's air, through the host's route to the sound or, in play, the forest's own (`mineAirRoute.ts`). */
  const route = host.audio ?? mineAirRoute;
  const air: MineAir = createMineAir({ ctx: route.ctx, out: route.out, urls: MINE_AIR_URLS });
  /** The mean level of the lamps written last, and how far overhead the nearest is (1 within a metre of the eye's place, 0 from four metres), for the air. */
  let litMean = 1;
  /** The mine's scare, loaded by a dynamic import the first time a mine is drawn (`../mineScare/mineScare.ts`): the only way play reaches the creature, its clip and the scare system. */
  let scare: MineScare | null = null;
  let scareAsked = false;
  /** Set when the part is let go, so a scare that loads after it is not made. */
  let gone = false;
  /** The last frame's time (ms), for the scare's seconds. */
  let lastMs = 0;
  let underLamp = 0;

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
    lamps = [];
    // The scare is kept for the next mine (made once a page): only its run ends.
    scare?.leave();
    lastMs = 0;
  };

  /** Puts the lamps' light on the material for the eye's place, or out when `count` is 0. */
  const light = (count: number): void => {
    if (cave === null) return;
    writeCaveLamps(cave, nearest, count);
    markMaterialUboDirty(host.material);
  };

  /** Lights the lamps nearest the eye: the scene's camera, where there is one. */
  const lamp = (): void => {
    const eye = host.scene.camera?.worldMatrix;
    if (eye === undefined || cave === null) return;
    at[0] = eye[12] as number;
    at[1] = eye[13] as number;
    at[2] = eye[14] as number;
    at[3] = performance.now() / 1000;
    const count = nearestLamps(lamps, at, nearest, CAVE_LAMPS_MOST, scare === null ? -1 : scare.litLamp());
    if (scare !== null) {
      // The scare's frame, from the camera's place and its facing in the ground's plane (the matrix's third column), and the lamps' master level it sets.
      const now = performance.now();
      const dt = lastMs === 0 ? 0 : Math.min(0.25, (now - lastMs) / 1000);
      lastMs = now;
      const fl = Math.sqrt((eye[8] as number) * (eye[8] as number) + (eye[10] as number) * (eye[10] as number)) || 1;
      scare.frame(dt, at[0] as number, at[1] as number, at[2] as number, (eye[8] as number) / fl, (eye[10] as number) / fl);
      const master = scare.levelMilli();
      if (master !== 1000) for (let i = 0; i < count; i++) nearest[i * LAMP_FLOATS + 3] = ((nearest[i * LAMP_FLOATS + 3] as number) * master) / 1000;
      air.quiet(scare.silent() ? 0 : 1);
    }
    light(count);
    if (count === 0) {
      litMean = 1;
      underLamp = 0;
      return;
    }
    let sum = 0;
    for (let i = 0; i < count; i++) sum += nearest[i * LAMP_FLOATS + 3] as number;
    litMean = sum / count;
    const dx = (nearest[0] as number) - (at[0] as number);
    const dz = (nearest[2] as number) - (at[2] as number);
    const near = Math.sqrt(dx * dx + dz * dz);
    underLamp = near <= 1 ? 1 : near >= 4 ? 0 : (4 - near) / 3;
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
    lamps = made.lamps;
    if (!scareAsked) {
      scareAsked = true;
      void import("../mineScare/mineScare.js").then((m) => {
        if (gone) return;
        scare = m.createMineScare({ engine: host.engine, scene: host.scene, material: host.material, order: host.order, sound: route, lamps: () => lamps });
      }).catch(() => undefined);
    }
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
    if (cave === null) cave = caveLampsOf(host.material);
    barTorch(want !== 0);
    if (want !== 0) build(want);
    else light(0);
  };

  // What a measuring tool may read of the mine while this part lives (`globalThis.__portAshfordMine`): the place built, the lamps written last, the air's loops, and the way to the sound, for recording what is heard.
  (globalThis as { __portAshfordMine?: unknown }).__portAshfordMine = {
    built: () => built,
    lamps: () => Array.from(nearest),
    air: () => air.seen(),
    sound: () => ({ ctx: route.ctx(), out: route.out() }),
    /** The scare's state (null until it has loaded), and a run started now where a stage lies ahead. */
    scareState: () => scare?.readout() ?? null,
    scare: () => scare?.force() ?? null,
    picture: (on = true) => scare?.picture(on) ?? null,
  };

  return {
    frame(inside) {
      const want = wantedOf(inside);
      const mine = isMinePlace(want) ? want : 0;
      if (mine !== tried) change(mine);
      if (mine !== 0) {
        setRoomDrawn(built === mine || missing);
        lamp();
      }
      air.frame(mine !== 0 && built === mine, litMean, underLamp);
    },
    built() {
      return built;
    },
    dispose() {
      gone = true;
      air.dispose();
      drop();
      scare?.dispose();
      scare = null;
      if (tried !== 0) {
        setRoomDrawn(true);
        light(0);
      }
      barTorch(false);
      delete (globalThis as { __portAshfordMine?: unknown }).__portAshfordMine;
      tried = 0;
    },
  };
}
