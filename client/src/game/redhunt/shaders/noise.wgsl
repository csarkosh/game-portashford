// The live game's smoke noise (`wood/shroud.ts`, `smokeNoise`): the ink on the shadows' skin and the smoke about them are eaten by the one field.
fn lattice(p:vec2<f32>)->f32{
  var a=fract(p.xyx*vec3<f32>(0.1231,0.11369,0.1473));
  a+=dot(a,a.yzx+19.19);
  return fract((a.x+a.y)*a.z);
}
fn haze(p:vec2<f32>)->f32{
  let i=floor(p);
  var w=fract(p);
  w=w*w*(3.0-2.0*w);
  return mix(mix(lattice(i),lattice(i+vec2<f32>(1.0,0.0)),w.x),mix(lattice(i+vec2<f32>(0.0,1.0)),lattice(i+vec2<f32>(1.0,1.0)),w.x),w.y);
}
fn wisps(q:vec2<f32>)->f32{
  let warp=haze(q*0.76);
  let p=q+vec2<f32>(warp,-warp)*1.53;
  return 0.58*haze(p)+0.29*haze(2.1*p)+0.13*haze(5.8*p);
}
