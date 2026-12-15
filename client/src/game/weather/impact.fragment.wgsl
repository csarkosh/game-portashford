// A thin expanding ellipse in the surface plane, then spray falling back
// under gravity. The 120 ms flight peaks at about 18 mm. Seen from above,
// the spray spreads across the surface instead of rising in the frame.
let pixel=max(fwidth(input.splashUv.x),0.002);
if(input.impact.x>0.0){
  let angle=input.impact.x;
  let rise=input.impact.y;
  let uv=input.splashUv-0.5;
  let p=vec2f(uv.x,uv.y*(angle+2.0*rise)+rise);
  let t=input.splashPhase;
  let axis=input.impact.zw;
  let across=vec2f(-axis.y,axis.x);
  let radius=0.046+0.39*t*(1.65-0.65*t);
  let r=length(vec2f(p.x,p.y/angle));
  let width=0.030+min(0.16,0.68*pixel/angle);
  let ripple=1.0-smoothstep(0.0,width,abs(r-radius));
  let motion=4.0*t*(1.0-t);
  let lift=motion*(1.0-angle)*0.12;
  let spread=vec2f(1.0,angle)*(0.043+0.29*t);
  let left=p-spread*axis-vec2f(0.0,lift*(0.93+0.22*axis.y));
  let right=p-spread*(across*0.64-axis*0.48)-vec2f(0.0,lift*0.62);
  let bead=p+spread*(across*0.41+axis*0.49)-vec2f(0.0,lift*1.27);
  let drops=min(dot(left,left),min(1.4*dot(right,right),2.2*dot(bead,bead)));
  let size=0.047+0.95*pixel;
  let flecks=(1.0-smoothstep(0.0,size*size,drops))*motion;
  // Preserve the water's brightness when a ring becomes subpixel.
  let spray=min(1.0,0.49*ripple+1.50*flecks);
  color.a*=spray*input.splashAlpha*min(1.0,0.24/pixel);
}else{
  color.a*=sRing*input.splashAlpha;
}
