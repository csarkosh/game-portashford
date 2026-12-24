// Underground air for the inclined workings. Integrate a soft anisotropic
// pool along the view ray, clipped by the nearest opaque surface. The
// projected length term makes the glow continuous through the camera.
let waEye=scene.vEyePosition.xyz;
let waRay=input.worldPos-waEye;
let waFar=max(0.001,length(waRay));
let waDir=waRay/waFar;
let waTime=material.caveLampTint.w-2.0;
let waDepth=material.caveBody.w;
if(material.caveTurn.w>0.0){
  // The camera rides the centre of the cage. Express the ray in the
  // shaft frame so the light stays on the rails as the player looks up.
  let axis=material.caveGrade.xy/max(length(material.caveGrade.xy),0.0001);
  let across=vec2f(-axis.y,axis.x);
  let ray=vec3f(-dot(axis,waDir.xz),waDir.y,dot(across,waDir.xz));
  let depthLeft=37.0-material.caveTurn.w;
  let head=depthLeft-1.76;
  let motion=material.caveTurn.z;
  let drift=waTime*motion;
  let openAir=exp2(-0.145*max(0.0,head));
  let reach=exp2(-0.106*max(0.0,head-3.0));
  let pearl=vec3f(1.0,0.91,0.77);
  let gold=vec3f(1.0,0.61,0.235);
  let skyOpen=smoothstep(-2.1,1.1,waRay.y-head);
  let band=fract((waRay.y-depthLeft)/5.36+0.53)-0.5;
  let service=exp(-band*band*48.0)*(1.0-skyOpen);
  let skyPanel=abs(tsWearV.y-12.0)<0.01;
  let sun=normalize(vec3f(0.145,1.0,-0.052));
  let alignSun=max(0.0,dot(ray,sun));
  let halo=exp2(-10.0*(1.0-alignSun));
  let hot=exp2(-88.0*(1.0-alignSun));
  let face=0.16+0.52*max(0.0,N.y)+0.34*abs(dot(N.xz,axis));
  let edge=1.0-abs(dot(N,waDir));
  let metal=baseColor*(vec3f(0.07,0.112,0.15)+vec3f(0.9,0.52,0.22)*service+
    pearl*face*(1.4*skyOpen+0.36*openAir))+gold*edge*edge*reach*0.23;
  let sky=mix(vec3f(0.91,1.17,1.64),pearl*2.45,halo)+gold*hot*1.5;

  // Four columns through gaps in the cage roof (bars every 0.45 m at
  // eye + 0.88 m). Integrate a soft cross-section about closest approach
  // along the visible ray. A nearer rail shortens the illuminated path.
  let slope=sun.xz/sun.y;
  let delta=ray.xz-slope*ray.y;
  let inv=1.0/(dot(delta,delta)+0.0016);
  let bx=vec4f(0.54,0.34,0.61,0.43)-0.88*slope.x;
  let bz=vec4f(-0.68,-0.205,0.225,0.72)-0.88*slope.y;
  let along=(bx*delta.x+bz*delta.y)*inv;
  let nearest=clamp(along,vec4f(0.0),vec4f(waFar));
  let dx=bx-delta.x*nearest;
  let dz=bz-delta.y*nearest;
  let width=vec4f(0.133,0.092,0.148,0.079)+0.015*nearest;
  let fall=exp2(-1.44*(dx*dx+dz*dz)/(width*width));
  let path=min(vec4f(waFar),width*sqrt(inv)*1.85);
  let wisps=0.83+0.17*sin(nearest*2.9+vec4f(0.0,3.4,1.9,5.3)+drift*1.06);
  let beams=dot(fall*path*wisps,vec4f(0.74,1.05,0.81,0.66));
  let scatter=1.0-exp2(-waFar*0.76);
  let veil=vec3f(0.28,0.43,0.68)*(0.014+0.15*openAir);
  let radiance=scatter*(veil+mix(gold,pearl,openAir)*(0.056*reach+0.64*reach*halo+2.4*reach*hot));
  let light=mix(gold,pearl,0.64*openAir);
  let shaftLight=light*beams*(0.032+1.55*reach)*(0.31+0.69*alignSun);

  // Two depths of dust riding in the updraft. A fleck only glows in
  // illuminated air. Soften the nearer out-of-focus layer.
  var motes=0.0;
  let forward=dot(ray.xy,vec2f(0.6,0.8));
  if(motion>0.0 && forward>0.24){
    for(var layer=0;layer<2;layer++){
      let plane=0.46+0.49*f32(layer);
      let t=plane/forward;
      if(t<waFar && t<3.8){
        let uv=vec2f(ray.z,dot(ray.xy,vec2f(-0.8,0.6)));
        let grid=(uv*t-vec2f(0.028,0.071)*drift)*(9.0-3.2*f32(layer));
        let cell=floor(grid);
        var h=fract(cell.xyx*vec3f(0.1031,0.1030,0.0973)+plane);
        h=h+dot(h,h.yzx+33.33);
        let seed=fract((h.xxy+h.yzz)*h.zyx);
        let p=fract(grid)-0.5-0.65*(seed.xy-0.5)-0.082*sin(drift*1.32+seed.yx*6.28);
        let r2=dot(p,p)*(1.0+f32(layer));
        let glow=exp2(-690.0*r2)+0.11*exp2(-112.0*r2);
        motes=motes+glow*smoothstep(0.53,0.93,seed.z)*smoothstep(0.0,0.24,waFar-t)*
          (1.0-smoothstep(2.2,3.8,t))*(0.72+0.28*sin(drift*1.73+seed.x*9.1));
      }
    }
  }
  caveHalo=caveHalo+select(metal,sky,skyPanel)+radiance+shaftLight+
    pearl*motes*(0.032+reach*1.57+0.43*beams);
}else{
// How far a hall with a watcher in it has turned green and black (`caveHell`, 0 to 1): the lamps and their shafts go a sick green,
// the far air glows green, the bank on the floor goes black and thickens.
let waHell=material.caveHell.x;
// Outside a watched hall the same turn is a warning and has to be seen where few lamps hang: the air itself glows green
// (`caveHell.y`, 0 in a hall). The black bank on the floor and the black cloud under the roof are the hall's own.
let waOmen=material.caveHell.y;
let waWater=tsWearV.y>14.9;
let waSunken=smoothstep(0.18,0.91,waDepth);
let waX=input.worldPos.xz;
// Deep water absorbs the bed colour. Only reflected light reveals it.
// Cross two small wave trains with a wider swell and sparse drip rings.
// Attenuate the short wavelengths as the view grazes the surface.
var waN=N;
var waFresnel=0.0;
var waRoughness=0.0;
if(waWater){
  let fine=(1.0-smoothstep(4.0,14.0,waFar))*smoothstep(.015,.27,abs(waDir.y));
  let bend=sin(dot(waX,vec2f(.73,.42))-waTime*.63);
  let swell=cos(dot(waX,vec2f(2.92,1.84))-waTime*1.83+bend);
  let crossWave=sin(dot(waX,vec2f(-4.9,7.35))-waTime*2.65+1.36*swell);
  let ripple=cos(dot(waX,vec2f(21.8,15.2))-waTime*5.25+2.4*crossWave);
  let cell=floor(waX*.5);
  let seed=fract(sin(dot(cell,vec2f(15.31,71.47)))*4175.37);
  let delta=fract(waX*.5)*2.0-vec2f(.7+.6*seed,.73+.54*fract(seed*13.7));
  let radius=length(delta);
  let age=fract(waTime*.32+seed)*3.125;
  let ring=radius-age*.56;
  let wake=sin(67.0*ring)*exp2(-96.0*ring*ring)*smoothstep(.0,.16,age)*(1.0-smoothstep(.28,.68,radius));
  let detail=sin(dot(waX,vec2f(-43.1,59.3))+3.6*ripple-waTime*7.8);
  let slope=vec2f(.019,.012)*swell+vec2f(-.014,.02)*crossWave+
    fine*(vec2f(.018,.012)*ripple+vec2f(-.011,.015)*detail+delta*(.042*wake/max(.04,radius)));
  // A boot impulse has a fixed world origin. Expand and damp its
  // wave packet rather than dragging ripples along with the camera.
  let boot=material.caveFoot;
  let offset=waX-boot.xy;
  let distanceToBoot=max(.001,length(offset));
  let front=distanceToBoot-.99*boot.z;
  let packet=exp2(-42.0*front*front)*sin(43.0*front)*smoothstep(.0,.036,boot.z);
  let energy=boot.w*(1.0-smoothstep(.06,.62,boot.z));
  let disturbed=slope+offset*(.115*packet*energy/distanceToBoot);
  waN=normalize(vec3f(disturbed.x,1.0,disturbed.y));
  let grazing=1.0-clamp(abs(dot(waDir,waN)),0.0,1.0);
  waFresnel=.0204+.9796*grazing*grazing*grazing*grazing*grazing;
  waRoughness=mix(.043,.021,fine)+.009*abs(wake);
}
let waNoise=sin(dot(input.worldPos,vec3<f32>(0.84,0.39,1.63))+sin(waX.y*2.8+waX.x*1.55));
let waLeak=smoothstep(0.44,0.99,waNoise+0.17*sin(waX.x*7.4+waX.y*4.6+input.worldPos.y*0.5-waTime*0.17));
let waWet=select((0.09+0.58*waSunken)*waLeak,1.0,waWater);
let waRock=baseColor*mix(vec3<f32>(0.79,0.86,0.97),vec3<f32>(1.12,0.97,0.73),0.5+0.5*waNoise)*(1.0-waWet*0.4);
let waTint=mix(vec3<f32>(0.62,0.91,0.68),vec3<f32>(0.13,0.66,0.09),waHell);
var waLight=vec3<f32>(0.0);
var waFog=0.0;
// Floor-hugging dust. Approximate the visible column by integrating an
// exponential height profile along the ray, ending at the first surface.
// Sample its drift towards the lower end, so the wisps hug the grade.
let waGrade=material.caveGrade;
let waMist=material.caveMist;
let waRange=min(waFar,22.0);
let waEnd=waDir*waRange;
let waFloor=waGrade.w+waMist.x*clamp(waGrade.z,0.0,1.0);
let waFloorEnd=waGrade.w+waMist.x*clamp(waGrade.z+dot(waGrade.xy,waEnd.xz),0.0,1.0);
let waStartH=max(0.0,waEye.y-waFloor);
let waEndH=max(0.0,waEye.y+waEnd.y-waFloorEnd);
let waSlope=abs(waEndH-waStartH);
// Give the bank a half-height of 41 cm (taller in a green hall), integrating both level
// and sloping rays with the same extinction coefficient.
// In a green hall the black bank stands taller: a half-height of about 70 cm instead of 41.
let waFalloff=mix(2.45,1.4,waHell);
let waDelta=waFalloff*max(.001,waSlope);
let waSpan=waRange*(1.0-exp2(-waDelta))/(.693147*waDelta);
// Sample at two places along the sight line. The sample positions
// stay continuous when the ray meets a wall above the mist.
let waDrift=waTime*vec2f(-.058,.021);
let waFlow=waEye.xz+waEnd.xz*.88+waDrift;
let waNearFlow=waEye.xz+waEnd.xz*.61+waDrift;
let waCurl=sin(dot(waFlow,vec2f(1.32,.71))+1.2*sin(waFlow.y*1.38+waTime*.062));
let waFold=sin(dot(waFlow,vec2f(-1.9,2.63))+1.48*waCurl-waTime*.105);
let waNearCurl=sin(dot(waNearFlow,vec2f(1.32,.71))+1.2*sin(waNearFlow.y*1.38+waTime*.062));
let waThread=sin(dot(waFlow,vec2f(4.24,2.87))+2.18*waFold+waTime*.09);
let waVeins=.70+.19*waCurl+.17*waNearCurl+.14*waFold+.10*waThread*(1.0-smoothstep(5.0,15.0,waRange));
let waLow=waSpan*exp2(-waFalloff*min(waStartH,waEndH))*waVeins*(.47+.13*waMist.y+.1*waMist.z)*(1.0+3.2*waHell);
// The outer bank has the floor's gravel texture and UV frame. Wet
// stone darkens before it takes a reflection. Let grains break the edge.
var waCover=0.0;
if(waWater){
  let bedHeight=waGrade.w+waMist.x*clamp(waGrade.z+dot(waGrade.xy,waRay.xz),0.0,1.0);
  let shallows=1.0-smoothstep(.0,.098,input.worldPos.y-bedHeight);
  let bank=clamp(select(-tsWearV.z,shallows,tsWearV.z< -1.5),0.0,1.0);
  var grit=0.0;
  if(bank>.0 && bank<1.0){
    grit=1.7*brineMist(vec3f(waX*9.7,waNoise))-.85;
  }
  waCover=1.0-smoothstep(.08,.97,bank+.16*grit*bank*(1.0-bank)*4.0);
}
// Project the steam column onto the visible part of the ray. The
// opaque surface clips it, including when the eye is inside the jet.
var waSteam=0.0;
if(material.caveVent.w>.5){
  let offset=material.caveVent.xyz-waEye;
  let t=clamp(dot(offset.xz,waDir.xz)/max(.001,dot(waDir.xz,waDir.xz)),0.0,waFar);
  let jet=waDir*t-offset;
  let u=jet.y-waTime*1.04;
  let drift=vec2f(sin(u*1.57+jet.z),cos(u*1.19+jet.x))*.16;
  let radius=length(jet.xz+drift);
  let edge=1.0-smoothstep(.68,2.03+.14*sin(u*2.9),radius);
  let top=1.0-smoothstep(3.1,6.9,jet.y);
  waSteam=edge*top*smoothstep(.0,1.6,waFar)*(2.4+.35*sin(4.5*u+waCurl));
}
let waOpacity=(1.0-exp2(-waLow-waSteam))*mix(1.0,.43,waCover);
var waBounce=0.0;
for(var waI:i32=0;waI<6;waI=waI+1){
let waLamp=clP[waI];
if(waLamp.w>0.001){
let waD=waLamp.xyz-input.worldPos;
let waR2=dot(waD,waD);
if(waR2<196.0){
let waL=waD*inverseSqrt(max(0.0001,waR2));
let waDot=max(dot(waL,waN),0.0);
let waCast=smoothstep(0.14,0.98,waL.y);
// Keep the rails readable under the raised haulage lamps.
let waAtt=(1.0+2.45*smoothstep(2.9,6.4,waD.y))*(1.0-smoothstep(30.0,196.0,waR2))/(1.0+waR2);
// Exposed vertical mineral faces catch the side of a lamp. The old
// down-light alone barely reached the walls of the high vaults.
let waSide=select(0.0,(1.0-abs(waN.y))*waDot*(1.0-waCast),tsWearV.y>13.9 && !waWater);
let waDiffuse=(0.096+waDot*0.32+waCast*waDot*1.64+waSide*3.25)*waAtt;
let waGlint=pow(max(dot(reflect(waDir,waN),waL),0.0),44.0+48.0*waWet)*waWet;
// Worn brass catches a warm reflection only from an actual nearby bulb.
// The clue goes dark with the rest of the cage on each power failure.
if(abs(tsWearV.y-12.0)<0.01){
let keyLobe=pow(max(0.0,dot(reflect(waDir,waN),waL)),17.0);
waLight=waLight+vec3f(1.0,0.46,0.106)*waAtt*waLamp.w*(0.22+1.24*waDot+2.3*keyLobe);
}
var waShade=1.0;
if(material.caveBody.y>0.0){
let waB=material.caveBody.xyz-vec3<f32>(0.0,2048.0,0.0);
let waT=clamp(dot(waB.xz-input.worldPos.xz,waD.xz)/max(dot(waD.xz,waD.xz),0.01),0.0,1.0);
let waHit=input.worldPos+waD*waT-waB;
waShade=0.16+0.84*smoothstep(0.19,0.49,length(waHit.xz)+max(0.0,waHit.y-(4.14+1.84*material.cavePose.z))+max(0.0,-waHit.y));
// A shoulder catches the lamp directly. The body can shadow
// the track behind it, never the lit side of its own silhouette.
if(tsWearV.y>12.9 && tsWearV.y<13.9){
waShade=1.0;
let waEdge=1.0-abs(dot(waN,waDir));
// Fixed stains in the figure's frame and a narrow wet return at the
// mouth. Pale, dry ridges keep a broader, dimmer highlight.
let waSkin=input.worldPos-waB;
let waFibre=sin(dot(waSkin,vec3f(127.0,37.0,196.0))+2.5*sin(waSkin.y*68.2+waSkin.x*81.3));
let waBlotch=0.89+0.13*waFibre+0.12*sin(waSkin.y*49.1+sin(waSkin.z*66.0));
let waHeight=waSkin.y*0.5+(1.0-material.cavePose.z)*0.8;
let waJaw=smoothstep(2.1,2.56,waHeight)*(1.0-smoothstep(2.84,3.09,waHeight))*smoothstep(0.45,0.76,length(waSkin.xz));
let waSheen=pow(max(0.0,dot(reflect(waDir,waN),waL)),24.0+78.0*waJaw)*(0.025+waJaw*0.32);
waLight=waLight+waLamp.w*waAtt*(waRock*waBlotch*(0.19+1.29*waDot+0.57*waEdge*waEdge)+vec3f(waSheen));
}
if(waWater){
let waRef=reflect(waDir,waN);
let waImage=input.worldPos+waRef*max(0.0,dot(waB+vec3<f32>(0.0,2.0,0.0)-input.worldPos,waRef))-waB;
waShade=waShade*smoothstep(0.16,0.51,length(waImage.xz)+max(0.0,abs(waImage.y-2.08)-1.96));
}
}
if(waWater){
  // A finite lamp reflected in a glossy black surface. The wider lobe
  // catches the mist under it. Both vanish with the actual light.
  let reflected=reflect(waDir,waN);
  let alignment=clamp(dot(reflected,waL),0.0,1.0);
  let angle2=2.0*(1.0-alignment);
  let width2=waRoughness*waRoughness+.037/max(.25,waR2);
  let spike=width2/(width2+angle2);
  let glow=exp2(-angle2*12.0);
  // Mirror the luminous shaft below the bulb as a broken vertical
  // streak. Project the reflected ray onto the axis of the real lamp.
  let along=clamp(dot(waD.xz,reflected.xz)/max(.001,dot(reflected.xz,reflected.xz)),0.0,14.0);
  let offAxis=waD-reflected*along;
  let radius2=.055+.037*offAxis.y*offAxis.y;
  let column=exp2(-2.8*dot(offAxis.xz,offAxis.xz)/radius2)*
    smoothstep(.0,.6,along)*smoothstep(-.5,.5,offAxis.y)*smoothstep(-.1,.65,reflected.y*along);
  let reflectance=waFresnel*(.019+.42*glow+2.24*column+17.0*spike*spike)+.00028;
  let image=mix(vec3f(.77,.92,1.0),vec3f(.2,1.0,.34),waHell)*waLamp.w*waShade*reflectance*
    (1.0-smoothstep(49.0,196.0,waR2))/(1.0+.055*waR2);
  let bed=baseColor*waTint*waLamp.w*waShade*waDiffuse*.51;
  waLight=waLight+bed*(1.0-waCover)*(1.0-waCover)+image*waCover;
}else{
  waLight=waLight+waLamp.w*waShade*(waRock*waDiffuse+vec3<f32>(waGlint*waAtt*1.75));
}
if(waR2<0.0144){waLight=waLight+mix(vec3<f32>(1.12),vec3<f32>(.34,1.0,.44),waHell)*waLamp.w;}
}
// Integrate the shaft between bulb and rail grade. The air stops at the
// first visible surface. Even near-horizontal views see the foot of the
// cone, and a sloping floor receives the same spread as the shaft.
let waTo=waLamp.xyz-waEye;
let waBase=waGrade.w+waMist.x*clamp(waGrade.z+dot(waGrade.xy,waTo.xz),0.0,1.0);
let waDrop=clamp(waLamp.y-waBase,.65,10.5);
let waWidth=.31+.245*waDrop;
let waBound=waWidth*1.58;
let waA=max(.00001,dot(waDir.xz,waDir.xz));
let waAxis=dot(waTo.xz,waDir.xz)/waA;
let waPerp=waTo.xz-waDir.xz*waAxis;
let waDisc=waBound*waBound-dot(waPerp,waPerp);
if(waDisc>0.0){
  let waSpanXZ=sqrt(waDisc/waA);
  let waDy=select(waDir.y,.00001,abs(waDir.y)<.00001);
  let waCaps=(waTo.y+vec2f(-waDrop-.48,.35))/waDy;
  let waIn=max(0.0,max(waAxis-waSpanXZ,min(waCaps.x,waCaps.y)));
  let waOut=min(waFar,min(waAxis+waSpanXZ,max(waCaps.x,waCaps.y)));
  if(waIn<waOut){
    let waStep=(waOut-waIn)/3.0;
    for(var j=0;j<3;j=j+1){
      let waPath=waIn+(f32(j)+.5)*waStep;
      let waP=waDir*waPath-waTo;
      let waH=max(0.0,-waP.y);
      let waPoint=waEye+waDir*waPath;
      let waSoft=.83+.17*sin(waPoint.x*1.49+waTime*.27+sin(waPoint.z*3.7-waTime*.17)+waPoint.y*2.1);
      let waSpread=(.31+.245*waH)*(.9+.11*waSoft);
      let waCore=dot(waP.xz,waP.xz)/(waSpread*waSpread);
      let waEnvelope=(1.0-smoothstep(.0,.35,waP.y))*(1.0-smoothstep(waDrop,waDrop+.48,waH));
      let waLen=waStep*waEnvelope*exp2(-2.36*waCore)*smoothstep(.0,1.1,waPath);
      let waDust=fract((waPoint+waTime*vec3f(.026,-.038,.013))*4.2)-.5;
      let waSpeck=1.0-smoothstep(0.0,.002,dot(waDust,waDust));
      let waScatter=waLamp.w*waLen*waSoft/(.55+.32*waH+.048*waH*waH);
      waFog=waFog+waScatter*(.047+.018*waSunken+.11*waSpeck);
      waBounce=waBounce+waScatter*(.32+.66*smoothstep(.55,1.0,waH/waDrop));
    }
  }
}
}
}
// Resolve the illuminated skin before compositing the smoke so even the
// rim light breaks up behind passing curls.
let waThrough=exp2(-waFar*(0.019+0.046*waSunken));
// Absorb spill on the walls. Preserve the path, lamp cores, brass and silhouette.
let waPathNormal=smoothstep(.48,.94,waN.y);
let waPool=smoothstep(.13,.82,max(waLight.g,waLight.r));
let waFeature=abs(tsWearV.y-12.0)<.01 || (tsWearV.y>12.9 && tsWearV.y<13.9);
// A green hall's walls take more of the spill: the room reads as green, not as pools on black.
let waExposure=select(mix(.29+.24*waPathNormal+.04*waHell,.91,waPool),1.0,waFeature);
// With the bed black, a dip of the lamps would leave nothing: a green hall's rock keeps an ember of the air's glow on it.
let waEmber=waRock*vec3f(.004,.026,.004)*(waHell+10.0*waOmen)*(.35+.65*waMist.w)*(.45+.55*abs(waN.y));
// Scatter in the floor layer independently of wall exposure. Preserve
// the black water beneath thin mist and let lamps die on a power cut.
// Underground soot in a green hall: extinction leaves the bed all but black, with a trace of the lamp above it in the wisps.
let waMistLight=mix(vec3f(.62,.77,.83)*(.139*waMist.w+.19*min(1.5,waBounce)),
  vec3f(.003,.004,.003)+vec3f(.003,.026,.008)*min(1.5,waBounce)*waMist.w,waHell);
waFog=waFog*.66;
var waView=(select(waTint*waLight*waExposure,waLight,waWater)+waEmber)*waThrough+waTint*waFog+mix(vec3f(.001,.0016,.00185)*(1.0-waThrough),(vec3f(.008,.06,.007)+vec3f(.03,.3,.028)*waOmen)*(.3+.7*waMist.w)*(1.0-exp2(-waFar*(.07+.05*waOmen))),waHell);
if(material.caveBody.y>0.0){
  let shSkin=tsWearV.y>12.9 && tsWearV.y<13.9;
  let shFace=shSkin && tsWearV.y>13.1;
  if(material.caveTurn.w<0.0 && shSkin){
    let edge=1.0-abs(dot(waN,waDir));
    let distant=smoothstep(9.0,21.0,waFar);
    let rim=vec3f(.15,.17,.18)*edge*edge+waRock*.24+distant*(vec3f(.23,.24,.24)+.25*edge);
    waView=waView+rim*(-material.caveTurn.w)*waThrough;
  }
  if(shFace){
    // The wet, recessed throat absorbs the light that catches the teeth.
    let enamel=tsWearV.y>13.65;
    let throat=tsWearV.y>13.38 && !enamel;
    let grazing=1.0-abs(dot(waN,waDir));
    let glint=vec3f(.89,.87,.74)*waThrough*waMist.w;
    if(throat){
      waView=waView*.032+waTint*waFog*.64;
    }else if(enamel){
      waView=waView*.65+glint*(.29+.31*grazing*grazing);
    }else{
      waView=waView+glint*(.024+.055*grazing);
    }
  }
  let shEye=waEye-(material.caveBody.xyz-vec3f(0.0,2048.0,0.0));
  let shH=4.76+1.84*material.cavePose.z;
  let shTime=waTime*(0.19+0.81*material.cavePose.w);
  // Against a near limb the visible air path is short. Accumulate
  // the thin layer directly on the surface before the free vapour.
  if(shSkin && !shFace){
    let skin=shEye+waDir*waFar;
    let contact=skin*vec3f(3.5,2.4,3.5)-vec3f(.21,1.1,-.18)*shTime;
    let soot=brineMist(contact+brineMist(contact.zxy*1.94)*1.48);
    let coat=smoothstep(.23,.46,skin.y/shH)*(.42+.49*smoothstep(.2,.74,soot));
    waView=mix(waView,waTint*(.003*waMist.w+waFog),coat);
  }
  // Ink the outer skin and jaw only. The grid UVs run around and
  // along each bone, so gaps in the stroke follow the moving limb.
  // Fade the finer strokes before they break up at a distance.
  if(shSkin && tsWearV.y<13.38){
    let detail=1.0-smoothstep(6.0,19.0,waFar);
    let grain=brineMist(vec3f(input.uv*vec2f(83.0,49.0),1.0));
    let brush=(grain-.5)*detail;
    let facing=abs(dot(waN,waDir))+.19*brush;
    let outline=1.0-smoothstep(.14,.34,facing);
    // A second, broken line runs under the ribs and bent joints.
    let fold=1.0-smoothstep(.04,.17,abs(waN.y+.43+.21*brush));
    let ink=max(outline,fold*detail*smoothstep(.23,.64,grain));
    let weight=select(.91,.61,shFace)*(.82+.35*brush);
    let black=waTint*waFog+vec3f(.001,.0014,.002)*waThrough*waMist.w;
    waView=mix(waView,black,ink*weight);
    // Catch a sliver of reflected light just inside the dark stroke.
    let bevel=1.0-smoothstep(.035,.145,abs(facing-.39));
    let broken=clamp(.61+1.7*brush,0.0,1.0);
    let fill=vec3f(.095,.122,.13)*waMist.w+min(vec3f(.16),waLight*.21);
    waView=waView+fill*waThrough*bevel*broken*(.35+.65*detail)*(1.0-ink);
  }
  // Intersect a short volume around the rib cage. Clip both ends to
  // the camera ray and the first visible surface, including cover.
  let shA=max(0.00001,dot(waDir.xz,waDir.xz));
  let shAxis=-dot(shEye.xz,waDir.xz)/shA;
  let shPerp=shEye.xz+shAxis*waDir.xz;
  let shDisc=4.84-dot(shPerp,shPerp);
  if(shDisc>0.0){
    let shRadius=sqrt(shDisc/shA);
    let shDy=select(waDir.y,0.00001,abs(waDir.y)<0.00001);
    let shChest=shH*.704;
    let shCaps=(vec2f(shChest-3.12,shChest+2.7)-shEye.y)/shDy;
    let shNear=max(0.0,max(shAxis-shRadius,min(shCaps.x,shCaps.y)));
    let shEnd=min(waFar,min(shAxis+shRadius,max(shCaps.x,shCaps.y)));
    if(shEnd>shNear){
      let shStep=(shEnd-shNear)/3.0;
      var shDepth=0.0;
      var shChalk=0.0;
      var shMoment=vec3f(0.0);
      // Each shoulder vents a small plume. Old vapour has already risen,
      // spread and inherited the velocity of the turn at emission.
      for(var i=0; i<3; i=i+1){
        let p=shEye+waDir*(shNear+(f32(i)+0.5)*shStep);
        let q=p*vec3f(2.13,1.83,2.13)-vec3f(.13,.81,-.23)*shTime;
        let curl=brineMist(q);
        let fold=brineMist(q.zxy*2.31+curl*3.2+shTime*.17);
        let silk=brineMist(q.yzx*5.29+fold*3.8);
        let billow=.52*curl+.31*fold+.17*silk;
        let h=p.y-shChest;
        let wisp=(billow-.5)*.76;
        // Follow the forward lunge at the ribs. The older smoke
        // continues rising at its release position.
        let axis=material.caveSource.xy-material.caveSource.zw;
        let lean=vec2f(-axis.y,axis.x)*material.cavePose.y*material.cavePose.w;
        let point=p.xz+vec2f(fold-.5,curl-.5)*.37;
        let fresh=brinePlume(point-lean*.66,h,material.caveSource,.59,wisp);
        let drift=brinePlume(point-lean*.34,h-.39,material.caveDrift,.73,wisp);
        let wake=brinePlume(point,h-.93,material.caveWake,.8,wisp);
        // A slower, sooty core curls out between the ribs and across the
        // hips. Keep the detached outer strands pale and translucent.
        let chest=point-lean*.43;
        let centre=dot(chest,chest)+.19*(h+.87)*(h+.87);
        let radius=1.08+wisp;
        let core=1.0-smoothstep(.1,radius*radius,centre);
        let amount=(1.74*core+1.03*fresh+.74*drift+.43*wake)*smoothstep(.10,.7,billow)*shStep;
        shDepth=shDepth+amount;
        shMoment=shMoment+amount*p;
        shChalk=shChalk+amount*billow;
      }
      if(shDepth>.0001){
        // Scatter the same lamps as the rock, at the density-weighted
        // centre of the visible vapour. Backlight picks out the thin edges.
        let shAt=shMoment/shDepth;
        let shPoint=waEye-shEye+shAt;
        var shLight=0.0;
        for(var k=0;k<6;k=k+1){
          let lamp=clP[k];
          let ray=lamp.xyz-shPoint;
          let r2=dot(ray,ray);
          let facing=dot(waDir,ray)*inverseSqrt(max(.001,r2));
          let spread=.35+.245*max(0.0,ray.y);
          let beam=exp2(-1.55*dot(ray.xz,ray.xz)/(spread*spread))*smoothstep(-.2,.7,ray.y);
          shLight=shLight+lamp.w*(.38+beam*1.7)*(.84+.52*max(0.0,facing))/(1.0+.18*r2);
        }
        let shPale=shChalk/shDepth;
        let shVeil=(1.0-exp2(-1.02*shDepth))*select(1.0,.08,shFace);
        let shFalloff=exp2(-length(shAt-shEye)*(.019+.046*waSunken));
        let shTint=mix(waTint,vec3f(.88,.89,.84),.44+.34*shPale);
        let shGlow=(.042*waMist.w+.22*min(1.22,shLight))*(.13+shPale*shPale*2.7)/(1.0+.27*shDepth);
        let shSmoke=shTint*shGlow*shFalloff*(1.0-.82*waHell)+waTint*waFog;
        waView=mix(waView,shSmoke,shVeil);
      }
    }
  }
}
let gearGlow=select(0.0,material.caveTurn.z,abs(tsWearV.y-12.0)<.01);
// Let the reflected fill fall with the bulbs, including on Low.
let waFillDim=mix(.55,1.0,clamp(waMist.w,0.0,1.0));
var waShown=mix(waView,waMistLight,waOpacity)*waFillDim+vec3f(1.0,.55,.14)*gearGlow;
// What the torch keeps: all of it, but under the black bed of a green hall.
var waVeil=1.0-.97*waHell*waOpacity;
// A green mist stands in the air where the figure is and thickens as it comes near (`caveHell.z`, 0 to 1). Its density is a
// thin even part (thick through a warning in the open mine, `caveHell.w`, before any figure is seen) plus a cloud about the figure that falls off as 1/(1+r*r/81), whose sum along the view ray is exact.
let gmNear=material.caveHell.z;
if(gmNear>0.0){
  let gmDir=waRay/max(waFar,.001);
  var gmSum=waFar*(.105+.18*material.caveHell.w);
  if(material.caveBody.y>0.0){
    let gmTo=material.caveBody.xyz-vec3f(0.0,2046.4,0.0)-waEye;
    let gmAlong=dot(gmTo,gmDir);
    let gmWide=sqrt(81.0+max(0.0,dot(gmTo,gmTo)-gmAlong*gmAlong));
    gmSum=gmSum+.26*81.0/gmWide*(atan((waFar-gmAlong)/gmWide)+atan(gmAlong/gmWide));
  }
  let gmAt=waEye+waRay*.5;
  let gmFold=.75+.48*sin(dot(gmAt.xz,vec2f(.57,-.36))+gmAt.y*.9-waTime*.11+1.3*sin(gmAt.x*.29+gmAt.z*.44+waTime*.07));
  let gmKeep=exp2(-gmNear*gmSum*gmFold);
  // Darken the rock independently of the light scattered in the air.
  let gmBody=brineMist(gmAt*vec3f(.34,.75,.34)+vec3f(.08,-.04,.05)*waTime);
  let gmGreen=vec3f(.006,.176,.014)*(.4+.6*gmNear)*(.48+.94*gmBody);
  waShown=waShown*gmKeep*(1.0-.58*waHell)+gmGreen*(1.0-gmKeep);
  waVeil=waVeil*(.28+.72*gmKeep);
}
// The black bank closes over the green mist. Shade the far walls by height,
// and seal the roof even when the eye is only inches from it.
var ckKeep=1.0;
if(waHell>0.0){
  let ckAt=waEye+waDir*min(waFar*.85,11.0);
  let ckCurl=brineMist(ckAt*.42+vec3f(waTime*.09,waTime*.05,-waTime*.07));
  let ckRoll=brineMist(ckAt*vec3f(.8,1.15,.8)+vec3f(-waTime*.21,ckCurl*2.3-waTime*.06,ckCurl*2.6+waTime*.13));
  let ckBank=smoothstep(.18,.82,.35*ckCurl+.65*ckRoll);
  let ckH=input.worldPos.y-waFloorEnd;
  let ckLow=clamp(waOmen/max(.001,waHell),0.0,1.0);
  let ckTop=mix(6.8,2.85,ckLow)-.85*ckBank;
  let ckHeight=smoothstep(ckTop*.45,ckTop,ckH);
  let ckUp=smoothstep(.23,.57,waDir.y);
  // The roof lattice in geometry.ts carries grime and a secondary rust
  // layer even where the rust amount is zero. Normals are smoothed at seams.
  let ckRoof=abs(tsSurf.z-4.0)<.01 && abs(tsWearV.y-1.0)<.01;
  let ckFigure=tsWearV.y>12.9 && tsWearV.y<13.9;
  let ckCloud=select(select(max(ckUp,ckHeight),.15*ckUp,ckFigure),1.0,ckRoof);
  ckKeep=1.0-smoothstep(.0,.5,waHell)*ckCloud;
  waShown=waShown*ckKeep*(1.0-.32*waHell);
}
/* CAVE_SIGHT */
// The torch is graded as the green hall is; what the air made is green already.
caveVeil=ckKeep*waVeil*mix(vec3f(1.0),vec3f(.42,.92,.5),waHell);
caveHalo=caveHalo*caveVeil+waShown;
}
