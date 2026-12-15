{
  let h=clamp(input.vFoliageH,0.0,1.0);
  let tip=smoothstep(0.0,0.80,h);
  let dry=input.vFoliageClump;
  let leaf=mix(vec3f(0.074,0.106,0.041),vec3f(0.095,0.120,0.049),dry);
  let base=input.vFoliage.rgb;
  let soil=select(leaf,base,max(base.r,max(base.g,base.b))>0.0039);
  // Keep the leaf pigment into the shadowed lower third. As a tuft
  // thins, a different mix of visible roots and tips changes value only.
  let green=smoothstep(-0.02,0.034,soil.g-soil.r);
  let pigment=mix(soil,leaf,mix(0.48,0.80,green));
  // Keep the hue through the cool air over the first few metres. Use
  // fragment range, never the pivot of a tile or a blade's fade weight.
  // Let distant fog take over naturally beyond the shoulder.
  let airPath=length(input.worldPos.xz-scene.vEyePosition.xz);
  let scatter=smoothstep(5.0,32.0,airPath)*(1.0-smoothstep(36.0,74.0,airPath));
  let balance=vec3f(1.0)+vec3f(0.133,-0.014,-0.211)*scatter;
  surfaceAlbedo=pigment*balance*(0.73+0.63*tip);
  let up=mix(0.98,0.58,tip);
  N=normalize(vec3f(N.x,abs(N.y)+up,N.z));
}
