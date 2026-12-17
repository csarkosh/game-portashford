/**
 * The beam's material plugin: its shader (`shaders/beacon.wgsl`, imported with `?raw` and cut at its marker line as the smoke's is), its
 * shape written into its text, and the four uniforms it reads, written from the record it is handed each time the material's buffer is.
 *
 * - **Unlit**: it gives off its own light alone (no colour for the scene's lights to light, no reflection), and wears nothing that shades
 *   a surface. Its priority (100, as the smoke's) stands it before the air's plugin (900), which fogs what it gives off: the material
 *   wears both.
 * - **Blended, tested, never written**: its material is blended (Lite's meshes have no additive blend), so the renderer draws it among
 *   the see-through draws, tested against the frame's depth (the town hides its foot; it never draws over a near building) and writing
 *   none. Its alpha is at most 1 / `BEACON_OVER` of the shader, its emission that much over its light, so what lies behind it shows
 *   through near as through an additive light, on every tier (the low tier grades each material's own colour, where an additive light
 *   divided by its alpha would be clipped).
 * - **Its uniforms**: `beaconClock` (seconds, the shimmer's, the motes' and the rain's), `beaconFade` (0 to 1: how far it has come in),
 *   `beaconFoot` (where it stands, in the world) and `beaconLow` (1 on the low tier). The low tier's is another variant too: its body's
 *   define (`BEACON_LOW`, written into the text and into the plugin's `defines`, so the pipeline's key) leaves out the motes and the rain.
 */
import type { MaterialPlugin } from "@babylonjs/lite";
import { BEACON, type BeaconShape } from "./beacon.js";
import beaconSource from "./shaders/beacon.wgsl?raw";

/** What the beam's material reads each time it is written: its clock (seconds), its fade (0 to 1), its foot in the world, and whether this is the low tier. */
export type BeaconHeld = { clock: number; fade: number; lowTier: boolean; foot: { x: number; y: number; z: number } };

/** A number as a WGSL f32 literal, always with its point. */
function f32(n: number): string {
  const text = n.toFixed(6).replace(/0+$/, "");
  return text.endsWith(".") ? `${text}0` : text;
}

/** The shader's text with no comments and on one line; and its two parts, cut at the marker. */
const bare = (s: string): string => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\s*\n\s*/g, " ").trim();
const CUT = beaconSource.indexOf("/*@body*/");
if (CUT < 0) throw new Error("the beam's shader has no body marker");
const DEFINITIONS = bare(beaconSource.slice(0, CUT));
const BODY = bare(beaconSource.slice(CUT));

/** `text` with each `__NAME__` written as its value; a name left unwritten is a shader the module does not know. */
function fill(text: string, values: Readonly<Record<string, string>>): string {
  const out = text.replace(/__([A-Z_]+)__/g, (whole, name: string) => values[name] ?? whole);
  const left = /__[A-Z_]+__/.exec(out);
  if (left !== null) throw new Error(`the beam's shader has ${left[0]}, which nothing writes`);
  return out;
}

/**
 * The beam's plugin, reading `held` each time its material's buffer is written (`markMaterialUboDirty`), for a beam of `shape`; its body
 * the low tier's variant where `held.lowTier` is true as it is made.
 */
export function beaconPlugin(held: BeaconHeld, shape: BeaconShape = BEACON): MaterialPlugin {
  const low = held.lowTier;
  const definitions = fill(DEFINITIONS, { TOP: f32(shape.top), FOOT_RADIUS: f32(shape.footRadius), TOP_RADIUS: f32(shape.topRadius), CORE: f32(shape.core) });
  const body = fill(BODY, { LOW: low ? "true" : "false" });
  return {
    name: "Beacon",
    priority: 100,
    defines: { BEACON_LOW: low },
    getCustomCode: (stage) => (stage === "fragment" ? { CUSTOM_FRAGMENT_DEFINITIONS: definitions, CUSTOM_FRAGMENT_BEFORE_LIGHTS: body } : null),
    getUniforms: () => ({
      ubo: [
        { name: "beaconClock", type: "f32" },
        { name: "beaconFade", type: "f32" },
        { name: "beaconFoot", type: "vec3<f32>" },
        { name: "beaconLow", type: "f32" },
      ],
    }),
    writeUbo(data, offsets) {
      const clock = offsets.get("beaconClock");
      if (clock !== undefined) data[clock / 4] = held.clock;
      const fade = offsets.get("beaconFade");
      if (fade !== undefined) data[fade / 4] = held.fade;
      const foot = offsets.get("beaconFoot");
      if (foot !== undefined) {
        data[foot / 4] = held.foot.x;
        data[foot / 4 + 1] = held.foot.y;
        data[foot / 4 + 2] = held.foot.z;
      }
      const lowAt = offsets.get("beaconLow");
      if (lowAt !== undefined) data[lowAt / 4] = held.lowTier ? 1 : 0;
    },
  };
}
