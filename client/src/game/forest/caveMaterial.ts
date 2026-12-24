/**
 * What makes a material a cave's: two plugins laid on a copy of the rooms' material (the town's surface plugin in its `night` form, which adds the player's torch to a surface's glow: `FLASH_CODE`, `game/town/townMaterial.ts`).
 *
 * A mine's inside is a closed box built in the open sky (`sim/inside/mineRooms.ts`), and the renderer draws no shadows, so the sun, the sky's fill and the environment would light it as they light a wall in the street.
 * - `caveDarkPlugin` runs after the town's plugin (priority 200) at the final composition and keeps only the glow: the torch's beam, the mouth's daylight, a lamp's light. Everything the scene's lights made of the surface is dropped.
 * - `caveClearPlugin` runs after the engine's air (`ATMOSPHERE_PRIORITY`) at the same point and puts back the colour as it stood before it: the air's haze is the sky's light scattered in the air, and it would glow blue down a tunnel.
 *
 * The air's plugin itself stays on the material (it carries the display curve and the grade on the tiers with no post chain; a material without it blacked the whole frame out when tried). On the tiers that grade in the material the air's
 * vignette is applied at the same point and is lost with the haze.
 *
 * - The torch's wide cone and the light near the lens (`caveBeam.wgsl`): the town's beam is a hot spot alone, which in a tunnel is a disc on black.
 * - The mine's lamps (`caveLamps.wgsl`): the six nearest the player, their positions and levels written each frame by the mine's part (`writeCaveLamps`), lit into the same glow.
 *
 * Each piece of code is in its own file under `shaders/`.
 */
import type { MaterialPlugin, Texture2D } from "@babylonjs/lite";
import eyeDepth from "./shaders/eyeDepth.wgsl?raw";
import caveBeamSource from "./shaders/caveBeam.wgsl?raw";
import caveClearSource from "./shaders/caveClear.wgsl?raw";
import caveDarkSource from "./shaders/caveDark.wgsl?raw";
import brineMist from "./shaders/brineMist.wgsl?raw";
import brineBreath from "./shaders/brineBreath.wgsl?raw";
import workingAir from "./shaders/workingAir.wgsl?raw";
import caveLampsSource from "./shaders/caveLamps.wgsl?raw";
import caveSight from "./shaders/caveSight.wgsl?raw";
import { uniformFields, writeUniforms, type UniformField } from "@csarkosh/engine/game/lite/pluginUniforms";

/** A shader file's code without its comment lines. */
const code = (source: string): string => source.replace(/^\s*\/\/[^\n]*\n/gm, "").trim();

/** The town's surface plugin's priority: the cave's first plugin runs after it. */
export const CAVE_DARK_PRIORITY = 250;

export const CAVE_DARK_CODE = code(caveDarkSource);
export const CAVE_CLEAR_CODE = code(caveClearSource);
/** The torch's wide cone and near light, at the diffuse update (after the town's surface code, which leaves the surface's colour and its normal). */
export const CAVE_BEAM_CODE = code(caveBeamSource).replace(/\n/g, "");

/** The lamps' light at the diffuse update, after the torch's cone: adds the nearest lamps' light into `caveHalo`. */
const MIST_CODE = code(brineMist).replace(/\n/g, "");
const BREATH_CODE = code(brineBreath).replace(/\n/g, "");
export const CAVE_LAMPS_CODE = code(caveLampsSource.replace("/* WORKING_AIR */",workingAir.replace("/* CAVE_SIGHT */",caveSight))).replace(/\n/g, "");

/** How many lamps the cave's material lights at once. */
export const CAVE_LAMPS_MOST = 6;

/** The lamps' tint: a mine's bulbs are a little green. */
export const CAVE_LAMP_TINT: readonly [number, number, number, number] = [0.5, 0.95, 0.42, 1];

/** The lamps' uniforms: `caveLampP0` to `caveLampP5` (x, y, z and a level, 0 for none) and `caveLampTint`; `rows` holds the same six arrays, to write by index. */
export type CaveRow = number[];
export type CaveLamps = { readonly uniforms: Record<string, CaveRow>; readonly rows: readonly CaveRow[] };

