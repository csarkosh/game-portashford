/* The Ascent's safe light: a rigid shaft of gold air under the lantern, drawn after the mist, in the game's ink and wash.
   One half of this file is the helpers (before `@body`), the other is the fragment's body. `shelterLight.ts` splits them.
   The volume is not marched. A ray's chord through the round cone (a frustum from the lantern's glass to the circle on the road) is solved
   in closed form, so the density is even by the length of the ray's path through it, and its boundary is a hard edge.
   Flat tones come from nested cones (the core, the body, the rim); the four corner posts are two crossing fins, thin sheets through the
   axis whose width grows with the cone; the sparkles are the motes' (`shelterMotes.wgsl`), drawn in the world, not here.
   Everything that moves reads only the clock `shelterState.x` (nothing faster than about 0.7 Hz) and the warmth `shelterState.z`. */
const shTop=-1.75;
const shR0=0.82;

// Heaven, not dusk: a near-white core, a warm gold body, and a deeper gold only where the ink falls.
// The night's grade dims the frame to a quarter and pulls anything under full white toward its cold midtone blue, and keeps only a saturated warm colour out of that pull; the halation blooms what is brighter than its threshold (an orange cloud round the light). So the tones are held just under the bloom: a white core, a gold body, and a saturated deeper gold for the rim and the ink.
const shCore=vec3<f32>(1.2,1.1,0.8);
const shBody=vec3<f32>(1.25,0.85,0.12);
const shRim=vec3<f32>(1.0,0.55,0.04);
// Seen from outside, the cone is drawn before the look's post chain, so it is graded like everything else: the night's blue grade turns any
// warm that is not strongly saturated to lilac, and the halation blooms anything whose glow measure (the larger of its luminance and its red over
// the rest), times the exposure (2.6175), is over its threshold (.5). These are the strongest colours the look allows under that, with a 10 per cent
// margin (`test/coldOpen/coneGrade.test.ts` holds them by the engine's own arithmetic): scaled so that measure * 2.6175 * 1.1 = .5, in three
// directions the grade leaves warm (orange 1:.42:.02, 1:.5:.05, and a paler 1:.58:.12 one step before it goes blue).
const shOutRim=vec3<f32>(0.2994,0.1258,0.0060);
const shOutBody=vec3<f32>(0.3026,0.1513,0.0151);
const shOutCore=vec3<f32>(0.3026,0.1513,0.0151);
const shInk=vec3<f32>(0.75,0.38,0.03);
// The fins stand where the lantern's four corner posts stand (the house is turned to the street, so a little off the axes).
const shFinA=vec2<f32>(0.99731,0.07324);
const shFinB=vec2<f32>(-0.07324,0.99731);
fn shHash(p:vec3<f32>)->vec3<f32>{
  let q=vec3<f32>(dot(p,vec3<f32>(127.1,311.7,74.7)),dot(p,vec3<f32>(269.5,183.3,246.1)),dot(p,vec3<f32>(113.5,271.9,124.6)));
  return fract(sin(q)*43758.5453);
}
// A ray (origin e, direction d) against the cone of radius k0+k1*y, taken between lo and hi along the ray: (length inside, where it first is, where it last is).
fn shCone(e:vec3<f32>,d:vec3<f32>,lo:f32,hi:f32,k0:f32,k1:f32)->vec3<f32>{
  if(hi<=lo){return vec3<f32>(0.0);}
  let q=k0+k1*e.y;
  let a=dot(d.xz,d.xz)-k1*k1*d.y*d.y;
  let b=dot(e.xz,d.xz)-k1*d.y*q;
  let c=dot(e.xz,e.xz)-q*q;
  let disc=b*b-a*c;
  if(disc<=0.0){
    return select(vec3<f32>(0.0),vec3<f32>(hi-lo,lo,hi),a<0.0);
  }
  let s=sqrt(disc);
  let w=-(b+select(-s,s,b>=0.0));
  let a2=select(a,select(-0.000001,0.000001,a>=0.0),abs(a)<0.000001);
  let r1=w/a2;
  let r2=c/w;
  let tin=min(r1,r2);
  let tout=max(r1,r2);
  if(a>0.0){
    let n=max(lo,tin);
    let f=min(hi,tout);
    return vec3<f32>(max(0.0,f-n),n,f);
  }
  // A ray steeper than the cone's side is inside everywhere but between the roots.
  let first=max(0.0,min(hi,tin)-lo);
  let second=max(0.0,hi-max(lo,tout));
  return vec3<f32>(first+second,select(max(lo,tout),lo,first>0.0),select(hi,min(hi,tin),second<=0.0));
}
// The length of a ray's path inside a fin: a sheet through the axis (normal n) whose half width is w0+w1*radius, between lo and hi.
fn shFin(e:vec3<f32>,d:vec3<f32>,n:vec2<f32>,lo:f32,hi:f32,k0:f32,k1:f32)->f32{
  let a=dot(n,e.xz);
  let g=dot(n,d.xz);
  let c=0.025+0.02*(k0+k1*e.y);
  let h=0.02*k1*d.y;
  var l=lo;
  var u=hi;
  let m1=g-h;
  let n1=c-a;
  if(m1>0.000001){u=min(u,n1/m1);}else if(m1<-0.000001){l=max(l,n1/m1);}else if(n1<0.0){u=l-1.0;}
  let m2=-g-h;
  let n2=c+a;
  if(m2>0.000001){u=min(u,n2/m2);}else if(m2<-0.000001){l=max(l,n2/m2);}else if(n2<0.0){u=l-1.0;}
  return max(0.0,u-l);
}
// Over, with premultiplied colour.
fn shOver(top:vec4<f32>,under:vec4<f32>)->vec4<f32>{
  return vec4<f32>(top.rgb+under.rgb*(1.0-top.a),top.a+under.a*(1.0-top.a));
}
/*@body*/
let shEye=scene.vEyePosition.xyz-input.vShelter.xyz;
let shP=input.vShelterBox-input.vShelter.xyz;
let shH=input.vShelter.w;
let shTime=material.shelterState.x;
let shWarm=material.shelterState.z;
let shInkOn=step(0.5,material.shelterState.w);
var shAlpha=material.shelterState.y;
var shColour=vec3<f32>(0.0);
{
  let delta=shP-shEye;
  let len=max(length(delta),0.001);
  let ray=delta/len;
  let raw=textureLoad(shelterDepth,vec2<i32>(input.clipPos.xy),0).r;
  let wall=__PROJ__[3].z/(raw-__PROJ__[2].z)*input.clipPos.w*len;
  // The near faces of the box, and the exit clipped to solid depth, as the soft light does.
  let limits=vec3<f32>(8.0,shH*0.74,8.0);
  let offset=shEye+vec3<f32>(0.0,shH*0.56,0.0);
  let entry=(-limits-sign(ray)*offset)/max(abs(ray),vec3<f32>(0.00001));
  let start=max(0.0,max(entry.x,max(entry.y,entry.z)));
  let end=min(wall,len);
  // The cone: radius k0+k1*y from the glass down to the circle on the road, which is where its sheet ends.
  let span=shH+shTop;
  let grow=(__RADIUS__-shR0)/span;
  let k0=shR0+grow*shTop;
  let k1=-grow;
  let invY=1.0/select(ray.y,0.00001,abs(ray.y)<0.00001);
  let ta=(shTop-shEye.y)*invY;
  let tb=(-shH-shEye.y)*invY;
  let lo=max(start,min(ta,tb));
  let hi=min(end,max(ta,tb));
  let outer=shCone(shEye,ray,lo,hi,k0,k1);
  let middle=shCone(shEye,ray,lo,hi,k0*0.72,k1*0.72);
  let core=shCone(shEye,ray,lo,hi,k0*0.4,k1*0.4);
  let finA=shFin(shEye,ray,vec2<f32>(-shFinA.y,shFinA.x),outer.y,outer.z,k0,k1);
  let finB=shFin(shEye,ray,vec2<f32>(-shFinB.y,shFinB.x),outer.y,outer.z,k0,k1);
  // Where each chord stops, in pixels (a hard edge, softened by a pixel).
  let pxO=outer.x/max(fwidth(outer.x),0.00001);
  let pxM=middle.x/max(fwidth(middle.x),0.00001);
  let pxC=core.x/max(fwidth(core.x),0.00001);
  let fA=(finA-2.8)/max(fwidth(finA),0.00001);
  let fB=(finB-2.8)/max(fwidth(finB),0.00001);
  let hit=step(0.0001,outer.x);
  // Is the eye inside the cone? Then the far wall is what is seen.
  let eyeY=clamp(shEye.y,-shH,shTop);
  let inside=(1.0-smoothstep(0.8,1.0,length(shEye.xz)/(k0+k1*eyeY)))*step(-shH,shEye.y)*step(shEye.y,shTop);
  // Painted on the cone's own surface: bands that slide down it, each of the four shafts a little out of step.
  let at=shEye+ray*select(outer.y,outer.z,inside>0.5);
  let down=clamp((shTop-at.y)/span,0.0,1.0);
  let quarter=select(0.0,1.0,dot(at.xz,vec2<f32>(-shFinA.y,shFinA.x))>0.0)+select(0.0,2.0,dot(at.xz,vec2<f32>(-shFinB.y,shFinB.x))>0.0);
  let phase=down*3.0-shTime*0.15+quarter*0.29;
  let edgeW=fwidth(phase)+0.0001;
  let along=fract(phase);
  let band=smoothstep(0.0,edgeW,along)*(1.0-smoothstep(0.24,0.24+edgeW,along));
  let lift=band*(0.12+0.1*shWarm);
  // The body: even density by the chord (a few pixels inside the edge the chord counts as whole, so no ramp shows), three flat tones.
  let chord=max(outer.x,2.4*smoothstep(0.0,3.0,pxO)*hit);
  let blade=max(smoothstep(-0.7,0.7,fA),smoothstep(-0.7,0.7,fB))*hit;
  let toneM=smoothstep(0.0,2.0,pxM)*step(0.0001,middle.x);
  let toneC=smoothstep(0.0,2.0,pxC)*step(0.0001,core.x);
  let cap=mix(0.85,0.35,inside);
  let fill=cap*(1.0-exp(-mix(1.2,0.28,inside)*chord))*mix(0.82,1.0,toneM)*mix(1.0,1.16,toneC)*(1.0-0.55*blade)*(1.0+lift);
  // The picture's grade lifts anything near 1 to white: the tones are low, so they come out as gold.
  let tone=mix(mix(mix(shOutRim,shRim,inside),mix(shOutBody,shBody,inside),toneM),mix(shOutCore,shCore,inside),toneC);
  let paint=tone*(1.0-0.16*blade)*(1.0+0.5*lift)*mix(1.0,0.6,inside);
  // Near, the mist in front of the near end only dims it (at most a third). Far (from 12 m to 34 m to that end) the mist hides it as it
  // hides the town and the red light: gone where the mist in front is thick, glass, star, sparkles, line and all. Where there is no cone, the glass.
  let toGlass=vec3<f32>(0.0,-1.48,0.0)-shEye;
  let reach=clamp(dot(toGlass,ray),0.0,max(0.0,end));
  let nearest=select(reach,outer.y,outer.x>0.0);
  let mfAngles=vec2f(atan2(ray.x,ray.z)*.159154943+.5,asin(clamp(ray.y,-1.,1.))*.318309886+.5);
  let mfIndex=clamp(log2(1.+nearest)/.30-1.,-1.,23.);
  let mfLo=floor(mfIndex);
  let mfData=mix(mistSlice(mfLo,mfAngles),mistSlice(min(23.,mfLo+1.),mfAngles),fract(mfIndex));
  let front=mix(mfData.a,1.,smoothstep(.96,.995,mfData.a));
  let frontC=clamp(front,0.0,1.0);
  let fade=1.0-mix(0.3*frontC,smoothstep(0.16,0.55,frontC),smoothstep(12.0,34.0,nearest));
  var layer=vec4<f32>(paint*fill,fill);
  // The glass: a hard-edged disc in the same tones with a four-pointed star, instead of a soft halo.
  let halo=length(toGlass-reach*ray);
  let metres=max(length(dpdx(ray)),0.00001)*max(reach,0.5);
  let r1=max(0.4,3.2*metres);
  let r2=max(0.78,5.6*metres);
  let seen=smoothstep(0.0,0.2,end-start);
  let glassClip=scene.viewProjection*vec4<f32>(input.vShelter.xyz+vec3<f32>(0.0,-1.48,0.0),1.0);
  let dims=vec2<f32>(textureDimensions(shelterDepth));
  let glassPx=vec2<f32>(glassClip.x/glassClip.w*0.5+0.5,0.5-glassClip.y/glassClip.w*0.5)*dims-input.clipPos.xy;
  let radius=r2/metres;
  let thick=max(1.2,radius*0.16);
  let armH=(1.0-smoothstep(thick*0.5,thick,abs(glassPx.y)))*(1.0-smoothstep(radius*0.9,radius*2.4,abs(glassPx.x)));
  let armV=(1.0-smoothstep(thick*0.5,thick,abs(glassPx.x)))*(1.0-smoothstep(radius*0.9,radius*2.4,abs(glassPx.y)));
  let star=max(armH,armV)*step(0.0,glassClip.w);
  let disc2=(1.0-smoothstep(r2-metres,r2+metres,halo))*seen;
  let disc1=(1.0-smoothstep(r1-metres,r1+metres,halo))*seen;
  let sun=max(disc2,star*seen*0.9);
  let sunTone=mix(mix(mix(shOutRim,shRim,inside),mix(shOutBody,shBody,inside),disc2),mix(shOutCore,shCore,inside),disc1);
  let sunA=sun*mix(mix(0.7,0.85,disc2),1.0,disc1);
  layer=shOver(vec4<f32>(sunTone*sunA,sunA),layer);
  // The ink: a line about two pixels wide in the deep gold on the silhouette and where the cone ends on the road or a wall; a lighter one on the fins' edges and between the tones.
  let hw=mix(1.3,0.8,smoothstep(30.0,200.0,nearest));
  let edge=(1.0-smoothstep(hw-0.5,hw+0.5,pxO*0.3))*hit;
  let ring=(1.0-smoothstep(hw-0.5,hw+0.5,abs(halo-r2)/metres))*step(halo,r2+2.0*metres)*seen;
  let seam=max((1.0-smoothstep(0.6,1.5,pxM*0.7))*step(0.0001,middle.x),(1.0-smoothstep(0.6,1.5,pxC*0.7))*step(0.0001,core.x));
  let fins=max((1.0-smoothstep(0.5,1.4,abs(fA)))*step(0.5,finA),(1.0-smoothstep(0.5,1.4,abs(fB)))*step(0.5,finB))*hit;
  let dark=0.85*max(edge,ring);
  let pale=0.45*max(seam,fins);
  let lineA=max(dark,pale)*shInkOn;
  layer=layer*fade;
  let inked=lineA*fade;
  layer=shOver(vec4<f32>(mix(shOutRim*0.8,shInk,inside)*inked,inked),layer);
  shAlpha*=layer.a;
  shColour=layer.rgb/max(layer.a,0.0001);
}
alpha=shAlpha;
