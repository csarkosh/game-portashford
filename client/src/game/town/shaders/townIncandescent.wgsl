/* Only the exterior view of an open shop. Preserve the baked brightness
   and texture contrast without amplifying the red channel of woodwork. */
if(material.townWindowLight.w<=0.0){
  let bulb=mix(vec3f(1.28,0.77,0.38),vec3f(1.14,0.88,0.61),fract(tsWearV.z*0.618034));
  let luminance=dot(townGlowC,vec3f(0.2126,0.7152,0.0722));
  townGlowC=mix(townGlowC,bulb*luminance,1.0-material.townDay);
}
