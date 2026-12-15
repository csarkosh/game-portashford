import type { MaterialPlugin } from "@babylonjs/lite";
import { FLEET_DATA_FLOATS } from "../town/props/vehicleFleet.js";

// The lenses and trim have their own copies of the fleet data. They can use the
// paint's oxidation slot (vVehB.w) without changing the car's finish.
export function writeTailGain(data: Float32Array, slot: number, gain: number): boolean {
  const i = slot * FLEET_DATA_FLOATS + 7;
  const value = Math.fround(gain);
  if (data[i] === value) return false;
  data[i] = value;
  return true;
}

type TailRole = "lamp" | "glass" | "under";
export function receivesTailLight(role: string): role is TailRole {
  return role === "lamp" || role === "glass" || role === "under";
}

// sedan_a's outer lenses belong to the glass mesh. Keep the upper red
// strip out of the cabin composite, including on tiers without bloom.
// The recessed reflector covers the sliver where it meets the outer pane.
export function tailLampPlugin(role: TailRole, occupiedGlass = false): MaterialPlugin {
  const lens = role === "glass" ? (occupiedGlass ? "carGlassA = 1.0;" : "alpha = 1.0;") : "";
  const emission = `
if (input.vVehB.w > 0.0 && input.vVehP.x < -2.1) {
  let tlPoint = vec3<f32>(input.vVehP.x + 2.36, input.vVehP.y - 0.709, abs(input.vVehP.z) - 0.65);
  let tlGain = input.vVehB.w * material.townGlow;
  let tlFalloff = tlPoint / vec3<f32>(0.15, 0.13, 0.22);
  color += vec3<f32>(0.48, 0.012, 0.005) * (tlGain * exp(-dot(tlFalloff, tlFalloff)));
  ${role === "under" ? "" : `
  if (abs(tlPoint.y) < 0.047 && abs(tlPoint.z) < 0.115) {
    ${lens}
    let tlUV = tlPoint.zy / vec2<f32>(0.105, 0.045);
    let tlCore = exp(-1.7 * dot(tlUV, tlUV));
    let tlPower = tlGain * (2.2 + 3.3 * tlCore);
    color += vec3<f32>(1.0, 0.009 + 0.022 * tlCore, 0.004) * tlPower;
  }`}
}`;
  return {
    name: "CarTailLamps",
    priority: 270,
    getCustomCode: stage => stage === "fragment" ? { CUSTOM_FRAGMENT_BEFORE_FINALCOLORCOMPOSITION: emission } : null,
  };
}
