/* The glass of a red window (`playRed.ts`), spliced at the end of a plain pane's glass (`townMaterial.ts`, `townAlphaCode`). The glass laid over
   a red backing at its own cover, with the sky's reflection and its film, is what turned the red pink (and the films' palette pulled that
   paler red toward its navy): so a red window's glass is lit the same red, at __PANE_COVER__ of cover, in place of what it would reflect.

   A window's pane carries its window's red key in its seed (`RANKED_SEED` + key + 1 steps of the packed seed's __SEED_STEPS__ths,
   `buildingKit.ts`, `pane`; `redKeyOf` in `windowNight.ts`): a never-lit window's rank, 0 to __DARK_RANKS__ - 1, or a lit window's on-step group
   after them, so the glass knows which window it is in; and its own hash in its glass's two tilts (each window's is its own).

   - **In a film or the cold open** (`townWindowLight.w` above 0) the glass is red when its backing is: a never-lit window by its rank under the
     dark share (`townDarkWindows.wgsl`, the scene's circle and its taper included), a lit window by its on-step under the steps the scene keeps
     (`townWindowLight.wgsl`). Steady, at __FILM_PANE__ of the film's gain, in the film's colour.
*/
if(material.townWindowLight.w>0.0&&tsSeed>=__RANKED_SEED__&&tsSeed<__RANKED_TOP__){
let rk=round((tsSeed-__RANKED_SEED__)*__SEED_STEPS__)-1.0;
let rdark=rk<__DARK_RANKS__-0.5;
let rq=select((rk-__DARK_RANKS__+0.5)/__LIT_KEYS__,(rk+0.5)/__DARK_RANKS__,rdark);
let rh=fract(abs(input.vTownWear.z)*1013.0+abs(input.vTownWear.w)*1531.0);
var ron=0.0;

let rd=length(input.worldPos.xz-material.townKeepAt.xy);
let rtaper=smoothstep(material.townKeepAt.z-__KEEP_TAPER__,material.townKeepAt.z,rd);
if(rdark){let rdsh=select(material.townOtherLight.w,mix(material.townKeepAt.w,material.townOtherLight.w,rtaper),material.townKeepAt.z>0.0);if(material.townOtherLight.w>0.0&&rq<rdsh){ron=1.0;}}
else{let rkt=select(material.townKeep.y,mix(__LIT_SPREAD__,material.townKeep.y,rtaper),material.townKeepAt.z>0.0);if((rk-__DARK_RANKS__)*2.0+0.5<rkt){ron=1.0;}}
let rgain=material.townWindowLight.w*__FILM_PANE__;
if(ron>0.0){
let rcol=material.townWindowLight.xyz;
let rpw=max(input.vTownWear.y,0.05);let rph=max(input.vTownWear.x,0.05);
let rpx=clamp(input.uv.x,0.0,1.0)*rpw;let rpy=clamp(input.uv.y,0.0,1.0)*rph;
let re=min(min(rpx,rpw-rpx),min(rpy,rph-rpy));
let rwob=townValue(vec3<f32>(rpx*7.0,rpy*7.0,rh*31.0))-0.5;
let rband=0.073;
let rink=1.0-smoothstep(rband*0.55,rband,re+0.02*rwob);
var rlit=mix(1.0,0.1,rink);
townGlowC=rcol*(rgain*rlit*ron);townGlassC=vec3<f32>(0.0,0.0,0.0);townGlassA=1.0;alpha=mix(alpha,__PANE_COVER__,ron);
}
}
