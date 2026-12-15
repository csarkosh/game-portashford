// Moss on damp gravel is the rural shoulder. Dirt rises across the
// shoulder and supplies a continuous cross-road coordinate on bends.
if(tsLayer==__GRAVEL__ && abs(tsWearV.y-8.0)<0.01 && tsSurf.z<0.1){
  let p=input.worldPos;
  let edgeWash=townValue(p*vec3f(1.65,0.17,0.56));
  let bite=townValue(p*5.8);
  let rough=edgeWash*0.48+bite*0.31+tsAo*0.21;
  let edge=tsWearV.x+0.67*(rough-0.5);
  if(edge>0.73){discard;}
  let mud=smoothstep(0.28,0.79,edge);
  tsRgb*=mix(vec3f(1.0),vec3f(0.64,0.60,0.51),mud)*(0.8+0.42*bite);
  tsRough=mix(tsRough,0.78,mud);
}
// A broken tar lip above the gravel. Keep chips under the 10 cm overlap.
if((tsLayer==__PAVING__ || tsLayer==__DARK__) && abs(tsWearV.y-8.0)<0.01 && tsSurf.z<0.1 && tsSurf.y>0.087){
  let p=input.worldPos;
  let flake=townValue(p*9.7);
  let crack=townValue(p*vec3f(3.1,0.3,1.9));
  let eroded=clamp((flake*0.52+crack*0.48-0.31)*1.9,0.0,1.0);
  let inward=(0.1-tsSurf.y)*35.0;
  if(inward<0.084*eroded){discard;}
  let dust=1.0-smoothstep(0.0,0.12+0.27*crack,inward);
  tsRgb*=mix(vec3f(1.0),vec3f(1.23,1.09,0.88)*(0.62+flake*0.94),dust);
}
// Old stations use algae over asphalt with a grime layer. Recover the
// shop's local metres from the lot UVs. Never discard the paving itself.
if(tsLayer==__PAVING__ && abs(tsSurf.z-3.0)<0.01 && abs(tsWearV.x-0.39)<0.002 && abs(tsWearV.y-4.0)<0.01){
  let local=input.uv*tsInfo.xy;
  let large=tsSurf.y<0.18;
  // Recover the road tangent in world coordinates from the UV basis.
  // The store follows this tangent but bin stations use world z.
  let axis=tsDy.x*tsPx.xz-tsDx.x*tsPy.xz;
  let road=axis*select(-1.0,1.0,axis.y>=0.0)/max(length(axis),1e-12);
  let q=local+select(11.5,18.0,large)*vec2f(road.y,road.x);
  let lane=abs(abs(q.x)-select(0.0,2.35,large));
  let ends=abs(q.y)-select(3.8,5.0,large);
  let p=input.worldPos;
  let wear=townValue(p*0.64);
  let grit=townValue(p*6.2);
  let scuff=townValue(p*vec3f(1.9,0.2,0.47));
  let shade=1.0-smoothstep(-1.3,1.5,max(ends-2.3,abs(q.x)-select(3.9,6.2,large)));
  let base=1.0-smoothstep(-0.06,0.64,max(ends,lane-0.59));
  let edge=abs(local)-select(vec2f(4.0,5.0),vec2f(4.5,7.0),large);
  let distWall=length(max(edge,vec2f(0.0)));
  let wallFoot=1.0-smoothstep(0.08,0.49,distWall);
  let shop=1.0-smoothstep(0.0,1.54,distWall);
  let zAcross=dot(local,vec2f(-road.x,road.y));
  let binOffset=vec2f(local.x+road.y*select(4.6,5.3,large),abs(zAcross)-select(5.8,7.8,large));
  let binDist=length(binOffset);
  // Permanent grime remains where the bins have stood for years.
  let grime=1.0-smoothstep(0.22,0.81,binDist+0.22*(grit-0.5));
  let stain=max(grime,1.0-smoothstep(0.08,0.62,distWall+0.38*(wear-0.5)+0.17*(grit-0.5)));
  tsRgb=mix(tsRgb,tsRgb*vec3f(0.52,0.54,0.32),stain);
  tsRgb*=(1.0-0.54*wallFoot)*(1.0-0.76*(1.0-smoothstep(0.23,0.51,binDist)));
  let track=1.0-smoothstep(0.24,1.1,abs(lane-1.55)+0.34*(grit-0.5));
  let oil=smoothstep(0.38,0.8,0.46*scuff+0.35*wear+0.19*grit)*track*(1.0-smoothstep(0.0,3.3,ends));
  let seam=abs(fract(q*0.232+0.029*wear+0.012*grit)-0.5);
  let crack=(1.0-smoothstep(0.001,0.007,min(seam.x,seam.y)))*smoothstep(0.26,0.58,scuff);
  let stripe=(1.0-smoothstep(0.038,0.079,abs(lane-0.97)))*(1.0-smoothstep(0.0,0.12,ends))*smoothstep(0.38,0.69,grit*0.6+wear*0.4);
  tsRgb=mix(tsRgb,vec3f(0.36,0.27,0.11),stripe*0.58);
  tsRgb*=(0.85+0.3*wear)*(1.0-0.34*shade)*(1.0-max(0.57*base,0.67*shop))*(1.0-0.52*oil)*(1.0-0.61*crack);
  tsRough=mix(0.96,0.74,oil);
}
// Broken asphalt, exposed aggregate, then damp soil. Discard chips at
// the actual perimeter so the native ground (grass, sand or dirt) shows.
if((tsLayer==__PAVING__ || tsLayer==__GRAVEL__) && tsWearV.z<=-0.124 && tsWearV.z> -0.142){
  let inset=(-tsWearV.z-0.125)*128.0;
  let p=input.worldPos;
  let wash=townValue(p*0.83);
  let crumble=townValue(p*3.6);
  let chips=townValue(p*15.8);
  let erosion=wash*0.83+crumble*0.47+chips*0.32;
  let edge=inset-0.07-max(0.0,erosion-0.55)*0.83;
  if(edge<0.0){discard;}
  let soil=1.0-smoothstep(-0.04,0.52+0.76*wash,edge);
  let stone=1.0-smoothstep(0.0,0.92+0.39*crumble,edge);
  let grit=smoothstep(0.57,0.78,chips+0.31*(tsAo-0.52));
  let sediment=mix(vec3f(0.108,0.077,0.045),vec3f(0.092,0.106,0.047),smoothstep(0.26,0.72,crumble));
  tsRgb=mix(tsRgb,sediment*(0.63+0.74*chips),soil*0.95);
  tsRgb*=mix(1.0,0.62+0.6*crumble+0.94*grit,stone);
  tsRough=mix(tsRough,0.97,stone);
}
