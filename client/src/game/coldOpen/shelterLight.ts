import { createMeshFromData, createPbrMaterial, markMaterialUboDirty, setMeshVisible, setThinInstanceCount, setThinInstances, type MaterialPlugin } from "@babylonjs/lite";
import { FRAME_BLOCK, FRAME_PROJECTION_NAME } from "@csarkosh/engine/game/lite/frameBlock";
import type { RenderMakeLate } from "@csarkosh/engine/game/lite/renderGame";
import { SEE_THROUGH_ORDER } from "@csarkosh/engine/game/lite/drawOrder";
import { LAMP_RADIUS, type Shelter } from "../town/watchLights.js";
import source from "./shaders/shelterLight.wgsl?raw";

// One draw for all three checkpoints. The inside of the large box gives
// the exit of the camera ray, even when standing under the lantern.
// The solid faces that follow it form a little lit house under the lens.
function lanternGeometry() {
  const points:number[]=[], triangles:number[]=[];
  function block(bottom:number, top:number, width:number, depth:number, ridge=width, x=0, inside=false) {
    const start=points.length/3;
    function ring(y:number, r:number) {
      points.push(x-r,y,-depth, x+r,y,-depth, x+r,y,depth, x-r,y,depth);
    }
    ring(bottom,width);
    ring(top,ridge);
    function face(a:number,b:number,c:number,d:number) {
      for (const j of inside ? [a,c,b,a,d,c] : [a,b,c,a,c,d]) triangles.push(start+j);
    }
    for(let i=0;i<4;i++){
      const j=(i+1)%4;
      face(i,j,j+4,i+4);
    }
    if(inside || bottom===-2.16 || bottom===-.94)face(0,3,2,1);
    face(4,5,6,7);
  }
  block(-1.3,.18,8,8,8,0,true);
  block(-.94,-.1,1.07,.94,.045);
  block(-2.04,-.94,.88,.76);
  block(-2.16,-2.04,.98,.86);
  block(-.52,.05,.108,.18,.108,.45);
  const pos=new Float32Array(points);
  return { pos, indices:new Uint32Array(triangles) };
}

const body=source.replaceAll("__PROJ__",FRAME_BLOCK+"."+FRAME_PROJECTION_NAME)
  .replaceAll("__RADIUS__",LAMP_RADIUS.toFixed(2));

export function shelterPlugin(make:RenderMakeLate, state:Float32Array):MaterialPlugin {
  return {
    name:"ColdShelter",priority:200,
    getUniformBlocks:()=>[make.shared],
    getUniforms:()=>({ubo:[{name:"shelterState",type:"vec4<f32>"}]}),
    writeUbo(data,offsets) {
      const at=offsets.get("shelterState");
      if(at!==undefined)data.set(state,at/4);
    },
    getSamplers:()=>[{texture:"shelterDepth",sampleType:"unfilterable-float" as const}],
    bindTextures(out){out.push({texture:make.behind!.depth(),sampler:false});},
    getVaryings:()=>[{name:"vShelter",type:"vec4<f32>"}],
    getCustomCode:stage=>stage==="vertex" ? {
      CUSTOM_VERTEX_MAIN_END:`
        let shOrigin=finalWorld[3].xyz;
        let shVolume=abs(position.x)>4.0;
        out.vShelter=vec4<f32>(shOrigin,select(0.0,finalWorld[1].y,shVolume));
        if(shVolume){
          out.clipPos.z=0.5*out.clipPos.w;
        }else{
          // Present the gable to both street axes.
          out.worldPos=shOrigin+vec3<f32>(position.x+position.z,position.y*1.41421356,position.z-position.x)*0.70710678;
          out.clipPos=scene.viewProjection*vec4<f32>(out.worldPos,1.0);
        }`,
    } : {
      CUSTOM_FRAGMENT_BEFORE_LIGHTS:body,
      CUSTOM_FRAGMENT_BEFORE_FINALCOLORCOMPOSITION:"color=shColour;",
    },
  };
}

export function shelterLight(make:RenderMakeLate, ground:(x:number,z:number)=>number) {
  const {pos,indices}=lanternGeometry();
  const mesh=createMeshFromData(make.engine,"coldopen.shelter",pos,pos.slice(),indices,new Float32Array(pos.length/3*2));
  const material=createPbrMaterial({baseColorFactor:[1,1,1,1],metallicFactor:0,roughnessFactor:1,alphaBlend:true,directIntensity:0,environmentIntensity:0});
  const state=new Float32Array(4), air=make.air();
  material.plugins=[shelterPlugin(make,state),air,{
    name:"ColdShelterOpacity",priority:(air.priority??500)+1,
    getCustomCode:stage=>stage==="fragment"?{
      CUSTOM_FRAGMENT_BEFORE_FRAGCOLOR:"if(shAlpha<1.0){return vec4<f32>(color,shAlpha);}",
    }:null,
  }];
  mesh.material=material;
  mesh.afterBreak=true;
  mesh.renderOrder=SEE_THROUGH_ORDER.water+1.3;
  const matrices=new Float32Array(16*3);
  setThinInstances(mesh,matrices,3);
  setMeshVisible(mesh,false);
  let last:Shelter|undefined;
  return {mesh,bytes:pos.byteLength*2+indices.byteLength+pos.length/3*8+matrices.byteLength,
    frame(lamps:readonly Shelter[]|undefined,time:number,reveal:number,warmth=0){
      const on=!!lamps?.length && reveal>0;
      setMeshVisible(mesh,on);
      if(!on)return;
      state[0]=time;
      state[1]=reveal;
      state[2]=warmth;
      markMaterialUboDirty(material);
      // The lit checkpoints are an increasing prefix of the route.
      if(last===lamps.at(-1))return;
      last=lamps.at(-1);
      lamps.forEach(({x,y,z},i)=>{
        const height=Math.max(3,y-ground(x,z));
        matrices.set([1,0,0,0, 0,height,0,0, 0,0,1,0, x,y,z,1],16*i);
      });
      setThinInstanceCount(mesh,lamps.length);
    },
  };
}
