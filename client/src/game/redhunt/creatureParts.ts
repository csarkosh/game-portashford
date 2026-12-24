/**
 * The hunt's creatures as meshes (`creatures.ts` writes their numbers): a mesh for each part of a Sexton (the body, the hair, the beaked skull and the six legs' three limbs: 21 in all), each with an instance for each
 * visible Sexton (never more than `SEXTON_LIMIT`), and the shadows as two meshes of bones (the near ones' and the plainer far ones'), one of smoke and one of eyes (an instance each, never more than `CROWD_LIMIT`). The Sextons' skin is vertex-coloured PBR (roughness `look.roughness`, drawn two-sided:
 * the pose's matrices are mirrors), the skull wearing the live portrait (`wood.beak.png`, decoded at the tier's side behind the loading screen: the skull is added to the scene when it is in). The shadows' skin is the live ink, unlit (`ink.wgsl`), their smoke a card
 * each over them (`smoke.wgsl`), and their eyes a shader (`eyes.wgsl`), added to the frame, depth-tested, not written, on the engine's frame block. Everything is made once and written in place each frame; `dispose` frees every mesh and texture, and puts the Sexton's light out.
 */
import {
  addToScene, createMeshFromData, markMaterialUboDirty, createPbrMaterial, createShaderMaterial, createTexture2DFromPixels, disposeMeshGpu, flushThinInstances, releaseTexture, removeFromScene, setLightIntensity, setMeshVisible,
  setThinInstanceCount, setThinInstances, type EngineContext, type Mesh, type MaterialPlugin, type PbrMaterialProps, type PluginUniformBlock, type PointLight, type SceneContext, type Texture2D,
} from "@babylonjs/lite";
import { baseColourPlugin } from "@csarkosh/engine/game/lite/forestPlugins";
import { DRAW_ORDER, SEE_THROUGH_ORDER } from "@csarkosh/engine/game/lite/drawOrder";
import { DISPLAY_CURVE_WGSL, onColourPath } from "@csarkosh/engine/game/lite/displayCurve";
import { FRAME_BLOCK, FRAME_CONTRAST_NAME, FRAME_EXPOSURE_NAME, FRAME_PROJECTION_NAME } from "@csarkosh/engine/game/lite/frameBlock";
import { fill } from "@csarkosh/engine/game/shaders/shaderText";
import { CROWD_LIMIT, SEXTON_LIMIT } from "../../wood/world/pursuit.js";
import { glowStages } from "./glowCode.js";
import { LEGS, type CreatureFrame } from "./creatures.js";
import { creaturesFor } from "./night.js";
import { sextonParts, type Part } from "./sexton.js";
import { EYES_SIZE, shadeParts } from "./shade.js";
import source from "./shaders/eyes.wgsl?raw";
import inkSource from "./shaders/ink.wgsl?raw";
import noiseSource from "./shaders/noise.wgsl?raw";
import smokeSource from "./shaders/smoke.wgsl?raw";

export type CreatureDeps = {
  /** The engine's air (fog) plugin, made fresh for each material. */
  readonly air: () => NonNullable<PbrMaterialProps["plugins"]>[number];
  /** The engine's frame block, and whether the tier draws a post chain. */
  readonly shared: PluginUniformBlock;
  readonly chained: boolean;
  /** The Sexton's red point light (made with the scene's lights): driven by `frame`, put out by `dispose`. */
  readonly light: PointLight | undefined;
  /** The beak portrait's address, and the decoder of it (`decodeGroundLayer`: RGBA at a square side), given for the test to stand in for. */
  readonly beakUrl: string;
  readonly decode: (url: string, size: number, signal: AbortSignal) => Promise<Uint8ClampedArray | Uint8Array>;
  readonly signal: AbortSignal;
};

export type Creatures = {
  /** Writes the frame's matrices and light. */
  frame(f: CreatureFrame): void;
  /** Images still being decoded, and the promise that they are in (true) or could not be (false). */
  pending(): number;
  done: Promise<boolean>;
  dispose(): void;
};

type Instanced = { mesh: Mesh; buffer: Float32Array; shown: number };

/**
 * The skull's veil (the live `face` shader's gauze): the portrait is darkened to `0.21 + 0.79 smoothstep(0.25, 0.64, gauze)` of itself, the gauze a soft noise that drifts across the portrait's picture (flow `(12, 5)` of its
 * coordinates, `-(0.31, 0.67)` a second), so the skull is half seen through moving wisps. One number a frame (`clock`) is written into the material's block.
 */
