// Low resolves the line directly into display space. Join sky and distant
// silhouettes with one depth veil, using the same daylight as the banks.
let ink=mix(c.rgb,c.rgb*u.finishLine.xyz,${lineMeasure}*u.finishLine.w);
if(u.coastBank<=0.001){return vec4f(ink,c.a);}
let ndc=input.vUV*2.0-1.0;
let elevation=u.coastHorizon.x+dot(ndc,u.coastHorizon.yz);
let day=smoothstep(-0.12,0.22,u.coastHorizon.w);
let mist=sqrt(vec3f(0.55,0.63,0.71)*mix(0.014,0.91,day));
let reach=min(165.0,1.0/lineInverse(at));
let ceiling=1.0-smoothstep(0.0,0.56,elevation);
let inside=u.coastBank*smoothstep(0.004,0.042,u.coastLens.x);
let nearAir=u.coastBank*min(6.0,reach)*u.coastLens.x+0.048*inside;
let optical=u.coastBank*ceiling*max(0.0,reach-4.0)*0.022+nearAir;
// Low has no filtered scene sampler. Blend two adjacent texels to
// approximate a fraction of a pixel of refraction without another pass.
var softened=ink;
if(inside>0.0){
  let bend=sin(ndc*vec2f(7.2,6.4)+ndc.yx*3.5-u.coastLens.yz);
  let stepTo=vec2i(sign(bend));
  let edge=vec2i(textureDimensions(sceneColour))-1;
  let horizontal=textureLoad(sceneColour,clamp(at+vec2i(stepTo.x,0),vec2i(0),edge),0).rgb;
  let vertical=textureLoad(sceneColour,clamp(at+vec2i(0,stepTo.y),vec2i(0),edge),0).rgb;
  softened+=0.36*inside*((horizontal-ink)*abs(bend.x)+(vertical-ink)*abs(bend.y));
}
return vec4f(mix(mist,softened,exp(-optical)),c.a);
