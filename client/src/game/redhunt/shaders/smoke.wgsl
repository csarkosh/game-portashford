// The smoke the shadows stand in: one upright card a shadow, turned to the eye and a little before the body, where the live game marches a ray through 22 plumes a figure (`wood/vapour.ts`). The card's density is the same smoke in one
// sample: thickest about the legs and wide there, so that a crowd's smoke joins into a bank with the heads standing out of it, thinned about the face, torn into rising wisps above by the skin's own noise. One dark red all through, a share
// of the hunt's own air with a little of the live ember in it, sunk with distance into that air. An instance is the shadow's world matrix ([3] the phase, [7] the render's seconds), as the ink's. The card's place runs -1 to 1 across and 0 to 1 up.
${varyings}
@vertex fn mainVertex(input:VertexInput)->SmokeOut{
  var out:SmokeOut;
  let foot=input.world3.xyz;
  let wide=length(input.world0.xyz);
  let tall=length(input.world1.xyz);
  let flat2=scene.vEyePosition.xz-foot.xz;
  let away=max(length(flat2),0.001);
  let to=flat2/away;
  let card=vec2<f32>(input.position.x*__HALF__*wide,input.position.y*__TALL__*tall);
  // Before the body, never past the eye.
  let fore=min(__FORE__,0.4*away);
  let world=vec3<f32>(foot.x+to.y*card.x+to.x*fore,foot.y+card.y,foot.z-to.x*card.x+to.y*fore);
  out.position=${frameBlock}.${frameProjectionName}*(scene.view*vec4<f32>(world,1.0));
  out.at=vec4<f32>(world,input.world1.w);
  out.card=vec4<f32>(input.position.x*__HALF__,input.position.y*__TALL__,input.world0.w,0.0);
  return out;
}
/*@fragment*/
${varyings}
${displayCurve}
// noise
@fragment fn mainFragment(input:SmokeOut)->@location(0)vec4<f32>{
  let x=input.card.x;
  let y=input.card.y;
  let d=distance(scene.vEyePosition.xyz,input.at.xyz);
  let near=smoothstep(__NEAR_FROM__,__NEAR_TO__,d)*(1.0-smoothstep(18.0,35.0,d));
  if(near<=0.001){discard;}
  // The live field, rising: the smoke of two shadows side by side is one smoke.
  let flow=vec2<f32>(input.at.x+0.76*input.at.z,input.at.y-0.39*input.at.w);
  let curl=haze(flow*vec2<f32>(2.7,1.7)+vec2<f32>(input.card.z*0.31,0.0));
  let fold=haze(flow*vec2<f32>(7.3,4.1)+vec2<f32>(curl*3.3,-curl));
  let soot=0.61*curl+0.39*fold;
  // A bank: whole to the waist, torn into wisps by the shoulders, thinning to nothing at the card's sides, its top and its foot.
  let top=1.0-smoothstep(0.6,__TALL__*0.88,y+(0.5-soot)*1.1);
  let side=1.0-smoothstep(0.0,1.0,abs(x)/__HALF__+(0.5-soot)*0.5);
  let ink=top*side*smoothstep(-0.02,0.12,y);
  // Thinner about the face, so the head and its eyes stand out of the bank.
  let face=length((vec2<f32>(x,y)-vec2<f32>(0.0,1.36))*vec2<f32>(1.0,0.8));
  let mass=ink*mix(0.35,1.0,smoothstep(0.25,0.7,soot))*(1.0-__FACE__*(1.0-smoothstep(0.14,0.46,face)));
  let alpha=(1.0-exp(-mass*__THICK__))*near*smoothstep(0.0,0.12,1.0-abs(input.card.x)/__HALF__);
  if(alpha<0.004){discard;}
  // The live ember and coal, lit through by the red air behind: the more smoke, the less of it.
  let air=${frameBlock}.atmFarColour;
  var col=mix(vec3<f32>(0.065,0.017,0.014),vec3<f32>(0.001,0.0007,0.0014),ink)*__SMOKE_GAIN__+air*mix(__LIFT__,__LIFT__*0.85,ink*soot);
  col=mix(col,air*__HAZE__,1.0-exp(-__SINK__*d*d));
  let shown=displayColour(col,${frameBlock}.${frameExposureName},${frameBlock}.${frameContrastName});
  return vec4<f32>(shown,alpha);
}
