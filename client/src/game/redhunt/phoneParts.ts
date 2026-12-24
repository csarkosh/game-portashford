/**
 * The emergency phone as meshes (`phone.ts` holds the geometry and the signs' layouts): the static parts and the handset on the church's material (`churchParts.ts`: the town's surface layers
 * the floor already loads), the lamps as flat meshes each with a material of its own (so one can light without the others), and the signs as quads whose painted picture is both the colour and the
 * emissive (the live recipe: a standard material with `map` and `emissiveMap` the same canvas), the emissive scaled by the tier's `signGlow`. The sign materials take only the engine's air: no
 * town plugin is needed to carry a picture as colour and emissive. Everything is made once and disposed with the church.
 */
import {
  addToScene, createMeshFromData, createPbrMaterial, createTexture2DFromPixels, disposeMeshGpu, markMaterialUboDirty, releaseTexture, removeFromScene, setPbrEmissive,
  type EngineContext, type MaterialPlugin, type Mesh, type PbrMaterialProps, type SceneContext, type Texture2D,
} from "@babylonjs/lite";
import { baseColourPlugin } from "@csarkosh/engine/game/lite/forestPlugins";
import { DRAW_ORDER } from "@csarkosh/engine/game/lite/drawOrder";
import { PROP_ROUGHNESS } from "@csarkosh/engine/game/propBoxes";
import { createPackedMesh, packedBytes } from "../town/vertexPack.js";
import type { World } from "../../wood/world/types.js";
import { layMesh, type LayDeps } from "./churchParts.js";
import { linearOf } from "./colour.js";
import { churchFrame } from "./churchFrame.js";
import { LIFT_TO } from "./handset.js";
import { churchMapper } from "./joinery.js";
import { nightFor } from "./night.js";
import { ALL_LIT, handsetGeometry, phoneGeometry, phoneLamps, phoneSigns, type PhoneLamp } from "./phone.js";
import { paintSign } from "./signPaint.js";

export type PhoneDeps = LayDeps & {
  /** The church's material (`Church.material`), which the phone's static parts and handset wear. */
  readonly material: PbrMaterialProps;
  readonly air: () => MaterialPlugin;
};

export type Phone = {
  /** Lights the switchboard's lamps (`lit`, in the world's site order) and the POWER bead (`allLit`: all three sites repaired). Writes only what changed. */
  /** `mask`: the lit sites as `phone.ts`' `litMask`; `lift`: how far off its hook the handset is (`handset.ts`). */
  frame(mask: number, lift: number, ring: number): void;
  dispose(): void;
};

/** A switchboard lamp as drawn: `bit` its site's bit in the lit mask (0 for a lamp that is not a site's), `power` whether it is the POWER bead. */
type Light = { lamp: PhoneLamp; material: PbrMaterialProps; emissive: [number, number, number]; on: boolean; bit: number; power: boolean };

