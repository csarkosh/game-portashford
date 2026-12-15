// The paint is charcoal. A broad diffuse response describes its shape,
// and a moving highlight catches lamps in the clear coat and wet glass.
if (material.townLamps > 0.5 || material.flashC.w > 0.001) {
  var clLight = vec3<f32>(0.0);
  let clReflect = reflect(-V, N);
  let clGloss = 1.0 - clamp(roughness, 0.0, 1.0);
  if (material.townLamps > 0.5) {
    var clPos: array<vec4<f32>, __LIMIT__>;
    var clCol: array<vec4<f32>, __LIMIT__>;
    __LOAD__
    let clCount = min(__LIMIT__, i32(material.townLamps + 0.5));
    for (var clI = 0; clI < clCount; clI++) {
      let clP = clPos[clI];
      let clC = clCol[clI];
      let clDelta = clP.xyz - input.worldPos;
      let clDist = length(clDelta);
      if (clDist < clP.w) {
        let clDir = clDelta / max(clDist, 0.001);
        let clFade = 1.0 - smoothstep(clP.w * __FULL__, clP.w, clDist);
        let clFacing = clamp((dot(N, clDir) + __WRAP__) / (1.0 + __WRAP__), 0.0, 1.0);
        let clSpec = pow(max(0.0, dot(clReflect, clDir)), 12.0 + 52.0 * clGloss) * clGloss;
        clLight += clC.rgb * (clC.w * clFade * clFacing) *
          (baseColor * (2.4 * clFacing) + vec3<f32>(0.55 * clSpec));
      }
    }
  }
  // The hand torch is already a scene light. Restore its local reflection
  // on the dark finish under the night grade, only inside the torch cone.
  if (material.flashC.w > 0.001) {
    let clTo = material.flashP.xyz - input.worldPos;
    let clRange = length(clTo);
    let clL = clTo / max(0.001, clRange);
    let clEdge = material.flashD.w;
    let clBeam = smoothstep(clEdge, mix(clEdge, 1.0, 0.35), dot(-clL, material.flashD.xyz));
    let clAtt = (1.0 - smoothstep(material.flashP.w * 0.3, material.flashP.w, clRange)) / (1.0 + 0.05 * clRange * clRange);
    let clShine = pow(max(0.0, dot(clReflect, clL)), 24.0) * clGloss;
    clLight += material.flashC.rgb * (material.flashC.w * clBeam * clAtt * max(0.0, dot(N, clL))) *
      (baseColor + vec3<f32>(0.45 * clShine));
  }
  color += clLight * (__GAIN__ * material.townGlow);
}
