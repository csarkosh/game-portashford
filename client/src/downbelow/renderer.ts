import type {CameraPose} from "@csarkosh/engine/game/lite/cameraPose";
/** The shared mine material and actors, in a scene with no outdoor terrain,
 * forest, vehicles, wildlife or town streaming. The sim still owns the seed. */
import { addToScene, createPbrMaterial, disposeMeshGpu, markMaterialUboDirty, removeFromScene, setMeshVisible, type Mesh, type SceneContext } from "@babylonjs/lite";
import { ATMOSPHERE_PRIORITY } from "@csarkosh/engine/game/lite/atmospherePlugin";
import { DRAW_ORDER } from "@csarkosh/engine/game/lite/drawOrder";
import { baseColourPlugin, surfaceSplitPlugin } from "@csarkosh/engine/game/lite/forestPlugins";
import { noParts, type NoPartsApi } from "@csarkosh/engine/game/lite/noParts";
import type { RenderGame, RenderShot } from "@csarkosh/engine/game/lite/renderGame";
import { PROP_ROUGHNESS } from "@csarkosh/engine/game/propBoxes";
import type { Walker, WalkState } from "../sim.js";
import { caveClearPlugin, caveDarkPlugin } from "../game/forest/caveMaterial.js";
import { createMineInsideParts, type MineInsideParts } from "../game/forest/mineInside/parts.js";
import { RACE, racing } from "../game/forest/mineInside/race.js";
import { eyeShadow, type EyeShadow } from "../game/forest/mineInside/eyeShadow.js";
import { SNEAK } from "../game/forest/mineInside/stealth.js";
import { emptyTownReady, townSurfacePlugin } from "../game/town/townMaterial.js";
import { createPackedMesh } from "../game/town/vertexPack.js";
import { createLayerTextures, townFiles, type TownTextures } from "../game/town/townTextures.js";
import type { MinePair, MineRun } from "../game/forest/mineInside/pair.js";
import { partner } from "./partner.js";
import { mobileMineSurface } from "./mobileSurface.js";
import { mineLayers } from "./layers.js";

export function underground(seed: number, run: MineRun, project?: (pose: CameraPose, fov: number) => void): RenderGame<WalkState, Walker, NoPartsApi> {
  return host => {
    const base = noParts(host);
    const controller = new AbortController();
    const shot: RenderShot = { fov: null, centre: null, coverAtEye: false };
    let current: MinePair | undefined, makePartner: ((pair: MinePair) => ReturnType<typeof partner>) | undefined;
    let miner: ReturnType<typeof partner> | undefined;
    let shadow: EyeShadow | undefined;
    let mine: MineInsideParts | undefined;
    let textures: TownTextures | undefined;
    let colour: Mesh | undefined, owner: SceneContext | undefined;
    return { api: base.api, side: {
      ...base.side,
      early({ engine, scene }) {
        // Register the vertex colour format before the first gallery is built.
        owner = scene;
        colour = createPackedMesh(engine, "mine_colour_seed", {
          positions: new Float32Array(9), normals: new Float32Array([0,1,0, 0,1,0, 0,1,0]),
          indices: new Uint32Array([0,1,2]), uvs: undefined, colors: new Float32Array(12).fill(1),
        });
        colour.material = createPbrMaterial({ baseColorFactor: [1,1,1,1], metallicFactor: 0, roughnessFactor: PROP_ROUGHNESS });
        setMeshVisible(colour, false);
        addToScene(scene, colour);
      },
      late({ engine, scene, air }) {
        const low = host.tier === "low";
        const files = townFiles(low);
        const ready = emptyTownReady();
        ready.townHour[0] = 22;
        const cave = createPbrMaterial({ baseColorFactor: [1,1,1,1], metallicFactor: 0, roughnessFactor: PROP_ROUGHNESS, usePhysicalLightFalloff: true });
        textures = createLayerTextures(engine, { ...files, depth: files.layers.length, layers: mineLayers }, controller.signal, filled => {
          if (!filled || controller.signal.aborted) return;
          ready.townReady[0] = 1;
          markMaterialUboDirty(cave);
        });
        const surface = townSurfacePlugin(textures, ready, low, undefined, false, undefined, true);
        const mobile = low && matchMedia("(pointer: coarse)").matches;
        shadow = eyeShadow(engine);
        cave.plugins = [baseColourPlugin(), caveDarkPlugin(shadow.texture), mobile ? mobileMineSurface(surface) : surface,
          surfaceSplitPlugin(), air(), caveClearPlugin(ATMOSPHERE_PRIORITY)];
        makePartner = pair => partner(pair, engine, scene, cave, DRAW_ORDER.scenery);
        mine = createMineInsideParts({ engine, scene, material: cave, shadow, order: DRAW_ORDER.scenery, seed,
          uploads: host.uploads, through: null, outside: null });
      },
      waiting() {
        return textures?.pending() ?? 0;
      },
      ready: () => textures?.done,
      begin(state, id) {
        if (current !== run.pair && makePartner) {
          miner?.dispose();
          current = run.pair;
          miner = current ? makePartner(current) : undefined;
        }
        miner?.frame();
        mine?.frame(state.players.get(id)?.inside);
      },
      shot(_seconds, pose) {
        pose.y -= SNEAK.drop;
        shot.fov = null;
        if (RACE.phase && !racing()) {
          pose.yaw = RACE.yaw;
          pose.pitch = RACE.pitch;
          pose.roll = RACE.roll;
          if (RACE.camera) {
            pose.x = RACE.x;
            pose.y = RACE.y;
            pose.z = RACE.z;
          }
          shot.fov = host.lens.fov * RACE.zoom;
        }
        project?.(pose,shot.fov ?? host.lens.fov);
        return shot;
      },
      releaseBodies() {
        controller.abort();
        miner?.dispose();
        miner = current = makePartner = undefined;
        mine?.dispose();
        mine = undefined;
        shadow?.dispose();
        shadow = undefined;
        if (owner && colour) {
          removeFromScene(owner, colour);
          disposeMeshGpu(colour);
          colour = undefined;
        }
      },
    } };
  };
}
