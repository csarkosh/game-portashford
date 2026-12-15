// Keep a continuous rock mass across the steep part of the cut. The original
// small stones survive on upward-facing shelves and patches of talus.
let wallW=w2*(1.0-smoothstep(0.77,0.96,terrainN.y))*(1.0-smoothstep(130.0,320.0,dist));
if(wallW>0.001){
  let along=vec3f(-0.68,0.0,0.82);
  let upDip=vec3f(0.08,1.0,-0.21);
  let uv=vec2f(dot(P,along)+P.y*0.23,dot(P,upDip));
  let fold=vergeField(uv*0.105);
  let chip=vergeField(uv*1.31);
  let vein=vergeField(uv*vec2f(0.61,4.1)+fold.x*1.7);
  // Split along the bedding, with smaller fractures at a diagonal.
  let bedding=uv*vec2f(0.038,0.055)+0.012*chip.x+0.033*fold.x;
  let stratum=tex2(terrainRock,bedding)/vec3f(0.54,0.506,0.449);
  let flakes=tex2(terrainRock,uv*vec2f(0.097,0.27)+0.04*fold.x);
  let split=textureSample(terrainNormals,terrainSmp,bedding,2).xy*2.0-1.0;
  let fracture=vec2f(0.69,0.34)*(flakes.g-0.5)+vec2f(-0.74,0.56)*(stratum.g-1.0)+uv+vec2f(1.5,-1.8)*(fold.x-0.5)+vec2f(0.54,0.46)*(chip.x-0.5)+0.046*(vein.x-0.5);
  let cell=fracture/vec2f(7.9,4.6);
  let tile=vec2i(floor(cell));
  var best=10.0;
  var second=10.0;
  var offset=vec2f(0.0);
  var other=vec2f(0.0);
  var mineral=0.0;
  for(var j=-1;j<=1;j++){
    for(var i=-1;i<=1;i++){
      let id=tile+vec2i(i,j);
      let jitter=vec2f(vergeHash(id),vergeHash(id+vec2i(87,41)));
      let v=vec2f(f32(i),f32(j))+0.11+0.78*jitter-fract(cell);
      let d=dot(v,v);
      if(d<best){
        second=best; other=offset; best=d; offset=v; mineral=jitter.x;
      }else if(d<second){second=d;other=v;}
    }
  }
  let joint=normalize((offset-other)/vec2f(7.9,4.6));
  let gap=0.5*(second-best)/max(0.01,length((offset-other)/vec2f(7.9,4.6)));
  let bevel=1.0-smoothstep(0.0,0.10+0.37*chip.x,gap);
  let fissure=1.0-smoothstep(0.004,0.055+0.09*vein.x,gap);
  let seep=vergeField(uv*vec2f(1.7,0.18)+0.4*fold.x).x;
  let rubble=smoothstep(0.53,0.85,terrainN.y)*smoothstep(0.31,0.71,0.68*fold.x+0.32*chip.x);
  let solid=wallW*(1.0-rubble);
  // World-space colour and grain stay fixed as the viewer rounds the cut.
  let grain=clamp(dot(blended,vec3f(0.25,0.55,0.2)),0.4,1.6);
  let slate=mix(vec3f(0.68,0.74,0.79),vec3f(1.12,1.03,0.91),0.35*mineral+0.65*fold.x);
  let patina=(0.71+0.32*grain+0.22*(chip.x-0.5)+0.16*(vein.x-0.5))*(0.83+0.27*seep);
  let broken=smoothstep(0.2,0.79,chip.x*0.31+0.34*fold.x+0.35*seep);
  let shade=1.0-(0.46+0.64*broken)*(0.49*fissure+0.29*bevel+0.16*bevel*joint.y);
  let facets=clamp(0.35+0.72*stratum.g+0.72*(flakes.g-0.5),0.37,1.63);
  // Fine mineral flecks and thin, weathered laminations for arm's length.
  // The fine layer follows the same dip across adjacent fracture planes.
  var grit=1.0;
  var grainN=vec2f(0.0);
  if(dist<22.0){
    let closeW=1.0-smoothstep(6.0,22.0,dist);
    let fleckUV=uv*vec2f(1.13,1.76)+0.036*chip.x;
    let fleck=tex2(terrainRock,fleckUV).g-0.506;
    let flakesN=textureSample(terrainNormals,terrainSmp,fleckUV,2).xy*2.0-1.0;
    let lamina=vergeField(uv*vec2f(1.2,22.0)+3.7*chip.x+fold.x*11.0);
    grit+=closeW*(0.81*fleck+0.17*(lamina.x-0.5));
    grainN=closeW*(0.69*flakesN+vec2f(0.0,lamina.z*0.14));
  }
  surfaceAlbedo=mix(surfaceAlbedo,baseColor*input.vTerrainColor.rgb*slate*patina*shade*facets*grit,solid);
  let slope=joint*bevel*0.78-split*0.92-grainN+vec2f(mineral-0.5,fold.x-0.5)*0.62+chip.yz*0.19+vec2f(0.0,vein.z*0.16);
  let tilt=along*slope.x+upDip*slope.y;
  let rockN=normalize(terrainN-(tilt-terrainN*dot(terrainN,tilt))+0.17*(N-terrainN));
  N=normalize(mix(N,rockN,solid));
  // Reuse the fractured surface for a matte finish. Shelves keep a
  // little more sheen than the porous joint edges and recessed seams.
  let pores=clamp(0.42*broken+0.38*bevel+0.4*(1.0-chip.x)+fissure,0.0,1.0);
  rockScatter=wallW*mix(0.84,0.98,pores)*(1.0-0.26*rubble);
  terrainRough=mix(terrainRough,0.94+0.06*pores,solid);
}
