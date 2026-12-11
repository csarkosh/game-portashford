// A torch underground is not only its hot spot: the reflector throws a wide, dim cone round it, and rock near the lens is lit a little by what comes back off the rock. The town's beam (`FLASH_CODE`) is the hot spot alone, which in a tunnel is a disc on black.
// Here, after the town's plugin at the diffuse update, the wide cone and the near light are worked out from the same uniforms into `caveHalo`, from the surface's colour as the town's code left it (`baseColor`: a cave's surfaces do not glow, so it is the whole colour).
if(material.flashC.w>0.001){
let cvD=material.flashP.xyz-input.worldPos;let cvR=length(cvD);let cvL=cvD/max(cvR,0.001);
let cvFace=clamp((dot(N,cvL)+0.4)/1.4,0.0,1.0);
let cvCos=dot(-cvL,material.flashD.xyz);
let cvWide=smoothstep(0.5,0.96,cvCos);
let cvFall=(1.0-smoothstep(10.0,24.0,cvR))/(1.0+cvR*cvR*0.06);
let cvNear=0.03/(1.0+cvR*cvR*0.12);
caveHalo=baseColor*material.flashC.rgb*(material.flashC.w*1.2*(cvWide*cvWide*0.26*cvFall*cvFace*cvFace+cvNear*(0.4+0.6*cvFace)));
}
