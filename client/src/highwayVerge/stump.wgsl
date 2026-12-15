{
  let p=input.vStump;
  let q=p.xz+vec2f(0.025,-0.015);
  let r=length(q);
  let a=atan2(p.z,p.x);
  let knot=vergeField(p.xz*19.0+3.0*p.y);
  let grit=vergeField(p.xz*146.0+p.y*77.0);
  let ridges=vergeField(vec2f(a*7.0+0.37*knot.x,p.y*4.0));
  let crevice=smoothstep(0.22,0.48,ridges.x+0.18*(grit.x-0.5));
  let bark=mix(vec3f(0.035,0.024,0.017),vec3f(0.153,0.094,0.052),crevice)*(0.57+knot.x);
  let rim=smoothstep(0.18,0.24,length(p.xz)+0.024*(knot.x-0.5));
  let end=(1.0-rim)*smoothstep(0.45,0.49,p.y);
  let grain=r*365.0+3.5*knot.x+grit.x;
  let readable=1.0-smoothstep(1.0,3.7,fwidth(grain));
  let rings=0.92+0.17*sin(grain)*readable;
  let check=abs(sin(3.0*atan2(q.y,q.x)+0.09*knot.x));
  let splits=1.0-0.72*(1.0-smoothstep(0.0,0.042,check))*smoothstep(0.06,0.16,r);
  let cut=vec3f(0.26,0.184,0.112)*rings*splits*(0.83+0.36*knot.x);
  let velvet=smoothstep(0.57,0.92,0.67*knot.x+0.29*grit.x+0.37-0.69*p.y+0.12*rim);
  surfaceAlbedo=mix(mix(bark,cut,end),vec3f(0.072,0.099,0.033),velvet)*(0.65+0.7*grit.x);
  N=normalize(N+vec3f(-sin(a),0.0,cos(a))*ridges.y*0.53*(1.0-end));
  roughness=0.97;
}
