/* The Ascent's memories: a figure or a prop as a drawn silhouette, in ink and shadow, never a likeness.
   One body for every draw (the people's skinned parts, the props' boxes, the ground's shadows). `memoryParts.ts` puts four names before it:
   mmShown (0 to 1, the fade), mmTime (seconds, the clock the band rides), mmAxis (a figure's upright axis in the world), mmEdge (1 for a prop or a shadow,
   whose contour is the edge of each face by its uv; 0 for a figure, whose contour is where its skin is nearly edge-on to the eye).
   The wash is flat in two tones, split hard (a pixel soft) by a fixed light from above the lantern; the contour is the game's ink.
   The one thing that moves is the band: a slow lift of brightness that rises through the figure, 0.35 Hz and a tenth of its brightness. */
// They stand only in the Ascent's light, whose canvas filter (sepia, saturation, brightness: `walkView.ts`) lifts every tone and turns it warm: these are
// dark and saturated in the scene so that on screen the lit tone is a warm brown, the shadow a warm dark, both well under the mist, and the ink darker still.
let mmLight=vec3<f32>(0.06,0.013,0.002);
let mmDark=vec3<f32>(0.014,0.0035,0.0007);
let mmInk=vec3<f32>(0.003,0.0012,0.0006);
let mmToLamp=normalize(vec3<f32>(0.45,0.8,0.35));
let mmN=normalize(input.worldNormal);
let mmV=normalize(scene.vEyePosition.xyz-input.worldPos);
// The wash is split on a smoothed normal: the skin's own is crumpled by the cloth, and a split of that is speckle. A figure's is turned part of the way
// round its own upright axis (the instance's origin), so the light falls on one side of the body in one piece.
let mmRadial=input.worldPos.xz-mmAxis.xz;
let mmAround=vec3<f32>(mmRadial.x/max(length(mmRadial),0.001)*length(mmN.xz),mmN.y,mmRadial.y/max(length(mmRadial),0.001)*length(mmN.xz));
let mmNL=dot(normalize(mix(mmN,mmAround,0.6*(1.0-mmEdge))),mmToLamp);
let mmSoft=max(fwidth(mmNL),0.002);
let mmSplit=smoothstep(0.15-mmSoft,0.15+mmSoft,mmNL);
// The band: the brightness' rise through a body, by height, a tenth either way.
let mmBand=1.0+0.1*sin(6.2832*(input.worldPos.y*0.9-mmTime*0.35));
// A figure's contour: where its skin is within about 30 degrees of edge-on to the eye (a rim above 0.48, so |n.v| under 0.52): a band that is a few
// pixels wide at three metres on a body, and wider where the cloth folds, which the looks of rounds 3 and 4 chose over a thinner line.
let mmRim=1.0-abs(dot(mmN,mmV));
let mmRimSoft=max(fwidth(mmRim),0.002);
let mmRimInk=smoothstep(0.48-mmRimSoft,0.48+mmRimSoft,mmRim);
// A prop's contour: its faces' edges, and a shadow's or a disc's rim, by the distance in pixels to them. The uv of a face runs 0 to 1 across it; a shadow's
// is its unit circle moved 4 along u, a disc's moved 8 (mmCode 0, 1, 2).
let mmCode=select(select(0.0,1.0,input.uv.x>2.5),2.0,input.uv.x>6.0)*mmEdge;
let mmUv=input.uv-vec2<f32>(select(select(0.0,4.0,mmCode>0.5),8.0,mmCode>1.5),0.0);
let mmRadius=length(mmUv);
let mmRoundPx=(1.0-mmRadius)/max(fwidth(mmRadius),0.00001);
let mmBoxPx=min(min(mmUv.x,1.0-mmUv.x)/max(fwidth(mmUv.x),0.00001),min(mmUv.y,1.0-mmUv.y)/max(fwidth(mmUv.y),0.00001));
let mmEdgePx=select(mmBoxPx,mmRoundPx,mmCode>0.5);
let mmEdgeInk=(1.0-smoothstep(1.0,2.0,mmEdgePx))*mmEdge;
let mmInkOn=max(mmRimInk*(1.0-mmEdge),mmEdgeInk);
let mmShadow=select(0.0,1.0,mmCode>0.5 && mmCode<1.5);
// A shadow is the dark tone alone, half as strong as a wash; a wash is .82; the contour is .95 of the ink.
let mmColour=mix((mmDark+(mmLight-mmDark)*mmSplit*(1.0-mmShadow))*mix(mmBand,1.0,mmShadow),mmInk,mmInkOn);
let mmAlpha=mmShown*mix(mix(0.92,0.5,mmShadow),0.97,mmInkOn);