export function createPhone(engine: EngineContext, scene: SceneContext, world: World, tier: string, deps: PhoneDeps): Phone {
  const night = nightFor(tier).church;
  const meshes: Mesh[] = [];
  const textures: Texture2D[] = [];
  const keep = (mesh: Mesh): Mesh => {
    meshes.push(mesh);
    return mesh;
  };
  keep(layMesh(engine, scene, deps.material, deps, "red_phone", phoneGeometry(world, tier)));
  const receiver = keep(layMesh(engine, scene, deps.material, deps, "red_phone_handset", handsetGeometry(world, tier)));
  // The whole lift in the world's axes: the handset's mesh is laid in world places, so this is all it moves by.
  const [liftX, liftY, liftZ] = churchMapper(churchFrame(world)).dir(LIFT_TO.x, LIFT_TO.y, LIFT_TO.z);
  let lifted = 0, buzz = 0;

  // The lamps: a flat white oval each, its colour the material's, its emissive the lit state.
  const lights: Light[] = [];
  for (const lamp of phoneLamps(world)) {
    const g = lamp.geometry;
    const mesh = createPackedMesh(engine, "red_phone_" + lamp.id, { positions: g.positions, normals: g.normals, indices: g.indices, uvs: undefined, colors: g.colors });
    const base = lamp.unlit ? [0, 0, 0] : linearOf(lamp.dark);
    const material = createPbrMaterial({ baseColorFactor: [base[0]!, base[1]!, base[2]!, 1], metallicFactor: lamp.metalness, roughnessFactor: lamp.unlit ? 1 : lamp.roughness, usePhysicalLightFalloff: true });
    const emissive: [number, number, number] = [0, 0, 0];
    setPbrEmissive(material, emissive);
    material.plugins = [baseColourPlugin(), deps.air()];
    mesh.material = material;
    mesh.renderOrder = DRAW_ORDER.scenery;
    deps.uploads.count("geometry", packedBytes(g.positions.length / 3, g.indices.length, 0), 4);
    addToScene(scene, mesh);
    keep(mesh);
    const light: Light = { lamp, material, emissive, on: false, bit: lamp.id.startsWith("site") ? 1 << Number(lamp.id.slice(4)) : 0, power: lamp.id === "power" };
    lights.push(light);
    paintLamp(light, false, night.lampGlow);
  }

  // The signs: a quad each, its picture colour and emissive.
  for (const sign of phoneSigns(world)) {
    const painted = paintSign(sign.layout);
    const g = sign.geometry;
    const mesh = createMeshFromData(engine, "red_phone_sign_" + sign.id, g.positions, g.normals, g.indices, g.uvs);
    const props: Partial<PbrMaterialProps> = { baseColorFactor: [1, 1, 1, 1], metallicFactor: sign.metalness, roughnessFactor: sign.roughness || PROP_ROUGHNESS, doubleSided: true, usePhysicalLightFalloff: true };
    let texture: Texture2D | undefined;
    if (painted !== null) {
      texture = createTexture2DFromPixels(engine, painted.pixels, painted.width, painted.height, { srgb: true, minFilter: "linear", magFilter: "linear", mipMaps: true });
      textures.push(texture);
      props.baseColorTexture = texture;
      props.emissiveTexture = texture;
    }
    const material = createPbrMaterial(props as PbrMaterialProps);
    const glow = linearOf(sign.emissive);
    setPbrEmissive(material, texture === undefined ? [0, 0, 0] : [glow[0] * night.signGlow, glow[1] * night.signGlow, glow[2] * night.signGlow]);
    material.plugins = [deps.air()];
    mesh.material = material;
    mesh.renderOrder = DRAW_ORDER.scenery;
    addToScene(scene, mesh);
    keep(mesh);
  }

  return {
    frame(mask, lift, ring) {
      if (lift !== lifted || ring !== buzz) {
        buzz=ring;
        lifted = lift;
        receiver.position.set(liftX * lift + 0.009*Math.sin(142*ring)*(ring>0?1:0), liftY * lift + (ring>0 ? 0.008*Math.sin(192*ring) : 0), liftZ * lift);
      }
      const allLit = mask === ALL_LIT;
      for (const light of lights) {
        const on = light.lamp.id==="ring" ? ring>0 && Math.sin(ring*13)>-0.3 : light.power ? allLit : (mask & light.bit) !== 0;
        if (on === light.on) continue;
        paintLamp(light, on, night.lampGlow);
      }
    },
    dispose() {
      for (const mesh of meshes) {
        removeFromScene(scene, mesh);
        disposeMeshGpu(mesh);
      }
      meshes.length = 0;
      for (const t of textures) releaseTexture(t);
      textures.length = 0;
    },
  };
}

/** Sets a lamp's emissive for its state, in place, and tells the engine. An unlit lamp's colour is all emissive (dark or lit); a lit one's emissive is the lit colour, the other's only when lit. */
function paintLamp(light: Light, on: boolean, gain: number): void {
  const { lamp, emissive } = light;
  const hex = lamp.unlit ? (on ? lamp.lit : lamp.dark) : on ? lamp.lit : null;
  const c = hex === null || hex === undefined ? [0, 0, 0] : linearOf(hex);
  emissive[0] = c[0]! * gain;
  emissive[1] = c[1]! * gain;
  emissive[2] = c[2]! * gain;
  light.on = on;
  markMaterialUboDirty(light.material);
}
