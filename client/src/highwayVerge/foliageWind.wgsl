if(fEdge>0.0){
// One prevailing horizontal direction. Vary heading smoothly by at most
// three degrees across a stand. Stiffness and gust lag vary by plant.
let prevailing=material.windDir;
let crosswind=vec2f(-prevailing.y,prevailing.x);
let localYaw=0.052*sin(dot(o,vec2f(0.083,0.059))+0.20943951*material.windTime);
let flow=normalize(prevailing+crosswind*localYaw+vec2f(1e-7,0.0));
if(${treeMotion}){
  // First bending mode of a rooted cantilever. The entire cross-section
  // shares one load. Only the fine, outlying sprays have rapid flutter.
  let height=max(0.1,material.foliageHeight*fScale);
  let mature=smoothstep(3.0,29.0,height);
  let pressure=clamp(material.windLean/0.35,0.0,1.0);
  let delay=mix(0.14,0.92,mature);
  let gust=foliageGust(o,material.windTime-delay);
  let loadFactor=max(0.0,pressure+material.windGust*gust*1.4);
  let lean=mix(0.067,0.016,mature)*loadFactor*loadFactor*fEdge;
  let deflection=lean*height*0.5*fH2*(3.0-fH);
  let slope=lean*1.5*fH*(2.0-fH);
  let radial=w.xz-o;
  let drop=slope*dot(radial,flow)+height*fH*slope*slope*0.24;
  let outer=smoothstep(0.035,0.15,length(radial)/height);
  let flutter=sin(1.8*w.x+1.4*w.z+${flutterOmega}*material.windTime*0.5);
  let tip=outer*fH2*fEdge*material.windFlutter*min(height,12.0)*0.055;
  let shift=flow*max(0.0,deflection+tip*flutter);
  w+=vec3f(shift.x,-drop+tip*flutter*0.44,shift.y);
}else{
  let gust=foliageGust(o,material.windTime-0.11);
  let flutter=sin(dot(w.xz,flow)*2.6-${flutterOmega}*material.windTime);
  let force=max(0.0,material.windLean+0.68*material.windGust*gust+0.42*material.windFlutter*flutter);
  let compliance=material.foliageAmp*(1.0+${tilt}*material.foliageFlags.x);
  let lean=force*compliance*fH*fEdge;
  let rise=max(0.0,position.y*fScale);
  let offset=flow*(rise*lean);
  w+=vec3f(offset.x,-0.5*rise*lean*lean,offset.y);
}
}
