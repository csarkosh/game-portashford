import {
  addComputeDispatch, addTaskAtStart, computeSamplerBinding, computeStorageTextureBinding,
  computeTextureBinding, computeTextureViewBinding, computeUniformBufferBinding, createComputeBindingSet, createComputeDispatch,
  createComputeSampler, createComputeShader, createComputeStorageTexture2D, createComputeTask, createComputeTextureResource,
  createComputeTextureViewResource, createComputeUniformArena, createMeshFromData, createPbrMaterial,
  createTexture2DFromPixels, createTexture3DFromPixels, disposeComputeBindingSet, disposeComputeShader,
  disposeComputeStorageTexture2D, markMaterialUboDirty, prepareComputeTask, releaseTexture, removeTask,
  setMeshVisible, updateComputeUniformSlot, updateTexture2DFromPixels, type ComputeBindingSet, type MaterialPlugin,
} from "@babylonjs/lite";
import type { RenderMakeLate } from "@csarkosh/engine/game/lite/renderGame";
import type { AirLight } from "@csarkosh/engine/game/airLights";
import { FRAME_BLOCK, FRAME_PROJECTION_NAME } from "@csarkosh/engine/game/lite/frameBlock";
import { SEE_THROUGH_ORDER } from "@csarkosh/engine/game/lite/drawOrder";
import type { Building } from "../sim/town/types.js";
import type { StreetLights } from "../game/town/watchLights.js";
import { EDGE, type RoutePoint } from "../game/coldOpen/passage.js";
import { cloudTile, PERIOD, SPAN, streetField } from "./fogField.js";
import compute from "./fog.compute.wgsl?raw";
import composite from "./fog.wgsl?raw";

