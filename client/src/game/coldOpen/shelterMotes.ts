import { createMeshFromData, createPbrMaterial, markMaterialUboDirty, setMeshVisible, setThinInstances, type MaterialPlugin } from "@babylonjs/lite";
import type { RenderMakeLate } from "@csarkosh/engine/game/lite/renderGame";
import { SEE_THROUGH_ORDER } from "@csarkosh/engine/game/lite/drawOrder";
import type { Shelter } from "../town/watchLights.js";
import source from "./shaders/shelterMotes.wgsl?raw";

const [vertexPart, fragmentPart] = source.split("/*@fragment*/") as [string, string];
const vertexCode = vertexPart.split("/*@vertex*/")[1]!;

/** Motes in view inside a light, and the share of the glints among them: the high tier, then the low tier's half. */
export const MOTES = { high: { total: 96, glints: 24 }, low: { total: 48, glints: 12 } } as const;
/** Beyond this far from the eye no lantern's motes are drawn (the shader has faded them out well before). */
export const MOTE_SEEN = 48;

/** A deterministic hash of `n` into [0, 1): the same layout every run, no randomness. */
export function moteHash(n: number): number {
  let x = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b);
  x ^= x >>> 13;
  x = Math.imul(x, 0xc2b2ae35);
  x ^= x >>> 16;
  return (x >>> 0) / 4294967296;
}

/** The instances' matrices: three seeds and the kind in each first column (the rest are never read as a matrix). */
export function moteMatrices(total: number, glints: number): Float32Array {
  const matrices = new Float32Array(16 * total);
  for (let i = 0; i < total; i++) {
    matrices[16 * i] = moteHash(i * 3 + 1);
    matrices[16 * i + 1] = moteHash(i * 3 + 2);
    matrices[16 * i + 2] = moteHash(i * 3 + 3);
    matrices[16 * i + 3] = i >= total - glints ? 1 : 0;
    // The rest of the matrix is the identity's, so nothing in the pipeline meets a degenerate one.
    matrices[16 * i + 5] = 1;
    matrices[16 * i + 10] = 1;
    matrices[16 * i + 15] = 1;
  }
  return matrices;
}

export function motePlugin(make: RenderMakeLate, lamp: Float32Array, state: Float32Array): MaterialPlugin {
  return {
    name: "ColdShelterMotes", priority: 200,
    getUniformBlocks: () => [make.shared],
    getFragmentDirectives: () => "diagnostic(off,derivative_uniformity);",
    getUniforms: () => ({ ubo: [
      { name: "moteLamp", type: "vec4<f32>", visibility: "vertex-fragment" as const },
      { name: "moteState", type: "vec4<f32>", visibility: "vertex-fragment" as const },
    ] }),
    writeUbo(data, offsets) {
      const a = offsets.get("moteLamp"), b = offsets.get("moteState");
      if (a !== undefined) data.set(lamp, a / 4);
      if (b !== undefined) data.set(state, b / 4);
    },
    getVaryings: () => [{ name: "vMote", type: "vec4<f32>" as const }],
    getCustomCode: stage => stage === "vertex" ? { CUSTOM_VERTEX_MAIN_END: vertexCode } : { CUSTOM_FRAGMENT_BEFORE_LIGHTS: fragmentPart, CUSTOM_FRAGMENT_BEFORE_FINALCOLORCOMPOSITION: "color=mtColour;" },
  };
}

/**
 * The Ascent's safe light's motes: one card mesh, thin instances, one draw for every lantern (they stand at the lit lantern nearest the eye).
 * Made behind the loading screen; a frame writes two vectors, only when they change, and allocates nothing.
 */
export function shelterMotes(make: RenderMakeLate, ground: (x: number, z: number) => number, low: boolean) {
  const { total, glints } = low ? MOTES.low : MOTES.high;
  const pos = new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]);
  const mesh = createMeshFromData(make.engine, "coldopen.shelter.motes", pos, pos.slice(), new Uint32Array([0, 1, 2, 0, 2, 3]), new Float32Array(8));
  const material = createPbrMaterial({ baseColorFactor: [1, 1, 1, 1], metallicFactor: 0, roughnessFactor: 1, alphaBlend: true, directIntensity: 0, environmentIntensity: 0, doubleSided: true });
  const lamp = new Float32Array(4), state = new Float32Array(4);
  const air = make.air();
  material.plugins = [motePlugin(make, lamp, state), air, {
    name: "ColdShelterMotesOpacity", priority: (air.priority ?? 500) + 1,
    getCustomCode: stage => stage === "fragment" ? { CUSTOM_FRAGMENT_BEFORE_FRAGCOLOR: "if(alpha<1.0){return vec4<f32>(color,alpha);}" } : null,
  }];
  mesh.material = material;
  mesh.afterBreak = true;
  // After the lantern's volume (`spray-.4`) and before the crossing's beam (`spray-.3`).
  mesh.renderOrder = SEE_THROUGH_ORDER.spray - .35;
  const matrices = moteMatrices(total, glints);
  setThinInstances(mesh, matrices, total);
  setMeshVisible(mesh, false);
  let shown = false, lit: Shelter | undefined;
  return {
    mesh, total, glints, bytes: pos.byteLength * 2 + 24 + 32 + matrices.byteLength,
    frame(lamps: readonly Shelter[] | undefined, eye: { x: number; z: number }, time: number, reveal: number) {
      let near: Shelter | undefined, best = MOTE_SEEN * MOTE_SEEN;
      if (lamps && reveal > 0) for (const l of lamps) {
        const d = (l.x - eye.x) ** 2 + (l.z - eye.z) ** 2;
        if (d < best) { best = d; near = l; }
      }
      if (!!near !== shown) { shown = !!near; setMeshVisible(mesh, shown); }
      if (!near) return;
      const still = time === 0 ? 1 : 0;
      let changed = false;
      if (near !== lit) {
        lit = near;
        const floor = ground(near.x, near.z);
        lamp[0] = near.x; lamp[1] = floor; lamp[2] = near.z; lamp[3] = Math.max(3, near.y - floor);
        changed = true;
      }
      if (state[0] !== time || state[1] !== reveal || state[2] !== still) { state[0] = time; state[1] = reveal; state[2] = still; changed = true; }
      if (changed) markMaterialUboDirty(material);
    },
  };
}
