/* The Ascent's safe light, the motes: slow gold and white specks rising through the shaft and the lit air round the lantern, like dust in a sunbeam.
   One card an instance, every lantern's worth in one draw (`shelterMotes.ts`). Nothing is written per frame but two vectors: the lantern the motes
   stand at (`moteLamp`: x, the ground's y, z, the lantern's height over the ground) and the state (`moteState`: the clock, how much of them is
   drawn, 1 where reduced flashing holds them still). Each instance's four floats ride in its matrix's first column: three hash seeds and the kind
   (0 a speck, 1 a four-pointed glint). Where one is, how fast it rises, how it sways and when it shines are all functions of its seeds and the clock.
   The file has two parts, the vertex stage's (its body's end) and the fragment stage's, told apart by the two marker comments below. */
/*@vertex*/
let mtSeed=finalWorld[0];
let mtLamp=material.moteLamp;
let mtTime=material.moteState.x;
let mtLive=material.moteState.y;
let mtStill=step(0.5,material.moteState.z);
let mtGlint=step(0.5,mtSeed.w);
// It rises at 0.15 to 0.4 m/s through 6 m, and starts again, unseen, at the foot: a still scatter when the clock is held.
let mtSpeed=0.15+0.25*mtSeed.y;
let mtPhase=fract(mtSeed.x+(1.0-mtStill)*mtTime*mtSpeed/6.0);
let mtY=mtPhase*6.0;
// The light's radius at that height: the cone's, from the road up to the lantern, then the narrow shaft above it.
let mtLantern=max(mtLamp.w,3.0);
let mtReach=mix(6.0,1.1,smoothstep(0.0,mtLantern,mtY));
let mtFrac=sqrt(fract(mtSeed.y*13.7+mtSeed.z*5.3));
let mtAngle=6.2831853*mtSeed.z;
let mtSway=(1.0-mtStill)*vec2<f32>(sin(mtTime*0.37+mtSeed.x*40.0),cos(mtTime*0.29+mtSeed.y*40.0))*0.22;
let mtOffset=vec2<f32>(cos(mtAngle),sin(mtAngle))*mtFrac*(mtReach-0.25)+mtSway;
let mtCentre=vec3<f32>(mtLamp.x+mtOffset.x,mtLamp.y+mtY,mtLamp.z+mtOffset.y);
// A card that always faces the eye.
let mtRight=vec3<f32>(scene.view[0][0],scene.view[1][0],scene.view[2][0]);
let mtUp=vec3<f32>(scene.view[0][1],scene.view[1][1],scene.view[2][1]);
let mtEyeAt=scene.vEyePosition.xyz;
let mtDistance=length(mtCentre-mtEyeAt);
let mtSize=mix(0.055,0.3,mtGlint)*(0.75+0.5*mtSeed.z);
let mtCorner=mtCentre+(mtRight*position.x+mtUp*position.y)*mtSize;
out.clipPos=select(vec4<f32>(2.0,2.0,2.0,1.0),scene.viewProjection*vec4<f32>(mtCorner,1.0),mtLive>0.0);
// The air has nothing to add to a speck of light: it is handed a point two metres out along the ray.
out.worldPos=mtEyeAt+normalize(mtCorner-mtEyeAt)*2.0;
let mtLife=smoothstep(0.0,0.12,mtPhase)*(1.0-smoothstep(0.82,1.0,mtPhase));
let mtEdge=1.0-smoothstep(0.6,1.0,mtFrac);
let mtNear=1.0-smoothstep(24.0,44.0,mtDistance);
// A glint brightens and fades over two to four seconds (held half bright when still).
let mtShine=0.5+0.5*sin(6.2831853*mtTime/(2.0+2.0*mtSeed.z)+mtSeed.x*60.0);
let mtGlow=mix(1.0,mix(smoothstep(0.08,0.95,mtShine),0.6,mtStill),mtGlint);
out.vMote=vec4<f32>(position.x,position.y,mtLive*mtLife*mtEdge*mtNear*mtGlow,mtGlint);
/*@fragment*/
let mtC=input.vMote.xy;
let mtR=length(mtC);
// Driven past white, as the cone's tones are (the night's grade).
let mtWhite=vec3<f32>(3.5,3.3,2.5);
let mtGold=vec3<f32>(3.0,2.2,0.8);
let mtDeep=vec3<f32>(1.8,1.0,0.12);
var mtColour=mtGold;
var mtOpacity=0.0;
if(input.vMote.w<0.5){
  // A speck: a hard bright centre, a ring of deeper gold that holds it against a bright air, and a soft rim.
  let core=1.0-smoothstep(0.2,0.3,mtR);
  let ring=(1.0-smoothstep(0.4,0.5,mtR))*(1.0-core);
  let rim=(1.0-smoothstep(0.5,1.0,mtR))*0.3;
  mtColour=mix(mix(mtGold,mtDeep,ring),mtWhite,core);
  mtOpacity=max(core,max(ring*0.85,rim));
}else{
  // A glint: four thin points and a bright heart.
  let across=abs(mtC);
  let arms=max((1.0-smoothstep(0.03,0.1,across.y))*(1.0-smoothstep(0.35,1.0,across.x)),(1.0-smoothstep(0.03,0.1,across.x))*(1.0-smoothstep(0.35,1.0,across.y)));
  let heart=1.0-smoothstep(0.08,0.16,mtR);
  mtColour=mix(mtDeep,mtWhite,heart);
  mtOpacity=max(arms*0.9,heart);
}
alpha=mtOpacity*input.vMote.z;
