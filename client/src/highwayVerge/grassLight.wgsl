// Suppress the continuous grazing reflection on dry grass. Let the
// existing wet surface, road, trail and far cover lighting take over.
let dryMat=turfScatter*(1.0-terrainPaintW)*(1.0-terrainWet);
terrainSpecW*=1.0-dryMat;
roughness=mix(roughness,max(roughness,0.99),dryMat);

// Rough stone loses most of its grazing sheen. Apply after the far-cover
// pass sets specular strength, before the wet layer adds its own gloss.
let dryRock=rockScatter*(1.0-terrainPaintW)*(1.0-terrainWet);
terrainSpecW*=1.0-dryRock;
roughness=mix(roughness,max(roughness,0.99),dryRock);
