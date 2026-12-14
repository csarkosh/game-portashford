/* The red windows of play (`playRed.ts`): how every red window's light breathes, added to the town's definitions (`townMaterial.ts`,
   `townDefinitions`). `t` is the engine's wing clock (seconds, wrapped every __WRAP__ s, already in the frame's block, so nothing more is
   uploaded a frame); every wave makes a whole number of cycles in the wrap, so the wrap never shows. `h` is the window's own hash, 0 to 1.
   `townRedBreath` gives, in x, how much of the window's red is lit, and in y how far the ink at its edge has crept in (0 to 1): a heartbeat
   of 20 to 40 beats in the wrap (one every 7 to 15 s), two beats close together and then a sink, by a depth that itself swells and
   ebbs over a minute or two, down to 0.08 of the red at its deepest (the tone map holds a bright red flat, so a shallower sink is not
   seen: 0.45 of it showed as a tenth on the rig). */
const TOWN_RED_COLOUR:vec3<f32>=vec3<f32>(__RED_R__,__RED_G__,__RED_B__);
fn townRedWave(t:f32,n:f32,ph:f32)->f32{return 0.5+0.5*sin(6.2831853*(t*n/__WRAP__+ph));}
fn townRedBeat(p:f32,at:f32,w:f32)->f32{let d=(p-at)/w;return exp(-d*d);}
fn townRedBreath(h:f32,t:f32)->vec2<f32>{
let n=floor(20.0+h*21.0);
let p=fract(t*n/__WRAP__+h*7.0);
let depth=0.6+0.4*townRedWave(t,floor(3.0+h*4.0),h*3.0);
let b=clamp(townRedBeat(p,0.12,0.07)+0.65*townRedBeat(p,0.3,0.08),0.0,1.0);
return vec2<f32>(1.0-depth*0.92*(1.0-b),clamp((1.0-b)*depth,0.0,1.0));
}
