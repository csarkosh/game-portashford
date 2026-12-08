/* The film's dark windows, spliced after the glow decode of every surface but a sign's (`townMaterial.ts`). A window that is never lit in
   play (the windows above shops and offices, and the homes' unlit ones: the backing behind the glass carries `NEVER_CODE`) is lit in the
   film's colour, a share `townOtherLight.w` of them, each window whole: chosen by the rank its own night code carries (`windowNight.ts`, `neverCode`: a
   code from __DARK_BASE__ up, __DARK_RANKS__ ranks), so that the CPU makes the same choice (`darkGlow`) and hangs a light at each window drawn red. A window's
   polygons all carry its one code, so it is lit whole. A window that is broken, or no window, keeps `NEVER_CODE` and is never lit by a share.
   Inside the circle a scene keeps whole (`townKeepAt`: its middle x, z, its radius, and the share there) the share is the circle's, falling
   to `townOtherLight.w` over its last __KEEP_TAPER__ m; past it, and with no circle (the title film), `townOtherLight.w`. Off (and not run) in play, where `townWindowLight.w` is 0; and at a share of 0. */
if(material.townWindowLight.w>0.0&&material.townOtherLight.w>0.0&&tsLayer>=0&&tsWearV.z>__DARK_FROM__&&tsWearV.z<__DARK_TO__){
let dwc=floor(input.worldPos/vec3<f32>(40.0,1.0e6,40.0))+floor(input.__TINT__.rgb*vec3<f32>(251.0,163.0,97.0));
let dwh=(tsWearV.z-__DARK_BASE__+0.5)/__DARK_RANKS__;
let dsh=select(material.townOtherLight.w,mix(material.townKeepAt.w,material.townOtherLight.w,smoothstep(material.townKeepAt.z-__KEEP_TAPER__,material.townKeepAt.z,length(input.worldPos.xz-material.townKeepAt.xy))),material.townKeepAt.z>0.0);
if(dwh<dsh){townGlowC=material.townWindowLight.xyz*(0.35+0.4*fract(dwh*7.31))*material.townWindowLight.w;}
}
