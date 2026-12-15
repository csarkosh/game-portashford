struct View {
  eye: vec4f, ahead: vec4f, right: vec4f, up: vec4f,
  sun: vec4f, weather: vec4f,
}
@group(0) @binding(0) var<uniform> view: View;
@group(0) @binding(1) var layers: texture_2d_array<f32>;
@group(0) @binding(2) var grain: sampler;
@group(0) @binding(3) var shade: texture_depth_2d;
@group(0) @binding(4) var compareLight: sampler_comparison;
@group(0) @binding(5) var detail: texture_2d_array<f32>;
@group(0) @binding(6) var footing: texture_2d<f32>;
@group(0) @binding(7) var reflected: texture_2d<f32>;
const lens=1.57;
fn lightSpace(p: vec3f) -> vec4f {
  let s=view.sun.xyz;
  let r=normalize(cross(vec3f(0,1,0),s));
  let u=cross(s,r);
  return vec4f(dot(p,r)/154.,dot(p,u)/145.,0.5-dot(p,s)/460.,1);
}
@vertex fn shadow(@location(0) p:vec3f)->@builtin(position) vec4f { return lightSpace(p); }
struct V {
  @builtin(position) clip:vec4f, @location(0) p:vec3f, @location(1) n:vec3f,
  @location(2) uv:vec2f, @location(3) s:vec4f, @location(4) tint:vec3f,
}
@vertex fn town(@location(0) p:vec3f,@location(1) n:vec3f,@location(2) uv:vec2f,@location(3) s:vec4f,@location(4) tint:vec3f)->V {
  let d=p-view.eye.xyz;
  let z=dot(view.ahead.xyz,d);
  let clip=vec4f(lens*dot(view.right.xyz,d)/view.eye.w,lens*dot(view.up.xyz,d),z*1.00008-0.09,z);
  return V(clip,p,n,uv,s,tint);
}
fn hash(p:vec2f)->f32 {
  let k=fract(vec3f(p.xyx)*vec3f(0.1031,0.103,0.0973));
  let v=k+dot(k,k.yzx+33.33);
  return fract((v.x+v.y)*v.z);
}
fn noise(p:vec2f)->f32 {
  let i=floor(p); let f=fract(p); let a=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2f(1,0)),a.x),mix(hash(i+vec2f(0,1)),hash(i+1.),a.x),a.y);
}
fn horizon()->vec3f {
  return mix(vec3f(.016,.029,.055),mix(vec3f(.63,.384,.255),vec3f(.69,.779,.804),view.weather.x),view.weather.y);
}
fn display(c:vec3f,p:vec2f)->vec4f {
  let radial=length(p/view.weather.zw-.5);
  let balanced=c*vec3f(1.015,1.02,1.0)*(1.-.49*radial*radial);
  let col=max(balanced-.006*view.weather.y,vec3f(.0009,.0014,.002));
  return vec4f(pow(col*1.48/(.87+col),vec3f(.46))+(hash(p)-.5)*.014,1);
}
@vertex fn sky(@builtin(vertex_index) id:u32)->@builtin(position) vec4f {
  return vec4f(f32((id<<1u)&2u)*2.-1.,f32(id&2u)*2.-1.,1,1);
}
@fragment fn clouds(@builtin(position) p:vec4f)->@location(0) vec4f {
  let screen=(p.xy/view.weather.zw*2.-1.)/lens;
  let ray=normalize(view.ahead.xyz+view.right.xyz*screen.x*view.eye.w-view.up.xyz*screen.y);
  let uv=ray.xz/max(.09,ray.y+.1);
  let field=noise(uv*.82)*.52+noise(uv*2.8)*.31+noise(uv*8.1)*.12+noise(uv*21.)*.05;
  let skyColour=mix(vec3f(.005,.012,.033),vec3f(.168,.275,.36),view.weather.y);
  let grey=mix(skyColour,horizon(),field*.96);
  let gap=pow(max(0.,dot(ray,normalize(vec3f(-1.,.06,.35)))),9.);
  let evening=(1.-view.weather.x)*view.weather.y;
  let silver=vec3f(1.32,.64,.32)*gap*evening*smoothstep(.23,.8,field);
  return display(mix(horizon(),grey,smoothstep(-.03,.43,ray.y))+silver,p.xy);
}
fn haze(c:vec3f,p:vec3f)->vec3f {
  let dist=distance(view.eye.xyz,p);
  let attenuation=(.00142+.00089*(1.-smoothstep(0.,26.,p.y)))*smoothstep(0.,85.,dist)+.00029;
  return mix(c,horizon(),1.-exp(-max(0.,dist-4.)*attenuation));
}
fn shadowAt(p:vec3f,n:vec3f)->f32 {
  let proj=lightSpace(p+n*.068);
  let t=proj.xy*vec2f(.5,-.5)+.5;
  let z=proj.z-.00033;
  let shift=vec2f(.00049,.00026);
  let visibility=.25*(textureSampleCompareLevel(shade,compareLight,t+shift,z)+
    textureSampleCompareLevel(shade,compareLight,t-shift,z)+
    textureSampleCompareLevel(shade,compareLight,t+vec2f(shift.y,-shift.x),z)+
    textureSampleCompareLevel(shade,compareLight,t+vec2f(-shift.y,shift.x),z));
  return select(visibility,1.,any(abs(proj.xy)>vec2f(.997)));
}
fn tile(uv:vec2f,index:i32)->vec3f {
  return textureSample(layers,grain,uv,index).rgb;
}
@fragment fn surface(v:V)->@location(0) vec4f {
  let p=v.p; let normal=normalize(v.n);
  let toward=normalize(view.eye.xyz-p);
  let sun=view.sun.xyz;let day=view.weather.x;let light=view.weather.y;
  let tag=i32(round(v.s.w));let idx=i32(round(v.s.x));
  let uv=vec2f(v.uv.x,-v.uv.y);
  let tex=select(tile(uv,max(idx,0)),vec3f(1.),idx<0);
  let data=textureSample(detail,grain,uv,max(0,idx));
  let lettering=textureSample(layers,grain,v.uv,clamp(i32(round(v.s.z)),0,46)).r;
  let fine=noise((p.xz+p.yy)*5.6);
  let grainMask=noise((p.xz+p.yy)*1.8);
  let broad=noise(p.xz*.17);
  let wear=smoothstep(.40,.67,grainMask+v.s.y-.65);
  var base=mix(tex*v.tint,select(vec3f(.065,.094,.046),vec3f(.24,.145,.083),v.s.z>0.9),wear*.63);
  let footUV=(p.xz+vec2f(112,160))/vec2f(208,320);
  let groundMask=select(vec2f(0.),textureSampleLevel(footing,grain,footUV,0).rg,all(abs(footUV-.5)<vec2f(.498)));
  let contact=groundMask.r;
  let soil=tile(p.xz*.215,24);
  let gravel=tile(p.xz*.54,18);
  let greens=tile(p.xz*.24,23);
  let sand=tile(p.xz*.31,25);
  let pebble=tile(p.xz*.49,47);
  let duneNormal=pow(tile(p.xz*.31,48),vec3f(.4545))*2.-1.;
  let stone=tile(p.xz*.193,26);
  let asphalt=tile(p.xz*.14,17);
  let roadDist=abs(p.x)+(fine-.5)*.19+(grainMask-.5)*.64;
  let edge=smoothstep(4.36,5.44,roadDist);
  let dry=smoothstep(.12,1.65,p.y+.24*grainMask);
  let understory=smoothstep(32.,54.,p.x);
  let litter=mix(soil,tile(p.xz*.64,24),.36*understory)*mix(vec3f(.24,.43,.32),vec3f(.38,.4,.31),understory);
  let canopy=mix(vec3f(.79,.72,.82),vec3f(.96,1.,.99),understory);
  let wild=canopy*mix(litter,greens*vec3f(.42,.72,.49),smoothstep(.21,.72,broad*.63+grainMask*.37-.13*understory))*(1.+understory*.45*(fine-.5));
  let verge=mix(gravel*vec3f(.4,.46,.48),wild,smoothstep(.22,.74,grainMask*.42+broad*.58));
  let apron=mix(asphalt*.87,verge,edge);
  let yard=mix(apron, wild, smoothstep(13.,18.,abs(p.x)+grainMask*3.));
  let shoulder=mix(yard,mix(asphalt*.67,gravel*.31,.4),smoothstep(7.35,8.5,p.x+grainMask*.54)*(1.-smoothstep(23.,28.,p.x)));
  // Metre-scale relief is in the mesh. Below that, use a finer rotated
  // projection with derivatives computed before any material branching.
  let microUV=vec2f(dot(p.xz,vec2f(.84,.54)),dot(p.xz,vec2f(-.54,.84)))*1.16;
  let microDx=dpdx(microUV);
  let microDy=dpdy(microUV);
  var microWeight=0.;
  var pavement=1.-smoothstep(4.59,5.02,roadDist);
  let parking=smoothstep(7.56,8.95,p.x+fine*.4)*(1.-smoothstep(16.,20.,p.x+grainMask));
  var ao=select(1.,.58+.42*clamp(data.w*2.-1.,0.,1.),idx>=0);
  var n=normal;
  let tangent=normalize(select(vec3f(normal.z,0.,-normal.x),vec3f(1,0,0),abs(normal.y)>.92));
  let bump=tangent*(data.x-.5)+cross(normal,tangent)*(data.y-.5);
  if(idx>=0){n=normalize(normal+bump*.76);}
  if(tag<=-2 && tag>=-8){
    ao*=1.-contact*.96;
    if(tag== -2 || tag== -3){
      let land=mix(stone*.42,wild,smoothstep(.03,1.03,p.y));
      base=mix(shoulder,land,max(1.-smoothstep(-20.,-15.,p.x),smoothstep(24.,31.,p.x)));
      pavement=max(pavement,parking);
      microWeight=smoothstep(.44,1.14,p.y)*smoothstep(5.2,7.,abs(p.x))
        *(1.-smoothstep(7.6,9.,p.x)*(1.-smoothstep(24.,31.,p.x)));
    }
    if(tag== -3 && p.x< -20.){
      let wrack=1.-smoothstep(.05,.42,abs(p.y-.54-.28*broad-.074*grainMask));
      let ridges=sin(p.x*18.+8.*noise(p.xz*vec2f(.73,.36))+p.z*2.8)*smoothstep(.3,.94,broad);
      let grit=smoothstep(.45,.81,.44*fine+.34*grainMask+.22*broad);
      let pale=sand*vec3f(1.24,1.32,1.44)*(.95+.05*ridges);
      let sediment=mix(pale,pebble*.55,grit*(.32+.67*wrack));
      // The inland edge varies over tens of metres. Roots, hummocks and
      // eroded pockets break it up all the way down to the grain scale.
      let bank=noise(p.xz*vec2f(.052,.081));
      let drift=.46*bank+.29*broad+.17*grainMask+.08*fine-.5;
      let landward=smoothstep(-56.,-24.,p.x+drift*27.);
      let root=groundMask.g*smoothstep(30.,34.,-p.x);
      let dryBank=smoothstep(.56,1.45,p.y)*(1.-smoothstep(71.,86.,-p.x));
      let cover=clamp(landward+dryBank*(.18+drift*.85+root*.48),0.,1.);
      let grass=mix(wild*vec3f(1.32,1.,.81),wild,landward);
      let beach=sediment*(.74+.46*smoothstep(.17,1.1,p.y));
      let turf=mix(cover,1.,smoothstep(-32.,-21.,p.x));
      base=mix(beach,grass,turf);
      microWeight*=turf;
      let sandN=normalize(normal+vec3f(duneNormal.x,0.,duneNormal.y)*.51+vec3f(.08*ridges,0.,0.));
      n=normalize(mix(sandN,n,turf));
    }
    if(tag== -5){
      let d=v.tint.xy-abs(p.xz-v.s.yz);
      let fade=smoothstep(.02,1.54,min(d.x,d.y)+fine*.37+grainMask*.58-.43);
      pavement=max(fade,parking);
      base=mix(shoulder,mix(asphalt*.76,gravel*.34,.06+.34*broad),fade);
    }
    if(tag== -6){
      let track=abs(abs(p.x)-2.31);
      let wheel=1.-smoothstep(.12,.45,abs(track-.82)+.1*grainMask);
      base=mix(asphalt*(.91-.21*wheel+.2*grainMask),verge,edge);
    }
    if(tag== -7){
      let start=select(35.,31.,p.x>0.);
      if(abs(p.x)<start+.79*fine+.6*grainMask){discard;}
      let offset=abs(p.z-round(p.z/42.)*42.);
      let path=smoothstep(.47,1.33,offset+(fine-.5)*.38+(grainMask-.5)*.53);
      if(offset>1.02+.35*(fine-.5)+.42*(grainMask-.5)){discard;}
      let ground=select(mix(stone*.42,wild,smoothstep(.03,1.03,p.y)),sand*.8,v.s.z<0.);
      let fade=select(smoothstep(v.s.z-2.6,v.s.z,abs(p.x)),smoothstep(.1,1.,1.-p.y),v.s.z<0.);
      let grit=smoothstep(.33,.83,grainMask*.49+fine*.36+broad*.15);
      base=mix(mix(soil*.54,gravel*vec3f(.65,.48,.34),grit*.62),ground,max(path,fade));
      microWeight=1.-fade;
    }
    if(tag== -8){base=mix(base*.87,asphalt,smoothstep(.56,.75,fine*.76+grainMask*.24));}
    let near=microWeight*(1.-smoothstep(5.,19.,length(view.eye.xyz-p)));
    if(near>.001){
      let earth=tag== -7 || p.x>34.;
      let idxN=select(23,25,earth);
      let packed=textureSampleGrad(detail,grain,microUV,idxN+1,microDx,microDy).gb;
      let slope=textureSampleGrad(detail,grain,microUV,idxN,microDx,microDy).rg-.5;
      let grainColour=textureSampleGrad(layers,grain,microUV,select(23,24,earth),microDx,microDy).rgb;
      let relief=vec2f(.84*slope.x-.54*slope.y,.54*slope.x+.84*slope.y);
      n=normalize(n+vec3f(relief.x,0.,relief.y)*near*select(2.45,3.95,earth));
      let clod=clamp((packed.x-.5)*1.88+(packed.y-.5)*1.26,-.47,.39);
      let floorColour=grainColour*select(vec3f(.42,.64,.39),vec3f(.55,.54,.47),earth);
      base=mix(base,floorColour,near*(.32+.27*fine));
      let mottling=noise(p.xz*vec2f(3.5,2.8)+broad*1.42);
      let flecks=noise(p.xz*44.7);
      let colourShift=mix(vec3f(.88,.82,.74),vec3f(1.09,1.06,.98),mottling);
      let patchLight=mix(.76,1.15,smoothstep(.14,.78,mottling+.36*(fine-.5)));
      let grooves=clamp(dot(relief,vec2f(.69,.73))*2.4,-.39,.42);
      base*=mix(vec3f(1.),colourShift*patchLight*(1.+clod+.24*(flecks-.5)+grooves),near);
      if(tag== -7){
        let centre=abs(p.z-round(p.z/42.)*42.+.09*sin(p.x*.86));
        let track=1.-smoothstep(.02,.28,abs(centre-.39)+.08*(grainMask-.5));
        base*=1.-.24*track*near;
      }
    }
    base*=mix(.54,1.,dry)*(.76+.39*broad);
  } else if(tag!= -1){
    let bottom=1.-smoothstep(2.02,2.55+grainMask*.28,p.y);
    ao*=1.-(.43*contact+.12)*bottom;
    base=mix(base,base*vec3f(.5,.53,.38),bottom*(.3+.48*fine));
  }
  let lit=shadowAt(p,normal);
  let ambient=vec3f(.38,.48,.56)*(.71+.18*n.y)*(.047+.953*light);
  let direct=mix(vec3f(1.,.48,.23),vec3f(1.,.926,.807),day)*max(0.,dot(n,sun))*lit*light*1.31;
  let nearest=vec3f(5.5,9.1,round((p.z+175.)/32.)*32.-175.)-p;
  let cone=1.-smoothstep(.46,1.2,length(nearest.xz)/max(.01,nearest.y));
  let street=cone*max(dot(n,normalize(nearest)),0.)*(1.-day)*62./(4.+dot(nearest,nearest));
  var dockLight=0.;
  if(view.right.w<0. && abs(p.z)<9. && p.y<5.5){
    let offset=round((p.x-view.right.w)/12.);
    let fixture=view.right.w+offset*12.;
    if(offset>=0. && fixture<view.up.w){
      let lamp=vec3f(fixture,5.51,.84)-p;
      let coneFactor=1.-smoothstep(.44,1.17,length(lamp.xz)/lamp.y);
      dockLight=coneFactor*max(0.,dot(n,normalize(lamp)))*(1.-day)*14./(3.+dot(lamp,lamp));
    }
  }
  var colour=base*(ambient+direct+vec3f(1.,.68,.37)*street+vec3f(1.,.76,.49)*dockLight)*ao;
  let reflection=pow(clamp(1.-abs(dot(n,toward)),0.,1.),4.);
  if(((tag== -2 || tag== -3) && pavement>0.) || tag== -5 || tag== -6 || tag== -8){
    let wet=smoothstep(.26,.78,broad*.72+grainMask*.21+fine*.07);
    let shine=pow(max(0.,dot(normalize(sun+toward),n)),mix(14.,74.,wet));
    let spec=shine*lit*light*.18+.15*street*wet;
    let distortion=vec2f(noise(p.xz*37.)-.5,noise(p.zx*21.)-.5)*(.014-.009*wet);
    let q=clamp(v.clip.xy/view.weather.zw+distortion,vec2f(.006),vec2f(.994));
    let blur=vec2f(.0013,.0036);
    let mirror=(textureSampleLevel(reflected,grain,q,0)*2.+textureSampleLevel(reflected,grain,q+blur,0)+textureSampleLevel(reflected,grain,q-blur,0))*.25;
    let sky=mix(horizon(),mirror.rgb,mirror.a);
    colour=mix(colour,sky*ao,pavement*reflection*(.082+wet*.46))+vec3f(spec)*ao*pavement;
  }
  if(tag== -10) {
    if(lettering<.17){discard;}
    colour=vec3f(.94,.872,.69)*(.3+fine*.31)*(.04+light)+vec3f(1.,.74,.43)*v.s.y*(1.-day);
  }
  if(tag== -9) {
    // Project a shallow room onto the pane. The silhouettes of shelving,
    // slats and ceiling lights move behind the fixed frame as the eye moves.
    let side=vec3f(normal.z,0.,-normal.x);
    let inside=p-toward*1.58/max(.21,abs(dot(toward,normal)));
    let u=dot(side,inside);
    let room=noise(floor(p.xz*.21));
    let rack=fract(inside.y*2.15);
    let goods=hash(floor(vec2f(u*5.,inside.y*2.15)));
    let stock=select(.074+.19*goods,.034,rack<.12 || rack>.47+goods*.44 || inside.y>3.72);
    let blinds=select(1.,.53,fract(p.y*8.)<.3 && room>.43);
    let fixture=select(.0,1.62,abs(fract(u*.29)-.5)<.16 && abs(inside.y-4.42)<.057);
    let ray=reflect(-toward,normal);
    let sky=smoothstep(.07,.22,ray.y-.27*noise(ray.xz*27.)+.08);
    let spill=vec3f(1.,.63,.35)*(.42+.58*room)*(.21+.98*(1.-day));
    colour=spill*blinds*(stock+fixture+.028)+horizon()*(.046+.28*sky+.47*reflection);
  }
  if(tag== -3 && p.y<.66) {
    let swash=1.-smoothstep(.015,.39,p.y+.05*fine);
    let foam=1.-smoothstep(.001,.054,abs(p.y-.07-.044*sin(view.ahead.w*1.2+p.z*.28)-.048*grainMask));
    colour=mix(colour,horizon(),swash*reflection*.68);
    colour=mix(colour,horizon()*1.6,foam*clamp(fine+.1,0.,1.));
  }
  if(tag== -1) {
    let ripple=noise(p.xz*vec2f(.77,3.8)+view.ahead.w*.11);
    let glint=pow(max(0.,dot(normalize(sun+toward),normalize(vec3f((grainMask-.5)*.2,1.,(ripple-.5)*.26)))),95.);
    colour=mix(vec3f(.016,.058,.071)*(.15+.85*light),horizon(),.53*reflection+.13*ripple)+glint*light*.47;
    colour+=vec3f(.16,.106,.057)*dockLight*ripple;
    if(v.s.z>1.) {
      // Cross-shore distance and the same longshore bend as the sand mesh.
      let bend=1.6*sin(.13*p.z)+3.3*sin(.051*p.z)+.6*sin(.26*p.z);
      let offshore=-p.x-v.s.z+bend*clamp((abs(p.z)-5.)/18.,0.,1.);
      let run=offshore+.79*sin(.19*p.z)+2.8*noise(p.xz*.121)+view.ahead.w*1.76;
      let crest=fract(run*.114);
      let front=smoothstep(.6,.88,crest)*(1.-smoothstep(.88,.98,crest));
      let wave=sin(run*.717)+.43*sin(run*1.29+p.z*.215)+.23*sin(p.z*1.8+run*2.24);
      let chop=noise(p.xz*vec2f(3.5,.69)+view.ahead.w*.3);
      let wind=vec3f(.021,.068,.084)*(.16+.84*light);
      let sunset=pow(max(0.,dot(-toward,normalize(vec3f(-1.,0.,.35)))),26.)*(1.-day)*light;
      let sea=mix(wind,horizon(),clamp(.16+.093*wave+.29*chop+.044*ripple,0.,1.))+
          sunset*vec3f(.48,.22,.095)*smoothstep(.38,.89,chop+wave*.14);
      let breakage=front*(1.-smoothstep(12.,66.,offshore))*(.46+.54*noise(p.xz*.097));
      let lace=smoothstep(.32,.76,grainMask*.4+chop*.36+fine*.24);
      let froth=clamp((breakage+.47*(1.-smoothstep(.1,4.,offshore)))*(.26+lace),0.,1.);
      colour=mix(sea,horizon()*1.55,froth);
    }
  } else if(v.s.w>0.) {
    colour+=mix(vec3f(1.,.56,.245),vec3f(.12,.18,.22),day)*v.s.w*(.87-.82*day);
  }
  if(p.y<2.29 && n.y>.63 && tag!= -1 && p.x> -30.){
    colour+=base*vec3f(1.,.65,.37)*groundMask.g*(1.-day)*1.67;
  }
  return display(haze(colour,p),v.clip.xy);
}

