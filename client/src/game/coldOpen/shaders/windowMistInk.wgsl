/* The Ascent's inked light, laid after the shaft's volume (`wmRigid`: the crossing's own hull; else the window shafts).
   The picture's ink line is a post pass on depth steps, and a shaft writes no depth: so the shaft draws its own.
   The line stands on every edge of the hull (silhouette, long edges, both ends) by its distance to that edge in pixels,
   and where the road or a wall cuts the beam by the chord running out to nothing. It is the game's line colour
   (.16,.17,.22) laid over the beam at .85 coverage, about two pixels wide, just inside the beam's edge: the red ends at it. */
// The game's line colour as it looks where the post pass multiplies it in: dark navy, near black (laid plain over the picture it would read pale).
let wmInkColour=vec3<f32>(0.16,0.17,0.22)*0.3;
let wmEdgeU=abs(wmP.x)/wmR.x;
let wmEdgeV=abs(wmP.y)/wmR.y;
let wmEdgeEnd=min(wmP.z,32.0-wmP.z);
let wmEdgeD=select(min(1.0-min(wmEdgeU,wmEdgeV),wmEdgeEnd/16.0),1.0-max(wmEdgeU,wmEdgeV),wmEdgeEnd<0.02);
let wmEdgePx=wmEdgeD/max(fwidth(wmEdgeD),0.00001);
let wmChordPx=wmLength/max(fwidth(wmLength),0.00001);
let wmInkOn=wmRigid || material.windowInk>0.5;
// Two pixels wide, a little thinner far away.
let wmInkHalf=mix(1.0,0.6,smoothstep(30.0,200.0,wmDistance));
let wmInkEdge=(1.0-smoothstep(wmInkHalf-0.5,wmInkHalf+0.5,wmEdgePx))*smoothstep(-0.004,0.002,wmZ*input.clipPos.w-1.0);
// Where the road (or a wall) cuts the far end off, the beam's own footprint is the line.
let wmInkCut=select(0.0,(1.0-smoothstep(wmInkHalf-0.5,wmInkHalf+0.5,wmChordPx))*step(0.0001,wmLength),wmCross && wmSkip>0.0);
var wmFill=wmOpacity;
if(wmRigid){
  // An even volume: the chord through the hull over the beam's full width, so a side view of any beam at any distance is the same.
  let eyeR=vec2<f32>(0.94,1.12)+vec2<f32>(0.235,0.13)*input.vShaftEye.z;
  let eyeU=max(abs(input.vShaftEye.x)/eyeR.x,abs(input.vShaftEye.y)/eyeR.y);
  let inBeam=(1.0-smoothstep(0.82,1.0,eyeU))*step(0.0,input.vShaftEye.z)*step(input.vShaftEye.z,32.0);
  let full=max(input.vShaft.w,1.0);
  // The red ends at the line: within a few pixels of the hull's edge the chord counts as the full width.
  let chord=max(wmLength*wmDistance/max(wmLen,0.001),full*smoothstep(0.0,3.0,wmChordPx));
  // Gently thinner towards the far end (x1 at the source, x.6 at the end), by the chord's middle.
  let along=mix(1.0,0.6,clamp((wmP.z+wmDir.z*(wmSkip+0.5*wmLength))/32.0,0.0,1.0));
  let tau=0.223*chord/full*along*material.crossLight;
  // The eye of the beam stays seen; inside the beam only as far as it must.
  let clear=select(1.0,smoothstep(3.6,mix(4.4,6.5,inBeam),wmGap),wmGaze);
  wmFill=material.streetReveal*clear*mix(1.0,0.72,inBeam)*min(0.24,1.0-exp(-tau));
}
// Near, the mist in front only dims the light, smoothly: the beam keeps at least 70 % of its strength, the window shafts 40 %.
// Far (from 12 m to 34 m to the light's near end) the mist hides it as it hides the town: gone where the mist in front is thick, line and all.
let wmFar=smoothstep(12.0,34.0,mfNear);
let wmFrontC=clamp(wmFront,0.0,1.0);
// A new kind's beam (`windowSee`) is never hidden below three fifths: its footprint is read on the road, and its beam shows where it comes from.
let wmFade=max(1.0-mix(wmMistTake*wmFrontC,smoothstep(0.16,0.55,wmFrontC),wmFar),0.6*material.windowSee);
let wmLineFade=select(mix(1.0,wmFade,wmFar),wmFade,wmFadeLines);
let wmFillF=wmFill*wmFade;
let wmLineA=0.85*max(wmInkEdge,wmInkCut)*select(0.0,1.0,wmInkOn)*min(1.0,wmWeight*2.0)*material.streetReveal*wmLineFade;
let wmShown=wmLineA+wmFillF*(1.0-wmLineA);
let wmInkMix=select(0.0,wmLineA/wmShown,wmShown>0.0001);
alpha=wmShown;
