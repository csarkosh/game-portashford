// The downward projection and 4 cm depth steps match EyeDepth. A surface
// sample gets a little bias to avoid shadowing the ground by itself.
let csUV=csPoint.xz/(9.0*max(.06,-csPoint.y))+.5;
let csPixel=clamp(csUV,vec2f(0.0),vec2f(.99999))*vec2f(textureDimensions(watcherDepth,0));
let csDrop=-csPoint.y;
if(j==csSteps){
  // Filter the depth comparisons, not the depths. A narrow shadow
  // softens at the edge without lighting the ground behind a wall.
  let csBase=vec2i(floor(csPixel-.5));
  let csFrac=fract(csPixel-.5);
  csVisible=0.0;
  for(var k=0;k<4;k++){
    let csOffset=vec2i(k%2,k/2);
    let csWeight=mix(1.0-csFrac,csFrac,vec2f(csOffset));
    let csBlock=textureLoad(watcherDepth,csBase+csOffset,0).r*10.2;
    csVisible=csVisible+csWeight.x*csWeight.y*(1.0-smoothstep(.025,.105,csDrop-csBlock));
  }
}else{
  let csBlock=textureLoad(watcherDepth,vec2i(csPixel),0).r*10.2;
  csVisible=1.0-smoothstep(.025,.105,csDrop-csBlock);
}
