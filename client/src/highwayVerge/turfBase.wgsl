// A single soil/leaf palette from the shoulder into the haze. Duff still
// takes over under the canopy. Only the texture footprint changes with range.
let pasture=1.0-smoothstep(0.05,0.62,max(input.vTerrainW2.z,input.vTerrainW2.w));
let openGrass=pasture*clamp(w0+input.vTerrainCover,0.0,1.0);
let rootCover=smoothstep(terrainSwardBand.x,terrainSwardBand.y,input.vTerrainCover);
let swardW=terrainSward.w*rootCover;
let dryPatch=smoothstep(0.24,0.78,0.65*macroN6+0.35*macroN18);
let pastureTint=mix(vec3f(0.82,0.94,0.89),vec3f(1.12,1.04,0.94),dryPatch);
let earth=terrainSward.rgb*mix(vec3f(1.0),pastureTint*1.21,openGrass);
