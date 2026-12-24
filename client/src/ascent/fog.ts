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
  const params=new Float32Array(36);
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
  // The wash: five tones (log2 of brightness at the four thresholds, then each tone's brightness), the opacities of the two inner contours, the opacity at the contour, the blur's reads and its radius in pixels at 720p.
  const taps=low?8:16;
  const wash:Record<string,string>={__TA__:"(-6.42)",__T1__:"(-5.88)",__TB__:"(-5.34)",__T2__:"(-4.80)",__L0__:".0074",__L1__:".0088",__L2__:".0125",__L3__:".0165",__L4__:".021",__INNER1__:".56",__INNER2__:".82",__LEVEL__:".32",__TAPS__:String(taps),__TAPSF__:taps.toFixed(1),__RADIUS__:"22."};
  let washed=dims(composite).replaceAll("__PROJ__",FRAME_BLOCK+"."+FRAME_PROJECTION_NAME);
  for(const [name,value] of Object.entries(wash)) washed=washed.replaceAll(name,value);
  const [defs,body]=washed.split("/*@body*/");
  let reveal=0,rest=0;
  const plugin:MaterialPlugin={
    name:"AscentSeaFog",priority:200,
    getUniformBlocks:()=>[make.shared],
    getUniforms:()=>({ubo:[{name:"fogReveal",type:"f32"},{name:"fogRest",type:"f32"}]}),
    writeUbo(data,offsets){const at=offsets.get("fogReveal");if(at!==undefined)data[at/4]=reveal;const r=offsets.get("fogRest");if(r!==undefined)data[r/4]=rest;},
    getFragmentDirectives:()=>"diagnostic(off,derivative_uniformity);",
    getSamplers:()=>[{texture:"fogDepth",sampleType:"unfilterable-float" as const},{texture:"fogIntegral"},{texture:"fogMap",sampler:"fogLinear"},{texture:"fogKept",sampler:"fogKeptSmp"}],
    // The kept frame's colour is what the blur reads: the mist covers what is behind it with that, blurred.
    bindTextures(out){out.push({texture:make.behind!.depth(),sampler:false},{texture:integral.sampledTexture,sampler:false},{texture:map},{texture:make.behind!.colour()});},
    getCustomCode:stage=>stage==="vertex"?{
      // Lite sorts transparent draws by mesh origin before renderOrder.
      // Keep the same origin as the window shafts, even on a camera turn.
      CUSTOM_VERTEX_MAIN_END:`
        out.worldPos=scene.vEyePosition.xyz+position.xyz;
        out.clipPos=scene.viewProjection*vec4f(out.worldPos,1.);
        out.clipPos.z=out.clipPos.w*.5;`,
    }:{
      CUSTOM_FRAGMENT_DEFINITIONS:defs!,CUSTOM_FRAGMENT_BEFORE_LIGHTS:body!,
      CUSTOM_FRAGMENT_BEFORE_FINALCOLORCOMPOSITION:"color=fogOut;",
      CUSTOM_FRAGMENT_BEFORE_FRAGCOLOR:"if (fogAlpha>=0.0){return vec4f(fogOut,fogAlpha);}",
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
    // The mist's integral and a linear lookup, so the crossing's beam (drawn over the mist) can be faded by the mist in front of it.
    atlas:{integral:integral.sampledTexture,lookup:map,width,height},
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
      const edge=cross?.fresh ? .7 : 1;
      const wall=lights.wall,home=route.at(-1)!;
      params.set([eye.x,eye.y,eye.z,time, left,back,1/SPAN,0,
        lamp?.x??1e6,lamp?.y??0,lamp?.z??1e6,0,
        cross?cross.x+cross.dz*cross.center:1e6,0,cross?cross.z-cross.dx*cross.center:1e6,(cross?.strength??0)*(cross?.air??1),
        wall?.x??0,wall?.z??0,wall?1:0,0, lights.warmth??0,lights.alarm,lights.rest ?? 0,lights.rise ?? 0,
        home.x,home.z,lights.lamps.length?0:1,0,
        // The crossing's footprint: its axis, half width and half depth; then the twin's centre (x, z) and 1 if there is one, with 1 between them where the footprint tints the mist red (0 for a lifted shaft: the road under it carries no red).
        // A new kind's mist tint ends at its footprint's own edge (the soft edge reaches 1.5 times the figure, so it is cut to 7/10 of it): a lane between two patches is not tinted.
        cross?cross.dx:0,cross?cross.dz:0,cross?cross.spread*edge:0,cross?cross.half*edge:0,
        cross&&cross.twin!==undefined?cross.x+cross.dz*cross.twin:1e6,cross&&!cross.lift?1:0,cross&&cross.twin!==undefined?cross.z-cross.dx*cross.twin:1e6,cross&&cross.twin!==undefined?1:0]);
      updateComputeUniformSlot(arena,0,params);
      const calm=lights.rest??0;
      if(fade!==reveal||calm!==rest){reveal=fade;rest=calm;markMaterialUboDirty(material);}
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
