// The atmosphere supplies a horizontal bearing for the horizon glow.
// Recover the solar elevation before projecting shafts and cloud shadows.
let coastXZ=u.atmSunDir.xz*sqrt(max(0.0,1.0-u.coast.w*u.coast.w));
let coastSun=vec3f(coastXZ.x,u.coast.w,coastXZ.y);
// Under the canopy, layer the trunks against light scattered by the mist.
// Work in linear light before ink, using the existing depth and sun. A
// gap towards the sun gets pearly light, a nearby stem occludes it.
if(u.grove>0.001 && d<FAR_SOFT_SKY){
  let ndc=vUV*2.0-1.0;
  let viewRay=u.farForward+ndc.x*u.farRight+ndc.y*u.farUp;
  let ray=normalize(viewRay);
  let forward=max(0.0,dot(ray,coastSun));
  let gap=forward*forward*forward*forward;
  let veil=smoothstep(5.0,76.0,d);
  let middle=veil*(1.0-smoothstep(82.0,225.0,d));
  let lum=dot(col,vec3f(0.2126,0.7152,0.0722));
  let light=smoothstep(0.012,0.21,lum);
  let shade=mix(vec3f(0.76,0.86,0.90),vec3f(1.14,1.07,0.94),light);
  let air=mix(vec3f(0.37,0.55,0.68),vec3f(1.0,0.87,0.62),gap);
  let layer=col*mix(shade,vec3f(1.0),veil)+air*middle*(0.052+0.12*gap);
  let daylight=smoothstep(0.01,0.37,coastSun.y)*u.coast.y;
  var direct=vec3f(0.0);
  if(daylight>0.0){
    // Project canopy openings along the sun onto visible surfaces. Work
    // in world metres, so the pools stay put as the walker turns.
    let hit=u.farEye+viewRay*d;
    let sunSlope=coastSun.xz/max(coastSun.y,0.24);
    let q=hit.xz-hit.y*sunSlope;
    let breaks=sin(dot(q,vec2f(0.47,0.23))+sin(q.y*0.82))
              +0.73*sin(dot(q,vec2f(-0.36,0.65)))+0.37*sin(dot(q,vec2f(1.42,1.07)));
    let pool=smoothstep(0.32,1.65,breaks)*(1.0-smoothstep(32.0,75.0,d));
    let fleck=layer*vec3f(0.92,0.69,0.37)*(pool-0.15)*daylight;
    // Lower air catches side light between successive rows of trunks.
    // Stop at the first opaque surface, including foreground branches.
    // Two broad intervals along the ray. Use the same projected gaps as
    // the ground, cutting each interval off where the geometry intervenes.
    var scatter=0.0;
    for(var i=0;i<2;i++){
      let travel=8.0+f32(i)*12.0;
      let samplePos=u.farEye+ray*travel;
      let plane=samplePos.xz-samplePos.y*sunSlope;
      let opening=sin(dot(plane,vec2f(0.47,0.23))+sin(plane.y*0.82))
                 +0.73*sin(dot(plane,vec2f(-0.36,0.65)));
      scatter+=smoothstep(0.57,1.71,opening)*smoothstep(travel-5.0,travel+5.0,d*length(viewRay));
    }
    let sunAir=vec3f(1.0,0.86,0.61)*scatter*(0.016+0.046*gap)*daylight;
    direct=fleck+sunAir;
  }
  let mid=u.farEye+viewRay*min(d*0.58,32.0);
  var low=1.0-smoothstep(0.01,0.26,abs(ray.y));
  if(u.atmCloudGroundRect.z>0.0){
    low=1.0-smoothstep(0.8,6.2,mid.y-atmCloudGround(mid.xz).x);
  }
  let fog=smoothstep(3.0,38.0,d)*(1.0-smoothstep(56.0,145.0,d));
  let thin=0.67+0.33*sin(dot(mid.xz,vec2f(0.27,-0.16)));
  let mist=air*(0.062+0.10*gap)*fog*thin*low*(1.0-u.coast.x);
  col=mix(col,layer+direct+mist,u.grove);
}
