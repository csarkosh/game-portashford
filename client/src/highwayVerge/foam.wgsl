// Stretch filaments along the breaker and advect the fine layer at a
// different speed. The wave envelope controls where froth can survive.
var froth=vec3f(0.5);
let foamReach=1.0-smoothstep(0.19,1.02,wOceanPixel);
let churn=clamp(max(wOceanFoam.y,wOceanLip.y),0.0,1.0);
// Thin wash lingers after the crest has passed the wet sand.
let rim=(1.0-smoothstep(0.025,0.32,wDepth))*(1.0-wCoveShare)*wOceanChop;
var group=0.5;
if(foamReach>0.001 && (max(churn,rim)>0.001 || wOceanCap>0.001)){
  let drift=material.oceanSwell.xy*material.seaTime;
  let surf=input.vOceanXZ+material.waterSkin.y;
  let flow=surf-0.36*drift;
  group=waterSkinNoise(flow*vec2f(0.54,0.24));
  let eddy=vec2f(waterSkinNoise(flow*0.74),waterSkinNoise(flow*1.21+35.0))-0.5;
  let sheet=surf-0.29*drift+eddy*0.88;
  let trail=waterSkinNoise(sheet*vec2f(1.38,0.68));
  let fold=waterSkinNoise(sheet*vec2f(3.8,2.2)+eddy*0.52);
  let detail=1.0-smoothstep(0.012,0.11,wOceanPixel);
  var bubbles=0.5;
  if(detail>0.001){
    bubbles=mix(0.5,waterSkinNoise((surf-0.31*drift+eddy*0.39)*17.0),detail);
  }
  froth=vec3f(trail,fold,bubbles);
}
let fresh=exp(-wFoamAge*0.54);
let lace=1.0-abs(2.0*froth.y-1.0);

let bubbleMix=froth.x*0.49+lace*0.33+froth.z*0.18;
let body=smoothstep(0.46,0.71,bubbleMix+fresh*0.19+rim*0.07);
let coverage=clamp(body*(0.37+0.62*fresh)+0.24*wOceanLace+0.14*rim,0.0,1.0);
let strand=smoothstep(0.53,0.69,bubbleMix+0.29*(group-0.5)+0.07*rim);
let swash=rim*strand*(0.58+0.38*lace);
let broken=max(churn*coverage,wOceanCap*smoothstep(0.23,0.65,bubbleMix));
wFoam=mix(wFoam,max(swash,max(broken,wOceanLip.z*0.65)*smoothstep(0.08,0.57,group+0.24*(froth.x-0.5))),foamReach);
// Let isolated tongues of wash reach closer to the strand than the body.
let shoreWidth=0.034+0.062*(1.0-group)+0.029*(1.0-froth.y);
// The displaced mesh can meet the beach before the analytic swell
// does. Use whichever column runs out first, even looking along the coast.
let contactDepth=max(0.0,min(wDepth,wBedRead+(input.worldPos.y-material.waterLevel)));
let grazing=1.0-smoothstep(0.035,0.24,abs(V.y));
let feather=shoreWidth+grazing*0.115+min(0.07,2.0*fwidth(contactDepth));
let shoreFilm=smoothstep(0.003,feather,contactDepth);
wFoam*=smoothstep(0.004,shoreWidth*1.24,contactDepth);
let tint=mix(vec3f(0.72,0.86,0.88),vec3f(1.0,0.99,0.95),fresh);
let airy=mix(0.72,1.18,bubbleMix)*mix(0.91,1.09,froth.z);
let white=mix(vec3f(wFoamWhite),tint*airy*mix(0.46,0.86,max(max(fresh,wOceanCap),rim)),foamReach);
surfaceAlbedo=mix(surfaceAlbedo,white,wFoam);
N=normalize(mix(N,vec3f((froth.x-0.5)*0.25,1.0,(froth.z-0.5)*0.19),wFoam*0.68));