export function seaFog(make:RenderMakeLate,low:boolean,ground:(x:number,z:number)=>number,
  windows:readonly AirLight[],buildings:readonly Building[]) {
  const {engine,scene}=make;
  const width=low?576:896,height=low?192:320;
  const pixels=width*height*24;
  const dims=(source:string)=>source.replaceAll("__WIDTH__",String(width)).replaceAll("__HEIGHT__",String(height));
  const map=createTexture2DFromPixels(engine,new Uint8Array(SPAN*SPAN*4),SPAN,SPAN,{minFilter:"linear",magFilter:"linear"});
  const cloud=createTexture3DFromPixels(engine,cloudTile(),PERIOD,PERIOD,PERIOD,{addressMode:"repeat"});
  const integral=createComputeStorageTexture2D(engine,{width:width*4,height:height*6,format:"rgba8unorm",invertY:false,label:"sea fog integral"});
  const task=createComputeTask(engine,"Sea fog");
  const params=new Float32Array(28);
  const arena=createComputeUniformArena(task,params.byteLength,1);
  const shader=createComputeShader(engine,{
    name:"Ascent fog",
    computeSource:dims(compute).replaceAll("__STEPS__",low?"1":"2").replaceAll("__EDGE__",EDGE.toFixed(1)),
    bindings:[
      computeUniformBufferBinding("w",{group:0,binding:0}),
      computeTextureBinding("field",{group:0,binding:1}),
      computeTextureViewBinding("clouds",{group:0,binding:2,viewDimension:"3d"}),
      computeSamplerBinding("linearWrap",{group:0,binding:3,type:"filtering"}),
      computeStorageTextureBinding("atlas",{group:0,binding:4,format:"rgba8unorm"}),
    ],
  });
  const linearWrap=createComputeSampler(engine,{magFilter:"linear",minFilter:"linear",addressModeU:"repeat",addressModeV:"repeat",addressModeW:"repeat"});
  let bindings:ComputeBindingSet|undefined, disposed=false, ready=false;
  task.executionEnabled=false;
  addTaskAtStart(scene,task);
  Promise.all([createComputeTextureResource(engine,map),createComputeTextureViewResource(engine,cloud,{viewDimension:"3d"})])
    .then(async ([field,clouds])=>{
      if(disposed) return;
      bindings=createComputeBindingSet(shader,{w:arena.buffer,field,clouds,linearWrap,atlas:integral});
      addComputeDispatch(task,createComputeDispatch(shader,bindings,{size:{x:width/8,y:height/8,z:1}}));
      task.record();
      await prepareComputeTask(task);
      ready=true;
    }).catch((e:unknown)=>console.warn("Sea fog unavailable, keeping the street banks",e));

  // The inside of a cube only supplies the ray, never the fog silhouette.
  const pos=new Float32Array([-1,-1,-1,1,-1,-1,1,1,-1,-1,1,-1,-1,-1,1,1,-1,1,1,1,1,-1,1,1]);
  const indices=new Uint32Array([2,1,0,3,2,0,5,6,4,6,7,4,5,4,0,1,5,0,6,5,1,2,6,1,7,6,2,3,7,2,4,7,3,0,4,3]);
  const mesh=createMeshFromData(engine,"ascent.fog",pos,pos.slice(),indices,new Float32Array(16));
  const material=createPbrMaterial({baseColorFactor:[1,1,1,1],metallicFactor:0,roughnessFactor:1,alphaBlend:true,directIntensity:0,environmentIntensity:0});
  const [defs,body]=dims(composite).replaceAll("__PROJ__",FRAME_BLOCK+"."+FRAME_PROJECTION_NAME).split("/*@body*/");
  let reveal=0;
  const plugin:MaterialPlugin={
    name:"AscentSeaFog",priority:200,
    getUniformBlocks:()=>[make.shared],
    getUniforms:()=>({ubo:[{name:"fogReveal",type:"f32"}]}),
    writeUbo(data,offsets){const at=offsets.get("fogReveal");if(at!==undefined)data[at/4]=reveal;},
    getSamplers:()=>[{texture:"fogDepth",sampleType:"unfilterable-float" as const},{texture:"fogIntegral"},{texture:"fogMap",sampler:"fogLinear"}],
    bindTextures(out){out.push({texture:make.behind!.depth(),sampler:false},{texture:integral.sampledTexture,sampler:false},{texture:map});},
    getCustomCode:stage=>stage==="vertex"?{
      // Lite sorts transparent draws by mesh origin before renderOrder.
      // Keep the same origin as the window shafts, even on a camera turn.
      CUSTOM_VERTEX_MAIN_END:`
        out.worldPos=scene.vEyePosition.xyz+position.xyz;
        out.clipPos=scene.viewProjection*vec4f(out.worldPos,1.);
        out.clipPos.z=out.clipPos.w*.5;`,
    }:{
      CUSTOM_FRAGMENT_DEFINITIONS:defs!,CUSTOM_FRAGMENT_BEFORE_LIGHTS:body!,
      CUSTOM_FRAGMENT_BEFORE_FINALCOLORCOMPOSITION:"color=fogColour;",
      CUSTOM_FRAGMENT_BEFORE_FRAGCOLOR:"if (fogOpacity>=0.0){return vec4f(fogColour,fogOpacity);}",
    },
  };
  material.plugins=[plugin];
  mesh.material=material;
  mesh.afterBreak=true;
  mesh.renderOrder=SEE_THROUGH_ORDER.spray-.5;
  setMeshVisible(mesh,false);
  let routeLast:RoutePoint[]|undefined,branchLast:StreetLights["branch"],left=Infinity,back=Infinity;
  return {
    mesh,bytes:4*(pixels+SPAN*SPAN+PERIOD**3),
    frame(eye:{x:number;y:number;z:number},route:RoutePoint[]|undefined,lights:StreetLights|undefined,fade:number) {
      const visible=ready && !!route && !!lights && fade>0;
      task.executionEnabled=visible;
      setMeshVisible(mesh,visible);
      if(!visible || !route || !lights) return ready;
      const x=Math.round(eye.x/64)*64-SPAN/2,z=Math.round(eye.z/64)*64-SPAN/2;
      if(route!==routeLast || lights.branch!==branchLast || x!==left || z!==back) {
        updateTexture2DFromPixels(engine,map,streetField(x,z,route,lights.branch,ground,windows,buildings));
        routeLast=route;branchLast=lights.branch;left=x;back=z;
      }
      const time=lights.time??0;
      const lamp=lights.lamps.reduce<typeof lights.lamps[number]|undefined>((best,p)=>
        !best || Math.hypot(p.x-eye.x,p.z-eye.z)<Math.hypot(best.x-eye.x,best.z-eye.z)?p:best,undefined);
      const cross=lights.crossing??lights.preview?.crossing;
      const wall=lights.wall,home=route.at(-1)!;
      params.set([eye.x,eye.y,eye.z,time, left,back,1/SPAN,0,
        lamp?.x??1e6,lamp?.y??0,lamp?.z??1e6,0,
        cross?cross.x+cross.dz*cross.center:1e6,0,cross?cross.z-cross.dx*cross.center:1e6,cross?.strength??0,
        wall?.x??0,wall?.z??0,wall?1:0,0, lights.warmth??0,lights.alarm,0,0,
        home.x,home.z,lights.lamps.length?0:1,0]);
      updateComputeUniformSlot(arena,0,params);
      if(fade!==reveal){reveal=fade;markMaterialUboDirty(material);}
      return true;
    },
    dispose(){
      disposed=true;
      removeTask(scene,task);
      task.dispose();
      if(bindings) disposeComputeBindingSet(bindings);
      disposeComputeShader(shader);
      disposeComputeStorageTexture2D(integral);
      releaseTexture(cloud);
      releaseTexture(map);
    },
  };
}
