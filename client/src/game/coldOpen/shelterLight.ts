import { createMeshFromData, createPbrMaterial, markMaterialUboDirty, setMeshVisible, setThinInstanceCount, setThinInstances, type MaterialPlugin } from "@babylonjs/lite";
import { FRAME_BLOCK, FRAME_PROJECTION_NAME } from "@csarkosh/engine/game/lite/frameBlock";
import type { RenderMakeLate } from "@csarkosh/engine/game/lite/renderGame";
import { SEE_THROUGH_ORDER } from "@csarkosh/engine/game/lite/drawOrder";
import { LAMP_RADIUS, type Shelter } from "../town/watchLights.js";
import source from "./shaders/shelterLight.wgsl?raw";
import inkSource from "./shaders/shelterLightInk.wgsl?raw";
import frontDefs from "./shaders/windowMistFrontDefs.wgsl?raw";
import type { MistAtlas } from "./windowMist.js";

// One draw for all three checkpoints. The inside of the large box gives
// the exit of the camera ray, even when standing under the lantern.
// The solid faces that follow it form a little lit house under the lens.
// `parts`: the lantern's house and the 16 m box together (today's one draw), the house alone, or the box alone (the Ascent draws them apart).
function lanternGeometry(parts:"all"|"house"|"volume"="all") {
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
  if(parts!=="house")block(-1.3,.18,8,8,8,0,true);
  if(parts==="volume"){
    const pos=new Float32Array(points);
    return { pos, indices:new Uint32Array(triangles) };
  }
  block(-.94,-.1,1.07,.94,.045);
  block(-2.04,-.94,.88,.76);
  block(-2.16,-2.04,.98,.86);
  block(-.52,.05,.108,.18,.108,.45);
  const pos=new Float32Array(points);
  return { pos, indices:new Uint32Array(triangles) };
}

const fill=(text:string)=>text.replaceAll("__PROJ__",FRAME_BLOCK+"."+FRAME_PROJECTION_NAME)
  .replaceAll("__RADIUS__",LAMP_RADIUS.toFixed(2));
const body=fill(source);
// The Ascent's volume: helpers before `@body` (the fragment's definitions), the body after.
const [inkDefs,inkBody]=fill(inkSource).split("/*@body*/");

/** The Ascent's lantern volume: its own shader, after the mist, dimmed by the mist's atlas where it is handed over. */
export type ShelterInk = { atlas?: MistAtlas };

export function shelterPlugin(make:RenderMakeLate, state:Float32Array, volume?:ShelterInk):MaterialPlugin {
  const atlas=volume?.atlas;
  return {
    name:"ColdShelter",priority:200,
    getUniformBlocks:()=>[make.shared],
    // `shelterState`: the clock, the reveal, the warmth, and the Ascent's ink flag (0 anywhere else: no line is drawn).
    getFragmentDirectives:()=>"diagnostic(off,derivative_uniformity);",
    getUniforms:()=>({ubo:[{name:"shelterState",type:"vec4<f32>"}]}),
    writeUbo(data,offsets) {
      const at=offsets.get("shelterState");
      if(at!==undefined)data.set(state,at/4);
    },
    getSamplers:()=>[{texture:"shelterDepth",sampleType:"unfilterable-float" as const},
      ...(atlas ? [{texture:"mistIntegral"},{texture:"mistLookup",sampler:"mistLinear"}] : [])],
    bindTextures(out){
      out.push({texture:make.behind!.depth(),sampler:false});
      if(atlas)out.push({texture:atlas.integral,sampler:false},{texture:atlas.lookup});
    },
    getVaryings:()=>[{name:"vShelter",type:"vec4<f32>" as const},...(volume ? [{name:"vShelterBox",type:"vec3<f32>" as const}] : [])],
    getCustomCode:stage=>stage==="vertex" ? {
      CUSTOM_VERTEX_MAIN_END:`
        let shOrigin=finalWorld[3].xyz;
        let shVolume=abs(position.x)>4.0;
        out.vShelter=vec4<f32>(shOrigin,select(0.0,finalWorld[1].y,shVolume));
        if(shVolume){
          out.clipPos.z=0.5*out.clipPos.w;`+(volume ? `
          // The Ascent's volume keeps the box's own face for the ray, and hands the air (its fog is by the distance to \`worldPos\`) a point two metres out along it: the mist's atlas already dims the light by what stands in front, and the fog would take it twice.
          out.vShelterBox=out.worldPos;
          out.worldPos=scene.vEyePosition.xyz+normalize(out.worldPos-scene.vEyePosition.xyz)*2.0;` : "")+`
        }else{
          // Present the gable to both street axes.
          out.worldPos=shOrigin+vec3<f32>(position.x+position.z,position.y*1.41421356,position.z-position.x)*0.70710678;
          out.clipPos=scene.viewProjection*vec4<f32>(out.worldPos,1.0);
        }`,
    } : volume ? {
      CUSTOM_FRAGMENT_DEFINITIONS:(atlas ? frontDefs.replaceAll("__WIDTH__",String(atlas.width)).replaceAll("__HEIGHT__",String(atlas.height)) : "fn mistSlice(i:f32,angles:vec2f)->vec4f{return vec4f(0.);}\n")+inkDefs!,
      CUSTOM_FRAGMENT_BEFORE_LIGHTS:inkBody!,
      CUSTOM_FRAGMENT_BEFORE_FINALCOLORCOMPOSITION:"color=shColour;",
    } : {
      CUSTOM_FRAGMENT_BEFORE_LIGHTS:body,
      CUSTOM_FRAGMENT_BEFORE_FINALCOLORCOMPOSITION:"color=shColour;",
    },
  };
}

