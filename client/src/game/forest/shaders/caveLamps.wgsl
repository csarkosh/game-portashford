// The mine's lamps light the rock about them (the six nearest the player, `lampLight.ts`, in `caveLampP0` to `caveLampP5` as x, y, z and a level: 0 for a lamp that is out or not given). Each hangs from the roof and throws a wide, soft cone down, with a little of it spilling to the walls; the same surface's colour is lit by it as the torch's is (`baseColor`), and the sum is added to `caveHalo` after the torch's wide cone (`caveBeam.wgsl`).
// A wall takes 0.4 of the light and a floor or roof all of it, and the spill is gone 22 m from a lamp, so that the stretch between two lit lamps is dim and a chamber off the haulage is all but dark. The bulb itself, within 12 cm of a surface point, glows in the tint.
var clP:array<vec4<f32>,6>;
clP[0]=material.caveLampP0;clP[1]=material.caveLampP1;clP[2]=material.caveLampP2;clP[3]=material.caveLampP3;clP[4]=material.caveLampP4;clP[5]=material.caveLampP5;
if(material.caveLampTint.w>1.5){
/* WORKING_AIR */
}else{
var clSum:f32=0.0;
var clBulb:vec3<f32>=vec3<f32>(0.0,0.0,0.0);
for(var clI:i32=0;clI<6;clI=clI+1){
let clLamp=clP[clI];
if(clLamp.w>0.001){
let clD=clLamp.xyz-input.worldPos;let clR=length(clD);let clL=clD/max(clR,0.001);
let clCone=smoothstep(0.2675,0.9553,clL.y);
let clFace=max(dot(N,clL),0.0);
let clWall=mix(0.4,1.0,smoothstep(0.35,0.8,abs(N.y)));
clSum=clSum+clLamp.w*clWall*(clCone*clFace/(clR*clR+0.02)+0.4*(0.25+0.75*clFace)*(1.0-smoothstep(9.0,22.0,clR))/(clR+2.0));
if(clR<0.12){clBulb=clBulb+material.caveLampTint.rgb*clLamp.w*0.9;}
}
}
caveHalo=caveHalo+baseColor*material.caveLampTint.rgb*(clSum*0.55)+clBulb;
}
