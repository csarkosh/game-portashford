import { createMeshFromData, createPbrMaterial, createSphereData, markMaterialUboDirty, setMeshVisible, type MaterialPlugin } from "@babylonjs/lite";
import { SEE_THROUGH_ORDER } from "@csarkosh/engine/game/lite/drawOrder";
import type { RenderMakeLate } from "@csarkosh/engine/game/lite/renderGame";
import body from "./shaders/watcher.wgsl?raw";

export function watcherPlugin(origin: Float32Array, aim: Float32Array, mood: Float32Array): MaterialPlugin {
  return {
    name:"ColdWatcher", priority:200,
    getUniforms: () => ({ubo:[
      {name:"watchOrigin",type:"vec4<f32>",visibility:"vertex-fragment" as const},
      {name:"watchAim",type:"vec4<f32>"},
      {name:"watchMood",type:"vec4<f32>"},
    ]}),
    writeUbo(data,offsets) {
      const a=offsets.get("watchOrigin"), b=offsets.get("watchAim"), c=offsets.get("watchMood");
      if (a!==undefined) data.set(origin,a/4);
      if (b!==undefined) data.set(aim,b/4);
      if (c!==undefined) data.set(mood,c/4);
    },
    getCustomCode: stage => stage==="fragment" ? {
      CUSTOM_FRAGMENT_BEFORE_LIGHTS:body,
      CUSTOM_FRAGMENT_BEFORE_FINALCOLORCOMPOSITION:"color=watchColour;",
    } : {
      // Keep the same transparent sorting origin as the shafts and fog.
      CUSTOM_VERTEX_MAIN_END:`
        out.worldPos=position.xyz+material.watchOrigin.xyz;
        out.clipPos=scene.viewProjection*vec4f(out.worldPos,1.);`,
    },
  };
}

// Anchor both the globe and its gaze to the shaft's transform.
export function watcher(make: RenderMakeLate, low: boolean, name="coldopen.watcher") {
  const {positions,normals,indices,uvs}=createSphereData({diameter:7.8,segments:low ? 18 : 32});
  const mesh=createMeshFromData(make.engine,name,positions,normals,indices,uvs);
  const material=createPbrMaterial({baseColorFactor:[1,1,1,1],metallicFactor:0,roughnessFactor:1,alphaBlend:true,directIntensity:0,environmentIntensity:0});
  const origin=new Float32Array(4), aim=new Float32Array(4), mood=new Float32Array(4);
  const air=make.air();
  // Preserve the feathered silhouette after Lite adds specular alpha.
  material.plugins=[watcherPlugin(origin,aim,mood),air,{
    name:"ColdWatcherOpacity", priority:(air.priority ?? 500)+1,
    getCustomCode: stage => stage==="fragment" ? {
      CUSTOM_FRAGMENT_BEFORE_FRAGCOLOR:"if (wOpacity<1.0) { return vec4<f32>(color,wOpacity); }",
    } : null,
  }];
  mesh.material=material;
  mesh.afterBreak=true;
  mesh.renderOrder=SEE_THROUGH_ORDER.water+1.5;
  setMeshVisible(mesh,false);
  return {
    mesh,bytes:positions.byteLength+normals.byteLength+indices.byteLength+uvs.byteLength,
    frame(m:Float32Array, at:number,
      seconds:number, strength:number, focus:number, reveal:number, rest=0) {
      // Look down the shaft at its moving footprint until contact.
      const x=m[at+12]!, y=m[at+13]!, z=m[at+14]!;
      origin[0]=x; origin[1]=y; origin[2]=z;
      aim[0]=x+28*m[at+8]!;
      aim[1]=y+28*m[at+9]!;
      aim[2]=z+28*m[at+10]!;
      // Free w of the aim: how far the Ascent's light has shut the eye (0 anywhere else).
      aim[3]=rest;
      mood[0]=strength; mood[1]=focus; mood[2]=reveal; mood[3]=seconds;
      markMaterialUboDirty(material);
      setMeshVisible(mesh,strength>0 && reveal>0 && rest<1);
    },
  };
}
