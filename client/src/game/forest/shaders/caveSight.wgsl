// Intersect the camera ray with the watcher's cone, then integrate only
// the air illuminated from the eyes. The feather extends past the true
// detection limit, which stays at the centre of the soft floor boundary.
if(material.caveGaze.z>0.0 && material.caveBody.y>0.0 && material.caveSign.x>0.0){
let csB=material.caveBody.xyz-vec3f(0.0,2048.0,0.0);
let csH=5.98;
let csRange=material.caveGaze.z;
let csFeather=clamp(csRange*.09,.65,1.65);
let csReach=csRange+csFeather;
let csK2=csReach*csReach/(csH*csH);
let csG=material.caveGaze.xy;
let csE=sqrt(material.caveGaze.w);
let csS=sqrt(max(0.05,1.0-csE*csE));
let csAlarm=material.caveSign.y;
// The eye, from the shaft's top.
// Work in the same inclined frame as the shadow map.
let csSlope=waGrade.xy*waMist.x;
let csO=waEye-csB-vec3f(0.0,csH+dot(csSlope,waEye.xz-csB.xz),0.0);
let csDir=waDir-vec3f(0.0,dot(csSlope,waDir.xz),0.0);
let csA0=dot(waDir.xz,waDir.xz)-csK2*csDir.y*csDir.y;
let csA=select(csA0,0.00002,abs(csA0)<0.00002);
let csHalf=dot(csO.xz,waDir.xz)-csK2*csO.y*csDir.y;
let csC=dot(csO.xz,csO.xz)-csK2*csO.y*csO.y;
let csDisc=csHalf*csHalf-csA*csC;
var csNear=0.0;
var csFar=-1.0;
if(csDisc>0.0){
  let root=sqrt(csDisc);
  let t0=(-csHalf-root)/csA;
  let t1=(-csHalf+root)/csA;
  if(csA>0.0){
    // A ray flatter than the cone's side goes in and out of one half of it: keep the half under the eyes.
    if(csO.y+csDir.y*.5*(t0+t1)<0.0){csNear=t0;csFar=t1;}
  }else if(csDir.y<0.0){
    // A steeper ray looking down is inside from where it enters, for good.
    csNear=t0;csFar=1000.0;
  }else{
    csNear=-1000.0;csFar=t1;
  }
}
// The wedge's two sides, as planes through the figure, and the floor.
let csAcross=vec2f(-csG.y,csG.x)*csE;
for(var i=0;i<2;i=i+1){
  let n=csG*csS+select(-csAcross,csAcross,i==1);
  let o=dot(csO.xz,n);
  let d=dot(waDir.xz,n);
  if(abs(d)<0.00001){
    if(o<0.0){csFar=-1.0;}
  }else if(d>0.0){
    csNear=max(csNear,-o/d);
  }else{
    csFar=min(csFar,-o/d);
  }
}
let csBed=-csH-.4-csO.y;
if(csDir.y<-0.00001){csFar=min(csFar,csBed/csDir.y);}
else if(csDir.y>0.00001){csNear=max(csNear,csBed/csDir.y);}
csNear=max(csNear,0.0);
csFar=min(csFar,waFar);
let csLen=max(0.0,csFar-csNear);
let csD=input.worldPos.xz-csB.xz;
let csR=max(length(csD),0.01);
let csSide=(dot(csD,csG)-csR*csE)/csS;
let csEnd=csRange-csR;
let csEdge=min(csSide,csEnd);
let csRim=(1.0-smoothstep(.0,.85,abs(csEdge)))*smoothstep(.7,1.7,csR);
var csFloorLight=0.0;
var csLit=0.0;
if(csLen>0.0 || csRim>0.0){
  // Include the floor as a separate last lookup even if the camera
  // ray only grazes the wedge. All samples use the same shadow map.
  let csSteps=select(0,12,csLen>0.0);
  for(var j=0;j<=csSteps;j++){
    let csT=select(csNear+csLen*((f32(j)+.5)/12.0),waFar,j==csSteps);
    let csPoint=csO+csDir*csT;
    var csVisible=1.0;
    /* EYE_DEPTH */
    if(j==csSteps){
      csFloorLight=csVisible;
    }else{
      let csProjected=length(csPoint.xz)*csH/max(.06,-csPoint.y);
      let csFade=1.0-smoothstep(csRange-.45*csFeather,csReach,csProjected);
      csLit=csLit+csVisible*csFade;
    }
  }
}
if(csLit>0.0){
  let csMid=waEye+waDir*(.5*(csNear+csFar));
  let csWisp=.86+.14*sin(dot(csMid,vec3f(.9,1.7,1.1))-waTime*.55+sin(csMid.x*.7+csMid.z*1.3));
  // Seen from outside it is a green shaft that the cover standing inside it still shows through, faintly. An eye
  // inside it, or close to its side, sees through a thin dusk: a player standing in its sight must still see the way out.
  let csMost=mix(1.15,3.1,smoothstep(0.0,3.0,csNear));
  let csDepth=min(csLen*csLit/12.0,csMost)*.8*csWisp*material.caveSign.x*(1.0+.35*csAlarm);
  // The shaft is a pale green light in the air, lighter than the hall, brighter as it grows alarmed. What is behind it
  // dims a little, so the shaft reads as a body and not as a wash.
  let csKeep=exp2(-csDepth);
  let csGlow=vec3f(.2,.62,.3)*(.2+.1*csAlarm)*(1.0-csKeep);
  waShown=waShown*(.55+.45*csKeep)+csGlow;
  waVeil=waVeil*(.55+.45*csKeep);
}
let csFloor=smoothstep(0.3,0.7,waN.y)*(1.0-smoothstep(1.3,2.8,abs(input.worldPos.y-csB.y-dot(csSlope,csD))));
// Pale green as the hall is while it is calm, red as it grows alarmed: red stays the colour of danger.
let csRed=mix(vec3f(0.12,0.5,0.17),vec3f(1.1,0.07,0.03),csAlarm);
waShown=waShown+ckKeep*csFloorLight*csRed*csFloor*csRim*material.caveSign.x*(.32+.28*csAlarm)*(0.4+0.6*waThrough);
}
if(material.caveNext.w>0.0){
let cnD=material.caveNext.xyz-input.worldPos;
let cnR2=dot(cnD,cnD);
let cnL=cnD*inverseSqrt(max(cnR2,0.0001));
let cnCast=smoothstep(0.2,0.95,cnL.y);
// A bulb coming up hot: paler than the green the hall has turned.
let cnTint=mix(waTint*vec3f(0.5,0.95,0.42),vec3f(0.85,1.0,0.55),waHell);
waShown=waShown+ckKeep*cnTint*material.caveNext.w*(0.12+0.88*cnCast*max(dot(waN,cnL),0.0))*(1.0-smoothstep(40.0,150.0,cnR2))/(1.0+0.6*cnR2)*waThrough;
}
