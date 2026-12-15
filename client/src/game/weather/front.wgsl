// Reuse the depth pass and its two seamless noise channels. No new images,
// render targets or geometry. The scene is still linear here, before ink.
// Hold the scattered light and opacity until after lamps and ink.
var coastAir=vec4f(0.0);
let bank=u.coast.x;
let opening=u.coast.y;
let shower=u.coast.z;
if(bank+opening+shower>0.001){
  let ndc=vUV*2.0-1.0;
  let sight=u.farForward+ndc.x*u.farRight+ndc.y*u.farUp;
  let ray=normalize(sight);
  let sun=coastSun;
  let day=smoothstep(-0.12,0.22,sun.y);
  let toward=max(dot(sun,ray),0.0);
  let silver=toward*toward*toward*toward;
  let drift=u.coastDrift;
  // A moving cloud deck and its shadow use the same plane and translation.
  // At the horizon the geometric projection dissolves into sea air.
  let sky=d>=FAR_SOFT_SKY;
  if(day>0.0 && ((sky && ray.y>0.025 && opening+shower>0.001) || (d<430.0 && opening>0.001))){
    let hit=u.farEye+sight*min(650.0,d);
    let plane=select(hit.xz+(230.0-hit.y)*sun.xz/max(0.14,sun.y),
                     u.farEye.xz+(230.0-u.farEye.y)*ray.xz/max(0.075,ray.y),sky);
    let field=(plane-drift)*0.00095;
    // One lookup over geometry. Both octaves of detail are sky only.
    let deck=textureSampleLevel(atmCloudMap,atmCloudMapSampler,field,0.0).rg;
    if(sky){
      let veil=smoothstep(0.025,0.19,ray.y)*day;
      let curl=textureSampleLevel(atmCloudMap,atmCloudMapSampler,
                      field*3.7+drift*0.00021,0.0).rg;
      let detail=textureSampleLevel(atmCloudMap,atmCloudMapSampler,
                      field*10.7+curl.g*0.12,0.0).rg;
      let fine=(detail.x-0.5)*0.15+(detail.y-0.5)*0.11;
      let mass=deck.r*0.65+deck.g*0.07+curl.g*0.28+fine*veil;
      // The second noise channel varies the depth of the cloud underside.
      let litSide=deck.g*0.57+curl.r*0.43;
      let thick=smoothstep(0.30,0.67,mass);
      let shade=smoothstep(0.32,0.89,0.55*mass+0.45*litSide+fine);
      let lum=dot(col,vec3f(0.2126,0.7152,0.0722));
      let lip=vec3f(1.5,1.43,1.28)+silver*vec3f(0.72,0.58,0.38);
      let colour=mix(lip,vec3f(0.30,0.37,0.48),shade);
      col=mix(col,lum*colour,veil*thick*opening*0.94);
      col*=1.0-veil*shower*(0.06+0.44*shade);
    }else{
      let cover=smoothstep(0.21,0.79,deck.r*0.9+deck.g*0.1);
      let fade=smoothstep(0.025,0.23,sun.y)*(1.0-smoothstep(140.0,430.0,d));
      let warmth=vec3f(1.19,1.095,1.008);
      let tint=mix(warmth,vec3f(0.73,0.81,0.93),cover);
      col*=mix(vec3f(1.0),tint,opening*fade);
    }
  }
  // Axial depth to metres along the ray. The broad veil continues past the
  // ground map, above the banks and across the silhouette into the sky.
  let reach=min(165.0,d*length(sight));
  let broken=opening*day;
  if(bank+shower+broken>0.001){
    let ceiling=1.0-smoothstep(0.0,0.56,ray.y);
    let glint=silver*(0.25+0.75*broken);
    let skyLight=mix(vec3f(0.55,0.63,0.71),vec3f(1.04,0.92,0.74),glint);
    let ambient=skyLight*mix(0.014,0.83,day);
    var optical=max(0.0,reach-1.0)*ceiling*(0.007*bank+0.0024*shower+0.0013*broken);
    var lightSum=optical;
    // Intersect wind-carried world planes. Walking along a ray only changes
    // the distances to the planes, never their world positions or phase.
    // Blend the two projections near diagonals so turning has no seam.
    let offset=drift*0.26;
    let origin=u.farEye.xz-offset;
    let across=smoothstep(-0.12,0.12,abs(ray.x)-abs(ray.z));
    let side=1.0-smoothstep(0.43,0.77,abs(ray.y));
    let limit=min(45.0,reach);
    let pitch=9.0;
    var covered=0.0;
    for(var axis=0;axis<2;axis++){
      let weight=side*select(across,1.0-across,axis==1);
      if(weight<=0.0){continue;}
      let v=ray.xz[axis];
      let stride=pitch/max(abs(v),0.0001);
      let first=(1.0-fract(origin[axis]*sign(v)/pitch))*stride;
      for(var i=0;i<5;i++){
        let travel=first+f32(i)*stride;
        if(travel>=limit){break;}
        // Planes enter and leave with zero weight and zero slope. A surface
        // clips the column without moving any sample in front of it.
        let window=smoothstep(0.0,stride,min(travel,limit-travel));
        let pos=u.farEye+ray*travel;
        var density=0.0;
        var rim=0.9;
        if(bank>0.001){
          let sampleBank=marineBank(pos,offset);
          density=bank*sampleBank.x;
          rim=sampleBank.y;
        }
        if(shower>0.001){
          let field=(pos.xz-offset+pos.y*vec2f(1.30,-0.64))*0.014;
          let roll=textureSampleLevel(atmCloudMap,atmCloudMapSampler,field,0.0).g;
          density+=shower*0.002*roll*ceiling;
        }
        // The gaps that light the ground also light suspended moisture.
        if(broken>0.001){
          let q=pos.xz+(230.0-pos.y)*sun.xz/max(0.14,sun.y);
          let deck=textureSampleLevel(atmCloudMap,atmCloudMapSampler,(q-drift)*0.00095,0.0).r;
          let gap=1.0-smoothstep(0.30,0.61,deck);
          density+=broken*0.0018*ceiling*gap;
          rim+=0.70*broken*gap;
        }
        let interval=stride*window*weight;
        covered+=interval;
        let mass=density*interval;
        optical+=mass;
        lightSum+=mass*rim;
      }
    }
    if(bank>0.001){
      // The feathered planes omit up to a whole interval near the eye.
      // Integrate the missing metres continuously, even on rays that end
      // before the first plane. Never subtract fog as a layer passes us.
      let span=clamp(limit-covered,0.0,pitch);
      let closeBank=marineBank(u.farEye+ray*(0.57*span),offset);
      let local=mix(u.coastEye,closeBank.x,0.64);
      let inside=bank*smoothstep(0.004,0.042,u.coastEye);
      let mist=bank*span*local+0.048*inside;
      optical+=mist;
      lightSum+=mist*closeBank.y;
    }
    let scatter=ambient*(lightSum/max(optical,0.0001));
    coastAir=vec4f(scatter,1.0-exp(-optical));
  }
}
