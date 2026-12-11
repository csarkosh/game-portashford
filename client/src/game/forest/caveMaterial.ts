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
 *
 * Each piece of code is in its own file under `shaders/`.
 */
import type { MaterialPlugin } from "@babylonjs/lite";
import caveBeamSource from "./shaders/caveBeam.wgsl?raw";
import caveClearSource from "./shaders/caveClear.wgsl?raw";
import caveDarkSource from "./shaders/caveDark.wgsl?raw";

/** A shader file's code without its comment lines. */
const code = (source: string): string => source.replace(/^\s*\/\/[^\n]*\n/gm, "").trim();

/** The town's surface plugin's priority: the cave's first plugin runs after it. */
export const CAVE_DARK_PRIORITY = 250;

export const CAVE_DARK_CODE = code(caveDarkSource);
export const CAVE_CLEAR_CODE = code(caveClearSource);
/** The torch's wide cone and near light, at the diffuse update (after the town's surface code, which leaves the surface's colour and its normal). */
export const CAVE_BEAM_CODE = code(caveBeamSource).replace(/\n/g, "");

/** Keeps only the glow of a surface. Laid after the town's surface plugin, whose `townGlowC` and `material.townGlow` it reads. */
export function caveDarkPlugin(): MaterialPlugin {
  return {
    name: "CaveDark",
    priority: CAVE_DARK_PRIORITY,
    getCustomCode: (stage) => (stage === "fragment" ? { CUSTOM_FRAGMENT_DEFINITIONS: "var<private> caveC:vec3<f32>=vec3<f32>(0.0,0.0,0.0);var<private> caveHalo:vec3<f32>=vec3<f32>(0.0,0.0,0.0);", CUSTOM_FRAGMENT_UPDATE_DIFFUSE: CAVE_BEAM_CODE, CUSTOM_FRAGMENT_BEFORE_FINALCOLORCOMPOSITION: CAVE_DARK_CODE } : null),
  };
}

/** Takes the air's haze back. `afterAir` is the air's own priority (`ATMOSPHERE_PRIORITY`). */
export function caveClearPlugin(afterAir: number): MaterialPlugin {
  return { name: "CaveClear", priority: afterAir + 1, getCustomCode: (stage) => (stage === "fragment" ? { CUSTOM_FRAGMENT_BEFORE_FINALCOLORCOMPOSITION: CAVE_CLEAR_CODE } : null) };
}
