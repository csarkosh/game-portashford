fn fogSlice(i:f32,angles:vec2f)->vec4f {
  let k=max(0.,i);
  let tile=vec2f(k-4.*floor(k*.25),floor(k*.25));
  let inset=.5/vec2f(__WIDTH__,__HEIGHT__);
  let uv=(tile+clamp(angles,inset,vec2f(1.)-inset))/vec2f(4.,6.);
  let v=textureSampleLevel(fogIntegral,fogLinear,uv,0.);
  return select(vec4f(0.),vec4f(v.rgb*v.rgb,v.a),i>=0.);
}
/*@body*/
let fogVector=input.worldPos-scene.vEyePosition.xyz;
let fogRay=normalize(fogVector);
let fogAngles=vec2f(atan2(fogRay.x,fogRay.z)*.159154943+.5,asin(clamp(fogRay.y,-1.,1.))*.318309886+.5);
let fogRaw=textureLoad(fogDepth,vec2i(input.clipPos.xy),0).r;
let fogZ=__PROJ__[3].z/(fogRaw-__PROJ__[2].z);
var fogDistance=length(fogVector)*input.clipPos.w*fogZ;
// Harbour water is translucent and isn't in the opaque depth copy.
if(fogRay.y<-.0001 && scene.vEyePosition.y>.16){
  fogDistance=min(fogDistance,(.16-scene.vEyePosition.y)/fogRay.y);
}
let fogIndex=clamp(log2(1.+max(0.,fogDistance))/.30-1.,-1.,23.);
let fogLo=floor(fogIndex);
let fogData=mix(fogSlice(fogLo,fogAngles),fogSlice(min(23.,fogLo+1.),fogAngles),fract(fogIndex));
let fogColour=fogData.rgb/max(.0001,fogData.a);
// A very bright shaft must not survive quantisation of the final percent.
let fogOpacity=material.fogReveal*mix(fogData.a,1.,smoothstep(.96,.995,fogData.a));
alpha=fogOpacity;
