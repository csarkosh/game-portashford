/* What stands behind a red window's glass in play (`playRed.ts`): its backing, curtain or blind, spliced after the dark windows into every
   surface but a sign's (`townMaterial.ts`). A window's surfaces all carry its night code, so the whole window is chosen at once, by the same
   red key its pane carries (`redKeyOf` in `windowNight.ts`): a never-lit window by the rank its code carries; a window lit in play (a night
   code, a glow above 0 and at most __WINDOW_GLOW_MAX__) by its on-step's group of __LIT_GROUP__. Its place in its kind (`redPlace`) under the share (`townRed.x`)
   makes it red, as its pane is, from the same moment of dusk: a steady red at __BACK_SHARE__ of the gain, which shows only where the glass lets
   it. Off (and not run) in a film or the cold open (they light the backings by their own rules), and while the share is 0. */
if(material.townRed.x>0.0&&material.townWindowLight.w<=0.0&&tsLayer>=0&&tsWearV.z>__NIGHT_FROM__&&tsWearV.z<__DARK_TO__){
let bzc=round(tsWearV.z);
var bkey=-1.0;var bq=1.0;
if(bzc>__DARK_FROM__){bkey=bzc-__DARK_BASE__;bq=(bkey+0.5)/__DARK_RANKS__;}
else if(tsSurf.w>0.001&&tsSurf.w<=__WINDOW_GLOW_MAX__){let bp=floor(floor((bzc-__NIGHT_BASE__)/__OFF_STEPS__)/__LIT_GROUP__);bkey=__DARK_RANKS__+bp;bq=(bp+0.5)/__LIT_KEYS__;}
if(bkey>=0.0&&bq<material.townRed.x){
let bon=smoothstep(0.0,0.12,(1.0-material.townDay)-(0.3+0.35*fract(bkey*0.618)));
townGlowC=mix(townGlowC,TOWN_RED_COLOUR*(material.townRed.y*__BACK_SHARE__),bon);
}
}
