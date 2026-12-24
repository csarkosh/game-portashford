// The lanterns' cones of light in the air: one open truncated cone, an instance a lantern, a shaft of the hood's shape with a slightly soft edge (never a soft glow) that reads as lit mist. Split in two at the fragment marker
// as glow.wgsl is; the stages are made by glowCode.ts. The mesh is the unit cone (top ring at height 0, bottom ring at -1: its y is minus the share of the way down). An instance carries, as the raw columns of its matrix, its top
// centre and height (world0: x, y, z, metres), its colour (linear, gain in) and opacity (world1), and the side's look (world2: edge, fadeNear, fog density, top radius; world3: bottom radius). Added to the frame, tested against the depth and not
// written to it. The arithmetic of the fragment is `cones.ts`' `coneBrightness`, which a test checks.
${varyings}
@vertex fn mainVertex(input:VertexInput)->ConeOut{
  var out:ConeOut;
  let world=input.world0.xyz+vec3<f32>(input.position.x,input.position.y*input.world0.w,input.position.z);
  out.position=${frameBlock}.${frameProjectionName}*(scene.view*vec4<f32>(world,1.0));
  out.worldPos=world;
  out.axis=vec4<f32>(input.world0.x,input.world0.y,input.world0.z,-input.position.y);
  out.colour=input.world1;
  out.look=input.world2;
  out.shape=vec4<f32>(input.world3.x,input.world0.w,0.0,0.0);
  return out;
}
/*@fragment*/
${varyings}
${displayCurve}
@fragment fn mainFragment(input:ConeOut)->@location(0)vec4<f32>{
  let radial=input.worldPos.xz-input.axis.xz;
  let radialLen=max(length(radial),0.0001);
  let ray=input.worldPos-scene.vEyePosition.xyz;
  let rayPlan=length(ray.xz);
  let across0=dot(radial/radialLen,ray.xz/max(rayPlan,0.0001));
  // Only one wall of the shaft (the other would add the same light twice): from outside the one that faces the eye, from inside (the eye is nearer the axis than the radius at its height) the one beyond it, so lit mist stays about a player under a lantern.
  let eyeV=(input.axis.y-scene.vEyePosition.y)/max(input.shape.y,0.0001);
  let eyeRadius=input.look.w+(input.shape.x-input.look.w)*eyeV;
  let inside=eyeV>=0.0&&eyeV<=1.0&&length(scene.vEyePosition.xz-input.axis.xz)<eyeRadius;
  if(rayPlan>0.0001&&select(across0>0.0,across0<=0.0,inside)){discard;}
  // Where across the shaft the eye's ray meets the side: 0 at the middle, 1 at the silhouette.
  let facing=select(1.0,abs(across0),rayPlan>0.0001);
  let across=sqrt(max(1.0-facing*facing,0.0));
  // Full light to within `edge` of the radius from the silhouette, none at it, eased between: a soft edge on a shaft that keeps its shape.
  let side=smoothstep(0.0,max(input.look.x,0.0001),1.0-across);
  // The light's path through the shaft (the chord), kept above a floor so the shape still reads; brightest under the hood, faint at the floor.
  let chord=__CHORD_FLOOR__+(1.0-__CHORD_FLOOR__)*facing;
  let along=pow(1.0-clamp(input.axis.w,0.0,1.0),__FALL__);
  // Gone at the eye, and in the scene's own mist law (exp-squared, linearised) with distance.
  let dist=length(ray);
  let fogged=exp(-(dist*input.look.z)*(dist*input.look.z));
  let view=smoothstep(0.0,input.look.y,dist)*pow(fogged,__MIST_POW__);
  let shown=displayColour(input.colour.rgb,${frameBlock}.${frameExposureName},${frameBlock}.${frameContrastName});
  return vec4<f32>(shown,input.colour.a*side*chord*along*view);
}
