// One patch of ground can contain three overlapping grass meshes.
// Take pigment from the unbent world position, independent of the
// random number that decides which blades survive thinning.
if(${grassPigment}){
  let field=out.worldPos.xz;
  out.vFoliageClump=0.5+0.27*sin(dot(field,vec2f(0.89,-0.51)))
                      +0.18*sin(dot(field,vec2f(1.51,2.19)));
  // Absolute height above the root, not the tallest blade in this LOD.
  out.vFoliageH=clamp(position.y*fScale*3.6,0.0,1.0);
}
