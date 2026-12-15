{
  // Sample the same branch atlas on a finer, offset axis. Break up broad
  // clusters only where the second set of leaf margins can be resolved.
  let alder=__ALDER__;
  let uv=input.uv;
  let fineUV=fract(vec2f(uv.y*2.73-uv.x*0.72,uv.x*2.13+uv.y*0.59)+vec2f(0.23,0.17));
  let gradX=dpdx(uv);
  let gradY=dpdy(uv);
  let footprint=max(length(gradX),length(gradY));
  var detail=0.61;
  // Fragment position.w is reciprocal eye depth. Feather out fine atlas
  // sampling while the original branch outline remains at every distance.
  let fine=smoothstep(1.0/43.0,1.0/18.0,input.clipPos.w);
  if(fine>0.0 && footprint<0.027){
    let dx=vec2f(gradX.y*2.73-gradX.x*0.72,gradX.x*2.13+gradX.y*0.59);
    let dy=vec2f(gradY.y*2.73-gradY.x*0.72,gradY.x*2.13+gradY.y*0.59);
    detail=textureSampleGrad(baseColorTexture,baseColorSampler,fineUV,dx,dy).a;
  }
  let resolved=fine*(1.0-smoothstep(0.003,0.027,footprint));
  let fringe=1.0-smoothstep(0.42,1.0,baseColorSample.a);
  let holes=(1.0-detail)*resolved;
  // Mip filtering averages narrow needles with empty texels. Preserve
  // coverage as the footprint grows, including on the baked crown.
  let cut=mix(0.44,0.16,smoothstep(0.004,0.032,footprint));
  if(baseColorSample.a<cut+holes*(0.21+0.16*fringe)){discard;}
  let light=dot(surfaceAlbedo,vec3f(0.24,0.65,0.11));
  // The broadleaf atlas has large, bright repeating patches. Split those
  // into smaller sprays while preserving the dark twigs underneath.
  let sunTip=smoothstep(0.045,0.18,light);
  if(alder && holes*sunTip>0.61){discard;}
  let shade=select(vec3f(0.72,0.98,0.90),vec3f(0.86,1.0,0.69),alder);
  let leaf=mix(surfaceAlbedo,shade*light,select(0.29,0.51,alder));
  surfaceAlbedo=leaf*(1.0-select(0.18,0.39,alder)*sunTip)*mix(1.0,0.58+0.73*detail,resolved)
    *select(vec3f(0.88,1.02,1.06),vec3f(0.76,0.85,0.89),alder);
}
