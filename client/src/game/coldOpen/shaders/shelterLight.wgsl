// A warm porch lantern. The cone meets the road at the refuge radius.
let shEye=scene.vEyePosition.xyz-input.vShelter.xyz;
let shP=input.worldPos-input.vShelter.xyz;
let shH=input.vShelter.w;
let shTime=material.shelterState.x;
var shAlpha=material.shelterState.y;
var shColour=vec3<f32>(0.0);
if(shH>0.0){
  let delta=shP-shEye;
  let len=max(length(delta),0.001);
  let ray=delta/len;
  let raw=textureLoad(shelterDepth,vec2<i32>(input.clipPos.xy),0).r;
  let wall=__PROJ__[3].z/(raw-__PROJ__[2].z)*input.clipPos.w*len;
  // Intersect the near faces of the box and clip the exit to solid depth.
  let limits=vec3<f32>(8.0,shH*0.74,8.0);
  let offset=shEye+vec3<f32>(0.0,shH*0.56,0.0);
  let entry=(-limits-sign(ray)*offset)/max(abs(ray),vec3<f32>(0.00001));
  let start=max(0.0,max(entry.x,max(entry.y,entry.z)));
  let end=min(wall,len);
  let stride=max(0.0,end-start)/10.0;
  var density=0.0;
  for(var j=0;j<10;j++){
    let p=shEye+ray*(start+(f32(j)+0.5)*stride);
    let down=(-p.y-1.6)/(shH-1.6);
    let width=mix(0.82,__RADIUS__,max(0.0,down));
    let uv=p.xz/width;
    let r=length(uv);
    let soft=(1.0-smoothstep(0.55,1.08,r))*smoothstep(-0.05,0.12,down);
    let shaft=0.62+0.38*smoothstep(0.0,0.14,min(abs(uv.x),abs(uv.y)));
    let dust=0.9+0.1*sin(dot(p,vec3<f32>(3.7,1.8,2.1))+shTime*0.54);
    let ribbon=sin(uv.x*14.0+uv.y*8.0+shTime*1.6+sin(uv.y*7.0-shTime));
    let glimmer=material.shelterState.z*smoothstep(0.32,1.0,ribbon);
    density+=soft*shaft*dust*(1.0+glimmer*.72)/(0.42+max(0.0,down));
  }
  let toGlass=vec3<f32>(0.0,-1.48,0.0)-shEye;
  let nearest=clamp(dot(toGlass,ray),0.0,max(0.0,end));
  let halo=length(toGlass-nearest*ray);
  let glow=exp(-0.55*halo*halo)*smoothstep(0.0,0.2,end-start);
  let shelter=1.0-smoothstep(0.0,__RADIUS__,length(shEye.xz));
  shColour=mix(vec3<f32>(0.81,0.46,0.0015),vec3<f32>(1.0,0.53,0.002),glow);
  shAlpha*=1.0-exp(-density*stride*0.075*(1.0+0.36*shelter)-0.29*glow);
}else{
  // Honey-coloured glass, dark mullions, copper eaves and a lit diffuser.
  let local=vec2<f32>(shP.x-shP.z,shP.x+shP.z)*0.70710678;
  let side=abs(local.x)>0.879;
  let pane=select(abs(local.x)/0.88,abs(local.y)/0.76,side);
  let tall=abs(shP.y+1.49);
  let glass=smoothstep(0.04,0.085,pane)*(1.0-smoothstep(0.81,0.89,pane))*
    smoothstep(0.016,0.052,abs(shP.y+1.34))*(1.0-smoothstep(0.43,0.49,tall));
  let under=1.0-smoothstep(0.68,0.8,max(abs(local.x),abs(local.y)*1.18));
  let attic=1.0-smoothstep(0.112,0.147,length(vec2<f32>(local.x,shP.y+0.68)));
  let lit=select(max(glass,attic),under,shP.y< -2.15);
  let frame=vec3<f32>(0.048,0.021,0.008)*(0.4+0.6*smoothstep(-0.7,0.7,-shP.y));
  shColour=mix(frame,vec3<f32>(1.5,0.68,0.009)*(1.2-0.65*tall),lit);
}
alpha=shAlpha;
