// The near field and the more widely spaced planes sample one moving volume.
// x is extinction per metre, y is the light caught by suspended droplets.
fn marineBank(pos:vec3f,offset:vec2f)->vec2f{
  let at=pos.xz-offset;
  let field=(at+pos.y*vec2f(1.30,-0.64))*0.014;
  let roll=textureSampleLevel(atmCloudMap,atmCloudMapSampler,field,0.0).rg;
  let eddy=(at-pos.y*vec2f(0.76,1.4))*0.039;
  let wisps=textureSampleLevel(atmCloudMap,atmCloudMapSampler,eddy+roll*0.21,0.0).g;
  let height=max(pos.y-atmCloudGround(pos.xz).x,0.0);
  let folds=smoothstep(0.31,0.71,0.67*roll.x+0.33*wisps);
  let top=0.62+5.6*folds+1.75*wisps;
  let low=1.0-smoothstep(top*0.31,top+0.8,height);
  return vec2f(low*(0.003+0.066*folds*folds),0.53+0.68*wisps+0.38*(1.0-low));
}
