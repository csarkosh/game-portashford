fn mistHash(cell:vec3<f32>)->f32{
  var p=fract(cell*vec3<f32>(0.1031,0.11369,0.13787));
  p+=vec3<f32>(dot(p,p.yzx+19.19));
  return fract((p.x+p.y)*p.z);
}
fn mistNoise(p:vec3<f32>)->f32{
  let c=floor(p);
  let t=fract(p);
  let u=t*t*(3.0-2.0*t);
  let a=vec3<f32>(1.0,0.0,0.0);
  let b=a.zxy;
  let d=a.yzx;
  return mix(mix(mix(mistHash(c),mistHash(c+a),u.x),mix(mistHash(c+b),mistHash(c+b+a),u.x),u.y),
             mix(mix(mistHash(c+d),mistHash(c+d+a),u.x),mix(mistHash(c+d+b),mistHash(c+d+b+a),u.x),u.y),u.z);
}
/*@body*/
// Ray parameter 1 is the back face. Clip the ellipsoid to the first opaque surface.
let mistEye=scene.vEyePosition.xyz;
let mistRay=input.worldPos-mistEye;
let mistCentre=vec3<f32>(input.vMist.x,0.0,input.vMist.y);
let mistRadius=input.vMist.z;
let mistScale=vec3<f32>(mistRadius,input.vMist.w,mistRadius);
let mistFrom=(mistEye-mistCentre)/mistScale;
let mistDir=mistRay/mistScale;
let mistA=max(dot(mistDir,mistDir),0.000001);
let mistB=dot(mistFrom,mistDir);
let mistDet=mistB*mistB-mistA*(dot(mistFrom,mistFrom)-1.0);
var mistAlpha=0.0;
var mistLight=1.0;
if(mistDet>0.0){
  let mistRaw=textureLoad(mistDepth,vec2<i32>(input.clipPos.xy),0).r;
  let mistEnd=mistProjection[3].z/(mistRaw-mistProjection[2].z)*input.clipPos.w;
  let mistRoot=sqrt(mistDet);
  let mistEntry=max(0.0,(-mistB-mistRoot)/mistA);
  let mistExit=min(mistEnd,(-mistB+mistRoot)/mistA);
  if(mistExit>mistEntry){
    let mistDelta=(mistExit-mistEntry)/f32(mistSteps);
    let mistLength=length(mistRay);
    let mistWind=material.mistTime*vec3<f32>(0.088,-0.042,0.054);
    let mistFar=1.0-smoothstep(__REACH_FROM__,__REACH__,mistLength*mistEntry);
    var mistSum=0.0;
    var mistLit=0.0;
    for(var i=0;i<mistSteps;i++){
      let mistT=mistEntry+(f32(i)+0.5)*mistDelta;
      let mistLocal=mistFrom+mistDir*mistT;
      let mistP=(mistEye+mistRay*mistT)*vec3<f32>(0.24,0.78,0.24);
      let mistRoll=mistNoise(mistP+mistWind);
      let mistFold=0.7*mistRoll+0.3*mistNoise(mistP*2.4+mistWind*1.6+vec3<f32>(0.0,mistRoll,0.0));
      let mistGrain=smoothstep(__GRAIN_FROM__,__GRAIN_TO__,mistFold);
      let mistInside=1.0-dot(mistLocal,mistLocal);
      let mistEdge=smoothstep(0.0,__ACROSS__,mistInside);
      let mistH=mistLocal.y;
      let mistUp=smoothstep(0.0,__FLOOR_FADE__,mistH)*(1.0-smoothstep(__TOP_FROM__,1.0,mistH));
      let mistBank=(1.0-smoothstep(__BANK_FROM__,__BANK_TO__,mistH))*smoothstep(0.0,__BANK_FADE__,mistH);
      let mistDensity=mix(mistUp*(0.12+mistGrain),mistBank*(0.52+1.4*mistGrain)+0.32*mistUp*mistGrain,material.mistSoot);
      let mistWeight=mistDensity*mistEdge*smoothstep(__NEAR_FROM__,__NEAR__,mistLength*mistT);
      mistSum+=mistWeight;
      mistLit+=mistWeight*(0.64+0.52*mistH+0.29*mistRoll);
    }
    mistLight=mistLit/max(0.0001,mistSum);
    mistAlpha=mistFar*(1.0-exp(-__OPACITY__*mistSum*mistLength*mistDelta*0.29));
  }
}