struct Plant {
  @location(0) p:vec3f,@location(1) n:vec3f,@location(2) uv:vec2f,
  @location(3) root:vec4f,@location(4) info:vec4f,
}
fn turn(q:vec3f,cs:vec2f)->vec3f {
  return vec3f(q.x*cs.x-q.z*cs.y,q.y,q.z*cs.x+q.x*cs.y);
}
fn planted(input:Plant)->vec3f {
  var pt=input.root.xyz+turn(input.p*input.root.w,input.info.xy);
  if(input.info.z>48.5 && input.info.z<49.5){
    let rush=sin(input.root.x*.52+input.root.z*.71+view.ahead.w*1.84);
    pt.x+=input.uv.x*input.uv.x*input.root.w*(.113+.046*rush);
  }
  return pt;
}
@vertex fn grow(input:Plant)->V {
  let p=planted(input);
  let d=p-view.eye.xyz;let z=dot(view.ahead.xyz,d);
  let clip=vec4f(lens*dot(view.right.xyz,d)/view.eye.w,lens*dot(view.up.xyz,d),z*1.00008-.09,z);
  return V(clip,p,turn(input.n,input.info.xy),input.uv,input.info,vec3f(input.p.y,0.,0.));
}
@vertex fn growShadow(input:Plant)->V {
  var v=growAtSun(input);
  return v;
}
fn growAtSun(input:Plant)->V {
  let p=planted(input);
  return V(lightSpace(p),p,input.n,input.uv,input.info,vec3f(0.));
}
@fragment fn mask(v:V){
  if(textureSample(layers,grain,v.uv,min(43,i32(round(v.s.z)))).a<.4 && v.s.z<44.){ discard; }
}
@fragment fn leaf(v:V)->@location(0) vec4f {
  let t=textureSample(layers,grain,v.uv,min(43,i32(round(v.s.z))));
  if(t.a<select(.29,.16,v.s.z>32.5) && v.s.z<44.){discard;}
  let n=normalize(v.n);let light=view.weather.y;
  let sun=shadowAt(v.p,n)*(.19+.81*max(0.,dot(n,view.sun.xyz)));
  let env=vec3f(.39,.48,.54)*(.69+.28*n.y);
  if(abs(v.s.z-49.)<.5){
    let coast=1.-smoothstep(-49.,-32.,v.p.x);
    let pigment=clamp(v.uv.y*.46+(v.s.w-.69)*.9,0.,1.);
    let inland=mix(vec3f(.054,.091,.029),vec3f(.16,.19,.062),pigment);
    let reed=mix(vec3f(.12,.155,.047),vec3f(.46,.355,.146),pigment);
    let base=mix(inland,reed,coast)*(.137+1.10*pow(v.uv.x,.88));
    let transmitted=abs(dot(view.sun.xyz,n))*.29;
    let lighting=vec3f(.34,.44,.52)+vec3f(1.,.93,.79)*(.46*sun+transmitted);
    return display(haze(base*lighting*(.044+.956*light),v.p),v.clip.xy);
  }
  if(v.s.z>49.5 && v.s.z<52.){
    let chip=select(mix(vec3f(.052,.043,.035),vec3f(.27,.235,.19),v.s.w),
                    mix(vec3f(.047,.024,.013),vec3f(.266,.134,.052),v.s.w),v.s.z>50.5);
    let sunward=dot(n,view.sun.xyz);
    let bed=smoothstep(-.04,select(.34,.12,v.s.z>50.5),v.tint.x);
    let dust=mix(vec3f(.082,.052,.026),chip*vec3f(1.,.91,.81),.8*bed);
    let rough=.75+.36*noise(v.p.xz*109.)+.12*sunward;
    let surface=dust*rough*(env+vec3f(1.,.93,.84)*sun)*(.05+.95*light)*(.35+.73*bed);
    return display(haze(surface*(.66+.44*n.y),v.p),v.clip.xy);
  }
  if(v.s.z>59.) {
    let eye=normalize(view.eye.xyz-v.p);
    let ray=reflect(-eye,n);
    let fresnel=pow(1.-clamp(dot(n,eye),0.,1.),4.);
    let window=smoothstep(.05,.37,ray.y-.15*noise(ray.xz*21.));
    let material=i32(round(v.s.z))-60;
    var paint=select(vec3f(.047,.094,.123),vec3f(.149,.142,.136),v.s.w>.46);
    if(v.s.w>.77){paint=vec3f(.184,.047,.031);}
    if(material==1){paint=vec3f(.012,.024,.028);}
    if(material==2){paint=vec3f(.24,.043,.026);}
    if(material==3){paint=vec3f(.55);}
    if(material>=4){paint=vec3f(.015);}
    let gloss=select(.02,select(.137,.28,material==1),material<3);
    let diffuse=paint*(env+sun)*(.055+.945*light);
    let spec=horizon()*gloss*(.15+window*.64+fresnel*.74);
    return display(haze((diffuse+spec)*smoothstep(-.19,.46,v.tint.x),v.p),v.clip.xy);
  }
  let hue=mix(vec3f(.71,.85,.77),vec3f(1.17,1.03,.78),smoothstep(.67,1.23,v.s.w));
  let base=t.rgb*select(hue,vec3f(.39,.5,.56),abs(v.s.z-36.)<.5)*v.s.w*(.23+.77*smoothstep(-.02,.49,v.tint.x));
  let forward=normalize(view.eye.xyz-v.p);
  let backlit=pow(clamp(dot(forward,-view.sun.xyz),0.,1.),3.);
  let foliage=select(.0,1.,abs(v.s.z-36.)>.5 && abs(v.s.z-35.)>.5 && v.s.z!=28. && v.s.z!=30. && v.s.z!=32.);
  let transmitted=foliage*vec3f(.48,.54,.24)*(.16+.59*backlit)*max(0.,dot(-n,view.sun.xyz));
  let colour=base*(env+vec3f(.87,.79,.68)*sun+transmitted)*(.052+.948*light);
  return display(haze(colour,v.p),v.clip.xy);
}

