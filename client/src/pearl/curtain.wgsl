// One interior per pane. Soft ink contours come from the difference of
// two filtered silhouettes, so nothing samples across the outside frame.
let roomId=floor((input.uv.x+.5)*.5);
let roomUV=vec2f(input.uv.x-2.*roomId,input.uv.y);
let roomSeed=fract(roomId*vec3f(.618034,.381921,.749133)+vec3f(.21,.33,.58));
let roomX=select(roomUV.x,1.-roomUV.x,roomSeed.z>.5);
let roomY=roomUV.y;
let blur=.038+.039*roomSeed.y+min(.16,fwidth(roomX)*.48);
let fold=sin(roomX*(31.+roomSeed.y*22.)+roomSeed.z*6.+roomY*.71);
let cloth=roomX-(.18+.22*roomSeed.x+.09*roomY*roomY+.017*fold);
let shade=abs(roomX-.64)-.16+.065*(roomY-.44);
let lamp=max(shade,abs(roomY-.48)-.12);
let shelf=max(roomY-.16-.14*roomSeed.z,roomX-.81);
let book=max(abs(roomX-.31)-.14,roomY-.39);
let shape=min(shelf,select(book,lamp,roomSeed.y>.45));
let nearCover=1.-smoothstep(-blur,blur,cloth);
let soft=1.-smoothstep(-blur*1.9,blur*1.9,shape);
let ink=1.-smoothstep(0.,blur*1.25,min(abs(shape),abs(cloth)));
let softShade=1.-smoothstep(-blur,blur,lamp);
let shadeLight=select(0.,softShade*.63,roomSeed.y>.45);
let linen=(1.-nearCover*(.46+.09*fold))*(1.-.48*soft)*(1.-.33*ink);
let warmth=mix(vec3f(1.,.57,.29),vec3f(1.,.82,.59),roomSeed.z);
let lightLevel=material.roomDusk*(.38+.48*roomSeed.x)*(.84+.23*roomY);
color=select(vec3f(.009,.013,.02),warmth*lightLevel*(linen+shadeLight),roomId>=0.);
