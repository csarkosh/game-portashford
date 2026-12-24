// The halo cards of the lamps: one quad, five instances (the phone's lamp, the three gate lanterns, the belfry's bloom), each laid out in the view's space to face the camera as the live sprite does.
// The file is split in two at the fragment marker below (the vertex stage before it, the fragment stage after). Dollar-brace names are the engine's own slots, filled where the shader is made;
// the shape function's body is the live gradient, written in by glowCode.ts. An instance carries, as the raw columns of its matrix, its centre and size (world0: x, y, z, size in metres)
// and its colour and opacity (world1: r, g, b linear, opacity). Added to the frame (the blend is the material's), tested against the depth and not written to it.
${varyings}
@vertex fn mainVertex(input:VertexInput)->GlowOut{
  var out:GlowOut;
  let viewPos=(scene.view*vec4<f32>(input.world0.xyz,1.0)).xyz+vec3<f32>(input.position.xy*input.world0.w,0.0);
  out.position=${frameBlock}.${frameProjectionName}*vec4<f32>(viewPos,1.0);
  out.uv=input.uv;
  out.colour=input.world1;
  return out;
}
/*@fragment*/
${varyings}
${displayCurve}
__SHAPE__
@fragment fn mainFragment(input:GlowOut)->@location(0)vec4<f32>{
  let r=length(input.uv*2.0-1.0);
  let a=glowShape(r)*input.colour.a;
  let shown=displayColour(input.colour.rgb,${frameBlock}.${frameExposureName},${frameBlock}.${frameContrastName});
  return vec4<f32>(shown,a);
}
