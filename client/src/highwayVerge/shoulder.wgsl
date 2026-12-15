// Broad variations in the gravel apron, small breaks from runoff, and a
// fine lip. Keep the painted road inside its own bed at bridges.
let coast=select(0.0,rk,rpass==0);
let bank=vec2f(ru*0.42,rAlong*0.17);
let wash=vergeField(bank).x-0.5;
let chip=vergeField(P.xz*2.6).x-0.5;
let grain=clamp(rGravelTex.g-1.0,-0.65,0.65);
let bankU=rau+coast*(wash*1.32+chip*0.62+grain*0.25);
let rVerge=rSpan*mix(0.5*(1.0-smoothstep(5.5,30.0,rau)),0.42*(1.0-smoothstep(4.1,6.6,bankU)),coast);
let rGravel=rSpan*(1.0-smoothstep(3.5,5.5,bankU));
let rE=max(mix(0.4,0.12,coast),raa);
let rAsphalt=rSpan*(1.0-smoothstep(3.5-rE,3.5+rE,rau+coast*(chip*0.23+grain*0.07)));
