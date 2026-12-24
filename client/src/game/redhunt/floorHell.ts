/**
 * The hunt's soot on the floor: one plugin on the floor's material that multiplies the surface colour by a colour a frame sets (`hell.ts`: 1 at no hunt, the live ground's soot at full hell). The town's surface plugin writes the colour from its layers
 * and the vertex tints, so the material's own base colour factor does not reach it; this one runs after it (priority 220, before the wet look's 240) and before the base colour is copied to the albedo, and a frame changes three numbers in the material's block, no
 * material rebuilt and no vertex rewritten. The floor's trails and the stones share the material, so they take it too.
 */
import { markMaterialUboDirty, type MaterialPlugin, type PbrMaterialProps } from "@babylonjs/lite";

export type FloorHell = { plugin: MaterialPlugin; set(c: { r: number; g: number; b: number }, material: PbrMaterialProps): void };

export function floorHellPlugin(): FloorHell {
  const mul = [1, 1, 1];
  const plugin: MaterialPlugin = {
    name: "RedFloorHell", priority: 220,
    getUniforms: () => ({ ubo: [{ name: "hellR", type: "f32" }, { name: "hellG", type: "f32" }, { name: "hellB", type: "f32" }] }),
    writeUbo(data, offsets) {
      const r = offsets.get("hellR"), g = offsets.get("hellG"), b = offsets.get("hellB");
      if (r !== undefined) data[r / 4] = mul[0] as number;
      if (g !== undefined) data[g / 4] = mul[1] as number;
      if (b !== undefined) data[b / 4] = mul[2] as number;
    },
    getCustomCode: stage => stage === "fragment" ? { CUSTOM_FRAGMENT_UPDATE_DIFFUSE: "baseColor=baseColor*vec3<f32>(material.hellR,material.hellG,material.hellB);" } : null,
  };
  return {
    plugin,
    set(c, material) {
      if (mul[0] === c.r && mul[1] === c.g && mul[2] === c.b) return;
      mul[0] = c.r; mul[1] = c.g; mul[2] = c.b;
      markMaterialUboDirty(material);
    },
  };
}
