// The shadows' eyes: one plane (the live eye plane, `EYES_SIZE` of shade.ts, in the figure's frame), an instance a shadow, drawn after the mist as the halo cards are: added to the frame, tested against the depth and not written to it.
// The live `eyes` shader's look: a pair of hot cores with a red scattering halo, the intensity fading with the view depth. An instance is the shadow's own world matrix, its [3] the slot's phase and its [7] the flicker (0.21 to 1),
// so the shader reads no clock. Dollar-brace names are the engine's slots; double-underscore names are written in from night.ts (`creatureParts.ts`).
${varyings}
@vertex fn mainVertex(input:VertexInput)->EyesOut{
  var out:EyesOut;
  let m=mat4x4<f32>(vec4<f32>(input.world0.xyz,0.0),vec4<f32>(input.world1.xyz,0.0),vec4<f32>(input.world2.xyz,0.0),vec4<f32>(input.world3.xyz,1.0));
  let view=scene.view*(m*vec4<f32>(input.position,1.0));
  out.position=${frameBlock}.${frameProjectionName}*view;
  out.uv=input.uv;
  out.mood=vec2<f32>(input.world0.w,input.world1.w);
  out.depth=-view.z;
  return out;
}
/*@fragment*/
${varyings}
${displayCurve}
@fragment fn mainFragment(input:EyesOut)->@location(0)vec4<f32>{
  var p=(input.uv-vec2<f32>(0.5,0.5))*vec2<f32>(__PLANE__);
  let side=sign(p.x);
  p.x=abs(p.x)-0.059;
  p.y=p.y-0.38*p.x-0.004*sin(input.mood.x+side);
  let r=length(p*vec2<f32>(0.86,1.18));
  let blur=max(0.002,fwidth(r));
  let core=1.0-smoothstep(0.014-blur,0.021+blur,r);
  let halo=exp(-r*32.0)*(1.0-smoothstep(0.07,0.114,r));
  let fade=input.mood.y*(1.0-smoothstep(__NEAR__,__FAR__,input.depth));
  let flame=vec3<f32>(__CORE__)*core+vec3<f32>(__HALO__)*halo;
  let shown=displayColour(flame,${frameBlock}.${frameExposureName},${frameBlock}.${frameContrastName});
  return vec4<f32>(shown,fade);
}
