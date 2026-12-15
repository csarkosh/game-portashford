// Keep the matched average at blade roots, but let the grass texture and
// its baked occlusion survive the transition to a planted surface.
let turfDetail=clamp(grassAlbedo*mix(1.0,rah0.g*2.0,0.58),vec3f(0.38),vec3f(1.85));
surfaceAlbedo=mix(surfaceAlbedo,earth*mix(vec3f(1.0),turfDetail,strength*0.76),swardW);
let turfCover=clamp(w0+input.vTerrainCover,0.0,1.0);
turfScatter=0.94*turfCover;
let turfNear=turfCover*(1.0-smoothstep(14.0,60.0,dist));
// Fade the finest ridges before they become subpixel at grazing angles.
let footprint=fwidth(P.xz);
let fineW=1.0-smoothstep(0.018,0.068,max(footprint.x,footprint.y));
if(turfNear>0.001){
  let tuft=vergeField(P.xz*1.16);
  let litter=vergeField(P.xz*4.7+vec2f(2.1,8.4));
  let hollow=0.65*tuft.x+0.35*litter.x;
  surfaceAlbedo*=mix(1.0,0.66+0.68*hollow,turfNear);
  // Rotate fine ridges off the larger clumps' axes. Transform the
  // gradient back to world space so the lit side follows the sun.
  let turn=mat2x2f(vec2f(0.8,0.6),vec2f(-0.6,0.8));
  var ridge=vec2f(0.0);
  if(fineW>0.0){
    let fibre=vergeField(turn*P.xz*13.6);
    ridge=transpose(turn)*fibre.yz*fineW;
  }
  let slope=(tuft.yz*0.22+litter.yz*0.26+ridge*0.29)*turfNear;
  // Dry thatch in hollows scatters more than upright tips.
  turfScatter+=turfNear*(0.05-0.10*hollow);
  N=normalize(N-vec3f(slope.x,0.0,slope.y));
}
