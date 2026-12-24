// The shadows' skin: the live game's ink (`wood/shroud.ts`, the `skin` material). Unlit: coal black with an ember's sheen from the red moon's side, eaten away by a drifting noise, a dark outline and a wet lip just inside it, the whole
// figure trembling, and sunk with distance into the hunt's red air. An instance is the shadow's own world matrix, its [3] the slot's phase and its [7] the render's seconds. Dollar-brace names are the engine's slots; double-underscore
// names are written in from night.ts (`creatureParts.ts`); `// noise` is where the smoke's noise is put (noise.wgsl).
${varyings}
@vertex fn mainVertex(input:VertexInput)->InkOut{
  var out:InkOut;
  let phase=input.world0.w*2.399;
  let clock=input.world1.w;
  let m=mat4x4<f32>(vec4<f32>(input.world0.xyz,0.0),vec4<f32>(input.world1.xyz,0.0),vec4<f32>(input.world2.xyz,0.0),vec4<f32>(input.world3.xyz,1.0));
  var v=(m*vec4<f32>(input.position,1.0)).xyz;
  let drift=clock*1.9+phase;
  let warp=sin(v.y*18.0+v.z*6.0-drift)+0.42*sin(v.y*48.0+drift*1.4);
  v.x+=0.035*warp;
  v.z+=0.031*sin(v.x*24.0+v.y*15.0-drift);
  out.position=${frameBlock}.${frameProjectionName}*(scene.view*vec4<f32>(v,1.0));
  out.at=vec4<f32>(v,clock);
  out.nrm=(m*vec4<f32>(input.normal,0.0)).xyz;
  out.dye=input.color.rgb;
  out.grain=vec2<f32>(input.position.x+0.69*input.position.z,input.position.y-0.28*input.position.z)+vec2<f32>(phase,phase);
  return out;
}
/*@fragment*/
${varyings}
${displayCurve}
// noise
@fragment fn mainFragment(input:InkOut)->@location(0)vec4<f32>{
  let toEye=scene.vEyePosition.xyz-input.at.xyz;
  let d=length(toEye);
  let dir=toEye/d;
  let p=vec2<f32>(input.at.x+0.76*input.at.z,input.at.y-0.39*input.at.w);
  let soot=wisps(p*vec2<f32>(5.4,3.3));
  let detail=1.0-smoothstep(5.0,17.0,d);
  let grain=haze(input.grain*vec2<f32>(162.0,86.0))-0.5;
  let tooth=vec2<f32>(haze(input.grain*vec2<f32>(31.0,13.0)),haze(input.grain*vec2<f32>(29.0,17.0)+vec2<f32>(7.0,3.0)))*2.0-1.0;
  var n=normalize(input.nrm);
  n=select(-n,n,dot(n,dir)>=0.0);
  let wet=normalize(n+vec3<f32>(tooth,grain)*0.32*detail);
  let fire=normalize(vec3<f32>(12.0,26.0,24.0));
  let diffuse=max(0.0,dot(wet,fire));
  let sheen=pow(max(0.0,dot(wet,normalize(fire+dir))),24.0);
  let lit=smoothstep(0.31,0.67,soot+0.19*grain);
  let coal=vec3<f32>(0.001,0.0007,0.0014);
  var col=coal+(vec3<f32>(0.014,0.005,0.006)+0.2*input.dye)*(0.13+diffuse)*lit;
  col+=vec3<f32>(0.24,0.142,0.099)*sheen*lit;
  let facing=abs(dot(n,dir))+0.21*grain*detail;
  if(soot+0.1*grain<0.37-0.18*clamp(facing,0.0,1.0)){discard;}
  let outline=1.0-smoothstep(0.12,0.34,facing);
  let fold=1.0-smoothstep(0.025,0.14,abs(n.y+0.43+0.23*grain));
  let ink=max(outline,fold*detail*smoothstep(-0.25,0.13,grain));
  let lip=1.0-smoothstep(0.022,0.127,abs(facing-0.386));
  col+=vec3<f32>(0.19,0.139,0.113)*lip*lit*(0.25+diffuse)*clamp(0.53+grain*1.7,0.0,1.0);
  col=mix(col,coal,0.97*ink)*__INK_GAIN__;
  // The hunt's air: the scene's own far colour, by the live game's law of distance.
  col=mix(col,${frameBlock}.atmFarColour*__HAZE__,1.0-exp(-__SINK__*d*d));
  let shown=displayColour(col,${frameBlock}.${frameExposureName},${frameBlock}.${frameContrastName});
  return vec4<f32>(shown,1.0);
}
