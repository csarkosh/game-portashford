// Use the cover map's sub-texel surface (or the animated sea). Centre the
// spray above that point with space below for the foreshortened ripple.
var positionUpdated=sp+(sRight*input.position.x+sUp*input.position.y)*sSize;
if(u.splashFocus.z>0.5){
  let angle=clamp(sView.y,0.055,1.0);
  let diameter=mix(0.125,0.202,splashSeed.w);
  // Keep the lower edge above the surface. A vertical billboard centred
  // on a hit buries half the ring. Lift only the upper edge for spray.
  let away=vec3f(sRight.z,0.0,-sRight.x);
  let rise=0.18*(1.0-angle);
  let footprint=sRight*input.position.x+away*input.position.y;
  let headroom=sUp*((input.position.y+0.5)*2.0*rise);
  positionUpdated=sp+vec3f(0.0,0.006,0.0)+(footprint+headroom)*diameter*sIn;
  // Turn the spray round the point of impact once per hit, never per frame.
  let azimuth=6.2831853*fract(sH.x*13.27+sH.y*7.64);
  out.impact=vec4f(angle,rise,cos(azimuth),sin(azimuth));
}
