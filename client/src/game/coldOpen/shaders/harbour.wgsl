/* Three wind systems, with deep-water dispersion (omega^2 = g*k).
   Share the long waves between vertices and the normal at each pixel. */
fn harbourSwell(p:vec2<f32>, t:f32)->vec3<f32>{
  let kx=vec3<f32>(0.83,1.74,-0.85);
  let kz=vec3<f32>(0.37,-0.62,2.37);
  let phase=p.x*kx+p.y*kz-t*vec3<f32>(2.99,4.26,4.97);
  let amp=vec3<f32>(0.055,0.032,0.018);
  let slope=cos(phase)*amp;
  return vec3<f32>(dot(sin(phase),amp),dot(slope,kx),dot(slope,kz));
}
// Hand the far surface back to the river by lowering it beneath the
// existing mesh. There is no transparency on the working waterfront.
fn harbourHeight(p:vec2<f32>,t:f32)->f32{
  return harbourSwell(p,t).x - 0.48*smoothstep(230.0,360.0,length(p));
}
/*@fragment*/
fn harbourHash(p:vec2<f32>)->vec3<f32>{
  var q=fract(p.xyx*vec3<f32>(0.1031,0.1030,0.0973));
  q+=vec3<f32>(dot(q,q.yzx+vec3<f32>(33.33)));
  return fract((q.xxy+q.yxx)*q.zyx);
}
fn harbourChop(p:vec2<f32>)->vec2<f32>{
  let cell=floor(p);
  let f=fract(p);
  let a=harbourHash(cell).xy;
  let b=harbourHash(cell+vec2<f32>(1.0,0.0)).xy;
  let c=harbourHash(cell+vec2<f32>(0.0,1.0)).xy;
  let d=harbourHash(cell+vec2<f32>(1.0)).xy;
  let s=f*f*(3.0-2.0*f);
  return mix(mix(a,b,s.x),mix(c,d,s.x),s.y)-vec2<f32>(0.5);
}
/* Jitter impact sites and times independently on each pass. A drop
   rebounds under gravity above the same point as its two spreading rings.
   Intersect its projected silhouette with the view ray, in metres. */
fn harbourDrop(p:vec2<f32>, t:f32, eye:vec3<f32>, pixel:f32)->vec3<f32>{
  let cell=floor(p);
  let cycle=t*1.32+harbourHash(cell).z;
  let age=fract(cycle)/1.32;
  let seed=harbourHash(cell+vec2<f32>(19.0,71.0)*floor(cycle));
  let q=fract(p)-0.5-0.43*(seed.xy-0.5);
  let r=length(q);
  let w=0.008+pixel*0.47;
  let front=(r-0.43*age)/w;
  let trail=front+0.036/w;
  let fade=(1.0-smoothstep(0.09,0.60,age))*(0.44+0.56*seed.z);
  let ring=exp(-front*front)+0.54*exp(-trail*trail);
  let slope=(front*exp(-front*front)+0.6*trail*exp(-trail*trail))*fade;
  let height=age*((0.79+seed.z*0.53)-4.905*age);
  let rel=vec3<f32>(q.x,-height,q.y);
  let miss=length(cross(rel,eye));
  let bead=(1.0-smoothstep(0.002,0.009+pixel*0.48,miss))*smoothstep(0.0,0.012,height);
  let crown=exp(-((r-0.03)/w)*((r-0.03)/w))*(1.0-smoothstep(0.0,0.08,age));
  return vec3<f32>(q/max(0.001,r)*slope*0.31,(ring*fade*0.17+bead*1.16+crown*0.75)*min(1.0,0.016/w));
}
/*@body*/
let hbT=material.harbourData.x;
let hbP=input.worldPos.xz-material.harbourData.zw;
let hbRay=scene.vEyePosition.xyz-input.worldPos;
let hbDist=max(length(hbRay),0.001);
let hbEye=hbRay/hbDist;
let hbPixel=max(0.001,hbDist/length(vec2<f32>(textureDimensions(harbourFrame))));
let hbFine=1.0-smoothstep(18.0,95.0,hbDist);
let hbFlow=harbourChop(hbP*vec2<f32>(0.72,1.13)-vec2<f32>(0.43,0.07)*hbT);
var hbSlope=harbourSwell(hbP,hbT).yz+0.116*hbFlow;
let hbUv=hbP+hbFlow*0.16;
hbSlope+=harbourChop(hbUv*vec2<f32>(2.1,5.7)+vec2<f32>(-0.34,0.91)*hbT)*0.14;
var hbRain=vec3<f32>(0.0);
if(hbFine>0.0){
  hbSlope+=harbourChop(hbUv*vec2<f32>(11.0,19.0)-vec2<f32>(1.7,1.2)*hbT)*hbFine*0.088;
  if(material.harbourData.y>0.0){
    hbRain=harbourDrop(hbP,hbT,hbEye,hbPixel);
    if(!__LOW__){
      let second=harbourDrop(hbP.yx*1.47+13.3,hbT+0.7,hbEye.zyx,hbPixel*1.47);
      hbRain+=second.yxz*0.69;
    }
    hbRain*=hbFine*material.harbourData.y;
  }
}
let hbNormal=normalize(vec3<f32>(-hbSlope.x-hbRain.x,1.0,-hbSlope.y-hbRain.y));
let hbR=reflect(-hbEye,hbNormal);
let hbF=0.021+0.979*pow(1.0-clamp(dot(hbNormal,hbEye),0.0,1.0),5.0);
// A low bright band between the dark horizon and the storm ceiling.
// Its broken reflection must survive facing away from the visible sky,
// including the steep view down from the deck next to the boats.
let hbSky=smoothstep(0.01,0.35,hbR.y);
let hbHorizon=exp(-19.0*(hbR.y-0.32)*(hbR.y-0.32));
let hbFacet=dot(hbNormal.xz,normalize(vec2<f32>(0.43,-0.90)));
let hbRidge=smoothstep(0.035,0.20,hbFacet+0.05*hbFlow.x);
let hbSilver=hbRidge*hbRidge*(0.28+hbHorizon*0.72);
let hbGlint=smoothstep(0.75,0.99,dot(hbR,normalize(vec3<f32>(0.35,0.24,-0.9))));
var hbLight=vec3<f32>(0.044,0.064,0.093)*(0.032+hbSky*(0.45+hbHorizon+hbGlint*1.8));
/* Trace the reflected ray against the opaque town. Misses and the edge
   of the screen fall back to the overcast sky, never the exposed bed. */
