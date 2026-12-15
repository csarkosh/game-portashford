import type { MaterialPlugin } from "@babylonjs/lite";
import { uniformFields, writeUniforms } from "@csarkosh/engine/game/lite/pluginUniforms";
import { LAMP_FULL, LAMP_GAIN, LAMP_WRAP, type TownReady } from "../town/townMaterial.js";
import lightSource from "./shaders/carLight.wgsl?raw";

// Read the same live lamp positions, colours, fade and exposure as the road.
// Only these fields are needed on the sedan. The lamp count is capped by tier.
export function carLightPlugin(ready: TownReady, limit: number): MaterialPlugin {
  const values: Record<string, number[]> = { townGlow: ready.townGlow, townLamps: ready.townLamps };
  const lamps: string[] = [];
  for (let i = 0; i < limit; i++) {
    values[`lampP${i}`] = ready[`lampP${i}`]!;
    values[`lampC${i}`] = ready[`lampC${i}`]!;
    lamps.push(`clPos[${i}]=material.lampP${i};clCol[${i}]=material.lampC${i};`);
  }
  for (const key of ["flashP", "flashD", "flashC"]) values[key] = ready[key]!;
  const fields = uniformFields(values);
  const light = lightSource.replaceAll("__LIMIT__", String(limit)).replace("__LOAD__", lamps.join(""))
    .replaceAll("__FULL__", String(LAMP_FULL)).replaceAll("__WRAP__", String(LAMP_WRAP)).replaceAll("__GAIN__", String(LAMP_GAIN));
  return {
    name: "CarLight", priority: 260,
    getUniforms: () => ({ ubo: fields }),
    writeUbo(data, offsets) { writeUniforms(data, offsets, values); },
    getCustomCode: stage => stage === "fragment" ? { CUSTOM_FRAGMENT_BEFORE_FINALCOLORCOMPOSITION: light } : null,
  };
}