function emptyCaveLamps(): CaveLamps {
  const uniforms: Record<string, number[]> = {};
  const rows: number[][] = [];
  for (let i = 0; i < CAVE_LAMPS_MOST; i++) {
    const row = [0, 0, 0, 0];
    uniforms[`caveLampP${i}`] = row;
    rows.push(row);
  }
  uniforms.caveLampTint = [...CAVE_LAMP_TINT];
  uniforms.caveBody = [0,0,0,0];
  uniforms.cavePose = [0,0,0,0];
  uniforms.caveTurn = [0,0,0,0];
  uniforms.caveGrade = [0,0,0,0];
  uniforms.caveMist = [0,0,0,0];
  uniforms.caveSource = [0,0,0,0];
  uniforms.caveDrift = [0,0,0,0];
  uniforms.caveWake = [0,0,0,0];
  uniforms.caveVent = [0,0,0,0];
  uniforms.caveFoot = [0,0,2,0];
  // What the watcher in a hall sees, drawn as a green shaft in the air (`caveSight.wgsl`): the way it faces in x and z, how far it sees, and the square of the cosine of its sight's half angle; 0 for none.
  uniforms.caveGaze = [0,0,0,0];
  // How strongly that is drawn, and how alarmed it is.
  uniforms.caveSign = [0,0,0,0];
  // The lamp of the post it is about to go to, stirring: x, y, z and a level.
  uniforms.caveNext = [0,0,0,0];
  // How far a hall with a watcher in it has turned green and black, 0 to 1 (`workingAir.wgsl`).
  uniforms.caveHell = [0,0,0,0];
  return { uniforms, rows };
}

/** The cave plugin: a plain material plugin that also carries its lamps' state, `lamps`. */
export type CaveDarkPlugin = MaterialPlugin & { readonly lamps: CaveLamps };

/** Keeps only the glow of a surface. Laid after the town's surface plugin, whose `townGlowC` and `material.townGlow` it reads. Lights the lamps `writeCaveLamps` has written. */
export function caveDarkPlugin(shadow?: Texture2D): CaveDarkPlugin {
  const light = CAVE_LAMPS_CODE.replace("/* EYE_DEPTH */", shadow ? code(eyeDepth).replace(/\n/g, "") : "");
  const lamps = emptyCaveLamps();
  const fields: readonly UniformField[] = uniformFields(lamps.uniforms);
  return {
    name: "CaveDark",
    ...(shadow ? {
      getSamplers: () => [{ texture: "watcherDepth" }],
      bindTextures(out) { out.push({ texture: shadow, sampler: false }); },
    } satisfies Partial<MaterialPlugin> : {}),
    priority: CAVE_DARK_PRIORITY,
    lamps,
    getCustomCode: (stage) => (stage === "fragment" ? { CUSTOM_FRAGMENT_DEFINITIONS: MIST_CODE + "var<private> caveC:vec3<f32>=vec3<f32>(0.0,0.0,0.0);var<private> caveHalo:vec3<f32>=vec3<f32>(0.0,0.0,0.0);var<private> caveVeil:vec3<f32>=vec3<f32>(1.0,1.0,1.0);", CUSTOM_FRAGMENT_UPDATE_DIFFUSE: CAVE_BEAM_CODE + light, CUSTOM_FRAGMENT_BEFORE_FINALCOLORCOMPOSITION: CAVE_DARK_CODE } : { CUSTOM_VERTEX_UPDATE_WORLDPOS: BREATH_CODE }),
    getUniforms: () => ({ ubo: [...fields] }),
    writeUbo(data, offsets) {
      writeUniforms(data, offsets, lamps.uniforms);
    },
  };
}

/** The lamps' state of a cave material (the one its `CaveDark` plugin carries), null for a material that has none. */
export function caveLampsOf(material: { plugins?: readonly unknown[] }): CaveLamps | null {
  const list = material.plugins;
  if (list === undefined) return null;
  for (let i = 0; i < list.length; i++) {
    const p = list[i] as { name?: string; lamps?: CaveLamps };
    if (p.name === "CaveDark" && p.lamps !== undefined) return p.lamps;
  }
  return null;
}

/** Writes `count` lamps (four floats each in `lamps`: x, y, z, level) into the state and puts out the rest. The caller marks the material's uniforms dirty. Allocates nothing. */
export function writeCaveLamps(state: CaveLamps, lamps: Float32Array, count: number): void {
  for (let i = 0; i < CAVE_LAMPS_MOST; i++) {
    const row = state.rows[i] as CaveRow;
    if (i < count) {
      row[0] = lamps[i * 4] as number;
      row[1] = lamps[i * 4 + 1] as number;
      row[2] = lamps[i * 4 + 2] as number;
      row[3] = lamps[i * 4 + 3] as number;
    } else {
      row[3] = 0;
    }
  }
}

/** Takes the air's haze back. `afterAir` is the air's own priority (`ATMOSPHERE_PRIORITY`). */
export function caveClearPlugin(afterAir: number): MaterialPlugin {
  return { name: "CaveClear", priority: afterAir + 1, getCustomCode: (stage) => (stage === "fragment" ? { CUSTOM_FRAGMENT_BEFORE_FINALCOLORCOMPOSITION: CAVE_CLEAR_CODE } : null) };
}
