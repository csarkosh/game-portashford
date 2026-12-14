/* The glass of a red window (`playRed.ts`), spliced at the end of a plain pane's glass (`townMaterial.ts`, `townAlphaCode`). The glass laid over
   a red backing at its own cover, with the sky's reflection and its film, is what turned the red pink (and the films' palette pulled that
   paler red toward its navy): so a red window's glass is lit the same red, at __PANE_COVER__ of cover, in place of what it would reflect.

   A window's pane carries its window's red key in its seed (`RANKED_SEED` + key + 1 steps of the packed seed's __SEED_STEPS__ths,
   `buildingKit.ts`, `pane`; `redKeyOf` in `windowNight.ts`): a never-lit window's rank, 0 to __DARK_RANKS__ - 1, or a lit window's on-step group
   after them, so the glass knows which window it is in; and its own hash in its glass's two tilts (each window's is its own).

   - **In a film or the cold open** (`townWindowLight.w` above 0, and `townRed.w` 1) the glass is red when its backing is: a never-lit window by its rank under the
     dark share (`townDarkWindows.wgsl`, the scene's circle and its taper included), a lit window by its on-step under the steps the scene keeps
     (`townWindowLight.wgsl`). Steady, at __FILM_PANE__ of the film's gain, in the film's colour.
   - **In play** (`townRed.x`, the share, above 0) a window is red when its place in its kind (`redPlace`) is under the share, lit as the night
     comes on (each key at its own moment of dusk), and its light breathes (`townRedBreath`).

   Either way an inked edge of dark red runs round the inside of the frame, uneven as a drawn line (creeping in as the light dims, in play),
   so the finish's own outline of the frame sits on a dark band and not on the bright red. */
if(tsSeed>=__RANKED_SEED__&&tsSeed<__RANKED_TOP__){
let rk=round((tsSeed-__RANKED_SEED__)*__SEED_STEPS__)-1.0;
let rdark=rk<__DARK_RANKS__-0.5;
let rq=select((rk-__DARK_RANKS__+0.5)/__LIT_KEYS__,(rk+0.5)/__DARK_RANKS__,rdark);
let rh=fract(abs(input.vTownWear.z)*1013.0+abs(input.vTownWear.w)*1531.0);
var ron=0.0;var rgain=0.0;var rbreath=false;
if(material.townWindowLight.w>0.0&&material.townRed.w>0.5){
let rd=length(input.worldPos.xz-material.townKeepAt.xy);
let rtaper=smoothstep(material.townKeepAt.z-__KEEP_TAPER__,material.townKeepAt.z,rd);
if(rdark){let rdsh=select(material.townOtherLight.w,mix(material.townKeepAt.w,material.townOtherLight.w,rtaper),material.townKeepAt.z>0.0);if(material.townOtherLight.w>0.0&&rq<rdsh){ron=1.0;}}
else{let rkt=select(material.townKeep.y,mix(__LIT_SPREAD__,material.townKeep.y,rtaper),material.townKeepAt.z>0.0);if((rk-__DARK_RANKS__)*2.0+0.5<rkt){ron=1.0;}}
rgain=material.townWindowLight.w*__FILM_PANE__;
}else if(material.townRed.x>0.0&&rq<material.townRed.x){
ron=smoothstep(0.0,0.12,(1.0-material.townDay)-(0.3+0.35*fract(rk*0.618)));
rgain=material.townRed.y;rbreath=true;
}
if(ron>0.0){
let rcol=select(TOWN_RED_COLOUR,material.townWindowLight.xyz,material.townWindowLight.w>0.0);
let rt=__CLOCK__;
var rlv=vec2<f32>(1.0,0.3);
if(rbreath){rlv=townRedBreath(rh,rt);}
let rpw=max(input.vTownWear.y,0.05);let rph=max(input.vTownWear.x,0.05);
let rpx=clamp(input.uv.x,0.0,1.0)*rpw;let rpy=clamp(input.uv.y,0.0,1.0)*rph;
let re=min(min(rpx,rpw-rpx),min(rpy,rph-rpy));
let rwob=townValue(vec3<f32>(rpx*7.0,rpy*7.0,rh*31.0))-0.5;
let rband=0.025+0.16*rlv.y;
let rink=1.0-smoothstep(rband*0.55,rband,re+0.02*rwob);
var rlit=rlv.x*mix(1.0,0.1,rink);
townGlowC=rcol*(rgain*rlit*ron);townGlassC=vec3<f32>(0.0,0.0,0.0);townGlassA=1.0;alpha=mix(alpha,__PANE_COVER__,ron);
}
}
