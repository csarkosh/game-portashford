import crown from "./canopy.wgsl?raw";

// Bend in model space once, before the same geometry goes to the distant
// picture and all three live meshes. Keep the central stem and roots fixed.
export function coastalBoughs(positions: Float32Array, name: string) {
  const result = positions.slice();
  const alder = name.includes("sapling_2");
  const pendant = name.includes("giant_1") || name.includes("sapling_1");
  for (let i = 0; i < result.length; i += 3) {
    const x = result[i]!, y = result[i+1]!, z = result[i+2]!;
    const r = Math.hypot(x,z);
    const tip = Math.max(0,r-0.28) * Math.min(1,Math.max(0,y/3));
    if (!tip) continue;
    const az = Math.atan2(z,x);
    const gap = Math.sin(5*az+y*0.72) * Math.cos(3*az-y*1.32);
    const spread = 1 + (alder ? 0.13 : 0.095)*gap*tip/r;
    result[i] = x*spread;
    result[i+2] = z*spread;
    result[i+1] = y + tip*((alder ? 0.13 : 0.09)*gap - (alder ? 0.02 : pendant ? 0.33 : 0.18));
  }
  return result;
}

export function coastalCrown(material: string) {
  const alder = material.includes("alder");
  const source = crown.replace("__ALDER__",String(alder));
  return {
    name: alder ? "CoastalAlder" : "CoastalNeedles",
    priority: 215,
    getCustomCode: (stage: string) => stage === "fragment" ? { CUSTOM_FRAGMENT_BEFORE_LIGHTS: source } : null,
  };
}
