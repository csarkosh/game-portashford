/* Entry on the front of the beam hull, in metres in the lamp's frame.
   Stop at the nearer of the hull exit and the first opaque surface.
   Taking this depth from the glass pass keeps the mist off the car itself. */
let bmP=input.vBeam.xyz;
let bmRay=bmP-input.vBeamEye.xyz;
let bmLen=max(length(bmRay),0.001);
let bmDir=bmRay/bmLen;
let bmRaw=textureLoad(beamDepth,vec2<i32>(input.clipPos.xy),0).r;
let bmZ=__P__[3].z/(bmRaw-__P__[2].z);
var bmEnd=clamp(bmLen*(bmZ*input.clipPos.w-1.0),0.0,64.0);
let bmSpread=vec2<f32>(__W__,__H__);
let bmExtent=vec2<f32>(__X__,__Y__)+bmSpread*bmP.z;
let bmDz=vec2<f32>(-bmDir.z,bmDir.z);
let bmDu=bmDir.xy-bmSpread*bmDir.z;
let bmDl=-bmDir.xy-bmSpread*bmDir.z;
let bmEps=vec2<f32>(0.00001);
let bmFar=vec2<f32>(64.0);
let bmRun=select(bmFar,vec2<f32>(bmP.z,__FAR__-bmP.z)/max(bmDz,bmEps),bmDz>bmEps);
let bmHigh=select(bmFar,(bmExtent-bmP.xy)/max(bmDu,bmEps),bmDu>bmEps);
let bmLow=select(bmFar,(bmExtent+bmP.xy)/max(bmDl,bmEps),bmDl>bmEps);
let bmExit=min(bmRun,min(bmHigh,bmLow));
bmEnd=max(0.0,min(bmEnd,min(bmExit.x,bmExit.y)));

/* Integrate both headlamps along the visible segment. Adding the two
   lobes avoids a crease down the centre as the beams spread. Each one
   reaches zero with zero slope before the edge of the bounding mesh. */
var bmSum=0.0;
for(var bmI=0;bmI<__N__;bmI++){
  let bmQ=bmP+bmDir*((f32(bmI)+0.5)*bmEnd/__NF__);
  let bmRadius=vec2<f32>(0.21,0.15)+bmSpread*bmQ.z;
  let bmX=(vec2<f32>(bmQ.x)+vec2<f32>(-0.78,0.78))/bmRadius.x;
  let bmY=bmQ.y/bmRadius.y;
  let bmEdge=max(vec2<f32>(0.0),vec2<f32>(1.0-bmY*bmY)-bmX*bmX);
  let bmFade=smoothstep(0.0,0.85,bmQ.z)*(1.0-smoothstep(16.0,__FAR__,bmQ.z));
  bmSum+=dot(bmEdge,bmEdge)*bmFade/(1.0+0.009*bmQ.z*bmQ.z);
}
/* Soft extinction with a low scattering ceiling. Less light scatters
   back toward the driver than toward a camera facing the headlights. */
let bmPath=bmSum*bmEnd/__NF__;
let bmPhase=0.052+0.027*(1.0-bmDir.z);
let bmOpacity=alpha*bmPhase*(1.0-exp(-0.14*bmPath));
