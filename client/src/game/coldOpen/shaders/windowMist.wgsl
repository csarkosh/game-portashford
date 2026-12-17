/* Ray inside a widening shaft, clipped to the first solid wall.
   Local +Z points out of the window, or diagonally down to the crossing. */
let wmP=input.vShaft.xyz;
let wmV=wmP-input.vShaftEye.xyz;
let wmLen=max(length(wmV),0.001);
let wmCross=input.vShaftEye.w>0.5;
let wmDir=select(wmV,-wmV,wmCross)/wmLen;
let wmDepth=textureLoad(windowDepth,vec2<i32>(input.clipPos.xy),0).r;
let wmZ=__PROJ__[3].z/(wmDepth-__PROJ__[2].z);
// Ordinary windows start at entry and stop at the scene depth.
// At a crossing trace back from the exit, skipping the section behind
// the pavement and stopping at the eye if the player stepped inside.
let wmToWall=wmLen*(wmZ*input.clipPos.w-1.0);
let wmSkip=select(0.0,max(0.0,-wmToWall),wmCross);
let wmLimit=clamp(select(wmToWall,wmLen,wmCross),0.0,52.0);
let wmHalf=vec2<f32>(0.94,1.12);
let wmSpread=vec2<f32>(0.235,0.13);
let wmR=wmHalf+wmSpread*wmP.z;
// Only outward-facing intersections bound the exit. The entry face can
// be a few ulps outside the hull after perspective interpolation.
let wmUpper=wmDir.xy-wmSpread*wmDir.z;
let wmLower=-wmDir.xy-wmSpread*wmDir.z;
let wmEps=vec2<f32>(0.00001);
let wmHi=select(vec2<f32>(52.0),(wmR-wmP.xy)/max(wmUpper,wmEps),wmUpper>wmEps);
let wmLo=select(vec2<f32>(52.0),(wmR+wmP.xy)/max(wmLower,wmEps),wmLower>wmEps);
let wmAxial=select(wmP.z,32.0-wmP.z,wmDir.z>0.0)/max(abs(wmDir.z),0.00001);
let wmExit=min(wmHi,wmLo);
let wmLength=max(0.0,min(wmLimit,min(wmAxial,min(wmExit.x,wmExit.y)))-wmSkip);
var wmSum=0.0;
const wmSteps=select(6,24,wmFilm);
for(var i=0;i<wmSteps;i++){
  let p=wmP+wmDir*(wmSkip+(f32(i)+0.5)*wmLength/f32(wmSteps));
  let uv=abs(p.xy/(wmHalf+wmSpread*p.z));
  let edge=1.0-smoothstep(0.38,1.0,max(uv.x,uv.y));
  let dust=0.85+0.15*sin(dot(p,vec3<f32>(1.7,2.5,0.6))-material.windowTime*0.75);
  let pane=0.64+0.36*smoothstep(0.0,0.18,uv.x);
  if(wmCross){
    // Carry the light all the way up to the globe. Keep the pane
    // pattern on the ground, softening the bars near the source.
    let frame=(0.41+0.59*smoothstep(0.01,0.13,uv.x))*(0.67+0.33*smoothstep(0.01,0.15,uv.y));
    let haze=smoothstep(0.0,4.0,p.z)*(1.0-0.46*smoothstep(12.0,32.0,p.z));
    wmSum+=mix(1.0,frame,smoothstep(6.0,22.0,p.z))*dust*haze*(1.0-smoothstep(0.62,1.0,max(uv.x,uv.y)));
  }else{
    if(wmFilm){
      // The camera can linger on the projected sash and casement shadows.
      let lit=abs(p.xy/(wmHalf+vec2f(0.046,0.036)*p.z));
      let frame=smoothstep(0.015,0.14,lit.x)*smoothstep(0.015,0.16,lit.y);
      let rim=1.0-smoothstep(0.74,1.0,max(lit.x,lit.y));
      let fog=0.78+0.22*sin(p.y*4.3+p.x*1.35+sin(p.z*0.92+material.windowTime*0.5));
      wmSum+=rim*(0.08+0.92*frame)*fog*dust*(1.0-smoothstep(3.0,21.0,p.z))/(1.0+0.012*p.z*p.z);
    }else{wmSum+=edge*pane*dust*(1.0-smoothstep(10.0,32.0,p.z))/(1.0+0.006*p.z*p.z);}
  }
}
let wmDensity=select(0.009,0.003,wmCross);
let wmDistance=distance(scene.vEyePosition.xyz,input.worldPos);
// Only the live crossing responds to the player.
let wmWeight=select(input.vShaft.w,material.crossLight,wmCross && input.vShaftEye.w<1.5);
let wmLift=1.0+0.85*smoothstep(13.0,70.0,wmDistance);
// Inside a crossing the whole view is in red mist. Preserve the view
// of the source itself and soften the flare around the cornea.
let wmRay=(input.worldPos-scene.vEyePosition.xyz)/max(wmDistance,0.001);
let wmGap=length(cross(wmRay,input.vToSource));
let wmGaze=wmCross && dot(wmRay,input.vToSource)>0.0;
let wmInside=1.0-smoothstep(0.0,5.0,length(input.vShaftEye.xy)-4.0);
let wmClear=select(1.0,smoothstep(3.5,mix(4.3,10.5,wmInside),wmGap),wmGaze);
let wmDepthSum=wmSum*wmLength*wmDensity*wmLift*wmWeight;
// Leave room for the red iris and the road beneath the light to read
// even at full lock. Keep ordinary window plumes at their usual level.
let wmGain=select(1.0,mix(1.0,0.18,wmInside),wmCross);
let wmOpacity=material.streetReveal*wmClear*wmGain*min(0.72,1.0-exp(-wmDepthSum));
alpha=wmOpacity;
