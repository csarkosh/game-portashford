// The second grain follows the bark UVs including the log's cylindrical
// projection. Keep the large plates, add crevices below their scale.
{
  let grainUV=input.uv*vec2f(4.61,3.43)+vec2f(0.32,0.71);
  let gx=dpdx(grainUV);
  let gy=dpdy(grainUV);
  let detail=smoothstep(0.056,0.15,input.clipPos.w);
  if(detail>0.0){
    let fibre=textureSampleGrad(baseColorTexture,baseColorSampler,grainUV,gx,gy).rgb;
    let luma=dot(fibre,vec3f(0.26,0.61,0.13));
    let crack=1.0-smoothstep(0.021,0.135,luma);
    let mat=clamp(0.65*mossLuma+1.4*luma,0.0,1.0);
    let mossPatch=mossBand*mossTree*(0.28+0.72*mossSide);
    let growth=smoothstep(0.22,0.57,mossPatch*(0.19+1.23*mossLuma+0.82*mat+0.19*crack));
    let bark=surfaceAlbedo*mix(0.73,1.18,1.0-crack);
    let lichen=smoothstep(0.42,0.77,mossLuma+mat*0.59)*smoothstep(0.09,0.29,luma);
    let dry=mix(bark,vec3f(0.16,0.17,0.12)*(0.52+mat),lichen*0.42);
    let moss=mossColour*vec3f(0.36,0.46,0.25)*(0.48+1.22*mat);
    surfaceAlbedo=mix(surfaceAlbedo,mix(dry,moss,growth),detail);
    N=normalize(mix(N,normalize(input.worldNormal),0.33*growth*detail));
    roughness=mix(roughness,0.97,detail*(0.43+0.54*growth));
  }
}
