// Bend the image after fog, ink and temporal filtering. Drive the ripples
// with the render clock. The world position affects strength, never their speed.
var vUV=input.vUV;
let inside=u.coastLens;
if(inside>0.0){
  let p=(vUV-0.5)*vec2f(u.texelSize.y/u.texelSize.x,1.0);
  let phase=u.time*vec2f(0.36,0.24);
  let roll=sin(p*vec2f(12.0,15.0)+p.yx*5.0-phase);
  let curl=sin(p.yx*vec2f(23.0,-19.0)+roll+phase.yx*0.67);
  let bend=mix(roll,curl,0.34);
  let strength=inside*(0.55+0.45*smoothstep(0.0,0.42,dot(p,p)));
  vUV=clamp(vUV+bend*u.texelSize*strength*1.15,0.5*u.texelSize,1.0-0.5*u.texelSize);
}