fn mirroredPoint(p:vec3f)->vec4f {
  let delta=vec3f(p.x,4.075-p.y,p.z)-view.eye.xyz;
  let z=dot(view.ahead.xyz,delta);
  return vec4f(lens*dot(view.right.xyz,delta)/view.eye.w,lens*dot(view.up.xyz,delta),z*1.00008-.09,z);
}
@vertex fn mirrorBlock(@location(0) p:vec3f,@location(1) n:vec3f,@location(2) uv:vec2f,@location(3) s:vec4f,@location(4) tint:vec3f)->V {
  return V(mirroredPoint(p),p,n,uv,s,tint);
}
@vertex fn mirrorStand(input:Plant)->V {
  let p=planted(input);
  return V(mirroredPoint(p),p,input.n,input.uv,input.info,vec3f(0.));
}
@fragment fn wetStand(v:V)->@location(0) vec4f {
  let t=textureSample(layers,grain,v.uv,min(43,i32(round(v.s.z))));
  if(v.p.y<2.05 || (v.s.z<44. && t.a<.35)){ discard; }
  return vec4f(select(t.rgb,vec3f(.075),v.s.z>59.)*(.02+.47*view.weather.y),1.);
}
@fragment fn wetBlock(v:V)->@location(0) vec4f {
  let base=tile(v.uv,max(0,i32(round(v.s.x))))*v.tint;
  if(v.p.y<2.08 || v.s.w< -9.5 || (v.s.w<0. && v.s.w> -8.5)){ discard; }
  let strength=select(max(0.,v.s.w),.24,v.s.w< -8.5);
  return vec4f(base*(.015+.36*view.weather.y)+vec3f(1.,.64,.34)*strength*(1.-view.weather.x),1.);
}
