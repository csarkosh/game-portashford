fn fogSlice(i:f32,angles:vec2f)->vec4f {
  let k=max(0.,i);
  let tile=vec2f(k-4.*floor(k*.25),floor(k*.25));
  let inset=.5/vec2f(__WIDTH__,__HEIGHT__);
  let uv=(tile+clamp(angles,inset,vec2f(1.)-inset))/vec2f(4.,6.);
  let v=textureSampleLevel(fogIntegral,fogLinear,uv,0.);
  return select(vec4f(0.),vec4f(v.rgb*v.rgb,v.a),i>=0.);
}
// How far along a ray the mist's opacity first reaches `level`: a search over the 24 slices (opacity only grows with distance), then a straight line inside the slice. A very large number if it never does.
fn fogReach(level:f32,angles:vec2f)->f32 {
  if(fogSlice(23.,angles).a<level){return 1000000.;}
  var lo=0;
  var hi=23;
  for(var i=0;i<5;i++){
    let mid=(lo+hi)/2;
    if(fogSlice(f32(mid),angles).a>=level){hi=mid;}else{lo=mid+1;}
  }
  let near=select(0.,fogSlice(f32(hi-1),angles).a,hi>0);
  let farOf=exp2(f32(hi+1)*.30)-1.;
  let nearOf=select(0.,exp2(f32(hi)*.30)-1.,hi>0);
  return mix(nearOf,farOf,clamp((level-near)/max(fogSlice(f32(hi),angles).a-near,.0001),0.,1.));
}
/*@body*/
let fogVector=input.worldPos-scene.vEyePosition.xyz;
let fogRay=normalize(fogVector);
let fogAngles=vec2f(atan2(fogRay.x,fogRay.z)*.159154943+.5,asin(clamp(fogRay.y,-1.,1.))*.318309886+.5);
let fogRaw=textureLoad(fogDepth,vec2i(input.clipPos.xy),0).r;
let fogZ=__PROJ__[3].z/(fogRaw-__PROJ__[2].z);
var fogDistance=length(fogVector)*input.clipPos.w*fogZ;
// Harbour water is translucent and isn't in the opaque depth copy.
if(fogRay.y<-.0001 && scene.vEyePosition.y>.16){
  fogDistance=min(fogDistance,(.16-scene.vEyePosition.y)/fogRay.y);
}
let fogIndex=clamp(log2(1.+max(0.,fogDistance))/.30-1.,-1.,23.);
let fogLo=floor(fogIndex);
let fogData=mix(fogSlice(fogLo,fogAngles),fogSlice(min(23.,fogLo+1.),fogAngles),fract(fogIndex));
let fogColour=fogData.rgb/max(.0001,fogData.a);
// A very bright shaft must not survive quantisation of the final percent.
let fogA=mix(fogData.a,1.,smoothstep(.96,.995,fogData.a));
let fogOpacity=material.fogReveal*fogA;

// ---- the mist as an ink wash ----
// Derivatives first, in uniform flow: how fast the opacity and the colour's brightness change across the screen.
let fogLum=max(dot(fogColour,vec3f(.2126,.7152,.0722)),.00005);
// Cold navy mist and the warm kind (a lantern's gold, a lamp's amber) are told apart by their hue, so each is posterised against its own scale.
let fogRest=material.fogRest;
let fogWarm=max(smoothstep(.45,1.2,fogColour.r/max(fogColour.b,.0001)),fogRest);
let fogScale=mix(1.,7.,fogWarm);
let fogLv=log2(fogLum/fogScale);
let fogGradA=max(fwidth(fogA),.00002);
let fogGradL=max(fwidth(fogLv),.002);
// Five tones, shadow to light, at four brightness thresholds; their edges softened by about a pixel. Inside a band the wash is not flat: it climbs a little from the band's dark edge to its light one.
let fogBA=smoothstep(__TA__-fogGradL*.75,__TA__+fogGradL*.75,fogLv);
let fogB1=smoothstep(__T1__-fogGradL*.75,__T1__+fogGradL*.75,fogLv);
let fogBB=smoothstep(__TB__-fogGradL*.75,__TB__+fogGradL*.75,fogLv);
let fogB2=smoothstep(__T2__-fogGradL*.75,__T2__+fogGradL*.75,fogLv);
let fogBanded=__L0__+(__L1__-__L0__)*fogBA+(__L2__-__L1__)*fogB1+(__L3__-__L2__)*fogBB+(__L4__-__L3__)*fogB2;
let fogInBand=fract((fogLv-__TA__)/(__T1__-__TA__))-.5;
// Thickness: a pale rim just inside the contour, deeper and darker toward the core.
let fogDepth01=smoothstep(__LEVEL__,.97,fogA);
let fogRim=exp(-pow((fogA-__LEVEL__-.05)/.13,2.));
let fogThick=1.+.2*fogRim-.12*fogDepth01;
// At rest (`fogRest`, the Ascent's light) the mist is lifted to a bright gold-white, in the same bands.
let fogToneLum=mix(1.,15.,fogWarm)*fogBanded*(1.+.2*fogInBand*select(1.,0.,fogLv<__TA__-.54||fogLv>__T2__+.54))*fogThick*(1.+.5*fogRest);
let fogGold=vec3f(1.,.93,.5)/dot(vec3f(1.,.93,.5),vec3f(.2126,.7152,.0722));
let fogTone=mix(fogColour/fogLum,fogGold,fogRest)*fogToneLum;
// The silhouette is a shape, not a gradient: part cel, part soft, steepened across the contour.
let fogCel=smoothstep(__LEVEL__-.16,__LEVEL__+.16,fogA);
let fogShape=material.fogReveal*mix(fogA,fogCel,.65);
// Ink lines: an isoline of the opacity (the silhouette, about two pixels wide) and a lighter one where the tone changes.
let fogSilPx=abs(fogA-__LEVEL__)/fogGradA;
var fogLine=(1.-smoothstep(.9,1.9,fogSilPx))*smoothstep(.04,.2,fogA);
let fogToneLinePx=min(min(abs(fogLv-__TA__),abs(fogLv-__T1__)),min(abs(fogLv-__TB__),abs(fogLv-__T2__)))/fogGradL;
var fogTonal=(1.-smoothstep(.9,1.9,fogToneLinePx))*smoothstep(.25,.6,fogA);
// Two fainter, thinner contours inside the shape: overlapping puffs are drawn the way the game inks an edge.
let fogInnerPx1=abs(fogA-__INNER1__)/fogGradA;
let fogInnerPx2=abs(fogA-__INNER2__)/fogGradA;
var fogInner=max(.8*(1.-smoothstep(.6,1.5,fogInnerPx1)),.55*(1.-smoothstep(.6,1.5,fogInnerPx2)));
if(fogLine+fogTonal+fogInner>.01){
  // Lines go with distance: gone by 90 m, measured to the mist's own contour (or what stands behind it, if nearer).
  let reach=min(select(1000000.,fogDistance,fogDistance>0.),fogReach(__LEVEL__,fogAngles));
  let away=1.-smoothstep(60.,90.,reach);
  fogLine*=away;
  fogTonal*=away;
  fogInner*=away;
}else{
  fogLine=0.;
  fogTonal=0.;
  fogInner=0.;
}
let fogInk=mix(vec3f(.16,.17,.22)*.3*mix(.12,1.,fogWarm),vec3f(.4,.2,.02),fogRest);
let fogLineA=material.fogReveal*max(max(.85*fogLine,.5*fogTonal),.38*fogInner);

