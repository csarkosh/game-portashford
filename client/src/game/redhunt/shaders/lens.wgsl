// The pole lanterns' lenses: one small cylinder, an instance a lantern, unlit and unfogged (as the church's embers are) so that a lantern reads through the mist; an instance's scale is 0 where
// the lantern is beyond its fade distance, which collapses it to a point that draws nothing. Split in two at the fragment marker as glow.wgsl is; the stages are made by glowCode.ts. An instance carries,
// as the raw columns of its matrix, its centre and scale (world0: x, y, z, scale) and its colour (world1: r, g, b linear, unused). Opaque, and written to the depth.
${varyings}
@vertex fn mainVertex(input:VertexInput)->GlowOut{
  var out:GlowOut;
  let viewPos=(scene.view*vec4<f32>(input.world0.xyz+input.position*input.world0.w,1.0)).xyz;
  out.position=${frameBlock}.${frameProjectionName}*vec4<f32>(viewPos,1.0);
  out.uv=vec2<f32>(0.0,0.0);
  out.colour=input.world1;
  return out;
}
/*@fragment*/
${varyings}
${displayCurve}
@fragment fn mainFragment(input:GlowOut)->@location(0)vec4<f32>{
  let shown=displayColour(input.colour.rgb,${frameBlock}.${frameExposureName},${frameBlock}.${frameContrastName});
  return vec4<f32>(shown,1.0);
}
