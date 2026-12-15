// At a shallow viewing angle the sand can occlude the water even when
// the wave model reports deep water. Check the rendered depth first.
let shorePixel=vec2i(input.clipPos.xy);
let shoreRaw=textureLoad(waterKeptDepth,shorePixel,0).r;
let shoreHit=material.frameProjection[3].z/(shoreRaw-material.frameProjection[2].z);
let shoreColumn=max(0.0,(scene.vEyePosition.y-input.worldPos.y)*(shoreHit/max(input.vWaterViewDepth,0.001)-1.0));
let shoreCover=min(shoreFilm,smoothstep(0.002,feather,shoreColumn));
if(shoreCover<1.0){
  let wetBed=textureLoad(waterKept,shorePixel,0).rgb;
  // Preserve the white fringe over the film, but never a hard reflection.
  let fringe=wFoam*smoothstep(0.002,0.055,shoreColumn);
  color=mix(wetBed,color,max(shoreCover,fringe));
}