// `inked` (the Ascent only): the lantern's volume is its own draw after the mist (`mesh` keeps the little solid house, under it, hidden by a wall or a bank as before).
export function shelterLight(make:RenderMakeLate, ground:(x:number,z:number)=>number, inked?:ShelterInk) {
  const {pos,indices}=lanternGeometry(inked?"house":"all");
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
  // The Ascent's volume: the 16 m box alone, with the rigid shader, after the mist (`spray-.5`) and before the crossing's beam (`spray-.3`).
  let volume:{mesh:ReturnType<typeof createMeshFromData>;material:typeof material;bytes:number}|null=null;
  if(inked){
    const box=lanternGeometry("volume");
    const vmesh=createMeshFromData(make.engine,"coldopen.shelter.ink",box.pos,box.pos.slice(),box.indices,new Float32Array(box.pos.length/3*2));
    const vmaterial=createPbrMaterial({baseColorFactor:[1,1,1,1],metallicFactor:0,roughnessFactor:1,alphaBlend:true,directIntensity:0,environmentIntensity:0});
    const vair=make.air();
    vmaterial.plugins=[shelterPlugin(make,state,inked),vair,{
      name:"ColdShelterOpacity",priority:(vair.priority??500)+1,
      getCustomCode:stage=>stage==="fragment"?{
        CUSTOM_FRAGMENT_BEFORE_FRAGCOLOR:"if(shAlpha<1.0){return vec4<f32>(color,shAlpha);}",
      }:null,
    }];
    vmesh.material=vmaterial;
    vmesh.afterBreak=true;
    vmesh.renderOrder=SEE_THROUGH_ORDER.spray-.4;
    setThinInstances(vmesh,matrices,3);
    setMeshVisible(vmesh,false);
    volume={mesh:vmesh,material:vmaterial,bytes:box.pos.byteLength*2+box.indices.byteLength+box.pos.length/3*8};
  }
  let last:Shelter|undefined;
  return {mesh,volume,bytes:pos.byteLength*2+indices.byteLength+pos.length/3*8+matrices.byteLength,
    frame(lamps:readonly Shelter[]|undefined,time:number,reveal:number,warmth=0,ink=0){
      const on=!!lamps?.length && reveal>0;
      setMeshVisible(mesh,on);
      if(volume)setMeshVisible(volume.mesh,on);
      if(!on)return;
      state[0]=time;
      state[1]=reveal;
      state[2]=warmth;
      state[3]=ink;
      markMaterialUboDirty(material);
      if(volume)markMaterialUboDirty(volume.material);
      // The lit checkpoints are an increasing prefix of the route.
      if(last===lamps.at(-1))return;
      last=lamps.at(-1);
      lamps.forEach(({x,y,z},i)=>{
        const height=Math.max(3,y-ground(x,z));
        matrices.set([1,0,0,0, 0,height,0,0, 0,0,1,0, x,y,z,1],16*i);
      });
      setThinInstanceCount(mesh,lamps.length);
      if(volume)setThinInstanceCount(volume.mesh,lamps.length);
    },
  };
}
