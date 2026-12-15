// Pebbles scattered into the verge, with darker soil at the wet lip.
let margin=coast*rSpan*smoothstep(3.65,4.55,rau)*(1.0-smoothstep(5.0,6.65,bankU));
let wetSoil=vec3f(0.079,0.064,0.044)*terrainAlbedo*clamp(rGravelTex,vec3f(0.38),vec3f(2.2));
let stones=smoothstep(0.19,0.51,grain+chip*0.52);
surfaceAlbedo=mix(rCol,wetSoil*(0.86+stones*1.6+wash*0.45),margin*0.83);

// Keep the clustered ground colour underneath the last tufts all the way
// into the haze. The broad patches survive the grazing-angle footprint.
if(rpass==0 && rau>4.5 && rau<24.0){
  let cover=clamp(turfScatter,0.0,1.0)*smoothstep(4.6,6.8,bankU)*(1.0-smoothstep(13.0,24.0,rau));
  let vergePatch=vergeField(vec2f(ru*0.64+wash,rAlong*0.28)).x;
  let thatch=smoothstep(0.22,0.81,vergePatch+0.32*wash);
  let mass=mix(vec3f(0.62,0.73,0.61),vec3f(1.06,1.08,0.86),thatch);
  surfaceAlbedo*=mix(vec3f(1.0),mass,cover);
}
