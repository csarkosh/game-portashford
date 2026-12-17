import { addToScene, createMeshFromData, createPbrMaterial, disposeMeshGpu, markMaterialUboDirty, removeFromScene } from "@babylonjs/lite";
import { FRAME_BLOCK, FRAME_PROJECTION_NAME } from "@csarkosh/engine/game/lite/frameBlock";
import { SEE_THROUGH_ORDER } from "@csarkosh/engine/game/lite/drawOrder";
import type { RenderMakeLate } from "@csarkosh/engine/game/lite/renderGame";
import fog from "../game/coldOpen/shaders/roadFog.wgsl?raw";

// Integrate drifting sea mist up to the first surface. The streets rise
// towards the hill. Fog over the harbour stops at the plane of the water.
export function ascentMist(make:RenderMakeLate,street:boolean, time:()=>number){
  if(!make.behind) return;
  const z=street?-193:-129;
  const p=new Float32Array([180,-80,z,375,-80,z,375,100,z,180,100,z]);
  const normals=new Float32Array([0,0,1,0,0,1,0,0,1,0,0,1]);
  const mesh=createMeshFromData(make.engine,"film.breakers",p,normals,new Uint32Array([0,1,2,0,2,3]));
  const proj=FRAME_BLOCK+"."+FRAME_PROJECTION_NAME;
  const material=createPbrMaterial({baseColorFactor:[1,1,1,1],metallicFactor:0,roughnessFactor:1,
    alphaBlend:true,doubleSided:true,directIntensity:0,environmentIntensity:0});
  material.plugins=[{
    name:"SeaMist",priority:200,
    getUniformBlocks:()=>[make.shared],
    getUniforms:()=>({ubo:[{name:"mistTick",type:"f32"}]}),
    writeUbo(data,offsets){const at=offsets.get("mistTick");if(at!==undefined)data[at/4]=time();},
    getSamplers:()=>[{texture:"mistDepth",sampleType:"unfilterable-float" as const}],
    bindTextures(out){out.push({texture:make.behind!.depth(),sampler:false});},
    getCustomCode:stage=>stage==="fragment"?{
      CUSTOM_FRAGMENT_DEFINITIONS:fog.split("/*@body*/")[0]!,
      CUSTOM_FRAGMENT_BEFORE_LIGHTS:`
      let smEye=scene.vEyePosition.xyz;
      let smRay=input.worldPos-smEye;
      let smRaw=textureLoad(mistDepth,vec2i(input.clipPos.xy),0).r;
      let smHit=${proj}[3].z/(smRaw-${proj}[2].z)*input.clipPos.w;
      let smD=normalize(smRay);
      var smFar=min(108.0,length(smRay)*smHit);
      if(!${street} && smD.y<0.0){smFar=min(smFar,(0.16-smEye.y)/smD.y);}
      let smStep=smFar/32.0;
      let smWind=vec3f(-0.31,-0.036,0.14)*material.mistTick;
      var smOpacity=0.0;
      var smC=vec3f(0.0);
      for(var i=0;i<32;i++){
        let s=(f32(i)+0.5)*smStep;
        let p=smEye+smD*s;
        let foot=${street?"3.0-0.027*(p.z+198.0)":"0.16"};
        let h=p.y-foot;
        let q=(p+smWind)*vec3f(0.1,0.4,0.1);
        let a=bankNoise(q);
        let b=bankNoise(q*2.3+smWind*0.29+vec3f(a,-a,0.0));
        let c=bankNoise(q*5.8+b);
        let d=0.61*a+0.26*b+0.13*c;
        let ht=1.0-smoothstep(0.0,1.7+4.35*d,h);
        // A cooler, higher bank gathers beyond the intersection. The
        // foreground windows stay clear while the figure recedes into it.
        let distant=${street?"smoothstep(57.0,87.0,s)*(1.0-smoothstep(5.0,14.0,h))":"0.0"};
        let f=0.105*smoothstep(0.38,0.78,d)*ht*smoothstep(8.0,52.0,s)
          +distant*(0.009+0.032*smoothstep(0.28,0.76,d));
        let l=exp(-0.006*(p.x-278.0)*(p.x-278.0));
        let gain=${street?"0.11+l*0.61":"0.32+0.26*l"};
        let increment=(1.0-smOpacity)*(1.0-exp(-smStep*f));
        smC+=increment*vec3f(0.12,0.165,0.205)*gain*(0.31+0.85*b+0.45*c);
        smOpacity+=increment;
      }
      alpha=smOpacity;`,
      CUSTOM_FRAGMENT_BEFORE_FINALCOLORCOMPOSITION:"color=smC/max(0.00001,smOpacity);",
    }:null,
  }];
  // Rebind the depth grab when the engine refreshes its render targets.
  mesh.afterBreak=true;
  mesh.material=material;
  mesh.renderOrder=SEE_THROUGH_ORDER.veil;
  mesh.sortOrigin=[0,0,0];
  addToScene(make.scene,mesh);
  return {tick:()=>markMaterialUboDirty(material),dispose(){removeFromScene(make.scene,mesh);disposeMeshGpu(mesh);}};
}
