// Cross the grass/stone weights with broken ribbons of soil and moss.
// Sample in world space, so the contact band stays on the same ledges.
let softGround=clamp(w0+w1+input.vTerrainCover,0.0,1.0);
let contact=softGround*smoothstep(0.015,0.36,w2)*(1.0-smoothstep(115.0,240.0,dist));
if(contact>0.001){
  let ledge=vergeField(vec2f(P.x*0.84+P.y*0.65,P.z*0.42));
  let grit=vergeField(P.xz*3.1+P.y*0.93);
  let seam=clamp(0.72*ledge.x+0.28*grit.x,0.0,1.0);
  let moss=smoothstep(0.41,0.77,seam+0.47*(terrainN.y-0.75));
  let bank=mix(vec3f(0.116,0.091,0.067),vec3f(0.084,0.098,0.046),moss);
  surfaceAlbedo=mix(surfaceAlbedo,bank*(0.61+0.82*grit.x),0.48*contact);
  surfaceAlbedo*=1.0-contact*(0.12+0.16*(1.0-seam));
  N=normalize(N-vec3f(grit.y,0.0,grit.z)*0.14*contact);
  terrainRough=mix(terrainRough,0.98,contact);
}
