/* Before the lights, after the vehicle's plugin has made the glass's colour and alpha: the cabin behind the pane, read from the kept frame,
   blurred by how far behind the glass each place is (sharp at the pane, soft from __BLUR_FROM__ m, whole by __BLUR_FULL__ m: a cabin's
   distances, `carGlass.ts`), with the shops' taps, glow and haze (`townBlur.ts`). A read counts by how soft the place it lands on is, and not at all in front of the pane's own plane (the
   body, the pillars). */
carGlassA=clamp(alpha,0.0,1.0);
let cgZp=__P__[3].z/(input.clipPos.z-__P__[2].z);
let cgGx=dpdx(cgZp);let cgGy=dpdy(cgZp);
let cgDims=vec2<f32>(textureDimensions(carKept));
let cgMax=vec2<i32>(cgDims)-vec2<i32>(1,1);
let cgHere=input.clipPos.xy;
let cgCentre=textureSampleLevel(carKept,carKeptSmp,cgHere/cgDims,0.0).rgb;
let cgZb=__P__[3].z/(textureLoad(carKeptDepth,clamp(vec2<i32>(cgHere),vec2<i32>(0,0),cgMax),0).r-__P__[2].z);
// Metres into the cabin, square to the pane, a metre of view distance behind it.
let cgToEye=scene.vEyePosition.xyz-input.worldPos;
let cgRayLen=length(cgToEye);
let cgIn=cgRayLen/max(cgZp,0.001)*abs(dot(N,cgToEye/max(cgRayLen,0.001)));
let cgDeep=max(0.0,(cgZb-cgZp)*cgIn);
let cgK=smoothstep(__BLUR_FROM__,__BLUR_FULL__,cgDeep);
// What is hidden of the lines: none at the glass, all of them by __LINE_FULL__ m, lighter by degrees between.
carHide=pow(smoothstep(__BLUR_FROM__,__LINE_FULL__,cgDeep),__LINE_EASE__);
// The disc's radius in the frame's pixels: the blur's metres at the place read, through the frame's own lens.
let cgFocal=abs(__P__[1].y)*cgDims.y*0.5;
let cgR=min(__BLUR_MAX_PX__,__BLUR_M__*cgK*cgFocal/max(cgZb,0.2));
var cgSum=vec3<f32>(0.0,0.0,0.0);var cgW=0.0;
let cgTurn=carBlurTurn(cgHere,__TURN_CLOCK__)*6.2831853;
for(var cgI:i32=0;cgI<__TAPS__;cgI++){
let cgF=(f32(cgI)+0.5)/__TAPS_F__;
let cgA=f32(cgI)*2.3999632+cgTurn;
let cgOff=vec2<f32>(cos(cgA),sin(cgA))*sqrt(cgF)*cgR;
let cgQ=cgHere+cgOff;
let cgZq=__P__[3].z/(textureLoad(carKeptDepth,clamp(vec2<i32>(cgQ),vec2<i32>(0,0),cgMax),0).r-__P__[2].z);
let cgBehind=(cgZq-(cgZp+cgGx*cgOff.x+cgGy*cgOff.y))*cgIn;
let cgWq=step(0.03,cgBehind)*max(0.04,smoothstep(__BLUR_FROM__,__BLUR_FULL__,cgBehind));
cgSum+=textureSampleLevel(carKept,carKeptSmp,cgQ/cgDims,0.0).rgb*cgWq;cgW+=cgWq;
}
var cgRoom=cgCentre;
if(cgW>0.001){cgRoom=mix(cgCentre,cgSum/cgW,cgK);}
// The low tier reads the display's colour, not the chain's linear one: lifted as the shops' is.
if(__LOW__>0.5){cgRoom=mix(cgRoom,pow(max(cgRoom,vec3<f32>(0.0,0.0,0.0)),vec3<f32>(__ROOM_GAMMA_LOW__))*__ROOM_GAIN_LOW__,cgK);}
// What is lit out of focus glows a little, by its own brightness, as the shops' rooms do.
let cgLum=dot(cgRoom,vec3<f32>(0.2126,0.7152,0.0722));
cgRoom=cgRoom*(1.0+__GLOW__*cgK);
cgRoom=mix(cgRoom,__HAZE__*clamp(cgLum*__HAZE_BY__,0.0,1.0),__HAZE_SHARE__*cgK);
// The dark's floor: a read darker than it is lifted to its square root's share, so a night's riders show faintly and a day's cabin is untouched.
cgRoom=max(cgRoom,sqrt(max(cgRoom,vec3<f32>(0.0,0.0,0.0)))*__NIGHT_FLOOR__);
carBehindC=cgRoom;