let hbStart=scene.viewProjection*vec4<f32>(input.worldPos,1.0);
let hbStep=scene.viewProjection*vec4<f32>(hbR,0.0);
let hbSize=vec2<f32>(textureDimensions(harbourFrame));
var hbRun=0.18;
if(hbR.y>0.0 && hbDist<160.0){
  for(var i=0;i<__STEPS__;i++){
    let point=hbStart+hbStep*hbRun;
    let uv=point.xy*vec2<f32>(0.5,-0.5)/max(point.w,0.001)+0.5;
    let edge=min(uv,1.0-uv);
    if(point.w<0.01 || min(edge.x,edge.y)<0.001){break;}
    let raw=textureLoad(harbourDepth,vec2<i32>(uv*hbSize),0).r;
    let z=__PROJ__[3].z/(raw-__PROJ__[2].z);
    let dz=point.w-z;
    if(dz>0.0 && dz<0.35+hbRun*0.48 && z>hbStart.w-0.03){
      let reflected=textureSampleLevel(harbourFrame,harbourFrameSmp,uv,0.0).rgb;
      let confidence=smoothstep(0.0,0.08,min(edge.x,edge.y))*(1.0-smoothstep(90.0,160.0,hbDist));
      hbLight=mix(hbLight,min(reflected,vec3<f32>(1.3)),0.82*confidence);
      break;
    }
    hbRun=hbRun*__GROW__+0.25;
  }
}
// Depth below the waves determines the wet edge, including at moored
// hulls and piles. Break the line into short moving flecks of foam.
let hbRaw=textureLoad(harbourDepth,vec2<i32>(input.clipPos.xy),0).r;
let hbUnder=__PROJ__[3].z/(hbRaw-__PROJ__[2].z);
let hbDepth=max(0.0, (hbUnder*input.clipPos.w-1.0)*hbRay.y);
let hbWash=(1.0-smoothstep(0.025,0.34,hbDepth))*hbFine;
let hbFoam=hbWash*smoothstep(-0.24,0.29,hbFlow.y+hbSlope.x+hbRain.x);
let hbBody=vec3<f32>(0.0007,0.0012,0.0021);
let hbRipple=vec3<f32>(0.40,0.56,0.73)*(hbSilver*0.20+hbRain.z+hbFoam*0.20);
let hbColour=hbBody+hbLight*(0.135+0.75*hbF)+hbRipple;
alpha=1.0;
