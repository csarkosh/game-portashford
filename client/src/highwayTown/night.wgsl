struct View {
  eye:vec4f, ahead:vec4f, right:vec4f, up:vec4f, sun:vec4f, weather:vec4f,
}
@group(0) @binding(0) var<uniform> view:View;
@group(0) @binding(1) var depth:texture_depth_2d;
struct Fixture {
  @location(0) source:vec4f,
  @location(1) axis:vec4f,
  @location(2) shape:vec4f,
}
struct V {
  @builtin(position) p:vec4f,
  @location(0) @interpolate(flat) source:vec4f,
  @location(1) @interpolate(flat) axis:vec4f,
  @location(2) @interpolate(flat) shape:vec4f,
}
// Project the eight corners of the spreading beam. A volume crossing the
// near plane takes the whole viewport, then the pixel clips it exactly.
@vertex fn project(f:Fixture,@builtin(vertex_index) id:u32)->V{
  let q=f.source.xyz-view.eye.xyz;
  let z=dot(q,view.ahead.xyz);
  let side=select(vec3f(0,0,1),vec3f(1,0,0),f.axis.y<-.5);
  let vertical=cross(f.axis.xyz,side);
  var lo=vec2f(1.); var hi=vec2f(-1.);
  if(z> -f.source.w-1. && z<94. && dot(q,f.axis.xyz)<0.){
    for(var i=0u;i<8u;i++){
      let along=f32(i>>2u)*f.source.w;
      let w=(f.shape.xy+along*f.axis.w)*(vec2f(f32(i&1u),f32((i>>1u)&1u))*2.-1.);
      let v=q+along*f.axis.xyz+side*w.x+vertical*w.y;
      let distance=dot(v,view.ahead.xyz);
      if(distance<=.09){lo=vec2f(-1.);hi=vec2f(1.);break;}
      let clip=1.57*vec2f(dot(v,view.right.xyz)/view.eye.w,dot(v,view.up.xyz))/distance;
      lo=min(lo,clip);hi=max(hi,clip);
    }
  }
  let x=select(lo.x,hi.x,id==1u || id==4u || id==5u);
  let y=select(lo.y,hi.y,id==2u || id==3u || id==5u);
  let position=select(vec2f(x,y),vec2f(-2.),any(lo>=hi));
  return V(vec4f(position,0.,1.),f.source,f.axis,f.shape);
}
// Intersect the eye ray with each expanding pair of planes in emitter space.
fn trim(span:vec2f,remaining:f32,rate:f32)->vec2f{
  if(abs(rate)<.000001){return select(span,vec2f(1.,0.),remaining<0.);}
  let t=remaining/rate;
  return select(vec2f(max(t,span.x),span.y),vec2f(span.x,min(span.y,t)),rate>0.);
}
@fragment fn scatter(v:V)->@location(0) vec4f{
  let uv=(v.p.xy/view.weather.zw*2.-1.)/1.57;
  let ray=view.ahead.xyz+uv.x*view.eye.w*view.right.xyz-uv.y*view.up.xyz;
  let near=.09/max(.00001,1.00008-textureLoad(depth,vec2i(v.p.xy),0));
  let side=select(vec3f(0,0,1),vec3f(1,0,0),v.axis.y<-.5);
  let frame=transpose(mat3x3f(side,cross(v.axis.xyz,side),v.axis.xyz));
  let origin=frame*(view.eye.xyz-v.source.xyz);
  let d=frame*ray;
  var r=trim(vec2f(0.,near),origin.z,-d.z);
  r=trim(r,v.source.w-origin.z,d.z);
  for(var k=0;k<2;k++){
    let size=v.shape[k]+v.axis.w*origin.z;
    r=trim(r,size-origin[k],d[k]-v.axis.w*d.z);
    r=trim(r,size+origin[k],-d[k]-v.axis.w*d.z);
  }
  if(r.y<=r.x){discard;}
  let step=(r.y-r.x)*.125;
  var light=0.;
  for(var j=0;j<8;j++){
    let q=origin+d*(r.x+(f32(j)+.5)*step);
    let dimensions=v.shape.xy+v.axis.w*q.z;
    let edge=abs(q.xy)/dimensions;
    let taper=1.-smoothstep(.63,1.,max(edge.x,edge.y));
    let fade=1.-q.z/v.source.w;
    light+=taper*fade*fade*sqrt(v.shape.x*v.shape.y/(dimensions.x*dimensions.y));
  }
  let amount=light*step*length(ray)*v.shape.z*(1.-view.weather.x)*(1.-smoothstep(57.,92.,r.x));
  return vec4f(vec3f(1.,v.shape.w,.46)*amount,0.);
}
