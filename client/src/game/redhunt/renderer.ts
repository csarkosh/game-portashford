/**
 * The Red Hunt's scene on the engine's renderer: the sky and the air are the engine's (no rain: `night.ts`, `RED_RAIN_AMOUNT`), and the scene adds the world's own geometry
 * (`floor.ts`: the textured wet floor; `woodParts.ts`: the firs, ferns and stones; `mist.ts`: the ground mist; `churchParts.ts`: the belfry, bell and churchyard wall; `phoneParts.ts`: the emergency phone, its signs and the switchboard; `backdrop.ts`: Low's fog backdrop; `works.ts`: the sites'
 * mechanisms on the church material; `siteParts.ts`: the sites' fences, gates and plates) under the engine's air, the moon's light, the torch's switch and the hunt's red cast (`look.ts`). No terrain, forest, sea or town is built:
 * the renderer is made with no forest, on `noParts`.
 */
import {
  addToScene, createDirectionalLight, createPointLight, createPbrMaterial, disposeMeshGpu, markMaterialUboDirty, removeFromScene, setMeshVisible, setLightDiffuseColor, setLightIntensity, setPbrMetallicReflectance,
  type DirectionalLight, type Mesh, type PointLight, type SceneContext,
} from "@babylonjs/lite";
import { baseColourPlugin, surfaceWetPlugin } from "@csarkosh/engine/game/lite/forestPlugins";
import { DRAW_ORDER } from "@csarkosh/engine/game/lite/drawOrder";
import { noParts, type NoPartsApi } from "@csarkosh/engine/game/lite/noParts";
import type { CameraPose } from "@csarkosh/engine/game/lite/cameraPose";
import type { RenderGame } from "@csarkosh/engine/game/lite/renderGame";
import { PROP_ROUGHNESS } from "@csarkosh/engine/game/propBoxes";
import type { Walker, WalkState } from "../../sim.js";
import { HAND_SWITCH } from "../hand/handSwitch.js";
import { createPackedMesh, packedBytes } from "../town/vertexPack.js";
import { packSurface } from "../town/surfacePack.js";
import { emptyTownReady, townSurfacePlugin } from "../town/townMaterial.js";
import { createLayerTextures, townFiles, type TownTextures } from "../town/townTextures.js";
import { floorGeometry, floorShown, type FloorMesh } from "./floor.js";
import { woodLayers } from "./layers.js";
import { decodeGroundLayer } from "@csarkosh/engine/game/groundLayers";
import beakUrl from "../../../assets/video/wood.beak.png?url";
import { createCreatureRig } from "./creatureRig.js";
import { hunt, writeHellLook } from "./look.js";
import { linearOf } from "./colour.js";
import { createBackdrop, type Backdrop } from "./backdrop.js";
import { createFlock } from "./flock.js";
import { createMist, type Mist } from "./mist.js";
import { redHour } from "./hour.js";
import { handset } from "./handset.js";
import { moonIntensity, nightFor, nightLeft } from "./night.js";
import { hellColours, makeHellColours } from "./hell.js";
import { floorHellPlugin, type FloorHell } from "./floorHell.js";
import { MOON_COLOUR, MOON_DIR } from "./moon.js";
import { plantWood, type Woodland } from "./woodParts.js";
import { createChurch, type Church } from "./churchParts.js";
import { createPhone, type Phone } from "./phoneParts.js";
import { createLine, type Line } from "./lineParts.js";
import { createMarks, type Marks } from "./marksParts.js";
import { createSites, type Sites } from "./siteParts.js";
import { createGlow, type Glow } from "./glow.js";
import { createCones, type Cones } from "./conesParts.js";
import { lampFrame, poweredLamps, makeLampFrame, type LampFrame } from "./lamps.js";
import { litMask } from "./phone.js";
import { redLink } from "./redWorld.js";
import { redRun } from "./run.js";
import type { Run } from "../../wood/world/run.js";

