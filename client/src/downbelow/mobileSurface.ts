import type { MaterialPlugin } from "@babylonjs/lite";
import { PAINT_GAIN, TOWN_LAYERS } from "../game/town/townLayers.js";
import { TOWN_UNPACK } from "../game/town/townMaterial.js";

// The standalone mine has no cutout foliage, shop windows, car lights or
// sky-facing walls. Keep the packed surface format and sample the original
// material, but allow tile GPUs to reject hidden opaque fragments early.
const gains = TOWN_LAYERS.map(layer => layer.paintable ? PAINT_GAIN : 1);
const surface = `
let tsSurf = input.vTownSurface;
let tsWearV = input.vTownWear;
let mineLayer = i32(round(tsSurf.x));
let mineDx = dpdx(input.uv);
let mineDy = dpdy(input.uv);
let minePx = dpdx(input.worldPos);
let minePy = dpdy(input.worldPos);
if (material.townReady > .5 && mineLayer >= 0) {
  let texel = textureSampleGrad(townColor,townSmp,input.uv,mineLayer,mineDx,mineDy).rgb;
  let data = textureSampleGrad(townData,townSmp,input.uv,mineLayer,mineDx,mineDy);
  let ao = clamp(data.w*2.-1.,0.,1.);
  let wear = clamp(tsSurf.y*(1.0-ao)*1.7,0.,1.);
  let patina = select(vec3f(.55,.57,.52),vec3f(.87,.43,.24),floor(tsSurf.z)==1.);
  baseColor = input.vTownTint.rgb*texel*mineGain[mineLayer]*mix(.15,1.,ao)*mix(vec3f(1.),patina,wear);
  let u = cross(minePy,N);
  let v = cross(N,minePx);
  let tangent = u*mineDx.x+v*mineDy.x;
  let bitangent = u*mineDx.y+v*mineDy.y;
  let inv = inverseSqrt(max(1e-20,max(dot(tangent,tangent),dot(bitangent,bitangent))));
  let bump = data.xy*2.-1.;
  N = normalize((tangent*bump.x+bitangent*bump.y)*inv+N*sqrt(max(.001,1.-dot(bump,bump))));
}
let townGlowC = baseColor*max(0.,tsSurf.w);
baseColor *= 1.0-clamp(tsSurf.w,0.,1.);
`;

export function mobileMineSurface(bindings: MaterialPlugin): MaterialPlugin {
  return {
    ...bindings,
    name: "MobileMineSurface",
    getCustomCode: stage => stage === "fragment" ? {
      CUSTOM_FRAGMENT_DEFINITIONS: `const mineGain = array<f32,${gains.length}>(${gains.join(",")});`,
      CUSTOM_FRAGMENT_UPDATE_DIFFUSE: surface,
    } : {
      CUSTOM_VERTEX_MAIN_BEGIN: TOWN_UNPACK,
      CUSTOM_VERTEX_MAIN_END: "out.vTownSurface=townSurface;out.vTownTint=townTint;out.vTownWear=townWear;",
    },
  };
}
