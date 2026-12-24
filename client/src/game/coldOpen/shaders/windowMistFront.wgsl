// How much of the mist lies between the eye and the near end of the beam's visible stretch (0 where the eye is in the beam).
let mfRay=(input.worldPos-scene.vEyePosition.xyz)/max(wmDistance,0.001);
let mfNear=select(wmDistance,wmDistance*clamp(1.0-(wmSkip+wmLength)/max(wmLen,0.001),0.0,1.0),wmCross);
let mfAngles=vec2f(atan2(mfRay.x,mfRay.z)*.159154943+.5,asin(clamp(mfRay.y,-1.,1.))*.318309886+.5);
let mfIndex=clamp(log2(1.+mfNear)/.30-1.,-1.,23.);
let mfLo=floor(mfIndex);
let mfData=mix(mistSlice(mfLo,mfAngles),mistSlice(min(23.,mfLo+1.),mfAngles),fract(mfIndex));
let wmFront=mix(mfData.a,1.,smoothstep(.96,.995,mfData.a));
