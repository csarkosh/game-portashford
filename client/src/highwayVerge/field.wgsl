// Value plus analytic derivatives for the same mound. Integer hashing
// avoids streaks from a large world coordinate multiplied in float.
fn vergeHash(cell:vec2i)->f32{
  var h=bitcast<u32>(cell.x)*0x9e3779b1u+bitcast<u32>(cell.y)*0x85ebca77u;
  h=(h^(h>>16u))*0x7feb352du;
  h=(h^(h>>15u))*0x846ca68bu;
  return f32((h^(h>>16u))&65535u)/65535.0;
}
fn vergeField(p:vec2f)->vec3f{
  let i=vec2i(floor(p));
  let f=fract(p);
  let t=f*f*(3.0-2.0*f);
  let dt=6.0*f*(1.0-f);
  let a=vergeHash(i);
  let b=vergeHash(i+vec2i(1,0));
  let c=vergeHash(i+vec2i(0,1));
  let d=vergeHash(i+vec2i(1,1));
  let lo=mix(a,b,t.x);
  let hi=mix(c,d,t.x);
  return vec3f(mix(lo,hi,t.y),dt.x*mix(b-a,d-c,t.y),dt.y*(hi-lo));
}
