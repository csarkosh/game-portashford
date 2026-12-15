// Contact measured across the plant, rather than at the clump centre.
// Keep the root anchored and let the outer fronds yield most.
let plantHeight=max(0.01,material.foliageHeight*fScale);
let rise=max(0.0,position.y*fScale);
let soft=clamp(material.foliageAmp,0.0,1.0);
let reach=${bendRadius}*mix(1.16,0.86,soft);
let sampleAt=mix(o,out.worldPos.xz,select(0.76,1.0,${bladeContact}));
var strongest=0.0;
var away=vec2f(0.0);
for(var i:i32=0;i<${players};i++){
  let person=bitcast<vec4f>(material.windPlayers[i]);
  let d=sampleAt-person.xz;
  if(dot(d,d)>7.84){continue;}
  let above=out.worldPos.y-person.y;
  let vertical=smoothstep(-0.18,0.06,above)*(1.0-smoothstep(1.45,1.96,above));
  let code=u32(person.w);
  let path=select(vec2f(0.0),(vec2f(f32(code&2047u),f32(code>>11u))-1024.0)*0.001,code>0u);
  // Sweep along travel, never ahead of a stationary player or sideways
  // with the camera. Low plants leave the view first, so start them sooner.
  let travel=length(path);
  let forward=path/max(travel,0.001);
  let along=dot(d,forward);
  let moving=smoothstep(0.025,0.37,travel);
  let lead=moving*mix(2.04,1.04,smoothstep(0.35,1.45,plantHeight));
  let nearest=clamp(along,-travel,lead);
  let side=d-forward*nearest;
  let range=length(side);
  let trail=clamp(-nearest/max(travel,0.001),0.0,1.0);
  let anticipation=smoothstep(0.48*lead,max(0.01,lead),max(0.0,nearest));
  let weight=(1.0-smoothstep(0.045,reach,range))*vertical*
             (1.0-trail*trail*0.85)*(1.0-0.57*anticipation);
  if(weight>strongest){
    strongest=weight;
    away=(side+forward*(0.14*travel+0.08*anticipation))/max(0.16,range);
  }
}
if(strongest>0.0){
  // A grass clump contains blades much shorter than its tallest seed head.
  let lever=clamp(rise/min(plantHeight,select(0.74,0.28,${bladeContact})),0.0,1.0);
  let flex=lever*(1.5-0.5*lever);
  let angle=strongest*flex*mix(0.12,1.38,soft);
  let lengthBent=min(rise,0.88);
  let axis=away/max(1.0,length(away));
  let sideStep=axis*min(2.0*${bend},lengthBent*sin(angle));
  let down=lengthBent*(1.0-cos(angle));
  w+=vec3f(sideStep.x,-down,sideStep.y);
}