function veilPlugin(clock: { value: number }): MaterialPlugin {
  return {
    name: "RedSkullVeil", priority: 210,
    getUniforms: () => ({ ubo: [{ name: "veilClock", type: "f32" }] }),
    writeUbo(data, offsets) {
      const at = offsets.get("veilClock");
      if (at !== undefined) data[at / 4] = clock.value;
    },
    getCustomCode: stage => stage === "fragment" ? {
      CUSTOM_FRAGMENT_DEFINITIONS: `fn veilHash(p:vec2<f32>)->f32{return fract(sin(dot(p,vec2<f32>(127.1,311.7)))*43758.5453);}
fn veilNoise(p:vec2<f32>)->f32{let i=floor(p);let f=fract(p);let u=f*f*(3.0-2.0*f);return mix(mix(veilHash(i),veilHash(i+vec2<f32>(1.0,0.0)),u.x),mix(veilHash(i+vec2<f32>(0.0,1.0)),veilHash(i+vec2<f32>(1.0,1.0)),u.x),u.y);}`,
      CUSTOM_FRAGMENT_UPDATE_DIFFUSE: `let veilFlow=input.uv*vec2<f32>(12.0,5.0)-vec2<f32>(0.31,0.67)*material.veilClock;
let veilGauze=0.5*veilNoise(veilFlow)+0.3*veilNoise(veilFlow*2.1)+0.2*veilNoise(veilFlow*4.3);
baseColor=baseColor*(0.21+0.79*smoothstep(0.25,0.64,veilGauze));`,
    } : null,
  };
}

const VARYINGS = "struct EyesOut{@builtin(position)position:vec4<f32>,@location(0)uv:vec2<f32>,@location(1)mood:vec2<f32>,@location(2)depth:f32}";

const INK_VARYINGS = "struct InkOut{@builtin(position)position:vec4<f32>,@location(0)at:vec4<f32>,@location(1)nrm:vec3<f32>,@location(2)dye:vec3<f32>,@location(3)grain:vec2<f32>}";
const SMOKE_VARYINGS = "struct SmokeOut{@builtin(position)position:vec4<f32>,@location(0)at:vec4<f32>,@location(1)card:vec4<f32>}";
/** The smoke's card: -1 to 1 across, 0 to 1 up. */
const CARD: Part = { positions: Float32Array.of(-1, 1, 0, 1, 1, 0, -1, 0, 0, 1, 0, 0), normals: Float32Array.of(0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1), colours: new Float32Array(12).fill(1), uvs: Float32Array.of(0, 1, 1, 1, 0, 0, 1, 0), indices: Uint32Array.of(0, 2, 1, 2, 3, 1) };

/** A part's arrays as a mesh's: the colours widened to four, the indices made where the part has none. */
function meshOf(engine: EngineContext, name: string, p: Part, gain: number) {
  const n = p.positions.length / 3;
  const colours = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    colours[i * 4] = p.colours[i * 3]! * gain; colours[i * 4 + 1] = p.colours[i * 3 + 1]! * gain; colours[i * 4 + 2] = p.colours[i * 3 + 2]! * gain; colours[i * 4 + 3] = 1;
  }
  let indices = p.indices;
  if (indices === null) {
    indices = new Uint32Array(n);
    for (let i = 0; i < n; i++) indices[i] = i;
  }
  return createMeshFromData(engine, name, p.positions, p.normals, indices, p.uvs ?? undefined, undefined, undefined, colours);
}

const num = (v: number): string => v.toFixed(4);
const vec = (c: readonly number[], gain: number): string => c.map((x) => num(x * gain)).join(",");