// ---- the still blur: what is seen through the mist is blurred by how much mist is in front of it ----
let fogDims=vec2f(textureDimensions(fogKept));
let fogMax=vec2i(fogDims)-vec2i(1,1);
let fogPix=input.clipPos.xy;
let fogCentre=textureSampleLevel(fogKept,fogKeptSmp,fogPix/fogDims,0.).rgb;
var fogBlurred=fogCentre;
if(fogOpacity>.03){
  let fogR=__RADIUS__*fogDims.y/720.*fogOpacity;
  // The disc is turned by the pixel alone: the same turn every frame, so nothing crawls.
  let fogTurn=fract(52.9829189*fract(dot(fogPix,vec2f(.06711056,.00583715))))*6.2831853;
  var fogSum=vec3f(0.);
  var fogW=0.;
  let fogZb=max(fogZ,.2);
  for(var fogI:i32=0;fogI<__TAPS__;fogI++){
    let fogF=(f32(fogI)+.5)/__TAPSF__;
    let fogT=f32(fogI)*2.3999632+fogTurn;
    let fogQ=fogPix+vec2f(cos(fogT),sin(fogT))*sqrt(fogF)*fogR;
    let fogZq=__PROJ__[3].z/(textureLoad(fogDepth,clamp(vec2i(fogQ),vec2i(0,0),fogMax),0).r-__PROJ__[2].z);
    // A read that lands on something much nearer than this place (a pole in front of the bank) does not smear into it.
    let fogWq=smoothstep(.8,.97,fogZq/fogZb)+.02;
    fogSum+=textureSampleLevel(fogKept,fogKeptSmp,fogQ/fogDims,0.).rgb*fogWq;
    fogW+=fogWq;
  }
  fogBlurred=mix(fogCentre,fogSum/fogW,smoothstep(.03,.12,fogOpacity));
}
// What the mist makes of the pixel: the blurred picture mixed toward the tone, the ink laid over it.
// Near things standing in the mist are never quite hidden: at most four fifths of the pixel is the tone, the rest the blurred picture.
// What lies far behind thick mist is not seen at all: from 12 m to 34 m behind the eye the tone's share rises to the whole pixel, and
// thick mist (opacity past about a half) counts as full, so the town and the sky do not show through a far bank.
let fogBehind=select(1000000.,fogDistance,fogDistance>0.);
let fogFar=smoothstep(12.,34.,fogBehind);
let fogHide=mix(fogShape*.8,clamp(fogShape*1.3,0.,1.),fogFar);
let fogWanted=mix(mix(fogBlurred,fogTone,fogHide),fogInk,fogLineA);
// It covers what is behind it (the pixel is the kept frame's, blurred) where the mist is thick or a line stands; blends over it where thin.
let fogCover=clamp(max(fogShape*4.,fogLineA),0.,1.);
let fogOut=max(vec3f(0.),(fogWanted-fogCentre*(1.-fogCover))/max(fogCover,.0001));
let fogAlpha=fogCover;
alpha=fogAlpha;
