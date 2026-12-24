// A rotating iris on a sphere. Use the eye's local axes so the fibres,
// vessels and pupil travel together as it turns towards the player.
let wo=material.watchOrigin.xyz;
let watchPower=material.watchMood.x;
let watchLock=material.watchMood.y;
let wn=normalize(input.worldPos-wo);
let wView=normalize(scene.vEyePosition.xyz-input.worldPos);
let wAxis=normalize(mix(material.watchAim.xyz,scene.vEyePosition.xyz,watchLock)-wo);
let wRight=normalize(cross(wAxis,vec3<f32>(0.0,1.0,0.0))+vec3<f32>(0.00001,0.0,0.0));
let wUp=cross(wRight,wAxis);
// A short double twitch, with a different onset and direction each time.
// The walk clock stops on pause and stays at zero in reduced motion.
let wTime=material.watchMood.w;
let wCycle=floor(wTime/1.65);
let wRand=fract(sin(wCycle*37.13+7.21)*3214.91);
let wBeat=wTime-1.65*wCycle-0.21-0.96*wRand;
let wBurst=smoothstep(0.0,0.028,wBeat)*(1.0-smoothstep(0.095,0.24,wBeat));
let wKick=wBurst*cos(42.0*wBeat)*mix(0.105,0.038,watchLock);
let wLocal=vec2<f32>(dot(wn,wRight),dot(wn,wUp));
let wRow=floor(wn.y*24.0);
let wJitter=fract(sin(wRow*27.19+floor(wTime*24.0)*3.41)*827.12);
let wTear=wBurst*smoothstep(0.77,0.96,wJitter)*sign(sin(wRow+12.0*wRand));
let wUV=wLocal+(vec2<f32>(cos(6.28*wRand),sin(6.28*wRand))*wKick+
    vec2<f32>(wTear*0.15,0.0))*(1.0-smoothstep(0.65,1.0,length(wLocal)));
let wR=length(wUV);
let wA=atan2(wUV.y,wUV.x+0.000001);
let wEdge=max(0.004,fwidth(wR)*0.65);
let wFacing=max(0.0,dot(wn,wView));
let wFront=smoothstep(0.0,0.24,dot(wn,wAxis));

// A cool ivory sclera. Irritation is strongest at the outer edge.
// Each angular sector carries a wandering vessel that tapers and
// forks as it approaches the limbus. Blend fine branches out at range.
let wSide=1.0-wFacing;
let wPink=smoothstep(0.54,1.0,wR);
let wShade=(0.26+0.74*wFacing)*(0.82+0.18*wn.y);
let wIvory=mix(vec3<f32>(1.0,0.96,0.88),vec3<f32>(0.66,0.44,0.39),wPink)*wShade;
let wPolar=acos(clamp(dot(wn,wAxis),-1.0,1.0));
let wTheta=wA*2.705634+0.18*sin(5.0*wA+2.1*wPolar);
let wBranch=floor(wTheta+0.5);
let wSeed=fract(sin(wBranch*13.721)*4731.593);
let wAlong=wPolar-0.56;
let wCurve=0.078*sin(12.0*wAlong+29.0*wSeed)+0.027*sin(34.0*wAlong+13.0*wSeed)+0.011*sin(76.0*wAlong);
let wLine=fract(wTheta+0.5)-0.5+wCurve;
let wAA=min(0.10,wEdge*3.7);
let wWidth=0.012+0.046*smoothstep(0.0,0.95,wAlong);
let wTrunk=1.0-smoothstep(wWidth,wWidth+wAA,abs(wLine));
let wSplit=0.38+0.49*wSeed-wAlong;
let wFork=wLine+sign(wSeed-0.5)*(0.57*wSplit+0.028*sin(22.0*wSplit));
let wCapillary=(1.0-smoothstep(0.012,0.023+wAA,abs(wFork)))*smoothstep(-0.02,0.05,wSplit)*(1.0-smoothstep(0.27,0.55,wSplit));
let wTwigs=wLine-sign(wSeed-0.5)*(0.21+0.066*sin(14.0*wAlong+23.0*wSeed)+0.013*sin(52.0*wAlong));
let wFine=(1.0-smoothstep(0.002,0.01+wAA,abs(wTwigs)))*smoothstep(0.04,0.67,wAlong);
let wBlood=max(max(wTrunk,wFine*0.52),wCapillary*0.72)*smoothstep(0.015+0.18*wSeed,0.12+0.18*wSeed,wAlong);
let wFlesh=mix(wIvory,vec3<f32>(0.17,0.004,0.005)*wShade,wBlood*0.97);
let wRim=vec3<f32>(0.037,0.042,0.049)*pow(wSide,4.0);

// The pupil remains black as it contracts. Only the iris brightens.
let wRadius=mix(0.247,0.16,watchLock);
let wT=clamp((wR-wRadius)/(0.49-wRadius),0.0,1.0);
let wRay=wA+0.019*sin(13.0*wA+11.0*wT)+0.011*sin(37.0*wA-4.0*wT);
let wFibres=0.55+0.16*sin(48.0*wRay)+0.19*sin(81.0*wRay+4.0*wT)+0.10*sin(133.0*wA-8.0*wT);
let wIrisBand=1.0-smoothstep(0.425-wEdge,0.50+wEdge,wR);
let wEmber=exp(-95.0*(wT-0.23)*(wT-0.23));
let wIris=vec3<f32>(0.161,0.0012,0.001)*(0.032+wFibres*wFibres)+vec3<f32>(0.052,0.002,0.0008)*wEmber;
let wPupil=smoothstep(wRadius-wEdge,wRadius+wEdge,wR);
let wLimbus=vec3<f32>(0.005,0.001,0.0014);
let wDisc=mix(wLimbus,wIris*(0.6+0.88*watchPower)*(1.0+0.85*watchLock),wIrisBand)*wPupil;
let wIrisMask=wFront*(1.0-smoothstep(0.515-wEdge,0.544+wEdge,wR));
let wBase=mix(wFlesh,wDisc,wIrisMask)+wRim;

// A pair of highlights ride on the cornea, independent of the pupil.
let wGloss=normalize(wView+vec3<f32>(-0.42,0.74,-0.28));
let wShine=pow(max(0.0,dot(wn,wGloss)),175.0);
let wPin=pow(max(0.0,dot(wn,normalize(wView+vec3<f32>(0.18,0.28,0.15)))),680.0);
let watchColour=wBase*mix(vec3<f32>(1.0),vec3<f32>(1.18,0.64,0.7),abs(wTear))+vec3<f32>(1.0,0.93,0.86)*(wShine+0.85*wPin);
// Let the night show through the far hemisphere and the silhouette.
// Anchor the wisps to the globe so turning the camera never slides them.
let wFlow=wn*vec3<f32>(5.0,8.0,5.0)-vec3<f32>(0.12,0.34,0.07)*wTime;
let wFold=wFlow+0.7*sin(wFlow.yzx*1.7+sin(wFlow.zxy));
let wWisp=dot(sin(wFold+0.43*sin(wFold.yzx*3.2)),vec3<f32>(0.08,0.09,0.075));
let wLimb=smoothstep(0.12,0.88,wFacing+wWisp*(1.0-wFacing));
let wBack=smoothstep(-0.57,0.54,dot(wn,wAxis)+wWisp);
let wVeil=mix(wLimb*wLimb*wBack,smoothstep(0.02,0.38,wFacing),wIrisMask);
let wOpacity=material.watchMood.z*smoothstep(0.0,0.38,watchPower)*wVeil*(1.0-material.watchAim.w);
alpha=wOpacity;