export function createCreatures(engine: EngineContext, scene: SceneContext, tier: string, deps: CreatureDeps): Creatures {
  const look = creaturesFor(tier);
  const meshes: Mesh[] = [];
  const textures: Texture2D[] = [];
  const materials: ReturnType<typeof createPbrMaterial>[] = [];
  const add = (mesh: Mesh, cap: number, buffer: Float32Array): Instanced => {
    setThinInstances(mesh, buffer, cap);
    setThinInstanceCount(mesh, 0);
    setMeshVisible(mesh, false);
    addToScene(scene, mesh);
    meshes.push(mesh);
    return { mesh, buffer, shown: 0 };
  };
  // Two-sided, as the live `matte` is. The pose's matrices are mirrors, and under them the outward faces are the front faces (shown in `look/h8f-high-r1`: drawn with back faces culled the Sexton is solid and lit on its near sides), so Lite's two-sided path does not flip the lit normal.
  const skin = (): PbrMaterialProps => ({ baseColorFactor: [1, 1, 1, 1], metallicFactor: 0, roughnessFactor: look.roughness, doubleSided: true, usePhysicalLightFalloff: true });
  const material = (props: PbrMaterialProps, extra: MaterialPlugin[] = []) => {
    const m = createPbrMaterial(props);
    materials.push(m);
    m.plugins = [baseColourPlugin(), ...extra, deps.air()];
    return m;
  };
  const veil = { value: 0 };
  let skullMaterial: ReturnType<typeof material> | undefined;
  const sexton = sextonParts(look.detail);
  const shared = material(skin());
  const make = (name: string, p: Part, buffer: Float32Array, mat: ReturnType<typeof material>): Instanced => {
    const mesh = meshOf(engine, name, p, look.skin);
    mesh.material = mat;
    mesh.renderOrder = DRAW_ORDER.scenery;
    return add(mesh, SEXTON_LIMIT, buffer);
  };
  // The hair and the skull share the head's matrices: each mesh has its own buffer, and the head's is copied into both.
  const bodyP = make("red_sexton_body", sexton.body, new Float32Array(SEXTON_LIMIT * 16), shared);
  const hairP = make("red_sexton_hair", sexton.hair, new Float32Array(SEXTON_LIMIT * 16), shared);
  const legs: { upper: Instanced; lower: Instanced; hand: Instanced }[] = sexton.legs.map((leg, k) => ({
    upper: make("red_sexton_upper_" + k, leg.upper, new Float32Array(SEXTON_LIMIT * 16), shared),
    lower: make("red_sexton_lower_" + k, leg.lower, new Float32Array(SEXTON_LIMIT * 16), shared),
    hand: make("red_sexton_hand_" + k, leg.hand, new Float32Array(SEXTON_LIMIT * 16), shared),
  }));
  let skull: Instanced | undefined;

  // The skull: the portrait decoded at the tier's side; the mesh is added when it is in.
  let left = 1, settled = false;
  const done = deps.decode(deps.beakUrl, look.beak, deps.signal).then(
    (pixels) => {
      settled = true;
      left = 0;
      if (deps.signal.aborted) return false;
      const texture = createTexture2DFromPixels(engine, new Uint8Array(pixels.buffer, pixels.byteOffset, pixels.byteLength), look.beak, look.beak, { srgb: true, minFilter: "linear", magFilter: "linear", mipMaps: true });
      textures.push(texture);
      const mesh = meshOf(engine, "red_sexton_skull", sexton.cranium, 1);
      skullMaterial = material({ ...skin(), baseColorTexture: texture }, [veilPlugin(veil)]);
      mesh.material = skullMaterial;
      mesh.renderOrder = DRAW_ORDER.scenery;
      skull = add(mesh, SEXTON_LIMIT, new Float32Array(SEXTON_LIMIT * 16));
      return true;
    },
    (error: unknown) => {
      settled = true;
      left = 0;
      if (!deps.signal.aborted) console.warn("the Sextons' skull portrait did not load; the skull stays bare", error);
      return false;
    },
  );

  // The shadows: the near ones and the far ones as a mesh each, their smoke as one and their eyes as one.
  const shade = shadeParts(look.detail);
  const slots = (varyings: string): Record<string, string> => ({ varyings, frameBlock: FRAME_BLOCK, frameProjectionName: FRAME_PROJECTION_NAME, frameExposureName: FRAME_EXPOSURE_NAME, frameContrastName: FRAME_CONTRAST_NAME, displayCurve: DISPLAY_CURVE_WGSL });
  const w = look.shroud;
  const names: Record<string, number> = { INK_GAIN: w.ink, SMOKE_GAIN: w.smoke, HAZE: w.haze, SINK: w.sink, HALF: w.half, TALL: w.tall, FORE: w.fore, THICK: w.thick, FACE: w.face, LIFT: w.lift, NEAR_FROM: w.clear[0], NEAR_TO: w.clear[1] };
  const shroud = (text: string, varyings: string) => {
    let body = text.replace("\n// noise\n", () => "\n" + noiseSource + "\n");
    for (const name of Object.keys(names)) body = body.replaceAll(`__${name}__`, names[name]!.toFixed(5));
    return glowStages(body, { fill, onColourPath, slots: slots(varyings) }, deps.chained);
  };
  const inkStages = shroud(inkSource, INK_VARYINGS);
  const inkMaterial = createShaderMaterial({
    name: "redShadowInk", vertexSource: inkStages.vertex, fragmentSource: inkStages.fragment, attributes: ["position", "normal", "color"], uniformBlocks: [deps.shared], needAlphaTesting: true, backFaceCulling: false,
  });
  const inked = (name: string, p: Part): Instanced => {
    const mesh = meshOf(engine, name, p, look.shade);
    mesh.material = inkMaterial;
    mesh.renderOrder = DRAW_ORDER.scenery;
    return add(mesh, CROWD_LIMIT, new Float32Array(CROWD_LIMIT * 16));
  };
  const bones = inked("red_shadow_bones", shade.bones), back = inked("red_shadow_bones_far", shadeParts("far").bones);
  const smokeStages = shroud(smokeSource, SMOKE_VARYINGS);
  const smokeMesh = meshOf(engine, "red_shadow_smoke", CARD, 1);
  smokeMesh.material = createShaderMaterial({
    name: "redShadowSmoke", vertexSource: smokeStages.vertex, fragmentSource: smokeStages.fragment, attributes: ["position"], uniformBlocks: [deps.shared],
    needAlphaBlending: true, blendMode: "alpha", depthWrite: false, backFaceCulling: false,
  });
  // Over the mist, under the lanterns' light and the eyes.
  smokeMesh.renderOrder = SEE_THROUGH_ORDER.crowdCards;
  const smoke = add(smokeMesh, CROWD_LIMIT, new Float32Array(CROWD_LIMIT * 16));
  const { vertex, fragment } = glowStages(
    source.replaceAll("__PLANE__", EYES_SIZE.map(num).join(",")).replaceAll("__NEAR__", num(look.eyes.fade[0])).replaceAll("__FAR__", num(look.eyes.fade[1])).replaceAll("__CORE__", vec(look.eyes.core, look.eyes.coreGain)).replaceAll("__HALO__", vec(look.eyes.halo, look.eyes.haloGain)),
    { fill, onColourPath, slots: slots(VARYINGS) },
    deps.chained,
  );
  const eyesMesh = meshOf(engine, "red_shadow_eyes", shade.eyes, 1);
  eyesMesh.material = createShaderMaterial({
    name: "redShadowEyes", vertexSource: vertex, fragmentSource: fragment, attributes: ["position", "uv"], uniformBlocks: [deps.shared],
    needAlphaBlending: true, blendMode: "additive", depthWrite: false, backFaceCulling: false,
  });
  // At the world's origin, as every see-through mesh stands; after the mist's.
  eyesMesh.renderOrder = SEE_THROUGH_ORDER.wayLight;
  const eyes = add(eyesMesh, CROWD_LIMIT, new Float32Array(CROWD_LIMIT * 16));

  let lit = 0;
  /** Copies `n` matrices of `from`, from the `first`, into the part's buffer, and tells the engine only what changed. */
  const send = (p: Instanced, from: Float32Array, n: number, first = 0): void => {
    // The first `n` matrices, copied by index: a view of them would be made every call.
    for (let j = 0, m = n * 16, o = first * 16; j < m; j++) p.buffer[j] = from[o + j]!;
    if (n !== p.shown) {
      setThinInstanceCount(p.mesh, n);
      setMeshVisible(p.mesh, n > 0);
    }
    if (n > 0) flushThinInstances(p.mesh, 0, n);
    p.shown = n;
  };
  return {
    frame(f) {
      const n = f.sextons;
      send(bodyP, f.body, n);
      send(hairP, f.head, n);
      if (skull !== undefined) send(skull, f.head, n);
      if (skullMaterial !== undefined && n > 0 && veil.value !== f.clock) {
        veil.value = f.clock;
        markMaterialUboDirty(skullMaterial);
      }
      for (let k = 0; k < LEGS; k++) {
        send(legs[k]!.upper, f.upper[k]!, n);
        send(legs[k]!.lower, f.lower[k]!, n);
        send(legs[k]!.hand, f.hand[k]!, n);
      }
      send(bones, f.bones, f.close);
      send(back, f.bones, f.shadows - f.close, f.close);
      send(smoke, f.bones, f.shadows);
      send(eyes, f.eyes, f.shadows);
      const light = deps.light;
      if (light !== undefined) {
        if (f.light.intensity > 0) {
          light.position.x = f.light.x; light.position.y = f.light.y; light.position.z = f.light.z;
        }
        if (f.light.intensity !== lit) setLightIntensity(light, f.light.intensity);
        lit = f.light.intensity;
      }
    },
    pending: () => (settled ? 0 : left),
    done,
    dispose() {
      for (const mesh of meshes) {
        removeFromScene(scene, mesh);
        disposeMeshGpu(mesh);
      }
      meshes.length = 0;
      // The materials keep plugins that close over this part's clock (the skull's veil): let them go with the meshes, as the mist does.
      for (const m of materials) m.plugins = [];
      materials.length = 0;
      for (const t of textures) releaseTexture(t);
      textures.length = 0;
      if (deps.light !== undefined) setLightIntensity(deps.light, 0);
    },
  };
}
