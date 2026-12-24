// The mist's integral, read at one distance: the same atlas and slices as `ascent/fog.wgsl`.
fn mistSlice(i:f32,angles:vec2f)->vec4f {
  let k=max(0.,i);
  let tile=vec2f(k-4.*floor(k*.25),floor(k*.25));
  let inset=.5/vec2f(__WIDTH__,__HEIGHT__);
  let uv=(tile+clamp(angles,inset,vec2f(1.)-inset))/vec2f(4.,6.);
  let v=textureSampleLevel(mistIntegral,mistLinear,uv,0.);
  return select(vec4f(0.),vec4f(v.rgb*v.rgb,v.a),i>=0.);
}