/** The episode's look: its own night (`night.ts`, `redLook.ts`), re-exported where the session reads it. */
export { RED_LOOK } from "./redLook.js";

/**
 * The moon's key light on the meshes: the live game's cold `0x9babcf`, from `MOON_DIR` (the light travels the other way), as linear light, at the tier's
 * intensity (`night.ts`). The engine has no shadow map, so the firs' shadows are baked into the floor (`moon.ts`); this light gives the firs and stones
 * their lit side.
 */
export function redPart(project?: (pose: CameraPose, fov: number) => void): RenderGame<WalkState, Walker, NoPartsApi> {
  return host => {
    const base = noParts(host);
    const colour = { mesh: undefined as Mesh | undefined, scene: undefined as SceneContext | undefined };
    let bodies: Mesh[] = [];
    let bodiesScene: SceneContext | undefined;
    // The hunt's creatures and the Sexton's red light: their wiring (`creatureRig.ts`).
    const rig = createCreatureRig(host.tier);
    // The floor: one mesh a cell on the town's surface material, each hidden while beyond the fog (`floorShown`), and the textures' loader.
    const floor: { cell: FloorMesh; mesh: Mesh; shown: boolean }[] = [];
    let textures: TownTextures | undefined;
    const loading = { current: new AbortController() };
    // The wood: firs, ferns and stones, a few meshes a cell, shown by their distance (`woodParts.ts`).
    let woodland: Woodland | undefined;
    // The church: belfry, bell and churchyard wall (`churchParts.ts`), on the floor's textures.
    let church: Church | undefined;
    // The emergency phone and the switchboard's lamps under the bell (`phoneParts.ts`), lit by the run's repaired sites.
    let phone: Phone | undefined;
    // The phone line's poles and cable from the belfry, its last span broken until the site is mended (`lineParts.ts`).
    let line: Line | undefined;
    // The way marks beside each path, in their site's theme, and their stakes' tags (`marksParts.ts`).
    let marks: Marks | undefined;
    // Each site's fence, gate frames, leaves and plates (`siteParts.ts`).
    let sites: Sites | undefined;
    // The lamps' lenses, cages and halo cards (`glow.ts`), and the frame of numbers they and the point lights are written from (`lamps.ts`).
    let glow: Glow | undefined;
    let lamps: LampFrame | undefined;
    // The lanterns' cones of light in the air (`conesParts.ts`): one mesh, an instance for each of the nearest lanterns.
    let cones: Cones | undefined;
    let swung = Number.NaN;
    // The seconds the call was answered at, for the bell's swing after it (null while it is not).
    let answeredAt: number | null = null;
    // The point lights the church's lamps are (`lights()`): made once for a scene, the brass light, the phone post's lantern and the pools that stand at the nearest gate lanterns.
    let lampLights: PointLight[] = [];
    const lightColour: [number, number, number] = [0, 0, 0];
    // The ground mist and its clock (the render's own seconds: nothing that builds geometry reads it).
    let flock: ReturnType<typeof createFlock> | undefined;
    let mist: Mist | undefined;
    // The Low tier's backdrop (`backdrop.ts`).
    let backdrop: Backdrop | undefined;
    // The moon's key light, kept so the dawn can take it down (`nightLeft`).
    let moonLight: DirectionalLight | undefined;
    // The floor's material (the stones share it), whose multiply the hunt's soot writes each frame; the frame's hell colours and the arrays the lights and the floor are written from, made once.
    let floorMaterial: ReturnType<typeof createPbrMaterial> | undefined;
    let floorHell: FloorHell | undefined;
    const hellNow = makeHellColours();
    const moonColour: [number, number, number] = [0, 0, 0];
    let seconds = 0;
    const showFloor = (state: Parameters<typeof base.side.begin>[0], id: number): void => {
      const at = state.players.get(id)?.pos;
      if (at === undefined) return;
      for (const f of floor) {
        const on = floorShown(f.cell, at);
        if (on !== f.shown) {
          setMeshVisible(f.mesh, on);
          f.shown = on;
        }
      }
      woodland?.show(at);
      mist?.frame(at, seconds);
      backdrop?.frame(at);
    };
    /** The lamps' frame: the bell's swing, the lenses and cards, and the point lights, all from `lampFrame`'s numbers. */
    const lampsFrame = (state: Parameters<typeof base.side.begin>[0], id: number, run: Run | null): void => {
      const at = state.players.get(id)?.pos;
      const world = redLink.current?.world;
      if (lamps === undefined || at === undefined || world === undefined) return;
      if (run === null || run.phase !== "won") answeredAt = null;
      else if (answeredAt === null) answeredAt = seconds;
      lampFrame(run, redHour.current, seconds, at, host.tier, world, lamps, answeredAt === null ? null : seconds - answeredAt, hunt.cast);
      if (lamps.bell !== swung) {
        swung = lamps.bell;
        church?.bell.swing(swung);
      }
      glow?.frame(lamps);
      cones?.frame(poweredLamps(world,run ? litMask(world,run.progress) : 0), at, run === null ? 0 : hunt.cast, nightLeft(redHour.current));
      for (let i = 0; i < lamps.lights.length; i++) {
        const l = lamps.lights[i] as (typeof lamps.lights)[number];
        const light = lampLights[i];
        if (light === undefined) continue;
        // Lite's public setters: each moves the light's version only when its value changed (the position's components too).
        light.position.x = l.x; light.position.y = l.y; light.position.z = l.z;
        light.specular[0] = l.r; light.specular[1] = l.g; light.specular[2] = l.b;
        lightColour[0] = l.r; lightColour[1] = l.g; lightColour[2] = l.b;
        setLightDiffuseColor(light, lightColour);
        setLightIntensity(light, l.intensity);
      }
    };
    const dropBodies = () => {
      loading.current.abort();
      woodland?.dispose();
      woodland = undefined;
      phone?.dispose();
      phone = undefined;
      line?.dispose();
      line = undefined;
      marks?.dispose();
      marks = undefined;
      sites?.dispose();
      sites = undefined;
      glow?.dispose();
      glow = undefined;
      cones?.dispose();
      cones = undefined;
      swung = Number.NaN;
      // The lamps' lights keep nothing burning once their church is gone, and no old frame drives them: a `late` that finds no world draws nothing.
      lamps = undefined;
      for (const light of lampLights) setLightIntensity(light, 0);
      church?.dispose();
      church = undefined;
      if (bodiesScene) mist?.dispose(bodiesScene);
      mist = undefined;
      flock = undefined;
      if (bodiesScene) backdrop?.dispose(bodiesScene);
      backdrop = undefined;
      textures = undefined;
      floorMaterial = undefined;
      floorHell = undefined;
      floor.length = 0;
      rig.release();
      for (const mesh of bodies) {
        if (bodiesScene) removeFromScene(bodiesScene, mesh);
        disposeMeshGpu(mesh);
      }
      bodies = [];
    };
    return { api: base.api, side: {
      ...base.side,
      keepsFrame: true,
      lampOn: () => HAND_SWITCH.on,
      lights(scene) {
        base.side.lights(scene);
        const night = nightFor(host.tier);
        const moon = createDirectionalLight([-MOON_DIR.x, -MOON_DIR.y, -MOON_DIR.z], night.moon);
        moon.diffuse = linearOf(MOON_COLOUR);
        moon.specular = linearOf(MOON_COLOUR);
        addToScene(scene, moon);
        moonLight = moon;
        // The church's lamps' lights: the brass light, the phone post's lantern and the pools. The engine calls `lights` once for a renderer's scene, and a new renderer makes a new closure.
        rig.lights(scene);
        lampLights = [night.range.brass, night.range.lantern, ...Array.from({ length: night.pools }, () => night.range.pool)].map((range) => {
          const light = createPointLight([0, 0, 0], 0);
          light.range = range;
          addToScene(scene, light);
          return light;
        });
      },
      early({ engine, scene }) {
        // Registers the packed vertex-colour format before the first mesh is built.
        colour.scene = scene;
        colour.mesh = createPackedMesh(engine, "red_colour_seed", {
          positions: new Float32Array(9), normals: new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0]),
          indices: new Uint32Array([0, 1, 2]), uvs: undefined, colors: new Float32Array(12).fill(1),
        });
        colour.mesh.material = createPbrMaterial({ baseColorFactor: [1, 1, 1, 1], metallicFactor: 0, roughnessFactor: PROP_ROUGHNESS });
        setMeshVisible(colour.mesh, false);
        addToScene(scene, colour.mesh);
      },
      late(make) {
        const { engine, scene, air, wetAt, shared } = make;
        // A second `late` with no release between replaces the meshes rather than adding to them.
        dropBodies();
        loading.current = new AbortController();
        bodiesScene = scene;
        // The world the walk is held by is the one drawn. Null only if the scene is built before the session set it: nothing is drawn then.
        const world = redLink.current?.world;
        if (!world) return;
        // The hunt's creatures: the Sextons and the shadows (`creatureParts.ts`), the skull's portrait decoded behind the loading screen.
        rig.late(engine, scene, { air, shared, chained: host.chained, beakUrl, decode: decodeGroundLayer, signal: loading.current.signal });
        // The floor: worn earth and moss on mud (gravel in a site's cells) on the town's surface layers, wet where the look's wetness takes it (hollows gloss), under the engine's air.
        const low = host.tier === "low";
        const night = nightFor(host.tier);
        const files = townFiles(low);
        const ready = emptyTownReady();
        ready.townHour[0] = 22;
        const floorMade = createPbrMaterial({ baseColorFactor: [1, 1, 1, 1], metallicFactor: 0, roughnessFactor: PROP_ROUGHNESS, usePhysicalLightFalloff: true });
        floorMaterial = floorMade;
        floorHell = floorHellPlugin();
        // The signal this build was started with: `loading.current` is replaced by a later `late`, and a callback that fires after it must see its own.
        const signal = loading.current.signal;
        textures = createLayerTextures(engine, { ...files, depth: files.layers.length, layers: woodLayers }, signal, filled => {
          if (!filled || signal.aborted) return;
          ready.townReady[0] = 1;
          markMaterialUboDirty(floorMade);
          if (church !== undefined) markMaterialUboDirty(church.material);
        });
        setPbrMetallicReflectance(floorMade, { color: [1, 1, 1], f0Factor: night.floorSpecular });
        floorMade.plugins = [baseColourPlugin(), townSurfacePlugin(textures, ready, low, undefined, false, undefined, true), surfaceWetPlugin(wetAt(night.floorWet), shared), floorHell.plugin, air()];
        for (const cell of floorGeometry(world, low)) {
          const g = cell.geo;
          const mesh = createPackedMesh(engine, `red_floor_${cell.i}_${cell.j}`, g);
          mesh.pluginVertexData = packSurface(g.surface);
          mesh.material = floorMade;
          mesh.renderOrder = DRAW_ORDER.scenery;
          host.uploads.count("geometry", packedBytes(g.positions.length / 3, g.indices.length, g.surface.byteLength), 4);
          addToScene(scene, mesh);
          bodies.push(mesh);
          floor.push({ cell, mesh, shown: true });
        }
        host.uploads.made();
        woodland = plantWood({ engine, scene, tier: host.tier, air, uploads: host.uploads, stoneMaterial: floorMade /* the stones share the floor's material, so they take its `floorSpecular` too: meant, wet stone; their own gain is `night.stone` */ }, world, signal);
        church = createChurch(engine, scene, world, host.tier, { textures, ready, air, uploads: host.uploads });
        phone = createPhone(engine, scene, world, host.tier, { material: church.material, air, uploads: host.uploads });
        line = createLine(engine, scene, church.material, { uploads: host.uploads }, world, host.tier);
        marks = createMarks(engine, scene, church.material, { uploads: host.uploads, air }, world, host.tier);
        sites = createSites(engine, scene, church.material, { uploads: host.uploads, air }, world, host.tier);
        glow = createGlow(engine, scene, world, host.tier, { material: church.material, shared, uploads: host.uploads, chained: host.chained });
        cones = createCones(engine, scene, host.tier, { shared, chained: host.chained });
        lamps = makeLampFrame(world, host.tier);
        flock = createFlock(engine,scene,air(),low,world.seed);
        bodies.push(flock.mesh);
        mist = createMist(make, world, host.tier);
        if (night.backdrop) backdrop = createBackdrop(engine, scene, air(), redLink.current?.start);
        if (import.meta.env.DEV) (globalThis as { __redWood?: unknown }).__redWood = () => woodland?.stats();
      },
      waiting: () => (textures?.pending() ?? 0) + (woodland?.pending() ?? 0) + rig.waiting(),
      ready: () => (textures === undefined ? undefined : Promise.all([textures.done, woodland?.done, rig.ready()])),
      shot(seconds, pose, local, state, id, alpha) {
        const shot = base.side.shot(seconds, pose, local, state, id, alpha);
        rig.look(pose, shot.fov ?? host.lens.fov);
        project?.(pose, shot.fov ?? host.lens.fov);
        return shot;
      },
      begin(state, id, alpha, dt) {
        base.side.begin(state, id, alpha, dt);
        seconds += dt;
        // The hell cast: the tier's one shape (never rebuilt) at the hunt's strength, which already follows the bell's ramp and the calm player's cap.
        writeHellLook(base.side.look, host.tier, hunt.cast);
        hellColours(host.tier, hunt.cast, hellNow);
        const sun = 1 - nightLeft(redHour.current);
        if (sun > 0) {
          hellNow.floor.r += 0.46 * sun;
          hellNow.floor.g += 0.23 * sun;
          hellNow.mist.r += 0.45 * sun;
          hellNow.mist.g += 0.29 * sun;
          hellNow.mist.b += 0.1 * sun;
          hellNow.backdrop.r += 0.68 * sun;
          hellNow.backdrop.g += 0.49 * sun;
          hellNow.backdrop.b += 0.21 * sun;
        }
        // The moon is the night's light: it fades with the night over the dawn, and the hunt turns it to fire and adds to it. Through Lite's setters, which tell the scene's lights buffer.
        if (moonLight !== undefined) {
          moonColour[0] = hellNow.moon.r; moonColour[1] = hellNow.moon.g; moonColour[2] = hellNow.moon.b;
          setLightDiffuseColor(moonLight, moonColour);
          moonLight.specular[0] = moonColour[0]; moonLight.specular[1] = moonColour[1]; moonLight.specular[2] = moonColour[2];
          setLightIntensity(moonLight, moonIntensity(host.tier, redHour.current) * hellNow.moonGain);
        }
        if (floorMaterial !== undefined) floorHell?.set(hellNow.floor, floorMaterial);
        mist?.colour(hellNow.mist,hunt.cast);
        backdrop?.glow(hellNow.backdrop);
        rig.frame(redRun.current, seconds);
        const run = redRun.current;
        if (run !== null && phone !== undefined) {
          phone.frame(litMask(run.world, run.progress), handset.lift, handset.ring);
        }
        if (run !== null) line?.frame(run.progress);
        if (run !== null) {
          const eye = state.players.get(id)?.pos;
          if(eye) flock?.frame(eye,seconds,dt,hunt.cast,run.repairs);
          sites?.frame(run.progress, seconds, eye?.x, eye?.z);
        }
        showFloor(state, id);
        lampsFrame(state, id, run);
      },
      releaseBodies() {
        if (colour.scene && colour.mesh) removeFromScene(colour.scene, colour.mesh);
        if (colour.mesh) disposeMeshGpu(colour.mesh);
        colour.mesh = undefined;
        dropBodies();
      },
    } };
  };
}
