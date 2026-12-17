fn bankHash(cell:vec3<f32>)->f32{
  var p=fract(cell*vec3<f32>(0.1031,0.11369,0.13787));
  p+=vec3<f32>(dot(p,p.yzx+19.19));
  return fract((p.x+p.y)*p.z);
}
fn bankNoise(p:vec3<f32>)->f32{
  let c=floor(p);
  let t=fract(p);
  let u=t*t*(3.0-2.0*t);
  let a=vec3<f32>(1.0,0.0,0.0);
  let b=a.zxy;
  let d=a.yzx;
  return mix(mix(mix(bankHash(c),bankHash(c+a),u.x),mix(bankHash(c+b),bankHash(c+b+a),u.x),u.y),
             mix(mix(bankHash(c+d),bankHash(c+d+a),u.x),mix(bankHash(c+d+b),bankHash(c+d+b+a),u.x),u.y),u.z);
}
/*@body*/
// Intersect a ray with a flattened cloud, stopping at buildings and the
// road. Its optical thickness follows the actual length inside the bank.
let bankCentre=input.vBank.xyz;
let bankEye=scene.vEyePosition.xyz;
let bankRel=input.worldPos-bankEye;
let bankScale=vec3<f32>(5.0,input.vBank.w,5.0);
let bankFrom=(bankEye-bankCentre)/bankScale;
let bankDir=bankRel/bankScale;
let bankA=max(0.00001,dot(bankDir,bankDir));
let bankB=dot(bankFrom,bankDir);
let bankDet=bankB*bankB-bankA*(dot(bankFrom,bankFrom)-1.0);
let bankFade=1.0-smoothstep(75.0,__REACH__,distance(bankCentre,bankEye));
// Lite samples its lighting lookup texture after this block. Every pixel
// must reach that sample, including misses and fully occluded rays.
var bankAlpha=0.0;
var bankColour=vec3<f32>(0.0);
if(bankDet>0.0 && bankFade>0.0){
  let bankRaw=textureLoad(bankDepth,vec2<i32>(input.clipPos.xy),0).r;
  var bankEnd=__PROJ__[3].z/(bankRaw-__PROJ__[2].z)*input.clipPos.w;
  // The harbour is drawn after the depth copy. End downward rays at
  // the water so the bank beyond the dock cannot cover nearby ripples.
  if(bankRel.y < -0.0001){
    bankEnd=min(bankEnd,(0.16-bankEye.y)/bankRel.y);
  }
  let bankRoot=sqrt(bankDet);
  let bankNear=max(0.0,(-bankB-bankRoot)/bankA);
  let bankFar=min(bankEnd,(-bankB+bankRoot)/bankA);
  if(bankFar>bankNear){
    let bankMid=bankEye+bankRel*((bankNear+bankFar)*0.5);
    // Broad folds drift along the street. Finer mist curls up through
    // them, carried a little faster by the same wind.
    let bankAt=bankMid*vec3<f32>(0.37,0.66,0.37);
    let bankDrift=material.bankTime*vec3<f32>(0.19,-0.095,0.105);
    let bankRoll=bankNoise(bankAt+bankDrift)-0.5;
    let bankCurl=bankAt*2.35+bankDrift*3.0+vec3<f32>(0.58,-1.45,0.35)*bankRoll;
    let bankBillow=clamp(0.5+0.91*bankRoll+0.35*(bankNoise(bankCurl)-0.5),0.0,1.0);
    let bankHeight=(bankMid.y-bankCentre.y)/input.vBank.w;
    // Force full extinction after a short path through the core.
    // Only the grazing edge and the rolling upper fringe transmit light.
    let bankFringe=smoothstep(0.45,0.8,bankHeight)*bankRoll*0.21;
    let bankRim=smoothstep(0.6,0.98,bankHeight+(0.5-bankBillow)*0.3-bankFringe);
    let bankEdge=smoothstep(0.0,0.34,bankDet/bankA);
    let bankPath=length(bankRel)*(bankFar-bankNear);
    let bankCore=smoothstep(0.0,2.5,bankPath*(0.84+0.4*bankBillow));
    bankAlpha=material.streetReveal*bankFade*bankEdge*bankCore*(1.0-bankRim);
    // Slate-blue shadow at street level, picking up the storm sky at the crest.
    let bankLight=smoothstep(-0.55,1.1,bankHeight+0.85*(bankBillow-0.5));
    // Catch a little sky on the moving folds even against a dark backdrop.
    let bankSilver=smoothstep(0.42,0.93,bankBillow)*smoothstep(-0.48,0.54,bankHeight);
    let storm=mix(vec3<f32>(0.0017,0.0032,0.0063),vec3<f32>(0.009,0.014,0.023),bankLight)
             +vec3<f32>(0.016,0.025,0.038)*bankSilver;
    // Keep the bank opaque. Its folds pick up peach light and its crest turns to gold.
    let dawn=mix(vec3<f32>(0.068,0.028,0.012),vec3<f32>(0.43,0.27,0.115),bankLight);
    bankColour=storm;
    if(material.bankWarmth>0.0){
      let crest=sin(dot(bankMid.xz,vec2<f32>(0.72,0.35))+material.bankTime*1.65+bankBillow*4.0);
      let shimmer=smoothstep(0.46,1.0,crest)*bankLight;
      bankColour=mix(storm,dawn*(0.91+0.41*shimmer),material.bankWarmth);
    }
    bankColour*=0.64+0.72*bankBillow;
  }
}
alpha=bankAlpha;
