// Eight corners of a cell in two groups of four. Interpolation keeps
// the distortion local to the creature without a per-frame noise map.
fn brineHash(n:vec4f)->vec4f{
  let a=fract(n*.1031);
  let b=a*(a+33.33);
  return fract(b*(b+b));
}
fn brineMist(p:vec3f)->f32{
  let r=fract(p);
  let f=r*r*(3.0-2.0*r);
  let n=dot(floor(p),vec3f(1.0,71.0,157.0))+vec4f(0.0,1.0,71.0,72.0);
  let slab=mix(brineHash(n),brineHash(n+157.0),f.z);
  let rows=mix(slab.xz,slab.yw,f.x);
  return mix(rows.x,rows.y,f.y);
}

fn brinePlume(p:vec2f,h:f32,centres:vec4f,r:f32,curl:f32)->f32{
  let a=p-centres.xy;
  let b=p-centres.zw;
  let dist=min(dot(a,a),dot(b,b))+.32*h*h;
  let width=max(.17,r+curl);
  return 1.0-smoothstep(.03,1.0,dist/(width*width));
}
